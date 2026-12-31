/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure session-snapshot validators & sanitizers for FrameVault's three creative tools:
 * Photo Editor (`photoEditorSession`), GIF89a Motion (`gifMakerSession`), and AI Gen & Edit (`imageGenSession`).
 * Keeping sanitization pure makes all reload-persistence boundaries testable via `node:test`.
 */

import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { UnifiedEditorTool } from '@/utils/editor/unifiedEditorLogic';
import type { EditorDocumentState } from '@/utils/editor/imageEditorLogic';
import {
  DEFAULT_FILTER_RECIPE,
  type ColorPresetId,
  type FilterRecipe,
  type SnapLensId,
} from '@/utils/editor/imageFilterLogic';
import type {
  AspectRatioPreset,
  CropRect,
  OutputConfig,
  ResizeConfig,
} from '@/utils/editor/imageTransformLogic';
import type {
  ConverterResolutionMode,
  ConvertibleImageFormat,
  IcoIconSize,
} from '@/utils/editor/imageConverterLogic';
import {
  DEFAULT_GIF_CONFIG,
  clampFps,
  clampLoopCount,
  type GifAspectPreset,
  type GifCaptionPosition,
  type GifMakerConfig,
  type GifPlaybackOrder,
} from '@/utils/gif-maker/gifMakerLogic';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type {
  AiWorkflowAspectRatio,
  AiWorkflowConsistencyMode,
} from '@/utils/image-gen/aiWorkflowPlanner';
import type { BatchResolutionMode } from '@/utils/image-gen/batchImageGenLogic';
import type { InpaintSettings, OutpaintSettings } from '@/utils/image-gen/inpaintOutpaintLogic';
import type { ImageGenResolutionMode } from '@/utils/image-gen/localImageGenConfig';
import {
  sanitizeInpaintSettings,
  sanitizeOutpaintSettings,
} from '@/utils/image-gen/imageGenFormPersistence';
import {
  isPersistableImageUrl,
  sanitizeImagesForSqliteSnapshot,
} from '@/utils/core/workspacePersistenceLogic';

// ────────────────────────────────────────────────────────────────────────────
// 1. Photo Editor Session Snapshot
// ────────────────────────────────────────────────────────────────────────────

export interface PhotoEditorMarkupDraft {
  activeId: string | null;
  documentsById: Record<string, EditorDocumentState>;
}

export interface PhotoEditorFilterDraft {
  activeId: string | null;
  selectedIds: string[];
  inspectorTab: 'adjustments' | 'lenses' | 'export';
  recipe: FilterRecipe;
  outputConfig: OutputConfig;
  compareSplit: boolean;
  splitPercent: number;
}

export interface PhotoEditorCropItemState {
  selected: boolean;
  cropEnabled: boolean;
  cropRect: CropRect;
  hasCustomCrop: boolean;
}

export interface PhotoEditorCropDraft {
  activeId: string | null;
  aspectPreset: AspectRatioPreset;
  resizeConfig: ResizeConfig;
  outputConfig: OutputConfig;
  cropById: Record<string, PhotoEditorCropItemState>;
}

export interface PhotoEditorConvertDraft {
  activeId: string | null;
  targetFormat: ConvertibleImageFormat;
  quality: number;
  lossless: boolean;
  matteColor: string;
  icoSize: IcoIconSize;
  resolutionMode: ConverterResolutionMode;
  customMethod: 'pixels' | 'scale';
  scalePercent: number;
  customWidth: number;
  customHeight: number;
  lockAspectRatio: boolean;
  filenameSuffix: string;
}

export interface PhotoEditorSessionSnapshot {
  activeTool: UnifiedEditorTool;
  sharedImages: ScrapedImage[];
  markup?: PhotoEditorMarkupDraft;
  filter?: PhotoEditorFilterDraft;
  crop?: PhotoEditorCropDraft;
  convert?: PhotoEditorConvertDraft;
  savedAt: number;
}

const VALID_UNIFIED_EDITOR_TOOLS = new Set<UnifiedEditorTool>([
  'rotate',
  'paint',
  'text',
  'stickers',
  'crop',
  'filters',
  'convert',
]);

const VALID_CONVERT_FORMATS = new Set<ConvertibleImageFormat>([
  'png',
  'jpeg',
  'webp',
  'avif',
  'gif',
  'bmp',
  'ico',
  'tiff',
]);

const VALID_COLOR_PRESETS = new Set<ColorPresetId>([
  'original',
  'bw_noir',
  'vintage_sepia',
  'golden_hour',
  'crisp_vivid',
  'matte_film',
  'cool_nordic',
  'cyber_neon',
]);

