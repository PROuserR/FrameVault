/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ImageGenRequestParams,
  type ImageGenResolutionMode,
  mapDimensionsToGeminiAspectRatio,
  type ReferenceImageSlot,
  resolveImageGenTargetDimensions,
  selectGeminiTierForDimensions,
} from '@/utils/image-gen/localImageGenConfig';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import type {
  Img2ImgEditSubMode,
  InpaintSettings,
  OutpaintGeometry,
} from '@/utils/image-gen/inpaintOutpaintLogic';

export interface BuildSingleGenerateRequestInput {
  prompt: string;
  negativePrompt: string;
  compiledPrompt: string;
  compiledNegativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  mode: ImageGenGenerationMode;
  uiMode: ImageGenUiMode;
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
  sourceNaturalSize: { width: number; height: number } | null;
  width: number;
  height: number;
  enforceCustomExactPixels: boolean;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  defaultScheduler: string;
  seed: number;
  batchCount: number;
  denoisingStrength: number;
  extraReferences: ReferenceImageSlot[];
  isOnlineBackend: boolean;
  geminiImageSize: ImageGenEndpointSettings['geminiImageSize'];
}

export type BuildSingleGenerateRequestResult =
  | {
      ok: true;
      reqParams: ImageGenRequestParams;
      rawPrompt: string;
      styleIds: string[];
      styleIntensityValue?: ImageGenStyleIntensity;
      isSingleCanvasEdit: boolean;
    }
  | {
      ok: false;
      error: string;
      focusEditor?: boolean;
    };

export function buildSingleGenerateRequestPayload(
  input: BuildSingleGenerateRequestInput
): BuildSingleGenerateRequestResult {
  if (!input.prompt.trim()) {
    return {
      ok: false,
      error: 'Enter a prompt describing the image you want to generate.',
    };
  }
  if (input.mode === 'img2img' && !input.initImageDataUrl) {
    return {
      ok: false,
      error: 'Upload, drop, or Ctrl+V paste a reference image for AI Edit.',
    };
  }
  const isPromptOnlyMode = input.uiMode === 'simple';
  if (
    !isPromptOnlyMode &&
    input.mode === 'img2img' &&
    input.img2imgInputMode === 'single' &&
    input.img2imgSubMode === 'inpaint' &&
    !input.inpaintMaskDataUrl
  ) {
    return {
      ok: false,
      error: 'Paint with Brush or draw a Box / Rect on the image canvas to create an Inpaint mask.',
      focusEditor: true,
    };
  }
  if (
    !isPromptOnlyMode &&
    input.mode === 'img2img' &&
    input.img2imgInputMode === 'single' &&
    input.img2imgSubMode === 'outpaint' &&
    (!input.outpaintGeo?.hasExpansion ||
      !input.outpaintCompositeDataUrl ||
      !input.outpaintMaskDataUrl)
  ) {
    return {
      ok: false,
      error: 'Expand at least one edge (Top, Bottom, Left, or Right) or click an Outpaint preset first.',
      focusEditor: true,
    };
  }

  const effectivePrompt = isPromptOnlyMode
    ? input.prompt.trim()
    : input.compiledPrompt || input.prompt.trim();
  const effectiveNegative = isPromptOnlyMode
    ? ''
    : input.compiledNegativePrompt || input.negativePrompt.trim();

  const isSingleInpaint =
    !isPromptOnlyMode &&
    input.mode === 'img2img' &&
    input.img2imgInputMode === 'single' &&
    input.img2imgSubMode === 'inpaint';
  const isSingleOutpaint =
    !isPromptOnlyMode &&
    input.mode === 'img2img' &&
    input.img2imgInputMode === 'single' &&
    input.img2imgSubMode === 'outpaint';

  const resolvedDims = resolveImageGenTargetDimensions({
    mode: input.mode,
    img2imgInputMode: isPromptOnlyMode ? 'single' : input.img2imgInputMode,
    img2imgSubMode: isPromptOnlyMode ? 'standard' : input.img2imgSubMode,
    resolutionMode: isPromptOnlyMode ? 'original' : input.img2imgResolutionMode,
    sourceNaturalSize: input.sourceNaturalSize,
    outpaintTargetSize:
      isSingleOutpaint && input.outpaintGeo
        ? { width: input.outpaintGeo.targetWidth, height: input.outpaintGeo.targetHeight }
        : null,
    customWidth: input.width,
    customHeight: input.height,
    enforceCustomExactPixels: input.enforceCustomExactPixels,
  });

  const effectiveInitUrl = isSingleOutpaint
    ? input.outpaintCompositeDataUrl
    : input.mode === 'img2img'
      ? input.initImageDataUrl
      : undefined;
  const effectiveMaskUrl = isSingleOutpaint
    ? input.outpaintMaskDataUrl
    : isSingleInpaint
      ? input.inpaintMaskDataUrl
      : undefined;

  const reqParams: ImageGenRequestParams = {
    mode: input.mode,
    img2imgSubMode:
      !isPromptOnlyMode && input.mode === 'img2img' && input.img2imgInputMode === 'single'
        ? input.img2imgSubMode
        : 'standard',
    prompt: effectivePrompt,
    negativePrompt: effectiveNegative,
    width: resolvedDims.width,
    height: resolvedDims.height,
    preserveExactResolution: resolvedDims.preserveExactResolution,
    targetPixelWidth: resolvedDims.targetPixelWidth,
    targetPixelHeight: resolvedDims.targetPixelHeight,
    steps: input.steps,
    cfgScale: input.cfgScale,
    sampler: input.sampler,
    scheduler: isPromptOnlyMode ? input.defaultScheduler : input.scheduler,
    seed: isPromptOnlyMode ? -1 : input.seed,
    batchCount: isPromptOnlyMode ? 1 : input.batchCount,
    denoisingStrength: input.denoisingStrength,
    initImageDataUrl: effectiveInitUrl,
    ...(effectiveMaskUrl ? { maskDataUrl: effectiveMaskUrl } : {}),
    ...(isSingleInpaint
      ? {
          inpaintMaskBlur: input.inpaintSettings.maskBlur,
          inpaintingFill: input.inpaintSettings.inpaintingFill,
          inpaintFullRes: input.inpaintSettings.inpaintFullRes,
          inpaintFullResPadding: input.inpaintSettings.inpaintFullResPadding,
          inpaintInvertMask: input.inpaintSettings.invertMask,
        }
      : {}),
    ...(isSingleOutpaint && input.outpaintGeo
      ? {
          inpaintMaskBlur: input.outpaintFeather,
          inpaintingFill: 0 as const,
          outpaintPadding: input.outpaintGeo.padding,
        }
      : {}),
    extraReferences:
      input.mode === 'img2img' && input.extraReferences.length > 0
        ? input.extraReferences
        : undefined,
    aspectRatio: input.isOnlineBackend
      ? mapDimensionsToGeminiAspectRatio(
          resolvedDims.targetPixelWidth,
          resolvedDims.targetPixelHeight
        )
      : undefined,
    imageSize: input.isOnlineBackend
      ? selectGeminiTierForDimensions(
          resolvedDims.targetPixelWidth,
          resolvedDims.targetPixelHeight,
          input.geminiImageSize || '1K'
        )
      : undefined,
  };

  return {
    ok: true,
    reqParams,
    rawPrompt: input.prompt.trim(),
    styleIds: [...input.selectedStyleIds],
    styleIntensityValue: input.selectedStyleIds.length > 0 ? input.styleIntensity : undefined,
    isSingleCanvasEdit: isSingleInpaint || isSingleOutpaint,
  };
}
