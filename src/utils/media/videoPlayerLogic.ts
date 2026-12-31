/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript helpers for the full-featured video player: playback rates,
 * aspect/fit modes, live color/transform CSS builders, A-B looping, buffered timeline
 * segments, SRT-to-WebVTT subtitle conversion, snapshot filenames, and scrubbing math.
 * Zero DOM dependencies so all logic runs cleanly under `tsx --test` / `node:test`.
 */

import { formatMediaDuration } from '@/utils/gallery/folderGalleryLogic';

export const VIDEO_PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

export type VideoFitMode = 'contain' | 'cover' | 'fill';

export const VIDEO_FIT_MODES: readonly VideoFitMode[] = ['contain', 'cover', 'fill'] as const;

export const VIDEO_FIT_MODE_LABELS: Record<VideoFitMode, string> = {
  contain: 'Fit',
  cover: 'Crop Fill',
  fill: 'Stretch',
};

export interface VideoAdjustments {
  brightness: number; // 0.5 to 1.8 (1 = neutral)
  contrast: number; // 0.5 to 1.8 (1 = neutral)
  saturation: number; // 0 to 2 (1 = neutral)
  flipH: boolean;
}

export const DEFAULT_VIDEO_ADJUSTMENTS: VideoAdjustments = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  flipH: false,
};

export interface BufferedSegmentPercent {
  startPct: number;
  widthPct: number;
}

/** Clamps volume safely within `[0, 1]`. */
export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

/** Clamps playback time safely within `[0, duration]` (when duration > 0). */
export function clampMediaTime(timeSec: number, durationSec: number): number {
  if (!Number.isFinite(timeSec) || timeSec <= 0) return 0;
  if (Number.isFinite(durationSec) && durationSec > 0) {
    return Math.min(durationSec, timeSec);
  }
  return timeSec;
}

/** Computes scrub target time from a pointer's horizontal position inside a progress bar rect. */
export function computeSeekTimeFromClientX(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  durationSec: number
): number {
  if (!Number.isFinite(rectWidth) || rectWidth <= 0 || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const ratio = Math.max(0, Math.min(1, (clientX - rectLeft) / rectWidth));
  return ratio * durationSec;
}

/** Steps playback speed up or down through `VIDEO_PLAYBACK_RATES`. */
export function stepPlaybackRate(currentRate: number, direction: 'up' | 'down'): number {
  let closestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < VIDEO_PLAYBACK_RATES.length; i++) {
    const diff = Math.abs(VIDEO_PLAYBACK_RATES[i] - currentRate);
    if (diff < bestDiff) {
      bestDiff = diff;
      closestIdx = i;
    }
  }
  const nextIdx =
    direction === 'up'
      ? Math.min(VIDEO_PLAYBACK_RATES.length - 1, closestIdx + 1)
      : Math.max(0, closestIdx - 1);
  return VIDEO_PLAYBACK_RATES[nextIdx];
}

/** Cycles through `'contain' -> 'cover' -> 'fill' -> 'contain'`. */
export function cycleVideoFitMode(current: VideoFitMode): VideoFitMode {
  const idx = VIDEO_FIT_MODES.indexOf(current);
  return VIDEO_FIT_MODES[(idx + 1) % VIDEO_FIT_MODES.length];
}

/** Formats remaining playback time as `-m:ss` or `-h:mm:ss`. */
export function formatRemainingTime(currentSec: number, durationSec: number): string {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return '-0:00';
  const rem = Math.max(0, durationSec - Math.max(0, Number.isFinite(currentSec) ? currentSec : 0));
  return `-${formatMediaDuration(rem)}`;
}

/** Returns true when any video picture adjustment differs from neutral defaults. */
export function hasCustomVideoAdjustments(adj: VideoAdjustments): boolean {
  return (
    Math.abs(adj.brightness - 1) > 0.01 ||
    Math.abs(adj.contrast - 1) > 0.01 ||
    Math.abs(adj.saturation - 1) > 0.01 ||
    adj.flipH
  );
}

