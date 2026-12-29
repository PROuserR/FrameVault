'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import {
  IMAGE_GEN_BACKEND_PRESETS,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type { BatchQueueItem } from '@/utils/image-gen/batchImageGenLogic';
import {
  ensureImageDataUrlInBrowser,
  runPromptArchitectWithLlm,
} from '@/utils/assistant/customLlmClient';
import type { CustomLlmSettings } from '@/utils/assistant/customLlmConfig';
import {
  getDimensionsForAspectRatio,
  type PromptVariationItem,
} from '@/utils/image-gen/promptArchitectLogic';

export interface PromptUndoSnapshot {
  prompt: string;
  negativePrompt: string;
  styleIds: string[];
  intensity: ImageGenStyleIntensity;
  width: number;
  height: number;
}

export interface UseImageGenPromptDirectorArgs {
  llmSettings: CustomLlmSettings;
  settings: ImageGenEndpointSettings;
  activeChatLlmLabel: string;
  mode: ImageGenGenerationMode;
  img2imgInputMode: 'single' | 'batch';
  initImageDataUrl: string;
  batchQueue: BatchQueueItem[];
  extraReferences: ReferenceImageSlot[];
  prompt: string;
  negativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  width: number;
  height: number;
  isEnhancingPrompt: boolean;
  isGenerating: boolean;
  promptAbortRef: React.MutableRefObject<AbortController | null>;
  promptUndoSnapshotRef: React.MutableRefObject<PromptUndoSnapshot | null>;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  setNegativePrompt: React.Dispatch<React.SetStateAction<string>>;
  setSelectedStyleIds: React.Dispatch<React.SetStateAction<string[]>>;
  setStyleIntensity: React.Dispatch<React.SetStateAction<ImageGenStyleIntensity>>;
  setWidth: React.Dispatch<React.SetStateAction<number>>;
  setHeight: React.Dispatch<React.SetStateAction<number>>;
  setIsEnhancingPrompt: React.Dispatch<React.SetStateAction<boolean>>;
  setPromptEnhanceStatus: React.Dispatch<React.SetStateAction<string>>;
  setPromptDirectorError: React.Dispatch<React.SetStateAction<string | null>>;
  setPromptDirectorNotice: React.Dispatch<
    React.SetStateAction<{ sourceLabel: string; rationale: string } | null>
  >;
  setPromptVariations: React.Dispatch<React.SetStateAction<PromptVariationItem[]>>;
  onNotify?: (message: string) => void;
}

export function useImageGenPromptDirector({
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
}: UseImageGenPromptDirectorArgs) {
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

  return {
    applyDirectorSuggestion,
    handleRunPromptArchitect,
    handleUndoPromptEnhancement,
  };
}
