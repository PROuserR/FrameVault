'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  VIDEO_POSTER_FALLBACK_FRACTION,
  VIDEO_POSTER_MAX_WIDTH,
  VIDEO_POSTER_SEEK_FRACTION,
  computePosterSeekTime,
  computeScaledPreviewSize,
  isFrameLikelyBlank,
} from '@/utils/media/videoPreviewLogic';
import {
  pauseMediaElement,
  releaseCanvasBackingStore,
} from '@/utils/media/mediaMemoryManager';

export interface VideoPosterEntry {
  thumbnailUrl: string;
  durationSec: number;
  width: number;
  height: number;
}

const MAX_CACHE_ENTRIES = 240;
const MAX_CONCURRENT_DECODERS = 2;
const EXTRACTION_TIMEOUT_MS = 10000;

const posterCache = new Map<string, VideoPosterEntry>();
const failedCache = new Set<string>();
const subscribers = new Map<string, Set<(entry: VideoPosterEntry | null) => void>>();
const queue: string[] = [];
const queuedSet = new Set<string>();
const activeSet = new Set<string>();

function setCacheEntry(url: string, entry: VideoPosterEntry) {
  if (posterCache.has(url)) {
    posterCache.delete(url);
  }
  posterCache.set(url, entry);
  if (posterCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = posterCache.keys().next().value;
    if (oldestKey) posterCache.delete(oldestKey);
  }
}

function notifySubscribers(url: string, entry: VideoPosterEntry | null) {
  const subs = subscribers.get(url);
  if (!subs) return;
  for (const cb of Array.from(subs)) {
    cb(entry);
  }
}

function cleanupVideoElement(video: HTMLVideoElement) {
  pauseMediaElement(video, true);
}

function captureVideoPosterFrame(url: string): Promise<VideoPosterEntry | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !url) {
      resolve(null);
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    // Only set crossOrigin for http(s) URLs; blob:/data: URLs ignore/avoid unnecessary CORS checks
    if (!url.startsWith('blob:') && !url.startsWith('data:')) {
      video.crossOrigin = 'anonymous';
    }

    let settled = false;
    let triedFallbackSeek = false;
    let metaDuration = 0;

    const timer = setTimeout(() => {
      finish(null);
    }, EXTRACTION_TIMEOUT_MS);

    const finish = (result: VideoPosterEntry | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);
      cleanupVideoElement(video);
      resolve(result);
    };

    const handleError = () => {
      finish(null);
    };

    const drawAndCheckFrame = (): { dataUrl: string; isBlank: boolean } | null => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;

      let canvas: HTMLCanvasElement | null = null;
      let sampleCanvas: HTMLCanvasElement | null = null;
      try {
        const size = computeScaledPreviewSize(vw, vh, VIDEO_POSTER_MAX_WIDTH);
        canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, size.width, size.height);

        let isBlank = false;
        try {
          sampleCanvas = document.createElement('canvas');
          sampleCanvas.width = 24;
          sampleCanvas.height = 14;
          const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (sCtx) {
            sCtx.drawImage(canvas, 0, 0, 24, 14);
            const pixels = sCtx.getImageData(0, 0, 24, 14).data;
            isBlank = isFrameLikelyBlank(pixels);
          }
        } catch {
          isBlank = false;
        }

        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        return { dataUrl, isBlank };
      } catch {
        // Canvas tainted by cross-origin headers or unsupported codec
        return null;
      } finally {
        releaseCanvasBackingStore(sampleCanvas);
        releaseCanvasBackingStore(canvas);
      }
    };

    const handleSeeked = () => {
      const captured = drawAndCheckFrame();
      if (!captured) {
        finish(null);
        return;
      }

      if (captured.isBlank && !triedFallbackSeek && metaDuration > 1.2) {
        triedFallbackSeek = true;
        try {
          video.currentTime = computePosterSeekTime(metaDuration, VIDEO_POSTER_FALLBACK_FRACTION);
          return;
        } catch {
          // Fall through and return the frame we already captured
        }
      }

      finish({
        thumbnailUrl: captured.dataUrl,
        durationSec: metaDuration,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
      });
    };

    const handleLoadedMetadata = () => {
      metaDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const targetTime = computePosterSeekTime(metaDuration, VIDEO_POSTER_SEEK_FRACTION);

      if (targetTime <= 0.02 || metaDuration === 0) {
        // Already at first frame; wait briefly for frame decode
        requestAnimationFrame(() => {
          const captured = drawAndCheckFrame();
          if (captured) {
            finish({
              thumbnailUrl: captured.dataUrl,
              durationSec: metaDuration,
              width: video.videoWidth || 0,
              height: video.videoHeight || 0,
            });
          } else {
            try {
              video.currentTime = Math.min(0.1, metaDuration || 0);
            } catch {
              finish(null);
            }
          }
        });
        return;
      }

      try {
        video.currentTime = targetTime;
      } catch {
        finish(null);
      }
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('seeked', handleSeeked);
    video.addEventListener('error', handleError);
    video.src = url;
  });
}

