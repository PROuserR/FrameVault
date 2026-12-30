/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Bounded LRU thumbnail + dimension cache and local File/Blob registry for Folder Gallery.
 * Prevents full-resolution 12–48 MP photos from decoding repeatedly in Grid/Masonry/List views,
 * remembers probed dimensions + thumbnails across folder re-picks, and supplies original
 * File/Blob bytes directly to downloads without redundant `fetch()` round-trips.
 */

import {
  dedupeImageBlobFetch,
  getCachedImageBlob,
  setCachedImageBlob,
} from '@/utils/core/clientImageCache';
import { computeThumbnailDimensions } from '@/utils/gallery/folderGalleryLogic';
import {
  createBoundedAsyncQueue,
  disposeImageBitmap,
  isAbortError,
  releaseCanvasBackingStore,
  revokeObjectUrlSafely,
} from '@/utils/media/mediaMemoryManager';

export interface CachedThumbnailMeta {
  width: number;
  height: number;
  thumbnailUrl?: string;
  thumbBytes: number;
  isObjectUrl: boolean;
}

const THUMB_CACHE_MAX_ENTRIES = 500;
const THUMB_CACHE_MAX_BYTES = 48 * 1024 * 1024; // 48 MB total compact thumbnails
const THUMB_MAX_EDGE = 480;
const MAX_CONCURRENT_IMAGE_DECODES = 3;

const IMAGE_DECODE_QUEUE = createBoundedAsyncQueue(MAX_CONCURRENT_IMAGE_DECODES);
const INFLIGHT_THUMB_REQUESTS = new Map<string, Promise<CachedThumbnailMeta>>();

const THUMBNAIL_LRU_CACHE = new Map<string, CachedThumbnailMeta>();
const LOCAL_FOLDER_BLOB_MAP = new Map<string, Blob>();
let thumbnailCacheTotalBytes = 0;

function revokeThumbIfOwned(entry?: CachedThumbnailMeta): void {
  if (!entry || !entry.isObjectUrl || !entry.thumbnailUrl) return;
  revokeObjectUrlSafely(entry.thumbnailUrl);
}

export function registerLocalFolderBlob(itemId: string, blob: Blob): void {
  if (!itemId || !blob) return;
  LOCAL_FOLDER_BLOB_MAP.set(itemId, blob);
}

export function getLocalFolderBlob(itemId: string): Blob | null {
  if (!itemId) return null;
  return LOCAL_FOLDER_BLOB_MAP.get(itemId) || null;
}

export function clearLocalFolderBlobs(): void {
  LOCAL_FOLDER_BLOB_MAP.clear();
}

export function getCachedThumbnailMeta(signature: string): CachedThumbnailMeta | null {
  if (!signature) return null;
  const entry = THUMBNAIL_LRU_CACHE.get(signature);
  if (!entry) return null;
  // Refresh LRU recency
  THUMBNAIL_LRU_CACHE.delete(signature);
  THUMBNAIL_LRU_CACHE.set(signature, entry);
  return entry;
}

export function setCachedThumbnailMeta(
  signature: string,
  meta: CachedThumbnailMeta
): void {
  if (!signature) return;
  const existing = THUMBNAIL_LRU_CACHE.get(signature);
  if (existing) {
    thumbnailCacheTotalBytes = Math.max(0, thumbnailCacheTotalBytes - existing.thumbBytes);
    if (existing.thumbnailUrl !== meta.thumbnailUrl) {
      revokeThumbIfOwned(existing);
    }
    THUMBNAIL_LRU_CACHE.delete(signature);
  }

  const safeBytes = Math.max(0, meta.thumbBytes || 0);
  while (
    THUMBNAIL_LRU_CACHE.size >= THUMB_CACHE_MAX_ENTRIES ||
    (thumbnailCacheTotalBytes + safeBytes > THUMB_CACHE_MAX_BYTES &&
      THUMBNAIL_LRU_CACHE.size > 0)
  ) {
    const oldestKey = THUMBNAIL_LRU_CACHE.keys().next().value;
    if (!oldestKey) break;
    const evicted = THUMBNAIL_LRU_CACHE.get(oldestKey);
    THUMBNAIL_LRU_CACHE.delete(oldestKey);
    if (evicted) {
      thumbnailCacheTotalBytes = Math.max(0, thumbnailCacheTotalBytes - evicted.thumbBytes);
      revokeThumbIfOwned(evicted);
    }
  }

  THUMBNAIL_LRU_CACHE.set(signature, {
    ...meta,
    thumbBytes: safeBytes,
  });
  thumbnailCacheTotalBytes += safeBytes;
}

