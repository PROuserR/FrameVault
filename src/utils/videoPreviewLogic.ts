/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript helpers for client-side video poster thumbnails, hover scrubbing,
 * blank-frame detection, and seek-bar preview frame caching.
 * Zero DOM dependencies so all logic runs cleanly under `tsx --test` / `node:test`.
 */

export const VIDEO_POSTER_MAX_WIDTH = 360;
export const VIDEO_POSTER_SEEK_FRACTION = 0.15;
export const VIDEO_POSTER_FALLBACK_FRACTION = 0.35;
export const VIDEO_SEEK_PREVIEW_MAX_WIDTH = 160;

/**
 * Picks a representative timestamp for a video poster thumbnail while avoiding
 * black fade-in intro frames at t = 0 and never overshooting past the end.
 */
export function computePosterSeekTime(durationSec: number, fraction = VIDEO_POSTER_SEEK_FRACTION): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  if (durationSec < 0.6) return Math.max(0, durationSec * 0.5);
  const clampedFraction = Math.max(0, Math.min(0.95, fraction));
  const raw = durationSec * clampedFraction;
  const minSafe = Math.min(0.35, durationSec * 0.1);
  const maxSafe = Math.max(0, durationSec - 0.1);
  return Math.round(Math.max(minSafe, Math.min(maxSafe, raw)) * 100) / 100;
}

/**
 * Computes scaled thumbnail dimensions preserving aspect ratio without upscaling.
 */
export function computeScaledPreviewSize(
  videoWidth: number,
  videoHeight: number,
  maxWidth = VIDEO_POSTER_MAX_WIDTH
): { width: number; height: number } {
  const safeMax = Number.isFinite(maxWidth) && maxWidth > 0 ? Math.round(maxWidth) : VIDEO_POSTER_MAX_WIDTH;
  if (!Number.isFinite(videoWidth) || !Number.isFinite(videoHeight) || videoWidth <= 0 || videoHeight <= 0) {
    return { width: safeMax, height: Math.round((safeMax * 9) / 16) };
  }
  const scale = Math.min(1, safeMax / videoWidth);
  return {
    width: Math.max(1, Math.round(videoWidth * scale)),
    height: Math.max(1, Math.round(videoHeight * scale)),
  };
}

/**
 * Quantizes a seek-bar hover timestamp into a cache bucket so scrubbing across
 * the timeline reuses nearby preview frames smoothly without redundant seeks.
 */
export function computeSeekPreviewBucketKey(
  videoUrl: string,
  timeSec: number,
  durationSec: number
): string {
  const safeTime = Number.isFinite(timeSec) && timeSec > 0 ? timeSec : 0;
  const safeDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const stepSec = safeDur > 0 ? Math.max(0.25, Math.min(2, safeDur / 30)) : 0.5;
  const bucket = Math.round(safeTime / stepSec);
  return `${videoUrl}#${bucket}`;
}

/**
 * Converts a normalized horizontal pointer ratio `[0, 1]` into a clamped preview timestamp.
 */
export function computeScrubTimeFromRatio(ratio: number, durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  const clamped = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  return Math.round(clamped * durationSec * 100) / 100;
}

/**
 * Checks whether an RGBA pixel sample appears completely blank (nearly uniform solid
 * black or solid white fade frame) so poster extraction can try a later timestamp.
 */
export function isFrameLikelyBlank(rgbaSample: ArrayLike<number>): boolean {
  const len = rgbaSample.length;
  if (len < 16) return false;

  let count = 0;
  let sumLum = 0;
  let sumSq = 0;
  for (let i = 0; i + 3 < len; i += 4) {
    const a = rgbaSample[i + 3];
    if (a < 10) continue;
    const lum = 0.2126 * rgbaSample[i] + 0.7152 * rgbaSample[i + 1] + 0.0722 * rgbaSample[i + 2];
    sumLum += lum;
    sumSq += lum * lum;
    count++;
  }
  if (count === 0) return true;
  const mean = sumLum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  const stdDev = Math.sqrt(variance);
  return stdDev < 6 && (mean < 16 || mean > 240);
}
