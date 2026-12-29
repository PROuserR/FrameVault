/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ComfyUI /object_info capability parsing, option matching, and pipeline/model resolution.
 */

import type { DiscoveredImageGenModel } from '@/utils/image-gen/localImageGenConfig';
import type { ComfyPipelinePreset, ComfyServerCapabilities } from './comfyTypesAndPresets';

function extractStringOptions(nodeInfo: any, fieldName: string): string[] {
  const options = nodeInfo?.input?.required?.[fieldName]?.[0];
  if (!Array.isArray(options)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of options) {
    const clean = String(item || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function extractOptionalFieldExists(nodeInfo: any, fieldName: string): boolean | undefined {
  if (!nodeInfo?.input) return undefined;
  if (nodeInfo.input.required && fieldName in nodeInfo.input.required) return true;
  if (nodeInfo.input.optional && fieldName in nodeInfo.input.optional) return true;
  return false;
}

export function parseComfyServerCapabilities(objectInfo: unknown): {
  capabilities: ComfyServerCapabilities;
  models: DiscoveredImageGenModel[];
} {
  const root =
    objectInfo && typeof objectInfo === 'object' ? (objectInfo as Record<string, any>) : {};

  const checkpointModels = extractStringOptions(root.CheckpointLoaderSimple, 'ckpt_name');
  const unetLoaderModels = extractStringOptions(root.UNETLoader, 'unet_name');
  const diffusionModels = extractStringOptions(root.DiffusionModelLoader, 'model_name');
  const unetModels = [...unetLoaderModels, ...diffusionModels].filter(
    (v, idx, arr) => arr.indexOf(v) === idx
  );
  const unetWeightDtypes = extractStringOptions(root.UNETLoader, 'weight_dtype');
  const ggufModels = extractStringOptions(root.UnetLoaderGGUF, 'unet_name');
  const ggufClipModels = [
    ...extractStringOptions(root.CLIPLoaderGGUF, 'clip_name'),
    ...extractStringOptions(root.DualCLIPLoaderGGUF, 'clip_name1'),
    ...extractStringOptions(root.DualCLIPLoaderGGUF, 'clip_name2'),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const clipModels = [
    ...extractStringOptions(root.CLIPLoader, 'clip_name'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name1'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name2'),
    ...ggufClipModels,
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const clipHasDeviceInput = extractOptionalFieldExists(root.CLIPLoader, 'device');
  const vaeModels = extractStringOptions(root.VAELoader, 'vae_name');
  const samplers = extractStringOptions(root.KSampler, 'sampler_name');
  const schedulers = extractStringOptions(root.KSampler, 'scheduler');
  const supportedClipTypes = [
    ...extractStringOptions(root.CLIPLoader, 'type'),
    ...extractStringOptions(root.CLIPLoaderGGUF, 'type'),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);

  const qwenEditNode: ComfyServerCapabilities['qwenEditNode'] =
    root.TextEncodeQwenImageEditPlus
      ? 'TextEncodeQwenImageEditPlus'
      : root.TextEncodeQwenImageEdit
        ? 'TextEncodeQwenImageEdit'
        : null;

  const models: DiscoveredImageGenModel[] = [];
  const seenModelIds = new Set<string>();

  const pushModel = (id: string, badge?: string) => {
    const clean = id.trim();
    if (!clean || seenModelIds.has(clean)) return;
    seenModelIds.add(clean);
    models.push({
      id: clean,
      label: badge ? `${clean} (${badge})` : clean,
    });
  };

  for (const id of unetModels) {
    pushModel(id, /qwen/i.test(id) ? 'Qwen / UNET' : /flux/i.test(id) ? 'Flux / UNET' : 'UNET');
  }
  for (const id of ggufModels) {
    pushModel(id, 'GGUF');
  }
  for (const id of checkpointModels) {
    pushModel(id, unetModels.length > 0 || ggufModels.length > 0 ? 'Checkpoint' : undefined);
  }

  return {
    capabilities: {
      checkpointModels,
      unetModels,
      unetLoaderModels,
      diffusionModels,
      unetWeightDtypes,
      ggufModels,
      clipModels,
      ggufClipModels,
      clipHasDeviceInput,
      vaeModels,
      samplers,
      schedulers,
      qwenEditNode,
      hasAuraFlow: Boolean(root.ModelSamplingAuraFlow),
      hasFluxGuidance: Boolean(root.FluxGuidance),
      hasReferenceLatent: Boolean(root.ReferenceLatent),
      hasEmptySd3Latent: Boolean(root.EmptySD3LatentImage),
      supportedClipTypes,
    },
    models,
  };
}

function getComfyBasename(value: string): string {
  const normalized = String(value || '').trim().replace(/\\/g, '/');
  const parts = normalized.split('/');
  return (parts[parts.length - 1] || normalized).toLowerCase();
}

export function matchComfyOption(requested: string, validList?: string[] | null): string | null {
  if (!Array.isArray(validList) || validList.length === 0) return null;
  const clean = String(requested || '').trim();
  if (!clean) return null;
  if (validList.includes(clean)) return clean;

  const lower = clean.toLowerCase();
  const caseMatch = validList.find((item) => item.toLowerCase() === lower);
  if (caseMatch) return caseMatch;

  const normalized = clean.replace(/\\/g, '/').toLowerCase();
  const slashMatch = validList.find((item) => item.replace(/\\/g, '/').toLowerCase() === normalized);
  if (slashMatch) return slashMatch;

  const reqBase = getComfyBasename(clean);
  if (reqBase) {
    const baseMatch = validList.find((item) => getComfyBasename(item) === reqBase);
    if (baseMatch) return baseMatch;
  }
  return null;
}

export function resolveValidComfyOption(
  requested: string,
  validList?: string[] | null,
  fallbackPredicates?: Array<(item: string) => boolean>
): string {
  const clean = String(requested || '').trim();
  if (!Array.isArray(validList) || validList.length === 0) {
    return clean;
  }
  const matched = matchComfyOption(clean, validList);
  if (matched) return matched;

  if (fallbackPredicates) {
    for (const pred of fallbackPredicates) {
      const hit = validList.find(pred);
      if (hit) return hit;
    }
  }
  return validList[0];
}

export type ComfyModelLoaderType =
  | 'UNETLoader'
  | 'UnetLoaderGGUF'
  | 'DiffusionModelLoader'
  | 'CheckpointLoaderSimple';

export function resolveComfyModelAndLoader(
  requestedModel: string,
  pipeline: Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'> | 'auto',
  capabilities?: Partial<ComfyServerCapabilities> | null
): { modelName: string; loaderType: ComfyModelLoaderType } {
  const clean = String(requestedModel || '').trim();
  const unetLoaderList = capabilities?.unetLoaderModels ?? capabilities?.unetModels ?? [];
  const diffusionList = capabilities?.diffusionModels ?? [];
  const ggufList = capabilities?.ggufModels ?? [];
  const ckptList = capabilities?.checkpointModels ?? [];

  const hasAnyDiscovered =
    unetLoaderList.length > 0 ||
    diffusionList.length > 0 ||
    ggufList.length > 0 ||
    ckptList.length > 0;

  if (!hasAnyDiscovered) {
    if (pipeline === 'checkpoint') {
      return {
        modelName: clean || 'v1-5-pruned-emaonly.safetensors',
        loaderType: 'CheckpointLoaderSimple',
      };
    }
    if (/\.gguf$/i.test(clean)) {
      return { modelName: clean, loaderType: 'UnetLoaderGGUF' };
    }
    return {
      modelName:
        clean ||
        (pipeline === 'qwen-image'
          ? 'qwen_image_edit_fp8_e4m3fn.safetensors'
          : 'flux1-dev.safetensors'),
      loaderType: 'UNETLoader',
    };
  }

  // 1. Try matching requestedModel cleanly against each discovered ComfyUI loader list
  if (clean) {
    if (pipeline === 'checkpoint') {
      const ckptHit = matchComfyOption(clean, ckptList);
      if (ckptHit) return { modelName: ckptHit, loaderType: 'CheckpointLoaderSimple' };
    }

    if (/\.gguf$/i.test(clean)) {
      const ggufHit = matchComfyOption(clean, ggufList);
      if (ggufHit) return { modelName: ggufHit, loaderType: 'UnetLoaderGGUF' };
    }

    const unetHit = matchComfyOption(clean, unetLoaderList);
    if (unetHit) return { modelName: unetHit, loaderType: 'UNETLoader' };

    const diffHit = matchComfyOption(clean, diffusionList);
    if (diffHit) return { modelName: diffHit, loaderType: 'DiffusionModelLoader' };

    const ggufHit = matchComfyOption(clean, ggufList);
    if (ggufHit) return { modelName: ggufHit, loaderType: 'UnetLoaderGGUF' };

    const ckptHit = matchComfyOption(clean, ckptList);
    if (ckptHit) return { modelName: ckptHit, loaderType: 'CheckpointLoaderSimple' };
  }

  // 2. Requested model was empty or missing from server: pick best valid model from server
  const pickMatchingFromBuckets = (pattern: RegExp) => {
    const u = unetLoaderList.find((m) => pattern.test(m));
    if (u) return { modelName: u, loaderType: 'UNETLoader' as const };
    const g = ggufList.find((m) => pattern.test(m));
    if (g) return { modelName: g, loaderType: 'UnetLoaderGGUF' as const };
    const d = diffusionList.find((m) => pattern.test(m));
    if (d) return { modelName: d, loaderType: 'DiffusionModelLoader' as const };
    const c = ckptList.find((m) => pattern.test(m));
    if (c) return { modelName: c, loaderType: 'CheckpointLoaderSimple' as const };
    return null;
  };

  if (pipeline === 'qwen-image') {
    const qwenHit = pickMatchingFromBuckets(/qwen/i);
    if (qwenHit) return qwenHit;
  } else if (pipeline === 'flux-unet') {
    const fluxHit = pickMatchingFromBuckets(/flux/i);
    if (fluxHit) return fluxHit;
  } else if (pipeline === 'checkpoint' && ckptList.length > 0) {
    return { modelName: ckptList[0], loaderType: 'CheckpointLoaderSimple' };
  }

  if (unetLoaderList.length > 0) {
    return { modelName: unetLoaderList[0], loaderType: 'UNETLoader' };
  }
  if (ggufList.length > 0) {
    return { modelName: ggufList[0], loaderType: 'UnetLoaderGGUF' };
  }
  if (diffusionList.length > 0) {
    return { modelName: diffusionList[0], loaderType: 'DiffusionModelLoader' };
  }
  return { modelName: ckptList[0], loaderType: 'CheckpointLoaderSimple' };
}

export function detectComfyPipelineFromModel(
  modelName: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'> {
  const clean = String(modelName || '').trim();
  const lower = clean.toLowerCase();

  const inUnetOrGguf =
    Boolean(matchComfyOption(clean, capabilities?.unetLoaderModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.unetModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.diffusionModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.ggufModels));
  const inCheckpoint = Boolean(matchComfyOption(clean, capabilities?.checkpointModels));

  if (inCheckpoint && !inUnetOrGguf) {
    return 'checkpoint';
  }

  if (lower.includes('qwen')) {
    return 'qwen-image';
  }
  if (lower.includes('flux')) {
    return 'flux-unet';
  }

  if (inUnetOrGguf) {
    return 'flux-unet';
  }

  if (inCheckpoint) {
    return 'checkpoint';
  }

  if (
    !clean &&
    capabilities &&
    (capabilities.unetModels?.some((m) => /qwen/i.test(m)) ||
      capabilities.ggufModels?.some((m) => /qwen/i.test(m))) &&
    (capabilities.checkpointModels?.length ?? 0) === 0
  ) {
    return 'qwen-image';
  }

  return 'checkpoint';
}

export function pickBestClipForPipeline(
  pipeline: 'qwen-image' | 'flux-unet',
  clipModels: string[],
  currentClip?: string
): string {
  const cleanCurrent = (currentClip || '').trim();
  if (cleanCurrent) {
    if (clipModels.length === 0) return cleanCurrent;
    const matched = matchComfyOption(cleanCurrent, clipModels);
    if (matched) return matched;
  }
  if (pipeline === 'qwen-image') {
    const match =
      clipModels.find((c) => /qwen.*vl|qwen_2\.5/i.test(c)) ||
      clipModels.find((c) => /qwen/i.test(c)) ||
      clipModels[0];
    return match || cleanCurrent || 'qwen_2.5_vl_7b_fp8_scaled.safetensors';
  }
  const fluxMatch =
    clipModels.find((c) => /t5xxl/i.test(c)) ||
    clipModels.find((c) => /clip_l/i.test(c)) ||
    clipModels[0];
  return fluxMatch || cleanCurrent || 't5xxl_fp8_e4m3fn.safetensors';
}

export function pickBestVaeForPipeline(
  pipeline: 'qwen-image' | 'flux-unet',
  vaeModels: string[],
  currentVae?: string
): string {
  const cleanCurrent = (currentVae || '').trim();
  if (cleanCurrent) {
    if (vaeModels.length === 0) return cleanCurrent;
    const matched = matchComfyOption(cleanCurrent, vaeModels);
    if (matched) return matched;
  }
  if (pipeline === 'qwen-image') {
    const match =
      vaeModels.find((v) => /qwen/i.test(v)) ||
      vaeModels.find((v) => /wan/i.test(v)) ||
      vaeModels[0];
    return match || cleanCurrent || 'qwen_image_vae.safetensors';
  }
  const fluxMatch =
    vaeModels.find((v) => /(^|\/|_)ae\.safetensors/i.test(v)) ||
    vaeModels.find((v) => /flux/i.test(v)) ||
    vaeModels[0];
  return fluxMatch || cleanCurrent || 'ae.safetensors';
}
