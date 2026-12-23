/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript helpers for in-player Video-to-GIF clip extraction:
 * smart default trim window (honoring A-B loops), output sizing, boomerang
 * frame sequencing, and clean output filenames. Zero DOM dependencies.
 */

import { deriveClipBaseFilename, sanitizeVideoTimeRange, type VideoTimeRange } from '@/utils/media/videoClipLogic';

export type GifExportPlaybackMode = 'loop' | 'boomerang';

export const GIF_EXPORT_FPS_OPTIONS = [6, 8, 10, 12, 15] as const;
export const GIF_EXPORT_WIDTH_OPTIONS = [320, 480, 640, 0] as const; // 0 = original (capped)
export const GIF_EXPORT_MAX_ORIGINAL_WIDTH = 800;
export const GIF_EXPORT_MAX_FRAMES = 90;

/**
 * Picks a smart initial `[startSec, endSec]` trim window for GIF export.
 * Uses the active A-B loop when present; otherwise centers a ~3s clip around `currentTimeSec`.
 */
export function computeDefaultGifClipRange(
  currentTimeSec: number,
  durationSec: number,
  loopA: number | null,
  loopB: number | null,
  defaultWindowSec = 3
): VideoTimeRange {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { startSec: 0, endSec: 0, durationSec: 0 };
  }

  if (
    loopA !== null &&
    loopB !== null &&
    Number.isFinite(loopA) &&
    Number.isFinite(loopB) &&
    loopB > loopA + 0.15
  ) {
    return sanitizeVideoTimeRange(loopA, loopB, durationSec, { maxClipSec: 15 });
  }

  const safeWindow = Math.min(durationSec, Math.max(0.5, defaultWindowSec));
  const safeCurrent = Number.isFinite(currentTimeSec) ? Math.max(0, Math.min(durationSec, currentTimeSec)) : 0;
  let start = safeCurrent;
  if (start + safeWindow > durationSec) {
    start = Math.max(0, durationSec - safeWindow);
  }
  const end = Math.min(durationSec, start + safeWindow);
  return sanitizeVideoTimeRange(start, end, durationSec, { maxClipSec: 15 });
}

/**
 * Computes even, aspect-preserving GIF export dimensions. When `targetWidth === 0`
 * (Original), caps safely at `GIF_EXPORT_MAX_ORIGINAL_WIDTH` to avoid browser memory spikes.
 */
export function computeGifOutputDimensions(
  videoWidth: number,
  videoHeight: number,
  targetWidth: number
): { width: number; height: number } {
  const safeW = Number.isFinite(videoWidth) && videoWidth > 0 ? videoWidth : 640;
  const safeH = Number.isFinite(videoHeight) && videoHeight > 0 ? videoHeight : 360;
  const maxW =
    targetWidth > 0 && Number.isFinite(targetWidth)
      ? Math.min(GIF_EXPORT_MAX_ORIGINAL_WIDTH, Math.round(targetWidth))
      : GIF_EXPORT_MAX_ORIGINAL_WIDTH;
  const scale = Math.min(1, maxW / safeW);
  const w = Math.max(2, Math.round((safeW * scale) / 2) * 2);
  const h = Math.max(2, Math.round((safeH * scale) / 2) * 2);
  return { width: w, height: h };
}

/**
 * Orders extracted frames for forward loop or ping-pong boomerang playback
 * without duplicating the turnaround endpoints.
 */
export function buildGifExportSequence<T>(frames: T[], mode: GifExportPlaybackMode): T[] {
  if (mode !== 'boomerang' || frames.length <= 2) {
    return frames.slice();
  }
  const reverseInner = frames.slice(1, frames.length - 1).reverse();
  return frames.concat(reverseInner);
}

/**
 * Builds a clean `.gif` filename embedding the trimmed start/end seconds.
 */
export function buildExtractedGifFilename(
  sourceFilename: string,
  startSec: number,
  endSec: number
): string {
  const base = deriveClipBaseFilename(sourceFilename);
  const s = Math.max(0, Number.isFinite(startSec) ? startSec : 0).toFixed(1);
  const e = Math.max(0, Number.isFinite(endSec) ? endSec : 0).toFixed(1);
  return `${base}_${s}s-${e}s.gif`;
}
