/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  snapThumbWidth,
  type AllowedThumbWidth,
} from '@/utils/gallery/mediaThumbUrl';
import { withWorkloadLimit } from './workloadGovernor.ts';

export type NegotiatedThumbFormat = 'webp' | 'avif';

export interface ParsedThumbRequest {
  enabled: boolean;
  width: AllowedThumbWidth;
  format: NegotiatedThumbFormat;
}

const OPTIMIZABLE_RASTER_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/tiff',
  'image/bmp',
]);

export function isOptimizableRasterMime(mimeType: string | undefined | null): boolean {
  if (!mimeType) return false;
  const base = mimeType.split(';', 1)[0].trim().toLowerCase();
  return OPTIMIZABLE_RASTER_MIMES.has(base);
}

export function negotiateThumbFormat(
  fmtParam: string | null | undefined,
  acceptHeader: string | null | undefined
): NegotiatedThumbFormat {
  const fmt = (fmtParam || 'auto').trim().toLowerCase();
  if (fmt === 'avif') return 'avif';
  if (fmt === 'webp') return 'webp';
  const accept = (acceptHeader || '').toLowerCase();
  if (accept.includes('image/avif')) return 'avif';
  return 'webp';
}

export function parseThumbRequest(
  searchParams: URLSearchParams,
  acceptHeader?: string | null
): ParsedThumbRequest {
  const enabled = searchParams.get('thumb') === '1';
  const rawW = searchParams.get('w');
  const parsedW = rawW ? Number.parseInt(rawW, 10) : 640;
  const width = snapThumbWidth(Number.isFinite(parsedW) ? parsedW : 640);
  const format = negotiateThumbFormat(searchParams.get('fmt'), acceptHeader);
  return { enabled, width, format };
}

export function buildThumbCacheKey(params: {
  namespace: string;
  id: string;
  width: AllowedThumbWidth;
  format: NegotiatedThumbFormat;
  sourceByteLength: number;
  versionHint?: string | number;
}): string {
  return `${params.namespace}|${params.id}|${params.width}|${params.format}|${params.sourceByteLength}|${params.versionHint ?? ''}`;
}

interface ThumbCacheEntry {
  buffer: Buffer;
  contentType: string;
  etag: string;
  byteLength: number;
}

export interface OptimizedThumbResult {
  buffer: Buffer;
  contentType: string;
  etag: string;
  cacheHit: boolean;
  optimized: boolean;
}

const MAX_CACHE_ENTRIES = 180;
const MAX_CACHE_BYTES = 32 * 1024 * 1024;

const globalThumbState = globalThis as typeof globalThis & {
  __fvThumbCache?: Map<string, ThumbCacheEntry>;
  __fvThumbCacheBytes?: number;
  __fvThumbInFlight?: Map<string, Promise<OptimizedThumbResult>>;
};

function getCache(): Map<string, ThumbCacheEntry> {
  if (!globalThumbState.__fvThumbCache) {
    globalThumbState.__fvThumbCache = new Map();
    globalThumbState.__fvThumbCacheBytes = 0;
  }
  return globalThumbState.__fvThumbCache;
}

function getInFlight(): Map<string, Promise<OptimizedThumbResult>> {
  if (!globalThumbState.__fvThumbInFlight) {
    globalThumbState.__fvThumbInFlight = new Map();
  }
  return globalThumbState.__fvThumbInFlight;
}

