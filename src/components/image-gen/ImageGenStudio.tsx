'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import JSZip from 'jszip';
import {
  AlertCircle,
  ArrowRightLeft,
  Bookmark,
  BookOpen,
  Brush,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  Code2,
  Dices,
  Download,
  Expand,
  FileArchive,
  FileJson,
  FolderOpen,
  Globe,
  History,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Upload,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildDefaultExtraReferenceRole,
  clampDimension,
  DEFAULT_IMAGE_GEN_SETTINGS,
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DEFAULT_SCHEDULERS_BY_BACKEND,
  DiscoveredImageGenModel,
  EXTRA_REFERENCE_ROLE_OPTIONS,
  GeminiImageSize,
  GeneratedImageArtifact,
  generatedArtifactToScrapedImage,
  GEMINI_REST_SUB_PROTOCOLS,
  getDefaultBaseUrlForBackend,
  getImageGenStudioTabForBackend,
  IMAGE_GEN_ASPECT_PRESETS,
  IMAGE_GEN_BACKEND_PRESETS,
  IMAGE_GEN_STUDIO_TABS,
  ImageGenBackendType,
  ImageGenEndpointSettings,
  ImageGenGenerationMode,
  ImageGenRequestParams,
  ImageGenResolutionMode,
  ImageGenTransportMode,
  isOnlineImageGenBackend,
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  loadImageGenSettings,
  mapDimensionsToGeminiAspectRatio,
  MAX_EXTRA_REFERENCE_IMAGES,
  normalizeImageGenBaseUrl,
  ONLINE_GEMINI_IMAGE_MODELS,
  type ReferenceImageSlot,
  resolveBackendForStudioTab,
  resolveImageGenTargetDimensions,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
  saveImageGenSettings,
  selectGeminiTierForDimensions,
  STARTER_IMAGE_PROMPTS,
} from '@/utils/image-gen/localImageGenConfig';
import {
  buildQuickEditPresetPromptUpdate,
  COMFY_PIPELINE_OPTIONS,
  type ComfyAutoBindOptions,
  type ComfyPipelinePreset,
  type ComfyServerCapabilities,
  computeMatchedAspectDimensions,
  DEFAULT_COMFY_AUTO_BIND,
  deleteComfyWorkflowPreset,
  detectComfyPipelineFromModel,
  filterQuickEditPresets,
  inspectComfyWorkflow,
  loadCachedComfyCapabilities,
  loadSavedComfyWorkflows,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  QUICK_EDIT_CATEGORIES,
  QUICK_EDIT_PRESETS,
  type QuickEditCategory,
  type QuickEditPreset,
  resolveComfyModelAndLoader,
  saveComfyWorkflowPreset,
  type SavedComfyWorkflowPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import {
  discoverImageGenModels,
  generateImagesWithLocalBackend,
} from '@/utils/image-gen/localImageGenClient';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  filterImageGenStyles,
  getSelectedStylePresets,
  IMAGE_GEN_STYLE_CATEGORIES,
  IMAGE_GEN_STYLE_INTENSITIES,
  IMAGE_GEN_STYLES,
  type ImageGenStyleCategory,
  type ImageGenStyleIntensity,
  MAX_ACTIVE_IMAGE_STYLES,
  rollSurprisePromptAndStyles,
  toggleStyleSelection,
} from '@/utils/image-gen/imageGenStyles';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import {
  ensureImageDataUrlInBrowser,
  runPromptArchitectWithLlm,
} from '@/utils/assistant/customLlmClient';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CustomLlmSettings,
  getActiveEngineDisplayName,
  loadCustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import {
  getDimensionsForAspectRatio,
  type ImageGenPromptDraft,
  type PromptVariationItem,
} from '@/utils/image-gen/promptArchitectLogic';
import { resolveSeededPreviewUrl } from '@/utils/gallery/folderGalleryLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  appendBatchQueueItems,
  type BatchQueueItem,
  type BatchResolutionMode,
  buildBatchItemRequestParams,
  buildBatchOutputFilename,
  clearCompletedBatchItems,
  MAX_BATCH_QUEUE_ITEMS,
  removeBatchQueueItem,
  resetAllBatchItemsToPending,
  retryFailedBatchItems,
  runBatchImageProcessing,
  summarizeBatchQueue,
} from '@/utils/image-gen/batchImageGenLogic';
import type { InpaintOutpaintCanvasHandle } from '@/components/image-gen/InpaintOutpaintCanvas';
import { ImageGenOutputStage } from '@/components/image-gen/ImageGenOutputStage';
import { AiWorkflowPanel, type AiWorkflowInputMode } from '@/components/image-gen/AiWorkflowPanel';
import { PromptScriptPanel } from '@/components/image-gen/PromptScriptPanel';
import { AiWorkflowOutputStage } from '@/components/image-gen/AiWorkflowOutputStage';
import { FamousAspectPresetPicker } from '@/components/image-gen/FamousAspectPresetPicker';
import { SAMPLE_QWEN_EDIT_COMFY_WORKFLOW } from '@/components/image-gen/sampleQwenWorkflow';
import { EngineConnectorPanel } from '@/components/image-gen/EngineConnectorPanel';
import { Img2ImgControlsSection } from '@/components/image-gen/Img2ImgControlsSection';
import { PromptStylesAndDirectorSection } from '@/components/image-gen/PromptStylesAndDirectorSection';
import { SamplingParametersSection } from '@/components/image-gen/SamplingParametersSection';
import type { FamousAspectPreset } from '@/utils/image-gen/famousAspectPresets';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStepItem,
  type AiWorkflowTemplate,
  buildWorkflowStepRequestParams,
  expandWorkflowPlanToItems,
  planGalleryWorkflowWithLlm,
  summarizeWorkflowItems,
  type AiWorkflowAspectRatio,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  MAX_SAVED_PROMPT_SCRIPTS,
  compilePromptScriptToWorkflow,
  parsePromptScript,
  sanitizeSavedPromptScripts,
  type PromptScriptTemplate,
  type SavedPromptScript,
} from '@/utils/image-gen/promptScriptLogic';
import {
  IMAGE_GEN_UI_MODE_EVENT,
  type ImageGenQuickRecipe,
  type ImageGenUiMode,
  type PromptHistoryEntry,
  pushPromptHistoryEntry,
  type QueuedGenJob,
  readImageGenUiMode,
  readPromptHistory,
  writeImageGenUiMode,
  writePromptHistory,
} from '@/utils/image-gen/imageGenUxLogic';
import {
  formatAutoTunedSummary,
  QUICK_LOCAL_MODEL_SUGGESTIONS,
  resolveRecommendedModelSettings,
} from '@/utils/image-gen/imageGenModelPresets';
import {
  clearStudioAssetsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  persistDataUrlAsStudioAsset,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import {
  SQLITE_KV_KEYS,
  sanitizeImageGenDraftSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import { sanitizeImageGenSessionSnapshot } from '@/utils/core/creativeStudioPersistence';

const InpaintOutpaintCanvas = dynamic(
  () => import('@/components/image-gen/InpaintOutpaintCanvas').then((m) => m.InpaintOutpaintCanvas),
  { ssr: false }
);
import {
  clampMaskBlur,
  clampOutpaintPad,
  computeOutpaintPresetPadding,
  DEFAULT_INPAINT_SETTINGS,
  DEFAULT_OUTPAINT_SETTINGS,
  INPAINT_FILL_MODE_OPTIONS,
  OUTPAINT_PRESET_BUTTONS,
  type Img2ImgEditSubMode,
  type InpaintFillMode,
  type InpaintSettings,
  type InpaintTool,
  type MaskCoverageStats,
  type OutpaintEdgeFill,
  type OutpaintGeometry,
  type OutpaintSettings,
} from '@/utils/image-gen/inpaintOutpaintLogic';

interface ImageGenStudioProps {
  seededInitImage?: ScrapedImage | null;
  onClearSeededInit?: () => void;
  seededBatchImages?: ScrapedImage[];
  onClearSeededBatch?: () => void;
  pendingPromptDraft?: ImageGenPromptDraft | null;
  onClearPendingPromptDraft?: () => void;
  onOpenChatForPrompt?: (seedPrompt: string, initImageDataUrl?: string) => void;
  onOpenSetupDocs?: () => void;
  onNotify?: (message: string) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onSendToImageEditor?: (targets: ScrapedImage[]) => void;
  onSendToGifMaker?: (targets: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (targets: ScrapedImage[]) => void;
}

export const ImageGenStudio: React.FC<ImageGenStudioProps> = ({
  seededInitImage = null,
  onClearSeededInit,
  seededBatchImages = [],
  onClearSeededBatch,
  pendingPromptDraft = null,
  onClearPendingPromptDraft,
  onOpenChatForPrompt,
  onOpenSetupDocs,
  onNotify,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToGemmaCaptioner,
}) => {
  const [settings, setSettings] = useState<ImageGenEndpointSettings>(() =>
    loadImageGenSettings()
  );
  const [comfyCapabilities, setComfyCapabilities] = useState<ComfyServerCapabilities | null>(() => {
    const initial = loadImageGenSettings();
    return initial.backend === 'comfyui'
      ? loadCachedComfyCapabilities(initial.baseUrl)
      : null;
  });
  const initialSchedulersForInit =
    settings.backend === 'comfyui' && comfyCapabilities?.schedulers?.length
      ? comfyCapabilities.schedulers
      : DEFAULT_SCHEDULERS_BY_BACKEND[settings.backend];
  const initialModelProfile = resolveRecommendedModelSettings({
    backend: settings.backend,
    model: settings.model,
    comfyPipeline: settings.comfyPipeline,
    availableSchedulers: initialSchedulersForInit,
    comfyCapabilities,
  });
  const [uiMode, setUiMode] = useState<ImageGenUiMode>('simple');
  const [isAutoTuned, setIsAutoTuned] = useState<boolean>(true);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [promptHistory, setPromptHistory] = useState<PromptHistoryEntry[]>([]);
  const [queuedJobs, setQueuedJobs] = useState<QueuedGenJob[]>([]);
  const queuedJobsRef = useRef<QueuedGenJob[]>([]);
  const [isConnectorOpen, setIsConnectorOpen] = useState<boolean>(false);
  const [showComfyWorkflowEditor, setShowComfyWorkflowEditor] = useState<boolean>(false);

  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredImageGenModel[]>([]);
  const [savedWorkflows, setSavedWorkflows] = useState<SavedComfyWorkflowPreset[]>(() =>
    loadSavedComfyWorkflows()
  );
  const [workflowSaveName, setWorkflowSaveName] = useState<string>('');
  const [matchedInputLabel, setMatchedInputLabel] = useState<string>('');
  const [availableSamplers, setAvailableSamplers] = useState<string[]>(
    DEFAULT_SAMPLERS_BY_BACKEND[settings.backend]
  );
  const [availableSchedulers, setAvailableSchedulers] = useState<string[]>(
    initialSchedulersForInit
  );
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [onlineConfigured, setOnlineConfigured] = useState<boolean | null>(null);
  const [connectionState, setConnectionState] = useState<{
    status: 'idle' | 'ok' | 'error';
    message: string;
    transport?: 'browser-direct' | 'server-proxy';
  }>({ status: 'idle', message: '' });

  // Generation parameters (seeded from active model's optimal defaults)
  const [studioWorkMode, setStudioWorkMode] = useState<'single' | 'workflow'>('single');
  const [mode, setMode] = useState<ImageGenGenerationMode>('txt2img');

  // Automated Multi-Stage Gallery Workflow & Prompt Script state
  const [wfInputMode, setWfInputMode] = useState<AiWorkflowInputMode>('script');
  const [wfScriptText, setWfScriptText] = useState<string>('');
  const [wfScriptPrefix, setWfScriptPrefix] = useState<string>('');
  const [wfScriptSuffix, setWfScriptSuffix] = useState<string>('');
  const [wfScriptNeg, setWfScriptNeg] = useState<string>(
    'lowres, deformed, blurry, watermark, text'
  );
  const [wfScriptRatio, setWfScriptRatio] = useState<AiWorkflowAspectRatio>('3:4');
  const [wfSavedScripts, setWfSavedScripts] = useState<SavedPromptScript[]>([]);
  const [wfBriefPrompt, setWfBriefPrompt] = useState<string>('');
  const [wfConsistencyMode, setWfConsistencyMode] =
    useState<AiWorkflowConsistencyMode>('prompt-only');
  const [wfReferenceDataUrl, setWfReferenceDataUrl] = useState<string>('');
  const [wfAnchorOutputDataUrl, setWfAnchorOutputDataUrl] = useState<string>('');
  const [wfPlan, setWfPlan] = useState<AiGalleryWorkflowPlan | null>(null);
  const [wfItems, setWfItems] = useState<AiWorkflowStepItem[]>([]);
  const [wfIsPlanning, setWfIsPlanning] = useState<boolean>(false);
  const [wfPlanningStatus, setWfPlanningStatus] = useState<string>('');
  const [wfIsRunning, setWfIsRunning] = useState<boolean>(false);
  const [wfProgressText, setWfProgressText] = useState<string>('');
  const [wfError, setWfError] = useState<string | null>(null);
  const [wfIsExportingZip, setWfIsExportingZip] = useState<boolean>(false);
  const workflowAbortRef = useRef<AbortController | null>(null);

  const [prompt, setPrompt] = useState<string>('');
  const [negativePrompt, setNegativePrompt] = useState<string>(
    'blurry, low quality, distorted anatomy, artifacts, watermark'
  );
  const [selectedStyleIds, setSelectedStyleIds] = useState<string[]>([]);
  const [styleIntensity, setStyleIntensity] = useState<ImageGenStyleIntensity>('balanced');
  const [activeStyleCategory, setActiveStyleCategory] = useState<ImageGenStyleCategory>('all');
  const [styleSearchQuery, setStyleSearchQuery] = useState<string>('');
  const [quickEditCategory, setQuickEditCategory] = useState<QuickEditCategory>('all');
  const [activeQuickEditId, setActiveQuickEditId] = useState<string | null>(null);
  const [width, setWidth] = useState<number>(initialModelProfile.recommendedWidth || 1024);
  const [height, setHeight] = useState<number>(initialModelProfile.recommendedHeight || 1024);
  const [activeFamousPresetId, setActiveFamousPresetId] = useState<string | null>(null);
  const [img2imgResolutionMode, setImg2imgResolutionMode] =
    useState<ImageGenResolutionMode>('original');
  const [enforceCustomExactPixels, setEnforceCustomExactPixels] = useState<boolean>(true);
  const [steps, setSteps] = useState<number>(initialModelProfile.steps);
  const [cfgScale, setCfgScale] = useState<number>(initialModelProfile.cfgScale);
  const [sampler, setSampler] = useState<string>(initialModelProfile.sampler);
  const [scheduler, setScheduler] = useState<string>(initialModelProfile.scheduler);
  const [seed, setSeed] = useState<number>(-1);
  const [batchCount, setBatchCount] = useState<number>(1);
  const [denoisingStrength, setDenoisingStrength] = useState<number>(
    initialModelProfile.denoisingStrength
  );
  const [initImageDataUrl, setInitImageDataUrl] = useState<string>('');
  const [extraReferences, setExtraReferences] = useState<ReferenceImageSlot[]>([]);
  const [img2imgInputMode, setImg2imgInputMode] = useState<'single' | 'batch'>('single');
  const [img2imgSubMode, setImg2imgSubMode] = useState<Img2ImgEditSubMode>('standard');
  const [inpaintTool, setInpaintTool] = useState<InpaintTool>('brush');
  const [inpaintBrushSize, setInpaintBrushSize] = useState<number>(42);
  const [inpaintSettings, setInpaintSettings] = useState<InpaintSettings>(() => ({
    ...DEFAULT_INPAINT_SETTINGS,
  }));
  const [inpaintMaskDataUrl, setInpaintMaskDataUrl] = useState<string>('');
  const [inpaintMaskStats, setInpaintMaskStats] = useState<MaskCoverageStats | null>(null);
  const [sourceNaturalSize, setSourceNaturalSize] = useState<{ width: number; height: number }>({
    width: 1024,
    height: 1024,
  });
  const [outpaintSettings, setOutpaintSettings] = useState<OutpaintSettings>(() => ({
    padding: { ...DEFAULT_OUTPAINT_SETTINGS.padding },
    feather: DEFAULT_OUTPAINT_SETTINGS.feather,
    edgeFill: DEFAULT_OUTPAINT_SETTINGS.edgeFill,
  }));
  const [outpaintCompositeDataUrl, setOutpaintCompositeDataUrl] = useState<string>('');
  const [outpaintMaskDataUrl, setOutpaintMaskDataUrl] = useState<string>('');
  const [outpaintGeo, setOutpaintGeo] = useState<OutpaintGeometry | null>(null);
  const [stageViewMode, setStageViewMode] = useState<'editor' | 'output'>('editor');

  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [batchResolutionMode, setBatchResolutionMode] =
    useState<BatchResolutionMode>('original');
  const [isRunningBatch, setIsRunningBatch] = useState<boolean>(false);
  const [batchProgressText, setBatchProgressText] = useState<string>('');
  const [isExportingBatchZip, setIsExportingBatchZip] = useState<boolean>(false);

  // Generation runtime & outputs
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [genStatus, setGenStatus] = useState<string>('');
  const [genProgress, setGenProgress] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [history, setHistory] = useState<GeneratedImageArtifact[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [isDragOverImg2Img, setIsDragOverImg2Img] = useState<boolean>(false);
  const [isDragOverExtraRefs, setIsDragOverExtraRefs] = useState<boolean>(false);
  const [compareMode, setCompareMode] = useState<boolean>(false);

  // Linked Chat LLM Prompt Director state
  const [llmSettings, setLlmSettings] = useState<CustomLlmSettings>(() =>
    loadCustomLlmSettings()
  );
  const [isEnhancingPrompt, setIsEnhancingPrompt] = useState<boolean>(false);
  const [promptEnhanceStatus, setPromptEnhanceStatus] = useState<string>('');
  const [promptDirectorError, setPromptDirectorError] = useState<string | null>(null);
  const [promptDirectorNotice, setPromptDirectorNotice] = useState<{
    sourceLabel: string;
    rationale: string;
  } | null>(null);
  const [promptVariations, setPromptVariations] = useState<PromptVariationItem[]>([]);
  const promptUndoSnapshotRef = useRef<{
    prompt: string;
    negativePrompt: string;
    styleIds: string[];
    intensity: ImageGenStyleIntensity;
    width: number;
    height: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const promptAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraRefsFileInputRef = useRef<HTMLInputElement | null>(null);
  const batchFilesInputRef = useRef<HTMLInputElement | null>(null);
  const batchFolderInputRef = useRef<HTMLInputElement | null>(null);
  const workflowFileInputRef = useRef<HTMLInputElement | null>(null);
  const inpaintCanvasRef = useRef<InpaintOutpaintCanvasHandle | null>(null);

  const activeArtifact =
    history.find((item) => item.id === selectedArtifactId) ?? history[0] ?? null;

  const isOnlineBackend = isOnlineImageGenBackend(settings.backend);
  const effectiveTransport = resolveImageGenTransport(settings);
  const hasHydratedDraftRef = useRef(false);
  const persistedAssetCacheRef = useRef<Map<string, string>>(new Map());
  const persistedAssetPendingRef = useRef<Set<string>>(new Set());
  const [sessionPersistVersion, setSessionPersistVersion] = useState(0);

  const resolvePersistableUrl = useCallback(
    (rawUrl: string | undefined, filename: string, idHint?: string): string => {
      if (!rawUrl || typeof rawUrl !== 'string') return '';
      const trimmed = rawUrl.trim();
      if (!trimmed || trimmed.startsWith('blob:')) return '';
      if (!trimmed.startsWith('data:')) return trimmed;
      if (trimmed.length <= 28_000) return trimmed;
      const cacheKey = `${trimmed.length}:${trimmed.slice(0, 48)}:${trimmed.slice(-32)}`;
      const cached = persistedAssetCacheRef.current.get(cacheKey);
      if (cached) return cached;

      if (!persistedAssetPendingRef.current.has(cacheKey)) {
        persistedAssetPendingRef.current.add(cacheKey);
        void persistDataUrlAsStudioAsset('imagegen', trimmed, filename, idHint)
          .then((meta) => {
            persistedAssetPendingRef.current.delete(cacheKey);
            if (meta?.url) {
              persistedAssetCacheRef.current.set(cacheKey, meta.url);
              setSessionPersistVersion((v) => v + 1);
            }
          })
          .catch(() => {
            persistedAssetPendingRef.current.delete(cacheKey);
          });
      }
      return '';
    },
    []
  );

  useEffect(() => {
    setUiMode(readImageGenUiMode(window.localStorage));
    setPromptHistory(readPromptHistory(window.localStorage));

    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((ws) => {
        if (cancelled) return;
        if (ws?.settings) {
          const s = ws.settings;
          if (s.imageGenUiMode === 'simple' || s.imageGenUiMode === 'pro') {
            setUiMode(s.imageGenUiMode);
          }
          if (Array.isArray(s.imageGenPromptHistory) && s.imageGenPromptHistory.length > 0) {
            setPromptHistory(
              (s.imageGenPromptHistory as PromptHistoryEntry[]).slice(0, 20)
            );
          }
          if (Array.isArray(s.imageGenPromptScripts)) {
            setWfSavedScripts(sanitizeSavedPromptScripts(s.imageGenPromptScripts));
          }

          const hasIncomingBatch = Boolean(seededBatchImages && seededBatchImages.length > 0);
          const session = s.imageGenSession
            ? sanitizeImageGenSessionSnapshot(s.imageGenSession)
            : null;

          if (session && !pendingPromptDraft) {
            setPrompt(session.prompt);
            setNegativePrompt(session.negativePrompt);
            setSelectedStyleIds(session.selectedStyleIds);
            setStyleIntensity(session.styleIntensity);
            setActiveQuickEditId(session.activeQuickEditId);
            setActiveFamousPresetId(session.activeFamousPresetId);
            setWidth(session.width);
            setHeight(session.height);
            setSteps(session.steps);
            setCfgScale(session.cfgScale);
            setSampler(session.sampler);
            setScheduler(session.scheduler);
            setSeed(session.seed);
            setDenoisingStrength(session.denoisingStrength);
            setBatchCount(session.batchCount);

            if (!seededInitImage && !hasIncomingBatch) {
              setStudioWorkMode(session.studioWorkMode);
              setMode(session.mode);
              setImg2imgSubMode(session.img2imgSubMode);
              setImg2imgInputMode(session.img2imgInputMode);
              if (session.initImageDataUrl) {
                setInitImageDataUrl(session.initImageDataUrl);
                void measureDataUrlDimensions(session.initImageDataUrl).then((dims) => {
                  if (!cancelled && dims.width && dims.height) {
                    setSourceNaturalSize({ width: dims.width, height: dims.height });
                    const ratioLabel = mapDimensionsToGeminiAspectRatio(dims.width, dims.height);
                    setMatchedInputLabel(`${dims.width}×${dims.height} (${ratioLabel})`);
                  }
                });
              }
              setWfBriefPrompt(session.wfBriefPrompt);
              setWfConsistencyMode(session.wfConsistencyMode);
              if (session.wfReferenceDataUrl) {
                setWfReferenceDataUrl(session.wfReferenceDataUrl);
              }
            }

            if (session.extraReferences.length > 0) {
              setExtraReferences(
                session.extraReferences.map((r) => ({
                  id: r.id,
                  label: r.label,
                  dataUrl: r.dataUrl,
                  filename: r.label,
                }))
              );
            }
            if (!hasIncomingBatch && session.batchQueue.length > 0) {
              setBatchQueue(
                session.batchQueue.map((b) => ({
                  id: b.id,
                  filename: b.filename,
                  sourceDataUrl: b.sourceDataUrl,
                  sourceWidth: b.width,
                  sourceHeight: b.height,
                  status: 'pending' as const,
                }))
              );
            }
            if (session.history.length > 0) {
              setHistory(
                session.history.map((h) => ({
                  id: h.id,
                  dataUrl: h.dataUrl,
                  width: h.width,
                  height: h.height,
                  seed: h.seed,
                  prompt: h.prompt,
                  negativePrompt: h.negativePrompt,
                  model: h.model || settings.model,
                  backend: (h.backend as ImageGenBackendType) || settings.backend,
                  steps: h.steps,
                  cfgScale: h.cfgScale,
                  sampler: h.sampler,
                  mode: session.mode,
                  durationMs: 0,
                  createdAt: h.createdAt,
                  ...(h.sourceInitDataUrl ? { sourceInitDataUrl: h.sourceInitDataUrl } : {}),
                }))
              );
              setSelectedArtifactId(session.selectedArtifactId);
            }
          } else if (s.imageGenDraft && !pendingPromptDraft && !prompt.trim()) {
            const draft = sanitizeImageGenDraftSnapshot(s.imageGenDraft);
            if (draft) {
              setMode(draft.mode);
              setImg2imgSubMode(draft.img2imgSubMode);
              setPrompt(draft.prompt);
              setNegativePrompt(draft.negativePrompt);
              setWidth(draft.width);
              setHeight(draft.height);
              setSteps(draft.steps);
              setCfgScale(draft.cfgScale);
              setSampler(draft.sampler);
              setScheduler(draft.scheduler);
              setDenoisingStrength(draft.denoisingStrength);
              setBatchCount(draft.batchCount);
            }
          }
        }
        hasHydratedDraftRef.current = true;
      })
      .catch(() => {
        if (!cancelled) {
          hasHydratedDraftRef.current = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
    const draftSnapshot = sanitizeImageGenDraftSnapshot({
      mode,
      img2imgSubMode,
      prompt,
      negativePrompt,
      width,
      height,
      steps,
      cfgScale,
      sampler,
      scheduler,
      denoisingStrength,
      batchCount,
      updatedAt: Date.now(),
    });
    if (draftSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenDraft, draftSnapshot, 350, 900);
    }

    const sessionSnapshot = sanitizeImageGenSessionSnapshot({
      studioWorkMode,
      mode,
      img2imgSubMode,
      img2imgInputMode,
      prompt,
      negativePrompt,
      selectedStyleIds,
      styleIntensity,
      activeQuickEditId,
      activeFamousPresetId,
      width,
      height,
      steps,
      cfgScale,
      sampler,
      scheduler,
      seed,
      denoisingStrength,
      batchCount,
      initImageDataUrl: resolvePersistableUrl(initImageDataUrl, 'init-reference.png'),
      extraReferences: extraReferences
        .slice(0, 6)
        .map((r) => ({
          id: r.id,
          dataUrl: resolvePersistableUrl(r.dataUrl, r.filename || `${r.label}.png`, r.id),
          label: r.label,
          role: r.label,
        }))
        .filter((r) => Boolean(r.dataUrl)),
      batchQueue: batchQueue
        .slice(0, 40)
        .map((b) => ({
          id: b.id,
          filename: b.filename,
          sourceDataUrl: resolvePersistableUrl(b.sourceDataUrl, b.filename, b.id),
          width: b.sourceWidth,
          height: b.sourceHeight,
        }))
        .filter((b) => Boolean(b.sourceDataUrl)),
      wfBriefPrompt,
      wfConsistencyMode,
      wfReferenceDataUrl: resolvePersistableUrl(wfReferenceDataUrl, 'workflow-reference.png'),
      history: history
        .slice(0, 10)
        .map((h) => ({
          id: h.id,
          dataUrl: resolvePersistableUrl(h.dataUrl, `${h.id}.png`, h.id),
          prompt: h.rawPrompt || h.prompt,
          negativePrompt: h.negativePrompt,
          backend: h.backend,
          model: h.model,
          width: h.width,
          height: h.height,
          seed: h.seed,
          steps: h.steps,
          cfgScale: h.cfgScale,
          sampler: h.sampler,
          createdAt: h.createdAt,
          filename: `${h.id}.png`,
          ...(h.sourceInitDataUrl
            ? {
                sourceInitDataUrl: resolvePersistableUrl(
                  h.sourceInitDataUrl,
                  `${h.id}-source.png`
                ),
              }
            : {}),
        }))
        .filter((h) => Boolean(h.dataUrl)),
      selectedArtifactId,
      updatedAt: Date.now(),
    });

    if (sessionSnapshot) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenSession, sessionSnapshot, 350, 900);
    }
  }, [
    studioWorkMode,
    mode,
    img2imgSubMode,
    img2imgInputMode,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditId,
    activeFamousPresetId,
    width,
    height,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    batchCount,
    initImageDataUrl,
    extraReferences,
    batchQueue,
    wfBriefPrompt,
    wfConsistencyMode,
    wfReferenceDataUrl,
    history,
    selectedArtifactId,
    sessionPersistVersion,
    resolvePersistableUrl,
  ]);

  useEffect(() => {
    queuedJobsRef.current = queuedJobs;
  }, [queuedJobs]);

  useEffect(() => {
    const onSettingsChanged = (event: Event) => {
      const detail = (event as CustomEvent<ImageGenEndpointSettings>).detail;
      if (detail) {
        setSettings(detail);
        setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[detail.backend]);
        setAvailableSchedulers(DEFAULT_SCHEDULERS_BY_BACKEND[detail.backend]);
      }
    };
    window.addEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onSettingsChanged);
    return () => {
      window.removeEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onSettingsChanged);
    };
  }, []);

  useEffect(() => {
    if (!isOnlineImageGenBackend(settings.backend)) return;
    let cancelled = false;
    void discoverImageGenModels(settings).then((res) => {
      if (cancelled) return;
      setOnlineConfigured(res.ok);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.backend]);

  useEffect(() => {
    if (!activeArtifact?.sourceInitDataUrl) {
      setCompareMode(false);
    }
  }, [activeArtifact?.id, activeArtifact?.sourceInitDataUrl]);

  const onClearSeededInitRef = useRef(onClearSeededInit);
  useEffect(() => {
    onClearSeededInitRef.current = onClearSeededInit;
  }, [onClearSeededInit]);

  const onClearSeededBatchRef = useRef(onClearSeededBatch);
  useEffect(() => {
    onClearSeededBatchRef.current = onClearSeededBatch;
  }, [onClearSeededBatch]);

  const measureDataUrlDimensions = useCallback(
    (dataUrl: string): Promise<{ width?: number; height?: number }> => {
      if (!dataUrl || typeof window === 'undefined') {
        return Promise.resolve({});
      }
      return new Promise((resolve) => {
        const img = new window.Image();
        img.onload = () => {
          resolve({
            width: img.naturalWidth > 0 ? img.naturalWidth : undefined,
            height: img.naturalHeight > 0 ? img.naturalHeight : undefined,
          });
        };
        img.onerror = () => resolve({});
        img.src = dataUrl;
      });
    },
    []
  );

  const autoMatchImageDimensions = useCallback((dataUrl: string) => {
    if (!dataUrl || typeof window === 'undefined') return;
    const img = new window.Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const natW = img.naturalWidth;
        const natH = img.naturalHeight;
        setSourceNaturalSize({ width: natW, height: natH });
        const matched = computeMatchedAspectDimensions(natW, natH);
        setWidth(matched.width);
        setHeight(matched.height);
        const ratioLabel = mapDimensionsToGeminiAspectRatio(natW, natH);
        setMatchedInputLabel(`${natW}×${natH} (${ratioLabel})`);
      }
    };
    img.src = dataUrl;
  }, []);

  useEffect(() => {
    const onLlmChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<CustomLlmSettings>).detail;
      if (detail) setLlmSettings(detail);
    };
    const onUiModeChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<ImageGenUiMode>).detail;
      if (detail === 'simple' || detail === 'pro') {
        setUiMode(detail);
      }
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
    window.addEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    return () => {
      window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
      window.removeEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    };
  }, []);

  const onClearPendingDraftRef = useRef(onClearPendingPromptDraft);
  useEffect(() => {
    onClearPendingDraftRef.current = onClearPendingPromptDraft;
  }, [onClearPendingPromptDraft]);

  useEffect(() => {
    if (!pendingPromptDraft) return;
    const draft = pendingPromptDraft;
    onClearPendingDraftRef.current?.();

    // Multi-stage AI workflow automation requested by the AI Assistant
    if (draft.workflowBrief && draft.workflowBrief.trim()) {
      const briefText = draft.workflowBrief.trim();
      setStudioWorkMode('workflow');
      setWfInputMode('brief');
      setWfBriefPrompt(briefText);
      setWfError(null);
      setWfIsPlanning(true);
      setWfPlanningStatus('Compiling automated workflow stages...');
      void (async () => {
        try {
          const nextPlan = await planGalleryWorkflowWithLlm(llmSettings, briefText, {
            consistencyMode: draft.initImageDataUrl ? 'reference-edit' : wfConsistencyMode,
            hasReferenceImage: Boolean(draft.initImageDataUrl || wfReferenceDataUrl),
            onStatus: setWfPlanningStatus,
          });
          if (draft.initImageDataUrl) {
            setWfReferenceDataUrl(draft.initImageDataUrl);
          }
          const expandedItems = expandWorkflowPlanToItems(nextPlan);
          setWfConsistencyMode(nextPlan.consistencyMode);
          setWfPlan(nextPlan);
          setWfAnchorOutputDataUrl('');
          setWfItems(expandedItems);
          onNotify?.(
            `Compiled ${nextPlan.totalTargetImages}-image workflow across ${nextPlan.stages.length} stages`
          );
          const localNotReady =
            !isOnlineImageGenBackend(settings.backend) && connectionState.status !== 'ok';
          const autoStartSkippedOffline = Boolean(draft.workflowAutoStart && localNotReady);
          draft.onWorkflowComplete?.({
            ok: true,
            stageCount: nextPlan.stages.length,
            totalImages: nextPlan.totalTargetImages,
            autoStartSkippedOffline,
          });
          if (draft.workflowAutoStart && expandedItems.length > 0 && !localNotReady) {
            setTimeout(() => {
              void executeWorkflowQueue(expandedItems, nextPlan);
            }, 60);
          } else if (autoStartSkippedOffline) {
            setWfError(
              'Workflow compiled and staged. Connect your local backend (or switch to Online Gemini in Engine & Model) to start rendering.'
            );
          }
        } catch (err: any) {
          const errText = err?.message || 'Failed to compile workflow brief.';
          setWfError(errText);
          draft.onWorkflowComplete?.({ ok: false, error: errText });
        } finally {
          setWfIsPlanning(false);
          setWfPlanningStatus('');
        }
      })();
      return;
    }

    promptUndoSnapshotRef.current = {
      prompt,
      negativePrompt,
      styleIds: [...selectedStyleIds],
      intensity: styleIntensity,
      width,
      height,
    };
    setStudioWorkMode('single');
    setPrompt(draft.prompt);
    const nextNeg = draft.negativePrompt !== undefined ? draft.negativePrompt : negativePrompt;
    if (draft.negativePrompt !== undefined) {
      setNegativePrompt(draft.negativePrompt);
    }
    const nextStyleIds = draft.styleIds ? [...draft.styleIds] : selectedStyleIds;
    if (draft.styleIds) {
      setSelectedStyleIds(draft.styleIds);
    }
    const nextIntensity = draft.intensity || styleIntensity;
    if (draft.intensity) {
      setStyleIntensity(draft.intensity);
    }
    let nextW = width;
    let nextH = height;
    if (draft.aspectRatio) {
      const dims = getDimensionsForAspectRatio(draft.aspectRatio);
      nextW = dims.width;
      nextH = dims.height;
      setWidth(dims.width);
      setHeight(dims.height);
    }
    const nextMode: ImageGenGenerationMode = draft.initImageDataUrl
      ? 'img2img'
      : draft.mode || mode;
    if (draft.initImageDataUrl) {
      setInitImageDataUrl(draft.initImageDataUrl);
      setMode('img2img');
    } else if (draft.mode) {
      setMode(draft.mode);
    }
    setPromptDirectorError(null);
    setPromptDirectorNotice({
      sourceLabel: draft.sourceLabel,
      rationale:
        draft.rationale ||
        'Loaded crafted prompt and visual styles from Chat & Guide.',
    });
    onNotify?.(`Applied prompt from ${draft.sourceLabel}`);

    if (draft.autoRun) {
      if (isGenerating) {
        draft.onAutomationComplete?.({
          ok: false,
          error: 'AI Image Gen is already busy running another generation.',
        });
        return;
      }
      const effectivePrompt = composeStyledPrompt(draft.prompt, nextStyleIds, nextIntensity);
      const effectiveNegative = composeStyledNegativePrompt(nextNeg, nextStyleIds);
      const isOnlineBackend = isOnlineImageGenBackend(settings.backend);
      const reqParams: ImageGenRequestParams = {
        mode: nextMode,
        img2imgSubMode: 'standard',
        prompt: effectivePrompt,
        negativePrompt: effectiveNegative,
        width: nextW,
        height: nextH,
        steps,
        cfgScale,
        sampler,
        scheduler,
        seed: -1,
        batchCount: 1,
        denoisingStrength,
        initImageDataUrl: nextMode === 'img2img' ? draft.initImageDataUrl || initImageDataUrl : undefined,
        aspectRatio: isOnlineBackend ? mapDimensionsToGeminiAspectRatio(nextW, nextH) : undefined,
        imageSize: isOnlineBackend
          ? selectGeminiTierForDimensions(nextW, nextH, settings.geminiImageSize || '1K')
          : undefined,
      };

      setGenError(null);
      setIsGenerating(true);
      setGenStatus('Running automated task from AI Assistant...');
      setGenProgress(0.08);
      const controller = new AbortController();
      abortRef.current = controller;

      void (async () => {
        try {
          const results = await generateImagesWithLocalBackend(settings, reqParams, {
            signal: controller.signal,
            onStatus: setGenStatus,
            onProgress: setGenProgress,
            comfyCapabilities,
          });
          const decoratedResults: GeneratedImageArtifact[] = results.map((artifact) => ({
            ...artifact,
            rawPrompt: draft.prompt,
            appliedStyleIds: nextStyleIds.length > 0 ? [...nextStyleIds] : undefined,
            appliedStyleIntensity: nextStyleIds.length > 0 ? nextIntensity : undefined,
          }));
          recordPromptHistory(
            draft.prompt,
            effectiveNegative,
            nextStyleIds,
            nextIntensity,
            decoratedResults[0]?.seed ?? reqParams.seed,
            reqParams.mode
          );
          setHistory((prev) => [...decoratedResults, ...prev]);
          setSelectedArtifactId(decoratedResults[0].id);
          setStageViewMode('output');
          setGenStatus('');
          setGenProgress(1);
          onNotify?.(
            `Assistant generated ${decoratedResults.length} image${decoratedResults.length === 1 ? '' : 's'}`
          );
          draft.onAutomationComplete?.({
            ok: true,
            artifacts: decoratedResults.map((a) => ({
              id: a.id,
              dataUrl: a.dataUrl,
              width: a.width,
              height: a.height,
              seed: a.seed,
              prompt: a.rawPrompt || a.prompt,
              model: a.model,
              durationMs: a.durationMs,
            })),
          });
        } catch (err: any) {
          const msg =
            err?.name === 'AbortError'
              ? 'Generation cancelled.'
              : err?.message || 'Image generation failed.';
          setGenError(msg);
          draft.onAutomationComplete?.({ ok: false, error: msg });
        } finally {
          abortRef.current = null;
          setIsGenerating(false);
        }
      })();
    }
    // Only trigger when a new draft ID arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPromptDraft?.id]);

  useEffect(() => {
    if (!seededInitImage) return;
    let cancelled = false;
    const rawUrl = seededInitImage.fullUrl || seededInitImage.thumbnailUrl || '';
    const resolvedUrl = resolveSeededPreviewUrl(rawUrl, seededInitImage.galleryUrl);
    if (!resolvedUrl) {
      onClearSeededInitRef.current?.();
      return;
    }

    setMode('img2img');
    setImg2imgInputMode('single');
    setGenError(null);

    void (async () => {
      try {
        const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
        if (cancelled) return;
        setInitImageDataUrl(dataUrl);
        autoMatchImageDimensions(dataUrl);
        onNotify?.(`Loaded "${seededInitImage.filename || 'reference image'}" into AI Edit.`);
      } catch {
        if (!cancelled) {
          setGenError('Could not load selected reference image for AI Edit.');
        }
      } finally {
        if (!cancelled) {
          onClearSeededInitRef.current?.();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [seededInitImage, onNotify, autoMatchImageDimensions]);

  useEffect(() => {
    if (!seededBatchImages || seededBatchImages.length === 0) return;
    let cancelled = false;
    setMode('img2img');
    setImg2imgInputMode('batch');
    setUiMode('pro');
    setGenError(null);

    void (async () => {
      const candidates = seededBatchImages.slice(0, MAX_BATCH_QUEUE_ITEMS);
      const settled = await Promise.allSettled(
        candidates.map(async (item, index) => {
          const rawUrl = item.fullUrl || item.thumbnailUrl || '';
          const resolvedUrl = resolveSeededPreviewUrl(rawUrl, item.galleryUrl);
          if (!resolvedUrl) return null;
          const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
          const dims = await measureDataUrlDimensions(dataUrl);
          return {
            filename: item.filename || `image-${index + 1}.png`,
            sourceDataUrl: dataUrl,
            sourceWidth: dims.width ?? item.width,
            sourceHeight: dims.height ?? item.height,
          };
        })
      );

      if (cancelled) return;
      const valid = settled
        .map((r) => (r.status === 'fulfilled' ? r.value : null))
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (valid.length > 0) {
        setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
        onNotify?.(`Loaded ${valid.length} image(s) into Batch Edit Queue.`);
      } else {
        setGenError('Could not load any of the selected images into the Batch Queue.');
      }
      onClearSeededBatchRef.current?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [seededBatchImages, measureDataUrlDimensions, onNotify]);

  const updateSettings = useCallback((next: ImageGenEndpointSettings) => {
    const saved = saveImageGenSettings(next);
    setSettings(saved);
  }, []);

  const applyRecommendedSettings = useCallback(
    (
      targetSettings: ImageGenEndpointSettings,
      samplersOverride?: string[],
      capsOverride?: Partial<ComfyServerCapabilities> | null,
      schedulersOverride?: string[]
    ) => {
      const resolvedCaps = capsOverride === undefined ? comfyCapabilities : capsOverride;
      const resolvedSchedulers =
        schedulersOverride ??
        (resolvedCaps?.schedulers?.length ? resolvedCaps.schedulers : availableSchedulers);
      const profile = resolveRecommendedModelSettings({
        backend: targetSettings.backend,
        model: targetSettings.model,
        comfyPipeline: targetSettings.comfyPipeline,
        availableSamplers: samplersOverride ?? availableSamplers,
        availableSchedulers: resolvedSchedulers,
        comfyCapabilities: resolvedCaps,
      });
      setSteps(profile.steps);
      setCfgScale(profile.cfgScale);
      setSampler(profile.sampler);
      setScheduler(profile.scheduler);
      setDenoisingStrength(profile.denoisingStrength);
      setWidth((prevW) =>
        mode === 'txt2img' &&
        ((prevW === 512 && profile.recommendedWidth === 1024) ||
          (prevW === 1024 && profile.recommendedWidth === 512))
          ? profile.recommendedWidth
          : prevW
      );
      setHeight((prevH) =>
        mode === 'txt2img' &&
        ((prevH === 512 && profile.recommendedHeight === 1024) ||
          (prevH === 1024 && profile.recommendedHeight === 512))
          ? profile.recommendedHeight
          : prevH
      );
      setIsAutoTuned(true);
      return profile;
    },
    [availableSamplers, availableSchedulers, comfyCapabilities, mode]
  );

  const applyModelSelectionWithAutoTuning = useCallback(
    (nextModel: string, baseSettings: ImageGenEndpointSettings = settings) => {
      const provisionalProfile = resolveRecommendedModelSettings({
        backend: baseSettings.backend,
        model: nextModel,
        comfyPipeline: baseSettings.comfyPipeline,
        availableSamplers,
        availableSchedulers,
        comfyCapabilities,
      });
      let nextSettings: ImageGenEndpointSettings = {
        ...baseSettings,
        model: nextModel,
      };
      if (
        baseSettings.backend === 'comfyui' &&
        baseSettings.comfyPipeline !== 'custom-json' &&
        provisionalProfile.isExplicitMatch &&
        provisionalProfile.comfyPipeline
      ) {
        const pipe = provisionalProfile.comfyPipeline;
        nextSettings = {
          ...nextSettings,
          comfyPipeline: baseSettings.comfyPipeline === 'auto' ? 'auto' : pipe,
          ...(comfyCapabilities && (pipe === 'qwen-image' || pipe === 'flux-unet')
            ? {
                comfyClipModel: pickBestClipForPipeline(
                  pipe,
                  comfyCapabilities.clipModels,
                  baseSettings.comfyClipModel
                ),
                comfyVaeModel: pickBestVaeForPipeline(
                  pipe,
                  comfyCapabilities.vaeModels,
                  baseSettings.comfyVaeModel
                ),
              }
            : {}),
        };
      }
      updateSettings(nextSettings);
      return applyRecommendedSettings(nextSettings);
    },
    [
      applyRecommendedSettings,
      availableSamplers,
      availableSchedulers,
      comfyCapabilities,
      settings,
      updateSettings,
    ]
  );

  const handleSelectBackend = (backend: ImageGenBackendType) => {
    const preset = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === backend);
    const defaultUrl = getDefaultBaseUrlForBackend(backend);
    const prevWasDefault = IMAGE_GEN_BACKEND_PRESETS.some(
      (p) => normalizeImageGenBaseUrl(p.baseUrl, p.backend) === settings.baseUrl
    );

    const nextSettings: ImageGenEndpointSettings = {
      ...settings,
      backend,
      baseUrl:
        backend === 'gemini'
          ? ''
          : prevWasDefault || !settings.baseUrl
            ? defaultUrl
            : settings.baseUrl,
      customEndpointPath:
        preset?.customEndpointPath || settings.customEndpointPath || '/generate',
      model:
        backend === 'gemini'
          ? ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === settings.model)
            ? settings.model
            : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
          : preset?.suggestedModel ?? settings.model,
      geminiImageSize: settings.geminiImageSize || '1K',
    };

    updateSettings(nextSettings);
    setConnectionState({ status: 'idle', message: '' });
    setDiscoveredModels([]);
    const samplersForBackend = DEFAULT_SAMPLERS_BY_BACKEND[backend];
    const schedulersForBackend = DEFAULT_SCHEDULERS_BY_BACKEND[backend];
    setAvailableSamplers(samplersForBackend);
    setAvailableSchedulers(schedulersForBackend);
    applyRecommendedSettings(
      nextSettings,
      samplersForBackend,
      backend === 'comfyui' ? comfyCapabilities : null,
      schedulersForBackend
    );
    if (backend === 'gemini') {
      setOnlineConfigured(null);
      void discoverImageGenModels(nextSettings).then((res) => {
        setOnlineConfigured(res.ok);
      });
    }
  };

  const handleConnectAndLoadModels = async () => {
    if (isProbing) return;
    setIsProbing(true);
    setConnectionState({ status: 'idle', message: '' });

    const normalizedUrl = normalizeImageGenBaseUrl(settings.baseUrl, settings.backend);
    const normalizedSettings: ImageGenEndpointSettings = {
      ...settings,
      baseUrl: normalizedUrl,
      customEndpointPath:
        settings.backend === 'custom-rest'
          ? sanitizeCustomEndpointPath(settings.customEndpointPath)
          : settings.customEndpointPath,
    };
    updateSettings(normalizedSettings);

    const res = await discoverImageGenModels(normalizedSettings);
    setIsProbing(false);

    if (!res.ok) {
      setConnectionState({
        status: 'error',
        message: res.error || 'Could not reach the image generation endpoint.',
        transport: res.resolvedTransport,
      });
      return;
    }

    setDiscoveredModels(res.models);
    if (res.comfyCapabilities) {
      setComfyCapabilities(res.comfyCapabilities);
    }
    const nextSamplers = res.samplers.length > 0 ? res.samplers : availableSamplers;
    if (res.samplers.length > 0) {
      setAvailableSamplers(res.samplers);
    }
    const nextSchedulers =
      res.schedulers && res.schedulers.length > 0 ? res.schedulers : availableSchedulers;
    if (res.schedulers && res.schedulers.length > 0) {
      setAvailableSchedulers(res.schedulers);
    }

    const firstModelId = res.models[0]?.id;
    const nextModel =
      firstModelId &&
      (!normalizedSettings.model.trim() ||
        !res.models.some((m) => m.id === normalizedSettings.model))
        ? firstModelId
        : normalizedSettings.model;

    let finalSettings = normalizedSettings;
    if (settings.backend === 'comfyui' && res.comfyCapabilities) {
      const caps = res.comfyCapabilities;
      const effectivePipe =
        normalizedSettings.comfyPipeline === 'qwen-image' ||
        normalizedSettings.comfyPipeline === 'flux-unet' ||
        normalizedSettings.comfyPipeline === 'checkpoint'
          ? normalizedSettings.comfyPipeline
          : detectComfyPipelineFromModel(nextModel, caps);
      const bestClip =
        effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
          ? pickBestClipForPipeline(effectivePipe, caps.clipModels, normalizedSettings.comfyClipModel)
          : normalizedSettings.comfyClipModel;
      const bestVae =
        effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
          ? pickBestVaeForPipeline(effectivePipe, caps.vaeModels, normalizedSettings.comfyVaeModel)
          : normalizedSettings.comfyVaeModel;
      finalSettings = {
        ...normalizedSettings,
        model: nextModel,
        comfyClipModel: bestClip,
        comfyVaeModel: bestVae,
      };
      updateSettings(finalSettings);
    } else if (nextModel !== normalizedSettings.model) {
      finalSettings = { ...normalizedSettings, model: nextModel };
      updateSettings(finalSettings);
    }

    applyRecommendedSettings(
      finalSettings,
      nextSamplers,
      res.comfyCapabilities ?? comfyCapabilities,
      nextSchedulers
    );

    const viaLabel =
      res.resolvedTransport === 'browser-direct' ? 'Browser Direct (Offline)' : 'Server Proxy';
    const capBits: string[] = [];
    if (res.models.length > 0) {
      capBits.push(`${res.models.length} model${res.models.length === 1 ? '' : 's'}`);
    }
    if (res.comfyCapabilities?.qwenEditNode) {
      capBits.push('Qwen Edit Ready');
    }
    const msg =
      capBits.length > 0
        ? `Connected via ${viaLabel} · ${capBits.join(' · ')}`
        : `Connected via ${viaLabel} · Ready`;

    setConnectionState({
      status: 'ok',
      message: msg,
      transport: res.resolvedTransport,
    });
    onNotify?.(msg);
  };

  const handleResetEndpointDefaults = () => {
    setDiscoveredModels([]);
    setComfyCapabilities(null);
    setConnectionState({ status: 'idle', message: '' });
    const defaultSamplers = DEFAULT_SAMPLERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend];
    const defaultSchedulers = DEFAULT_SCHEDULERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend];
    setAvailableSamplers(defaultSamplers);
    setAvailableSchedulers(defaultSchedulers);
    updateSettings({ ...DEFAULT_IMAGE_GEN_SETTINGS });
    applyRecommendedSettings(
      { ...DEFAULT_IMAGE_GEN_SETTINGS },
      defaultSamplers,
      null,
      defaultSchedulers
    );
  };

  const handleSelectAspectPreset = (presetWidth: number, presetHeight: number) => {
    if (mode === 'img2img') {
      setImg2imgResolutionMode('custom');
    }
    setActiveFamousPresetId(null);
    setWidth(presetWidth);
    setHeight(presetHeight);
  };

  const handleSelectFamousAspectPreset = (preset: FamousAspectPreset) => {
    if (mode === 'img2img') {
      setImg2imgResolutionMode('custom');
    }
    setActiveFamousPresetId(preset.id);
    setWidth(preset.genWidth);
    setHeight(preset.genHeight);
  };

  const handleSwapDimensions = () => {
    setActiveFamousPresetId(null);
    setWidth(height);
    setHeight(width);
  };

  const readInitImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setGenError('Please upload an image file (PNG, JPG, WebP) for AI Edit.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setInitImageDataUrl(reader.result);
          setMode('img2img');
          setImg2imgInputMode('single');
          setGenError(null);
          autoMatchImageDimensions(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [autoMatchImageDimensions]
  );

  const readBatchImageFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select one or more image files (PNG, JPG, WebP) to add to the Batch Queue.');
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, MAX_BATCH_QUEUE_ITEMS).map(
          (file) =>
            new Promise<{
              filename: string;
              sourceDataUrl: string;
              sourceWidth?: number;
              sourceHeight?: number;
            } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = async () => {
                if (typeof reader.result !== 'string') {
                  resolve(null);
                  return;
                }
                const dims = await measureDataUrlDimensions(reader.result);
                resolve({
                  filename: file.name,
                  sourceDataUrl: reader.result,
                  sourceWidth: dims.width,
                  sourceHeight: dims.height,
                });
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) {
        setGenError('Could not read any selected image files for batch processing.');
        return;
      }

      setMode('img2img');
      setImg2imgInputMode('batch');
      setGenError(null);
      setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
      onNotify?.(`Added ${valid.length} image${valid.length === 1 ? '' : 's'} to Batch Queue.`);
    },
    [measureDataUrlDimensions, onNotify]
  );

  const readExtraReferenceFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select image files (PNG, JPG, WebP) for Additional References.');
        return;
      }

      const remainingSlots = Math.max(0, MAX_EXTRA_REFERENCE_IMAGES - extraReferences.length);
      if (remainingSlots === 0) {
        setGenError(
          `Maximum ${MAX_EXTRA_REFERENCE_IMAGES} additional references allowed (Images 2–5). Remove one to add another.`
        );
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, remainingSlots).map(
          (file) =>
            new Promise<{ filename: string; dataUrl: string } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  resolve({ filename: file.name, dataUrl: reader.result });
                } else {
                  resolve(null);
                }
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) return;

      setGenError(null);
      setExtraReferences((prev) => {
        const next = [...prev];
        const existingKeys = new Set(
          prev.map((r) => `${r.dataUrl.length}::${r.dataUrl.slice(0, 96)}`)
        );
        for (const item of valid) {
          if (next.length >= MAX_EXTRA_REFERENCE_IMAGES) break;
          const sig = `${item.dataUrl.length}::${item.dataUrl.slice(0, 96)}`;
          if (existingKeys.has(sig)) continue;
          existingKeys.add(sig);
          next.push({
            id: `xref-${Date.now()}-${next.length}-${Math.random().toString(36).slice(2, 6)}`,
            label: buildDefaultExtraReferenceRole(next.length),
            dataUrl: item.dataUrl,
            filename: item.filename,
          });
        }
        return next;
      });

      onNotify?.(
        `Added ${valid.length} swap reference image${valid.length === 1 ? '' : 's'} (Image ${
          extraReferences.length + 2
        }${valid.length > 1 ? `–${Math.min(5, extraReferences.length + 1 + valid.length)}` : ''}).`
      );
    },
    [extraReferences.length, onNotify]
  );

  // Global Ctrl+V / Cmd+V paste image shortcut directly into Image-to-Image (Single or Batch)
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length === 0) return;

      e.preventDefault();
      if (mode === 'img2img' && img2imgInputMode === 'batch') {
        void readBatchImageFiles(imageFiles);
      } else if (imageFiles.length > 1) {
        void readBatchImageFiles(imageFiles);
      } else {
        readInitImageFile(imageFiles[0]);
        onNotify?.('Pasted image from clipboard into AI Edit');
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [readInitImageFile, readBatchImageFiles, mode, img2imgInputMode, onNotify]);

  const handlePasteFromClipboardButton = async () => {
    if (!navigator.clipboard?.read) {
      onNotify?.('Press Ctrl+V (or Cmd+V) to paste an image directly.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const pastedFiles: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          pastedFiles.push(
            new File([blob], `pasted-${Date.now()}-${pastedFiles.length + 1}.png`, {
              type: imgType,
            })
          );
        }
      }
      if (pastedFiles.length > 0) {
        if (mode === 'img2img' && img2imgInputMode === 'batch') {
          await readBatchImageFiles(pastedFiles);
        } else {
          readInitImageFile(pastedFiles[0]);
          onNotify?.('Pasted image from clipboard into AI Edit');
        }
        return;
      }
      setGenError('No image found in clipboard. Copy an image first or press Ctrl+V.');
    } catch {
      onNotify?.('Press Ctrl+V (or Cmd+V) anywhere here to paste an image.');
    }
  };

  const handleWorkflowFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const check = inspectComfyWorkflow(text);
      updateSettings({
        ...settings,
        comfyPipeline: 'custom-json',
        comfyWorkflowTemplate: text,
      });
      setShowComfyWorkflowEditor(true);
      if (check.valid) {
        onNotify?.(`Loaded "${file.name}" (${check.nodeCount} nodes auto-bound to UI)`);
      } else {
        setGenError(check.error || 'Could not parse workflow JSON.');
      }
    };
    reader.readAsText(file);
  };

  const selectedStylePresets = getSelectedStylePresets(selectedStyleIds);
  const compiledPrompt = composeStyledPrompt(prompt, selectedStyleIds, styleIntensity);
  const compiledNegativePrompt = composeStyledNegativePrompt(negativePrompt, selectedStyleIds);
  const visibleStylePresets = filterImageGenStyles(activeStyleCategory, styleSearchQuery);
  const visibleQuickEditPresets = filterQuickEditPresets(quickEditCategory);
  const activeQuickEditPreset =
    QUICK_EDIT_PRESETS.find((preset) => preset.id === activeQuickEditId) ?? null;

  const handleApplyQuickEditPreset = (preset: QuickEditPreset) => {
    const update = buildQuickEditPresetPromptUpdate(preset);
    setPrompt(update.prompt);
    setActiveQuickEditId(preset.id);
    if (update.negativePrompt) {
      setNegativePrompt(update.negativePrompt);
    }
    setGenError(null);
    onNotify?.(`Loaded "${preset.label}"`);
  };

  const handleToggleStyle = (styleId: string) => {
    setSelectedStyleIds((prev) =>
      toggleStyleSelection(prev, styleId, MAX_ACTIVE_IMAGE_STYLES)
    );
  };

  const handleSurpriseMix = () => {
    const mix = rollSurprisePromptAndStyles(prompt);
    setPrompt(mix.prompt);
    setNegativePrompt(mix.negativePrompt);
    setSelectedStyleIds(mix.styleIds);
    setStyleIntensity(mix.intensity);
    setGenError(null);
    const names = getSelectedStylePresets(mix.styleIds)
      .map((s) => s.name)
      .join(' + ');
    onNotify?.(`Loaded "${mix.label}"${names ? ` (${names})` : ''}`);
  };

  const handleApplyCompiledPromptToBox = () => {
    if (!compiledPrompt) return;
    setPrompt(compiledPrompt);
    if (compiledNegativePrompt) {
      setNegativePrompt(compiledNegativePrompt);
    }
    setSelectedStyleIds([]);
    onNotify?.('Applied full stylized prompt into the Prompt editor.');
  };

  const activeChatLlmLabel = getActiveEngineDisplayName(llmSettings);

  const applyDirectorSuggestion = (suggestion: {
    prompt: string;
    negativePrompt?: string;
    styleIds?: string[];
    intensity?: ImageGenStyleIntensity;
    aspectRatio?: '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
    rationale?: string;
    sourceLabel: string;
  }) => {
    promptUndoSnapshotRef.current = {
      prompt,
      negativePrompt,
      styleIds: [...selectedStyleIds],
      intensity: styleIntensity,
      width,
      height,
    };
    setPrompt(suggestion.prompt);
    if (suggestion.negativePrompt) {
      setNegativePrompt(suggestion.negativePrompt);
    }
    if (suggestion.styleIds && suggestion.styleIds.length > 0) {
      setSelectedStyleIds(suggestion.styleIds);
    }
    if (suggestion.intensity) {
      setStyleIntensity(suggestion.intensity);
    }
    if (suggestion.aspectRatio && mode === 'txt2img') {
      const dims = getDimensionsForAspectRatio(suggestion.aspectRatio);
      setWidth(dims.width);
      setHeight(dims.height);
    }
    setPromptDirectorNotice({
      sourceLabel: suggestion.sourceLabel,
      rationale: suggestion.rationale || 'Upgraded prompt, lighting cues, and matched styles.',
    });
  };

  const handleRunPromptArchitect = async (action: 'expand' | 'variations') => {
    if (isEnhancingPrompt || isGenerating) return;
    const primaryPreviewUrl =
      mode === 'img2img'
        ? initImageDataUrl || (img2imgInputMode === 'batch' ? batchQueue[0]?.sourceDataUrl || '' : '')
        : '';
    const effectiveAction =
      action === 'expand' &&
      mode === 'img2img' &&
      (Boolean(primaryPreviewUrl) || extraReferences.length > 0)
        ? 'img2img-brief'
        : action;

    setPromptDirectorError(null);
    setIsEnhancingPrompt(true);
    setPromptEnhanceStatus(`Connecting to ${activeChatLlmLabel}...`);

    const controller = new AbortController();
    promptAbortRef.current = controller;

    try {
      const resolvedPrimaryUrl = primaryPreviewUrl
        ? primaryPreviewUrl.startsWith('data:')
          ? primaryPreviewUrl
          : await ensureImageDataUrlInBrowser(primaryPreviewUrl, 4096)
        : undefined;
      const resolvedExtraRefs =
        mode === 'img2img' && extraReferences.length > 0
          ? await Promise.all(
              extraReferences.map(async (ref) => ({
                ...ref,
                dataUrl: ref.dataUrl.startsWith('data:')
                  ? ref.dataUrl
                  : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
              }))
            )
          : undefined;
      const activeBackendMeta = IMAGE_GEN_BACKEND_PRESETS.find((b) => b.id === settings.backend);
      const res = await runPromptArchitectWithLlm(llmSettings, {
        action: effectiveAction,
        seedPrompt: prompt,
        negativePrompt,
        selectedStyleIds,
        intensity: styleIntensity,
        mode,
        targetBackendLabel: activeBackendMeta?.label || settings.backend,
        initImageDataUrl: resolvedPrimaryUrl,
        extraReferences: resolvedExtraRefs,
        signal: controller.signal,
        onStatus: setPromptEnhanceStatus,
      });

      if (effectiveAction === 'variations' && res.result.variations && res.result.variations.length > 0) {
        setPromptVariations(res.result.variations);
        onNotify?.(
          `Generated ${res.result.variations.length} prompt concepts via ${res.sourceLabel}`
        );
      } else {
        setPromptVariations([]);
        applyDirectorSuggestion({
          prompt: res.result.prompt,
          negativePrompt: res.result.negativePrompt,
          styleIds: res.result.styleIds,
          intensity: res.result.intensity,
          aspectRatio: res.result.aspectRatio,
          rationale: res.result.rationale,
          sourceLabel: res.sourceLabel,
        });
        onNotify?.(`Prompt supercharged by ${res.sourceLabel}`);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setPromptDirectorError(
          err?.message ||
            'Could not reach your Chat LLM. Check AI Engines in the top bar or try again.'
        );
      }
    } finally {
      promptAbortRef.current = null;
      setIsEnhancingPrompt(false);
      setPromptEnhanceStatus('');
    }
  };

  const handleUndoPromptEnhancement = () => {
    const snap = promptUndoSnapshotRef.current;
    if (!snap) return;
    setPrompt(snap.prompt);
    setNegativePrompt(snap.negativePrompt);
    setSelectedStyleIds(snap.styleIds);
    setStyleIntensity(snap.intensity);
    setWidth(snap.width);
    setHeight(snap.height);
    promptUndoSnapshotRef.current = null;
    setPromptDirectorNotice(null);
    onNotify?.('Restored previous prompt.');
  };

  const buildSingleGenerateRequest = (): {
    reqParams: ImageGenRequestParams;
    rawPrompt: string;
    styleIds: string[];
    styleIntensityValue?: ImageGenStyleIntensity;
    isSingleCanvasEdit: boolean;
  } | null => {
    if (!prompt.trim()) {
      setGenError('Enter a prompt describing the image you want to generate.');
      return null;
    }
    if (mode === 'img2img' && !initImageDataUrl) {
      setGenError('Upload, drop, or Ctrl+V paste a reference image for AI Edit.');
      return null;
    }
    const isPromptOnlyMode = uiMode === 'simple';
    if (
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'inpaint'
    ) {
      if (!inpaintMaskDataUrl) {
        setGenError('Paint with Brush or draw a Box / Rect on the image canvas to create an Inpaint mask.');
        setStageViewMode('editor');
        return null;
      }
    }
    if (
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'outpaint'
    ) {
      if (!outpaintGeo?.hasExpansion || !outpaintCompositeDataUrl || !outpaintMaskDataUrl) {
        setGenError('Expand at least one edge (Top, Bottom, Left, or Right) or click an Outpaint preset first.');
        setStageViewMode('editor');
        return null;
      }
    }

    const effectivePrompt = isPromptOnlyMode
      ? prompt.trim()
      : compiledPrompt || prompt.trim();
    const effectiveNegative = isPromptOnlyMode
      ? ''
      : compiledNegativePrompt || negativePrompt.trim();

    const isSingleInpaint =
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'inpaint';
    const isSingleOutpaint =
      !isPromptOnlyMode &&
      mode === 'img2img' &&
      img2imgInputMode === 'single' &&
      img2imgSubMode === 'outpaint';

    const resolvedDims = resolveImageGenTargetDimensions({
      mode,
      img2imgInputMode: isPromptOnlyMode ? 'single' : img2imgInputMode,
      img2imgSubMode: isPromptOnlyMode ? 'standard' : img2imgSubMode,
      resolutionMode: isPromptOnlyMode ? 'original' : img2imgResolutionMode,
      sourceNaturalSize,
      outpaintTargetSize:
        isSingleOutpaint && outpaintGeo
          ? { width: outpaintGeo.targetWidth, height: outpaintGeo.targetHeight }
          : null,
      customWidth: width,
      customHeight: height,
      enforceCustomExactPixels,
    });
    const effectiveInitUrl = isSingleOutpaint
      ? outpaintCompositeDataUrl
      : mode === 'img2img'
        ? initImageDataUrl
        : undefined;
    const effectiveMaskUrl = isSingleOutpaint
      ? outpaintMaskDataUrl
      : isSingleInpaint
        ? inpaintMaskDataUrl
        : undefined;

    const reqParams: ImageGenRequestParams = {
      mode,
      img2imgSubMode:
        !isPromptOnlyMode && mode === 'img2img' && img2imgInputMode === 'single'
          ? img2imgSubMode
          : 'standard',
      prompt: effectivePrompt,
      negativePrompt: effectiveNegative,
      width: resolvedDims.width,
      height: resolvedDims.height,
      preserveExactResolution: resolvedDims.preserveExactResolution,
      targetPixelWidth: resolvedDims.targetPixelWidth,
      targetPixelHeight: resolvedDims.targetPixelHeight,
      steps,
      cfgScale,
      sampler,
      scheduler: isPromptOnlyMode ? activeModelProfile.scheduler : scheduler,
      seed: isPromptOnlyMode ? -1 : seed,
      batchCount: isPromptOnlyMode ? 1 : batchCount,
      denoisingStrength,
      initImageDataUrl: effectiveInitUrl,
      ...(effectiveMaskUrl ? { maskDataUrl: effectiveMaskUrl } : {}),
      ...(isSingleInpaint
        ? {
            inpaintMaskBlur: inpaintSettings.maskBlur,
            inpaintingFill: inpaintSettings.inpaintingFill,
            inpaintFullRes: inpaintSettings.inpaintFullRes,
            inpaintFullResPadding: inpaintSettings.inpaintFullResPadding,
            inpaintInvertMask: inpaintSettings.invertMask,
          }
        : {}),
      ...(isSingleOutpaint && outpaintGeo
        ? {
            inpaintMaskBlur: outpaintSettings.feather,
            inpaintingFill: 0 as const,
            outpaintPadding: outpaintGeo.padding,
          }
        : {}),
      extraReferences:
        mode === 'img2img' && extraReferences.length > 0 ? extraReferences : undefined,
      aspectRatio: isOnlineBackend
        ? mapDimensionsToGeminiAspectRatio(
            resolvedDims.targetPixelWidth,
            resolvedDims.targetPixelHeight
          )
        : undefined,
      imageSize: isOnlineBackend
        ? selectGeminiTierForDimensions(
            resolvedDims.targetPixelWidth,
            resolvedDims.targetPixelHeight,
            settings.geminiImageSize || '1K'
          )
        : undefined,
    };

    return {
      reqParams,
      rawPrompt: prompt.trim(),
      styleIds: [...selectedStyleIds],
      styleIntensityValue: selectedStyleIds.length > 0 ? styleIntensity : undefined,
      isSingleCanvasEdit: isSingleInpaint || isSingleOutpaint,
    };
  };

  const recordPromptHistory = (
    rawPromptValue: string,
    negPromptValue: string,
    styleIdsValue: string[],
    intensityValue: ImageGenStyleIntensity,
    usedSeed: number,
    usedMode: ImageGenGenerationMode
  ) => {
    let computedNext: PromptHistoryEntry[] = [];
    setPromptHistory((prev) => {
      computedNext = pushPromptHistoryEntry(prev, {
        prompt: rawPromptValue,
        negativePrompt: negPromptValue,
        styleIds: styleIdsValue,
        styleIntensity: intensityValue,
        seed: usedSeed,
        mode: usedMode,
        backend: settings.backend,
      });
      return computedNext;
    });
    writePromptHistory(window.localStorage, computedNext);
  };

  const executeSingleGenRequest = async (payload: {
    reqParams: ImageGenRequestParams;
    rawPrompt: string;
    styleIds: string[];
    styleIntensityValue?: ImageGenStyleIntensity;
    isSingleCanvasEdit?: boolean;
  }) => {
    setGenError(null);
    setIsGenerating(true);
    setGenStatus('Sending request to model API...');
    setGenProgress(0.06);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resolvedInit = payload.reqParams.initImageDataUrl
        ? payload.reqParams.initImageDataUrl.startsWith('data:')
          ? payload.reqParams.initImageDataUrl
          : await ensureImageDataUrlInBrowser(payload.reqParams.initImageDataUrl, 4096)
        : undefined;
      const resolvedExtraRefs = payload.reqParams.extraReferences?.length
        ? await Promise.all(
            payload.reqParams.extraReferences.map(async (ref) => ({
              ...ref,
              dataUrl: ref.dataUrl.startsWith('data:')
                ? ref.dataUrl
                : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
            }))
          )
        : undefined;
      const resolvedParams: ImageGenRequestParams = {
        ...payload.reqParams,
        ...(resolvedInit ? { initImageDataUrl: resolvedInit } : {}),
        ...(resolvedExtraRefs ? { extraReferences: resolvedExtraRefs } : {}),
      };
      const results = await generateImagesWithLocalBackend(settings, resolvedParams, {
        signal: controller.signal,
        onStatus: setGenStatus,
        onProgress: setGenProgress,
        comfyCapabilities,
      });

      const decoratedResults: GeneratedImageArtifact[] = results.map((artifact) => ({
        ...artifact,
        rawPrompt: payload.rawPrompt,
        appliedStyleIds: payload.styleIds.length > 0 ? [...payload.styleIds] : undefined,
        appliedStyleIntensity: payload.styleIntensityValue,
      }));

      recordPromptHistory(
        payload.rawPrompt,
        payload.reqParams.negativePrompt,
        payload.styleIds,
        payload.styleIntensityValue || 'balanced',
        decoratedResults[0]?.seed ?? payload.reqParams.seed,
        payload.reqParams.mode
      );

      setHistory((prev) => [...decoratedResults, ...prev]);
      setSelectedArtifactId(decoratedResults[0].id);
      if (payload.isSingleCanvasEdit) {
        setStageViewMode('output');
      }
      setGenStatus('');
      setGenProgress(1);
      onNotify?.(
        `Generated ${decoratedResults.length} image${decoratedResults.length === 1 ? '' : 's'} (${(
          decoratedResults[0].durationMs / 1000
        ).toFixed(1)}s)`
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setGenError('Generation cancelled.');
      } else {
        setGenError(err?.message || 'Image generation failed.');
      }
    } finally {
      abortRef.current = null;
      const nextQueued = queuedJobsRef.current[0];
      if (nextQueued) {
        const remaining = queuedJobsRef.current.slice(1);
        queuedJobsRef.current = remaining;
        setQueuedJobs(remaining);
        void executeSingleGenRequest({
          reqParams: nextQueued.reqParams,
          rawPrompt: nextQueued.rawPrompt,
          styleIds: nextQueued.selectedStyleIds,
          styleIntensityValue: nextQueued.styleIntensity,
        });
      } else {
        setIsGenerating(false);
      }
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    const payload = buildSingleGenerateRequest();
    if (!payload) return;
    await executeSingleGenRequest(payload);
  };

  const handleEnqueueCurrentJob = () => {
    const payload = buildSingleGenerateRequest();
    if (!payload) return;
    const job: QueuedGenJob = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: payload.rawPrompt.slice(0, 36),
      createdAt: Date.now(),
      reqParams: payload.reqParams,
      rawPrompt: payload.rawPrompt,
      selectedStyleIds: payload.styleIds,
      styleIntensity: payload.styleIntensityValue,
    };
    setQueuedJobs((prev) => {
      const next = [...prev, job];
      queuedJobsRef.current = next;
      return next;
    });
    onNotify?.('Added render job to queue');
  };

  const handleCancelQueuedJob = useCallback((jobId: string) => {
    setQueuedJobs((prev) => {
      const next = prev.filter((j) => j.id !== jobId);
      queuedJobsRef.current = next;
      return next;
    });
  }, []);

  const handleCancelGeneration = () => {
    if (queuedJobsRef.current.length > 0) {
      queuedJobsRef.current = [];
      setQueuedJobs([]);
    }
    abortRef.current?.abort();
  };

  const batchSummary = summarizeBatchQueue(batchQueue);

  const handleStartBatchProcess = async () => {
    if (isGenerating || isRunningBatch) return;
    if (!prompt.trim()) {
      setGenError('Enter an edit prompt (e.g. click "Remove Watermark") before running the batch.');
      return;
    }
    if (batchQueue.length === 0) {
      setGenError('Add two or more images or choose a folder to run Batch Image Processing.');
      return;
    }

    const hasPendingOrError = batchQueue.some(
      (item) => item.status === 'pending' || item.status === 'error'
    );
    const itemsToProcess = hasPendingOrError
      ? batchQueue
      : resetAllBatchItemsToPending(batchQueue);

    if (!hasPendingOrError) {
      setBatchQueue(itemsToProcess);
    }

    setGenError(null);
    setIsRunningBatch(true);
    setBatchProgressText('Starting batch processing...');

    const controller = new AbortController();
    batchAbortRef.current = controller;

    const effectivePrompt = compiledPrompt || prompt.trim();
    const effectiveNegative = compiledNegativePrompt || negativePrompt.trim();

    try {
      const result = await runBatchImageProcessing({
        items: itemsToProcess,
        signal: controller.signal,
        onStatus: setBatchProgressText,
        onUpdateItems: (updater) => setBatchQueue((prev) => updater(prev)),
        onItemSuccess: (artifact) => {
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        },
        processItem: async (item, itemIndex, signal) => {
          const resolvedSourceDataUrl = item.sourceDataUrl.startsWith('data:')
            ? item.sourceDataUrl
            : await ensureImageDataUrlInBrowser(item.sourceDataUrl, 4096);
          const resolvedExtraRefs =
            extraReferences.length > 0
              ? await Promise.all(
                  extraReferences.map(async (ref) => ({
                    ...ref,
                    dataUrl: ref.dataUrl.startsWith('data:')
                      ? ref.dataUrl
                      : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
                  }))
                )
              : undefined;
          const reqParams = buildBatchItemRequestParams({
            item: { ...item, sourceDataUrl: resolvedSourceDataUrl },
            prompt: effectivePrompt,
            negativePrompt: effectiveNegative,
            fallbackWidth: width,
            fallbackHeight: height,
            batchResolutionMode,
            steps,
            cfgScale,
            sampler,
            scheduler,
            baseSeed: seed,
            itemIndex,
            denoisingStrength,
            isOnlineBackend,
            geminiImageSize: settings.geminiImageSize,
            extraReferences: resolvedExtraRefs,
          });

          const outputs = await generateImagesWithLocalBackend(settings, reqParams, {
            signal,
            comfyCapabilities,
          });
          if (!outputs[0]) {
            throw new Error(`No image returned for ${item.filename}`);
          }
          return {
            ...outputs[0],
            rawPrompt: prompt.trim(),
            appliedStyleIds: selectedStyleIds.length > 0 ? [...selectedStyleIds] : undefined,
            appliedStyleIntensity: selectedStyleIds.length > 0 ? styleIntensity : undefined,
          };
        },
      });

      if (result.cancelled) {
        setGenError(
          `Batch paused after ${result.processedCount} processed image${result.processedCount === 1 ? '' : 's'}.`
        );
      } else if (result.failedCount > 0) {
        onNotify?.(
          `Batch finished: ${result.processedCount} processed, ${result.failedCount} failed (click Retry Failed)`
        );
      } else {
        onNotify?.(
          `Batch complete: ${result.processedCount} image${result.processedCount === 1 ? '' : 's'} processed`
        );
      }
    } catch (err: any) {
      setGenError(err?.message || 'Batch image processing failed.');
    } finally {
      batchAbortRef.current = null;
      setIsRunningBatch(false);
      setBatchProgressText('');
    }
  };

  const handleCancelBatch = () => {
    batchAbortRef.current?.abort();
  };

  const handleRetryFailedBatch = () => {
    setBatchQueue((prev) => retryFailedBatchItems(prev));
    setGenError(null);
  };

  const handleClearCompletedBatch = () => {
    setBatchQueue((prev) => clearCompletedBatchItems(prev));
  };

  const handleExportBatchZip = async () => {
    const doneItems = batchQueue.filter((item) => item.status === 'done' && item.outputArtifact);
    if (doneItems.length === 0 || isExportingBatchZip) return;
    setIsExportingBatchZip(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < doneItems.length; i++) {
        const entry = doneItems[i];
        const artifact = entry.outputArtifact!;
        const resp = await fetch(artifact.dataUrl);
        const blob = await resp.blob();
        const filename = buildBatchOutputFilename(
          entry.filename,
          i,
          activeQuickEditPreset?.label || 'batch'
        );
        zip.file(filename, blob);
      }
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `batch-processed-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} batch-processed PNGs as ZIP`);
    } catch {
      setGenError('Failed to package batch outputs into ZIP.');
    } finally {
      setIsExportingBatchZip(false);
    }
  };

  const workflowSummary = summarizeWorkflowItems(wfItems);

  const compileWorkflowBrief = async (
    briefText: string,
    modeOverride?: AiWorkflowConsistencyMode
  ) => {
    const cleanText = briefText.trim();
    if (!cleanText || wfIsPlanning || wfIsRunning) return;
    setWfIsPlanning(true);
    setWfError(null);
    setWfPlanningStatus('Compiling workflow stages...');
    try {
      const effectiveConsistency = modeOverride ?? wfConsistencyMode;
      const nextPlan = await planGalleryWorkflowWithLlm(llmSettings, cleanText, {
        consistencyMode: effectiveConsistency,
        hasReferenceImage: Boolean(wfReferenceDataUrl),
        onStatus: setWfPlanningStatus,
      });
      setWfConsistencyMode(nextPlan.consistencyMode);
      setWfPlan(nextPlan);
      setWfAnchorOutputDataUrl('');
      setWfItems(expandWorkflowPlanToItems(nextPlan));
      onNotify?.(
        `Compiled ${nextPlan.totalTargetImages}-image workflow across ${nextPlan.stages.length} stages`
      );
    } catch (err: any) {
      setWfError(err?.message || 'Failed to compile workflow brief.');
    } finally {
      setWfIsPlanning(false);
      setWfPlanningStatus('');
    }
  };

  const handleApplyWorkflowTemplate = (tpl: AiWorkflowTemplate) => {
    setWfBriefPrompt(tpl.prompt);
    setWfConsistencyMode(tpl.consistencyMode);
    void compileWorkflowBrief(tpl.prompt, tpl.consistencyMode);
  };

  const buildCompiledScriptWorkflow = () => {
    const parsed = parsePromptScript(wfScriptText, {
      prefix: wfScriptPrefix,
      suffix: wfScriptSuffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: wfScriptRatio,
      operation: wfConsistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    if (parsed.steps.length === 0) {
      setWfError('Add at least one prompt to your list before running.');
      return null;
    }
    return {
      parsed,
      ...compilePromptScriptToWorkflow(
        parsed,
        wfConsistencyMode,
        wfPlan?.plannerSource.startsWith('Prompt Script') ? wfItems : undefined
      ),
    };
  };

  const handleLoadScriptQueue = () => {
    if (wfIsRunning) return;
    setWfError(null);
    const compiled = buildCompiledScriptWorkflow();
    if (!compiled) return;
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    onNotify?.(
      `Loaded ${compiled.items.length} script slot${compiled.items.length === 1 ? '' : 's'} into workflow queue.`
    );
  };

  const handleRunPromptScript = () => {
    if (wfIsRunning) return;
    setWfError(null);
    const compiled = buildCompiledScriptWorkflow();
    if (!compiled) return;
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    void executeWorkflowQueue(compiled.items, compiled.plan);
  };

  const handleApplyScriptTemplate = (tpl: PromptScriptTemplate) => {
    setWfScriptText(tpl.script);
    setWfScriptPrefix(tpl.prefix);
    setWfScriptSuffix(tpl.suffix);
    setWfScriptRatio(tpl.aspectRatio);
    setWfConsistencyMode(tpl.consistencyMode);
    setWfError(null);
    const parsed = parsePromptScript(tpl.script, {
      prefix: tpl.prefix,
      suffix: tpl.suffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: tpl.aspectRatio,
      operation: tpl.consistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    const compiled = compilePromptScriptToWorkflow(parsed, tpl.consistencyMode);
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    setWfAnchorOutputDataUrl('');
    onNotify?.(`Loaded "${tpl.label}" script (${compiled.items.length} images).`);
  };

  const handleSavePromptScript = (name: string) => {
    const cleanName = name.trim().slice(0, 64);
    if (!cleanName || !wfScriptText.trim()) return;
    const entry: SavedPromptScript = {
      id: `ps_${Date.now().toString(36)}`,
      name: cleanName,
      script: wfScriptText,
      prefix: wfScriptPrefix,
      suffix: wfScriptSuffix,
      negativePrompt: wfScriptNeg,
      aspectRatio: wfScriptRatio,
      consistencyMode: wfConsistencyMode,
      updatedAt: Date.now(),
    };
    const next = [entry, ...wfSavedScripts.filter((s) => s.name !== cleanName)].slice(
      0,
      MAX_SAVED_PROMPT_SCRIPTS
    );
    setWfSavedScripts(next);
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenPromptScripts, next, 0);
    onNotify?.(`Saved prompt script "${cleanName}".`);
  };

  const handleLoadSavedPromptScript = (saved: SavedPromptScript) => {
    setWfScriptText(saved.script);
    setWfScriptPrefix(saved.prefix);
    setWfScriptSuffix(saved.suffix);
    setWfScriptNeg(saved.negativePrompt);
    setWfScriptRatio(saved.aspectRatio);
    setWfConsistencyMode(saved.consistencyMode);
    setWfError(null);
    const parsed = parsePromptScript(saved.script, {
      prefix: saved.prefix,
      suffix: saved.suffix,
      negativePrompt: saved.negativePrompt,
      aspectRatio: saved.aspectRatio,
      operation: saved.consistencyMode === 'reference-edit' ? 'edit' : 'generate',
    });
    const compiled = compilePromptScriptToWorkflow(parsed, saved.consistencyMode);
    setWfPlan(compiled.plan);
    setWfItems(compiled.items);
    onNotify?.(`Loaded saved script "${saved.name}" (${compiled.items.length} images).`);
  };

  const handleDeleteSavedPromptScript = (id: string) => {
    const next = wfSavedScripts.filter((s) => s.id !== id);
    setWfSavedScripts(next);
    saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenPromptScripts, next, 0);
  };

  const handleUpdateWorkflowStage = (stageId: string, patch: Partial<AiWorkflowStage>) => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const nextStages = prev.stages.map((st) => (st.id === stageId ? { ...st, ...patch } : st));
      const nextTotal = nextStages.reduce((sum, st) => sum + st.count, 0);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextTotal,
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleAddWorkflowStage = () => {
    setWfPlan((prev) => {
      if (!prev) return prev;
      const idx = prev.stages.length + 1;
      const newStage: AiWorkflowStage = {
        id: `wf-stage-custom-${Date.now().toString(36)}`,
        title: `Custom Stage ${idx}`,
        folderSlug: `${String(idx).padStart(2, '0')}-custom-stage-${idx}`,
        count: 5,
        operation: wfConsistencyMode === 'reference-edit' ? 'edit' : 'generate',
        promptTemplate: `${prev.subjectAnchor}, additional curated angle and moody studio lighting`,
        negativePrompt: 'lowres, deformed, blurry, watermark, text',
        aspectRatio: prev.stages[0]?.aspectRatio || '3:4',
        variationHints: [
          'clean three-quarter camera angle',
          'dramatic soft rim illumination',
          'editorial candid pose',
          'close detail portrait study',
          'balanced daylight backdrop',
        ],
      };
      const nextStages = [...prev.stages, newStage];
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handleRemoveWorkflowStage = (stageId: string) => {
    setWfPlan((prev) => {
      if (!prev || prev.stages.length <= 1) return prev;
      const nextStages = prev.stages.filter((st) => st.id !== stageId);
      const nextPlan: AiGalleryWorkflowPlan = {
        ...prev,
        stages: nextStages,
        totalTargetImages: nextStages.reduce((sum, st) => sum + st.count, 0),
      };
      setWfItems((prevItems) => expandWorkflowPlanToItems(nextPlan, prevItems));
      return nextPlan;
    });
  };

  const handlePasteWorkflowRefFromClipboard = async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const clipItem of items) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                setWfReferenceDataUrl(reader.result);
                onNotify?.('Pasted reference photo into AI Workflow');
              }
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      }
      setWfError('No image found in clipboard. Copy an image or drag a file.');
    } catch {
      setWfError('Clipboard image read blocked by browser permissions. Use Upload instead.');
    }
  };

  const executeWorkflowQueue = async (
    targetList?: AiWorkflowStepItem[],
    planOverride?: AiGalleryWorkflowPlan
  ) => {
    const activePlan = planOverride ?? wfPlan;
    if (wfIsRunning || isGenerating || isRunningBatch || !activePlan) return;
    const effectiveMode = planOverride ? planOverride.consistencyMode : wfConsistencyMode;
    if (effectiveMode === 'reference-edit' && !wfReferenceDataUrl) {
      setWfError('Upload or paste a Reference Photo for AI Edit workflow mode.');
      return;
    }

    const baseList = targetList
      ? targetList
      : wfItems.some((it) => it.status === 'pending' || it.status === 'error')
        ? wfItems
        : wfItems.map((it) => ({
            ...it,
            status: 'pending' as const,
            error: undefined,
            outputArtifact: undefined,
          }));

    if (!targetList && baseList !== wfItems) {
      setWfItems(baseList);
      setWfAnchorOutputDataUrl('');
    }

    const queue = baseList.filter((it) => it.status === 'pending' || it.status === 'error');
    if (queue.length === 0) return;

    setWfError(null);
    setWfIsRunning(true);
    setWfProgressText(`Starting automated workflow (${queue.length} shots)...`);

    const controller = new AbortController();
    workflowAbortRef.current = controller;

    let liveAnchorUrl =
      wfAnchorOutputDataUrl ||
      baseList.find((it) => it.index === 0 && it.status === 'done' && it.outputArtifact)
        ?.outputArtifact?.dataUrl ||
      '';

    let okCount = 0;
    let errCount = 0;

    try {
      const resolvedWfRefDataUrl = wfReferenceDataUrl
        ? wfReferenceDataUrl.startsWith('data:')
          ? wfReferenceDataUrl
          : await ensureImageDataUrlInBrowser(wfReferenceDataUrl, 4096)
        : undefined;
      if (liveAnchorUrl && !liveAnchorUrl.startsWith('data:')) {
        liveAnchorUrl = await ensureImageDataUrlInBrowser(liveAnchorUrl, 4096);
      }
      const resolvedExtraRefs =
        extraReferences.length > 0
          ? await Promise.all(
              extraReferences.map(async (ref) => ({
                ...ref,
                dataUrl: ref.dataUrl.startsWith('data:')
                  ? ref.dataUrl
                  : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
              }))
            )
          : undefined;

      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        if (controller.signal.aborted) break;
        const slot = queue[qIdx];
        setWfProgressText(
          `Rendering #${slot.globalNumber} of ${activePlan.totalTargetImages}: ${slot.stageTitle}`
        );

        setWfItems((prev) =>
          prev.map((entry) =>
            entry.id === slot.id
              ? { ...entry, status: 'processing', error: undefined, startedAt: Date.now() }
              : entry
          )
        );

        try {
          const reqParams = buildWorkflowStepRequestParams({
            item: slot,
            consistencyMode: effectiveMode,
            referenceImageDataUrl: resolvedWfRefDataUrl,
            anchorOutputDataUrl: liveAnchorUrl || undefined,
            extraReferences: resolvedExtraRefs,
            settings,
            steps,
            cfgScale,
            sampler,
            scheduler,
            denoisingStrength,
            baseSeed: seed,
          });

          const results = await generateImagesWithLocalBackend(settings, reqParams, {
            signal: controller.signal,
            comfyCapabilities,
            onStatus: (statusMsg) => {
              setWfProgressText(
                `#${slot.globalNumber}/${activePlan.totalTargetImages}: ${statusMsg}`
              );
            },
          });
          if (!results[0]) {
            throw new Error(`No output returned for #${slot.globalNumber}`);
          }

          const artifact: GeneratedImageArtifact = {
            ...results[0],
            rawPrompt: slot.prompt,
          };

          if (slot.index === 0 && !liveAnchorUrl) {
            liveAnchorUrl = artifact.dataUrl;
            setWfAnchorOutputDataUrl(artifact.dataUrl);
          }

          okCount += 1;
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'done',
                    error: undefined,
                    outputArtifact: artifact,
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        } catch (err: any) {
          if (err?.name === 'AbortError' || controller.signal.aborted) {
            setWfItems((prev) =>
              prev.map((entry) =>
                entry.id === slot.id
                  ? { ...entry, status: 'pending', error: undefined, startedAt: undefined }
                  : entry
              )
            );
            break;
          }
          errCount += 1;
          const errMessage = err?.message || 'Generation failed';
          setWfItems((prev) =>
            prev.map((entry) =>
              entry.id === slot.id
                ? {
                    ...entry,
                    status: 'error',
                    error: errMessage,
                    finishedAt: Date.now(),
                  }
                : entry
            )
          );
          if (
            /could not reach|connection refused|failed to fetch|networkerror|lost connection/i.test(
              errMessage
            )
          ) {
            setWfError(`${errMessage} Paused remaining workflow shots so you can reconnect first.`);
            break;
          }
        }
      }

      if (controller.signal.aborted) {
        onNotify?.(`Workflow paused (${okCount} generated this run)`);
      } else if (errCount > 0) {
        onNotify?.(`Workflow complete: ${okCount} done, ${errCount} failed`);
      } else {
        onNotify?.(`Workflow gallery complete: ${okCount} images generated`);
      }
    } finally {
      workflowAbortRef.current = null;
      setWfIsRunning(false);
      setWfProgressText('');
    }
  };

  const handleRunSingleWorkflowItem = (slot: AiWorkflowStepItem) => {
    void executeWorkflowQueue([{ ...slot, status: 'pending', error: undefined }]);
  };

  const handleStopWorkflow = () => {
    workflowAbortRef.current?.abort();
  };

  const handleResetWorkflowQueue = () => {
    setWfAnchorOutputDataUrl('');
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => ({
        ...it,
        status: 'pending',
        error: undefined,
        outputArtifact: undefined,
        startedAt: undefined,
        finishedAt: undefined,
      }))
    );
  };

  const handleRetryFailedWorkflow = () => {
    setWfError(null);
    setWfItems((prev) =>
      prev.map((it) => (it.status === 'error' ? { ...it, status: 'pending', error: undefined } : it))
    );
  };

  const handleExportWorkflowZip = async () => {
    const doneItems = wfItems.filter((it) => it.status === 'done' && it.outputArtifact);
    if (doneItems.length === 0 || wfIsExportingZip || !wfPlan) return;
    setWfIsExportingZip(true);
    try {
      const zip = new JSZip();
      for (const entry of doneItems) {
        const resp = await fetch(entry.outputArtifact!.dataUrl);
        const blob = await resp.blob();
        zip.file(entry.zipPath, blob);
      }
      zip.file(
        'workflow-manifest.json',
        JSON.stringify(
          {
            galleryTitle: wfPlan.galleryTitle,
            briefPrompt: wfPlan.briefPrompt,
            subjectAnchor: wfPlan.subjectAnchor,
            consistencyMode: wfConsistencyMode,
            exportedCount: doneItems.length,
            stages: wfPlan.stages.map((st) => ({
              title: st.title,
              count: st.count,
              operation: st.operation,
              aspectRatio: st.aspectRatio,
              promptTemplate: st.promptTemplate,
            })),
          },
          null,
          2
        )
      );
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `workflow-gallery-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} workflow images into stage folders (.ZIP)`);
    } catch {
      setWfError('Failed to export workflow gallery ZIP.');
    } finally {
      setWfIsExportingZip(false);
    }
  };

  const handleDownloadSingle = async (
    artifact: GeneratedImageArtifact,
    overrideFilename?: string
  ) => {
    try {
      const resp = await fetch(artifact.dataUrl);
      const blob = await resp.blob();
      const slug = artifact.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      triggerBlobDownload(
        blob,
        overrideFilename || `${slug || 'generated'}-${artifact.seed}.png`
      );
    } catch {
      setGenError('Could not prepare PNG file for download.');
    }
  };

  const handleExportSessionZip = async () => {
    if (history.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < history.length; i++) {
        const item = history[i];
        const resp = await fetch(item.dataUrl);
        const blob = await resp.blob();
        const slug = item.prompt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 28);
        zip.file(`${String(i + 1).padStart(2, '0')}-${slug || 'image'}-${item.seed}.png`, blob);
      }
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `local-ai-renders-${history.length}.zip`);
      onNotify?.(`Exported ${history.length} generated images as ZIP`);
    } catch {
      setGenError('Failed to package generated images into ZIP.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleUseAsImg2Img = (artifact: GeneratedImageArtifact) => {
    setInitImageDataUrl(artifact.dataUrl);
    setMode('img2img');
    autoMatchImageDimensions(artifact.dataUrl);
    onNotify?.('Loaded generated image into AI Edit input');
  };

  const handleReuseParameters = (artifact: GeneratedImageArtifact) => {
    setPrompt(artifact.rawPrompt || artifact.prompt);
    setNegativePrompt(artifact.negativePrompt);
    setSelectedStyleIds(artifact.appliedStyleIds ? [...artifact.appliedStyleIds] : []);
    if (artifact.appliedStyleIntensity) {
      setStyleIntensity(artifact.appliedStyleIntensity);
    }
    setWidth(artifact.width);
    setHeight(artifact.height);
    setSteps(artifact.steps);
    setCfgScale(artifact.cfgScale);
    setSampler(artifact.sampler);
    if (artifact.scheduler) {
      setScheduler(artifact.scheduler);
    }
    setSeed(artifact.seed);
    onNotify?.(`Applied prompt & seed ${artifact.seed}`);
  };

  const handleApplyStarterPrompt = useCallback((starterPrompt: string, starterNegative: string) => {
    setPrompt(starterPrompt);
    setNegativePrompt(starterNegative);
  }, []);

  const handleApplyQuickRecipe = useCallback(
    (recipe: ImageGenQuickRecipe) => {
      setMode(recipe.mode);
      if (recipe.mode === 'img2img') {
        setImg2imgInputMode('single');
        setImg2imgSubMode(recipe.subMode || 'standard');
      }
      setPrompt(recipe.prompt);
      setNegativePrompt(recipe.negativePrompt);
      setWidth(recipe.width);
      setHeight(recipe.height);
      setSelectedStyleIds(recipe.styleIds);
      onNotify?.(`Loaded recipe "${recipe.title}"`);
    },
    [onNotify]
  );

  const handleRestoreHistoryEntry = (entry: PromptHistoryEntry) => {
    setPrompt(entry.prompt);
    setNegativePrompt(entry.negativePrompt);
    setSelectedStyleIds([...entry.styleIds]);
    setStyleIntensity(entry.styleIntensity);
    setSeed(entry.seed);
    setMode(entry.mode);
    setIsHistoryOpen(false);
    onNotify?.('Restored prompt & seed from history');
  };

  const handleToggleUiMode = (nextMode: ImageGenUiMode) => {
    setUiMode(nextMode);
    writeImageGenUiMode(window.localStorage, nextMode);
  };

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setSelectedArtifactId(null);
    if (!initImageDataUrl && extraReferences.length === 0 && batchQueue.length === 0 && !wfReferenceDataUrl) {
      void clearStudioAssetsFromSqlite('imagegen');
    }
  }, [initImageDataUrl, extraReferences.length, batchQueue.length, wfReferenceDataUrl]);

  const supportsSampler =
    settings.backend === 'a1111' ||
    settings.backend === 'comfyui' ||
    settings.backend === 'custom-rest';

  const activeOnlineModelLabel =
    ONLINE_GEMINI_IMAGE_MODELS.find((m) => m.id === settings.model)?.label ||
    settings.model ||
    DEFAULT_ONLINE_GEMINI_IMAGE_MODEL;

  const activeComfyPipeline: ComfyPipelinePreset = settings.comfyPipeline || 'auto';
  const resolvedComfyPipeline =
    activeComfyPipeline === 'qwen-image' ||
    activeComfyPipeline === 'flux-unet' ||
    activeComfyPipeline === 'checkpoint'
      ? activeComfyPipeline
      : activeComfyPipeline === 'custom-json'
        ? 'custom-json'
        : settings.comfyWorkflowTemplate.trim()
          ? 'custom-json'
          : detectComfyPipelineFromModel(settings.model, comfyCapabilities);

  const workflowAnalysis =
    settings.backend === 'comfyui' && settings.comfyWorkflowTemplate.trim()
      ? inspectComfyWorkflow(settings.comfyWorkflowTemplate)
      : null;

  const autoBindConfig: ComfyAutoBindOptions = {
    ...DEFAULT_COMFY_AUTO_BIND,
    ...(settings.comfyAutoBind || {}),
  };

  const activeModelProfile = resolveRecommendedModelSettings({
    backend: settings.backend,
    model: settings.model,
    comfyPipeline: settings.comfyPipeline,
    availableSamplers,
    availableSchedulers,
    comfyCapabilities,
  });

  const quickModelPresets = QUICK_LOCAL_MODEL_SUGGESTIONS.filter((preset) =>
    preset.backends.includes(settings.backend)
  );

  return (
    <section
      aria-label="AI Image Generation Studio"
      className="space-y-5 min-w-0 max-w-full"
    >
      <EngineConnectorPanel
        settings={settings}
        isOnlineBackend={isOnlineBackend}
        onlineConfigured={onlineConfigured}
        activeOnlineModelLabel={activeOnlineModelLabel}
        activeModelProfile={activeModelProfile}
        effectiveTransport={effectiveTransport}
        steps={steps}
        cfgScale={cfgScale}
        uiMode={uiMode}
        isConnectorOpen={isConnectorOpen}
        setIsConnectorOpen={setIsConnectorOpen}
        connectionState={connectionState}
        setConnectionState={setConnectionState}
        isProbing={isProbing}
        discoveredModels={discoveredModels}
        quickModelPresets={quickModelPresets}
        availableSamplers={availableSamplers}
        availableSchedulers={availableSchedulers}
        comfyCapabilities={comfyCapabilities}
        activeComfyPipeline={activeComfyPipeline}
        resolvedComfyPipeline={resolvedComfyPipeline}
        showComfyWorkflowEditor={showComfyWorkflowEditor}
        setShowComfyWorkflowEditor={setShowComfyWorkflowEditor}
        workflowFileInputRef={workflowFileInputRef}
        workflowAnalysis={workflowAnalysis}
        autoBindConfig={autoBindConfig}
        workflowSaveName={workflowSaveName}
        setWorkflowSaveName={setWorkflowSaveName}
        savedWorkflows={savedWorkflows}
        setSavedWorkflows={setSavedWorkflows}
        onOpenSetupDocs={onOpenSetupDocs}
        onNotify={onNotify}
        handleToggleUiMode={handleToggleUiMode}
        handleSelectBackend={handleSelectBackend}
        handleResetEndpointDefaults={handleResetEndpointDefaults}
        handleConnectAndLoadModels={handleConnectAndLoadModels}
        handleWorkflowFileUpload={handleWorkflowFileUpload}
        updateSettings={updateSettings}
        applyModelSelectionWithAutoTuning={applyModelSelectionWithAutoTuning}
        applyRecommendedSettings={applyRecommendedSettings}
      />

      {/* Main Two-Column Image Studio Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Control Rail */}
        <div className="lg:col-span-5 xl:col-span-4 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
          {/* Generation Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap">
              Mode
            </span>
            <div
              role="radiogroup"
              aria-label="Generation Mode"
              className="inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
            >
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-txt2img"
                aria-checked={studioWorkMode === 'single' && mode === 'txt2img'}
                onClick={() => {
                  setStudioWorkMode('single');
                  setMode('txt2img');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'single' && mode === 'txt2img'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Text to Image
              </button>
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-img2img"
                aria-checked={studioWorkMode === 'single' && mode === 'img2img'}
                onClick={() => {
                  setStudioWorkMode('single');
                  setMode('img2img');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'single' && mode === 'img2img'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                AI Edit
              </button>
              <button
                type="button"
                role="radio"
                data-testid="img-gen-mode-workflow"
                aria-checked={studioWorkMode === 'workflow'}
                onClick={() => setStudioWorkMode('workflow')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioWorkMode === 'workflow'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                AI Workflow
              </button>
            </div>
          </div>

          {studioWorkMode === 'workflow' ? (
            <AiWorkflowPanel
              inputMode={wfInputMode}
              onInputModeChange={setWfInputMode}
              promptScriptSlot={
                <PromptScriptPanel
                  scriptText={wfScriptText}
                  onScriptTextChange={setWfScriptText}
                  prefix={wfScriptPrefix}
                  onPrefixChange={setWfScriptPrefix}
                  suffix={wfScriptSuffix}
                  onSuffixChange={setWfScriptSuffix}
                  negativePrompt={wfScriptNeg}
                  onNegativePromptChange={setWfScriptNeg}
                  defaultAspectRatio={wfScriptRatio}
                  onDefaultAspectRatioChange={setWfScriptRatio}
                  savedScripts={wfSavedScripts}
                  onSaveScript={handleSavePromptScript}
                  onLoadSavedScript={handleLoadSavedPromptScript}
                  onDeleteSavedScript={handleDeleteSavedPromptScript}
                  onApplyTemplate={handleApplyScriptTemplate}
                  consistencyMode={wfConsistencyMode}
                  onConsistencyModeChange={setWfConsistencyMode}
                  referenceImageDataUrl={wfReferenceDataUrl}
                  onReferenceImageChange={setWfReferenceDataUrl}
                  onPasteReferenceFromClipboard={() => void handlePasteWorkflowRefFromClipboard()}
                  anchorOutputDataUrl={wfAnchorOutputDataUrl}
                  activeEngineLabel={
                    isOnlineBackend
                      ? activeOnlineModelLabel
                      : settings.model || activeModelProfile.label
                  }
                  comfyWorkflowHint={
                    settings.backend === 'comfyui'
                      ? settings.comfyWorkflowTemplate?.trim()
                        ? 'ComfyUI · Custom JSON'
                        : `ComfyUI · ${settings.comfyPipeline || 'auto'}`
                      : undefined
                  }
                  plan={wfPlan}
                  summary={workflowSummary}
                  isRunningWorkflow={wfIsRunning}
                  workflowProgressText={wfProgressText}
                  workflowError={wfError}
                  onLoadScriptQueue={handleLoadScriptQueue}
                  onRunScript={handleRunPromptScript}
                  onStopWorkflow={handleStopWorkflow}
                  onResetWorkflowQueue={handleResetWorkflowQueue}
                  onRetryFailedWorkflow={handleRetryFailedWorkflow}
                />
              }
              briefPrompt={wfBriefPrompt}
              onBriefPromptChange={setWfBriefPrompt}
              consistencyMode={wfConsistencyMode}
              onConsistencyModeChange={setWfConsistencyMode}
              referenceImageDataUrl={wfReferenceDataUrl}
              onReferenceImageChange={setWfReferenceDataUrl}
              onPasteReferenceFromClipboard={() => void handlePasteWorkflowRefFromClipboard()}
              plan={wfPlan}
              summary={workflowSummary}
              isPlanning={wfIsPlanning}
              planningStatus={wfPlanningStatus}
              isRunningWorkflow={wfIsRunning}
              workflowProgressText={wfProgressText}
              workflowError={wfError}
              activeEngineLabel={
                isOnlineBackend
                  ? activeOnlineModelLabel
                  : settings.model || activeModelProfile.label
              }
              anchorOutputDataUrl={wfAnchorOutputDataUrl}
              onCompileWorkflow={() => void compileWorkflowBrief(wfBriefPrompt)}
              onApplyTemplate={handleApplyWorkflowTemplate}
              onUpdateStage={handleUpdateWorkflowStage}
              onAddStage={handleAddWorkflowStage}
              onRemoveStage={handleRemoveWorkflowStage}
              onRunWorkflow={() => void executeWorkflowQueue()}
              onStopWorkflow={handleStopWorkflow}
              onResetWorkflowQueue={handleResetWorkflowQueue}
              onRetryFailedWorkflow={handleRetryFailedWorkflow}
            />
          ) : (
            <>

          {mode === 'img2img' && (
            <Img2ImgControlsSection
              uiMode={uiMode}
              settings={settings}
              isOnlineBackend={isOnlineBackend}
              resolvedComfyPipeline={resolvedComfyPipeline}
              img2imgInputMode={img2imgInputMode}
              setImg2imgInputMode={setImg2imgInputMode}
              img2imgSubMode={img2imgSubMode}
              setImg2imgSubMode={setImg2imgSubMode}
              initImageDataUrl={initImageDataUrl}
              setInitImageDataUrl={setInitImageDataUrl}
              matchedInputLabel={matchedInputLabel}
              setMatchedInputLabel={setMatchedInputLabel}
              sourceNaturalSize={sourceNaturalSize}
              denoisingStrength={denoisingStrength}
              setDenoisingStrength={setDenoisingStrength}
              setIsAutoTuned={setIsAutoTuned}
              setGenError={setGenError}
              setStageViewMode={setStageViewMode}
              inpaintTool={inpaintTool}
              setInpaintTool={setInpaintTool}
              inpaintBrushSize={inpaintBrushSize}
              setInpaintBrushSize={setInpaintBrushSize}
              inpaintSettings={inpaintSettings}
              setInpaintSettings={setInpaintSettings}
              inpaintMaskStats={inpaintMaskStats}
              outpaintSettings={outpaintSettings}
              setOutpaintSettings={setOutpaintSettings}
              outpaintGeo={outpaintGeo}
              isDragOverImg2Img={isDragOverImg2Img}
              setIsDragOverImg2Img={setIsDragOverImg2Img}
              isDragOverExtraRefs={isDragOverExtraRefs}
              setIsDragOverExtraRefs={setIsDragOverExtraRefs}
              fileInputRef={fileInputRef}
              batchFilesInputRef={batchFilesInputRef}
              batchFolderInputRef={batchFolderInputRef}
              extraRefsFileInputRef={extraRefsFileInputRef}
              batchQueue={batchQueue}
              setBatchQueue={setBatchQueue}
              batchSummary={batchSummary}
              batchResolutionMode={batchResolutionMode}
              setBatchResolutionMode={setBatchResolutionMode}
              isRunningBatch={isRunningBatch}
              isExportingBatchZip={isExportingBatchZip}
              extraReferences={extraReferences}
              setExtraReferences={setExtraReferences}
              quickEditCategory={quickEditCategory}
              setQuickEditCategory={setQuickEditCategory}
              visibleQuickEditPresets={visibleQuickEditPresets}
              activeQuickEditId={activeQuickEditId}
              activeQuickEditPreset={activeQuickEditPreset}
              setSelectedArtifactId={setSelectedArtifactId}
              setCompareMode={setCompareMode}
              handlePasteFromClipboardButton={handlePasteFromClipboardButton}
              readInitImageFile={readInitImageFile}
              readBatchImageFiles={readBatchImageFiles}
              readExtraReferenceFiles={readExtraReferenceFiles}
              handleRetryFailedBatch={handleRetryFailedBatch}
              handleClearCompletedBatch={handleClearCompletedBatch}
              handleExportBatchZip={handleExportBatchZip}
              handleApplyQuickEditPreset={handleApplyQuickEditPreset}
            />
          )}

          <PromptStylesAndDirectorSection
            uiMode={uiMode}
            mode={mode}
            prompt={prompt}
            setPrompt={setPrompt}
            initImageDataUrl={initImageDataUrl}
            isGenerating={isGenerating}
            isHistoryOpen={isHistoryOpen}
            setIsHistoryOpen={setIsHistoryOpen}
            promptHistory={promptHistory}
            handleRestoreHistoryEntry={handleRestoreHistoryEntry}
            handleSurpriseMix={handleSurpriseMix}
            handleGenerate={handleGenerate}
            onOpenChatForPrompt={onOpenChatForPrompt}
            isEnhancingPrompt={isEnhancingPrompt}
            promptAbortRef={promptAbortRef}
            promptEnhanceStatus={promptEnhanceStatus}
            activeChatLlmLabel={activeChatLlmLabel}
            handleRunPromptArchitect={handleRunPromptArchitect}
            promptDirectorError={promptDirectorError}
            promptDirectorNotice={promptDirectorNotice}
            setPromptDirectorNotice={setPromptDirectorNotice}
            hasPromptUndoSnapshot={promptUndoSnapshotRef.current !== null}
            handleUndoPromptEnhancement={handleUndoPromptEnhancement}
            promptVariations={promptVariations}
            setPromptVariations={setPromptVariations}
            applyDirectorSuggestion={applyDirectorSuggestion}
            selectedStyleIds={selectedStyleIds}
            setSelectedStyleIds={setSelectedStyleIds}
            styleSearchQuery={styleSearchQuery}
            setStyleSearchQuery={setStyleSearchQuery}
            activeStyleCategory={activeStyleCategory}
            setActiveStyleCategory={setActiveStyleCategory}
            visibleStylePresets={visibleStylePresets}
            selectedStylePresets={selectedStylePresets}
            handleToggleStyle={handleToggleStyle}
            styleIntensity={styleIntensity}
            setStyleIntensity={setStyleIntensity}
            compiledPrompt={compiledPrompt}
            handleApplyCompiledPromptToBox={handleApplyCompiledPromptToBox}
          />
            </>
          )}

          <SamplingParametersSection
            uiMode={uiMode}
            handleToggleUiMode={handleToggleUiMode}
            settings={settings}
            isOnlineBackend={isOnlineBackend}
            isAutoTuned={isAutoTuned}
            setIsAutoTuned={setIsAutoTuned}
            activeModelProfile={activeModelProfile}
            applyRecommendedSettings={applyRecommendedSettings}
            negativePrompt={negativePrompt}
            setNegativePrompt={setNegativePrompt}
            mode={mode}
            img2imgInputMode={img2imgInputMode}
            img2imgSubMode={img2imgSubMode}
            img2imgResolutionMode={img2imgResolutionMode}
            setImg2imgResolutionMode={setImg2imgResolutionMode}
            batchResolutionMode={batchResolutionMode}
            outpaintGeo={outpaintGeo}
            sourceNaturalSize={sourceNaturalSize}
            initImageDataUrl={initImageDataUrl}
            width={width}
            height={height}
            setWidth={setWidth}
            setHeight={setHeight}
            activeFamousPresetId={activeFamousPresetId}
            setActiveFamousPresetId={setActiveFamousPresetId}
            handleSelectAspectPreset={handleSelectAspectPreset}
            handleSelectFamousAspectPreset={handleSelectFamousAspectPreset}
            handleSwapDimensions={handleSwapDimensions}
            enforceCustomExactPixels={enforceCustomExactPixels}
            setEnforceCustomExactPixels={setEnforceCustomExactPixels}
            steps={steps}
            setSteps={setSteps}
            cfgScale={cfgScale}
            setCfgScale={setCfgScale}
            seed={seed}
            setSeed={setSeed}
            activeArtifact={activeArtifact}
            batchCount={batchCount}
            setBatchCount={setBatchCount}
            supportsSampler={supportsSampler}
            sampler={sampler}
            setSampler={setSampler}
            scheduler={scheduler}
            setScheduler={setScheduler}
            availableSamplers={availableSamplers}
            availableSchedulers={availableSchedulers}
          />

          {/* Error Banner */}
          {genError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{genError}</span>
            </div>
          )}

          {/* Primary Generate / Batch Process / Cancel CTA */}
          <div className="pt-1 space-y-2">
            {isRunningBatch ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleCancelBatch}
                  className="w-full h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Cancel Batch ({Math.min(batchSummary.total, batchSummary.done + batchSummary.error + 1)}/{batchSummary.total})
                  </span>
                </button>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">{batchProgressText || 'Processing batch...'}</span>
                    <span className="font-mono tabular-nums">
                      {batchSummary.completedPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${Math.max(6, batchSummary.completedPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : isGenerating ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelGeneration}
                    className="flex-1 h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    data-testid="img-gen-queue-add-btn"
                    onClick={handleEnqueueCurrentJob}
                    title="Queue another prompt to auto-run next"
                    className="h-10 px-3.5 rounded-xl border border-blue-600/35 bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Queue</span>
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">{genStatus || 'Generating...'}</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(genProgress * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EEEEEC] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${Math.max(8, Math.round(genProgress * 100))}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : uiMode === 'pro' && mode === 'img2img' && img2imgInputMode === 'batch' ? (
              <button
                type="button"
                onClick={() => void handleStartBatchProcess()}
                className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {batchQueue.length === 0
                    ? 'Process Batch Queue'
                    : batchSummary.pending + batchSummary.error > 0
                      ? `Process Batch (${batchSummary.pending + batchSummary.error} Image${batchSummary.pending + batchSummary.error === 1 ? '' : 's'})`
                      : `Re-run Batch (${batchSummary.total} Image${batchSummary.total === 1 ? '' : 's'})`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="img-gen-submit-btn"
                onClick={() => void handleGenerate()}
                className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {mode === 'img2img'
                    ? uiMode === 'pro' && img2imgSubMode === 'inpaint'
                      ? 'Inpaint Masked Area'
                      : uiMode === 'pro' && img2imgSubMode === 'outpaint'
                        ? 'Outpaint Canvas'
                        : 'Apply AI Edit'
                    : uiMode === 'pro' && batchCount > 1
                      ? `Generate ${batchCount} Images`
                      : 'Generate Image'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Right Canvas & Session History OR Automated Workflow Contact Sheet */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
          {studioWorkMode === 'workflow' ? (
            <AiWorkflowOutputStage
              plan={wfPlan}
              items={wfItems}
              summary={workflowSummary}
              isRunningWorkflow={wfIsRunning}
              isExportingZip={wfIsExportingZip}
              anchorOutputDataUrl={wfAnchorOutputDataUrl}
              onRunSingleItem={handleRunSingleWorkflowItem}
              onExportWorkflowZip={() => void handleExportWorkflowZip()}
              onDownloadSingle={(art, filename) => void handleDownloadSingle(art, filename)}
              onUseAsImg2Img={(art) => {
                setStudioWorkMode('single');
                handleUseAsImg2Img(art);
              }}
              onStageInTray={onStageInTray}
              onSendToImageEditor={onSendToImageEditor}
              onSendToGifMaker={onSendToGifMaker}
            />
          ) : (
            <>
              {/* Interactive Inpaint / Outpaint Stage Switcher when editing Single Image (Advanced mode only) */}
              {uiMode === 'pro' &&
                mode === 'img2img' &&
                img2imgInputMode === 'single' &&
                initImageDataUrl &&
                img2imgSubMode !== 'standard' && (
                  <>
                    {history.length > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <div
                          role="tablist"
                          aria-label="Studio Stage View"
                          className="inline-flex p-1 rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] gap-1"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={stageViewMode === 'editor'}
                            onClick={() => setStageViewMode('editor')}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              stageViewMode === 'editor'
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {img2imgSubMode === 'inpaint'
                              ? 'Inpaint Mask Editor'
                              : 'Outpaint Frame Editor'}
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={stageViewMode === 'output'}
                            onClick={() => setStageViewMode('output')}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              stageViewMode === 'output'
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            Generated Result ({history.length})
                          </button>
                        </div>
                      </div>
                    )}

                    {(stageViewMode === 'editor' || !activeArtifact) && (
                      <InpaintOutpaintCanvas
                        ref={inpaintCanvasRef}
                        sourceDataUrl={initImageDataUrl}
                        subMode={img2imgSubMode}
                        tool={inpaintTool}
                        onToolChange={setInpaintTool}
                        brushSize={inpaintBrushSize}
                        onBrushSizeChange={setInpaintBrushSize}
                        invertMask={inpaintSettings.invertMask}
                        onInvertMaskChange={(invert) =>
                          setInpaintSettings((prev) => ({ ...prev, invertMask: invert }))
                        }
                        outpaintSettings={outpaintSettings}
                        onOutpaintPaddingChange={(nextPad) =>
                          setOutpaintSettings((prev) => ({ ...prev, padding: nextPad }))
                        }
                        onNaturalSizeDetected={(sz) => setSourceNaturalSize(sz)}
                        onInpaintMaskChange={(maskUrl, stats) => {
                          setInpaintMaskDataUrl(maskUrl);
                          setInpaintMaskStats(stats);
                        }}
                        onOutpaintCompositeChange={(compositeUrl, maskUrl, geo) => {
                          setOutpaintCompositeDataUrl(compositeUrl);
                          setOutpaintMaskDataUrl(maskUrl);
                          setOutpaintGeo(geo);
                        }}
                      />
                    )}
                  </>
                )}

              {/* Active Canvas Output Stage, Session Filmstrip & Fullscreen Lightbox */}
              <ImageGenOutputStage
                showStage={
                  !(
                    uiMode === 'pro' &&
                    mode === 'img2img' &&
                    img2imgInputMode === 'single' &&
                    initImageDataUrl &&
                    img2imgSubMode !== 'standard' &&
                    (stageViewMode === 'editor' || !activeArtifact)
                  )
                }
                isAdvancedMode={uiMode === 'pro'}
                activeArtifact={activeArtifact}
                history={history}
                compareMode={compareMode}
                onCompareModeChange={setCompareMode}
                onSelectArtifactId={setSelectedArtifactId}
                onApplyStarterPrompt={handleApplyStarterPrompt}
                onApplyRecipe={handleApplyQuickRecipe}
                queuedJobs={queuedJobs}
                onCancelQueuedJob={handleCancelQueuedJob}
                onDownloadSingle={(art) => void handleDownloadSingle(art)}
                onUseAsImg2Img={handleUseAsImg2Img}
                onReuseParameters={handleReuseParameters}
                onStageInTray={onStageInTray}
                onSendToImageEditor={onSendToImageEditor}
                onSendToGifMaker={onSendToGifMaker}
                onSendToGemmaCaptioner={onSendToGemmaCaptioner}
                batchDoneCount={batchSummary.done}
                isExportingBatchZip={isExportingBatchZip}
                isExportingZip={isExportingZip}
                onExportBatchZip={() => void handleExportBatchZip()}
                onExportSessionZip={() => void handleExportSessionZip()}
                onClearHistory={handleClearHistory}
              />
            </>
          )}
        </div>
      </div>
    </section>
  );
};