/** Builds a CSS `filter` string for non-destructive live video adjustments. */
export function buildVideoFilterCss(adj: VideoAdjustments): string | undefined {
  const parts: string[] = [];
  if (Math.abs(adj.brightness - 1) > 0.01) {
    parts.push(`brightness(${adj.brightness.toFixed(2)})`);
  }
  if (Math.abs(adj.contrast - 1) > 0.01) {
    parts.push(`contrast(${adj.contrast.toFixed(2)})`);
  }
  if (Math.abs(adj.saturation - 1) > 0.01) {
    parts.push(`saturate(${adj.saturation.toFixed(2)})`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/** Builds a CSS `transform` string combining rotation and horizontal mirror flip. */
export function buildVideoTransformCss(rotationDeg: number, flipH: boolean): string | undefined {
  const parts: string[] = [];
  if (rotationDeg) parts.push(`rotate(${rotationDeg}deg)`);
  if (flipH) parts.push('scaleX(-1)');
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/** Normalizes arbitrary `TimeRanges`-like spans into clamped `[0, 100]%` timeline segments. */
export function computeBufferedSegments(
  ranges: Array<{ start: number; end: number }>,
  durationSec: number
): BufferedSegmentPercent[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || ranges.length === 0) {
    return [];
  }
  const result: BufferedSegmentPercent[] = [];
  for (const r of ranges) {
    if (!Number.isFinite(r.start) || !Number.isFinite(r.end) || r.end <= r.start) continue;
    const startPct = Math.max(0, Math.min(100, (r.start / durationSec) * 100));
    const endPct = Math.max(startPct, Math.min(100, (r.end / durationSec) * 100));
    const widthPct = endPct - startPct;
    if (widthPct > 0.1) {
      result.push({
        startPct: Math.round(startPct * 100) / 100,
        widthPct: Math.round(widthPct * 100) / 100,
      });
    }
  }
  return result;
}

/** Checks whether playback has reached or passed Loop Point B and should jump back to Point A. */
export function shouldLoopToA(
  currentTimeSec: number,
  loopA: number | null,
  loopB: number | null
): boolean {
  if (loopA === null || loopB === null) return false;
  if (!Number.isFinite(loopA) || !Number.isFinite(loopB) || loopB <= loopA + 0.05) return false;
  return currentTimeSec >= loopB;
}

/** Converts an `.srt` subtitle file string into a valid WebVTT (`WEBVTT`) payload for HTML5 `<track>`. */
export function convertSrtToVtt(rawSubtitle: string): string {
  const cleaned = (rawSubtitle || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!cleaned) return 'WEBVTT\n\n';
  if (/^WEBVTT\b/i.test(cleaned)) {
    return cleaned + '\n';
  }

  // Replace SRT millisecond commas (00:00:01,500 --> 00:00:04,250) with WebVTT dots
  const converted = cleaned.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})(\s*-->\s*)(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2$3$4.$5'
  );
  return `WEBVTT\n\n${converted}\n`;
}

/** Builds a clean PNG filename for captured video frame snapshots. */
export function buildSnapshotFilename(originalFilename: string, currentTimeSec: number): string {
  const base = (originalFilename || 'video')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'video';
  const totalSec = Math.max(0, Math.floor(Number.isFinite(currentTimeSec) ? currentTimeSec : 0));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const stamp = h > 0 ? `${h}h${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s` : `${m}m${String(s).padStart(2, '0')}s`;
  return `${base}_frame_${stamp}.png`;
}

export type PlayerViewportLayout = 'portrait' | 'short-landscape' | 'desktop';

/**
 * Classifies the player viewport layout using both width and height so mobile phones
 * in landscape (e.g. 844x390 or 667x375) receive compact landscape chrome instead of
 * overflowing vertically on desktop-height breakpoints.
 */
export function classifyPlayerViewportLayout(
  width: number,
  height: number
): PlayerViewportLayout {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'desktop';
  }
  if (width > height && height <= 540) {
    return 'short-landscape';
  }
  if (width < 640) {
    return 'portrait';
  }
  return 'desktop';
}

export type VideoTapZoneAction = 'rewind' | 'toggle' | 'forward';

/**
 * Divides the video stage horizontally into left rewind (-10s), center toggle, and
 * right forward (+10s) tap zones using normalized `[0, 1]` X coordinates.
 */
export function classifyVideoTapZone(normalizedX: number): VideoTapZoneAction {
  if (!Number.isFinite(normalizedX)) return 'toggle';
  const clamped = Math.max(0, Math.min(1, normalizedX));
  if (clamped < 0.34) return 'rewind';
  if (clamped > 0.66) return 'forward';
  return 'toggle';
}

/** Evaluates whether two taps qualify as a native mobile double-tap gesture on the same zone. */
export function isConsecutiveTap(
  prev: { x: number; y: number; timeMs: number; action: VideoTapZoneAction } | null,
  next: { x: number; y: number; timeMs: number; action: VideoTapZoneAction },
  maxIntervalMs = 300,
  maxDistancePx = 56
): boolean {
  if (!prev) return false;
  if (prev.action !== next.action) return false;
  const dt = next.timeMs - prev.timeMs;
  if (dt < 0 || dt > maxIntervalMs) return false;
  return Math.hypot(next.x - prev.x, next.y - prev.y) <= maxDistancePx;
}

/**
 * Clamps horizontal seek-preview tooltip percent safely inside container edges on narrow screens.
 */
export function clampSeekPreviewPercent(
  pct: number,
  containerWidthPx: number,
  hasThumbnailFrame: boolean
): number {
  const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return safePct;
  }
  const halfBadgePx = hasThumbnailFrame ? Math.min(76, containerWidthPx * 0.42) : 24;
  const minPct = Math.min(48, (halfBadgePx / containerWidthPx) * 100);
  return Math.max(minPct, Math.min(100 - minPct, safePct));
}

