'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DEFAULT_SCHEDULERS_BY_BACKEND,
  type DiscoveredImageGenModel,
  type GeneratedImageArtifact,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  isOnlineImageGenBackend,
  mapDimensionsToGeminiAspectRatio,
  ONLINE_GEMINI_IMAGE_MODELS,
} from '@/utils/image-gen/localImageGenConfig';
import {
  buildQuickEditPresetPromptUpdate,
  type ComfyPipelinePreset,
  type ComfyServerCapabilities,
  detectComfyPipelineFromModel,
  filterQuickEditPresets,
  QUICK_EDIT_PRESETS,
  type QuickEditCategory,
  type QuickEditPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  filterImageGenStyles,
  getSelectedStylePresets,
  type ImageGenStyleCategory,
  type ImageGenStyleIntensity,
  MAX_ACTIVE_IMAGE_STYLES,
  rollSurprisePromptAndStyles,
  toggleStyleSelection,
} from '@/utils/image-gen/imageGenStyles';
import { getActiveEngineDisplayName } from '@/utils/assistant/customLlmConfig';
import { useAiSettingsStore } from '@/stores/useAiSettingsStore';
import type {
  ImageGenPromptDraft,
  PromptVariationItem,
} from '@/utils/image-gen/promptArchitectLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { InpaintOutpaintCanvasHandle } from '@/components/image-gen/InpaintOutpaintCanvas';
import { PromptScriptPanel } from '@/components/image-gen/PromptScriptPanel';
import { Img2ImgControlsSection } from '@/components/image-gen/Img2ImgControlsSection';
import { PromptStylesAndDirectorSection } from '@/components/image-gen/PromptStylesAndDirectorSection';
import { SamplingParametersSection } from '@/components/image-gen/SamplingParametersSection';
import { ImageGenRightStage } from '@/components/image-gen/ImageGenRightStage';
import { ImageGenPrimaryCta } from '@/components/image-gen/ImageGenPrimaryCta';
import { AiMetadataInspectorCard } from '@/components/image-gen/AiMetadataInspectorCard';
import { AlbumToPromptsPanel } from '@/components/image-gen/AlbumToPromptsPanel';
import { useImageGenWorkflow } from '@/components/image-gen/hooks/useImageGenWorkflow';
import { useImageGenEngine } from '@/components/image-gen/hooks/useImageGenEngine';
import { useImageGenBatchAndFiles } from '@/components/image-gen/hooks/useImageGenBatchAndFiles';
import { useImageGenSessionPersistence } from '@/components/image-gen/hooks/useImageGenSessionPersistence';
import { useImageGenPromptDirector } from '@/components/image-gen/hooks/useImageGenPromptDirector';
import { useImageGenPendingDraft } from '@/components/image-gen/hooks/useImageGenPendingDraft';
import { useImageGenCanvasState } from '@/components/image-gen/hooks/useImageGenCanvasState';
import { useImageGenMetadataInspector } from '@/components/image-gen/hooks/useImageGenMetadataInspector';
import { useImageGenRunner } from '@/components/image-gen/hooks/useImageGenRunner';
import { useImageGenSeededInputs } from '@/components/image-gen/hooks/useImageGenSeededInputs';
import type {
  ImageGenQuickRecipe,
  ImageGenUiMode,
} from '@/utils/image-gen/imageGenUxLogic';
import { resolveRecommendedModelSettings } from '@/utils/image-gen/imageGenModelPresets';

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
  onNotify,
  onStageInTray,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToGemmaCaptioner,
}) => {
  const settings = useAiSettingsStore((s) => s.imageGenSettings);
  const comfyCapabilities = useAiSettingsStore((s) => s.comfyCapabilities);
  const uiMode = useAiSettingsStore((s) => s.imageGenUiMode);
  const llmSettings = useAiSettingsStore((s) => s.customLlmSettings);

  const setSettings = useCallback((next: ImageGenEndpointSettings) => {
    useAiSettingsStore.getState().setImageGenSettings(next, { persist: false });
  }, []);
  const setComfyCapabilities = useCallback((caps: ComfyServerCapabilities | null) => {
    useAiSettingsStore.getState().setComfyCapabilities(caps);
  }, []);
  const setUiMode = useCallback((next: ImageGenUiMode) => {
    useAiSettingsStore.getState().setImageGenUiMode(next, { persist: false });
  }, []);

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

  const [isAutoTuned, setIsAutoTuned] = useState<boolean>(true);
  const [, setShowComfyWorkflowEditor] = useState<boolean>(false);
  const [, setDiscoveredModels] = useState<DiscoveredImageGenModel[]>([]);
  const [matchedInputLabel, setMatchedInputLabel] = useState<string>('');
  const [availableSamplers, setAvailableSamplers] = useState<string[]>(
    DEFAULT_SAMPLERS_BY_BACKEND[settings.backend]
  );
  const [availableSchedulers, setAvailableSchedulers] = useState<string[]>(
    initialSchedulersForInit
  );
  const [, setOnlineConfigured] = useState<boolean | null>(null);
  const [connectionState, setConnectionState] = useState<{
    status: 'idle' | 'ok' | 'error';
    message: string;
    transport?: 'browser-direct' | 'server-proxy';
  }>({ status: 'idle', message: '' });

  // Core prompt & sampling parameters
  const [studioWorkMode, setStudioWorkMode] = useState<'single' | 'workflow' | 'album'>('single');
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

  // Linked Chat LLM Prompt Director state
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

  const batchAbortRef = useRef<AbortController | null>(null);
  const promptAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraRefsFileInputRef = useRef<HTMLInputElement | null>(null);
  const batchFilesInputRef = useRef<HTMLInputElement | null>(null);
  const batchFolderInputRef = useRef<HTMLInputElement | null>(null);
  const inpaintCanvasRef = useRef<InpaintOutpaintCanvasHandle | null>(null);
  const hasHydratedDraftRef = useRef(false);

  const canvas = useImageGenCanvasState();
  const isOnlineBackend = isOnlineImageGenBackend(settings.backend);

  const activeModelProfile = resolveRecommendedModelSettings({
    backend: settings.backend,
    model: settings.model,
    comfyPipeline: settings.comfyPipeline,
    availableSamplers,
    availableSchedulers,
    comfyCapabilities,
  });

  const selectedStylePresets = getSelectedStylePresets(selectedStyleIds);
  const compiledPrompt = composeStyledPrompt(prompt, selectedStyleIds, styleIntensity);
  const compiledNegativePrompt = composeStyledNegativePrompt(negativePrompt, selectedStyleIds);
  const visibleStylePresets = filterImageGenStyles(activeStyleCategory, styleSearchQuery);
  const visibleQuickEditPresets = filterQuickEditPresets(quickEditCategory);
  const activeQuickEditPreset =
    QUICK_EDIT_PRESETS.find((preset) => preset.id === activeQuickEditId) ?? null;

  // Ref proxy for workflow hook's history/selection callbacks before runner mounts
  const runnerHistoryProxyRef = useRef<{
    setHistory: React.Dispatch<React.SetStateAction<GeneratedImageArtifact[]>>;
    setSelectedArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
    setGenError: (msg: string | null) => void;
  }>({
    setHistory: () => {},
    setSelectedArtifactId: () => {},
    setGenError: () => {},
  });
  const stableSetHistory: React.Dispatch<React.SetStateAction<GeneratedImageArtifact[]>> =
    useCallback((action) => runnerHistoryProxyRef.current.setHistory(action), []);
  const stableSetSelectedArtifactId: React.Dispatch<React.SetStateAction<string | null>> =
    useCallback((action) => runnerHistoryProxyRef.current.setSelectedArtifactId(action), []);
  const stableSetGenError = useCallback(
    (msg: string | null) => runnerHistoryProxyRef.current.setGenError(msg),
    []
  );

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const wf = useImageGenWorkflow({
    settings,
    llmSettings,
    comfyCapabilities,
    extraReferences: canvas.extraReferences,
    steps,
    cfgScale,
    sampler,
    scheduler,
    denoisingStrength,
    seed,
    width,
    height,
    isGenerating,
    isRunningBatch: canvas.isRunningBatch,
    setHistory: stableSetHistory,
    setSelectedArtifactId: stableSetSelectedArtifactId,
    onNotify,
  });

  const runner = useImageGenRunner({
    settings,
    comfyCapabilities,
    isOnlineBackend,
    defaultScheduler: activeModelProfile.scheduler,
    uiMode,
    mode,
    img2imgInputMode: canvas.img2imgInputMode,
    img2imgSubMode: canvas.img2imgSubMode,
    img2imgResolutionMode: canvas.img2imgResolutionMode,
    initImageDataUrl: canvas.initImageDataUrl,
    inpaintMaskDataUrl: canvas.inpaintMaskDataUrl,
    outpaintCompositeDataUrl: canvas.outpaintCompositeDataUrl,
    outpaintMaskDataUrl: canvas.outpaintMaskDataUrl,
    outpaintGeo: canvas.outpaintGeo,
    inpaintSettings: canvas.inpaintSettings,
    outpaintFeather: canvas.outpaintSettings.feather,
    sourceNaturalSize: canvas.sourceNaturalSize,
    prompt,
    negativePrompt,
    compiledPrompt,
    compiledNegativePrompt,
    selectedStyleIds,
    styleIntensity,
    width,
    height,
    enforceCustomExactPixels,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    batchCount,
    denoisingStrength,
    extraReferences: canvas.extraReferences,
    batchQueueLength: canvas.batchQueue.length,
    wfReferenceDataUrl: wf.wfReferenceDataUrl,
    setStageViewMode: canvas.setStageViewMode,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setSeed,
    setMode,
    isGenerating,
    setIsGenerating,
    onNotify,
  });

  runnerHistoryProxyRef.current = {
    setHistory: runner.setHistory,
    setSelectedArtifactId: runner.setSelectedArtifactId,
    setGenError: runner.setGenError,
  };

  // Sync resolution selector into AI Workflow without causing update loops
  useEffect(() => {
    if (studioWorkMode !== 'workflow') return;
    const derivedRatio = mapDimensionsToGeminiAspectRatio(width, height);
    wf.setWfScriptRatio((prevRatio) => (prevRatio !== derivedRatio ? derivedRatio : prevRatio));
    wf.setWfPlan((prevPlan) => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, studioWorkMode]);

  useEffect(() => {
    setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[settings.backend]);
    setAvailableSchedulers(
      settings.backend === 'comfyui' && comfyCapabilities?.schedulers?.length
        ? comfyCapabilities.schedulers
        : DEFAULT_SCHEDULERS_BY_BACKEND[settings.backend]
    );
  }, [settings.backend, comfyCapabilities]);

  const seeded = useImageGenSeededInputs({
    settings,
    setOnlineConfigured,
    setUiMode,
    seededInitImage,
    onClearSeededInit,
    seededBatchImages,
    onClearSeededBatch,
    setMode,
    setImg2imgInputMode: canvas.setImg2imgInputMode,
    setInitImageDataUrl: canvas.setInitImageDataUrl,
    setSourceNaturalSize: canvas.setSourceNaturalSize,
    setWidth,
    setHeight,
    setMatchedInputLabel,
    setBatchQueue: canvas.setBatchQueue,
    setGenError: runner.setGenError,
    onNotify,
  });

  useImageGenSessionPersistence({
    settings,
    pendingPromptDraft,
    seededInitImage,
    seededBatchImages,
    studioWorkMode,
    mode,
    img2imgSubMode: canvas.img2imgSubMode,
    img2imgInputMode: canvas.img2imgInputMode,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditId,
    activeFamousPresetId,
    width,
    height,
    enforceCustomExactPixels,
    img2imgResolutionMode: canvas.img2imgResolutionMode,
    batchResolutionMode: canvas.batchResolutionMode,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    batchCount,
    initImageDataUrl: canvas.initImageDataUrl,
    extraReferences: canvas.extraReferences,
    batchQueue: canvas.batchQueue,
    wfBriefPrompt: wf.wfPlan?.briefPrompt || '',
    wfScriptText: wf.wfScriptText,
    wfScriptPrefix: wf.wfScriptPrefix,
    wfScriptSuffix: wf.wfScriptSuffix,
    wfScriptNeg: wf.wfScriptNeg,
    wfScriptRatio: wf.wfScriptRatio,
    wfConsistencyMode: wf.wfConsistencyMode,
    wfReferenceDataUrl: wf.wfReferenceDataUrl,
    inpaintSettings: canvas.inpaintSettings,
    outpaintSettings: canvas.outpaintSettings,
    history: runner.history,
    selectedArtifactId: runner.selectedArtifactId,
    sessionPersistVersion: seeded.sessionPersistVersion,
    hasHydratedDraftRef,
    resolvePersistableUrl: seeded.resolvePersistableUrl,
    measureDataUrlDimensions: seeded.measureDataUrlDimensions,
    setUiMode,
    setPromptHistory: runner.setPromptHistory,
    setWfSavedScripts: wf.setWfSavedScripts,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setActiveQuickEditId,
    setActiveFamousPresetId,
    setWidth,
    setHeight,
    setEnforceCustomExactPixels,
    setImg2imgResolutionMode: canvas.setImg2imgResolutionMode,
    setBatchResolutionMode: canvas.setBatchResolutionMode,
    setSteps,
    setCfgScale,
    setSampler,
    setScheduler,
    setSeed,
    setDenoisingStrength,
    setBatchCount,
    setStudioWorkMode,
    setMode,
    setImg2imgSubMode: canvas.setImg2imgSubMode,
    setImg2imgInputMode: canvas.setImg2imgInputMode,
    setInitImageDataUrl: canvas.setInitImageDataUrl,
    setSourceNaturalSize: canvas.setSourceNaturalSize,
    setMatchedInputLabel,
    setWfScriptText: wf.setWfScriptText,
    setWfScriptPrefix: wf.setWfScriptPrefix,
    setWfScriptSuffix: wf.setWfScriptSuffix,
    setWfScriptNeg: wf.setWfScriptNeg,
    setWfScriptRatio: wf.setWfScriptRatio,
    setWfConsistencyMode: wf.setWfConsistencyMode,
    setWfReferenceDataUrl: wf.setWfReferenceDataUrl,
    setInpaintSettings: canvas.setInpaintSettings,
    setOutpaintSettings: canvas.setOutpaintSettings,
    setExtraReferences: canvas.setExtraReferences,
    setBatchQueue: canvas.setBatchQueue,
    setHistory: runner.setHistory,
    setSelectedArtifactId: runner.setSelectedArtifactId,
  });

  useImageGenPendingDraft({
    pendingPromptDraft,
    onClearPendingPromptDraft,
    llmSettings,
    settings,
    comfyCapabilities,
    connectionStatus: connectionState.status,
    wfConsistencyMode: wf.wfConsistencyMode,
    wfReferenceDataUrl: wf.wfReferenceDataUrl,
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
    initImageDataUrl: canvas.initImageDataUrl,
    isGenerating: runner.isGenerating,
    promptUndoSnapshotRef,
    abortRef: runner.abortRef,
    setStudioWorkMode,
    setWfScriptText: wf.setWfScriptText,
    setWfScriptPrefix: wf.setWfScriptPrefix,
    setWfScriptSuffix: wf.setWfScriptSuffix,
    setWfScriptRatio: wf.setWfScriptRatio,
    setWfError: wf.setWfError,
    setWfReferenceDataUrl: wf.setWfReferenceDataUrl,
    setWfConsistencyMode: wf.setWfConsistencyMode,
    setWfPlan: wf.setWfPlan,
    setWfAnchorOutputDataUrl: wf.setWfAnchorOutputDataUrl,
    setWfItems: wf.setWfItems,
    executeWorkflowQueue: wf.executeWorkflowQueue,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setStyleIntensity,
    setWidth,
    setHeight,
    setInitImageDataUrl: canvas.setInitImageDataUrl,
    setMode,
    setPromptDirectorError,
    setPromptDirectorNotice,
    setGenError: runner.setGenError,
    setIsGenerating: runner.setIsGenerating,
    setGenStatus: runner.setGenStatus,
    setGenProgress: runner.setGenProgress,
    setHistory: runner.setHistory,
    setSelectedArtifactId: runner.setSelectedArtifactId,
    setStageViewMode: canvas.setStageViewMode,
    recordPromptHistory: (...args) => runner.recordPromptHistory(...args),
    onNotify,
  });

  const engine = useImageGenEngine({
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
    setImg2imgResolutionMode: canvas.setImg2imgResolutionMode,
    availableSamplers,
    setAvailableSamplers,
    availableSchedulers,
    setAvailableSchedulers,
    setDiscoveredModels,
    setOnlineConfigured,
    setConnectionState,
    onNotify,
  });

  const metadata = useImageGenMetadataInspector({
    settings,
    updateSettings: engine.updateSettings,
    autoMatchImageDimensions: seeded.autoMatchImageDimensions,
    setStudioWorkMode,
    setMode,
    setImg2imgInputMode: canvas.setImg2imgInputMode,
    setInitImageDataUrl: canvas.setInitImageDataUrl,
    setPrompt,
    setNegativePrompt,
    setSelectedStyleIds,
    setActiveQuickEditId,
    setWidth,
    setHeight,
    setActiveFamousPresetId,
    setSteps,
    setCfgScale,
    setSeed,
    setDenoisingStrength,
    setAvailableSamplers,
    setSampler,
    setAvailableSchedulers,
    setScheduler,
    setIsAutoTuned,
    setGenError: runner.setGenError,
    setShowComfyWorkflowEditor,
    onNotify,
  });

  const activeChatLlmLabel = getActiveEngineDisplayName(llmSettings);

  const director = useImageGenPromptDirector({
    llmSettings,
    settings,
    activeChatLlmLabel,
    mode,
    img2imgInputMode: canvas.img2imgInputMode,
    initImageDataUrl: canvas.initImageDataUrl,
    batchQueue: canvas.batchQueue,
    extraReferences: canvas.extraReferences,
    prompt,
    negativePrompt,
    selectedStyleIds,
    styleIntensity,
    width,
    height,
    isEnhancingPrompt,
    isGenerating: runner.isGenerating,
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

  const batchAndFiles = useImageGenBatchAndFiles({
    settings,
    comfyCapabilities,
    isOnlineBackend,
    mode,
    setMode,
    img2imgInputMode: canvas.img2imgInputMode,
    setImg2imgInputMode: canvas.setImg2imgInputMode,
    setInitImageDataUrl: canvas.setInitImageDataUrl,
    extraReferences: canvas.extraReferences,
    setExtraReferences: canvas.setExtraReferences,
    batchQueue: canvas.batchQueue,
    setBatchQueue: canvas.setBatchQueue,
    batchResolutionMode: canvas.batchResolutionMode,
    batchAbortRef,
    isGenerating: runner.isGenerating,
    isRunningBatch: canvas.isRunningBatch,
    setIsRunningBatch: canvas.setIsRunningBatch,
    setBatchProgressText: canvas.setBatchProgressText,
    isExportingBatchZip: canvas.isExportingBatchZip,
    setIsExportingBatchZip: canvas.setIsExportingBatchZip,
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
    setGenError: stableSetGenError,
    setHistory: stableSetHistory,
    setSelectedArtifactId: stableSetSelectedArtifactId,
    setShowComfyWorkflowEditor,
    measureDataUrlDimensions: seeded.measureDataUrlDimensions,
    autoMatchImageDimensions: seeded.autoMatchImageDimensions,
    updateSettings: engine.updateSettings,
    onNotify,
  });

  const handleApplyQuickEditPreset = (preset: QuickEditPreset) => {
    const update = buildQuickEditPresetPromptUpdate(preset);
    setPrompt(update.prompt);
    setActiveQuickEditId(preset.id);
    if (update.negativePrompt) {
      setNegativePrompt(update.negativePrompt);
    }
    runner.setGenError(null);
    onNotify?.(`Loaded "${preset.label}"`);
  };

  const handleToggleStyle = (styleId: string) => {
    setSelectedStyleIds((prev) => toggleStyleSelection(prev, styleId, MAX_ACTIVE_IMAGE_STYLES));
  };

  const handleSurpriseMix = () => {
    const mix = rollSurprisePromptAndStyles(prompt);
    setPrompt(mix.prompt);
    setNegativePrompt(mix.negativePrompt);
    setSelectedStyleIds(mix.styleIds);
    setStyleIntensity(mix.intensity);
    runner.setGenError(null);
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

  const handleUseAsImg2Img = (artifact: GeneratedImageArtifact) => {
    canvas.setInitImageDataUrl(artifact.dataUrl);
    setMode('img2img');
    seeded.autoMatchImageDimensions(artifact.dataUrl);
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
        canvas.setImg2imgInputMode('single');
        canvas.setImg2imgSubMode(recipe.subMode || 'standard');
      }
      setPrompt(recipe.prompt);
      setNegativePrompt(recipe.negativePrompt);
      setWidth(recipe.width);
      setHeight(recipe.height);
      setSelectedStyleIds(recipe.styleIds);
      onNotify?.(`Loaded recipe "${recipe.title}"`);
    },
    [onNotify, canvas]
  );

  const handleToggleUiMode = (nextMode: ImageGenUiMode) => {
    useAiSettingsStore.getState().setImageGenUiMode(nextMode);
  };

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

  return (
    <section
      aria-label="AI Image Generation Studio"
      data-testid="ai-gen-studio-root"
      onDragEnter={metadata.handleStudioMetadataDragEnter}
      onDragOver={metadata.handleStudioMetadataDragOver}
      onDragLeave={metadata.handleStudioMetadataDragLeave}
      onDrop={metadata.handleStudioMetadataDrop}
      className={`space-y-5 min-w-0 max-w-full transition-shadow ${
        metadata.isDragOverMetadataStudio ? 'ring-2 ring-blue-600/35 rounded-2xl' : ''
      }`}
    >
      <AiMetadataInspectorCard
        inspectedMeta={metadata.inspectedMetadata}
        previewDataUrl={metadata.inspectedImageDataUrl}
        isReading={metadata.isReadingMetadata}
        isStudioDragOver={metadata.isDragOverMetadataStudio}
        onSelectFile={(file) => void metadata.inspectAiMetadataFile(file)}
        onApplyAll={() =>
          metadata.inspectedMetadata &&
          metadata.applyMetadataToStudio(metadata.inspectedMetadata, {
            applyPrompt: true,
            applyParams: true,
          })
        }
        onApplyPromptOnly={() =>
          metadata.inspectedMetadata &&
          metadata.applyMetadataToStudio(metadata.inspectedMetadata, {
            applyPrompt: true,
            applyParams: false,
          })
        }
        onApplySettingsOnly={() =>
          metadata.inspectedMetadata &&
          metadata.applyMetadataToStudio(metadata.inspectedMetadata, {
            applyPrompt: false,
            applyParams: true,
          })
        }
        onUseInAiEdit={metadata.handleUseInspectedInAiEdit}
        onLoadComfyWorkflow={
          metadata.inspectedMetadata?.comfyPromptJson ||
          metadata.inspectedMetadata?.comfyWorkflowJson
            ? metadata.handleLoadComfyWorkflowFromMetadata
            : undefined
        }
        onClear={metadata.clearInspectedMetadata}
        onNotify={onNotify}
      />

      {/* Unified Top-Level Studio Mode Switcher Bar */}
      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6]">
            Studio Mode
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {studioWorkMode === 'album'
              ? 'Album to Prompts Pipeline'
              : studioWorkMode === 'workflow'
                ? 'AI Prompt Workflow'
                : mode === 'txt2img'
                  ? 'Text to Image Generation'
                  : 'AI Edit (Img2Img / Inpaint)'}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="Generation Mode"
          className="fv-mobile-rail w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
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
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              studioWorkMode === 'workflow'
                ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            AI Workflow
          </button>
          <button
            type="button"
            role="radio"
            data-testid="img-gen-mode-album"
            aria-checked={studioWorkMode === 'album'}
            onClick={() => setStudioWorkMode('album')}
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              studioWorkMode === 'album'
                ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            Album Prompts
          </button>
        </div>
      </div>

      {studioWorkMode === 'album' ? (
        <AlbumToPromptsPanel
          onNotify={onNotify}
          onSendToPromptBox={(p) => {
            setPrompt(p);
            setStudioWorkMode('single');
            setMode('txt2img');
            onNotify?.('Loaded prompt into Text to Image studio');
          }}
          onUseAsImg2ImgReference={(dataUrl, p) => {
            canvas.setInitImageDataUrl(dataUrl);
            setPrompt(p);
            setStudioWorkMode('single');
            setMode('img2img');
            onNotify?.('Loaded image & prompt into AI Edit studio');
          }}
          onStageInTray={onStageInTray}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Control Rail */}
        <div className="lg:col-span-5 xl:col-span-4 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">

          {studioWorkMode === 'workflow' ? (
            <PromptScriptPanel
              scriptText={wf.wfScriptText}
              onScriptTextChange={wf.setWfScriptText}
              prefix={wf.wfScriptPrefix}
              onPrefixChange={wf.setWfScriptPrefix}
              suffix={wf.wfScriptSuffix}
              onSuffixChange={wf.setWfScriptSuffix}
              negativePrompt={wf.wfScriptNeg}
              onNegativePromptChange={wf.setWfScriptNeg}
              defaultAspectRatio={wf.wfScriptRatio}
              onDefaultAspectRatioChange={wf.setWfScriptRatio}
              savedScripts={wf.wfSavedScripts}
              onSaveScript={wf.handleSavePromptScript}
              onLoadSavedScript={wf.handleLoadSavedPromptScript}
              onDeleteSavedScript={wf.handleDeleteSavedPromptScript}
              onApplyTemplate={wf.handleApplyScriptTemplate}
              consistencyMode={wf.wfConsistencyMode}
              onConsistencyModeChange={wf.setWfConsistencyMode}
              referenceImageDataUrl={wf.wfReferenceDataUrl}
              onReferenceImageChange={wf.setWfReferenceDataUrl}
              onPasteReferenceFromClipboard={() => void wf.handlePasteWorkflowRefFromClipboard()}
              anchorOutputDataUrl={wf.wfAnchorOutputDataUrl}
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
              plan={wf.wfPlan}
              summary={wf.workflowSummary}
              isRunningWorkflow={wf.wfIsRunning}
              workflowProgressText={wf.wfProgressText}
              workflowError={wf.wfError}
              onLoadScriptQueue={wf.handleLoadScriptQueue}
              onRunScript={wf.handleRunPromptScript}
              onStopWorkflow={wf.handleStopWorkflow}
              onResetWorkflowQueue={wf.handleResetWorkflowQueue}
              onRetryFailedWorkflow={wf.handleRetryFailedWorkflow}
            />
          ) : (
            <>
              {mode === 'img2img' && (
                <Img2ImgControlsSection
                  uiMode={uiMode}
                  settings={settings}
                  isOnlineBackend={isOnlineBackend}
                  resolvedComfyPipeline={resolvedComfyPipeline}
                  img2imgInputMode={canvas.img2imgInputMode}
                  setImg2imgInputMode={canvas.setImg2imgInputMode}
                  img2imgSubMode={canvas.img2imgSubMode}
                  setImg2imgSubMode={canvas.setImg2imgSubMode}
                  initImageDataUrl={canvas.initImageDataUrl}
                  setInitImageDataUrl={canvas.setInitImageDataUrl}
                  matchedInputLabel={matchedInputLabel}
                  setMatchedInputLabel={setMatchedInputLabel}
                  sourceNaturalSize={canvas.sourceNaturalSize}
                  denoisingStrength={denoisingStrength}
                  setDenoisingStrength={setDenoisingStrength}
                  setIsAutoTuned={setIsAutoTuned}
                  setGenError={runner.setGenError}
                  setStageViewMode={canvas.setStageViewMode}
                  inpaintTool={canvas.inpaintTool}
                  setInpaintTool={canvas.setInpaintTool}
                  inpaintBrushSize={canvas.inpaintBrushSize}
                  setInpaintBrushSize={canvas.setInpaintBrushSize}
                  inpaintSettings={canvas.inpaintSettings}
                  setInpaintSettings={canvas.setInpaintSettings}
                  inpaintMaskStats={canvas.inpaintMaskStats}
                  outpaintSettings={canvas.outpaintSettings}
                  setOutpaintSettings={canvas.setOutpaintSettings}
                  outpaintGeo={canvas.outpaintGeo}
                  isDragOverImg2Img={canvas.isDragOverImg2Img}
                  setIsDragOverImg2Img={canvas.setIsDragOverImg2Img}
                  isDragOverExtraRefs={canvas.isDragOverExtraRefs}
                  setIsDragOverExtraRefs={canvas.setIsDragOverExtraRefs}
                  fileInputRef={fileInputRef}
                  batchFilesInputRef={batchFilesInputRef}
                  batchFolderInputRef={batchFolderInputRef}
                  extraRefsFileInputRef={extraRefsFileInputRef}
                  batchQueue={canvas.batchQueue}
                  setBatchQueue={canvas.setBatchQueue}
                  batchSummary={batchAndFiles.batchSummary}
                  batchResolutionMode={canvas.batchResolutionMode}
                  setBatchResolutionMode={canvas.setBatchResolutionMode}
                  isRunningBatch={canvas.isRunningBatch}
                  isExportingBatchZip={canvas.isExportingBatchZip}
                  extraReferences={canvas.extraReferences}
                  setExtraReferences={canvas.setExtraReferences}
                  quickEditCategory={quickEditCategory}
                  setQuickEditCategory={setQuickEditCategory}
                  visibleQuickEditPresets={visibleQuickEditPresets}
                  activeQuickEditId={activeQuickEditId}
                  activeQuickEditPreset={activeQuickEditPreset}
                  setSelectedArtifactId={runner.setSelectedArtifactId}
                  setCompareMode={runner.setCompareMode}
                  handlePasteFromClipboardButton={batchAndFiles.handlePasteFromClipboardButton}
                  readInitImageFile={batchAndFiles.readInitImageFile}
                  readBatchImageFiles={batchAndFiles.readBatchImageFiles}
                  readExtraReferenceFiles={batchAndFiles.readExtraReferenceFiles}
                  handleRetryFailedBatch={batchAndFiles.handleRetryFailedBatch}
                  handleClearCompletedBatch={batchAndFiles.handleClearCompletedBatch}
                  handleExportBatchZip={batchAndFiles.handleExportBatchZip}
                  handleApplyQuickEditPreset={handleApplyQuickEditPreset}
                />
              )}

              <PromptStylesAndDirectorSection
                uiMode={uiMode}
                mode={mode}
                prompt={prompt}
                setPrompt={setPrompt}
                initImageDataUrl={canvas.initImageDataUrl}
                isGenerating={runner.isGenerating}
                isHistoryOpen={runner.isHistoryOpen}
                setIsHistoryOpen={runner.setIsHistoryOpen}
                promptHistory={runner.promptHistory}
                handleRestoreHistoryEntry={runner.handleRestoreHistoryEntry}
                handleSurpriseMix={handleSurpriseMix}
                handleGenerate={runner.handleGenerate}
                onOpenChatForPrompt={onOpenChatForPrompt}
                isEnhancingPrompt={isEnhancingPrompt}
                promptAbortRef={promptAbortRef}
                promptEnhanceStatus={promptEnhanceStatus}
                activeChatLlmLabel={activeChatLlmLabel}
                handleRunPromptArchitect={director.handleRunPromptArchitect}
                promptDirectorError={promptDirectorError}
                promptDirectorNotice={promptDirectorNotice}
                setPromptDirectorNotice={setPromptDirectorNotice}
                hasPromptUndoSnapshot={promptUndoSnapshotRef.current !== null}
                handleUndoPromptEnhancement={director.handleUndoPromptEnhancement}
                promptVariations={promptVariations}
                setPromptVariations={setPromptVariations}
                applyDirectorSuggestion={director.applyDirectorSuggestion}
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
            applyRecommendedSettings={engine.applyRecommendedSettings}
            negativePrompt={negativePrompt}
            setNegativePrompt={setNegativePrompt}
            mode={mode}
            img2imgInputMode={canvas.img2imgInputMode}
            img2imgSubMode={canvas.img2imgSubMode}
            img2imgResolutionMode={canvas.img2imgResolutionMode}
            setImg2imgResolutionMode={canvas.setImg2imgResolutionMode}
            batchResolutionMode={canvas.batchResolutionMode}
            outpaintGeo={canvas.outpaintGeo}
            sourceNaturalSize={canvas.sourceNaturalSize}
            initImageDataUrl={canvas.initImageDataUrl}
            width={width}
            height={height}
            setWidth={setWidth}
            setHeight={setHeight}
            activeFamousPresetId={activeFamousPresetId}
            setActiveFamousPresetId={setActiveFamousPresetId}
            handleSelectAspectPreset={engine.handleSelectAspectPreset}
            handleSelectFamousAspectPreset={engine.handleSelectFamousAspectPreset}
            handleSwapDimensions={engine.handleSwapDimensions}
            enforceCustomExactPixels={enforceCustomExactPixels}
            setEnforceCustomExactPixels={setEnforceCustomExactPixels}
            steps={steps}
            setSteps={setSteps}
            cfgScale={cfgScale}
            setCfgScale={setCfgScale}
            seed={seed}
            setSeed={setSeed}
            activeArtifact={runner.activeArtifact}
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
              genError={runner.genError}
              isRunningBatch={canvas.isRunningBatch}
              isGenerating={runner.isGenerating}
              batchProgressText={canvas.batchProgressText}
              batchSummary={batchAndFiles.batchSummary}
              batchQueueLength={canvas.batchQueue.length}
              genStatus={runner.genStatus}
              genProgress={runner.genProgress}
              uiMode={uiMode}
              mode={mode}
              img2imgInputMode={canvas.img2imgInputMode}
              img2imgSubMode={canvas.img2imgSubMode}
              batchCount={batchCount}
              onCancelBatch={batchAndFiles.handleCancelBatch}
              onCancelGeneration={runner.handleCancelGeneration}
              onEnqueueCurrentJob={runner.handleEnqueueCurrentJob}
              onStartBatchProcess={() => void batchAndFiles.handleStartBatchProcess()}
              onGenerate={() => void runner.handleGenerate()}
            />
          )}
        </div>

        <ImageGenRightStage
          studioWorkMode={studioWorkMode}
          setStudioWorkMode={setStudioWorkMode}
          wfPlan={wf.wfPlan}
          wfItems={wf.wfItems}
          workflowSummary={wf.workflowSummary}
          wfIsRunning={wf.wfIsRunning}
          wfIsExportingZip={wf.wfIsExportingZip}
          wfAnchorOutputDataUrl={wf.wfAnchorOutputDataUrl}
          handleRunSingleWorkflowItem={wf.handleRunSingleWorkflowItem}
          handleExportWorkflowZip={wf.handleExportWorkflowZip}
          handleDownloadSingle={runner.handleDownloadSingle}
          handleUseAsImg2Img={handleUseAsImg2Img}
          onStageInTray={onStageInTray}
          onSendToImageEditor={onSendToImageEditor}
          onSendToGifMaker={onSendToGifMaker}
          onSendToGemmaCaptioner={onSendToGemmaCaptioner}
          uiMode={uiMode}
          mode={mode}
          img2imgInputMode={canvas.img2imgInputMode}
          img2imgSubMode={canvas.img2imgSubMode}
          initImageDataUrl={canvas.initImageDataUrl}
          history={runner.history}
          stageViewMode={canvas.stageViewMode}
          setStageViewMode={canvas.setStageViewMode}
          inpaintCanvasRef={inpaintCanvasRef}
          inpaintTool={canvas.inpaintTool}
          setInpaintTool={canvas.setInpaintTool}
          inpaintBrushSize={canvas.inpaintBrushSize}
          setInpaintBrushSize={canvas.setInpaintBrushSize}
          inpaintSettings={canvas.inpaintSettings}
          setInpaintSettings={canvas.setInpaintSettings}
          outpaintSettings={canvas.outpaintSettings}
          setOutpaintSettings={canvas.setOutpaintSettings}
          setSourceNaturalSize={canvas.setSourceNaturalSize}
          setInpaintMaskDataUrl={canvas.setInpaintMaskDataUrl}
          setInpaintMaskStats={canvas.setInpaintMaskStats}
          setOutpaintCompositeDataUrl={canvas.setOutpaintCompositeDataUrl}
          setOutpaintMaskDataUrl={canvas.setOutpaintMaskDataUrl}
          setOutpaintGeo={canvas.setOutpaintGeo}
          activeArtifact={runner.activeArtifact}
          compareMode={runner.compareMode}
          setCompareMode={runner.setCompareMode}
          setSelectedArtifactId={runner.setSelectedArtifactId}
          handleApplyStarterPrompt={handleApplyStarterPrompt}
          handleApplyQuickRecipe={handleApplyQuickRecipe}
          queuedJobs={runner.queuedJobs}
          handleCancelQueuedJob={runner.handleCancelQueuedJob}
          handleReuseParameters={handleReuseParameters}
          batchDoneCount={batchAndFiles.batchSummary.done}
          isExportingBatchZip={canvas.isExportingBatchZip}
          isExportingZip={runner.isExportingZip}
          handleExportBatchZip={batchAndFiles.handleExportBatchZip}
          handleExportSessionZip={runner.handleExportSessionZip}
          handleClearHistory={runner.handleClearHistory}
        />
      </div>
      )}
    </section>
  );
};
