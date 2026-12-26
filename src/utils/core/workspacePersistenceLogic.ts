/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { RatingMap, TriageFlag, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import type {
  PixelBlastGameState,
  PixelBlastGridSize,
  PixelBlastMode,
} from '@/utils/pixel-blast/pixelBlastLogic';
import type { RivalDifficulty } from '@/utils/pixel-blast/pixelBlastRivalLogic';
import type {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryMediaKind,
  GalleryMediaKindFilter,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
} from '@/utils/gallery/folderGalleryLogic';
import type { FolderBrowseMode, LocalOtherFileRecord } from '@/utils/gallery/folderTreeLogic';

export const SQLITE_KV_KEYS = {
  themeConfig: 'themeConfig',
  showCapturePreviews: 'showCapturePreviews',
  sidebarCollapsed: 'sidebarCollapsed',
  relayUrl: 'relayUrl',
  setupWizard: 'setupWizard',
  lastActiveTab: 'lastActiveTab',
  workingTray: 'workingTray',
  captureSession: 'captureSession',
  galleryActiveSource: 'galleryActiveSource',
  localGallerySession: 'localGallerySession',
  instagramMaxPosts: 'instagramMaxPosts',
  pixelBlastRecords: 'pixelBlastRecords',
  pixelBlastMusic: 'pixelBlastMusic',
  pixelBlastSession: 'pixelBlastSession',
  linkQueue: 'linkQueue',
  batchExportPresets: 'batchExportPresets',
  activeExportPresetId: 'activeExportPresetId',
  imageGenSettings: 'imageGenSettings',
  imageGenUiMode: 'imageGenUiMode',
  imageGenPromptHistory: 'imageGenPromptHistory',
  imageGenDraft: 'imageGenDraft',
  imageGenSession: 'imageGenSession',
  photoEditorSession: 'photoEditorSession',
  gifMakerSession: 'gifMakerSession',
  customLlmSettings: 'customLlmSettings',
  playerPrefs: 'playerPrefs',
  playerPositions: 'playerPositions',
  playerMarkers: 'playerMarkers',
  pausedDirectSave: 'pausedDirectSave',
  pausedArchive: 'pausedArchive',
} as const;

export const VALID_WORKSPACE_TAB_IDS = new Set([
  'home',
  'scraper',
  'gallery',
  'editor',
  'gif',
  'classifier',
  'generate',
  'pixelblast',
  'docs',
  'settings',
] as const);

export type ValidWorkspaceTabId =
  | 'home'
  | 'scraper'
  | 'gallery'
  | 'editor'
  | 'gif'
  | 'classifier'
  | 'generate'
  | 'pixelblast'
  | 'docs'
  | 'settings';

export type PersistableCaptureMode = 'url' | 'nested' | 'links' | 'instagram' | 'harvester';

export interface CaptureSessionSnapshot {
  images: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  unshrunkCount: number;
  activeCaptureMode: PersistableCaptureMode;
  triageMap: TriageMap;
  ratingMap: RatingMap;
  updatedAt: number;
}

export interface PixelBlastUploadedItemSnapshot {
  id: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  url: string;
  thumbnailUrl?: string;
  filename: string;
  width?: number;
  height?: number;
}

export interface PixelBlastSessionSnapshot {
  gridSize: PixelBlastGridSize;
  keepAspectRatio: boolean;
  opponentMode: 'solo' | 'rival';
  rivalDifficulty: RivalDifficulty;
  mode: PixelBlastMode;
  selectedImageId: string;
  activeDeckId?: string;
  uploadedItems: PixelBlastUploadedItemSnapshot[];
  hiddenExternalIds?: string[];
  captureOrderIds?: string[];
  trayOrderIds?: string[];
  gameState: PixelBlastGameState | null;
  rivalState: PixelBlastGameState | null;
  raceElapsedSec: number;
  raceScores: { player: number; rival: number };
  savedAt: number;
}

export interface ImageGenDraftSnapshot {
  mode: 'txt2img' | 'img2img';
  img2imgSubMode: 'standard' | 'inpaint' | 'outpaint';
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  denoisingStrength: number;
  batchCount: number;
  updatedAt: number;
}

export interface LocalGallerySessionSnapshot {
  folderName: string;
  items: FolderGalleryItem[];
  otherFiles: LocalOtherFileRecord[];
  browseMode: FolderBrowseMode;
  currentFolderPath: string;
  includeNestedInFolder: boolean;
  showFolderSidebar: boolean;
  expandedFolderPaths: string[];
  layoutMode: GalleryLayoutMode;
  gridZoom: number;
  gridFitMode: 'cover' | 'contain';
  sortField: GallerySortField;
  sortDirection: GallerySortDirection;
  searchQuery: string;
  subfolderFilter: string;
  formatFilter: string;
  mediaKindFilter: GalleryMediaKindFilter;
  orientationFilter: GalleryOrientationFilter;
  favoritesOnly: boolean;
  ratingFilter: number;
  tagFilter: string;
  savedAt: number;
}

const MAX_INLINE_DATA_URL_CHARS = 72_000;
const VALID_GRID_SIZES = new Set<number>([12, 16, 20]);
const VALID_SHAPE_IDS = new Set<number>([0, 1, 2, 3, 4, 5, 6, 7]);
const VIVID_BLOCK_PALETTE_COUNT = 8;
const VALID_TRIAGE_FLAGS = new Set<string>(['pick', 'reject']);
const VALID_RESOLUTION_TIERS = new Set<ScrapedImage['resolutionTier']>([
  '4k',
  'hd',
  'medium',
  'small',
  'unknown',
]);
const VALID_CAPTURE_MODES = new Set<PersistableCaptureMode>([
  'url',
  'nested',
  'links',
  'instagram',
  'harvester',
]);

export function sanitizeTabIdForSqlite(raw: unknown): ValidWorkspaceTabId | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (VALID_WORKSPACE_TAB_IDS as ReadonlySet<string>).has(s)
    ? (s as ValidWorkspaceTabId)
    : null;
}