function readCache(key: string): ThumbCacheEntry | null {
  const cache = getCache();
  const entry = cache.get(key);
  if (!entry) return null;
  // Touch entry for LRU order
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

function writeCache(key: string, entry: ThumbCacheEntry): void {
  const cache = getCache();
  const existing = cache.get(key);
  if (existing) {
    globalThumbState.__fvThumbCacheBytes =
      (globalThumbState.__fvThumbCacheBytes || 0) - existing.byteLength;
    cache.delete(key);
  }
  while (
    cache.size >= MAX_CACHE_ENTRIES ||
    (globalThumbState.__fvThumbCacheBytes || 0) + entry.byteLength > MAX_CACHE_BYTES
  ) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    const oldest = cache.get(oldestKey);
    if (oldest) {
      globalThumbState.__fvThumbCacheBytes =
        (globalThumbState.__fvThumbCacheBytes || 0) - oldest.byteLength;
    }
    cache.delete(oldestKey);
  }
  cache.set(key, entry);
  globalThumbState.__fvThumbCacheBytes =
    (globalThumbState.__fvThumbCacheBytes || 0) + entry.byteLength;
}

export async function encodeOptimizedThumbnailBuffer(
  sourceBuffer: Buffer,
  width: AllowedThumbWidth,
  format: NegotiatedThumbFormat
): Promise<{ buffer: Buffer; contentType: string; etag: string }> {
  return withWorkloadLimit('sharp', async () => {
    const pipeline = sharp(sourceBuffer, {
      animated: false,
      sequentialRead: true,
      failOn: 'none',
      limitInputPixels: 268_402_689,
    })
      .rotate()
      .resize({
        width,
        height: width,
        fit: 'inside',
        withoutEnlargement: true,
      });

    const thumbBuf =
      format === 'avif'
        ? await pipeline.avif({ quality: 54, effort: 3 }).toBuffer()
        : await pipeline.webp({ quality: 78, effort: 4 }).toBuffer();

    const contentType = format === 'avif' ? 'image/avif' : 'image/webp';
    const digest = crypto.createHash('sha1').update(thumbBuf).digest('hex').slice(0, 16);
    const etag = `"fv-t-${format}-${width}-${digest}"`;
    return { buffer: thumbBuf, contentType, etag };
  });
}

export function getCachedOptimizedThumb(cacheKey: string): OptimizedThumbResult | null {
  const hit = readCache(cacheKey);
  if (!hit) return null;
  return {
    buffer: hit.buffer,
    contentType: hit.contentType,
    etag: hit.etag,
    cacheHit: true,
    optimized: true,
  };
}

export async function getOrCreateOptimizedThumb(params: {
  cacheKey: string;
  sourceBuffer: Buffer;
  sourceMime: string;
  width: AllowedThumbWidth;
  format: NegotiatedThumbFormat;
}): Promise<OptimizedThumbResult> {
  if (!isOptimizableRasterMime(params.sourceMime)) {
    return {
      buffer: params.sourceBuffer,
      contentType: params.sourceMime,
      etag: `"fv-orig-${crypto.createHash('sha1').update(params.sourceBuffer).digest('hex').slice(0, 16)}"`,
      cacheHit: false,
      optimized: false,
    };
  }

  const cached = readCache(params.cacheKey);
  if (cached) {
    return {
      buffer: cached.buffer,
      contentType: cached.contentType,
      etag: cached.etag,
      cacheHit: true,
      optimized: true,
    };
  }

  const inFlight = getInFlight();
  const pending = inFlight.get(params.cacheKey);
  if (pending) {
    const res = await pending;
    return { ...res, cacheHit: true };
  }

  const work = (async (): Promise<OptimizedThumbResult> => {
    try {
      const encoded = await encodeOptimizedThumbnailBuffer(
        params.sourceBuffer,
        params.width,
        params.format
      );
      writeCache(params.cacheKey, {
        ...encoded,
        byteLength: encoded.buffer.byteLength,
      });
      return {
        ...encoded,
        cacheHit: false,
        optimized: true,
      };
    } catch {
      const digest = crypto.createHash('sha1').update(params.sourceBuffer).digest('hex').slice(0, 16);
      return {
        buffer: params.sourceBuffer,
        contentType: params.sourceMime,
        etag: `"fv-fallback-${digest}"`,
        cacheHit: false,
        optimized: false,
      };
    } finally {
      inFlight.delete(params.cacheKey);
    }
  })();

  inFlight.set(params.cacheKey, work);
  return work;
}
