/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript sorting, filtering, subfolder grouping, zoom stepping, and formatting
 * logic for the local Folder Gallery viewer. Zero DOM dependencies so all logic runs
 * cleanly under `tsx --test` / `node:test`.
 */

import {
  buildProxyImageUrl,
  getFullResReusablePreviewUrl,
  getOrCreateCachedBlobUrl,
  isSameOriginOrLocalImageUrl,
} from '@/utils/core/clientImageCache';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';
import {
  buildOutputFilename,
  computeTargetDimensions,
  type OutputConfig,
  type ResizeConfig,
} from '@/utils/editor/imageTransformLogic';
import {
  matchesGalleryDateFilter,
  matchesGallerySizeFilter,
  type GalleryDatePreset,
  type GallerySizePreset,
} from '@/utils/gallery/galleryToolsLogic';

export type GallerySortField =
  | 'name'
  | 'date'
  | 'size'
  | 'resolution'
  | 'aspect'
  | 'folder'
  | 'rating';

export type GallerySortDirection = 'asc' | 'desc';

export type GalleryLayoutMode = 'grid' | 'masonry' | 'list';

export type GalleryOrientationFilter = 'all' | 'landscape' | 'portrait' | 'square';

export type GalleryMediaKind = 'image' | 'video' | 'audio';

export type GalleryMediaKindFilter = 'all' | GalleryMediaKind;

export interface FolderGalleryItem {
  id: string;
  filename: string;
  relativePath: string;
  subfolder: string; // 'Root' or 'Sub/Path'
  previewUrl: string;
  thumbnailUrl?: string;
  fileSignature?: string;
  objectUrlToRevoke?: string;
  width: number;
  height: number;
  sizeBytes: number;
  lastModified: number;
  format: string;
  starred: boolean;
  rating?: number; // 0 = unrated, 1..5 stars
  tags?: string[]; // Normalized custom tags
  rotationDeg: number; // 0 | 90 | 180 | 270
  mediaKind?: GalleryMediaKind; // Defaults to 'image' when omitted
  durationSec?: number;
  mimeType?: string;
  hasBinary?: boolean; // False when only manifest metadata is persisted (e.g. >25 MB video or pending upload)
  isThumbnail?: boolean; // True when persisted previewUrl points to a compact <=480px WebP thumbnail
}

export interface FolderGalleryFilterOptions {
  query: string;
  subfolder: string; // 'all' or specific subfolder
  orientation: GalleryOrientationFilter;
  favoritesOnly: boolean;
  minRating?: number; // 0 = any rating, 1..5 = rating >= minRating
  tagFilter?: string; // 'all' or specific tag (case-insensitive)
  tagFilters?: string[]; // Optional multi-tag filter (matches items having ALL selected tags)
  datePreset?: GalleryDatePreset;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  sizePreset?: GallerySizePreset;
  formatFilter?: string; // 'all' or uppercase format like 'JPG', 'PNG', 'WEBP', 'MP4'
  mediaKindFilter?: GalleryMediaKindFilter;
  onlyHumanFaces?: boolean;
  faceScanMap?: Record<string, FaceScanResult>;
}

export interface SubfolderSummary {
  name: string;
  count: number;
}

const SUPPORTED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp|svg|ico|tiff?)$/i;
const SUPPORTED_VIDEO_EXT_RE = /\.(mp4|m4v|webm|mov|ogv|mkv|avi)$/i;
const SUPPORTED_AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i;

const MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.flac': 'audio/flac',
};

export const ZOOM_LEVEL_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6] as const;

export function isSupportedGalleryImageFile(file: { name: string; type?: string }): boolean {
  if (file.type && file.type.toLowerCase().startsWith('image/')) {
    return true;
  }
  return SUPPORTED_IMAGE_EXT_RE.test(file.name || '');
}