export function isPersistableImageUrl(
  rawUrl: unknown,
  maxInlineChars = MAX_INLINE_DATA_URL_CHARS
): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:')) return false;
  if (trimmed.startsWith('data:')) {
    return trimmed.length <= maxInlineChars;
  }
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  );
}

/**
 * Compacts & validates a list of ScrapedImage entries for local SQLite JSON storage,
 * filtering out dead `blob:` URLs and oversized inline data URLs that would exceed payload caps.
 */
export function sanitizeImagesForSqliteSnapshot(
  rawImages: unknown,
  maxItems = 120,
  maxInlineChars = MAX_INLINE_DATA_URL_CHARS
): ScrapedImage[] {
  if (!Array.isArray(rawImages)) return [];
  const out: ScrapedImage[] = [];
  const seenIds = new Set<string>();

  for (const item of rawImages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
    if (!id || seenIds.has(id)) continue;

    const fullOk = isPersistableImageUrl(rec.fullUrl, maxInlineChars);
    const thumbOk = isPersistableImageUrl(rec.thumbnailUrl, maxInlineChars);
    if (!fullOk && !thumbOk) continue;

    const fullUrl = fullOk
      ? String(rec.fullUrl).trim()
      : String(rec.thumbnailUrl).trim();
    const thumbnailUrl = thumbOk ? String(rec.thumbnailUrl).trim() : fullUrl;
    const fallbackUrl = isPersistableImageUrl(rec.fallbackUrl, maxInlineChars)
      ? String(rec.fallbackUrl).trim()
      : undefined;

    const tierRaw =
      typeof rec.resolutionTier === 'string'
        ? (rec.resolutionTier as ScrapedImage['resolutionTier'])
        : 'unknown';
    const resolutionTier: ScrapedImage['resolutionTier'] = VALID_RESOLUTION_TIERS.has(tierRaw)
      ? tierRaw
      : 'unknown';

    seenIds.add(id);
    out.push({
      id,
      thumbnailUrl,
      fullUrl,
      ...(fallbackUrl ? { fallbackUrl } : {}),
      ...(typeof rec.linkedPageUrl === 'string' && rec.linkedPageUrl.trim()
        ? { linkedPageUrl: rec.linkedPageUrl.trim().slice(0, 600) }
        : {}),
      isUnshrunk: Boolean(rec.isUnshrunk),
      unshrinkMethod:
        typeof rec.unshrinkMethod === 'string' && rec.unshrinkMethod.trim()
          ? rec.unshrinkMethod.trim().slice(0, 80)
          : 'Direct URL',
      altText: typeof rec.altText === 'string' ? rec.altText.slice(0, 220) : '',
      format:
        typeof rec.format === 'string' ? (rec.format as ScrapedImage['format']) : 'jpg',
      ...(typeof rec.width === 'number' && Number.isFinite(rec.width) && rec.width > 0
        ? { width: Math.round(rec.width) }
        : {}),
      ...(typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0
        ? { height: Math.round(rec.height) }
        : {}),
      ...(typeof rec.aspectRatio === 'string' ? { aspectRatio: rec.aspectRatio.slice(0, 24) } : {}),
      resolutionTier,
      filename:
        typeof rec.filename === 'string' && rec.filename.trim()
          ? rec.filename.trim().slice(0, 180)
          : 'image.jpg',
      ...(typeof rec.galleryId === 'string' ? { galleryId: rec.galleryId.slice(0, 100) } : {}),
      ...(typeof rec.galleryTitle === 'string'
        ? { galleryTitle: rec.galleryTitle.slice(0, 160) }
        : {}),
      ...(typeof rec.galleryUrl === 'string' ? { galleryUrl: rec.galleryUrl.slice(0, 500) } : {}),
      ...(typeof rec.sourceContext === 'string'
        ? { sourceContext: rec.sourceContext.slice(0, 80) }
        : {}),
    });

    if (out.length >= maxItems) break;
  }

  return out;
}

