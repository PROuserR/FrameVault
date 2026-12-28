/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ScrapedImage, FaceScanResult } from '@/utils/scraper/scraperLogic';
import type { RatingMap, TriageFlag, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import type {
  PixelBlastGameState,
  PixelBlastGridSize,
  PixelBlastMode,
} from '@/utils/pixel-blast/pixelBlastLogic';
import type { RivalDifficulty } from '@/utils/pixel-blast/pixelBlastRivalLogic';
import {
  buildFolderFileSignature,
  extractMediaFormat,
  extractSubfolderPath,
  getGalleryMediaKind,
  getMediaMimeTypeByFilename,
  isSupportedGalleryMediaFile,
  type FolderGalleryItem,
  type GalleryLayoutMode,
  type GalleryMediaKind,
  type GalleryMediaKindFilter,
  type GalleryOrientationFilter,
  type GallerySortDirection,
  type GallerySortField,
} from '@/utils/gallery/folderGalleryLogic';
import {
  extractLocalFileExtension,
  normalizeFolderNodePath,
  type FolderBrowseMode,
  type LocalOtherFileRecord,
} from '@/utils/gallery/folderTreeLogic';
import {
  DEFAULT_SMART_FILTER_STATE,
  type GalleryDatePreset,
  type GallerySizePreset,
  type SmartGalleryFilterState,
} from '@/utils/gallery/galleryToolsLogic';
import type {
  FolderNamingMode,
  HumanImageBiometricProfile,
  IdentityCluster,
} from '@/utils/face-sort/humanClassifierLogic';
import type {
  CaptionStyle,
  CaptionedImageResult,
  GemmaChatTurn,
} from '@/utils/assistant/gemmaCaptionLogic';
import type {
  SmbRemoteFileRecord,
  SmbRemoteFolderRecord,
} from '@/utils/smb/smbGalleryLogic';

export const SQLITE_KV_KEYS = {
  themeConfig: 'themeConfig',
  showCapturePreviews: 'showCapturePreviews',
  sidebarCollapsed: 'sidebarCollapsed',
  relayUrl: 'relayUrl',
  setupWizard: 'setupWizard',
  lastActiveTab: 'lastActiveTab',
  workingTray: 'workingTray',
  captureSession: 'captureSession',
  captureDraft: 'captureDraft',
  galleryActiveSource: 'galleryActiveSource',
  localGallerySession: 'localGallerySession',
  localGalleryViewState: 'localGalleryViewState',
  smbGallerySession: 'smbGallerySession',
  smbGalleryCatalog: 'smbGalleryCatalog',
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
  imageGenPromptScripts: 'imageGenPromptScripts',
  photoEditorSession: 'photoEditorSession',
  gifMakerSession: 'gifMakerSession',
  faceSortSession: 'faceSortSession',
  assistantSession: 'assistantSession',
  assistantOpen: 'assistantOpen',
  customLlmSettings: 'customLlmSettings',
  playerPrefs: 'playerPrefs',
  playerPositions: 'playerPositions',
  playerMarkers: 'playerMarkers',
  pausedDirectSave: 'pausedDirectSave',
  pausedArchive: 'pausedArchive',
} as const;

export const VALID_WORKSPACE_TAB_IDS = new Set([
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
export type PersistableDraftExtractorMode = PersistableCaptureMode | 'paste';

export interface CaptureSessionSnapshot {
  images: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  unshrunkCount: number;
  activeCaptureMode: PersistableCaptureMode;
  triageMap: TriageMap;
  ratingMap: RatingMap;
  selectedImageId?: string | null;
  faceScanMap?: Record<string, FaceScanResult>;
  updatedAt: number;
}

export interface CaptureDraftSnapshot {
  mode: PersistableDraftExtractorMode;
  url: string;
  customHtml: string;
  linkListInput: string;
  followLinkedPages: boolean;
  nestedFilterPattern: string;
  nestedSameOriginOnly: boolean;
  nestedMaxGalleries: number;
  igProfileInput: string;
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

export interface LocalGalleryViewStateSnapshot {
  folderName: string;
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
  smartFilters: SmartGalleryFilterState;
  showSmartFilters: boolean;
  onlyHumanFaces: boolean;
  activeAlbumId: string | null;
  selectedIds: string[];
  lightboxItemId: string | null;
  visibleLimit: number;
  savedAt: number;
}

export interface LocalGallerySessionSnapshot extends LocalGalleryViewStateSnapshot {
  items: FolderGalleryItem[];
  otherFiles: LocalOtherFileRecord[];
  faceScanMap: Record<string, FaceScanResult>;
  backedByGalleryFiles?: boolean;
  expectedItemCount?: number;
}

export interface CachedGalleryFileRecordInput {
  id: string;
  folderName: string;
  relativePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  lastModified?: number;
  hasBinary?: boolean;
  isThumbnail?: boolean;
  url: string;
  createdAt?: number;
}

export interface SmbGallerySessionSnapshot {
  isConnected: boolean;
  isVirtualDemo: boolean;
  authMode?: 'guest' | 'credentials';
  host: string;
  port: number;
  share: string;
  subPath: string;
  username: string;
  domain: string;
  recursive: boolean;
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
  smartFilters: SmartGalleryFilterState;
  showSmartFilters: boolean;
  activeAlbumId: string | null;
  selectedIds: string[];
  lightboxItemId: string | null;
  visibleLimit: number;
  showConnectionWorkbench: boolean;
  savedAt: number;
}

export interface SmbGalleryCatalogSnapshot {
  host: string;
  port: number;
  share: string;
  subPath: string;
  connectedUnc: string;
  connectedDialect: string;
  truncatedNotice: boolean;
  foldersTruncatedNotice: boolean;
  items: FolderGalleryItem[];
  otherFiles: SmbRemoteFileRecord[];
  remoteFolders: SmbRemoteFolderRecord[];
  savedAt: number;
}

export interface FaceSortSavedItemSnapshot {
  id: string;
  sourceKind: 'browser' | 'disk' | 'remote';
  filename: string;
  relativePath: string;
  previewUrl: string;
  sizeBytes: number;
}

export interface FaceSortSessionSnapshot {
  intakeMode: 'browser' | 'disk';
  sourceLabel: string;
  folderNamingMode: FolderNamingMode;
  diskPathInput: string;
  diskScannedRoot: string;
  diskOutputDir: string;
  diskRecursive: boolean;
  items: FaceSortSavedItemSnapshot[];
  profiles: HumanImageBiometricProfile[];
  clusters: IdentityCluster[];
  activeClusterId: string | null;
  statusMsg: string | null;
  savedAt: number;
}

export interface AssistantSavedCaptionInputSnapshot {
  id: string;
  filename: string;
  relativePath: string;
  previewUrl: string;
  remoteUrl?: string;
  referer?: string;
  sizeBytes: number;
}

export interface AssistantSessionSnapshot {
  subMode: 'chat' | 'caption';
  chatInput: string;
  chatMessages: GemmaChatTurn[];
  captionSourceMode: 'select' | 'directory';
  selectedCaptionItems: AssistantSavedCaptionInputSnapshot[];
  captionResults: CaptionedImageResult[];
  captionStyle: CaptionStyle;
  customCaptionFocus: string;
  dirPathInput: string;
  scannedDirRoot: string;
  dirRecursive: boolean;
  writeSidecars: boolean;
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

  const selectedRaw =
    typeof obj.selectedImageId === 'string' ? obj.selectedImageId.trim().slice(0, 140) : '';
  const selectedImageId = selectedRaw && validIds.has(selectedRaw) ? selectedRaw : null;

  const faceScanMap = sanitizeFaceScanMap(obj.faceScanMap, validIds);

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
    selectedImageId,
    faceScanMap,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };
}

const VALID_DRAFT_EXTRACTOR_MODES = new Set<PersistableDraftExtractorMode>([
  'url',
  'nested',
  'links',
  'instagram',
  'harvester',
  'paste',
]);

export function sanitizeCaptureDraftSnapshot(raw: unknown): CaptureDraftSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const modeRaw = String(obj.mode || 'url') as PersistableDraftExtractorMode;
  const mode: PersistableDraftExtractorMode = VALID_DRAFT_EXTRACTOR_MODES.has(modeRaw)
    ? modeRaw
    : 'url';
  const rawMax = Math.round(Number(obj.nestedMaxGalleries));
  return {
    mode,
    url: typeof obj.url === 'string' ? obj.url.slice(0, 1200) : '',
    customHtml: typeof obj.customHtml === 'string' ? obj.customHtml.slice(0, 60_000) : '',
    linkListInput: typeof obj.linkListInput === 'string' ? obj.linkListInput.slice(0, 24_000) : '',
    followLinkedPages: typeof obj.followLinkedPages === 'boolean' ? obj.followLinkedPages : true,
    nestedFilterPattern:
      typeof obj.nestedFilterPattern === 'string' ? obj.nestedFilterPattern.slice(0, 240) : '',
    nestedSameOriginOnly:
      typeof obj.nestedSameOriginOnly === 'boolean' ? obj.nestedSameOriginOnly : true,
    nestedMaxGalleries:
      Number.isFinite(rawMax) && rawMax >= 1 ? Math.min(200, rawMax) : 30,
    igProfileInput:
      typeof obj.igProfileInput === 'string' ? obj.igProfileInput.slice(0, 320) : '',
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

const VALID_DATE_PRESETS = new Set<GalleryDatePreset>([
  'all',
  'today',
  '7d',
  '30d',
  'year',
  'custom',
]);
const VALID_SIZE_PRESETS = new Set<GallerySizePreset>([
  'all',
  'tiny',
  'small',
  'medium',
  'large',
]);

function sanitizeStringIdArray(
  rawList: unknown,
  limit = 250,
  validSet?: Set<string>
): string[] {
  if (!Array.isArray(rawList)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of rawList) {
    if (typeof v !== 'string') continue;
    const clean = v.trim().slice(0, 140);
    if (!clean || seen.has(clean)) continue;
    if (validSet && !validSet.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

export function sanitizeSmartGalleryFilterState(raw: unknown): SmartGalleryFilterState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SMART_FILTER_STATE, tagFilters: [] };
  }
  const obj = raw as Record<string, unknown>;
  const datePresetRaw = String(obj.datePreset || 'all') as GalleryDatePreset;
  const sizePresetRaw = String(obj.sizePreset || 'all') as GallerySizePreset;
  const tagFilters: string[] = [];
  const seenTags = new Set<string>();
  if (Array.isArray(obj.tagFilters)) {
    for (const rawTag of obj.tagFilters.slice(0, 20)) {
      if (typeof rawTag !== 'string') continue;
      const clean = rawTag.trim().slice(0, 40);
      if (!clean || seenTags.has(clean.toLowerCase())) continue;
      seenTags.add(clean.toLowerCase());
      tagFilters.push(clean);
    }
  }
  return {
    datePreset: VALID_DATE_PRESETS.has(datePresetRaw) ? datePresetRaw : 'all',
    dateFrom: typeof obj.dateFrom === 'string' ? obj.dateFrom.slice(0, 24) : '',
    dateTo: typeof obj.dateTo === 'string' ? obj.dateTo.slice(0, 24) : '',
    sizePreset: VALID_SIZE_PRESETS.has(sizePresetRaw) ? sizePresetRaw : 'all',
    tagFilters,
  };
}

export function sanitizeFaceScanMap(
  raw: unknown,
  validIds?: Set<string>
): Record<string, FaceScanResult> {
  const out: Record<string, FaceScanResult> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 250) break;
    const id = k.trim().slice(0, 140);
    if (!id) continue;
    if (validIds && !validIds.has(id)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    out[id] = {
      hasHumanFace: Boolean(rec.hasHumanFace),
      faceCount: Math.max(0, Math.round(Number(rec.faceCount) || 0)),
      confidence: Math.max(0, Math.min(1, Number(rec.confidence) || 0)),
      subjectSummary:
        typeof rec.subjectSummary === 'string' ? rec.subjectSummary.slice(0, 180) : '',
      ...(typeof rec.error === 'string' && rec.error.trim()
        ? { error: rec.error.slice(0, 140) }
        : {}),
    };
    count += 1;
  }
  return out;
}

function sanitizeExpandedFolderPathsList(raw: unknown): string[] {
  const expandedFolderPaths: string[] = [''];
  const seenPaths = new Set<string>(['']);
  if (Array.isArray(raw)) {
    for (const p of raw.slice(0, 200)) {
      if (typeof p !== 'string') continue;
      const clean = p.trim().slice(0, 260);
      if (!seenPaths.has(clean)) {
        seenPaths.add(clean);
        expandedFolderPaths.push(clean);
      }
    }
  }
  return expandedFolderPaths;
}

export function sanitizeLocalGalleryViewStateSnapshot(
  raw: unknown
): LocalGalleryViewStateSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawLayout = String(obj.layoutMode || 'grid') as GalleryLayoutMode;
  const rawSortField = String(obj.sortField || 'name') as GallerySortField;
  const rawMediaFilter = String(obj.mediaKindFilter || 'all') as GalleryMediaKindFilter;
  const rawOrientation = String(obj.orientationFilter || 'all') as GalleryOrientationFilter;
  const rawVisibleLimit = Math.round(Number(obj.visibleLimit));

  const lightboxRaw =
    typeof obj.lightboxItemId === 'string' ? obj.lightboxItemId.trim().slice(0, 140) : '';
  const activeAlbumRaw =
    typeof obj.activeAlbumId === 'string' ? obj.activeAlbumId.trim().slice(0, 100) : '';

  return {
    folderName: typeof obj.folderName === 'string' ? obj.folderName.trim().slice(0, 160) : '',
    browseMode: obj.browseMode === 'flat' ? 'flat' : 'folders',
    currentFolderPath:
      typeof obj.currentFolderPath === 'string' ? obj.currentFolderPath.trim().slice(0, 260) : '',
    includeNestedInFolder: Boolean(obj.includeNestedInFolder),
    showFolderSidebar:
      typeof obj.showFolderSidebar === 'boolean' ? obj.showFolderSidebar : true,
    expandedFolderPaths: sanitizeExpandedFolderPathsList(obj.expandedFolderPaths),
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
    smartFilters: sanitizeSmartGalleryFilterState(obj.smartFilters),
    showSmartFilters: Boolean(obj.showSmartFilters),
    onlyHumanFaces: Boolean(obj.onlyHumanFaces),
    activeAlbumId: activeAlbumRaw || null,
    selectedIds: sanitizeStringIdArray(obj.selectedIds, 250),
    lightboxItemId: lightboxRaw || null,
    visibleLimit:
      Number.isFinite(rawVisibleLimit) && rawVisibleLimit >= 60
        ? Math.min(3000, rawVisibleLimit)
        : 60,
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

export function sanitizeLocalGallerySessionSnapshot(
  raw: unknown
): LocalGallerySessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const folderName = typeof obj.folderName === 'string' ? obj.folderName.trim().slice(0, 160) : '';
  const backedByGalleryFiles = Boolean(obj.backedByGalleryFiles);
  const rawExpected = Number(obj.expectedItemCount);
  const expectedItemCount =
    Number.isFinite(rawExpected) && rawExpected >= 0 ? Math.round(rawExpected) : undefined;
  const items: FolderGalleryItem[] = [];
  const seenItemIds = new Set<string>();

  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 3000)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || seenItemIds.has(id)) continue;
      const hasExplicitNoBinary = rec.hasBinary === false;
      const previewPersistable = isPersistableImageUrl(rec.previewUrl, 120_000);
      if (!previewPersistable && !hasExplicitNoBinary) continue;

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
        previewUrl: previewPersistable ? String(rec.previewUrl).trim() : '',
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
        ...(typeof rec.hasBinary === 'boolean' ? { hasBinary: rec.hasBinary } : {}),
        ...(typeof rec.isThumbnail === 'boolean' ? { isThumbnail: rec.isThumbnail } : {}),
      });
    }
  }

  const otherFiles: LocalOtherFileRecord[] = [];
  const seenOtherIds = new Set<string>();
  if (Array.isArray(obj.otherFiles)) {
    for (const rawOther of obj.otherFiles.slice(0, 1000)) {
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

  if (items.length === 0 && otherFiles.length === 0 && !folderName && !backedByGalleryFiles) {
    return null;
  }

  const view = sanitizeLocalGalleryViewStateSnapshot(obj);
  const preserveHeaderSelections = backedByGalleryFiles && items.length === 0;
  const selectedIds = preserveHeaderSelections
    ? sanitizeStringIdArray(view?.selectedIds, 250)
    : sanitizeStringIdArray(view?.selectedIds, 250, seenItemIds);
  const lightboxItemId = preserveHeaderSelections
    ? view?.lightboxItemId || null
    : view?.lightboxItemId && seenItemIds.has(view.lightboxItemId)
      ? view.lightboxItemId
      : null;

  return {
    folderName: folderName || 'Local Folder',
    items,
    otherFiles,
    ...(backedByGalleryFiles ? { backedByGalleryFiles: true } : {}),
    ...(typeof expectedItemCount === 'number' ? { expectedItemCount } : {}),
    browseMode: view?.browseMode || 'folders',
    currentFolderPath: view?.currentFolderPath || '',
    includeNestedInFolder: view?.includeNestedInFolder || false,
    showFolderSidebar: view?.showFolderSidebar ?? true,
    expandedFolderPaths: sanitizeExpandedFolderPathsList(view?.expandedFolderPaths),
    layoutMode: view?.layoutMode || 'grid',
    gridZoom: view?.gridZoom || 3,
    gridFitMode: view?.gridFitMode || 'cover',
    sortField: view?.sortField || 'name',
    sortDirection: view?.sortDirection || 'asc',
    searchQuery: view?.searchQuery || '',
    subfolderFilter: view?.subfolderFilter || 'all',
    formatFilter: view?.formatFilter || 'all',
    mediaKindFilter: view?.mediaKindFilter || 'all',
    orientationFilter: view?.orientationFilter || 'all',
    favoritesOnly: view?.favoritesOnly || false,
    ratingFilter: view?.ratingFilter || 0,
    tagFilter: view?.tagFilter || 'all',
    smartFilters: view?.smartFilters || { ...DEFAULT_SMART_FILTER_STATE, tagFilters: [] },
    showSmartFilters: view?.showSmartFilters || false,
    onlyHumanFaces: view?.onlyHumanFaces || false,
    activeAlbumId: view?.activeAlbumId || null,
    selectedIds,
    lightboxItemId,
    visibleLimit: view?.visibleLimit || 60,
    faceScanMap: sanitizeFaceScanMap(
      obj.faceScanMap,
      preserveHeaderSelections ? undefined : seenItemIds
    ),
    savedAt: view?.savedAt || Date.now(),
  };
}

export function mergeLocalGallerySessionWithView(
  session: LocalGallerySessionSnapshot,
  view: LocalGalleryViewStateSnapshot | null
): LocalGallerySessionSnapshot {
  if (!view || view.savedAt < session.savedAt) {
    return session;
  }
  const validIds = new Set(session.items.map((it) => it.id));
  const selectedIds = view.selectedIds.filter((id) => validIds.has(id));
  const lightboxItemId =
    view.lightboxItemId && validIds.has(view.lightboxItemId) ? view.lightboxItemId : null;

  return {
    ...session,
    folderName: view.folderName || session.folderName,
    browseMode: view.browseMode,
    currentFolderPath: view.currentFolderPath,
    includeNestedInFolder: view.includeNestedInFolder,
    showFolderSidebar: view.showFolderSidebar,
    expandedFolderPaths:
      view.expandedFolderPaths.length > 0 ? view.expandedFolderPaths : session.expandedFolderPaths,
    layoutMode: view.layoutMode,
    gridZoom: view.gridZoom,
    gridFitMode: view.gridFitMode,
    sortField: view.sortField,
    sortDirection: view.sortDirection,
    searchQuery: view.searchQuery,
    subfolderFilter: view.subfolderFilter,
    formatFilter: view.formatFilter,
    mediaKindFilter: view.mediaKindFilter,
    orientationFilter: view.orientationFilter,
    favoritesOnly: view.favoritesOnly,
    ratingFilter: view.ratingFilter,
    tagFilter: view.tagFilter,
    smartFilters: view.smartFilters,
    showSmartFilters: view.showSmartFilters,
    onlyHumanFaces: view.onlyHumanFaces,
    activeAlbumId: view.activeAlbumId,
    selectedIds,
    lightboxItemId,
    visibleLimit: view.visibleLimit,
    savedAt: view.savedAt,
  };
}

export function reconstructLocalGalleryFromCachedFiles(
  files: CachedGalleryFileRecordInput[],
  view: LocalGalleryViewStateSnapshot | null
): LocalGallerySessionSnapshot | null {
  if (!Array.isArray(files) || files.length === 0) return null;

  const items: FolderGalleryItem[] = [];
  const otherFiles: LocalOtherFileRecord[] = [];
  const fallbackFolderName =
    view?.folderName ||
    files.find((f) => typeof f.folderName === 'string' && f.folderName.trim())?.folderName.trim() ||
    'Local Folder';

  for (const file of files) {
    if (!file || typeof file.id !== 'string' || !file.id.trim()) continue;
    const hasBinary =
      typeof file.hasBinary === 'boolean'
        ? file.hasBinary
        : isPersistableImageUrl(file.url, 120_000);
    const persistableUrl = hasBinary && isPersistableImageUrl(file.url, 120_000) ? file.url : '';
    if (hasBinary && !persistableUrl) continue;

    const filename = (file.filename || 'file').trim() || 'file';
    const relativePath = (file.relativePath || filename).trim() || filename;
    const mimeType = (file.mimeType || getMediaMimeTypeByFilename(filename)).trim();
    const createdAt =
      typeof file.createdAt === 'number' && Number.isFinite(file.createdAt) && file.createdAt > 0
        ? Math.round(file.createdAt)
        : Date.now();
    const lastModified =
      typeof file.lastModified === 'number' &&
      Number.isFinite(file.lastModified) &&
      file.lastModified > 0
        ? Math.round(file.lastModified)
        : createdAt;
    const originalSize = Math.max(0, Math.round(Number(file.originalSizeBytes) || 0));
    const sizeBytes = originalSize > 0 ? originalSize : Math.max(0, Math.round(Number(file.sizeBytes) || 0));
    const width =
      typeof file.width === 'number' && Number.isFinite(file.width) && file.width > 0
        ? Math.round(file.width)
        : 0;
    const height =
      typeof file.height === 'number' && Number.isFinite(file.height) && file.height > 0
        ? Math.round(file.height)
        : 0;

    if (isSupportedGalleryMediaFile({ name: filename, type: mimeType })) {
      items.push({
        id: file.id.trim(),
        filename,
        relativePath,
        subfolder: extractSubfolderPath(relativePath),
        previewUrl: persistableUrl,
        ...(file.isThumbnail && persistableUrl ? { thumbnailUrl: persistableUrl } : {}),
        fileSignature: buildFolderFileSignature(relativePath, sizeBytes, lastModified),
        width,
        height,
        sizeBytes,
        lastModified,
        format: extractMediaFormat(filename, mimeType),
        mediaKind: getGalleryMediaKind({ name: filename, type: mimeType }),
        mimeType,
        starred: false,
        rotationDeg: 0,
        hasBinary,
        ...(file.isThumbnail ? { isThumbnail: true } : {}),
      });
    } else {
      otherFiles.push({
        id: file.id.trim(),
        filename,
        relativePath,
        subfolder: normalizeFolderNodePath(extractSubfolderPath(relativePath)),
        sizeBytes,
        lastModified,
        ext: extractLocalFileExtension(filename),
        mimeType: mimeType || 'application/octet-stream',
        ...(persistableUrl ? { downloadUrl: persistableUrl } : {}),
      });
    }
  }

  if (items.length === 0 && otherFiles.length === 0) return null;

  const base = sanitizeLocalGallerySessionSnapshot({
    ...(view || {}),
    folderName: fallbackFolderName,
    items,
    otherFiles,
    backedByGalleryFiles: true,
    expectedItemCount: items.length,
  });
  if (!base) return null;
  return mergeLocalGallerySessionWithView(base, view);
}

export function sanitizeSmbGallerySessionSnapshot(
  raw: unknown
): SmbGallerySessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const view = sanitizeLocalGalleryViewStateSnapshot(obj);
  const rawPort = Math.round(Number(obj.port));

  return {
    isConnected: Boolean(obj.isConnected),
    isVirtualDemo: Boolean(obj.isVirtualDemo),
    ...(obj.authMode === 'guest' || obj.authMode === 'credentials'
      ? { authMode: obj.authMode }
      : {}),
    host: typeof obj.host === 'string' ? obj.host.trim().slice(0, 200) : '',
    port: Number.isFinite(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 445,
    share: typeof obj.share === 'string' ? obj.share.trim().slice(0, 160) : '',
    subPath: typeof obj.subPath === 'string' ? obj.subPath.trim().slice(0, 260) : '',
    username: typeof obj.username === 'string' ? obj.username.trim().slice(0, 160) : '',
    domain: typeof obj.domain === 'string' ? obj.domain.trim().slice(0, 160) : '',
    recursive: typeof obj.recursive === 'boolean' ? obj.recursive : true,
    browseMode: view?.browseMode || 'folders',
    currentFolderPath: view?.currentFolderPath || '',
    includeNestedInFolder: view?.includeNestedInFolder || false,
    showFolderSidebar: view?.showFolderSidebar ?? true,
    expandedFolderPaths: view?.expandedFolderPaths || [''],
    layoutMode: view?.layoutMode || 'grid',
    gridZoom: view?.gridZoom || 3,
    gridFitMode: view?.gridFitMode || 'cover',
    sortField: view?.sortField || 'name',
    sortDirection: view?.sortDirection || 'asc',
    searchQuery: view?.searchQuery || '',
    subfolderFilter: view?.subfolderFilter || 'all',
    formatFilter: view?.formatFilter || 'all',
    mediaKindFilter: view?.mediaKindFilter || 'all',
    orientationFilter: view?.orientationFilter || 'all',
    favoritesOnly: view?.favoritesOnly || false,
    ratingFilter: view?.ratingFilter || 0,
    tagFilter: view?.tagFilter || 'all',
    smartFilters: view?.smartFilters || { ...DEFAULT_SMART_FILTER_STATE, tagFilters: [] },
    showSmartFilters: view?.showSmartFilters || false,
    activeAlbumId: view?.activeAlbumId || null,
    selectedIds: view?.selectedIds || [],
    lightboxItemId: view?.lightboxItemId || null,
    visibleLimit: view?.visibleLimit || 60,
    showConnectionWorkbench:
      typeof obj.showConnectionWorkbench === 'boolean' ? obj.showConnectionWorkbench : true,
    savedAt: view?.savedAt || Date.now(),
  };
}

/**
 * Sanitizes a non-secret cached SMB share catalog (items, companion files, folder tree)
 * so previously browsed network folders stay visible immediately after page reload.
 * Strictly excludes passwords, tokens, and session secrets.
 */
export function sanitizeSmbGalleryCatalogSnapshot(
  raw: unknown
): SmbGalleryCatalogSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const host = typeof obj.host === 'string' ? obj.host.trim().slice(0, 200) : '';
  const share = typeof obj.share === 'string' ? obj.share.trim().slice(0, 160) : '';
  if (!host || !share) return null;

  const rawPort = Math.round(Number(obj.port));
  const port = Number.isFinite(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 445;

  const items: FolderGalleryItem[] = [];
  const seenItemIds = new Set<string>();
  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 600)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || seenItemIds.has(id)) continue;
      seenItemIds.add(id);

      const mediaKind: GalleryMediaKind =
        rec.mediaKind === 'video' || rec.mediaKind === 'audio' ? rec.mediaKind : 'image';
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

      // Strip ephemeral session-bound /api/smb/file?sessionId=... URLs so reloaded cards don't 404
      // before reconnecting, while preserving metadata, folder structure, and filenames.
      const rawPreview = typeof rec.previewUrl === 'string' ? rec.previewUrl.trim() : '';
      const safePreview =
        rawPreview &&
        !rawPreview.includes('/api/smb/') &&
        isPersistableImageUrl(rawPreview, 32_000)
          ? rawPreview
          : '';
      const rawThumb = typeof rec.thumbnailUrl === 'string' ? rec.thumbnailUrl.trim() : '';
      const safeThumb =
        rawThumb && !rawThumb.includes('/api/smb/') && isPersistableImageUrl(rawThumb, 32_000)
          ? rawThumb
          : undefined;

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
        previewUrl: safePreview,
        ...(safeThumb ? { thumbnailUrl: safeThumb } : {}),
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
        hasBinary: Boolean(safePreview || safeThumb),
      });
    }
  }

  const otherFiles: SmbRemoteFileRecord[] = [];
  const seenOtherPaths = new Set<string>();
  if (Array.isArray(obj.otherFiles)) {
    for (const rawOther of obj.otherFiles.slice(0, 300)) {
      if (!rawOther || typeof rawOther !== 'object' || Array.isArray(rawOther)) continue;
      const rec = rawOther as Record<string, unknown>;
      const relativePath =
        typeof rec.relativePath === 'string' ? rec.relativePath.trim().slice(0, 360) : '';
      if (!relativePath || seenOtherPaths.has(relativePath)) continue;
      seenOtherPaths.add(relativePath);
      otherFiles.push({
        relativePath,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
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
      });
    }
  }

  const remoteFolders: SmbRemoteFolderRecord[] = [];
  const seenFolderPaths = new Set<string>();
  if (Array.isArray(obj.remoteFolders)) {
    for (const rawFolder of obj.remoteFolders.slice(0, 500)) {
      if (!rawFolder || typeof rawFolder !== 'object' || Array.isArray(rawFolder)) continue;
      const rec = rawFolder as Record<string, unknown>;
      const folderPath = typeof rec.path === 'string' ? rec.path.trim().slice(0, 260) : '';
      if (seenFolderPaths.has(folderPath)) continue;
      seenFolderPaths.add(folderPath);
      remoteFolders.push({
        path: folderPath,
        name: typeof rec.name === 'string' ? rec.name.trim().slice(0, 160) : folderPath || share,
        parentPath: typeof rec.parentPath === 'string' ? rec.parentPath.trim().slice(0, 260) : '',
        directImageCount: Math.max(0, Math.round(Number(rec.directImageCount) || 0)),
        directOtherFileCount: Math.max(0, Math.round(Number(rec.directOtherFileCount) || 0)),
        directSubfolderCount: Math.max(0, Math.round(Number(rec.directSubfolderCount) || 0)),
        directBytes: Math.max(0, Math.round(Number(rec.directBytes) || 0)),
        ...(rec.skipped ? { skipped: true } : {}),
        ...(rec.truncated ? { truncated: true } : {}),
        ...(typeof rec.error === 'string' && rec.error.trim()
          ? { error: rec.error.trim().slice(0, 160) }
          : {}),
      });
    }
  }

  if (items.length === 0 && otherFiles.length === 0 && remoteFolders.length === 0) {
    return null;
  }

  return {
    host,
    port,
    share,
    subPath: typeof obj.subPath === 'string' ? obj.subPath.trim().slice(0, 260) : '',
    connectedUnc:
      typeof obj.connectedUnc === 'string' ? obj.connectedUnc.trim().slice(0, 320) : '',
    connectedDialect:
      typeof obj.connectedDialect === 'string'
        ? obj.connectedDialect.trim().slice(0, 48)
        : 'SMB2 / SMB3',
    truncatedNotice: Boolean(obj.truncatedNotice),
    foldersTruncatedNotice: Boolean(obj.foldersTruncatedNotice),
    items,
    otherFiles,
    remoteFolders,
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

export function sanitizeFaceSortSessionSnapshot(
  raw: unknown
): FaceSortSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const items: FaceSortSavedItemSnapshot[] = [];
  const validIds = new Set<string>();
  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 250)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || validIds.has(id)) continue;
      if (!isPersistableImageUrl(rec.previewUrl, 60_000)) continue;
      validIds.add(id);
      items.push({
        id,
        sourceKind:
          rec.sourceKind === 'disk' || rec.sourceKind === 'remote' ? rec.sourceKind : 'browser',
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
            : 'image.jpg',
        relativePath:
          typeof rec.relativePath === 'string' && rec.relativePath.trim()
            ? rec.relativePath.trim().slice(0, 360)
            : 'image.jpg',
        previewUrl: String(rec.previewUrl).trim(),
        sizeBytes:
          typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
            ? Math.round(rec.sizeBytes)
            : 0,
      });
    }
  }

  const profiles: HumanImageBiometricProfile[] = [];
  if (Array.isArray(obj.profiles)) {
    for (const rawProf of obj.profiles.slice(0, 250)) {
      if (!rawProf || typeof rawProf !== 'object' || Array.isArray(rawProf)) continue;
      const p = rawProf as HumanImageBiometricProfile;
      if (typeof p.imageId !== 'string' || !validIds.has(p.imageId)) continue;
      profiles.push(p);
    }
  }

  const clusters: IdentityCluster[] = [];
  const validClusterIds = new Set<string>();
  if (Array.isArray(obj.clusters)) {
    for (const rawCluster of obj.clusters.slice(0, 120)) {
      if (!rawCluster || typeof rawCluster !== 'object' || Array.isArray(rawCluster)) continue;
      const c = rawCluster as IdentityCluster;
      if (typeof c.clusterId !== 'string' || !c.clusterId.trim()) continue;
      const keptImageIds = Array.isArray(c.imageIds)
        ? c.imageIds.filter((id) => typeof id === 'string' && validIds.has(id))
        : [];
      if (keptImageIds.length === 0) continue;
      validClusterIds.add(c.clusterId);
      clusters.push({
        ...c,
        imageIds: keptImageIds,
      });
    }
  }

  const diskPathInput =
    typeof obj.diskPathInput === 'string' ? obj.diskPathInput.slice(0, 400) : '';
  const sourceLabel = typeof obj.sourceLabel === 'string' ? obj.sourceLabel.slice(0, 200) : '';
  const intakeMode: 'browser' | 'disk' = obj.intakeMode === 'disk' ? 'disk' : 'browser';

  if (items.length === 0 && !diskPathInput.trim() && !sourceLabel.trim()) {
    return null;
  }

  const rawActiveCluster =
    typeof obj.activeClusterId === 'string' ? obj.activeClusterId.trim() : '';

  return {
    intakeMode,
    sourceLabel,
    folderNamingMode: obj.folderNamingMode === 'descriptive' ? 'descriptive' : 'indexed',
    diskPathInput,
    diskScannedRoot:
      typeof obj.diskScannedRoot === 'string' ? obj.diskScannedRoot.slice(0, 400) : '',
    diskOutputDir: typeof obj.diskOutputDir === 'string' ? obj.diskOutputDir.slice(0, 400) : '',
    diskRecursive: typeof obj.diskRecursive === 'boolean' ? obj.diskRecursive : true,
    items,
    profiles,
    clusters,
    activeClusterId:
      rawActiveCluster && validClusterIds.has(rawActiveCluster)
        ? rawActiveCluster
        : clusters[0]?.clusterId || null,
    statusMsg: typeof obj.statusMsg === 'string' ? obj.statusMsg.slice(0, 320) : null,
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

const VALID_CAPTION_STYLES = new Set<CaptionStyle>([
  'detailed',
  'concise',
  'structured',
  'alt_text',
]);

export function sanitizeAssistantSessionSnapshot(
  raw: unknown
): AssistantSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const chatMessages: GemmaChatTurn[] = [];
  if (Array.isArray(obj.chatMessages)) {
    for (const rawTurn of obj.chatMessages.slice(-40)) {
      if (!rawTurn || typeof rawTurn !== 'object' || Array.isArray(rawTurn)) continue;
      const t = rawTurn as Record<string, unknown>;
      const role = t.role === 'assistant' ? 'assistant' : t.role === 'user' ? 'user' : null;
      if (!role) continue;
      const text = typeof t.text === 'string' ? t.text.slice(0, 12_000) : '';
      const images = Array.isArray(t.images)
        ? t.images
            .filter((img): img is { id: string; filename: string; dataUrl: string } => {
              if (!img || typeof img !== 'object' || Array.isArray(img)) return false;
              const rec = img as Record<string, unknown>;
              return (
                typeof rec.id === 'string' &&
                typeof rec.filename === 'string' &&
                isPersistableImageUrl(rec.dataUrl, 24_000)
              );
            })
            .slice(0, 4)
        : undefined;
      if (!text && (!images || images.length === 0)) continue;
      chatMessages.push({
        role,
        text,
        ...(images && images.length > 0 ? { images } : {}),
      });
    }
  }

  const selectedCaptionItems: AssistantSavedCaptionInputSnapshot[] = [];
  const validCaptionIds = new Set<string>();
  if (Array.isArray(obj.selectedCaptionItems)) {
    for (const rawItem of obj.selectedCaptionItems.slice(0, 120)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || validCaptionIds.has(id)) continue;
      if (!isPersistableImageUrl(rec.previewUrl, 60_000)) continue;
      validCaptionIds.add(id);
      selectedCaptionItems.push({
        id,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
            : 'image.jpg',
        relativePath:
          typeof rec.relativePath === 'string' && rec.relativePath.trim()
            ? rec.relativePath.trim().slice(0, 360)
            : 'image.jpg',
        previewUrl: String(rec.previewUrl).trim(),
        ...(isPersistableImageUrl(rec.remoteUrl, 2000)
          ? { remoteUrl: String(rec.remoteUrl).trim() }
          : {}),
        ...(typeof rec.referer === 'string' && rec.referer.trim()
          ? { referer: rec.referer.trim().slice(0, 600) }
          : {}),
        sizeBytes:
          typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes > 0
            ? Math.round(rec.sizeBytes)
            : 0,
      });
    }
  }

  const captionResults: CaptionedImageResult[] = [];
  if (Array.isArray(obj.captionResults)) {
    for (const rawRes of obj.captionResults.slice(0, 120)) {
      if (!rawRes || typeof rawRes !== 'object' || Array.isArray(rawRes)) continue;
      const rec = rawRes as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id) continue;
      const styleRaw = String(rec.style || 'detailed') as CaptionStyle;
      captionResults.push({
        id,
        filename: typeof rec.filename === 'string' ? rec.filename.slice(0, 220) : 'image.jpg',
        relativePath:
          typeof rec.relativePath === 'string' ? rec.relativePath.slice(0, 360) : 'image.jpg',
        style: VALID_CAPTION_STYLES.has(styleRaw) ? styleRaw : 'detailed',
        caption: typeof rec.caption === 'string' ? rec.caption.slice(0, 4000) : '',
        detailedDescription:
          typeof rec.detailedDescription === 'string'
            ? rec.detailedDescription.slice(0, 4000)
            : '',
        subjects: Array.isArray(rec.subjects)
          ? rec.subjects.filter((s): s is string => typeof s === 'string').slice(0, 20)
          : [],
        tags: Array.isArray(rec.tags)
          ? rec.tags.filter((s): s is string => typeof s === 'string').slice(0, 30)
          : [],
        setting: typeof rec.setting === 'string' ? rec.setting.slice(0, 400) : '',
        durationMs: Math.max(0, Math.round(Number(rec.durationMs) || 0)),
        ...(typeof rec.error === 'string' && rec.error.trim()
          ? { error: rec.error.slice(0, 300) }
          : {}),
      });
    }
  }

  const chatInput = typeof obj.chatInput === 'string' ? obj.chatInput.slice(0, 4000) : '';
  const customCaptionFocus =
    typeof obj.customCaptionFocus === 'string' ? obj.customCaptionFocus.slice(0, 1000) : '';
  const dirPathInput = typeof obj.dirPathInput === 'string' ? obj.dirPathInput.slice(0, 400) : '';
  const captionStyleRaw = String(obj.captionStyle || 'detailed') as CaptionStyle;

  if (
    chatMessages.length === 0 &&
    !chatInput.trim() &&
    selectedCaptionItems.length === 0 &&
    captionResults.length === 0 &&
    !dirPathInput.trim()
  ) {
    return null;
  }

  return {
    subMode: obj.subMode === 'caption' ? 'caption' : 'chat',
    chatInput,
    chatMessages,
    captionSourceMode: obj.captionSourceMode === 'directory' ? 'directory' : 'select',
    selectedCaptionItems,
    captionResults,
    captionStyle: VALID_CAPTION_STYLES.has(captionStyleRaw) ? captionStyleRaw : 'detailed',
    customCaptionFocus,
    dirPathInput,
    scannedDirRoot:
      typeof obj.scannedDirRoot === 'string' ? obj.scannedDirRoot.slice(0, 400) : '',
    dirRecursive: typeof obj.dirRecursive === 'boolean' ? obj.dirRecursive : true,
    writeSidecars: Boolean(obj.writeSidecars),
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}


