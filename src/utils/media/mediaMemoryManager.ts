/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Shared browser media & graphics memory-management helpers:
 * 1. Safe object URL revocation (single & deduplicated batches with exclusions).
 * 2. Canvas backing-store release when editors close or offscreen encodes finish.
 * 3. Active video/audio playback pausing and element detachment.
 * 4. Guaranteed `ImageBitmap` disposal via `close()`.
 * 5. Bounded FIFO async concurrency queue with `AbortSignal` cancellation for
 *    thumbnail generation and image decoding.
 */

export function createAbortError(message = 'Operation aborted'): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { name?: string }).name === 'AbortError';
}

export function revokeObjectUrlSafely(url?: string | null): boolean {
  if (!url || typeof url !== 'string' || !url.startsWith('blob:')) return false;
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return false;
  }
  try {
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export function revokeObjectUrlBatch(
  urls: Iterable<string | null | undefined>,
  options?: { exclude?: Iterable<string | null | undefined> }
): number {
  const excluded = new Set<string>();
  if (options?.exclude) {
    for (const url of options.exclude) {
      if (url && typeof url === 'string' && url.startsWith('blob:')) {
        excluded.add(url);
      }
    }
  }

  const unique = new Set<string>();
  for (const url of urls) {
    if (url && typeof url === 'string' && url.startsWith('blob:') && !excluded.has(url)) {
      unique.add(url);
    }
  }

  let revokedCount = 0;
  for (const url of unique) {
    if (revokeObjectUrlSafely(url)) {
      revokedCount += 1;
    }
  }
  return revokedCount;
}

/**
 * Releases a 2D canvas GPU/RAM backing store by clearing pixels and shrinking dimensions to 0x0.
 */
export function releaseCanvasBackingStore(
  canvas: {
    width: number;
    height: number;
    getContext?: (contextId: '2d') => { clearRect?: (x: number, y: number, w: number, h: number) => void } | null;
  } | null | undefined
): boolean {
  if (!canvas) return false;
  try {
    const w = Number(canvas.width) || 0;
    const h = Number(canvas.height) || 0;
    if (w > 0 && h > 0 && typeof canvas.getContext === 'function') {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect?.(0, 0, w, h);
    }
    canvas.width = 0;
    canvas.height = 0;
    return true;
  } catch {
    return false;
  }
}

export function disposeImageBitmap(bitmap: { close?: () => void } | null | undefined): boolean {
  if (!bitmap || typeof bitmap.close !== 'function') return false;
  try {
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

export async function withDecodedImageBitmap<TBitmap extends { close?: () => void }, TResult>(
  decoder: () => Promise<TBitmap>,
  work: (bitmap: TBitmap) => Promise<TResult> | TResult
): Promise<TResult> {
  const bitmap = await decoder();
  try {
    return await work(bitmap);
  } finally {
    disposeImageBitmap(bitmap);
  }
}

export function pauseMediaElement(
  el:
    | {
        pause?: () => void;
        removeAttribute?: (qualifiedName: string) => void;
        load?: () => void;
      }
    | null
    | undefined,
  releaseSource = false
): boolean {
  if (!el) return false;
  try {
    el.pause?.();
    if (releaseSource) {
      el.removeAttribute?.('src');
      el.load?.();
    }
    return true;
  } catch {
    return false;
  }
}

export function pauseAllActiveMediaElements(exceptElement?: EventTarget | null): number {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') {
    return 0;
  }
  let pausedCount = 0;
  const elements = document.querySelectorAll<HTMLMediaElement>('video, audio');
  for (const el of elements) {
    if (exceptElement && el === exceptElement) continue;
    try {
      if (!el.paused) {
        el.pause();
        pausedCount += 1;
      }
    } catch {
      // ignore read/pause errors on detached elements
    }
  }
  return pausedCount;
}

export interface BoundedAsyncQueue {
  run<T>(task: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T>;
  pendingCount(): number;
  activeCount(): number;
}

export function createBoundedAsyncQueue(maxConcurrency: number): BoundedAsyncQueue {
  const limit = Math.max(1, Math.floor(maxConcurrency));
  let active = 0;
  const waiters: Array<{
    signal?: AbortSignal;
    start: () => void;
    reject: (err: unknown) => void;
    cleanup: () => void;
  }> = [];

  const pump = () => {
    while (active < limit && waiters.length > 0) {
      const next = waiters.shift();
      if (!next) break;
      next.cleanup();
      if (next.signal?.aborted) {
        next.reject(createAbortError());
        continue;
      }
      active += 1;
      next.start();
    }
  };

  return {
    async run<T>(task: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
      if (signal?.aborted) {
        throw createAbortError();
      }

      if (active < limit) {
        active += 1;
      } else {
        await new Promise<void>((resolve, reject) => {
          const entry = {
            signal,
            start: resolve,
            reject,
            cleanup: () => {
              if (signal) {
                signal.removeEventListener('abort', onAbort);
              }
            },
          };

          const onAbort = () => {
            const idx = waiters.indexOf(entry);
            if (idx >= 0) {
              waiters.splice(idx, 1);
            }
            entry.cleanup();
            reject(createAbortError());
          };

          if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
          }
          waiters.push(entry);
        });
      }

      try {
        if (signal?.aborted) {
          throw createAbortError();
        }
        return await task(signal);
      } finally {
        active = Math.max(0, active - 1);
        pump();
      }
    },
    pendingCount: () => waiters.length,
    activeCount: () => active,
  };
}