const VALID_SNAP_LENSES = new Set<SnapLensId>([
  'none',
  'puppy',
  'flower_crown',
  'heart_blush',
  'rainbow_mouth',
  'cool_shades',
  'butterfly_crown',
  'vhs_cam',
  'big_head',
  'comic_pop',
]);

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeOutputConfig(raw: unknown, defaultSuffix: string): OutputConfig {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const format =
    obj.format === 'jpeg' || obj.format === 'png' || obj.format === 'webp'
      ? obj.format
      : 'keep';
  return {
    format,
    quality: Math.round(clampNum(obj.quality, 10, 100, 92)),
    suffix: typeof obj.suffix === 'string' ? obj.suffix.slice(0, 60) : defaultSuffix,
    namingTemplate:
      typeof obj.namingTemplate === 'string' ? obj.namingTemplate.slice(0, 140) : '',
    preserveSubfolders: Boolean(obj.preserveSubfolders),
  };
}

function sanitizeEditorDocument(raw: unknown): EditorDocumentState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const tr =
    obj.transform && typeof obj.transform === 'object' && !Array.isArray(obj.transform)
      ? (obj.transform as Record<string, unknown>)
      : {};

  const strokes: EditorDocumentState['strokes'] = [];
  if (Array.isArray(obj.strokes)) {
    for (const s of obj.strokes.slice(0, 120)) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      const rec = s as Record<string, unknown>;
      const rawPts = Array.isArray(rec.points) ? rec.points : [];
      const points = rawPts
        .slice(0, 400)
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          x: clampNum(p.x, 0, 1, 0.5),
          y: clampNum(p.y, 0, 1, 0.5),
        }));
      if (points.length === 0) continue;
      strokes.push({
        id: typeof rec.id === 'string' ? rec.id.slice(0, 80) : `st_${strokes.length}`,
        mode: rec.mode === 'eraser' ? 'eraser' : 'brush',
        color: typeof rec.color === 'string' ? rec.color.slice(0, 32) : '#FFFFFF',
        opacity: clampNum(rec.opacity, 0.05, 1, 1),
        sizeRatio: clampNum(rec.sizeRatio, 0.002, 0.2, 0.02),
        points,
      });
    }
  }

  const elements: EditorDocumentState['elements'] = [];
  if (Array.isArray(obj.elements)) {
    for (const el of obj.elements.slice(0, 60)) {
      if (!el || typeof el !== 'object' || Array.isArray(el)) continue;
      const rec = el as Record<string, unknown>;
      const base = {
        id: typeof rec.id === 'string' ? rec.id.slice(0, 80) : `el_${elements.length}`,
        x: clampNum(rec.x, -0.5, 1.5, 0.5),
        y: clampNum(rec.y, -0.5, 1.5, 0.5),
        rotationDeg: clampNum(rec.rotationDeg, -180, 180, 0),
        opacity: clampNum(rec.opacity, 0.05, 1, 1),
      };
      if (rec.kind === 'text') {
        elements.push({
          ...base,
          kind: 'text',
          text: typeof rec.text === 'string' ? rec.text.slice(0, 500) : 'Text',
          fontFamily:
            rec.fontFamily === 'Playfair Display' ||
            rec.fontFamily === 'JetBrains Mono' ||
            rec.fontFamily === 'Georgia' ||
            rec.fontFamily === 'Impact'
              ? rec.fontFamily
              : 'Plus Jakarta Sans',
          fontSizeRatio: clampNum(rec.fontSizeRatio, 0.01, 0.4, 0.08),
          color: typeof rec.color === 'string' ? rec.color.slice(0, 32) : '#FFFFFF',
          strokeColor: typeof rec.strokeColor === 'string' ? rec.strokeColor.slice(0, 32) : '#000000',
          strokeWidth: clampNum(rec.strokeWidth, 0, 10, 0),
          backgroundColor:
            typeof rec.backgroundColor === 'string' ? rec.backgroundColor.slice(0, 32) : null,
          bold: Boolean(rec.bold),
          italic: Boolean(rec.italic),
          align: rec.align === 'left' || rec.align === 'right' ? rec.align : 'center',
        });
      } else if (rec.kind === 'sticker' && typeof rec.stickerId === 'string') {
        elements.push({
          ...base,
          kind: 'sticker',
          stickerId: rec.stickerId.slice(0, 40) as any,
          label: typeof rec.label === 'string' ? rec.label.slice(0, 60) : 'Sticker',
          color: typeof rec.color === 'string' ? rec.color.slice(0, 32) : '#FACC15',
          accentColor: typeof rec.accentColor === 'string' ? rec.accentColor.slice(0, 32) : '#B45309',
          sizeRatio: clampNum(rec.sizeRatio, 0.02, 0.8, 0.2),
          flipX: Boolean(rec.flipX),
        });
      } else if (rec.kind === 'image' && isPersistableImageUrl(rec.src, 80_000)) {
        elements.push({
          ...base,
          kind: 'image',
          src: String(rec.src).trim(),
          filename: typeof rec.filename === 'string' ? rec.filename.slice(0, 160) : 'layer.png',
          naturalWidth: Math.max(1, Math.round(clampNum(rec.naturalWidth, 1, 16384, 512))),
          naturalHeight: Math.max(1, Math.round(clampNum(rec.naturalHeight, 1, 16384, 512))),
          widthRatio: clampNum(rec.widthRatio, 0.04, 1.5, 0.3),
          borderRadiusRatio: clampNum(rec.borderRadiusRatio, 0, 0.5, 0),
          flipX: Boolean(rec.flipX),
        });
      }
    }
  }

  return {
    transform: {
      rotationDeg: clampNum(tr.rotationDeg, -180, 180, 0),
      flipH: Boolean(tr.flipH),
      flipV: Boolean(tr.flipV),
      backdrop: typeof tr.backdrop === 'string' ? tr.backdrop.slice(0, 40) : 'transparent',
    },
    strokes,
    elements,
  };
}