export function sanitizeCaptureSessionSnapshot(raw: unknown): CaptureSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const images = sanitizeImagesForSqliteSnapshot(obj.images, 160);
  const validIds = new Set(images.map((img) => img.id));

  const triageMap: TriageMap = {};
  if (obj.triageMap && typeof obj.triageMap === 'object' && !Array.isArray(obj.triageMap)) {
    for (const [k, v] of Object.entries(obj.triageMap as Record<string, unknown>)) {
      if (validIds.has(k) && typeof v === 'string' && VALID_TRIAGE_FLAGS.has(v)) {
        triageMap[k] = v as NonNullable<TriageFlag>;
      }
    }
  }

  const ratingMap: RatingMap = {};
  if (obj.ratingMap && typeof obj.ratingMap === 'object' && !Array.isArray(obj.ratingMap)) {
    for (const [k, v] of Object.entries(obj.ratingMap as Record<string, unknown>)) {
      const n = Number(v);
      if (validIds.has(k) && Number.isFinite(n) && n >= 1 && n <= 5) {
        ratingMap[k] = Math.round(n);
      }
    }
  }

  const modeRaw = String(obj.activeCaptureMode || 'url') as PersistableCaptureMode;
  const activeCaptureMode: PersistableCaptureMode = VALID_CAPTURE_MODES.has(modeRaw)
    ? modeRaw
    : 'url';

  return {
    images,
    pageTitle: typeof obj.pageTitle === 'string' ? obj.pageTitle.slice(0, 220) : '',
    sourceUrl: typeof obj.sourceUrl === 'string' ? obj.sourceUrl.slice(0, 600) : '',
    unshrunkCount:
      typeof obj.unshrunkCount === 'number' && Number.isFinite(obj.unshrunkCount)
        ? Math.max(0, Math.round(obj.unshrunkCount))
        : images.filter((i) => i.isUnshrunk).length,
    activeCaptureMode,
    triageMap,
    ratingMap,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };
}

