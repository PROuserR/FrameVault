'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useEffect, useRef } from 'react';
import {
  type GeneratedImageArtifact,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ImageGenRequestParams,
  isOnlineImageGenBackend,
  mapDimensionsToGeminiAspectRatio,
  selectGeminiTierForDimensions,
} from '@/utils/image-gen/localImageGenConfig';
import type { ComfyServerCapabilities } from '@/utils/image-gen/comfyWorkflowUtils';
import { generateImagesWithLocalBackend } from '@/utils/image-gen/localImageGenClient';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
  type ImageGenStyleIntensity,
} from '@/utils/image-gen/imageGenStyles';
import type { CustomLlmSettings } from '@/utils/assistant/customLlmConfig';
import {
  getDimensionsForAspectRatio,
  type ImageGenPromptDraft,
} from '@/utils/image-gen/promptArchitectLogic';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStepItem,
  expandWorkflowPlanToItems,
  planGalleryWorkflowWithLlm,
} from '@/utils/image-gen/aiWorkflowPlanner';
import { workflowPlanToPromptScriptText } from '@/utils/assistant/assistantWorkflowLogic';
import type { PromptUndoSnapshot } from '@/components/image-gen/hooks/useImageGenPromptDirector';

export interface UseImageGenPendingDraftArgs {
  pendingPromptDraft?: ImageGenPromptDraft | null;
  onClearPendingPromptDraft?: () => void;
  llmSettings: CustomLlmSettings;
  settings: ImageGenEndpointSettings;
  comfyCapabilities: ComfyServerCapabilities | null;
  connectionStatus: string;
  wfConsistencyMode: AiWorkflowConsistencyMode;
  wfReferenceDataUrl: string;
  prompt: string;
  negativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  width: number;
  height: number;
  mode: ImageGenGenerationMode;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  denoisingStrength: number;
  initImageDataUrl: string;
  isGenerating: boolean;
  promptUndoSnapshotRef: React.MutableRefObject<PromptUndoSnapshot | null>;
  abortRef: React.MutableRefObject<AbortController | null>;
  setStudioWorkMode: React.Dispatch<React.SetStateAction<'single' | 'workflow' | 'album'>>;
  setWfScriptText: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptPrefix: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptSuffix: React.Dispatch<React.SetStateAction<string>>;
  setWfScriptRatio: React.Dispatch<React.SetStateAction<AiWorkflowAspectRatio>>;
  setWfError: React.Dispatch<React.SetStateAction<string | null>>;
  setWfReferenceDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setWfConsistencyMode: React.Dispatch<React.SetStateAction<AiWorkflowConsistencyMode>>;
  setWfPlan: React.Dispatch<React.SetStateAction<AiGalleryWorkflowPlan | null>>;
  setWfAnchorOutputDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setWfItems: React.Dispatch<React.SetStateAction<AiWorkflowStepItem[]>>;
  executeWorkflowQueue: (items?: AiWorkflowStepItem[], plan?: AiGalleryWorkflowPlan) => Promise<void>;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  setNegativePrompt: React.Dispatch<React.SetStateAction<string>>;
  setSelectedStyleIds: React.Dispatch<React.SetStateAction<string[]>>;
  setStyleIntensity: React.Dispatch<React.SetStateAction<ImageGenStyleIntensity>>;
  setWidth: React.Dispatch<React.SetStateAction<number>>;
  setHeight: React.Dispatch<React.SetStateAction<number>>;
  setInitImageDataUrl: React.Dispatch<React.SetStateAction<string>>;
  setMode: React.Dispatch<React.SetStateAction<ImageGenGenerationMode>>;
  setPromptDirectorError: React.Dispatch<React.SetStateAction<string | null>>;
  setPromptDirectorNotice: React.Dispatch<
    React.SetStateAction<{ sourceLabel: string; rationale: string } | null>
  >;
  setGenError: React.Dispatch<React.SetStateAction<string | null>>;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  setGenStatus: React.Dispatch<React.SetStateAction<string>>;
  setGenProgress: React.Dispatch<React.SetStateAction<number>>;
  setHistory: React.Dispatch<React.SetStateAction<GeneratedImageArtifact[]>>;
  setSelectedArtifactId: React.Dispatch<React.SetStateAction<string | null>>;
  setStageViewMode: React.Dispatch<React.SetStateAction<'output' | 'editor'>>;
  recordPromptHistory: (
    rawPromptValue: string,
    negPromptValue: string,
    styleIdsValue: string[],
    intensityValue: ImageGenStyleIntensity,
    usedSeed: number,
    usedMode: ImageGenGenerationMode
  ) => void;
  onNotify?: (message: string) => void;
}

export function useImageGenPendingDraft({
  pendingPromptDraft,
  onClearPendingPromptDraft,
  llmSettings,
  settings,
  comfyCapabilities,
  connectionStatus,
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
  recordPromptHistory,
  onNotify,
}: UseImageGenPendingDraftArgs) {
  const onClearPendingDraftRef = useRef(onClearPendingPromptDraft);
  useEffect(() => {
    onClearPendingDraftRef.current = onClearPendingPromptDraft;
  }, [onClearPendingPromptDraft]);

  useEffect(() => {
    if (!pendingPromptDraft) return;
    const draft = pendingPromptDraft;
    onClearPendingDraftRef.current?.();

    if (draft.workflowPlan || (draft.workflowBrief && draft.workflowBrief.trim())) {
      const briefText = (draft.workflowPlan?.briefPrompt || draft.workflowBrief || '').trim();
      setStudioWorkMode('workflow');
      setWfError(null);
      void (async () => {
        try {
          const nextPlan =
            draft.workflowPlan ||
            (await planGalleryWorkflowWithLlm(llmSettings, briefText, {
              consistencyMode: draft.initImageDataUrl ? 'reference-edit' : wfConsistencyMode,
              hasReferenceImage: Boolean(draft.initImageDataUrl || wfReferenceDataUrl),
            }));
          if (draft.initImageDataUrl) {
            setWfReferenceDataUrl(draft.initImageDataUrl);
          }
          const expandedItems = expandWorkflowPlanToItems(nextPlan, undefined, width, height);
          setWfConsistencyMode(nextPlan.consistencyMode);
          setWfPlan(nextPlan);
          setWfAnchorOutputDataUrl('');
          setWfItems(expandedItems);
          setWfScriptText(workflowPlanToPromptScriptText(nextPlan));
          setWfScriptPrefix('');
          setWfScriptSuffix('');
          if (nextPlan.stages[0]?.aspectRatio) {
            setWfScriptRatio(nextPlan.stages[0].aspectRatio);
          }
          onNotify?.(
            `Loaded ${nextPlan.totalTargetImages}-image workflow across ${nextPlan.stages.length} stages`
          );
          const localNotReady =
            !isOnlineImageGenBackend(settings.backend) && connectionStatus !== 'ok';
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
        initImageDataUrl:
          nextMode === 'img2img' ? draft.initImageDataUrl || initImageDataUrl : undefined,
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
}
