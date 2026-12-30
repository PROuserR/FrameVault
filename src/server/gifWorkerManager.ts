/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  encodeAnimatedGif,
  type GifEncodeOptions,
  type GifFrameRgbaInput,
} from '@/utils/gif-maker/gifEncoder.ts';
import { withWorkloadLimit } from './workloadGovernor.ts';

function resolveGifWorkerUrl(): URL | null {
  const candidate = path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    'src',
    'server',
    'workers',
    'gifEncoderWorker.mjs'
  );
  if (!fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
    return null;
  }
  return pathToFileURL(/*turbopackIgnore: true*/ candidate);
}

export interface WorkerGifEncodeOptions extends GifEncodeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Offloads heavy GIF89a quantization + LZW compression to a Node Worker Thread
 * under bounded `gif` workload concurrency so Node's HTTP/SSE/SMB event loop stays responsive.
 */
export async function encodeAnimatedGifOffThread(
  frames: GifFrameRgbaInput[],
  options: WorkerGifEncodeOptions
): Promise<Uint8Array> {
  if (!frames || frames.length === 0) {
    throw new Error('At least one frame is required to encode an animated GIF.');
  }

  return withWorkloadLimit(
    'gif',
    async () => {
      const workerUrl = resolveGifWorkerUrl();
      if (!workerUrl) {
        return encodeAnimatedGif(frames, options);
      }

      const timeoutMs = Math.max(5_000, options.timeoutMs ?? 90_000);

      // Copy RGBA slices into dedicated ArrayBuffers so caller frame arrays aren't detached
      // and can be transferred zero-copy into the worker thread.
      const transferableBuffers: ArrayBuffer[] = [];
      const workerFrames = frames.map((frame) => {
        const copy = new Uint8ClampedArray(frame.rgba.byteLength);
        copy.set(frame.rgba);
        transferableBuffers.push(copy.buffer);
        return {
          buffer: copy.buffer,
          width: frame.width,
          height: frame.height,
          delayMs: frame.delayMs,
        };
      });

      return new Promise<Uint8Array>((resolve, reject) => {
        if (options.signal?.aborted) {
          reject(new Error('GIF encoding was cancelled.'));
          return;
        }

        const worker = Reflect.construct(Worker, [workerUrl]) as Worker;
        let settled = false;
        const timer = setTimeout(() => {
          finishError(new Error(`GIF encoder worker timed out after ${Math.round(timeoutMs / 1000)}s.`));
          void worker.terminate();
        }, timeoutMs);

        const onAbort = () => {
          finishError(new Error('GIF encoding was cancelled.'));
          void worker.terminate();
        };
        options.signal?.addEventListener('abort', onAbort, { once: true });

        const cleanup = () => {
          clearTimeout(timer);
          options.signal?.removeEventListener('abort', onAbort);
        };

        const finishResolve = (bytes: Uint8Array) => {
          if (settled) return;
          settled = true;
          cleanup();
          void worker.terminate();
          resolve(bytes);
        };

        const finishError = (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        worker.on('message', (msg: {
          type?: string;
          completedFrames?: number;
          totalFrames?: number;
          buffer?: ArrayBuffer;
          byteOffset?: number;
          byteLength?: number;
          error?: string;
        }) => {
          if (msg?.type === 'progress') {
            if (
              typeof msg.completedFrames === 'number' &&
              typeof msg.totalFrames === 'number'
            ) {
              options.onProgress?.(msg.completedFrames, msg.totalFrames);
            }
            return;
          }
          if (msg?.type === 'done' && msg.buffer) {
            const bytes = new Uint8Array(
              msg.buffer,
              msg.byteOffset || 0,
              msg.byteLength ?? msg.buffer.byteLength
            );
            finishResolve(bytes);
            return;
          }
          if (msg?.type === 'error') {
            finishError(new Error(msg.error || 'GIF encoder worker failed.'));
            void worker.terminate();
          }
        });

        worker.on('error', (err) => {
          finishError(err instanceof Error ? err : new Error(String(err)));
        });

        worker.on('exit', (code) => {
          if (!settled) {
            finishError(new Error(`GIF encoder worker exited unexpectedly (code=${code}).`));
          }
        });

        worker.postMessage(
          {
            frames: workerFrames,
            options: {
              width: options.width,
              height: options.height,
              loopCount: options.loopCount ?? 0,
              dither: options.dither ?? true,
            },
          },
          transferableBuffers
        );
      });
    },
    { signal: options.signal }
  );
}
