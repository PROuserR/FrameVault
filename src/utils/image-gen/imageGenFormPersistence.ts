/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type {
  AiWorkflowAspectRatio,
  AiWorkflowConsistencyMode,
} from '@/utils/image-gen/aiWorkflowPlanner';
import type { BatchResolutionMode } from '@/utils/image-gen/batchImageGenLogic';
import type {
  Img2ImgEditSubMode,
  InpaintFillMode,
  InpaintSettings,
  OutpaintEdgeFill,
  OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';
import {
  DEFAULT_INPAINT_SETTINGS,
  DEFAULT_OUTPAINT_SETTINGS,
  clampMaskBlur,
  clampOutpaintPad,
} from '@/utils/image-gen/inpaintOutpaintLogic';
import type {
  ImageGenGenerationMode,
  ImageGenResolutionMode,
} from '@/utils/image-gen/localImageGenConfig';
import type { StorageLike } from '@/utils/image-gen/imageGenUxLogic';

export const IMAGE_GEN_FORM_STATE_STORAGE_KEY = 'fv_image_gen_form_state_v1';

const VALID_ASPECT_RATIOS = new Set<AiWorkflowAspectRatio>([
  '1:1',
  '3:4',
  '4:3',
  '16:9',
  '9:16',
]);

const VALID_CONSISTENCY_MODES = new Set<AiWorkflowConsistencyMode>([
  'prompt-only',
  'chain-first-output',
  'reference-edit',
]);

const VALID_EDGE_FILLS = new Set<OutpaintEdgeFill>([
  'edge-blur',
  'neutral-dark',
  'neutral-light',
]);

const VALID_FILL_MODES = new Set<InpaintFillMode>([0, 1, 2, 3]);

export interface ImageGenFormStateSnapshot {
  studioWorkMode: 'single' | 'workflow' | 'album';
  mode: ImageGenGenerationMode;
  img2imgSubMode: Img2ImgEditSubMode;
  img2imgInputMode: 'single' | 'batch';
  prompt: string;
  negativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  activeQuickEditId: string | null;
  activeFamousPresetId: string | null;
  width: number;
  height: number;
  enforceCustomExactPixels: boolean;
  img2imgResolutionMode: ImageGenResolutionMode;
  batchResolutionMode: BatchResolutionMode;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  denoisingStrength: number;
  batchCount: number;
  wfScriptText: string;
  wfScriptPrefix: string;
  wfScriptSuffix: string;
  wfScriptNeg: string;
  wfScriptRatio: AiWorkflowAspectRatio;
  wfConsistencyMode: AiWorkflowConsistencyMode;
  inpaintSettings: InpaintSettings;
  outpaintSettings: OutpaintSettings;
  updatedAt: number;
}

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeInpaintSettings(raw: unknown): InpaintSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_INPAINT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const fillRaw = Number(obj.inpaintingFill);
  const inpaintingFill: InpaintFillMode = VALID_FILL_MODES.has(fillRaw as InpaintFillMode)
    ? (fillRaw as InpaintFillMode)
    : DEFAULT_INPAINT_SETTINGS.inpaintingFill;
  return {
    maskBlur: clampMaskBlur(Number(obj.maskBlur ?? DEFAULT_INPAINT_SETTINGS.maskBlur)),
    inpaintingFill,
    inpaintFullRes:
      typeof obj.inpaintFullRes === 'boolean'
        ? obj.inpaintFullRes
        : DEFAULT_INPAINT_SETTINGS.inpaintFullRes,
    inpaintFullResPadding: Math.round(
      clampFinite(
        obj.inpaintFullResPadding,
        0,
        256,
        DEFAULT_INPAINT_SETTINGS.inpaintFullResPadding
      )
    ),
    invertMask:
      typeof obj.invertMask === 'boolean' ? obj.invertMask : DEFAULT_INPAINT_SETTINGS.invertMask,
  };
}

export function sanitizeOutpaintSettings(raw: unknown): OutpaintSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      padding: { ...DEFAULT_OUTPAINT_SETTINGS.padding },
      feather: DEFAULT_OUTPAINT_SETTINGS.feather,
      edgeFill: DEFAULT_OUTPAINT_SETTINGS.edgeFill,
    };
  }
  const obj = raw as Record<string, unknown>;
  const pad =
    obj.padding && typeof obj.padding === 'object' && !Array.isArray(obj.padding)
      ? (obj.padding as Record<string, unknown>)
      : {};
  const edgeRaw = String(obj.edgeFill || DEFAULT_OUTPAINT_SETTINGS.edgeFill) as OutpaintEdgeFill;
  return {
    padding: {
      top: clampOutpaintPad(Number(pad.top ?? DEFAULT_OUTPAINT_SETTINGS.padding.top)),
      bottom: clampOutpaintPad(Number(pad.bottom ?? DEFAULT_OUTPAINT_SETTINGS.padding.bottom)),
      left: clampOutpaintPad(Number(pad.left ?? DEFAULT_OUTPAINT_SETTINGS.padding.left)),
      right: clampOutpaintPad(Number(pad.right ?? DEFAULT_OUTPAINT_SETTINGS.padding.right)),
    },
    feather: Math.round(clampFinite(obj.feather, 0, 128, DEFAULT_OUTPAINT_SETTINGS.feather)),
    edgeFill: VALID_EDGE_FILLS.has(edgeRaw) ? edgeRaw : DEFAULT_OUTPAINT_SETTINGS.edgeFill,
  };
}

