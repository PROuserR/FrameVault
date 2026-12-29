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
import { PromptScriptPanel } from '@/components/image-gen/PromptScriptPanel';
import { AiWorkflowOutputStage } from '@/components/image-gen/AiWorkflowOutputStage';
import { FamousAspectPresetPicker } from '@/components/image-gen/FamousAspectPresetPicker';
import { SAMPLE_QWEN_EDIT_COMFY_WORKFLOW } from '@/components/image-gen/sampleQwenWorkflow';
import { EngineConnectorPanel } from '@/components/image-gen/EngineConnectorPanel';
import { Img2ImgControlsSection } from '@/components/image-gen/Img2ImgControlsSection';
import { PromptStylesAndDirectorSection } from '@/components/image-gen/PromptStylesAndDirectorSection';
import { SamplingParametersSection } from '@/components/image-gen/SamplingParametersSection';
import { ImageGenRightStage } from '@/components/image-gen/ImageGenRightStage';
import { ImageGenPrimaryCta } from '@/components/image-gen/ImageGenPrimaryCta';
import { AiMetadataInspectorCard } from '@/components/image-gen/AiMetadataInspectorCard';
import {
  parseAiImageMetadata,
  type ParsedAiImageMetadata,
} from '@/utils/image-gen/aiMetadataParser';
import { useImageGenWorkflow } from '@/components/image-gen/hooks/useImageGenWorkflow';
import { useImageGenEngine } from '@/components/image-gen/hooks/useImageGenEngine';
import { useImageGenBatchAndFiles } from '@/components/image-gen/hooks/useImageGenBatchAndFiles';
import { useImageGenSessionPersistence } from '@/components/image-gen/hooks/useImageGenSessionPersistence';
import { useImageGenPromptDirector } from '@/components/image-gen/hooks/useImageGenPromptDirector';
import { useImageGenPendingDraft } from '@/components/image-gen/hooks/useImageGenPendingDraft';
import { buildSingleGenerateRequestPayload } from '@/utils/image-gen/buildSingleGenRequest';
import type { FamousAspectPreset } from '@/utils/image-gen/famousAspectPresets';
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

  const [onlineConfigured, setOnlineConfigured] = useState<boolean | null>(null);
  const [connectionState, setConnectionState] = useState<{
    status: 'idle' | 'ok' | 'error';
    message: string;
    transport?: 'browser-direct' | 'server-proxy';
  }>({ status: 'idle', message: '' });

  // Generation parameters (seeded from active model's optimal defaults)
  const [studioWorkMode, setStudioWorkMode] = useState<'single' | 'workflow'>('single');
  const [mode, setMode] = useState<ImageGenGenerationMode>('txt2img');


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
  const [isDragOverMetadataStudio, setIsDragOverMetadataStudio] = useState<boolean>(false);
  const metadataDragDepthRef = useRef<number>(0);
  const [inspectedMetadata, setInspectedMetadata] =
    useState<ParsedAiImageMetadata | null>(null);
  const [inspectedImageDataUrl, setInspectedImageDataUrl] = useState<string>('');
  const [isReadingMetadata, setIsReadingMetadata] = useState<boolean>(false);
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
  const {
    wfScriptText,
    setWfScriptText,
    wfScriptPrefix,
    setWfScriptPrefix,
    wfScriptSuffix,
    setWfScriptSuffix,
    wfScriptNeg,
    setWfScriptNeg,
    wfScriptRatio,
    setWfScriptRatio,
    wfSavedScripts,
    setWfSavedScripts,
    wfConsistencyMode,
    setWfConsistencyMode,
    wfReferenceDataUrl,
    setWfReferenceDataUrl,
    wfAnchorOutputDataUrl,
    setWfAnchorOutputDataUrl,
    wfPlan,
    setWfPlan,
    wfItems,
    setWfItems,
    wfIsRunning,
    wfProgressText,
    wfError,
    setWfError,
    wfIsExportingZip,
    workflowSummary,
    handleLoadScriptQueue,
    handleRunPromptScript,
    handleApplyScriptTemplate,
    handleSavePromptScript,
    handleLoadSavedPromptScript,
    handleDeleteSavedPromptScript,
    handlePasteWorkflowRefFromClipboard,
    executeWorkflowQueue,
    handleRunSingleWorkflowItem,
    handleStopWorkflow,
    handleResetWorkflowQueue,
    handleRetryFailedWorkflow,
    handleExportWorkflowZip,
  } = useImageGenWorkflow({
    settings,
    llmSettings,
    comfyCapabilities,
    extraReferences,
    steps,
    cfgScale,
    sampler,
    scheduler,
    denoisingStrength,
    seed,
    width,
    height,
    isGenerating,
    isRunningBatch,
    setHistory,
    setSelectedArtifactId,
    onNotify,
  });

  useEffect(() => {
    if (studioWorkMode === 'workflow') {
      const derivedRatio = mapDimensionsToGeminiAspectRatio(width, height);
      setWfScriptRatio((prevRatio) => (prevRatio !== derivedRatio ? derivedRatio : prevRatio));
      setWfPlan((prevPlan) => {
        if (!prevPlan) return null;
        if (prevPlan.stages.every((st) => st.aspectRatio === derivedRatio)) return prevPlan;
        return {
          ...prevPlan,
          stages: prevPlan.stages.map((st) => ({
            ...st,
            aspectRatio: derivedRatio,
          })),
        };
      });
    }
  }, [width, height, studioWorkMode]);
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

  useImageGenSessionPersistence({
    settings,
    pendingPromptDraft,
    seededInitImage,
    seededBatchImages,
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
    wfBriefPrompt: wfPlan?.briefPrompt || '',
    wfConsistencyMode,
    wfReferenceDataUrl,
    history,
    selectedArtifactId,
    sessionPersistVersion,
    hasHydratedDraftRef,
    resolvePersistableUrl,
    measureDataUrlDimensions,
    setUiMode,
    setPromptHistory,
    setWfSavedScripts,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setActiveQuickEditId,
    setActiveFamousPresetId,
    setWidth,
    setHeight,
    setSteps,
    setCfgScale,
    setSampler,
    setScheduler,
    setSeed,
    setDenoisingStrength,
    setBatchCount,
    setStudioWorkMode,
    setMode,
    setImg2imgSubMode,
    setImg2imgInputMode,
    setInitImageDataUrl,
    setSourceNaturalSize,
    setMatchedInputLabel,
    setWfConsistencyMode,
    setWfReferenceDataUrl,
    setExtraReferences,
    setBatchQueue,
    setHistory,
    setSelectedArtifactId,
  });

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

  useImageGenPendingDraft({
    pendingPromptDraft,
    onClearPendingPromptDraft,
    llmSettings,
    settings,
    comfyCapabilities,
    connectionStatus: connectionState.status,
    wfConsistencyMode,
    wfReferenceDataUrl,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    width,
    height,
    mode,
    steps,
    cfgScale,
    sampler,
    scheduler,
    denoisingStrength,
    initImageDataUrl,
    isGenerating,
    promptUndoSnapshotRef,
    abortRef,
    setStudioWorkMode,
    setWfScriptText,
    setWfScriptPrefix,
    setWfScriptSuffix,
    setWfScriptRatio,
    setWfError,
    setWfReferenceDataUrl,
    setWfConsistencyMode,
    setWfPlan,
    setWfAnchorOutputDataUrl,
    setWfItems,
    executeWorkflowQueue,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setWidth,
    setHeight,
    setInitImageDataUrl,
    setMode,
    setPromptDirectorError,
    setPromptDirectorNotice,
    setGenError,
    setIsGenerating,
    setGenStatus,
    setGenProgress,
    setHistory,
    setSelectedArtifactId,
    setStageViewMode,
    recordPromptHistory: (...args) => recordPromptHistory(...args),
    onNotify,
  });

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

  const {
    isProbing,
    updateSettings,
    applyRecommendedSettings,
    applyModelSelectionWithAutoTuning,
    handleSelectBackend,
    handleConnectAndLoadModels,
    handleResetEndpointDefaults,
    handleSelectAspectPreset,
    handleSelectFamousAspectPreset,
    handleSwapDimensions,
  } = useImageGenEngine({
    settings,
    setSettings,
    comfyCapabilities,
    setComfyCapabilities,
    mode,
    width,
    height,
    setWidth,
    setHeight,
    setSteps,
    setCfgScale,
    setSampler,
    setScheduler,
    setDenoisingStrength,
    setIsAutoTuned,
    setActiveFamousPresetId,
    setImg2imgResolutionMode,
    availableSamplers,
    setAvailableSamplers,
    availableSchedulers,
    setAvailableSchedulers,
    setDiscoveredModels,
    setOnlineConfigured,
    setConnectionState,
    onNotify,
  });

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

  const {
    applyDirectorSuggestion,
    handleRunPromptArchitect,
    handleUndoPromptEnhancement,
  } = useImageGenPromptDirector({
    llmSettings,
    settings,
    activeChatLlmLabel,
    mode,
    img2imgInputMode,
    initImageDataUrl,
    batchQueue,
    extraReferences,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    width,
    height,
    isEnhancingPrompt,
    isGenerating,
    promptAbortRef,
    promptUndoSnapshotRef,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setWidth,
    setHeight,
    setIsEnhancingPrompt,
    setPromptEnhanceStatus,
    setPromptDirectorError,
    setPromptDirectorNotice,
    setPromptVariations,
    onNotify,
  });

  const buildSingleGenerateRequest = (): {
    reqParams: ImageGenRequestParams;
    rawPrompt: string;
    styleIds: string[];
    styleIntensityValue?: ImageGenStyleIntensity;
    isSingleCanvasEdit: boolean;
  } | null => {
    const built = buildSingleGenerateRequestPayload({
      prompt,
      negativePrompt,
      compiledPrompt,
      compiledNegativePrompt,
      selectedStyleIds,
      styleIntensity,
      mode,
      uiMode,
      img2imgInputMode,
      img2imgSubMode,
      img2imgResolutionMode,
      initImageDataUrl,
      inpaintMaskDataUrl,
      outpaintCompositeDataUrl,
      outpaintMaskDataUrl,
      outpaintGeo,
      inpaintSettings,
      outpaintFeather: outpaintSettings.feather,
      sourceNaturalSize,
      width,
      height,
      enforceCustomExactPixels,
      steps,
      cfgScale,
      sampler,
      scheduler,
      defaultScheduler: activeModelProfile.scheduler,
      seed,
      batchCount,
      denoisingStrength,
      extraReferences,
      isOnlineBackend,
      geminiImageSize: settings.geminiImageSize,
    });
    if (built.ok === false) {
      setGenError(built.error);
      if (built.focusEditor) {
        setStageViewMode('editor');
      }
      return null;
    }
    return {
      reqParams: built.reqParams,
      rawPrompt: built.rawPrompt,
      styleIds: built.styleIds,
      styleIntensityValue: built.styleIntensityValue,
      isSingleCanvasEdit: built.isSingleCanvasEdit,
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

  const {
    batchSummary,
    readInitImageFile,
    readBatchImageFiles,
    readExtraReferenceFiles,
    handlePasteFromClipboardButton,
    handleWorkflowFileUpload,
    handleStartBatchProcess,
    handleCancelBatch,
    handleRetryFailedBatch,
    handleClearCompletedBatch,
    handleExportBatchZip,
  } = useImageGenBatchAndFiles({
    settings,
    comfyCapabilities,
    isOnlineBackend,
    mode,
    setMode,
    img2imgInputMode,
    setImg2imgInputMode,
    setInitImageDataUrl,
    extraReferences,
    setExtraReferences,
    batchQueue,
    setBatchQueue,
    batchResolutionMode,
    batchAbortRef,
    isGenerating,
    isRunningBatch,
    setIsRunningBatch,
    setBatchProgressText,
    isExportingBatchZip,
    setIsExportingBatchZip,
    prompt,
    compiledPrompt,
    negativePrompt,
    compiledNegativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditPreset,
    width,
    height,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    setGenError,
    setHistory,
    setSelectedArtifactId,
    setShowComfyWorkflowEditor,
    measureDataUrlDimensions,
    autoMatchImageDimensions,
    updateSettings,
    onNotify,
  });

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

  const inspectAiMetadataFile = useCallback(
    async (file: File) => {
      if (
        !file.type.startsWith('image/') &&
        !/\.(png|jpe?g|webp)$/i.test(file.name)
      ) {
        onNotify?.('Drop a PNG, JPEG, or WebP image to read AI metadata.');
        return;
      }

      setIsReadingMetadata(true);
      setGenError(null);
      try {
        const buffer = await file.arrayBuffer();
        const parsed = await parseAiImageMetadata(
          new Uint8Array(buffer),
          file.name
        );

        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        });

        setInspectedMetadata(parsed);
        setInspectedImageDataUrl(dataUrl);

        if (parsed.hasAiMetadata) {
          onNotify?.(`Extracted ${parsed.sourceLabel} metadata from "${file.name}".`);
        } else {
          onNotify?.(`No AI generation metadata found in "${file.name}".`);
        }
      } catch {
        setGenError('Could not read metadata from the dropped image file.');
      } finally {
        setIsReadingMetadata(false);
      }
    },
    [onNotify]
  );

  const applyMetadataToStudio = useCallback(
    (
      meta: ParsedAiImageMetadata,
      options: { applyPrompt: boolean; applyParams: boolean }
    ) => {
      setGenError(null);
      setStudioWorkMode('single');

      if (options.applyPrompt) {
        if (meta.prompt) {
          setPrompt(meta.prompt);
        }
        if (meta.negativePrompt !== undefined) {
          setNegativePrompt(meta.negativePrompt);
        }
        setSelectedStyleIds([]);
        setActiveQuickEditId(null);
      }

      if (options.applyParams) {
        if (meta.width && meta.height) {
          setWidth(clampDimension(meta.width));
          setHeight(clampDimension(meta.height));
          setActiveFamousPresetId(null);
        }
        if (meta.steps !== undefined && Number.isFinite(meta.steps)) {
          setSteps(Math.max(1, Math.min(150, Math.round(meta.steps))));
        }
        if (meta.cfgScale !== undefined && Number.isFinite(meta.cfgScale)) {
          setCfgScale(Math.max(0, Math.min(30, Number(meta.cfgScale))));
        }
        if (meta.seed !== undefined && Number.isFinite(meta.seed)) {
          setSeed(Math.trunc(meta.seed));
        }
        if (
          meta.denoisingStrength !== undefined &&
          Number.isFinite(meta.denoisingStrength)
        ) {
          setDenoisingStrength(
            Math.max(0.05, Math.min(1, Number(meta.denoisingStrength)))
          );
        }
        if (meta.sampler) {
          const nextSampler = meta.sampler.trim();
          if (nextSampler) {
            setAvailableSamplers((prev) =>
              prev.includes(nextSampler) ? prev : [nextSampler, ...prev]
            );
            setSampler(nextSampler);
          }
        }
        if (meta.scheduler) {
          const nextScheduler = meta.scheduler.trim();
          if (nextScheduler) {
            setAvailableSchedulers((prev) =>
              prev.includes(nextScheduler) ? prev : [nextScheduler, ...prev]
            );
            setScheduler(nextScheduler);
          }
        }
        setIsAutoTuned(false);
      }

      if (options.applyPrompt && options.applyParams) {
        onNotify?.(
          `Applied prompt and generation settings from "${meta.filename}".`
        );
      } else if (options.applyPrompt) {
        onNotify?.(`Applied prompt from "${meta.filename}".`);
      } else if (options.applyParams) {
        onNotify?.(`Copied generation settings from "${meta.filename}".`);
      }
    },
    [onNotify]
  );

  const handleUseInspectedInAiEdit = useCallback(() => {
    if (!inspectedImageDataUrl || !inspectedMetadata) return;
    setStudioWorkMode('single');
    setMode('img2img');
    setImg2imgInputMode('single');
    setInitImageDataUrl(inspectedImageDataUrl);
    autoMatchImageDimensions(inspectedImageDataUrl);
    onNotify?.(`Loaded "${inspectedMetadata.filename}" into AI Edit.`);
  }, [inspectedImageDataUrl, inspectedMetadata, autoMatchImageDimensions, onNotify]);

  const handleLoadComfyWorkflowFromMetadata = useCallback(() => {
    if (!inspectedMetadata) return;
    const graphJson =
      inspectedMetadata.comfyPromptJson || inspectedMetadata.comfyWorkflowJson;
    if (!graphJson) return;

    updateSettings({
      ...settings,
      backend: 'comfyui',
      comfyPipeline: 'custom-json',
      comfyWorkflowTemplate: graphJson,
    });
    setShowComfyWorkflowEditor(true);
    setIsConnectorOpen(true);
    applyMetadataToStudio(inspectedMetadata, {
      applyPrompt: true,
      applyParams: true,
    });
    onNotify?.(
      `Loaded ComfyUI API graph & settings from "${inspectedMetadata.filename}".`
    );
  }, [inspectedMetadata, settings, updateSettings, applyMetadataToStudio, onNotify]);

  const handleStudioMetadataDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    metadataDragDepthRef.current += 1;
    setIsDragOverMetadataStudio(true);
  };

  const handleStudioMetadataDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverMetadataStudio) {
      setIsDragOverMetadataStudio(true);
    }
  };

  const handleStudioMetadataDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    metadataDragDepthRef.current = Math.max(0, metadataDragDepthRef.current - 1);
    if (metadataDragDepthRef.current === 0) {
      setIsDragOverMetadataStudio(false);
    }
  };

  const handleStudioMetadataDrop = (e: React.DragEvent<HTMLElement>) => {
    metadataDragDepthRef.current = 0;
    setIsDragOverMetadataStudio(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    e.preventDefault();
    void inspectAiMetadataFile(file);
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
      data-testid="ai-gen-studio-root"
      onDragEnter={handleStudioMetadataDragEnter}
      onDragOver={handleStudioMetadataDragOver}
      onDragLeave={handleStudioMetadataDragLeave}
      onDrop={handleStudioMetadataDrop}
      className={`space-y-5 min-w-0 max-w-full transition-shadow ${
        isDragOverMetadataStudio ? 'ring-2 ring-blue-600/35 rounded-2xl' : ''
      }`}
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

      <AiMetadataInspectorCard
        inspectedMeta={inspectedMetadata}
        previewDataUrl={inspectedImageDataUrl}
        isReading={isReadingMetadata}
        isStudioDragOver={isDragOverMetadataStudio}
        onSelectFile={(file) => void inspectAiMetadataFile(file)}
        onApplyAll={() =>
          inspectedMetadata &&
          applyMetadataToStudio(inspectedMetadata, {
            applyPrompt: true,
            applyParams: true,
          })
        }
        onApplyPromptOnly={() =>
          inspectedMetadata &&
          applyMetadataToStudio(inspectedMetadata, {
            applyPrompt: true,
            applyParams: false,
          })
        }
        onApplySettingsOnly={() =>
          inspectedMetadata &&
          applyMetadataToStudio(inspectedMetadata, {
            applyPrompt: false,
            applyParams: true,
          })
        }
        onUseInAiEdit={handleUseInspectedInAiEdit}
        onLoadComfyWorkflow={
          inspectedMetadata?.comfyPromptJson || inspectedMetadata?.comfyWorkflowJson
            ? handleLoadComfyWorkflowFromMetadata
            : undefined
        }
        onClear={() => {
          setInspectedMetadata(null);
          setInspectedImageDataUrl('');
        }}
        onNotify={onNotify}
      />

      {/* Main Two-Column Image Studio Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Control Rail */}
        <div className="lg:col-span-5 xl:col-span-4 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
          {/* Generation Mode Switch */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap">
              Mode
            </span>
            <div
              role="radiogroup"
              aria-label="Generation Mode"
              className="fv-mobile-rail w-full sm:w-auto grid grid-cols-3 sm:inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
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
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          {studioWorkMode !== 'workflow' && (
            <ImageGenPrimaryCta
              genError={genError}
              isRunningBatch={isRunningBatch}
              isGenerating={isGenerating}
              batchProgressText={batchProgressText}
              batchSummary={batchSummary}
              batchQueueLength={batchQueue.length}
              genStatus={genStatus}
              genProgress={genProgress}
              uiMode={uiMode}
              mode={mode}
              img2imgInputMode={img2imgInputMode}
              img2imgSubMode={img2imgSubMode}
              batchCount={batchCount}
              onCancelBatch={handleCancelBatch}
              onCancelGeneration={handleCancelGeneration}
              onEnqueueCurrentJob={handleEnqueueCurrentJob}
              onStartBatchProcess={() => void handleStartBatchProcess()}
              onGenerate={() => void handleGenerate()}
            />
          )}
        </div>

        <ImageGenRightStage
          studioWorkMode={studioWorkMode}
          setStudioWorkMode={setStudioWorkMode}
          wfPlan={wfPlan}
          wfItems={wfItems}
          workflowSummary={workflowSummary}
          wfIsRunning={wfIsRunning}
          wfIsExportingZip={wfIsExportingZip}
          wfAnchorOutputDataUrl={wfAnchorOutputDataUrl}
          handleRunSingleWorkflowItem={handleRunSingleWorkflowItem}
          handleExportWorkflowZip={handleExportWorkflowZip}
          handleDownloadSingle={handleDownloadSingle}
          handleUseAsImg2Img={handleUseAsImg2Img}
          onStageInTray={onStageInTray}
          onSendToImageEditor={onSendToImageEditor}
          onSendToGifMaker={onSendToGifMaker}
          onSendToGemmaCaptioner={onSendToGemmaCaptioner}
          uiMode={uiMode}
          mode={mode}
          img2imgInputMode={img2imgInputMode}
          img2imgSubMode={img2imgSubMode}
          initImageDataUrl={initImageDataUrl}
          history={history}
          stageViewMode={stageViewMode}
          setStageViewMode={setStageViewMode}
          inpaintCanvasRef={inpaintCanvasRef}
          inpaintTool={inpaintTool}
          setInpaintTool={setInpaintTool}
          inpaintBrushSize={inpaintBrushSize}
          setInpaintBrushSize={setInpaintBrushSize}
          inpaintSettings={inpaintSettings}
          setInpaintSettings={setInpaintSettings}
          outpaintSettings={outpaintSettings}
          setOutpaintSettings={setOutpaintSettings}
          setSourceNaturalSize={setSourceNaturalSize}
          setInpaintMaskDataUrl={setInpaintMaskDataUrl}
          setInpaintMaskStats={setInpaintMaskStats}
          setOutpaintCompositeDataUrl={setOutpaintCompositeDataUrl}
          setOutpaintMaskDataUrl={setOutpaintMaskDataUrl}
          setOutpaintGeo={setOutpaintGeo}
          activeArtifact={activeArtifact}
          compareMode={compareMode}
          setCompareMode={setCompareMode}
          setSelectedArtifactId={setSelectedArtifactId}
          handleApplyStarterPrompt={handleApplyStarterPrompt}
          handleApplyQuickRecipe={handleApplyQuickRecipe}
          queuedJobs={queuedJobs}
          handleCancelQueuedJob={handleCancelQueuedJob}
          handleReuseParameters={handleReuseParameters}
          batchDoneCount={batchSummary.done}
          isExportingBatchZip={isExportingBatchZip}
          isExportingZip={isExportingZip}
          handleExportBatchZip={handleExportBatchZip}
          handleExportSessionZip={handleExportSessionZip}
          handleClearHistory={handleClearHistory}
        />
      </div>
    </section>
  );
};