function sanitizePixelBlastGameState(raw: unknown): PixelBlastGameState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.board) || obj.board.length < 6 || obj.board.length > 36) return null;

  const gridRows = obj.board.length;
  const firstRow = obj.board[0];
  if (!Array.isArray(firstRow) || firstRow.length < 6 || firstRow.length > 36) return null;
  const gridCols = firstRow.length;

  const board: (-1 | 0 | 1)[][] = [];
  for (let r = 0; r < gridRows; r += 1) {
    const row = obj.board[r];
    if (!Array.isArray(row) || row.length !== gridCols) return null;
    const cleanRow: (-1 | 0 | 1)[] = [];
    for (let c = 0; c < gridCols; c += 1) {
      const cell = row[c];
      cleanRow.push(cell === -1 ? -1 : cell === 1 ? 1 : 0);
    }
    board.push(cleanRow);
  }

  const rawGridSize = Number(obj.gridSize);
  const gridSize: PixelBlastGridSize = VALID_GRID_SIZES.has(rawGridSize)
    ? (rawGridSize as PixelBlastGridSize)
    : 16;

  const rawPhase = String(obj.phase || 'TITLE');
  // Automatically pause live sessions on reload so timers and rivals do not advance before player returns
  const phase: PixelBlastGameState['phase'] =
    rawPhase === 'PLAYING' || rawPhase === 'PAUSED'
      ? 'PAUSED'
      : rawPhase === 'LEVEL_CLEAR'
        ? 'LEVEL_CLEAR'
        : rawPhase === 'GAME_OVER'
          ? 'GAME_OVER'
          : 'TITLE';

  const activeShapeId = VALID_SHAPE_IDS.has(Number(obj.activeShapeId))
    ? Number(obj.activeShapeId)
    : 0;
  const nextShapeId = VALID_SHAPE_IDS.has(Number(obj.nextShapeId))
    ? Number(obj.nextShapeId)
    : 1;

  const rawColorIdx = Number(obj.colorIndex);
  const colorIndex = Number.isFinite(rawColorIdx)
    ? Math.abs(Math.round(rawColorIdx)) % VIVID_BLOCK_PALETTE_COUNT
    : 0;

  const rawLastClearedRows = Array.isArray(obj.lastClearedRows)
    ? obj.lastClearedRows
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n < gridRows)
    : [];
  const rawLastClearedCols = Array.isArray(obj.lastClearedCols)
    ? obj.lastClearedCols
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n < gridCols)
    : [];

  return {
    phase,
    mode: obj.mode === 'relaxed' ? 'relaxed' : 'timed',
    gridSize,
    gridRows,
    gridCols,
    board,
    activeShapeId,
    nextShapeId,
    colorIndex,
    score: Math.max(0, Math.round(Number(obj.score) || 0)),
    level: Math.max(1, Math.round(Number(obj.level) || 1)),
    blasts: Math.max(0, Math.round(Number(obj.blasts) || 0)),
    frenzyProgress: Math.max(0, Math.round(Number(obj.frenzyProgress) || 0)),
    timeRemaining: Math.max(0, Number(obj.timeRemaining) || 0),
    imagesRevealedThisRun: Math.max(
      0,
      Math.round(Number(obj.imagesRevealedThisRun) || 0)
    ),
    lastCallout:
      typeof obj.lastCallout === 'string' && obj.lastCallout.trim()
        ? obj.lastCallout.slice(0, 120)
        : null,
    lastClearKind:
      obj.lastClearKind === 'single' ||
      obj.lastClearKind === 'double' ||
      obj.lastClearKind === 'blast' ||
      obj.lastClearKind === 'frenzy' ||
      obj.lastClearKind === 'level'
        ? obj.lastClearKind
        : 'none',
    lastClearedRows: rawLastClearedRows,
    lastClearedCols: rawLastClearedCols,
    noMoveReason:
      obj.noMoveReason === 'time' || obj.noMoveReason === 'stuck'
        ? obj.noMoveReason
        : null,
  };
}