export function sanitizeImageGenFormState(raw: unknown): ImageGenFormStateSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const ratioRaw = String(obj.wfScriptRatio || '3:4') as AiWorkflowAspectRatio;
  const wfScriptRatio: AiWorkflowAspectRatio = VALID_ASPECT_RATIOS.has(ratioRaw)
    ? ratioRaw
    : '3:4';

  const consistencyRaw = String(
    obj.wfConsistencyMode || 'prompt-only'
  ) as AiWorkflowConsistencyMode;
  const wfConsistencyMode: AiWorkflowConsistencyMode = VALID_CONSISTENCY_MODES.has(
    consistencyRaw
  )
    ? consistencyRaw
    : 'prompt-only';

  const img2imgResMode: ImageGenResolutionMode =
    obj.img2imgResolutionMode === 'custom' ? 'custom' : 'original';
  const batchResMode: BatchResolutionMode =
    obj.batchResolutionMode === 'custom' ? 'custom' : 'original';

  const cfgRounded =
    Math.round(clampFinite(obj.cfgScale, 0.5, 30, 7) * 10) / 10;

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
    prompt: typeof obj.prompt === 'string' ? obj.prompt.slice(0, 8000) : '',
    negativePrompt:
      typeof obj.negativePrompt === 'string' ? obj.negativePrompt.slice(0, 4000) : '',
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
    width: Math.round(clampFinite(obj.width, 64, 4096, 1024)),
    height: Math.round(clampFinite(obj.height, 64, 4096, 1024)),
    enforceCustomExactPixels:
      typeof obj.enforceCustomExactPixels === 'boolean' ? obj.enforceCustomExactPixels : true,
    img2imgResolutionMode: img2imgResMode,
    batchResolutionMode: batchResMode,
    steps: Math.round(clampFinite(obj.steps, 1, 150, 28)),
    cfgScale: cfgRounded,
    sampler: typeof obj.sampler === 'string' && obj.sampler.trim() ? obj.sampler.slice(0, 80) : 'euler',
    scheduler:
      typeof obj.scheduler === 'string' && obj.scheduler.trim()
        ? obj.scheduler.slice(0, 80)
        : 'simple',
    seed: Number.isFinite(Number(obj.seed)) ? Math.round(Number(obj.seed)) : -1,
    denoisingStrength: Math.round(clampFinite(obj.denoisingStrength, 0.01, 1, 0.65) * 100) / 100,
    batchCount: Math.round(clampFinite(obj.batchCount, 1, 4, 1)),
    wfScriptText: typeof obj.wfScriptText === 'string' ? obj.wfScriptText.slice(0, 24000) : '',
    wfScriptPrefix: typeof obj.wfScriptPrefix === 'string' ? obj.wfScriptPrefix.slice(0, 2000) : '',
    wfScriptSuffix: typeof obj.wfScriptSuffix === 'string' ? obj.wfScriptSuffix.slice(0, 2000) : '',
    wfScriptNeg:
      typeof obj.wfScriptNeg === 'string'
        ? obj.wfScriptNeg.slice(0, 2000)
        : 'lowres, deformed, blurry, watermark, text',
    wfScriptRatio,
    wfConsistencyMode,
    inpaintSettings: sanitizeInpaintSettings(obj.inpaintSettings),
    outpaintSettings: sanitizeOutpaintSettings(obj.outpaintSettings),
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };
}

export function readImageGenFormStateFromStorage(
  storage?: StorageLike | null
): ImageGenFormStateSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(IMAGE_GEN_FORM_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeImageGenFormState(parsed);
  } catch {
    return null;
  }
}

export function writeImageGenFormStateToStorage(
  storage: StorageLike | null | undefined,
  snapshot: ImageGenFormStateSnapshot
): void {
  if (!storage) return;
  try {
    storage.setItem(IMAGE_GEN_FORM_STATE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Returns true if the remote SQLite snapshot should overwrite the locally cached snapshot.
 * If no local snapshot exists, remote wins; otherwise remote only wins when strictly newer.
 */
export function shouldApplyRemoteImageGenSnapshot(
  localUpdatedAt: number | null,
  remoteUpdatedAt: number | null | undefined
): boolean {
  if (remoteUpdatedAt == null || !Number.isFinite(remoteUpdatedAt) || remoteUpdatedAt <= 0) {
    return localUpdatedAt === null;
  }
  if (localUpdatedAt === null || !Number.isFinite(localUpdatedAt) || localUpdatedAt <= 0) {
    return true;
  }
  return remoteUpdatedAt > localUpdatedAt;
}
