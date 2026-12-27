/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { getBackgroundJobQueue } from '@/server/jobQueue';
import {
  isTerminalJobStatus,
  type BackgroundJobEvent,
} from '@/utils/core/backgroundJobTypes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function encodeSseFrame(event: string, data: unknown): Uint8Array {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  return new TextEncoder().encode(payload);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const queue = getBackgroundJobQueue();
  const initialJob = queue.getJob(id);
  if (!initialJob) {
    return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  }

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: (() => void) | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

      const closeStream = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        req.signal.removeEventListener('abort', closeStream);
        try {
          controller.close();
        } catch {
          // Stream already closed by consumer
        }
      };

      cleanup = closeStream;
      req.signal.addEventListener('abort', closeStream, { once: true });

      const pushEvent = (evt: BackgroundJobEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encodeSseFrame(evt.type, evt));
        } catch {
          closeStream();
          return;
        }
        if (
          evt.type === 'completed' ||
          evt.type === 'failed' ||
          evt.type === 'cancelled' ||
          (evt.type === 'snapshot' && isTerminalJobStatus(evt.job.status))
        ) {
          closeStream();
        }
      };

      // Subscribe before emitting snapshot to avoid missing state transitions between read and subscribe
      unsubscribe = queue.subscribe(id, pushEvent);
      const latest = queue.getJob(id);
      if (!latest) {
        closeStream();
        return;
      }

      pushEvent({
        type: 'snapshot',
        job: latest,
        timestamp: Date.now(),
      });

      if (!closed) {
        heartbeatTimer = setInterval(() => {
          if (closed) return;
          try {
            controller.enqueue(new TextEncoder().encode(': heartbeat\n\n'));
          } catch {
            closeStream();
          }
        }, 15_000);
        heartbeatTimer.unref?.();
      }
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