function pumpQueue() {
  while (activeSet.size < MAX_CONCURRENT_DECODERS && queue.length > 0) {
    const nextUrl = queue.shift();
    if (!nextUrl) break;
    queuedSet.delete(nextUrl);

    if (posterCache.has(nextUrl)) {
      notifySubscribers(nextUrl, posterCache.get(nextUrl) || null);
      continue;
    }
    if (failedCache.has(nextUrl)) {
      notifySubscribers(nextUrl, null);
      continue;
    }

    activeSet.add(nextUrl);
    void captureVideoPosterFrame(nextUrl).then((entry) => {
      activeSet.delete(nextUrl);
      if (entry) {
        setCacheEntry(nextUrl, entry);
      } else {
        failedCache.add(nextUrl);
      }
      notifySubscribers(nextUrl, entry);
      pumpQueue();
    });
  }
}

export function getCachedVideoPoster(url: string | undefined): VideoPosterEntry | null {
  if (!url) return null;
  return posterCache.get(url) ?? null;
}

export function requestVideoPoster(url: string) {
  if (!url || posterCache.has(url) || failedCache.has(url)) return;
  if (activeSet.has(url) || queuedSet.has(url)) return;
  queuedSet.add(url);
  queue.push(url);
  pumpQueue();
}

export function cancelQueuedVideoPoster(url: string): boolean {
  if (!url || !queuedSet.has(url)) return false;
  queuedSet.delete(url);
  const idx = queue.indexOf(url);
  if (idx >= 0) {
    queue.splice(idx, 1);
    return true;
  }
  return false;
}

export function useVideoPosterPreview(
  previewUrl: string | undefined,
  existingThumbnailUrl: string | undefined,
  enabled: boolean
): { entry: VideoPosterEntry | null; failed: boolean } {
  const [entry, setEntry] = useState<VideoPosterEntry | null>(() =>
    existingThumbnailUrl || !previewUrl ? null : getCachedVideoPoster(previewUrl)
  );
  const [failed, setFailed] = useState<boolean>(() =>
    previewUrl ? failedCache.has(previewUrl) : false
  );

  useEffect(() => {
    if (existingThumbnailUrl || !previewUrl) {
      setEntry(null);
      setFailed(false);
      return;
    }

    const cached = getCachedVideoPoster(previewUrl);
    if (cached) {
      setEntry(cached);
      setFailed(false);
      return;
    }
    if (failedCache.has(previewUrl)) {
      setEntry(null);
      setFailed(true);
      return;
    }

    if (!enabled) return;

    let subs = subscribers.get(previewUrl);
    if (!subs) {
      subs = new Set();
      subscribers.set(previewUrl, subs);
    }

    const handleResult = (res: VideoPosterEntry | null) => {
      if (res) {
        setEntry(res);
        setFailed(false);
      } else {
        setFailed(true);
      }
    };

    subs.add(handleResult);
    requestVideoPoster(previewUrl);

    return () => {
      subs?.delete(handleResult);
      if (subs && subs.size === 0) {
        subscribers.delete(previewUrl);
        cancelQueuedVideoPoster(previewUrl);
      }
    };
  }, [previewUrl, existingThumbnailUrl, enabled]);

  return { entry, failed };
}