export function clearThumbnailCache(): void {
  for (const entry of THUMBNAIL_LRU_CACHE.values()) {
    revokeThumbIfOwned(entry);
  }
  THUMBNAIL_LRU_CACHE.clear();
  thumbnailCacheTotalBytes = 0;
}

export function getThumbnailCacheStats(): {
  entries: number;
  bytes: number;
  localBlobs: number;
  queuedDecodes: number;
  activeDecodes: number;
} {
  return {
    entries: THUMBNAIL_LRU_CACHE.size,
    bytes: thumbnailCacheTotalBytes,
    localBlobs: LOCAL_FOLDER_BLOB_MAP.size,
    queuedDecodes: IMAGE_DECODE_QUEUE.pendingCount(),
    activeDecodes: IMAGE_DECODE_QUEUE.activeCount(),
  };
}

function encodeCanvasThumbnail(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  originalBytes: number
): Promise<{ blob: Blob | null }> {
  if (
    typeof document === 'undefined' ||
    srcWidth <= 0 ||
    srcHeight <= 0 ||
    Math.max(srcWidth, srcHeight) <= THUMB_MAX_EDGE
  ) {
    return Promise.resolve({ blob: null });
  }

  const target = computeThumbnailDimensions(srcWidth, srcHeight, THUMB_MAX_EDGE);
  if (target.width <= 0 || target.height <= 0) {
    return Promise.resolve({ blob: null });
  }

  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    releaseCanvasBackingStore(canvas);
    return Promise.resolve({ blob: null });
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, target.width, target.height);

  return new Promise((resolve) => {
    const finish = (blob: Blob | null) => {
      releaseCanvasBackingStore(canvas);
      resolve({ blob });
    };
    const tryFormat = (mime: string, fallbackMime?: string) => {
      try {
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size > 0 && (originalBytes <= 0 || blob.size < originalBytes * 0.9)) {
              finish(blob);
              return;
            }
            if (fallbackMime) {
              tryFormat(fallbackMime);
              return;
            }
            finish(null);
          },
          mime,
          0.82
        );
      } catch {
        if (fallbackMime) {
          tryFormat(fallbackMime);
        } else {
          finish(null);
        }
      }
    };
    tryFormat('image/webp', 'image/jpeg');
  });
}

function probeDimensionsViaHtmlImage(
  src: string,
  signal?: AbortSignal
): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || !src || signal?.aborted) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      img.onload = null;
      img.onerror = null;
    };
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!result) {
        try {
          img.src = '';
        } catch {
          // ignore
        }
      }
      resolve(result);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(null), 6000);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function decodeAndBuildThumbnailMeta(params: {
  file?: Blob;
  previewUrl: string;
  filename: string;
  signature: string;
  signal?: AbortSignal;
}): Promise<CachedThumbnailMeta> {
  const { file, previewUrl, filename, signature, signal } = params;
  const cachedAfterWait = getCachedThumbnailMeta(signature);
  if (cachedAfterWait && cachedAfterWait.width > 0 && cachedAfterWait.height > 0) {
    return cachedAfterWait;
  }

  if (signal?.aborted) {
    return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
  }

  const isAnimatedOrVector =
    /\.(?:gif|svg)(?:[?#]|$)/i.test(filename || '') ||
    Boolean(file?.type && /image\/(gif|svg)/i.test(file.type));

  // Fast path: off-thread createImageBitmap when decoding local File/Blob
  if (file && typeof createImageBitmap === 'function' && !isAnimatedOrVector) {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (signal?.aborted) {
        return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
      }
      const width = bitmap.width || 0;
      const height = bitmap.height || 0;
      let thumbnailUrl: string | undefined;
      let thumbBytes = 0;

      if (width > 0 && height > 0 && typeof URL?.createObjectURL === 'function') {
        const { blob: thumbBlob } = await encodeCanvasThumbnail(
          bitmap,
          width,
          height,
          file.size || 0
        );
        if (!signal?.aborted && thumbBlob && thumbBlob.size > 0) {
          thumbnailUrl = URL.createObjectURL(thumbBlob);
          thumbBytes = thumbBlob.size;
        }
      }

      if (signal?.aborted) {
        revokeObjectUrlSafely(thumbnailUrl);
        return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
      }

      if (width > 0 && height > 0) {
        const meta: CachedThumbnailMeta = {
          width,
          height,
          thumbnailUrl,
          thumbBytes,
          isObjectUrl: Boolean(thumbnailUrl),
        };
        setCachedThumbnailMeta(signature, meta);
        return meta;
      }
    } catch {
      // Fallback to HTMLImageElement below
    } finally {
      disposeImageBitmap(bitmap);
      bitmap = null;
    }
  }

  if (signal?.aborted) {
    return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
  }

  const imgEl = await probeDimensionsViaHtmlImage(previewUrl, signal);
  if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight || signal?.aborted) {
    return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
  }

  const width = imgEl.naturalWidth;
  const height = imgEl.naturalHeight;
  let thumbnailUrl: string | undefined;
  let thumbBytes = 0;

  if (!isAnimatedOrVector && typeof URL?.createObjectURL === 'function') {
    try {
      const { blob: thumbBlob } = await encodeCanvasThumbnail(
        imgEl,
        width,
        height,
        file?.size || 0
      );
      if (!signal?.aborted && thumbBlob && thumbBlob.size > 0) {
        thumbnailUrl = URL.createObjectURL(thumbBlob);
        thumbBytes = thumbBlob.size;
      }
    } catch {
      // Cross-origin or canvas error — fall back cleanly to original previewUrl
    }
  }

  try {
    imgEl.src = '';
  } catch {
    // ignore
  }

  if (signal?.aborted) {
    revokeObjectUrlSafely(thumbnailUrl);
    return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
  }

  const meta: CachedThumbnailMeta = {
    width,
    height,
    thumbnailUrl,
    thumbBytes,
    isObjectUrl: Boolean(thumbnailUrl),
  };
  setCachedThumbnailMeta(signature, meta);
  return meta;
}

