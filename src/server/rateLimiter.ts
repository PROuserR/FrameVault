/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Lightweight in-memory sliding-window rate limiter and safe NDJSON stream helpers
 * for API reliability and abuse protection.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const RATE_LIMIT_BUCKETS = new Map<string, number[]>();
const MAX_BUCKETS = 5000;

export function consumeRateLimit(
  key: string,
  options: { windowMs: number; maxRequests: number; nowMs?: number }
): RateLimitResult {
  const now = options.nowMs ?? Date.now();
  const windowStart = now - options.windowMs;

  if (RATE_LIMIT_BUCKETS.size > MAX_BUCKETS) {
    for (const [bucketKey, timestamps] of RATE_LIMIT_BUCKETS.entries()) {
      const fresh = timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) {
        RATE_LIMIT_BUCKETS.delete(bucketKey);
      } else {
        RATE_LIMIT_BUCKETS.set(bucketKey, fresh);
      }
      if (RATE_LIMIT_BUCKETS.size <= Math.floor(MAX_BUCKETS * 0.75)) break;
    }
  }

  const prev = RATE_LIMIT_BUCKETS.get(key) || [];
  const active = prev.filter((ts) => ts > windowStart);

  if (active.length >= options.maxRequests) {
    const oldestInWindow = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + options.windowMs - now) / 1000));
    RATE_LIMIT_BUCKETS.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(now);
  RATE_LIMIT_BUCKETS.set(key, active);
  return {
    allowed: true,
    remaining: Math.max(0, options.maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

export function clearRateLimitBuckets(): void {
  RATE_LIMIT_BUCKETS.clear();
}

export function extractClientRateLimitKey(req: Request, scope: string): string {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const realIp = req.headers.get('x-real-ip') || '';
  const ip = (forwarded.split(',')[0] || realIp || 'local').trim().slice(0, 80);
  return `${scope}:${ip || 'local'}`;
}

/**
 * Reads a JSON request body safely with an explicit byte cap (returns null if invalid/oversized).
 */
export async function readJsonBodyWithLimit<T = Record<string, unknown>>(
  req: Request,
  maxBytes: number
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload too large.' };
  }

  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload too large.' };
    }
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

/**
 * Wraps a `ReadableStreamDefaultController` so aborted or already-closed client streams
 * never throw uncaught controller state errors.
 */
export function createSafeNdjsonSender(
  controller: ReadableStreamDefaultController<Uint8Array>,
  signal?: AbortSignal
): {
  send: (payload: Record<string, unknown>) => boolean;
  close: () => void;
  isClosed: () => boolean;
} {
  const encoder = new TextEncoder();
  let closed = false;

  const isClosed = () => closed || Boolean(signal?.aborted);

  const send = (payload: Record<string, unknown>): boolean => {
    if (isClosed()) return false;
    try {
      controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      return true;
    } catch {
      closed = true;
      return false;
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      controller.close();
    } catch {
      // already closed or errored
    }
  };

  return { send, close, isClosed };
}
