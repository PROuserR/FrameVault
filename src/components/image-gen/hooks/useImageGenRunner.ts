'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GeneratedImageArtifact,
  ImageGenEndpointSettings,
  ImageGenGenerationMode,
  ImageGenRequestParams,
  ImageGenResolutionMode,
  ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type { ComfyServerCapabilities } from '@/utils/image-gen/comfyWorkflowUtils';
import { generateImagesWithLocalBackend } from '@/utils/image-gen/localImageGenClient';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import { buildSingleGenerateRequestPayload } from '@/utils/image-gen/buildSingleGenRequest';
import {
  type ImageGenUiMode,
  type PromptHistoryEntry,
  pushPromptHistoryEntry,
  type QueuedGenJob,
  writePromptHistory,
} from '@/utils/image-gen/imageGenUxLogic';
import type {
  Img2ImgEditSubMode,
  InpaintSettings,
  OutpaintGeometry,
} from '@/utils/image-gen/inpaintOutpaintLogic';
import { clearStudioAssetsFromSqlite } from '@/utils/core/workspaceSqliteClient';

interface UseImageGenRunnerOptions {
  settings: ImageGenEndpointSettings;
  comfyCapabilities: ComfyServerCapabilities | null;
  isOnlineBackend: boolean;
  defaultScheduler: string;
  uiMode: ImageGenUiMode;
  mode: ImageGenGenerationMode;
  img2imgInputMode: 'single' | 'batch';
  img2imgSubMode: Img2ImgEditSubMode;
  img2imgResolutionMode: ImageGenResolutionMode;
  initImageDataUrl: string;
  inpaintMaskDataUrl: string;
  outpaintCompositeDataUrl: string;
  outpaintMaskDataUrl: string;
  outpaintGeo: OutpaintGeometry | null;
  inpaintSettings: InpaintSettings;
  outpaintFeather: number;
  sourceNaturalSize: { width: number; height: number };
  prompt: string;
  negativePrompt: string;
  compiledPrompt: string;
  compiledNegativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  width: number;
  height: number;
  enforceCustomExactPixels: boolean;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  batchCount: number;
  denoisingStrength: number;
  extraReferences: ReferenceImageSlot[];
  batchQueueLength: number;
  wfReferenceDataUrl: string;
  setStageViewMode: (mode: 'editor' | 'output') => void;
  setPrompt: (value: string) => void;
  setNegativePrompt: (value: string) => void;
  setSelectedStyleIds: (ids: string[]) => void;
  setStyleIntensity: (intensity: ImageGenStyleIntensity) => void;
  setSeed: (value: number) => void;
  setMode: (mode: ImageGenGenerationMode) => void;
  isGenerating: boolean;
  setIsGenerating: (value: boolean) => void;
  onNotify?: (message: string) => void;
}

export function useImageGenRunner({
  settings,
  comfyCapabilities,
  isOnlineBackend,
  defaultScheduler,
  uiMode,
  mode,
  img2imgInputMode,
  img2imgSubMode,
  img2imgResolutionMode,
  initImageDataUrl,
  inpaintMaskDataUrl,
  outpaintCompositeDataUrl,
  outpaintMaskDataUrl,
  outpaintGeo,
  inpaintSettings,
  outpaintFeather,
  sourceNaturalSize,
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
  extraReferences,
  batchQueueLength,
  wfReferenceDataUrl,
  setStageViewMode,
  setPrompt,
  setNegativePrompt,
  setSelectedStyleIds,
  setStyleIntensity,
  setSeed,
  setMode,
  isGenerating,
  setIsGenerating,
  onNotify,
}: UseImageGenRunnerOptions) {
  const [genStatus, setGenStatus] = useState<string>('');
  const [genProgress, setGenProgress] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [history, setHistory] = useState<GeneratedImageArtifact[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [promptHistory, setPromptHistory] = useState<PromptHistoryEntry[]>([]);
  const [queuedJobs, setQueuedJobs] = useState<QueuedGenJob[]>([]);

  const queuedJobsRef = useRef<QueuedGenJob[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const activeArtifact =
    history.find((item) => item.id === selectedArtifactId) ?? history[0] ?? null;

  useEffect(() => {
    queuedJobsRef.current = queuedJobs;
  }, [queuedJobs]);

  useEffect(() => {
    if (!activeArtifact?.sourceInitDataUrl) {
      setCompareMode(false);
    }
  }, [activeArtifact?.id, activeArtifact?.sourceInitDataUrl]);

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
      outpaintFeather,
      sourceNaturalSize,
      width,
      height,
      enforceCustomExactPixels,
      steps,
      cfgScale,
      sampler,
      scheduler,
      defaultScheduler,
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
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setGenError('Generation cancelled.');
      } else {
        setGenError(err instanceof Error ? err.message : 'Image generation failed.');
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
      const { default: JSZip } = await import('jszip');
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

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setSelectedArtifactId(null);
    if (!initImageDataUrl && extraReferences.length === 0 && batchQueueLength === 0 && !wfReferenceDataUrl) {
      void clearStudioAssetsFromSqlite('imagegen');
    }
  }, [initImageDataUrl, extraReferences.length, batchQueueLength, wfReferenceDataUrl]);

  return {
    isGenerating,
    setIsGenerating,
    genStatus,
    setGenStatus,
    genProgress,
    setGenProgress,
    genError,
    setGenError,
    history,
    setHistory,
    selectedArtifactId,
    setSelectedArtifactId,
    activeArtifact,
    isExportingZip,
    compareMode,
    setCompareMode,
    isHistoryOpen,
    setIsHistoryOpen,
    promptHistory,
    setPromptHistory,
    queuedJobs,
    abortRef,
    recordPromptHistory,
    handleGenerate,
    handleEnqueueCurrentJob,
    handleCancelQueuedJob,
    handleCancelGeneration,
    handleDownloadSingle,
    handleExportSessionZip,
    handleRestoreHistoryEntry,
    handleClearHistory,
  };
}