/**
 * Decodes a local image File/Blob through a bounded 3-worker queue to read `{ width, height }`
 * and generate a compact <=480px thumbnail `blob:` URL (preserving GIF animations & SVGs without rasterizing).
 */
export async function extractDimensionsAndThumbnail(params: {
  file?: Blob;
  previewUrl: string;
  filename: string;
  signature: string;
  signal?: AbortSignal;
}): Promise<CachedThumbnailMeta> {
  const { file, previewUrl, filename, signature, signal } = params;

  const cached = getCachedThumbnailMeta(signature);
  if (cached && cached.width > 0 && cached.height > 0) {
    return cached;
  }

  if (signal?.aborted) {
    return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
  }

  if (!signal) {
    const existingInflight = INFLIGHT_THUMB_REQUESTS.get(signature);
    if (existingInflight) {
      return existingInflight;
    }
  }

  const task = IMAGE_DECODE_QUEUE.run(
    () =>
      decodeAndBuildThumbnailMeta({
        file,
        previewUrl,
        filename,
        signature,
        signal,
      }),
    signal
  )
    .catch((err) => {
      if (isAbortError(err)) {
        return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
      }
      return { width: 0, height: 0, thumbBytes: 0, isObjectUrl: false };
    })
    .finally(() => {
      if (!signal && INFLIGHT_THUMB_REQUESTS.get(signature) === task) {
        INFLIGHT_THUMB_REQUESTS.delete(signature);
      }
    });

  if (!signal) {
    INFLIGHT_THUMB_REQUESTS.set(signature, task);
  }
  return task;
}

/**
 * On-demand lazy thumbnail loader for visible cards in large local folders.
 */
export async function requestLocalFolderThumbnail(params: {
  itemId: string;
  previewUrl: string;
  filename: string;
  signature: string;
  signal?: AbortSignal;
}): Promise<CachedThumbnailMeta> {
  const cached = getCachedThumbnailMeta(params.signature);
  if (cached && cached.width > 0 && cached.height > 0) {
    return cached;
  }
  const file = getLocalFolderBlob(params.itemId) || undefined;
  return extractDimensionsAndThumbnail({
    file,
    previewUrl: params.previewUrl,
    filename: params.filename,
    signature: params.signature,
    signal: params.signal,
  });
}

/**
 * Decodes a local image Blob once through the bounded decode queue to extract `{ width, height }`
 * and generate a compact <=maxEdge WebP/JPEG Blob suitable for durable SQLite caching of large folders.
 */
