'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiagnosticsSection } from '@/components/settings/DiagnosticsSection';
import { SqliteBackupSection } from '@/components/settings/SqliteBackupSection';
import {
  BookmarkCheck,
  Check,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  ImagePlus,
  Moon,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Server,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_ACCENT_OPTIONS,
  STUDIO_FONT_PAIRINGS,
  STUDIO_THEME_PRESETS,
  StudioAccentId,
  StudioDensityStyle,
  StudioFontPairingId,
  StudioRadiusStyle,
  StudioThemeConfig,
  StudioThemeId,
  resolveEffectiveStudioTheme,
} from '@/utils/settings/studioThemes';
import {
  CustomLlmSettings,
  DEFAULT_CUSTOM_LLM_SETTINGS,
} from '@/utils/assistant/customLlmConfig';
import {
  DEFAULT_IMAGE_GEN_SETTINGS,
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DEFAULT_SCHEDULERS_BY_BACKEND,
  DiscoveredImageGenModel,
  IMAGE_GEN_BACKEND_PRESETS,
  ImageGenBackendType,
  ImageGenEndpointSettings,
  ONLINE_GEMINI_IMAGE_MODELS,
  getDefaultBaseUrlForBackend,
  isOnlineImageGenBackend,
  loadImageGenSettings,
  normalizeImageGenBaseUrl,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
} from '@/utils/image-gen/localImageGenConfig';
import { useAiSettingsStore } from '@/stores/useAiSettingsStore';
import {
  type ComfyAutoBindOptions,
  ComfyPipelinePreset,
  type ComfyServerCapabilities,
  DEFAULT_COMFY_AUTO_BIND,
  detectComfyPipelineFromModel,
  inspectComfyWorkflow,
  loadCachedComfyCapabilities,
  loadSavedComfyWorkflows,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  type SavedComfyWorkflowPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import { discoverImageGenModels } from '@/utils/image-gen/localImageGenClient';
import {
  QUICK_LOCAL_MODEL_SUGGESTIONS,
  resolveRecommendedModelSettings,
} from '@/utils/image-gen/imageGenModelPresets';
import {
  BATCH_EXPORT_PRESETS_EVENT,
  BatchExportPreset,
  BatchExportPresetsEventDetail,
  NAMING_TEMPLATE_TOKENS,
  deleteBatchExportPreset,
  formatPresetSummary,
  getActiveExportPreset,
  loadBatchExportPresets,
  previewPresetFilename,
  setActiveExportPresetId,
  upsertBatchExportPreset,
} from '@/utils/editor/batchExportPresets';
import type { OutputFormat, ResizeFit, ResizeMode } from '@/utils/editor/imageTransformLogic';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import {
  ResetSettingsScope,
  SETTINGS_SECTIONS,
  SettingsFilterTab,
  filterSettingsSections,
  getStorageFootprintSummary,
  resetSettingsScope,
} from '@/utils/settings/settingsConfigLogic';
import {
  DEFAULT_EXPORT_PRESETS,
} from '@/utils/editor/batchExportPresets';
import {
  deleteWorkspaceSettingsFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import { LlmProviderPanel } from '@/components/assistant/LlmProviderPanel';
import { LocalAccountCard } from '@/components/settings/LocalAccountCard';
import { SettingsExportPresetsSection, emptyExportDraft, type ExportPresetDraft } from '@/components/settings/SettingsExportPresetsSection';
import { EngineConnectorPanel } from '@/components/image-gen/EngineConnectorPanel';
import type { WorkspaceTabId } from '@/components/layout/Header';
import type { NotificationInput } from '@/utils/core/notificationLogic';

interface SettingsStudioProps {
  themeConfig: StudioThemeConfig;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onToggleLightDark: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapsed: () => void;
  showCapturePreviews: boolean;
  onToggleCapturePreviews: () => void;
  relayUrl: string;
  onRelayUrlChange: (val: string) => void;
  instagramSession: string;
  onInstagramSessionChange: (val: string) => void;
  instagramMaxPosts: number;
  onInstagramMaxPostsChange: (val: number) => void;
  onExportProjectZip: () => void;
  isExportingZip: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenSetupWizard?: () => void;
  onOpenSetupDocs?: () => void;
  requestedSectionTarget?: {
    id: 'settings-section-account' | 'settings-section-backup' | 'settings-section-diagnostics';
    nonce: number;
  } | null;
  onNotify?: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

const PRESET_SWATCH_CLASSES: Record<
  StudioThemeId,
  { canvasBg: string; cardBg: string; accentBg: string }
> = {
  'obsidian-atelier': {
    canvasBg: 'bg-[#09090B]',
    cardBg: 'bg-[#17171C]',
    accentBg: 'bg-[#3B6CFF]',
  },
  'midnight-indigo': {
    canvasBg: 'bg-[#070B14]',
    cardBg: 'bg-[#121B2E]',
    accentBg: 'bg-[#0EA5E9]',
  },
  'amber-darkroom': {
    canvasBg: 'bg-[#0D0A08]',
    cardBg: 'bg-[#201A15]',
    accentBg: 'bg-[#D97706]',
  },
  'forest-studio': {
    canvasBg: 'bg-[#070D0B]',
    cardBg: 'bg-[#14201C]',
    accentBg: 'bg-[#10B981]',
  },
  'archival-paper': {
    canvasBg: 'bg-[#F6F6F4]',
    cardBg: 'bg-[#FFFFFF]',
    accentBg: 'bg-[#2F6BFF]',
  },
  'gallery-monograph': {
    canvasBg: 'bg-[#F4F1EA]',
    cardBg: 'bg-[#FDFBF7]',
    accentBg: 'bg-[#E11D48]',
  },
  'liquid-glass': {
    canvasBg: 'bg-gradient-to-br from-[#DCEBFF] via-[#EEF3FC] to-[#F3E8FF]',
    cardBg: 'bg-white/75 ring-1 ring-white/90',
    accentBg: 'bg-[#007AFF]',
  },
  'liquid-glass-dark': {
    canvasBg: 'bg-gradient-to-br from-[#06122B] via-[#0B1633] to-[#1A1038]',
    cardBg: 'bg-white/20 ring-1 ring-white/30',
    accentBg: 'bg-[#0A84FF]',
  },
};

const ACCENT_SWATCH_CLASSES: Record<Exclude<StudioAccentId, 'preset'>, string> = {
  cobalt: 'bg-[#3B6CFF]',
  sky: 'bg-[#0EA5E9]',
  amber: 'bg-[#D97706]',
  emerald: 'bg-[#10B981]',
  crimson: 'bg-[#E11D48]',
  violet: 'bg-[#7C3AED]',
};


export const SettingsStudio: React.FC<SettingsStudioProps> = ({
  themeConfig,
  onChangeThemeConfig,
  onToggleLightDark,
  isSidebarCollapsed,
  onToggleSidebarCollapsed,
  showCapturePreviews,
  onToggleCapturePreviews,
  relayUrl,
  onRelayUrlChange,
  instagramSession,
  onInstagramSessionChange,
  instagramMaxPosts,
  onInstagramMaxPostsChange,
  onExportProjectZip,
  isExportingZip,
  onSelectTab,
  onOpenSetupWizard,
  onOpenSetupDocs,
  requestedSectionTarget,
  onNotify,
}) => {
  const [sectionFilter, setSectionFilter] = useState<SettingsFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // LLM & Image Gen endpoint states shared globally via useAiSettingsStore
  const llmSettings = useAiSettingsStore((s) => s.customLlmSettings);
  const imgSettings = useAiSettingsStore((s) => s.imageGenSettings);
  const imageGenUiMode = useAiSettingsStore((s) => s.imageGenUiMode);
  const comfyCapabilities = useAiSettingsStore((s) => s.comfyCapabilities);
  const settingsRevision = useAiSettingsStore((s) => s.settingsRevision);
  const setComfyCapabilities = useCallback((caps: ComfyServerCapabilities | null) => {
    useAiSettingsStore.getState().setComfyCapabilities(caps);
  }, []);
  const [imgModels, setImgModels] = useState<DiscoveredImageGenModel[]>([]);
  const [imgTesting, setImgTesting] = useState(false);
  const [imgOnlineConfigured, setImgOnlineConfigured] = useState<boolean | null>(null);
  const [imgConnectionState, setImgConnectionState] = useState<{
    status: 'idle' | 'ok' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });
  const [isConnectorOpen, setIsConnectorOpen] = useState(true);
  const [showComfyWorkflowEditor, setShowComfyWorkflowEditor] = useState(false);
  const [availableSamplers, setAvailableSamplers] = useState<string[]>(() =>
    DEFAULT_SAMPLERS_BY_BACKEND[loadImageGenSettings().backend]
  );
  const [availableSchedulers, setAvailableSchedulers] = useState<string[]>(() => {
    const initial = loadImageGenSettings();
    const cached =
      initial.backend === 'comfyui' ? loadCachedComfyCapabilities(initial.baseUrl) : null;
    return cached?.schedulers?.length
      ? cached.schedulers
      : DEFAULT_SCHEDULERS_BY_BACKEND[initial.backend];
  });
  const [savedWorkflows, setSavedWorkflows] = useState<SavedComfyWorkflowPreset[]>(() =>
    loadSavedComfyWorkflows()
  );
  const [workflowSaveName, setWorkflowSaveName] = useState('');
  const workflowFileInputRef = useRef<HTMLInputElement | null>(null);

  // Export Presets synced globally
  const [exportPresets, setExportPresets] = useState<BatchExportPreset[]>(() =>
    loadBatchExportPresets()
  );
  const [activeExportPreset, setActiveExportPreset] = useState<BatchExportPreset | null>(() =>
    getActiveExportPreset()
  );
  const [isEditingPreset, setIsEditingPreset] = useState(false);
  const [presetDraft, setPresetDraft] = useState<ExportPresetDraft>(() => emptyExportDraft());
  const [presetError, setPresetError] = useState<string | null>(null);

  // Sensitive session cookie reveal + Reset all confirmation + storage ticker
  const [showIgCookie, setShowIgCookie] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [storageVersion, setStorageVersion] = useState(0);

  const effectiveTheme = useMemo(() => resolveEffectiveStudioTheme(themeConfig), [themeConfig]);
  const visibleSections = useMemo(
    () => filterSettingsSections(sectionFilter, searchQuery),
    [sectionFilter, searchQuery]
  );
  const visibleSectionIds = useMemo(
    () => new Set(visibleSections.map((s) => s.id)),
    [visibleSections]
  );

  const storageSummary = useMemo(() => {
    void storageVersion;
    return getStorageFootprintSummary(
      typeof window !== 'undefined' ? window.localStorage : null
    );
  }, [storageVersion, settingsRevision]);

  useEffect(() => {
    const onPresetsChanged = (e: Event) => {
      const detail = (e as CustomEvent<BatchExportPresetsEventDetail>).detail;
      if (detail) {
        setExportPresets(detail.presets);
        setActiveExportPreset(detail.activePreset);
        setStorageVersion((v) => v + 1);
      }
    };
    window.addEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
    return () => {
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
    };
  }, []);

  useEffect(() => {
    if (!requestedSectionTarget?.id) return;
    setSectionFilter('all');
    setSearchQuery('');
    const targetId = requestedSectionTarget.id;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [requestedSectionTarget]);

  useEffect(() => {
    if (!isOnlineImageGenBackend(imgSettings.backend)) return;
    let cancelled = false;
    void discoverImageGenModels(imgSettings).then((res) => {
      if (cancelled) return;
      if (imgSettings.backend === 'gemini') {
        setImgOnlineConfigured(res.ok);
      } else if (res.ok) {
        setImgModels(res.models);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [imgSettings]);

  const handleUpdateLlm = useCallback((next: CustomLlmSettings) => {
    useAiSettingsStore.getState().setCustomLlmSettings(next);
  }, []);

  const handleUpdateImg = useCallback((next: ImageGenEndpointSettings) => {
    useAiSettingsStore.getState().setImageGenSettings(next);
  }, []);

  const handleImgBackendSwitch = (backend: ImageGenBackendType) => {
    const preset = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === backend);
    const defaultUrl = getDefaultBaseUrlForBackend(backend);
    const prevWasDefault = IMAGE_GEN_BACKEND_PRESETS.some(
      (p) => normalizeImageGenBaseUrl(p.baseUrl, p.backend) === imgSettings.baseUrl
    );

    const nextSettings: ImageGenEndpointSettings = {
      ...imgSettings,
      backend,
      baseUrl:
        backend === 'gemini'
          ? ''
          : prevWasDefault || !imgSettings.baseUrl
            ? defaultUrl
            : imgSettings.baseUrl,
      customEndpointPath:
        preset?.customEndpointPath || imgSettings.customEndpointPath || '/generate',
      model:
        backend === 'gemini'
          ? ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === imgSettings.model)
            ? imgSettings.model
            : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
          : preset?.suggestedModel ?? imgSettings.model,
      geminiImageSize: imgSettings.geminiImageSize || '1K',
    };

    setImgConnectionState({ status: 'idle', message: '' });
    setImgModels([]);
    setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[backend]);
    setAvailableSchedulers(DEFAULT_SCHEDULERS_BY_BACKEND[backend]);
    if (backend === 'comfyui') {
      setComfyCapabilities(loadCachedComfyCapabilities(nextSettings.baseUrl));
    } else {
      setComfyCapabilities(null);
    }
    handleUpdateImg(nextSettings);
    if (backend === 'gemini') {
      setImgOnlineConfigured(null);
      void discoverImageGenModels(nextSettings).then((res) => {
        setImgOnlineConfigured(res.ok);
      });
    }
  };

  const applyImgModelSelectionWithAutoTuning = useCallback(
    (nextModel: string) => {
      const provisionalProfile = resolveRecommendedModelSettings({
        backend: imgSettings.backend,
        model: nextModel,
        comfyPipeline: imgSettings.comfyPipeline,
        availableSamplers,
        availableSchedulers,
        comfyCapabilities,
      });
      let nextSettings: ImageGenEndpointSettings = {
        ...imgSettings,
        model: nextModel,
      };
      if (
        imgSettings.backend === 'comfyui' &&
        imgSettings.comfyPipeline !== 'custom-json' &&
        provisionalProfile.isExplicitMatch &&
        provisionalProfile.comfyPipeline
      ) {
        const pipe = provisionalProfile.comfyPipeline;
        nextSettings = {
          ...nextSettings,
          comfyPipeline: imgSettings.comfyPipeline === 'auto' ? 'auto' : pipe,
          ...(comfyCapabilities && (pipe === 'qwen-image' || pipe === 'flux-unet')
            ? {
                comfyClipModel: pickBestClipForPipeline(
                  pipe,
                  comfyCapabilities.clipModels,
                  imgSettings.comfyClipModel
                ),
                comfyVaeModel: pickBestVaeForPipeline(
                  pipe,
                  comfyCapabilities.vaeModels,
                  imgSettings.comfyVaeModel
                ),
              }
            : {}),
        };
      }
      handleUpdateImg(nextSettings);
    },
    [imgSettings, availableSamplers, availableSchedulers, comfyCapabilities, handleUpdateImg]
  );

  const handleApplyRecommendedImgSettings = useCallback(
    (
      nextSettings: ImageGenEndpointSettings,
      samplers: string[],
      caps: ComfyServerCapabilities | null,
      schedulers: string[]
    ) => {
      setAvailableSamplers(samplers);
      setAvailableSchedulers(schedulers);
      if (caps !== undefined) setComfyCapabilities(caps);
      handleUpdateImg(nextSettings);
    },
    [handleUpdateImg]
  );

  const handleTestImgEngine = async () => {
    if (imgTesting || imgSettings.backend === 'gemini') return;
    setImgTesting(true);
    setImgConnectionState({ status: 'idle', message: '' });

    const normalizedUrl = normalizeImageGenBaseUrl(imgSettings.baseUrl, imgSettings.backend);
    const normalizedSettings: ImageGenEndpointSettings = {
      ...imgSettings,
      baseUrl: normalizedUrl,
      customEndpointPath:
        imgSettings.backend === 'custom-rest'
          ? sanitizeCustomEndpointPath(imgSettings.customEndpointPath)
          : imgSettings.customEndpointPath,
    };
    handleUpdateImg(normalizedSettings);

    const res = await discoverImageGenModels(normalizedSettings);
    setImgTesting(false);

    if (!res.ok) {
      setImgConnectionState({
        status: 'error',
        message: res.error || 'Could not reach the image generation endpoint.',
      });
      return;
    }

    setImgModels(res.models);
    if (res.comfyCapabilities) {
      setComfyCapabilities(res.comfyCapabilities);
    }
    if (res.samplers.length > 0) {
      setAvailableSamplers(res.samplers);
    }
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
    if (imgSettings.backend === 'comfyui' && res.comfyCapabilities) {
      const caps = res.comfyCapabilities;
      const effectivePipe =
        normalizedSettings.comfyPipeline === 'qwen-image' ||
        normalizedSettings.comfyPipeline === 'flux-unet' ||
        normalizedSettings.comfyPipeline === 'checkpoint'
          ? normalizedSettings.comfyPipeline
          : detectComfyPipelineFromModel(nextModel, caps);
      finalSettings = {
        ...normalizedSettings,
        model: nextModel,
        comfyClipModel:
          effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
            ? pickBestClipForPipeline(effectivePipe, caps.clipModels, normalizedSettings.comfyClipModel)
            : normalizedSettings.comfyClipModel,
        comfyVaeModel:
          effectivePipe === 'qwen-image' || effectivePipe === 'flux-unet'
            ? pickBestVaeForPipeline(effectivePipe, caps.vaeModels, normalizedSettings.comfyVaeModel)
            : normalizedSettings.comfyVaeModel,
      };
      handleUpdateImg(finalSettings);
    } else if (nextModel !== normalizedSettings.model) {
      finalSettings = { ...normalizedSettings, model: nextModel };
      handleUpdateImg(finalSettings);
    }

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

    setImgConnectionState({ status: 'ok', message: msg });
    onNotify?.(msg);
  };

  const handleResetImgEngineDefaults = () => {
    setImgModels([]);
    setComfyCapabilities(null);
    setImgConnectionState({ status: 'idle', message: '' });
    setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend]);
    setAvailableSchedulers(DEFAULT_SCHEDULERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend]);
    handleUpdateImg({ ...DEFAULT_IMAGE_GEN_SETTINGS });
    onNotify?.('Reset AI Image Studio endpoint to defaults.');
  };

  const handleWorkflowFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const check = inspectComfyWorkflow(text);
      if (!check.valid) {
        onNotify?.(check.error || 'Invalid ComfyUI API workflow JSON file.');
        return;
      }
      handleUpdateImg({
        ...imgSettings,
        backend: 'comfyui',
        comfyPipeline: 'custom-json',
        comfyWorkflowTemplate: text,
      });
      setShowComfyWorkflowEditor(true);
      onNotify?.(`Imported ComfyUI workflow "${file.name}" (${check.nodeCount} nodes).`);
    };
    reader.readAsText(file);
  };

  const handleSelectImageGenUiMode = (mode: ImageGenUiMode) => {
    useAiSettingsStore.getState().setImageGenUiMode(mode);
    onNotify?.(
      mode === 'simple'
        ? 'AI Image Gen set to Prompt-Only mode.'
        : 'AI Image Gen set to Advanced controls mode.'
    );
  };

  const presetDraftPreview = useMemo(() => {
    return previewPresetFilename(
      {
        outputFormat: presetDraft.outputFormat,
        quality: presetDraft.quality,
        namingTemplate: presetDraft.namingTemplate || '{name}',
        preserveSubfolders: presetDraft.preserveSubfolders,
        resize: {
          mode: presetDraft.resizeMode,
          width: presetDraft.width,
          height: presetDraft.height,
          maxEdge: presetDraft.maxEdge,
          percent: presetDraft.percent,
          lockAspect: presetDraft.lockAspect,
          fit: presetDraft.fit,
        },
      },
      'shoot/DSC_0412.JPG'
    );
  }, [presetDraft]);

  const handleApplyExportPreset = (preset: BatchExportPreset) => {
    const isSame = activeExportPreset?.id === preset.id;
    const next = setActiveExportPresetId(isSame ? null : preset.id);
    setActiveExportPreset(next);
    setStorageVersion((v) => v + 1);
    onNotify?.(
      next
        ? `Export preset "${next.name}" applied across studios.`
        : 'Cleared active batch export preset.'
    );
  };

  const handleSaveExportDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = presetDraft.name.trim();
    if (!cleanName) {
      setPresetError('Enter a preset name before saving.');
      return;
    }
    const cleanTemplate = presetDraft.namingTemplate.trim();
    if (!cleanTemplate) {
      setPresetError('Enter a naming template (for example: {index3}_{name}).');
      return;
    }
    const { saved } = upsertBatchExportPreset(
      {
        id: presetDraft.id,
        name: cleanName,
        outputFormat: presetDraft.outputFormat,
        quality: presetDraft.quality,
        archiveFormat: 'zip',
        resize: {
          mode: presetDraft.resizeMode,
          width: presetDraft.width,
          height: presetDraft.height,
          maxEdge: presetDraft.maxEdge,
          percent: presetDraft.percent,
          lockAspect: presetDraft.lockAspect,
          fit: presetDraft.fit,
        },
        namingTemplate: cleanTemplate,
        preserveSubfolders: presetDraft.preserveSubfolders,
      },
      true
    );
    setIsEditingPreset(false);
    setPresetError(null);
    setStorageVersion((v) => v + 1);
    onNotify?.(`Saved & applied export preset "${saved.name}".`);
  };

  const handleSelectiveReset = (scope: ResetSettingsScope) => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    resetSettingsScope(window.localStorage, scope);
    if (scope === 'presets' || scope === 'all') {
      const defaultPresets = DEFAULT_EXPORT_PRESETS.map((p) => ({
        ...p,
        resize: { ...p.resize },
      }));
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.batchExportPresets, defaultPresets, 0);
      deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.activeExportPresetId]);
    }
    if (scope === 'history' || scope === 'all') {
      deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.imageGenPromptHistory]);
    }
    if (scope === 'downloads' || scope === 'all') {
      deleteWorkspaceSettingsFromSqlite([
        SQLITE_KV_KEYS.pausedDirectSave,
        SQLITE_KV_KEYS.pausedArchive,
      ]);
    }
    if (scope === 'theme' || scope === 'all') {
      onChangeThemeConfig({ ...DEFAULT_STUDIO_THEME_CONFIG });
    }
    if (scope === 'ai' || scope === 'all') {
      const aiStore = useAiSettingsStore.getState();
      aiStore.setCustomLlmSettings({ ...DEFAULT_CUSTOM_LLM_SETTINGS }, { persist: false });
      aiStore.setImageGenSettings({ ...DEFAULT_IMAGE_GEN_SETTINGS }, { persist: false });
      setImgModels([]);
      setComfyCapabilities(null);
      setImgConnectionState({ status: 'idle', message: '' });
      setAvailableSamplers(DEFAULT_SAMPLERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend]);
      setAvailableSchedulers(DEFAULT_SCHEDULERS_BY_BACKEND[DEFAULT_IMAGE_GEN_SETTINGS.backend]);
    }
    if (scope === 'workspace' || scope === 'all') {
      useAiSettingsStore.getState().setImageGenUiMode('simple', { persist: false });
      if (isSidebarCollapsed) onToggleSidebarCollapsed();
      if (!showCapturePreviews) onToggleCapturePreviews();
      onRelayUrlChange('');
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenUiMode, 'simple', 0);
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.sidebarCollapsed, false, 0);
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.showCapturePreviews, true, 0);
      deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.relayUrl]);
      if (scope === 'all') {
        onInstagramSessionChange('');
        onInstagramMaxPostsChange(60);
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.instagramMaxPosts, 60, 0);
      }
    }
    setConfirmResetAll(false);
    setStorageVersion((v) => v + 1);
    const messages: Record<ResetSettingsScope, string> = {
      theme: 'Restored Obsidian Atelier default theme.',
      ai: 'Reset AI Assistant & Image Generation endpoints to defaults.',
      presets: 'Restored built-in Batch Export Presets.',
      workspace: 'Restored default workspace layout and Capture preferences.',
      history: 'Cleared saved AI Image Gen prompt history.',
      downloads: 'Cleared saved paused download checkpoints.',
      all: 'Restored all FrameVault settings and preferences to defaults.',
    };
    onNotify?.(messages[scope]);
  };

  const isOnlineImgBackend = isOnlineImageGenBackend(imgSettings.backend);
  const activeOnlineImgModelLabel =
    ONLINE_GEMINI_IMAGE_MODELS.find((m) => m.id === imgSettings.model)?.label ||
    imgSettings.model ||
    DEFAULT_ONLINE_GEMINI_IMAGE_MODEL;
  const activeComfyPipeline: ComfyPipelinePreset = imgSettings.comfyPipeline || 'auto';
  const resolvedComfyPipe: ComfyPipelinePreset =
    activeComfyPipeline === 'qwen-image' ||
    activeComfyPipeline === 'flux-unet' ||
    activeComfyPipeline === 'checkpoint'
      ? activeComfyPipeline
      : activeComfyPipeline === 'custom-json'
        ? 'custom-json'
        : imgSettings.comfyWorkflowTemplate.trim()
          ? 'custom-json'
          : detectComfyPipelineFromModel(imgSettings.model, comfyCapabilities);
  const imgWorkflowAnalysis =
    imgSettings.backend === 'comfyui' && imgSettings.comfyWorkflowTemplate.trim()
      ? inspectComfyWorkflow(imgSettings.comfyWorkflowTemplate)
      : null;
  const imgAutoBindConfig: ComfyAutoBindOptions = {
    ...DEFAULT_COMFY_AUTO_BIND,
    ...(imgSettings.comfyAutoBind || {}),
  };
  const activeImgModelProfile = resolveRecommendedModelSettings({
    backend: imgSettings.backend,
    model: imgSettings.model,
    comfyPipeline: imgSettings.comfyPipeline,
    availableSamplers,
    availableSchedulers,
    comfyCapabilities,
  });
  const quickImgModelPresets = QUICK_LOCAL_MODEL_SUGGESTIONS.filter((preset) =>
    preset.backends.includes(imgSettings.backend)
  );
  const effectiveImgTransport = resolveImageGenTransport(imgSettings);

  return (
    <div className="space-y-6" data-testid="settings-studio-root">
      {/* Page Header & Search/Filter Toolbar */}
      <section className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Settings &amp; Configuration
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] max-w-2xl">
              All FrameVault visual themes, local and online AI backends, batch export presets, capture preferences, and storage controls in one unified workspace.
            </p>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-[#8E909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter settings (theme, Ollama, WebP...)"
              aria-label="Filter settings"
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#8E909C] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8E909C] hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Segmented Navigation */}
        <div
          role="tablist"
          aria-label="Settings Categories"
          className="fv-mobile-rail flex flex-nowrap md:flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionFilter === 'all'}
            onClick={() => setSectionFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sectionFilter === 'all'
                ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            All Settings
          </button>
          {SETTINGS_SECTIONS.map((sec) => {
            const active = sectionFilter === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSectionFilter(sec.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {sec.title}
              </button>
            );
          })}
        </div>
      </section>

      {onOpenSetupWizard &&
        sectionFilter === 'all' &&
        (!searchQuery.trim() ||
          /setup|wizard|profile|customize|optimize/i.test(searchQuery.trim())) && (
          <section
            data-testid="settings-setup-wizard-card"
            className="fv-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[var(--fv-border)]"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-600/10 border border-blue-600/25 flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
                  Optional Setup Wizard
                </h2>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  Personalize FrameVault&apos;s theme, layout, AI engines, Data Saver previews, and default export preset in one guided flow.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="settings-open-setup-wizard"
              onClick={onOpenSetupWizard}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Run Setup Wizard</span>
            </button>
          </section>
        )}

      {visibleSections.length === 0 && (
        <section className="fv-surface rounded-2xl p-8 text-center space-y-2">
          <p className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
            No settings matched &ldquo;{searchQuery}&rdquo;
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Clear your search filter or switch back to All Settings to inspect every configuration option.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSectionFilter('all');
            }}
            className="mt-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            Show All Settings
          </button>
        </section>
      )}

      {/* SECTION 0: OPTIONAL LOCAL SQLITE ACCOUNT & PROFILE SYNC */}
      {visibleSectionIds.has('account') && (
        <LocalAccountCard
          onApplyTheme={onChangeThemeConfig}
          onApplySidebarCollapsed={(collapsed) => {
            if (collapsed !== isSidebarCollapsed) onToggleSidebarCollapsed();
          }}
          onApplyCapturePreviews={(show) => {
            if (show !== showCapturePreviews) onToggleCapturePreviews();
          }}
          onApplyRelayUrl={onRelayUrlChange}
          onProfileSynced={() => {
            setExportPresets(loadBatchExportPresets());
            setActiveExportPreset(getActiveExportPreset());
            setStorageVersion((t) => t + 1);
          }}
          onNotify={onNotify}
        />
      )}

      {/* SECTION 1: APPEARANCE & THEMES */}
      {visibleSectionIds.has('appearance') && (
        <section
          id="settings-section-appearance"
          aria-labelledby="settings-heading-appearance"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-appearance"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Appearance &amp; Themes
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Active: {effectiveTheme.preset.name} / {effectiveTheme.accent.name} / {effectiveTheme.fontPairing.name}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleLightDark}
                className="h-8 px-3 rounded-lg border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {effectiveTheme.mode === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    <span>Switch to Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>Switch to Dark</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleSelectiveReset('theme')}
                className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Appearance</span>
              </button>
            </div>
          </div>

          {/* 8 Studio Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#111113] dark:text-zinc-200">
                Studio Presets
              </span>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                {effectiveTheme.mode === 'dark' ? 'Darkroom' : 'Daylight'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {STUDIO_THEME_PRESETS.map((preset) => {
                const active = themeConfig.themeId === preset.id;
                const sw = PRESET_SWATCH_CLASSES[preset.id];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = { ...themeConfig, themeId: preset.id };
                      onChangeThemeConfig(next);
                      onNotify?.(`Applied "${preset.name}" studio theme.`);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-600/[0.08]'
                        : 'border-[var(--fv-border)] bg-[#F6F6F4]/70 dark:bg-[#09090B]/55 hover:border-blue-500/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div
                        className={`flex items-center gap-1 p-1 rounded-md border border-black/15 dark:border-white/15 ${sw.canvasBg}`}
                        aria-hidden="true"
                      >
                        <span className={`w-3.5 h-3.5 rounded-sm ${sw.cardBg}`} />
                        <span className={`w-3.5 h-3.5 rounded-sm ${sw.accentBg}`} />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        <span>{preset.mode === 'dark' ? 'Dark' : 'Light'}</span>
                        {active && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                      </div>
                    </div>
                    <div className="font-display text-xs font-bold text-[#111113] dark:text-[#F4F4F6]">
                      {preset.name}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent, Typography, Corners, Density */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[var(--fv-border)]">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#111113] dark:text-zinc-200">
                  Accent Color
                </span>
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {themeConfig.accentId === 'preset'
                    ? `${effectiveTheme.accent.name} (Auto)`
                    : effectiveTheme.accent.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={themeConfig.accentId === 'preset'}
                  onClick={() => onChangeThemeConfig({ ...themeConfig, accentId: 'preset' })}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    themeConfig.accentId === 'preset'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                  }`}
                >
                  Auto
                </button>
                {STUDIO_ACCENT_OPTIONS.map((opt) => {
                  const active = themeConfig.accentId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-label={`Accent color ${opt.name}`}
                      aria-pressed={active}
                      onClick={() => onChangeThemeConfig({ ...themeConfig, accentId: opt.id })}
                      className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-600/12 text-[#111113] dark:text-white'
                          : 'border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3 h-3 rounded-full shrink-0 ${ACCENT_SWATCH_CLASSES[opt.id]}`}
                      />
                      <span>{opt.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111113] dark:text-zinc-200">
                    Typography Pairing
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    {effectiveTheme.fontPairing.subtitle}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                  {(
                    [
                      { id: 'preset', label: 'Auto' },
                      ...STUDIO_FONT_PAIRINGS.map((f) => ({
                        id: f.id,
                        label:
                          f.id === 'atelier-sans'
                            ? 'Atelier'
                            : f.id === 'editorial-serif'
                              ? 'Serif'
                              : f.id === 'sf-system'
                                ? 'System'
                                : 'Swiss',
                      })),
                    ] as { id: StudioFontPairingId; label: string }[]
                  ).map((item) => {
                    const active = themeConfig.fontId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeThemeConfig({ ...themeConfig, fontId: item.id })}
                        className={`py-1.5 px-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer truncate ${
                          active
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#111113] dark:text-zinc-200">
                    Corners
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(
                      [
                        { id: 'sharp', label: 'Sharp' },
                        { id: 'balanced', label: 'Std' },
                        { id: 'editorial', label: 'Soft' },
                      ] as { id: StudioRadiusStyle; label: string }[]
                    ).map((opt) => {
                      const active = themeConfig.radius === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeThemeConfig({ ...themeConfig, radius: opt.id })}
                          className={`py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#111113] dark:text-zinc-200">
                    Spacing Density
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(
                      [
                        { id: 'studio', label: 'Studio' },
                        { id: 'compact', label: 'Compact' },
                      ] as { id: StudioDensityStyle; label: string }[]
                    ).map((opt) => {
                      const active = themeConfig.density === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeThemeConfig({ ...themeConfig, density: opt.id })}
                          className={`py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: AI ENGINES & VISION BACKENDS */}
      {visibleSectionIds.has('ai-engines') && (
        <section
          id="settings-section-ai-engines"
          aria-labelledby="settings-heading-ai-engines"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-ai-engines"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  AI Engines &amp; Vision Backends
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Configure your chat &amp; vision assistant provider alongside image synthesis endpoints (Online Gemini, ComfyUI, SD WebUI, or REST).
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectiveReset('ai')}
              className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset AI Engines</span>
            </button>
          </div>

          {/* 2A. Assistant & Vision LLM Engine */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-zinc-200">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Assistant &amp; Prompt Architect LLM</span>
            </div>
            <LlmProviderPanel
              settings={llmSettings}
              onChange={handleUpdateLlm}
              onNotify={onNotify}
            />
          </div>

          {/* 2B. AI Image Generation Endpoint */}
          <div className="pt-5 border-t border-[var(--fv-border)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-zinc-200">
                <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>AI Image Generation Backend</span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('generate')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto cursor-pointer"
              >
                Open AI Image Gen Studio
              </button>
            </div>

            <EngineConnectorPanel
              settings={imgSettings}
              isOnlineBackend={isOnlineImgBackend}
              onlineConfigured={imgOnlineConfigured}
              activeOnlineModelLabel={activeOnlineImgModelLabel}
              activeModelProfile={activeImgModelProfile}
              effectiveTransport={effectiveImgTransport}
              steps={activeImgModelProfile.steps}
              cfgScale={activeImgModelProfile.cfgScale}
              uiMode={imageGenUiMode}
              isConnectorOpen={isConnectorOpen}
              setIsConnectorOpen={setIsConnectorOpen}
              connectionState={imgConnectionState}
              setConnectionState={setImgConnectionState}
              isProbing={imgTesting}
              discoveredModels={imgModels}
              quickModelPresets={quickImgModelPresets}
              availableSamplers={availableSamplers}
              availableSchedulers={availableSchedulers}
              comfyCapabilities={comfyCapabilities}
              activeComfyPipeline={activeComfyPipeline}
              resolvedComfyPipeline={resolvedComfyPipe}
              showComfyWorkflowEditor={showComfyWorkflowEditor}
              setShowComfyWorkflowEditor={setShowComfyWorkflowEditor}
              workflowFileInputRef={workflowFileInputRef}
              workflowAnalysis={imgWorkflowAnalysis}
              autoBindConfig={imgAutoBindConfig}
              workflowSaveName={workflowSaveName}
              setWorkflowSaveName={setWorkflowSaveName}
              savedWorkflows={savedWorkflows}
              setSavedWorkflows={setSavedWorkflows}
              onOpenSetupDocs={onOpenSetupDocs}
              onNotify={onNotify}
              handleToggleUiMode={handleSelectImageGenUiMode}
              handleSelectBackend={handleImgBackendSwitch}
              handleResetEndpointDefaults={handleResetImgEngineDefaults}
              handleConnectAndLoadModels={handleTestImgEngine}
              handleWorkflowFileUpload={handleWorkflowFileUpload}
              updateSettings={handleUpdateImg}
              applyModelSelectionWithAutoTuning={applyImgModelSelectionWithAutoTuning}
              applyRecommendedSettings={handleApplyRecommendedImgSettings}
            />
          </div>
        </section>
      )}

      {/* SECTION 3: BATCH EXPORT PRESETS */}
      {visibleSectionIds.has('export-presets') && (
        <SettingsExportPresetsSection
          isEditingPreset={isEditingPreset}
          setIsEditingPreset={setIsEditingPreset}
          presetDraft={presetDraft}
          setPresetDraft={setPresetDraft}
          presetError={presetError}
          setPresetError={setPresetError}
          presetDraftPreview={presetDraftPreview}
          exportPresets={exportPresets}
          activeExportPreset={activeExportPreset}
          handleSaveExportDraft={handleSaveExportDraft}
          handleApplyExportPreset={handleApplyExportPreset}
          handleSelectiveReset={handleSelectiveReset}
          setStorageVersion={setStorageVersion}
          onNotify={onNotify}
        />
      )}

      {/* SECTION 4: WORKSPACE & CAPTURE DEFAULTS */}
      {visibleSectionIds.has('workspace-capture') && (
        <section
          id="settings-section-workspace-capture"
          aria-labelledby="settings-heading-workspace-capture"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-workspace-capture"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Workspace &amp; Capture Defaults
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Behavior defaults across Navigation, Capture Studio bandwidth mode, AI Image Gen layout, CORS relays, and Instagram crawling.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectiveReset('workspace')}
              className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Workspace Defaults</span>
            </button>
          </div>

          {/* Toggle Rows */}
          <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  Capture Grid Thumbnail Previews
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Turn off for Data Saver mode — FrameVault still scrapes URLs and exports lossless .ZIPs without loading grid thumbnails.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showCapturePreviews}
                onClick={() => {
                  onToggleCapturePreviews();
                  setStorageVersion((v) => v + 1);
                }}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  showCapturePreviews
                    ? 'bg-blue-600 text-white'
                    : 'border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {showCapturePreviews ? 'Previews On' : 'Data Saver (Off)'}
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  Sidebar Navigation Width
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Expand full studio labels or collapse into a slim icon rail on desktop screens.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!isSidebarCollapsed}
                onClick={() => {
                  onToggleSidebarCollapsed();
                  setStorageVersion((v) => v + 1);
                }}
                className="h-8 px-3.5 rounded-lg border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 shrink-0 cursor-pointer"
              >
                {isSidebarCollapsed ? 'Compact Icon Rail' : 'Expanded Rail'}
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  AI Image Gen Interface Mode
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Prompt Only keeps a streamlined box with automatic per-model tuning; Advanced reveals Steps, CFG, Samplers, and Seed controls.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Default AI Image Gen interface complexity"
                className="inline-flex p-1 rounded-lg bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)] shrink-0"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={imageGenUiMode === 'simple'}
                  onClick={() => handleSelectImageGenUiMode('simple')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    imageGenUiMode === 'simple'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Prompt Only
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={imageGenUiMode === 'pro'}
                  onClick={() => handleSelectImageGenUiMode('pro')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    imageGenUiMode === 'pro'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Advanced
                </button>
              </div>
            </div>
          </div>

          {/* Capture Relay & Instagram Defaults */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2">
            <div className="md:col-span-5 space-y-1.5">
              <label
                htmlFor="settings-capture-relay-url"
                className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
              >
                Default Capture Relay / Proxy URL
              </label>
              <input
                id="settings-capture-relay-url"
                type="url"
                value={relayUrl}
                onChange={(e) => {
                  onRelayUrlChange(e.target.value);
                  setStorageVersion((v) => v + 1);
                }}
                placeholder="Optional Cloudflare / proxy URL for protected CDNs"
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="settings-ig-session"
                className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
              >
                Instagram sessionid (Session Memory Only)
              </label>
              <div className="relative">
                <input
                  id="settings-ig-session"
                  type={showIgCookie ? 'text' : 'password'}
                  value={instagramSession}
                  onChange={(e) => onInstagramSessionChange(e.target.value)}
                  placeholder="Optional browser sessionid cookie"
                  autoComplete="off"
                  className="w-full h-9 pl-3 pr-9 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowIgCookie((s) => !s)}
                  aria-label={showIgCookie ? 'Hide Instagram session cookie' : 'Show Instagram session cookie'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                >
                  {showIgCookie ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="settings-ig-maxposts"
                  className="font-semibold text-[#111113] dark:text-zinc-200"
                >
                  Instagram Max Posts
                </label>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {instagramMaxPosts}
                </span>
              </div>
              <input
                id="settings-ig-maxposts"
                type="range"
                min={12}
                max={300}
                step={12}
                value={instagramMaxPosts}
                onChange={(e) => onInstagramMaxPostsChange(Number(e.target.value))}
                className="w-full h-9 accent-blue-600 cursor-pointer"
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION 5B: CRASH REPORTS & SYSTEM LOGS */}
      {visibleSectionIds.has('diagnostics') && (
        <DiagnosticsSection onNotify={onNotify} />
      )}

      {/* SECTION 6: STORAGE & MAINTENANCE */}
      {visibleSectionIds.has('storage-reset') && (
        <section
          id="settings-section-storage-reset"
          aria-labelledby="settings-heading-storage-reset"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-storage-reset"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Storage &amp; Maintenance
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Inspect saved browser preferences, clear cached prompt history or paused downloads, or package a full codebase backup.
              </p>
            </div>

            <button
              type="button"
              onClick={onExportProjectZip}
              disabled={isExportingZip}
              className="h-8 px-3.5 rounded-lg bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingZip ? 'Packaging .ZIP...' : 'Export Full Project (.ZIP)'}</span>
            </button>
          </div>

          <SqliteBackupSection onNotify={onNotify} />

          <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl overflow-hidden">
            {storageSummary.map((item) => {
              const resetTarget: ResetSettingsScope | null =
                item.scope === 'theme'
                  ? 'theme'
                  : item.scope === 'ai-llm' || item.scope === 'ai-image'
                    ? 'ai'
                    : item.scope === 'presets'
                      ? 'presets'
                      : item.scope === 'workspace'
                        ? 'workspace'
                        : item.scope === 'history'
                          ? 'history'
                          : item.scope === 'downloads'
                            ? 'downloads'
                            : null;
              return (
                <div
                  key={item.scope}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                      {item.bytes > 0 ? `${item.bytes} B` : '0 B'}
                    </span>
                    {resetTarget && (
                      <button
                        type="button"
                        disabled={!item.hasCustomValue}
                        onClick={() => handleSelectiveReset(resetTarget)}
                        className="h-7 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              SMB credentials and Instagram cookies stay in volatile memory only and are never saved to browser storage.
            </p>
            {confirmResetAll ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectiveReset('all')}
                  className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Reset All Settings
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="h-8 px-3.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
              >
                Reset All Settings to Default
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