export function sanitizePixelBlastSessionSnapshot(
  raw: unknown
): PixelBlastSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawGridSize = Number(obj.gridSize);
  const gridSize: PixelBlastGridSize = VALID_GRID_SIZES.has(rawGridSize)
    ? (rawGridSize as PixelBlastGridSize)
    : 16;

  const diffRaw = String(obj.rivalDifficulty || 'medium');
  const rivalDifficulty: RivalDifficulty =
    diffRaw === 'easy' || diffRaw === 'hard' ? diffRaw : 'medium';

  const uploadedItems: PixelBlastUploadedItemSnapshot[] = [];
  if (Array.isArray(obj.uploadedItems)) {
    for (const item of obj.uploadedItems.slice(0, 16)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || !isPersistableImageUrl(rec.url, 120_000)) continue;
      const thumb = isPersistableImageUrl(rec.thumbnailUrl, 120_000)
        ? String(rec.thumbnailUrl).trim()
        : String(rec.url).trim();
      uploadedItems.push({
        id,
        title: typeof rec.title === 'string' ? rec.title.slice(0, 160) : 'Custom Image',
        sourceLabel:
          typeof rec.sourceLabel === 'string' ? rec.sourceLabel.slice(0, 80) : 'Saved',
        sourceKind:
          rec.sourceKind === 'curated' ||
          rec.sourceKind === 'capture' ||
          rec.sourceKind === 'tray'
            ? rec.sourceKind
            : 'upload',
        url: String(rec.url).trim(),
        thumbnailUrl: thumb,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 180)
            : 'image.jpg',
        ...(typeof rec.width === 'number' && Number.isFinite(rec.width) && rec.width > 0
          ? { width: Math.round(rec.width) }
          : {}),
        ...(typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0
          ? { height: Math.round(rec.height) }
          : {}),
      });
    }
  }

  const rawScores =
    obj.raceScores && typeof obj.raceScores === 'object'
      ? (obj.raceScores as Record<string, unknown>)
      : {};

  const sanitizeIdList = (rawList: unknown, limit = 60): string[] => {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of rawList) {
      if (typeof v !== 'string') continue;
      const trimmed = v.trim().slice(0, 160);
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
      if (out.length >= limit) break;
    }
    return out;
  };

  return {
    gridSize,
    keepAspectRatio: typeof obj.keepAspectRatio === 'boolean' ? obj.keepAspectRatio : true,
    opponentMode: obj.opponentMode === 'rival' ? 'rival' : 'solo',
    rivalDifficulty,
    mode: obj.mode === 'relaxed' ? 'relaxed' : 'timed',
    selectedImageId:
      typeof obj.selectedImageId === 'string' ? obj.selectedImageId.trim().slice(0, 160) : '',
    activeDeckId:
      typeof obj.activeDeckId === 'string' && obj.activeDeckId.trim()
        ? obj.activeDeckId.trim().slice(0, 64)
        : undefined,
    uploadedItems,
    hiddenExternalIds: sanitizeIdList(obj.hiddenExternalIds, 80),
    captureOrderIds: sanitizeIdList(obj.captureOrderIds, 48),
    trayOrderIds: sanitizeIdList(obj.trayOrderIds, 48),
    gameState: sanitizePixelBlastGameState(obj.gameState),
    rivalState: sanitizePixelBlastGameState(obj.rivalState),
    raceElapsedSec: Math.max(0, Number(obj.raceElapsedSec) || 0),
    raceScores: {
      player: Math.max(0, Math.round(Number(rawScores.player) || 0)),
      rival: Math.max(0, Math.round(Number(rawScores.rival) || 0)),
    },
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

export function sanitizeImageGenDraftSnapshot(raw: unknown): ImageGenDraftSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  return {
    mode: obj.mode === 'img2img' ? 'img2img' : 'txt2img',
    img2imgSubMode:
      obj.img2imgSubMode === 'inpaint' || obj.img2imgSubMode === 'outpaint'
        ? obj.img2imgSubMode
        : 'standard',
    prompt: typeof obj.prompt === 'string' ? obj.prompt.slice(0, 4000) : '',
    negativePrompt:
      typeof obj.negativePrompt === 'string' ? obj.negativePrompt.slice(0, 2000) : '',
    width: Math.max(64, Math.min(4096, Math.round(Number(obj.width) || 1024))),
    height: Math.max(64, Math.min(4096, Math.round(Number(obj.height) || 1024))),
    steps: Math.max(1, Math.min(150, Math.round(Number(obj.steps) || 28))),
    cfgScale: Math.max(1, Math.min(30, Number(obj.cfgScale) || 7)),
    sampler: typeof obj.sampler === 'string' ? obj.sampler.slice(0, 80) : 'DPM++ 2M',
    scheduler: typeof obj.scheduler === 'string' ? obj.scheduler.slice(0, 80) : 'auto',
    denoisingStrength: Math.max(0.01, Math.min(1, Number(obj.denoisingStrength) || 0.65)),
    batchCount: Math.max(1, Math.min(4, Math.round(Number(obj.batchCount) || 1))),
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };
}

const VALID_GALLERY_LAYOUTS = new Set<GalleryLayoutMode>(['grid', 'masonry', 'list']);
const VALID_GALLERY_SORTS = new Set<GallerySortField>([
  'name',
  'date',
  'size',
  'resolution',
  'aspect',
  'folder',
  'rating',
]);
const VALID_GALLERY_MEDIA_FILTERS = new Set<GalleryMediaKindFilter>([
  'all',
  'image',
  'video',
  'audio',
]);
const VALID_GALLERY_ORIENTATIONS = new Set<GalleryOrientationFilter>([
  'all',
  'landscape',
  'portrait',
  'square',
]);