export async function encodeCompactStorageThumbnail(params: {
  file: Blob;
  filename: string;
  signature: string;
  maxEdge?: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob | null; width: number; height: number }> {
  const { file, filename, signature, maxEdge = THUMB_MAX_EDGE, signal } = params;
  const isAnimatedOrVector =
    /\.(?:gif|svg)(?:[?#]|$)/i.test(filename || '') ||
    Boolean(file.type && /image\/(gif|svg)/i.test(file.type));

  if (isAnimatedOrVector || signal?.aborted) {
    return { blob: null, width: 0, height: 0 };
  }

  return IMAGE_DECODE_QUEUE.run(async () => {
    let source: CanvasImageSource | null = null;
    let width = 0;
    let height = 0;
    let bitmapToClose: ImageBitmap | null = null;
    let tempObjectUrl: string | null = null;
    let canvas: HTMLCanvasElement | null = null;

    try {
      if (typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(file);
          source = bitmap;
          bitmapToClose = bitmap;
          width = bitmap.width || 0;
          height = bitmap.height || 0;
        } catch {
          // Fallback to HTMLImageElement below
        }
      }

      if ((!source || width <= 0 || height <= 0) && typeof URL?.createObjectURL === 'function') {
        tempObjectUrl = URL.createObjectURL(file);
        const imgEl = await probeDimensionsViaHtmlImage(tempObjectUrl, signal);
        if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
          source = imgEl;
          width = imgEl.naturalWidth;
          height = imgEl.naturalHeight;
        }
      }

      if (!source || width <= 0 || height <= 0 || typeof document === 'undefined' || signal?.aborted) {
        return { blob: null, width, height };
      }

      const target = computeThumbnailDimensions(width, height, maxEdge);
      const outW = target.width > 0 ? target.width : width;
      const outH = target.height > 0 ? target.height : height;
      canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { blob: null, width, height };
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, outW, outH);

      const activeCanvas = canvas;
      const blob = await new Promise<Blob | null>((resolve) => {
        const tryFormat = (mime: string, fallbackMime?: string) => {
          try {
            activeCanvas.toBlob(
              (b) => {
                if (b && b.size > 0 && (file.size <= 0 || b.size < file.size)) {
                  resolve(b);
                  return;
                }
                if (fallbackMime) {
                  tryFormat(fallbackMime);
                  return;
                }
                resolve(null);
              },
              mime,
              0.78
            );
          } catch {
            if (fallbackMime) tryFormat(fallbackMime);
            else resolve(null);
          }
        };
        tryFormat('image/webp', 'image/jpeg');
      });

      if (blob && blob.size > 0 && typeof URL?.createObjectURL === 'function' && signature) {
        const existing = getCachedThumbnailMeta(signature);
        if (!existing || !existing.thumbnailUrl) {
          setCachedThumbnailMeta(signature, {
            width,
            height,
            thumbnailUrl: URL.createObjectURL(blob),
            thumbBytes: blob.size,
            isObjectUrl: true,
          });
        }
      }

      return { blob, width, height };
    } finally {
      releaseCanvasBackingStore(canvas);
      disposeImageBitmap(bitmapToClose);
      bitmapToClose = null;
      revokeObjectUrlSafely(tempObjectUrl);
    }
  }, signal).catch(() => ({ blob: null, width: 0, height: 0 }));
}

/**
 * Resolves the original `Blob` for a Folder Gallery item using zero-network caches first:
 * 1) Direct local File/Blob reference, 2) `clientImageCache` RAM cache,
 * 3) `fetch(..., { cache: 'force-cache' })` which also warms `clientImageCache` for later reuse.
 */
export async function resolveFolderItemBlob(
  itemId: string,
  previewUrl: string
): Promise<Blob | null> {
  const localBlob = getLocalFolderBlob(itemId);
  if (localBlob && localBlob.size > 0) {
    return localBlob;
  }

  const ramBlob = getCachedImageBlob(previewUrl);
  if (ramBlob && ramBlob.size > 0) {
    return ramBlob;
  }

  if (!previewUrl || typeof fetch !== 'function') return null;

  return dedupeImageBlobFetch(previewUrl, async () => {
    try {
      const resp = await fetch(previewUrl, { cache: 'force-cache' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (blob && blob.size > 0) {
        setCachedImageBlob(previewUrl, blob);
        return blob;
      }
      return null;
    } catch {
      return null;
    }
  });
}