export function isSupportedGalleryVideoFile(file: { name: string; type?: string }): boolean {
  if (file.type && file.type.toLowerCase().startsWith('video/')) {
    return true;
  }
  return SUPPORTED_VIDEO_EXT_RE.test(file.name || '');
}

export function isSupportedGalleryAudioFile(file: { name: string; type?: string }): boolean {
  if (file.type && file.type.toLowerCase().startsWith('audio/')) {
    return true;
  }
  return SUPPORTED_AUDIO_EXT_RE.test(file.name || '');
}

export function isSupportedGalleryMediaFile(file: { name: string; type?: string }): boolean {
  return (
    isSupportedGalleryImageFile(file) ||
    isSupportedGalleryVideoFile(file) ||
    isSupportedGalleryAudioFile(file)
  );
}

export function getGalleryMediaKind(item: {
  name?: string;
  filename?: string;
  type?: string;
  mediaKind?: GalleryMediaKind;
}): GalleryMediaKind {
  if (item.mediaKind === 'video' || item.mediaKind === 'audio' || item.mediaKind === 'image') {
    return item.mediaKind;
  }
  const file = { name: item.filename || item.name || '', type: item.type };
  if (isSupportedGalleryVideoFile(file)) return 'video';
  if (isSupportedGalleryAudioFile(file)) return 'audio';
  return 'image';
}

export function isVideoItem(item: Pick<FolderGalleryItem, 'filename' | 'mediaKind'>): boolean {
  return getGalleryMediaKind(item) === 'video';
}

export function isAudioItem(item: Pick<FolderGalleryItem, 'filename' | 'mediaKind'>): boolean {
  return getGalleryMediaKind(item) === 'audio';
}

export function isImageItem(item: Pick<FolderGalleryItem, 'filename' | 'mediaKind'>): boolean {
  return getGalleryMediaKind(item) === 'image';
}

export function getMediaMimeTypeByFilename(filename: string): string {
  const lower = (filename || '').toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return 'application/octet-stream';
  const ext = lower.slice(dotIdx);
  return MEDIA_MIME_BY_EXT[ext] || 'application/octet-stream';
}

export function summarizeMediaKinds(
  items: Array<Pick<FolderGalleryItem, 'filename' | 'mediaKind'>>
): { image: number; video: number; audio: number } {
  const counts = { image: 0, video: 0, audio: 0 };
  for (const item of items) {
    counts[getGalleryMediaKind(item)] += 1;
  }
  return counts;
}

export function extractImageFormat(filename: string, mimeType?: string): string {
  const match = (filename || '').match(/\.([a-zA-Z0-9]+)$/);
  if (match) {
    const ext = match[1].toUpperCase();
    return ext === 'JPEG' ? 'JPG' : ext;
  }
  if (mimeType && mimeType.startsWith('image/')) {
    const sub = mimeType.slice(6).split('+')[0].toUpperCase();
    return sub === 'JPEG' ? 'JPG' : sub;
  }
  return 'IMG';
}

export function extractMediaFormat(filename: string, mimeType?: string): string {
  const match = (filename || '').match(/\.([a-zA-Z0-9]+)$/);
  if (match) {
    const ext = match[1].toUpperCase();
    if (ext === 'JPEG') return 'JPG';
    return ext.slice(0, 6);
  }
  if (mimeType) {
    const lower = mimeType.toLowerCase();
    if (lower.startsWith('image/')) return extractImageFormat(filename, mimeType);
    if (lower.startsWith('video/')) {
      const sub = lower.slice(6).split(';')[0].toUpperCase();
      if (sub === 'QUICKTIME') return 'MOV';
      if (sub === 'X-MATROSKA') return 'MKV';
      if (sub === 'X-MSVIDEO') return 'AVI';
      return sub.slice(0, 6) || 'VID';
    }
    if (lower.startsWith('audio/')) {
      const sub = lower.slice(6).split(';')[0].toUpperCase();
      if (sub === 'MPEG') return 'MP3';
      return sub.slice(0, 6) || 'AUD';
    }
  }
  return 'MEDIA';
}

