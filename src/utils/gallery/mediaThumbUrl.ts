/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const ALLOWED_THUMB_WIDTHS = [160, 320, 480, 640, 960] as const;
export type AllowedThumbWidth = (typeof ALLOWED_THUMB_WIDTHS)[number];
export type ThumbFormatPreference = 'auto' | 'webp' | 'avif';

/**
 * Snaps any requested pixel width up to the nearest safe allowlisted bucket
 * so thumbnail caches stay bounded and resist arbitrary-size cache busting.
 */
export function snapThumbWidth(requestedWidth?: number): AllowedThumbWidth {
  if (typeof requestedWidth !== 'number' || !Number.isFinite(requestedWidth) || requestedWidth <= 0) {
    return 480;
  }
  for (const bucket of ALLOWED_THUMB_WIDTHS) {
    if (requestedWidth <= bucket) return bucket;
  }
  return ALLOWED_THUMB_WIDTHS[ALLOWED_THUMB_WIDTHS.length - 1];
}

const SKIP_THUMB_EXT_RE = /\.(svg|gif|ico|mp4|webm|mov|m4v|mkv|avi|mp3|wav|flac|ogg|m4a|aac|pdf|zip)(\?|#|$)/i;

/**
 * Returns true if the URL points to a FrameVault server-managed raster media route
 * that supports `?thumb=1&w=...&fmt=...` Sharp thumbnail generation.
 */
export function isServerManagedMediaUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return false;

  const isGalleryFile = trimmed.startsWith('/api/storage/gallery-files/');
  const isStudioAsset = trimmed.startsWith('/api/storage/studio-assets/');
  const isSmbFile = trimmed.startsWith('/api/smb/file?');
  return isGalleryFile || isStudioAsset || isSmbFile;
}

/**
 * Appends Sharp thumbnail optimization params (`thumb=1&w=...&fmt=...`) to
 * server-managed FrameVault media URLs while leaving blob:, data:, external,
 * vector, animated, video, and audio URLs completely untouched.
 */
export function buildOptimizedThumbUrl(
  rawUrl: string | undefined,
  options?: {
    width?: number;
    format?: ThumbFormatPreference;
    filenameHint?: string;
  }
): string {
  if (!rawUrl || !isServerManagedMediaUrl(rawUrl)) return rawUrl || '';
  if (options?.filenameHint && SKIP_THUMB_EXT_RE.test(options.filenameHint)) return rawUrl;
  if (SKIP_THUMB_EXT_RE.test(rawUrl)) return rawUrl;

  const width = snapThumbWidth(options?.width);
  const format: ThumbFormatPreference = options?.format ?? 'auto';

  try {
    const dummyBase = 'http://framevault.local';
    const parsed = new URL(rawUrl, dummyBase);
    // Never optimize explicit attachment downloads
    if (parsed.searchParams.get('download') === '1') return rawUrl;
    parsed.searchParams.set('thumb', '1');
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('fmt', format);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return rawUrl;
  }
}
