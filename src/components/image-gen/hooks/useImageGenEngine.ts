'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Manages ImageGenStudio endpoint settings, backend switching, model auto-tuning,
 * ComfyUI capability probing, and aspect-ratio presets.
 */

import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import {
  DEFAULT_IMAGE_GEN_SETTINGS,
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DEFAULT_SCHEDULERS_BY_BACKEND,
  getDefaultBaseUrlForBackend,
  IMAGE_GEN_BACKEND_PRESETS,
  normalizeImageGenBaseUrl,
  ONLINE_GEMINI_IMAGE_MODELS,
  sanitizeCustomEndpointPath,
  type DiscoveredImageGenModel,
  type ImageGenBackendType,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ImageGenResolutionMode,
} from '@/utils/image-gen/localImageGenConfig';
import { useAiSettingsStore } from '@/stores/useAiSettingsStore';
import {
  detectComfyPipelineFromModel,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  type ComfyServerCapabilities,
} from '@/utils/image-gen/comfyWorkflowUtils';
import { discoverImageGenModels } from '@/utils/image-gen/localImageGenClient';
import { resolveRecommendedModelSettings } from '@/utils/image-gen/imageGenModelPresets';
import type { FamousAspectPreset } from '@/utils/image-gen/famousAspectPresets';

interface UseImageGenEngineParams {
  settings: ImageGenEndpointSettings;
  setSettings: Dispatch<SetStateAction<ImageGenEndpointSettings>>;
  comfyCapabilities: ComfyServerCapabilities | null;
  setComfyCapabilities: Dispatch<SetStateAction<ComfyServerCapabilities | null>>;
  mode: ImageGenGenerationMode;
  width: number;
  height: number;
  setWidth: Dispatch<SetStateAction<number>>;
  setHeight: Dispatch<SetStateAction<number>>;
  setSteps: Dispatch<SetStateAction<number>>;
  setCfgScale: Dispatch<SetStateAction<number>>;
  setSampler: Dispatch<SetStateAction<string>>;
  setScheduler: Dispatch<SetStateAction<string>>;
  setDenoisingStrength: Dispatch<SetStateAction<number>>;
  setIsAutoTuned: Dispatch<SetStateAction<boolean>>;
  setActiveFamousPresetId: Dispatch<SetStateAction<string | null>>;
  setImg2imgResolutionMode: Dispatch<SetStateAction<ImageGenResolutionMode>>;
  availableSamplers: string[];
  setAvailableSamplers: Dispatch<SetStateAction<string[]>>;
  availableSchedulers: string[];
  setAvailableSchedulers: Dispatch<SetStateAction<string[]>>;
  setDiscoveredModels: Dispatch<SetStateAction<DiscoveredImageGenModel[]>>;
  setOnlineConfigured: Dispatch<SetStateAction<boolean | null>>;
  setConnectionState: Dispatch<
    SetStateAction<{
      status: 'idle' | 'ok' | 'error';
      message: string;
      transport?: 'browser-direct' | 'server-proxy';
    }>
  >;
  onNotify?: (message: string) => void;
}

export function useImageGenEngine(params: UseImageGenEngineParams) {
  const {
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
  } = params;

  const [isProbing, setIsProbing] = useState<boolean>(false);

  const updateSettings = useCallback(
    (next: ImageGenEndpointSettings) => {
      const saved = useAiSettingsStore.getState().setImageGenSettings(next);
      setSettings(saved);
    },
    [setSettings]
  );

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
    [
      availableSamplers,
      availableSchedulers,
      comfyCapabilities,
      mode,
      setSteps,
      setCfgScale,
      setSampler,
      setScheduler,
      setDenoisingStrength,
      setWidth,
      setHeight,
      setIsAutoTuned,
    ]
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

  return {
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
  };
}