export function sanitizeGalleryActiveSource(raw: unknown): 'local' | 'smb' | null {
  if (raw === 'local' || raw === 'smb') return raw;
  return null;
}

export function sanitizeLocalGallerySessionSnapshot(
  raw: unknown
): LocalGallerySessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const folderName = typeof obj.folderName === 'string' ? obj.folderName.trim().slice(0, 160) : '';
  const items: FolderGalleryItem[] = [];
  const seenItemIds = new Set<string>();

  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 250)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || seenItemIds.has(id)) continue;
      if (!isPersistableImageUrl(rec.previewUrl, 120_000)) continue;

      const mediaKind: GalleryMediaKind =
        rec.mediaKind === 'video' || rec.mediaKind === 'audio' ? rec.mediaKind : 'image';

      // Strip data: thumbnails for images to keep JSON payloads well under 1 MB;
      // keep non-data URLs or compact video posters (<= 32 KB) so video cards still show posters.
      let thumbnailUrl: string | undefined;
      if (isPersistableImageUrl(rec.thumbnailUrl, 32_000)) {
        const thumbStr = String(rec.thumbnailUrl).trim();
        if (!thumbStr.startsWith('data:') || mediaKind === 'video') {
          thumbnailUrl = thumbStr;
        }
      }

      const rawRotation = Math.round(Number(rec.rotationDeg) || 0);
      const rotationDeg =
        rawRotation === 90 || rawRotation === 180 || rawRotation === 270 ? rawRotation : 0;

      const tags = Array.isArray(rec.tags)
        ? rec.tags
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 28))
            .slice(0, 20)
        : undefined;

      const rawRating = Math.round(Number(rec.rating) || 0);
      const rating = rawRating >= 1 && rawRating <= 5 ? rawRating : undefined;

      seenItemIds.add(id);
      items.push({
        id,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
            : 'media_file',
        relativePath:
          typeof rec.relativePath === 'string' && rec.relativePath.trim()
            ? rec.relativePath.trim().slice(0, 360)
            : 'media_file',
        subfolder:
          typeof rec.subfolder === 'string' && rec.subfolder.trim()
            ? rec.subfolder.trim().slice(0, 260)
            : 'Root',
        previewUrl: String(rec.previewUrl).trim(),
        ...(thumbnailUrl ? { thumbnailUrl } : {}),
        ...(typeof rec.fileSignature === 'string' && rec.fileSignature.trim()
          ? { fileSignature: rec.fileSignature.trim().slice(0, 320) }
          : {}),
        width:
          typeof rec.width === 'number' && Number.isFinite(rec.width) && rec.width > 0
            ? Math.round(rec.width)
            : 0,
        height:
          typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0
            ? Math.round(rec.height)
            : 0,
        sizeBytes:
          typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
            ? Math.round(rec.sizeBytes)
            : 0,
        lastModified:
          typeof rec.lastModified === 'number' &&
          Number.isFinite(rec.lastModified) &&
          rec.lastModified > 0
            ? Math.round(rec.lastModified)
            : Date.now(),
        format:
          typeof rec.format === 'string' && rec.format.trim()
            ? rec.format.trim().slice(0, 16)
            : 'JPG',
        starred: Boolean(rec.starred),
        ...(rating ? { rating } : {}),
        ...(tags && tags.length > 0 ? { tags } : {}),
        rotationDeg,
        mediaKind,
        ...(typeof rec.durationSec === 'number' &&
        Number.isFinite(rec.durationSec) &&
        rec.durationSec > 0
          ? { durationSec: rec.durationSec }
          : {}),
        ...(typeof rec.mimeType === 'string' && rec.mimeType.trim()
          ? { mimeType: rec.mimeType.trim().slice(0, 80) }
          : {}),
      });
    }
  }

  const otherFiles: LocalOtherFileRecord[] = [];
  const seenOtherIds = new Set<string>();
  if (Array.isArray(obj.otherFiles)) {
    for (const rawOther of obj.otherFiles.slice(0, 200)) {
      if (!rawOther || typeof rawOther !== 'object' || Array.isArray(rawOther)) continue;
      const rec = rawOther as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || seenOtherIds.has(id)) continue;
      const downloadUrl = isPersistableImageUrl(rec.downloadUrl, 32_000)
        ? String(rec.downloadUrl).trim()
        : undefined;
      seenOtherIds.add(id);
      otherFiles.push({
        id,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
            : 'file',
        relativePath:
          typeof rec.relativePath === 'string' && rec.relativePath.trim()
            ? rec.relativePath.trim().slice(0, 360)
            : 'file',
        subfolder: typeof rec.subfolder === 'string' ? rec.subfolder.trim().slice(0, 260) : '',
        sizeBytes:
          typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
            ? Math.round(rec.sizeBytes)
            : 0,
        lastModified:
          typeof rec.lastModified === 'number' &&
          Number.isFinite(rec.lastModified) &&
          rec.lastModified > 0
            ? Math.round(rec.lastModified)
            : Date.now(),
        ext: typeof rec.ext === 'string' ? rec.ext.trim().slice(0, 16) : 'FILE',
        mimeType:
          typeof rec.mimeType === 'string' && rec.mimeType.trim()
            ? rec.mimeType.trim().slice(0, 80)
            : 'application/octet-stream',
        ...(downloadUrl ? { downloadUrl } : {}),
      });
    }
  }

  if (items.length === 0 && otherFiles.length === 0 && !folderName) {
    return null;
  }

  const expandedFolderPaths: string[] = [''];
  const seenPaths = new Set<string>(['']);
  if (Array.isArray(obj.expandedFolderPaths)) {
    for (const p of obj.expandedFolderPaths.slice(0, 200)) {
      if (typeof p !== 'string') continue;
      const clean = p.trim().slice(0, 260);
      if (!seenPaths.has(clean)) {
        seenPaths.add(clean);
        expandedFolderPaths.push(clean);
      }
    }
  }

  const rawLayout = String(obj.layoutMode || 'grid') as GalleryLayoutMode;
  const rawSortField = String(obj.sortField || 'name') as GallerySortField;
  const rawMediaFilter = String(obj.mediaKindFilter || 'all') as GalleryMediaKindFilter;
  const rawOrientation = String(obj.orientationFilter || 'all') as GalleryOrientationFilter;

  return {
    folderName: folderName || 'Local Folder',
    items,
    otherFiles,
    browseMode: obj.browseMode === 'flat' ? 'flat' : 'folders',
    currentFolderPath:
      typeof obj.currentFolderPath === 'string' ? obj.currentFolderPath.trim().slice(0, 260) : '',
    includeNestedInFolder: Boolean(obj.includeNestedInFolder),
    showFolderSidebar:
      typeof obj.showFolderSidebar === 'boolean' ? obj.showFolderSidebar : true,
    expandedFolderPaths,
    layoutMode: VALID_GALLERY_LAYOUTS.has(rawLayout) ? rawLayout : 'grid',
    gridZoom: Math.max(1, Math.min(6, Math.round(Number(obj.gridZoom) || 3))),
    gridFitMode: obj.gridFitMode === 'contain' ? 'contain' : 'cover',
    sortField: VALID_GALLERY_SORTS.has(rawSortField) ? rawSortField : 'name',
    sortDirection: obj.sortDirection === 'desc' ? 'desc' : 'asc',
    searchQuery: typeof obj.searchQuery === 'string' ? obj.searchQuery.slice(0, 140) : '',
    subfolderFilter:
      typeof obj.subfolderFilter === 'string' ? obj.subfolderFilter.slice(0, 260) : 'all',
    formatFilter: typeof obj.formatFilter === 'string' ? obj.formatFilter.slice(0, 24) : 'all',
    mediaKindFilter: VALID_GALLERY_MEDIA_FILTERS.has(rawMediaFilter) ? rawMediaFilter : 'all',
    orientationFilter: VALID_GALLERY_ORIENTATIONS.has(rawOrientation) ? rawOrientation : 'all',
    favoritesOnly: Boolean(obj.favoritesOnly),
    ratingFilter: Math.max(0, Math.min(5, Math.round(Number(obj.ratingFilter) || 0))),
    tagFilter: typeof obj.tagFilter === 'string' ? obj.tagFilter.slice(0, 48) : 'all',
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