export function sanitizePhotoEditorSessionSnapshot(
  raw: unknown
): PhotoEditorSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawTool = String(obj.activeTool || 'rotate') as UnifiedEditorTool;
  const activeTool: UnifiedEditorTool = VALID_UNIFIED_EDITOR_TOOLS.has(rawTool)
    ? rawTool
    : 'rotate';

  const sharedImages = sanitizeImagesForSqliteSnapshot(obj.sharedImages, 64, 96_000);
  const validIds = new Set(sharedImages.map((img) => img.id));

  let markup: PhotoEditorMarkupDraft | undefined;
  if (obj.markup && typeof obj.markup === 'object' && !Array.isArray(obj.markup)) {
    const m = obj.markup as Record<string, unknown>;
    const docs: Record<string, EditorDocumentState> = {};
    if (m.documentsById && typeof m.documentsById === 'object' && !Array.isArray(m.documentsById)) {
      for (const [id, docRaw] of Object.entries(m.documentsById as Record<string, unknown>).slice(0, 32)) {
        if (!validIds.has(id)) continue;
        const cleanDoc = sanitizeEditorDocument(docRaw);
        if (cleanDoc) docs[id] = cleanDoc;
      }
    }
    const activeId =
      typeof m.activeId === 'string' && validIds.has(m.activeId) ? m.activeId : sharedImages[0]?.id ?? null;
    markup = { activeId, documentsById: docs };
  }

  let filter: PhotoEditorFilterDraft | undefined;
  if (obj.filter && typeof obj.filter === 'object' && !Array.isArray(obj.filter)) {
    const f = obj.filter as Record<string, unknown>;
    const r =
      f.recipe && typeof f.recipe === 'object' && !Array.isArray(f.recipe)
        ? (f.recipe as Record<string, unknown>)
        : {};
    const adj =
      r.adjustments && typeof r.adjustments === 'object' && !Array.isArray(r.adjustments)
        ? (r.adjustments as Record<string, unknown>)
        : {};
    const lens =
      r.lens && typeof r.lens === 'object' && !Array.isArray(r.lens)
        ? (r.lens as Record<string, unknown>)
        : {};
    const anchor =
      lens.faceAnchor && typeof lens.faceAnchor === 'object' && !Array.isArray(lens.faceAnchor)
        ? (lens.faceAnchor as Record<string, unknown>)
        : {};
    const rawPreset = String(r.presetId || 'original') as ColorPresetId;
    const rawLensId = String(lens.lensId || 'none') as SnapLensId;

    filter = {
      activeId:
        typeof f.activeId === 'string' && validIds.has(f.activeId) ? f.activeId : sharedImages[0]?.id ?? null,
      selectedIds: Array.isArray(f.selectedIds)
        ? f.selectedIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
        : [],
      inspectorTab:
        f.inspectorTab === 'lenses' || f.inspectorTab === 'export' ? f.inspectorTab : 'adjustments',
      recipe: {
        presetId: VALID_COLOR_PRESETS.has(rawPreset) ? rawPreset : 'original',
        adjustments: {
          brightness: clampNum(adj.brightness, -100, 100, 0),
          contrast: clampNum(adj.contrast, -100, 100, 0),
          saturation: clampNum(adj.saturation, -100, 100, 0),
          exposure: clampNum(adj.exposure, -100, 100, 0),
          warmth: clampNum(adj.warmth, -100, 100, 0),
          tint: clampNum(adj.tint, -100, 100, 0),
          grayscale: clampNum(adj.grayscale, 0, 100, 0),
          sepia: clampNum(adj.sepia, 0, 100, 0),
          hueRotate: clampNum(adj.hueRotate, -180, 180, 0),
          blur: clampNum(adj.blur, 0, 20, 0),
          sharpen: clampNum(adj.sharpen, 0, 100, 0),
          vignette: clampNum(adj.vignette, 0, 100, 0),
          grain: clampNum(adj.grain, 0, 100, 0),
          invert: clampNum(adj.invert, 0, 100, 0),
        },
        lens: {
          lensId: VALID_SNAP_LENSES.has(rawLensId) ? rawLensId : 'none',
          intensity: Math.round(clampNum(lens.intensity, 0, 100, 90)),
          faceAnchor: {
            centerX: clampNum(anchor.centerX, 0.05, 0.95, DEFAULT_FILTER_RECIPE.lens.faceAnchor.centerX),
            centerY: clampNum(anchor.centerY, 0.05, 0.95, DEFAULT_FILTER_RECIPE.lens.faceAnchor.centerY),
            widthRatio: clampNum(anchor.widthRatio, 0.12, 0.9, DEFAULT_FILTER_RECIPE.lens.faceAnchor.widthRatio),
            tiltDeg: clampNum(anchor.tiltDeg, -45, 45, 0),
            source:
              anchor.source === 'auto' || anchor.source === 'manual' ? anchor.source : 'default',
          },
        },
      },
      outputConfig: sanitizeOutputConfig(f.outputConfig, '_filtered'),
      compareSplit: Boolean(f.compareSplit),
      splitPercent: Math.round(clampNum(f.splitPercent, 5, 95, 50)),
    };
  }

  let crop: PhotoEditorCropDraft | undefined;
  if (obj.crop && typeof obj.crop === 'object' && !Array.isArray(obj.crop)) {
    const c = obj.crop as Record<string, unknown>;
    const rc =
      c.resizeConfig && typeof c.resizeConfig === 'object' && !Array.isArray(c.resizeConfig)
        ? (c.resizeConfig as Record<string, unknown>)
        : {};
    const cropById: Record<string, PhotoEditorCropItemState> = {};
    if (c.cropById && typeof c.cropById === 'object' && !Array.isArray(c.cropById)) {
      for (const [id, stRaw] of Object.entries(c.cropById as Record<string, unknown>).slice(0, 64)) {
        if (!validIds.has(id) || !stRaw || typeof stRaw !== 'object' || Array.isArray(stRaw)) continue;
        const st = stRaw as Record<string, unknown>;
        const cr =
          st.cropRect && typeof st.cropRect === 'object' && !Array.isArray(st.cropRect)
            ? (st.cropRect as Record<string, unknown>)
            : {};
        cropById[id] = {
          selected: Boolean(st.selected),
          cropEnabled: Boolean(st.cropEnabled),
          hasCustomCrop: Boolean(st.hasCustomCrop),
          cropRect: {
            x: Math.max(0, Math.round(clampNum(cr.x, 0, 16384, 0))),
            y: Math.max(0, Math.round(clampNum(cr.y, 0, 16384, 0))),
            width: Math.max(1, Math.round(clampNum(cr.width, 1, 16384, 1))),
            height: Math.max(1, Math.round(clampNum(cr.height, 1, 16384, 1))),
          },
        };
      }
    }
    crop = {
      activeId:
        typeof c.activeId === 'string' && validIds.has(c.activeId) ? c.activeId : sharedImages[0]?.id ?? null,
      aspectPreset:
        typeof c.aspectPreset === 'string' ? (c.aspectPreset.slice(0, 16) as AspectRatioPreset) : 'free',
      resizeConfig: {
        mode:
          rc.mode === 'exact' || rc.mode === 'maxEdge' || rc.mode === 'percent' ? rc.mode : 'original',
        width: Math.max(16, Math.round(clampNum(rc.width, 16, 16384, 1920))),
        height: Math.max(16, Math.round(clampNum(rc.height, 16, 16384, 1080))),
        maxEdge: Math.max(64, Math.round(clampNum(rc.maxEdge, 64, 16384, 1600))),
        percent: Math.round(clampNum(rc.percent, 5, 400, 50)),
        lockAspect: typeof rc.lockAspect === 'boolean' ? rc.lockAspect : true,
        fit: rc.fit === 'contain' || rc.fit === 'fill' ? rc.fit : 'cover',
      },
      outputConfig: sanitizeOutputConfig(c.outputConfig, '_resized'),
      cropById,
    };
  }

  let convert: PhotoEditorConvertDraft | undefined;
  if (obj.convert && typeof obj.convert === 'object' && !Array.isArray(obj.convert)) {
    const cv = obj.convert as Record<string, unknown>;
    const rawFmt = String(cv.targetFormat || 'webp') as ConvertibleImageFormat;
    const rawIco = Number(cv.icoSize);
    const icoSize: IcoIconSize =
      rawIco === 16 || rawIco === 32 || rawIco === 48 || rawIco === 64 || rawIco === 128
        ? rawIco
        : 256;
    convert = {
      activeId:
        typeof cv.activeId === 'string' && validIds.has(cv.activeId)
          ? cv.activeId
          : sharedImages[0]?.id ?? null,
      targetFormat: VALID_CONVERT_FORMATS.has(rawFmt) ? rawFmt : 'webp',
      quality: Math.round(clampNum(cv.quality, 10, 100, 90)),
      lossless: Boolean(cv.lossless),
      matteColor: typeof cv.matteColor === 'string' ? cv.matteColor.slice(0, 24) : '#FFFFFF',
      icoSize,
      resolutionMode: cv.resolutionMode === 'custom' ? 'custom' : 'original',
      customMethod: cv.customMethod === 'scale' ? 'scale' : 'pixels',
      scalePercent: Math.round(clampNum(cv.scalePercent, 5, 400, 100)),
      customWidth: Math.max(16, Math.round(clampNum(cv.customWidth, 16, 16384, 1200))),
      customHeight: Math.max(16, Math.round(clampNum(cv.customHeight, 16, 16384, 900))),
      lockAspectRatio: typeof cv.lockAspectRatio === 'boolean' ? cv.lockAspectRatio : true,
      filenameSuffix: typeof cv.filenameSuffix === 'string' ? cv.filenameSuffix.slice(0, 60) : '',
    };
  }

  return {
    activeTool,
    sharedImages,
    ...(markup ? { markup } : {}),
    ...(filter ? { filter } : {}),
    ...(crop ? { crop } : {}),
    ...(convert ? { convert } : {}),
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 2. GIF89a Motion Session Snapshot
// ────────────────────────────────────────────────────────────────────────────

export interface GifMakerFrameSnapshot {
  id: string;
  filename: string;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  included: boolean;
}

export interface GifMakerSessionSnapshot {
  sourceMode: 'frames' | 'video';
  items: GifMakerFrameSnapshot[];
  config: GifMakerConfig;
  savedAt: number;
}

const VALID_GIF_ASPECTS = new Set<GifAspectPreset>([
  'original',
  'square',
  'landscape',
  'portrait',
  'story',
  'custom',
]);
const VALID_GIF_ORDERS = new Set<GifPlaybackOrder>(['forward', 'reverse', 'boomerang']);
const VALID_GIF_CAPTIONS = new Set<GifCaptionPosition>(['none', 'bottom', 'top']);

export function sanitizeGifMakerSessionSnapshot(raw: unknown): GifMakerSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const items: GifMakerFrameSnapshot[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(obj.items)) {
    for (const rawItem of obj.items.slice(0, 120)) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
      const rec = rawItem as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 140) : '';
      if (!id || seenIds.has(id)) continue;
      if (!isPersistableImageUrl(rec.previewUrl, 120_000)) continue;
      seenIds.add(id);
      items.push({
        id,
        filename:
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim().slice(0, 220)
            : 'frame.png',
        previewUrl: String(rec.previewUrl).trim(),
        width: Math.max(1, Math.round(clampNum(rec.width, 1, 16384, 800))),
        height: Math.max(1, Math.round(clampNum(rec.height, 1, 16384, 600))),
        sizeBytes: Math.max(0, Math.round(clampNum(rec.sizeBytes, 0, 500_000_000, 0))),
        included: typeof rec.included === 'boolean' ? rec.included : true,
      });
    }
  }

  const c =
    obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)
      ? (obj.config as Record<string, unknown>)
      : {};
  const aspectRaw = String(c.aspectPreset || DEFAULT_GIF_CONFIG.aspectPreset) as GifAspectPreset;
  const orderRaw = String(c.playbackOrder || DEFAULT_GIF_CONFIG.playbackOrder) as GifPlaybackOrder;
  const capRaw = String(c.captionPosition || DEFAULT_GIF_CONFIG.captionPosition) as GifCaptionPosition;

  const config: GifMakerConfig = {
    fps: clampFps(Number(c.fps ?? DEFAULT_GIF_CONFIG.fps)),
    playbackOrder: VALID_GIF_ORDERS.has(orderRaw) ? orderRaw : DEFAULT_GIF_CONFIG.playbackOrder,
    loopCount: clampLoopCount(Number(c.loopCount ?? DEFAULT_GIF_CONFIG.loopCount)),
    aspectPreset: VALID_GIF_ASPECTS.has(aspectRaw) ? aspectRaw : DEFAULT_GIF_CONFIG.aspectPreset,
    maxEdge: Math.round(clampNum(c.maxEdge, 240, 960, DEFAULT_GIF_CONFIG.maxEdge)),
    customWidth: Math.round(clampNum(c.customWidth, 64, 1920, DEFAULT_GIF_CONFIG.customWidth)),
    customHeight: Math.round(clampNum(c.customHeight, 64, 1920, DEFAULT_GIF_CONFIG.customHeight)),
    fitMode: c.fitMode === 'contain' ? 'contain' : 'cover',
    backgroundColor:
      typeof c.backgroundColor === 'string' && c.backgroundColor.trim()
        ? c.backgroundColor.trim().slice(0, 24)
        : DEFAULT_GIF_CONFIG.backgroundColor,
    crossfadeFrames: Math.round(clampNum(c.crossfadeFrames, 0, 3, DEFAULT_GIF_CONFIG.crossfadeFrames)),
    dither: typeof c.dither === 'boolean' ? c.dither : DEFAULT_GIF_CONFIG.dither,
    captionText: typeof c.captionText === 'string' ? c.captionText.slice(0, 140) : '',
    captionPosition: VALID_GIF_CAPTIONS.has(capRaw)
      ? capRaw
      : DEFAULT_GIF_CONFIG.captionPosition,
  };

  return {
    sourceMode: obj.sourceMode === 'video' ? 'video' : 'frames',
    items,
    config,
    savedAt:
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now(),
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 3. AI Gen & Edit Extended Session Snapshot
// ────────────────────────────────────────────────────────────────────────────

export interface ImageGenHistoryItemSnapshot {
  id: string;
  dataUrl: string;
  prompt: string;
  negativePrompt: string;
  backend: string;
  model: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  createdAt: number;
  filename: string;
  sourceInitDataUrl?: string;
}

export interface ImageGenExtraRefSnapshot {
  id: string;
  dataUrl: string;
  label: string;
  role: string;
}

export interface ImageGenBatchItemSnapshot {
  id: string;
  filename: string;
  sourceDataUrl: string;
  width?: number;
  height?: number;
}

export interface ImageGenSessionSnapshot {
  studioWorkMode: 'single' | 'workflow' | 'album';
  mode: 'txt2img' | 'img2img';
  img2imgSubMode: 'standard' | 'inpaint' | 'outpaint';
  img2imgInputMode: 'single' | 'batch';
  prompt: string;
  negativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  activeQuickEditId: string | null;
  activeFamousPresetId: string | null;
  width: number;
  height: number;
  enforceCustomExactPixels?: boolean;
  img2imgResolutionMode?: ImageGenResolutionMode;
  batchResolutionMode?: BatchResolutionMode;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  denoisingStrength: number;
  batchCount: number;
  initImageDataUrl: string;
  extraReferences: ImageGenExtraRefSnapshot[];
  batchQueue: ImageGenBatchItemSnapshot[];
  wfBriefPrompt: string;
  wfScriptText?: string;
  wfScriptPrefix?: string;
  wfScriptSuffix?: string;
  wfScriptNeg?: string;
  wfScriptRatio?: AiWorkflowAspectRatio;
  wfConsistencyMode: AiWorkflowConsistencyMode;
  wfReferenceDataUrl: string;
  inpaintSettings?: InpaintSettings;
  outpaintSettings?: OutpaintSettings;
  history: ImageGenHistoryItemSnapshot[];
  selectedArtifactId: string | null;
  updatedAt: number;
}

export function sanitizeImageGenSessionSnapshot(raw: unknown): ImageGenSessionSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const extraReferences: ImageGenExtraRefSnapshot[] = [];
  if (Array.isArray(obj.extraReferences)) {
    for (const refRaw of obj.extraReferences.slice(0, 6)) {
      if (!refRaw || typeof refRaw !== 'object' || Array.isArray(refRaw)) continue;
      const rec = refRaw as Record<string, unknown>;
      if (!isPersistableImageUrl(rec.dataUrl, 96_000)) continue;
      extraReferences.push({
        id: typeof rec.id === 'string' ? rec.id.slice(0, 80) : `ref_${extraReferences.length}`,
        dataUrl: String(rec.dataUrl).trim(),
        label: typeof rec.label === 'string' ? rec.label.slice(0, 80) : 'Reference',
        role: typeof rec.role === 'string' ? rec.role.slice(0, 40) : 'reference',
      });
    }
  }

  const batchQueue: ImageGenBatchItemSnapshot[] = [];
  if (Array.isArray(obj.batchQueue)) {
    for (const bRaw of obj.batchQueue.slice(0, 40)) {
      if (!bRaw || typeof bRaw !== 'object' || Array.isArray(bRaw)) continue;
      const rec = bRaw as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.slice(0, 100) : '';
      if (!id || !isPersistableImageUrl(rec.sourceDataUrl, 96_000)) continue;
      batchQueue.push({
        id,
        filename: typeof rec.filename === 'string' ? rec.filename.slice(0, 200) : 'batch.png',
        sourceDataUrl: String(rec.sourceDataUrl).trim(),
        ...(typeof rec.width === 'number' && Number.isFinite(rec.width) && rec.width > 0
          ? { width: Math.round(rec.width) }
          : {}),
        ...(typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0
          ? { height: Math.round(rec.height) }
          : {}),
      });
    }
  }

  const history: ImageGenHistoryItemSnapshot[] = [];
  const historyIds = new Set<string>();
  if (Array.isArray(obj.history)) {
    for (const hRaw of obj.history.slice(0, 10)) {
      if (!hRaw || typeof hRaw !== 'object' || Array.isArray(hRaw)) continue;
      const rec = hRaw as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.slice(0, 120) : '';
      if (!id || historyIds.has(id) || !isPersistableImageUrl(rec.dataUrl, 96_000)) continue;
      historyIds.add(id);
      history.push({
        id,
        dataUrl: String(rec.dataUrl).trim(),
        prompt: typeof rec.prompt === 'string' ? rec.prompt.slice(0, 2000) : '',
        negativePrompt: typeof rec.negativePrompt === 'string' ? rec.negativePrompt.slice(0, 1000) : '',
        backend: typeof rec.backend === 'string' ? rec.backend.slice(0, 40) : 'gemini',
        model: typeof rec.model === 'string' ? rec.model.slice(0, 120) : '',
        width: Math.max(64, Math.round(clampNum(rec.width, 64, 4096, 1024))),
        height: Math.max(64, Math.round(clampNum(rec.height, 64, 4096, 1024))),
        seed: Number.isFinite(Number(rec.seed)) ? Math.round(Number(rec.seed)) : -1,
        steps: Math.round(clampNum(rec.steps, 1, 150, 28)),
        cfgScale: clampNum(rec.cfgScale, 1, 30, 7),
        sampler: typeof rec.sampler === 'string' ? rec.sampler.slice(0, 80) : 'DPM++ 2M',
        createdAt:
          typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
            ? Math.round(rec.createdAt)
            : Date.now(),
        filename: typeof rec.filename === 'string' ? rec.filename.slice(0, 180) : 'generated.png',
        ...(isPersistableImageUrl(rec.sourceInitDataUrl, 96_000)
          ? { sourceInitDataUrl: String(rec.sourceInitDataUrl).trim() }
          : {}),
      });
    }
  }

  const wfModeRaw = String(obj.wfConsistencyMode || 'chain-first-output');
  const wfConsistencyMode: AiWorkflowConsistencyMode =
    wfModeRaw === 'prompt-only' || wfModeRaw === 'reference-edit'
      ? wfModeRaw
      : 'chain-first-output';

  return {
    studioWorkMode:
      obj.studioWorkMode === 'workflow'
        ? 'workflow'
        : obj.studioWorkMode === 'album'
          ? 'album'
          : 'single',
    mode: obj.mode === 'img2img' ? 'img2img' : 'txt2img',
    img2imgSubMode:
      obj.img2imgSubMode === 'inpaint' || obj.img2imgSubMode === 'outpaint'
        ? obj.img2imgSubMode
        : 'standard',
    img2imgInputMode: obj.img2imgInputMode === 'batch' ? 'batch' : 'single',
    prompt: typeof obj.prompt === 'string' ? obj.prompt.slice(0, 4000) : '',
    negativePrompt: typeof obj.negativePrompt === 'string' ? obj.negativePrompt.slice(0, 2000) : '',
    selectedStyleIds: Array.isArray(obj.selectedStyleIds)
      ? obj.selectedStyleIds.filter((s): s is string => typeof s === 'string').slice(0, 8)
      : [],
    styleIntensity:
      obj.styleIntensity === 'subtle' || obj.styleIntensity === 'bold'
        ? obj.styleIntensity
        : 'balanced',
    activeQuickEditId:
      typeof obj.activeQuickEditId === 'string' && obj.activeQuickEditId.trim()
        ? obj.activeQuickEditId.trim().slice(0, 64)
        : null,
    activeFamousPresetId:
      typeof obj.activeFamousPresetId === 'string' && obj.activeFamousPresetId.trim()
        ? obj.activeFamousPresetId.trim().slice(0, 64)
        : null,
    width: Math.max(64, Math.min(4096, Math.round(Number(obj.width) || 1024))),
    height: Math.max(64, Math.min(4096, Math.round(Number(obj.height) || 1024))),
    ...(typeof obj.enforceCustomExactPixels === 'boolean'
      ? { enforceCustomExactPixels: obj.enforceCustomExactPixels }
      : {}),
    ...(obj.img2imgResolutionMode === 'custom' || obj.img2imgResolutionMode === 'original'
      ? { img2imgResolutionMode: obj.img2imgResolutionMode }
      : {}),
    ...(obj.batchResolutionMode === 'custom' || obj.batchResolutionMode === 'original'
      ? { batchResolutionMode: obj.batchResolutionMode }
      : {}),
    steps: Math.max(1, Math.min(150, Math.round(Number(obj.steps) || 28))),
    cfgScale: Math.round(Math.max(0.5, Math.min(30, Number(obj.cfgScale) || 7)) * 10) / 10,
    sampler: typeof obj.sampler === 'string' ? obj.sampler.slice(0, 80) : 'DPM++ 2M',
    scheduler: typeof obj.scheduler === 'string' ? obj.scheduler.slice(0, 80) : 'auto',
    seed: Number.isFinite(Number(obj.seed)) ? Math.round(Number(obj.seed)) : -1,
    denoisingStrength: Math.max(0.01, Math.min(1, Number(obj.denoisingStrength) || 0.65)),
    batchCount: Math.max(1, Math.min(4, Math.round(Number(obj.batchCount) || 1))),
    initImageDataUrl: isPersistableImageUrl(obj.initImageDataUrl, 96_000)
      ? String(obj.initImageDataUrl).trim()
      : '',
    extraReferences,
    batchQueue,
    wfBriefPrompt: typeof obj.wfBriefPrompt === 'string' ? obj.wfBriefPrompt.slice(0, 2000) : '',
    ...(typeof obj.wfScriptText === 'string' ? { wfScriptText: obj.wfScriptText.slice(0, 24000) } : {}),
    ...(typeof obj.wfScriptPrefix === 'string' ? { wfScriptPrefix: obj.wfScriptPrefix.slice(0, 2000) } : {}),
    ...(typeof obj.wfScriptSuffix === 'string' ? { wfScriptSuffix: obj.wfScriptSuffix.slice(0, 2000) } : {}),
    ...(typeof obj.wfScriptNeg === 'string' ? { wfScriptNeg: obj.wfScriptNeg.slice(0, 2000) } : {}),
    ...(typeof obj.wfScriptRatio === 'string' && obj.wfScriptRatio.trim()
      ? { wfScriptRatio: obj.wfScriptRatio.trim() as AiWorkflowAspectRatio }
      : {}),
    wfConsistencyMode,
    wfReferenceDataUrl: isPersistableImageUrl(obj.wfReferenceDataUrl, 96_000)
      ? String(obj.wfReferenceDataUrl).trim()
      : '',
    ...(obj.inpaintSettings ? { inpaintSettings: sanitizeInpaintSettings(obj.inpaintSettings) } : {}),
    ...(obj.outpaintSettings ? { outpaintSettings: sanitizeOutpaintSettings(obj.outpaintSettings) } : {}),
    history,
    selectedArtifactId:
      typeof obj.selectedArtifactId === 'string' && historyIds.has(obj.selectedArtifactId)
        ? obj.selectedArtifactId
        : history[0]?.id ?? null,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };
}