/** Formats playback seconds as `m:ss` or `h:mm:ss` for media player readouts and badges. */
export function formatMediaDuration(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function extractSubfolderPath(relativePath: string): string {
  const normalized = (relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return 'Root';
  // If picked via webkitdirectory, parts[0] is the picked folder root name; keep nested subfolder if >=3 parts, or root folder name if 2 parts
  if (parts.length === 2) return 'Root';
  return parts.slice(1, -1).join('/');
}

export function summarizeSubfolders(items: Pick<FolderGalleryItem, 'subfolder'>[]): SubfolderSummary[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = item.subfolder || 'Root';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      if (a === 'Root') return -1;
      if (b === 'Root') return 1;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    })
    .map(([name, count]) => ({ name, count }));
}

export function classifyItemOrientation(
  width: number,
  height: number
): Exclude<GalleryOrientationFilter, 'all'> {
  if (!width || !height) return 'square';
  const ratio = width / height;
  if (ratio > 1.08) return 'landscape';
  if (ratio < 0.92) return 'portrait';
  return 'square';
}

export function extractAvailableFormats(
  items: Array<Pick<FolderGalleryItem, 'format'>>
): string[] {
  const unique = new Set<string>();
  for (const item of items) {
    const fmt = (item.format || '').trim().toUpperCase();
    if (fmt) unique.add(fmt);
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}

export function filterFolderGalleryItems(
  items: FolderGalleryItem[],
  options: FolderGalleryFilterOptions
): FolderGalleryItem[] {
  const q = options.query.trim().toLowerCase();
  const formatFilter = (options.formatFilter || 'all').trim().toUpperCase();
  const mediaKindFilter = options.mediaKindFilter || 'all';
  const minRating = Math.max(0, Math.min(5, Math.round(options.minRating || 0)));
  const tagFilter = (options.tagFilter || 'all').trim().replace(/^#+/, '').toLowerCase();
  const multiTags = Array.isArray(options.tagFilters)
    ? options.tagFilters
        .map((t) => String(t || '').trim().replace(/^#+/, '').toLowerCase())
        .filter(Boolean)
    : [];
  return items.filter((item) => {
    const kind = getGalleryMediaKind(item);
    if (mediaKindFilter !== 'all' && kind !== mediaKindFilter) return false;
    if (options.favoritesOnly && !item.starred) return false;
    if (minRating > 0 && (item.rating || 0) < minRating) return false;
    if (tagFilter && tagFilter !== 'all') {
      const hasTag = Array.isArray(item.tags) && item.tags.some((t) => t.toLowerCase() === tagFilter);
      if (!hasTag) return false;
    }
    if (multiTags.length > 0) {
      const itemTagSet = new Set(
        Array.isArray(item.tags) ? item.tags.map((t) => t.toLowerCase()) : []
      );
      if (!multiTags.every((t) => itemTagSet.has(t))) return false;
    }
    if (
      !matchesGalleryDateFilter(item.lastModified, {
        datePreset: options.datePreset,
        dateFrom: options.dateFrom,
        dateTo: options.dateTo,
      })
    ) {
      return false;
    }
    if (!matchesGallerySizeFilter(item.sizeBytes, options.sizePreset)) {
      return false;
    }
    if (options.onlyHumanFaces) {
      if (kind !== 'image') return false;
      const scan = options.faceScanMap?.[item.id];
      if (!scan || scan.error || !scan.hasHumanFace) return false;
    }
    if (options.subfolder !== 'all' && item.subfolder !== options.subfolder) return false;
    if (formatFilter !== 'ALL' && (item.format || '').toUpperCase() !== formatFilter) {
      return false;
    }
    if (options.orientation !== 'all') {
      if (kind === 'audio') return false;
      if (classifyItemOrientation(item.width, item.height) !== options.orientation) {
        return false;
      }
    }
    if (q) {
      const tagsText = Array.isArray(item.tags) && item.tags.length > 0 ? ` ${item.tags.join(' ')}` : '';
      const hay = `${item.filename} ${item.relativePath} ${item.subfolder} ${item.format} ${kind}${tagsText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortFolderGalleryItems(
  items: FolderGalleryItem[],
  field: GallerySortField,
  direction: GallerySortDirection
): FolderGalleryItem[] {
  const mult = direction === 'asc' ? 1 : -1;
  const copy = [...items];
  copy.sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'date': {
        cmp = a.lastModified - b.lastModified;
        break;
      }
      case 'size': {
        cmp = a.sizeBytes - b.sizeBytes;
        break;
      }
      case 'resolution': {
        cmp = a.width * a.height - b.width * b.height;
        break;
      }
      case 'aspect': {
        const ra = a.height > 0 ? a.width / a.height : 1;
        const rb = b.height > 0 ? b.width / b.height : 1;
        cmp = ra - rb;
        break;
      }
      case 'rating': {
        cmp = (a.rating || 0) - (b.rating || 0);
        break;
      }
      case 'folder': {
        cmp = a.subfolder.localeCompare(b.subfolder, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        break;
      }
      case 'name':
      default: {
        cmp = a.filename.localeCompare(b.filename, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        break;
      }
    }

    if (cmp !== 0) return cmp * mult;
    // Stable deterministic tie-breaker by natural filename
    return (
      a.filename.localeCompare(b.filename, undefined, {
        numeric: true,
        sensitivity: 'base',
      }) * mult
    );
  });
  return copy;
}

export function clampLightboxZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(0.25, Math.min(6, Math.round(zoom * 100) / 100));
}

export function computeSteppedZoom(currentZoom: number, direction: 'in' | 'out'): number {
  const safe = clampLightboxZoom(currentZoom);
  if (direction === 'in') {
    for (const step of ZOOM_LEVEL_STEPS) {
      if (step > safe + 0.01) return step;
    }
    return 6;
  } else {
    for (let i = ZOOM_LEVEL_STEPS.length - 1; i >= 0; i--) {
      if (ZOOM_LEVEL_STEPS[i] < safe - 0.01) return ZOOM_LEVEL_STEPS[i];
    }
    return 0.25;
  }
}

export function clampPanOffset(
  panX: number,
  panY: number,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } {
  if (zoom <= 1.01) return { x: 0, y: 0 };
  const maxX = Math.max(80, Math.round((viewportWidth * (zoom - 1)) / 2 + 120));
  const maxY = Math.max(80, Math.round((viewportHeight * (zoom - 1)) / 2 + 120));
  return {
    x: Math.max(-maxX, Math.min(maxX, panX)),
    y: Math.max(-maxY, Math.min(maxY, panY)),
  };
}

export function formatMegapixels(width: number, height: number): string {
  if (!width || !height) return '—';
  const mp = (width * height) / 1_000_000;
  if (mp < 0.1) return `${Math.round((width * height) / 1000)} KP`;
  return `${mp.toFixed(mp >= 10 ? 1 : 2)} MP`;
}

export function formatGalleryDate(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '—';
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return '—';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getGridColumnClasses(gridZoomLevel: number): string {
  const clamped = Math.max(1, Math.min(5, Math.round(gridZoomLevel)));
  switch (clamped) {
    case 1:
      // Extra-large cinema cards
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2';
    case 2:
      // Large gallery cards
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    case 3:
      // Standard modern gallery grid
      return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
    case 4:
      // Compact dense grid
      return 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';
    case 5:
    default:
      // Contact-sheet overview
      return 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7';
  }
}

export function getMasonryColumnClasses(gridZoomLevel: number): string {
  const clamped = Math.max(1, Math.min(5, Math.round(gridZoomLevel)));
  switch (clamped) {
    case 1:
      return 'columns-1 sm:columns-2';
    case 2:
      return 'columns-1 sm:columns-2 lg:columns-3';
    case 3:
      return 'columns-2 sm:columns-3 lg:columns-4';
    case 4:
      return 'columns-2 sm:columns-4 lg:columns-5';
    case 5:
    default:
      return 'columns-3 sm:columns-5 lg:columns-6';
  }
}

export function resolveSeededPreviewUrl(url: string, referer?: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^(blob:|data:|\/)/i.test(trimmed)) {
    return trimmed;
  }
  const cachedBlobUrl = getOrCreateCachedBlobUrl(trimmed);
  if (cachedBlobUrl) {
    return cachedBlobUrl;
  }
  const reusablePreview = getFullResReusablePreviewUrl(trimmed);
  if (reusablePreview && isSameOriginOrLocalImageUrl(reusablePreview)) {
    return reusablePreview;
  }
  return buildProxyImageUrl(trimmed, referer || '');
}

const ALREADY_COMPRESSED_ARCHIVE_EXT_RE = /\.(?:jpe?g|png|webp|avif|gif|heic|mp4|webm|7z|zip)$/i;

/** Returns true when an archive entry is already compressed and should use ZIP STORE (zero re-compression). */
export function shouldStoreArchiveEntry(filename: string): boolean {
  return ALREADY_COMPRESSED_ARCHIVE_EXT_RE.test((filename || '').trim());
}

/** Deterministic signature key for caching local folder thumbnails & dimensions across re-picks. */
export function buildFolderFileSignature(
  relativePath: string,
  sizeBytes: number,
  lastModified: number
): string {
  const normalizedPath = (relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  return `${normalizedPath}::${Math.max(0, Math.round(sizeBytes || 0))}::${Math.max(0, Math.round(lastModified || 0))}`;
}

/** Computes aspect-preserving thumbnail dimensions bounded to `maxEdge`, never upscaling smaller images. */
export function computeThumbnailDimensions(
  width: number,
  height: number,
  maxEdge = 480
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const safeMax = Math.max(64, Math.round(maxEdge));
  const longest = Math.max(width, height);
  if (longest <= safeMax) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Computes bounded item count for progressive DOM rendering of large folders. */
export function computeProgressiveRenderCount(
  totalCount: number,
  requestedLimit: number,
  initialBatch = 60
): number {
  if (!Number.isFinite(totalCount) || totalCount <= 0) return 0;
  const minFloor = Math.max(1, Math.round(initialBatch));
  const target = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.round(requestedLimit) : minFloor;
  return Math.min(totalCount, Math.max(minFloor, target));
}

/** Assigns collision-free relative paths when packaging Folder Gallery selections into an archive. */
export function buildUniqueFolderArchivePaths(
  items: Array<Pick<FolderGalleryItem, 'filename' | 'relativePath'>>
): string[] {
  const used = new Set<string>();
  return items.map((item, idx) => {
    const rawRel = (item.relativePath || item.filename || `image_${idx + 1}.jpg`)
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    const normalized = rawRel || `image_${idx + 1}.jpg`;
    if (!used.has(normalized.toLowerCase())) {
      used.add(normalized.toLowerCase());
      return normalized;
    }

    const slashIdx = normalized.lastIndexOf('/');
    const dir = slashIdx !== -1 ? normalized.slice(0, slashIdx + 1) : '';
    const baseName = slashIdx !== -1 ? normalized.slice(slashIdx + 1) : normalized;
    const dotIdx = baseName.lastIndexOf('.');
    const stem = dotIdx !== -1 ? baseName.slice(0, dotIdx) : baseName;
    const ext = dotIdx !== -1 ? baseName.slice(dotIdx) : '';

    let counter = 1;
    let candidate = `${dir}${stem}_${counter}${ext}`;
    while (used.has(candidate.toLowerCase())) {
      counter++;
      candidate = `${dir}${stem}_${counter}${ext}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Computes output dimensions after applying 90°/270° rotation and optional resize config. */
export function resolveTransformedDimensions(
  width: number,
  height: number,
  rotationDeg = 0,
  resize?: ResizeConfig
): { width: number; height: number } {
  const normalizedRot = ((Math.round(rotationDeg) % 360) + 360) % 360;
  const rotatedW = normalizedRot === 90 || normalizedRot === 270 ? height : width;
  const rotatedH = normalizedRot === 90 || normalizedRot === 270 ? width : height;
  if (rotatedW <= 0 || rotatedH <= 0) {
    return { width: 0, height: 0 };
  }
  if (!resize || resize.mode === 'original') {
    return { width: rotatedW, height: rotatedH };
  }
  const target = computeTargetDimensions(rotatedW, rotatedH, resize);
  return { width: target.width, height: target.height };
}

/**
 * Generates deterministic, collision-free output paths honoring an active Batch Export Preset
 * (format extension, naming template tokens `{index3}`, `{w}`, `{h}`, `{name}`, `{date}`,
 * and `preserveSubfolders`) or falls back to original relative paths when no preset is applied.
 */
export function buildPresetAwareFolderArchivePaths(
  items: Array<
    Pick<FolderGalleryItem, 'filename' | 'relativePath' | 'width' | 'height' | 'rotationDeg'>
  >,
  options?: {
    outputConfig?: OutputConfig | null;
    resize?: ResizeConfig | null;
    dateStr?: string;
  }
): string[] {
  const outputConfig = options?.outputConfig;
  if (!outputConfig) {
    return buildUniqueFolderArchivePaths(items);
  }

  const mapped = items.map((item, idx) => {
    const rawRel = (item.relativePath || item.filename || `image_${idx + 1}.jpg`)
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    const dims = resolveTransformedDimensions(
      item.width,
      item.height,
      item.rotationDeg || 0,
      options?.resize || undefined
    );
    const outPath = buildOutputFilename(rawRel, outputConfig, {
      index: idx + 1,
      width: dims.width || undefined,
      height: dims.height || undefined,
      dateStr: options?.dateStr,
    });
    return {
      filename: item.filename,
      relativePath: outPath,
    };
  });

  return buildUniqueFolderArchivePaths(mapped);
}

export interface GallerySelectionStats {
  count: number;
  totalBytes: number;
}

/** Summarizes total count and cumulative byte weight for selected (or target) gallery items. */
export function summarizeSelectionStats(
  items: Array<Pick<FolderGalleryItem, 'id' | 'sizeBytes'>>,
  selectedIds: Set<string>
): GallerySelectionStats {
  let count = 0;
  let totalBytes = 0;
  for (const item of items) {
    if (selectedIds.has(item.id)) {
      count += 1;
      totalBytes += Math.max(0, Number(item.sizeBytes || 0));
    }
  }
  return { count, totalBytes };
}

/** Returns true when any non-default search, subfolder, format, media kind, orientation, star, or face filter is applied. */
export function hasActiveGalleryFilters(options: {
  query: string;
  subfolder: string;
  formatFilter?: string;
  mediaKindFilter?: GalleryMediaKindFilter;
  orientation: GalleryOrientationFilter;
  favoritesOnly: boolean;
  minRating?: number;
  tagFilter?: string;
  tagFilters?: string[];
  datePreset?: GalleryDatePreset;
  dateFrom?: string;
  dateTo?: string;
  sizePreset?: GallerySizePreset;
  onlyHumanFaces?: boolean;
}): boolean {
  if ((options.query || '').trim().length > 0) return true;
  if (options.subfolder && options.subfolder !== 'all') return true;
  if (options.mediaKindFilter && options.mediaKindFilter !== 'all') return true;
  if (options.formatFilter && options.formatFilter.toLowerCase() !== 'all') return true;
  if (options.orientation && options.orientation !== 'all') return true;
  if (Boolean(options.favoritesOnly)) return true;
  if ((options.minRating || 0) > 0) return true;
  if (options.tagFilter && options.tagFilter.toLowerCase() !== 'all') return true;
  if (Array.isArray(options.tagFilters) && options.tagFilters.length > 0) return true;
  if (options.datePreset && options.datePreset !== 'all') {
    if (options.datePreset !== 'custom' || options.dateFrom || options.dateTo) return true;
  }
  if (options.sizePreset && options.sizePreset !== 'all') return true;
  if (Boolean(options.onlyHumanFaces)) return true;
  return false;
}

/** Computes the next sort field & direction when clicking a sortable List View column header. */
export function toggleListSortColumn(
  currentField: GallerySortField,
  currentDirection: GallerySortDirection,
  clickedField: GallerySortField
): { field: GallerySortField; direction: GallerySortDirection } {
  if (currentField === clickedField) {
    return {
      field: clickedField,
      direction: currentDirection === 'asc' ? 'desc' : 'asc',
    };
  }
  const defaultDesc =
    clickedField === 'size' ||
    clickedField === 'resolution' ||
    clickedField === 'date' ||
    clickedField === 'rating';
  return {
    field: clickedField,
    direction: defaultDesc ? 'desc' : 'asc',
  };
}

/**
 * Distinguishes a deliberate click or touch tap on the lightbox image stage
 * from a pan/drag gesture so UI chrome toggles cleanly without misfiring during pans.
 */
export function isLightboxTapGesture(
  start: { x: number; y: number; timeMs: number } | null | undefined,
  end: { x: number; y: number; timeMs: number },
  options?: { maxDistancePx?: number; maxDurationMs?: number }
): boolean {
  if (!start) return false;
  const maxDist = options?.maxDistancePx ?? 8;
  const maxDuration = options?.maxDurationMs ?? 450;
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const elapsed = end.timeMs - start.timeMs;
  return dist <= maxDist && elapsed >= 0 && elapsed <= maxDuration;
}

export type LightboxSwipeAction = 'prev' | 'next' | 'dismiss' | 'none';

/**
 * Classifies a completed touch swipe on the lightbox canvas at 1x zoom:
 * - Horizontal swipe left -> 'next', right -> 'prev'
 * - Vertical pull downward -> 'dismiss' (native gallery exit gesture)
 */
export function classifyLightboxSwipeGesture(
  start: { x: number; y: number; timeMs: number } | null | undefined,
  end: { x: number; y: number; timeMs: number },
  options?: {
    minHorizontalPx?: number;
    minDismissPx?: number;
    axisRatio?: number;
    allowHorizontal?: boolean;
  }
): LightboxSwipeAction {
  if (!start) return 'none';
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const elapsedMs = Math.max(16, end.timeMs - start.timeMs);
  const vx = absX / elapsedMs;
  const vy = absY / elapsedMs;

  const axisRatio = options?.axisRatio ?? 1.25;
  const minHoriz = options?.minHorizontalPx ?? 52;
  const minDismiss = options?.minDismissPx ?? 78;
  const allowHorizontal = options?.allowHorizontal ?? true;

  if (allowHorizontal && absX > absY * axisRatio) {
    if (absX >= minHoriz || (absX >= 28 && vx >= 0.45)) {
      return dx < 0 ? 'next' : 'prev';
    }
  }

  if (dy > 0 && absY > absX * axisRatio) {
    if (dy >= minDismiss || (dy >= 40 && vy >= 0.52)) {
      return 'dismiss';
    }
  }

  return 'none';
}

/** Computes subtle scale and backdrop opacity while pulling an image downward to dismiss. */
export function computePullDismissVisuals(pullY: number): {
  scale: number;
  backdropOpacity: number;
} {
  if (pullY <= 0) return { scale: 1, backdropOpacity: 1 };
  const progress = Math.min(1, pullY / 260);
  return {
    scale: Number((1 - progress * 0.14).toFixed(3)),
    backdropOpacity: Number((1 - progress * 0.58).toFixed(3)),
  };
}


