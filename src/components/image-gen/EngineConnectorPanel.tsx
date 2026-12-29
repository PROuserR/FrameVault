'use client';

import React, { type Dispatch, type RefObject, type SetStateAction } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Code2,
  FileJson,
  Globe,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  type DiscoveredImageGenModel,
  type GeminiImageSize,
  GEMINI_REST_SUB_PROTOCOLS,
  getDefaultBaseUrlForBackend,
  getImageGenStudioTabForBackend,
  IMAGE_GEN_STUDIO_TABS,
  type ImageGenBackendType,
  type ImageGenEndpointSettings,
  type ImageGenTransportMode,
  ONLINE_GEMINI_IMAGE_MODELS,
  resolveBackendForStudioTab,
} from '@/utils/image-gen/localImageGenConfig';
import {
  COMFY_PIPELINE_OPTIONS,
  type ComfyAutoBindOptions,
  type ComfyPipelinePreset,
  type ComfyServerCapabilities,
  deleteComfyWorkflowPreset,
  inspectComfyWorkflow,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  resolveComfyModelAndLoader,
  saveComfyWorkflowPreset,
  type SavedComfyWorkflowPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import { SAMPLE_QWEN_EDIT_COMFY_WORKFLOW } from '@/components/image-gen/sampleQwenWorkflow';

export interface EngineConnectorPanelProps {
  settings: ImageGenEndpointSettings;
  isOnlineBackend: boolean;
  onlineConfigured: boolean | null;
  activeOnlineModelLabel: string;
  activeModelProfile: { label: string; rationale: string };
  effectiveTransport: ImageGenTransportMode;
  steps: number;
  cfgScale: number;
  uiMode: ImageGenUiMode;
  isConnectorOpen: boolean;
  setIsConnectorOpen: Dispatch<SetStateAction<boolean>>;
  connectionState: { status: 'idle' | 'ok' | 'error'; message: string };
  setConnectionState: Dispatch<SetStateAction<{ status: 'idle' | 'ok' | 'error'; message: string }>>;
  isProbing: boolean;
  discoveredModels: DiscoveredImageGenModel[];
  quickModelPresets: Array<{ id: string; label: string }>;
  availableSamplers: string[];
  availableSchedulers: string[];
  comfyCapabilities: ComfyServerCapabilities | null;
  activeComfyPipeline: ComfyPipelinePreset;
  resolvedComfyPipeline: ComfyPipelinePreset;
  showComfyWorkflowEditor: boolean;
  setShowComfyWorkflowEditor: Dispatch<SetStateAction<boolean>>;
  workflowFileInputRef: RefObject<HTMLInputElement | null>;
  workflowAnalysis: ReturnType<typeof inspectComfyWorkflow> | null;
  autoBindConfig: ComfyAutoBindOptions;
  workflowSaveName: string;
  setWorkflowSaveName: Dispatch<SetStateAction<string>>;
  savedWorkflows: SavedComfyWorkflowPreset[];
  setSavedWorkflows: Dispatch<SetStateAction<SavedComfyWorkflowPreset[]>>;
  onOpenSetupDocs?: () => void;
  onNotify?: (message: string) => void;
  handleToggleUiMode: (nextMode: ImageGenUiMode) => void;
  handleSelectBackend: (backend: ImageGenBackendType) => void;
  handleResetEndpointDefaults: () => void;
  handleConnectAndLoadModels: () => Promise<void>;
  handleWorkflowFileUpload: (file: File) => void;
  updateSettings: (next: ImageGenEndpointSettings) => void;
  applyModelSelectionWithAutoTuning: (modelId: string) => void;
  applyRecommendedSettings: (
    nextSettings: ImageGenEndpointSettings,
    samplers: string[],
    caps: ComfyServerCapabilities | null,
    schedulers: string[]
  ) => void;
}

export const EngineConnectorPanel: React.FC<EngineConnectorPanelProps> = ({
  settings,
  isOnlineBackend,
  onlineConfigured,
  activeOnlineModelLabel,
  activeModelProfile,
  effectiveTransport,
  steps,
  cfgScale,
  uiMode,
  isConnectorOpen,
  setIsConnectorOpen,
  connectionState,
  setConnectionState,
  isProbing,
  discoveredModels,
  quickModelPresets,
  availableSamplers,
  availableSchedulers,
  comfyCapabilities,
  activeComfyPipeline,
  resolvedComfyPipeline,
  showComfyWorkflowEditor,
  setShowComfyWorkflowEditor,
  workflowFileInputRef,
  workflowAnalysis,
  autoBindConfig,
  workflowSaveName,
  setWorkflowSaveName,
  savedWorkflows,
  setSavedWorkflows,
  onOpenSetupDocs,
  onNotify,
  handleToggleUiMode,
  handleSelectBackend,
  handleResetEndpointDefaults,
  handleConnectAndLoadModels,
  handleWorkflowFileUpload,
  updateSettings,
  applyModelSelectionWithAutoTuning,
  applyRecommendedSettings,
}) => {
  return (
    <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl transition-colors min-w-0">
      <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            {isOnlineBackend ? (
              <Cloud className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              AI Image Studio
            </h1>
            {isOnlineBackend ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                <span>{activeOnlineModelLabel}</span>
                {settings.model === 'gemini-nano-banana-2.1' && (
                  <>
                    {' · '}
                    <span className="font-mono">{settings.geminiImageSize || '1K'}</span>
                  </>
                )}
                {' · '}
                <span className="inline-flex items-center gap-1">
                  <Cloud className="w-3 h-3 text-blue-600 dark:text-blue-400 inline" />
                  <span>Online Gemini</span>
                </span>
              </p>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {settings.model || activeModelProfile.label}
                </span>
                {' · '}
                <span className="font-mono">
                  {steps} steps · CFG {cfgScale.toFixed(1)}
                </span>
                {' · '}
                <span className="inline-flex items-center gap-1 align-middle">
                  {effectiveTransport === 'browser-direct' ? (
                    <>
                      <WifiOff className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{settings.baseUrl}</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{settings.baseUrl}</span>
                    </>
                  )}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {isOnlineBackend ? (
            onlineConfigured === true ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Online Ready</span>
              </span>
            ) : onlineConfigured === false ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Missing GEMINI_API_KEY</span>
              </span>
            ) : null
          ) : connectionState.status === 'ok' ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Connected</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Not Connected</span>
            </span>
          )}

          {onOpenSetupDocs &&
            ((isOnlineBackend && onlineConfigured === false) ||
              (!isOnlineBackend && connectionState.status !== 'ok')) && (
              <button
                type="button"
                data-testid="img-gen-setup-guide-btn"
                onClick={onOpenSetupDocs}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Setup Guide</span>
              </button>
            )}

          <div
            role="radiogroup"
            aria-label="Interface Complexity"
            data-testid="img-gen-ui-mode-toggle"
            className="inline-flex p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
          >
            {(
              [
                { id: 'simple', label: 'Prompt Only' },
                { id: 'pro', label: 'Advanced' },
              ] as Array<{ id: ImageGenUiMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={uiMode === opt.id}
                data-testid={`img-gen-ui-mode-${opt.id}`}
                onClick={() => handleToggleUiMode(opt.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  uiMode === opt.id
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="img-gen-connector-toggle"
            onClick={() => setIsConnectorOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:bg-[#E2E2DF] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{isConnectorOpen ? 'Hide Engine' : 'Engine & Model'}</span>
            {isConnectorOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isConnectorOpen && (
        <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-4">
          {(() => {
            const activeStudioTab = getImageGenStudioTabForBackend(settings.backend);
            return (
              <>
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div
                    role="tablist"
                    aria-label="Image Generation Engine Tabs"
                    className="inline-flex flex-wrap p-1 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl gap-1"
                  >
                    {IMAGE_GEN_STUDIO_TABS.map((tab) => {
                      const isActive = activeStudioTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          data-testid={`img-gen-tab-${tab.id}`}
                          title={tab.description}
                          onClick={() =>
                            handleSelectBackend(
                              resolveBackendForStudioTab(tab.id, settings.backend)
                            )
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    {activeStudioTab === 'comfyui' && (
                      <button
                        type="button"
                        onClick={() => setShowComfyWorkflowEditor((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          showComfyWorkflowEditor || settings.comfyWorkflowTemplate.trim()
                            ? 'border-blue-600/40 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                            : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>
                          {settings.comfyWorkflowTemplate.trim()
                            ? 'Custom JSON Auto-Bound'
                            : 'Custom JSON / Import'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleResetEndpointDefaults}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {activeStudioTab === 'gemini-rest' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      Provider Protocol
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Online Gemini or Custom REST Protocol"
                      className="inline-flex flex-wrap p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] gap-0.5"
                    >
                      {GEMINI_REST_SUB_PROTOCOLS.map((proto) => {
                        const isSelected = settings.backend === proto.backend;
                        return (
                          <button
                            key={proto.backend}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            data-testid={`img-gen-subprotocol-${proto.backend}`}
                            onClick={() => handleSelectBackend(proto.backend)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isSelected
                                ? 'bg-[#111113] text-white dark:bg-blue-600'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {proto.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {isOnlineBackend ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div
                  className={
                    settings.model === 'gemini-nano-banana-2.1'
                      ? 'md:col-span-8'
                      : 'md:col-span-12'
                  }
                >
                  <label
                    htmlFor="online-gemini-image-model"
                    className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Online Image Model
                  </label>
                  <select
                    id="online-gemini-image-model"
                    value={
                      ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === settings.model)
                        ? settings.model
                        : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
                    }
                    onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {ONLINE_GEMINI_IMAGE_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {settings.model === 'gemini-nano-banana-2.1' && (
                  <div className="md:col-span-4">
                    <span className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      Output Resolution Tier
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Gemini Image Resolution"
                      className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]"
                    >
                      {(['1K', '2K', '4K'] as GeminiImageSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          role="radio"
                          aria-checked={(settings.geminiImageSize || '1K') === sz}
                          onClick={() =>
                            updateSettings({ ...settings, geminiImageSize: sz })
                          }
                          className={`rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                            (settings.geminiImageSize || '1K') === sz
                              ? 'bg-white dark:bg-[#27272F] text-blue-600 dark:text-blue-300 shadow-xs'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {onlineConfigured === false ? (
                <div
                  role="status"
                  className="flex items-start gap-2 px-3 py-2 rounded-lg text-xs border bg-amber-500/8 border-amber-500/25 text-amber-800 dark:text-amber-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Online Gemini Image Generation requires a billing-enabled GEMINI_API_KEY configured in Settings &gt; Secrets.
                  </span>
                </div>
              ) : (
                <div
                  role="status"
                  className="flex items-start gap-2 px-3 py-2 rounded-lg text-xs border bg-blue-500/8 border-blue-500/25 text-blue-800 dark:text-blue-200"
                >
                  <Cloud className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                  <span>
                    Online Gemini AI runs server-side without local GPU hardware (requires a billing-enabled GEMINI_API_KEY in Settings &gt; Secrets).
                  </span>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div
                  className={
                    settings.backend === 'custom-rest' ? 'md:col-span-3' : 'md:col-span-4'
                  }
                >
                  <label
                    htmlFor="img-gen-base-url"
                    className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    API Base URL
                  </label>
                  <input
                    id="img-gen-base-url"
                    type="url"
                    value={settings.baseUrl}
                    onChange={(e) => {
                      setConnectionState({ status: 'idle', message: '' });
                      updateSettings({ ...settings, baseUrl: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleConnectAndLoadModels();
                      }
                    }}
                    placeholder={getDefaultBaseUrlForBackend(settings.backend)}
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {settings.backend === 'custom-rest' && (
                  <div className="md:col-span-2">
                    <label
                      htmlFor="img-gen-custom-path"
                      className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                    >
                      Generate Path
                    </label>
                    <input
                      id="img-gen-custom-path"
                      type="text"
                      value={settings.customEndpointPath}
                      onChange={(e) =>
                        updateSettings({
                          ...settings,
                          customEndpointPath: e.target.value,
                        })
                      }
                      placeholder="/generate"
                      className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}

                <div
                  className={
                    settings.backend === 'custom-rest' ? 'md:col-span-3' : 'md:col-span-4'
                  }
                >
                  <label
                    htmlFor="img-gen-model-input"
                    className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Model / Checkpoint
                  </label>
                  {discoveredModels.length > 0 ? (
                    <div className="flex gap-1.5">
                      <select
                        id="img-gen-model-select"
                        aria-label="Discovered models"
                        value={
                          discoveredModels.some((m) => m.id === settings.model)
                            ? settings.model
                            : ''
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            applyModelSelectionWithAutoTuning(e.target.value);
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {!discoveredModels.some((m) => m.id === settings.model) && (
                          <option value="">Custom ({settings.model || 'enter below'})</option>
                        )}
                        {discoveredModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <input
                        id="img-gen-model-input"
                        type="text"
                        list="fv-local-model-presets"
                        value={settings.model}
                        onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                        placeholder={
                          settings.backend === 'a1111'
                            ? 'Current WebUI checkpoint (optional)'
                            : settings.backend === 'comfyui'
                              ? 'qwen-image-2.1-turbo.safetensors or click Connect'
                              : 'qwen-image-2.1-turbo'
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-mono text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <datalist id="fv-local-model-presets">
                        {quickModelPresets.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </datalist>
                    </>
                  )}
                </div>

                <div className="md:col-span-4 flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="img-gen-routing"
                      className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                    >
                      Routing
                    </label>
                    <select
                      id="img-gen-routing"
                      value={settings.transport}
                      onChange={(e) =>
                        updateSettings({
                          ...settings,
                          transport: e.target.value as ImageGenTransportMode,
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="auto">Auto (Offline)</option>
                      <option value="browser-direct">Browser Direct</option>
                      <option value="server-proxy">Server Proxy</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleConnectAndLoadModels()}
                    disabled={isProbing}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {isProbing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Connect</span>
                  </button>
                </div>
              </div>

              {discoveredModels.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400">Active model ID:</span>
                  <input
                    id="img-gen-model-input"
                    type="text"
                    value={settings.model}
                    onChange={(e) => applyModelSelectionWithAutoTuning(e.target.value)}
                    aria-label="Override active model ID"
                    className="h-9 sm:h-7 w-full sm:w-auto sm:min-w-[220px] px-2.5 rounded-md bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span
                  data-testid="img-gen-connector-autotune-caption"
                  className="text-zinc-600 dark:text-zinc-300"
                >
                  <strong className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Auto-tuned ({activeModelProfile.label}):
                  </strong>{' '}
                  {activeModelProfile.rationale}
                </span>
                {discoveredModels.length === 0 && quickModelPresets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {quickModelPresets.map((preset) => {
                      const isSelected =
                        settings.model.trim().toLowerCase() === preset.id.toLowerCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`quick-model-preset-${preset.id}`}
                          onClick={() => applyModelSelectionWithAutoTuning(preset.id)}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {settings.backend === 'comfyui' && (
                <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        ComfyUI Graph Automation
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {resolvedComfyPipeline === 'qwen-image'
                          ? 'Zero-JSON Qwen 2.1 / Qwen-Image pipeline active (auto-builds Txt2Img & Edit graphs from UI controls).'
                          : resolvedComfyPipeline === 'flux-unet'
                            ? 'Zero-JSON Flux / UNET pipeline active with FluxGuidance.'
                            : resolvedComfyPipeline === 'custom-json'
                              ? 'Driving your custom ComfyUI API JSON automatically from UI controls.'
                              : 'Zero-JSON Checkpoint pipeline active (SDXL / SD1.5).'}
                      </p>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label="ComfyUI Pipeline Mode"
                      className="inline-flex flex-wrap xl:flex-nowrap shrink-0 gap-1 p-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                    >
                      {COMFY_PIPELINE_OPTIONS.map((opt) => {
                        const isSelected = activeComfyPipeline === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            title={opt.hint}
                            onClick={() => {
                              const nextModel =
                                comfyCapabilities &&
                                (opt.id === 'qwen-image' ||
                                  opt.id === 'flux-unet' ||
                                  opt.id === 'checkpoint')
                                  ? resolveComfyModelAndLoader(
                                      settings.model,
                                      opt.id,
                                      comfyCapabilities
                                    ).modelName
                                  : settings.model;
                              const nextClip =
                                opt.id === 'qwen-image' || opt.id === 'flux-unet'
                                  ? pickBestClipForPipeline(
                                      opt.id,
                                      comfyCapabilities?.clipModels || [],
                                      settings.comfyClipModel
                                    )
                                  : settings.comfyClipModel;
                              const nextVae =
                                opt.id === 'qwen-image' || opt.id === 'flux-unet'
                                  ? pickBestVaeForPipeline(
                                      opt.id,
                                      comfyCapabilities?.vaeModels || [],
                                      settings.comfyVaeModel
                                    )
                                  : settings.comfyVaeModel;
                              const nextSettings: ImageGenEndpointSettings = {
                                ...settings,
                                model: nextModel,
                                comfyPipeline: opt.id,
                                comfyClipModel: nextClip,
                                comfyVaeModel: nextVae,
                              };
                              updateSettings(nextSettings);
                              if (opt.id === 'custom-json') {
                                setShowComfyWorkflowEditor(true);
                              }
                              applyRecommendedSettings(
                                nextSettings,
                                availableSamplers,
                                comfyCapabilities,
                                availableSchedulers
                              );
                            }}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isSelected
                                ? 'bg-[#111113] dark:bg-blue-600 text-white'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(resolvedComfyPipeline === 'qwen-image' ||
                    resolvedComfyPipeline === 'flux-unet') && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06]">
                      <div>
                        <label
                          htmlFor="comfy-clip-input"
                          className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                        >
                          Text Encoder (CLIPLoader)
                        </label>
                        {comfyCapabilities?.clipModels?.length ? (
                          <select
                            id="comfy-clip-input"
                            value={settings.comfyClipModel || ''}
                            onChange={(e) =>
                              updateSettings({ ...settings, comfyClipModel: e.target.value })
                            }
                            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {comfyCapabilities.clipModels.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id="comfy-clip-input"
                            type="text"
                            value={settings.comfyClipModel || ''}
                            onChange={(e) =>
                              updateSettings({ ...settings, comfyClipModel: e.target.value })
                            }
                            placeholder={
                              resolvedComfyPipeline === 'qwen-image'
                                ? 'qwen_2.5_vl_7b_fp8_scaled.safetensors'
                                : 't5xxl_fp8_e4m3fn.safetensors'
                            }
                            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="comfy-vae-input"
                          className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
                        >
                          VAE Model (VAELoader)
                        </label>
                        {comfyCapabilities?.vaeModels?.length ? (
                          <select
                            id="comfy-vae-input"
                            value={settings.comfyVaeModel || ''}
                            onChange={(e) =>
                              updateSettings({ ...settings, comfyVaeModel: e.target.value })
                            }
                            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {comfyCapabilities.vaeModels.map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id="comfy-vae-input"
                            type="text"
                            value={settings.comfyVaeModel || ''}
                            onChange={(e) =>
                              updateSettings({ ...settings, comfyVaeModel: e.target.value })
                            }
                            placeholder={
                              resolvedComfyPipeline === 'qwen-image'
                                ? 'qwen_image_vae.safetensors'
                                : 'ae.safetensors'
                            }
                            className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {settings.backend === 'comfyui' && showComfyWorkflowEditor && (
                <div className="p-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Custom ComfyUI API Workflow JSON (Auto-Mapped to UI)
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Drop or paste ANY ComfyUI <span className="font-mono">Save (API Format)</span> JSON — FrameVault automatically injects your Prompt, Reference Image, Seed, Steps, CFG, Dimensions, and Model without editing placeholders.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        ref={workflowFileInputRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleWorkflowFileUpload(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => workflowFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500/40 cursor-pointer"
                      >
                        <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Import .json</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSettings({
                            ...settings,
                            comfyPipeline: 'custom-json',
                            comfyWorkflowTemplate: SAMPLE_QWEN_EDIT_COMFY_WORKFLOW,
                          })
                        }
                        className="px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500/40 cursor-pointer"
                      >
                        Load Qwen 2.1 Edit Example
                      </button>
                      {settings.comfyWorkflowTemplate.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSettings({
                              ...settings,
                              comfyPipeline: 'auto',
                              comfyWorkflowTemplate: '',
                            })
                          }
                          className="px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-slate-500 hover:text-red-500 cursor-pointer"
                        >
                          Clear &amp; Use Zero-JSON Graph
                        </button>
                      )}
                    </div>
                  </div>

                  {workflowAnalysis && (
                    <div className="space-y-2">
                      {!workflowAnalysis.valid ? (
                        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{workflowAnalysis.error}</span>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-lg fv-surface border border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {workflowAnalysis.hasPlaceholders
                                  ? `Template mode (${workflowAnalysis.nodeCount} nodes · {{tokens}} active)`
                                  : `Auto-mapped ${workflowAnalysis.nodeCount} nodes — use UI controls directly:`}
                              </span>
                            </span>
                            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              {workflowAnalysis.positiveNodes[0] && (
                                <span>
                                  Prompt #{workflowAnalysis.positiveNodes[0].nodeId} (
                                  {workflowAnalysis.positiveNodes[0].classType})
                                </span>
                              )}
                              {workflowAnalysis.loadImageNodes[0] && (
                                <span>
                                  · Input #{workflowAnalysis.loadImageNodes[0].nodeId} (LoadImage)
                                </span>
                              )}
                              {workflowAnalysis.samplerNodes[0] && (
                                <span>
                                  · {workflowAnalysis.samplerNodes[0].classType} #
                                  {workflowAnalysis.samplerNodes[0].nodeId}
                                </span>
                              )}
                            </div>
                          </div>

                          {!workflowAnalysis.hasPlaceholders && (
                            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06] text-[11px]">
                              {(
                                [
                                  { key: 'bindPrompts', label: 'Drive Prompts' },
                                  { key: 'bindInitImage', label: 'Drive Input Image' },
                                  { key: 'bindSamplerAndSeed', label: 'Drive Seed/Steps/CFG' },
                                  { key: 'bindDimensions', label: 'Drive Width/Height' },
                                  { key: 'bindModel', label: 'Drive Model' },
                                ] as Array<{ key: keyof ComfyAutoBindOptions; label: string }>
                              ).map((opt) => (
                                <label
                                  key={opt.key}
                                  className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={autoBindConfig[opt.key]}
                                    onChange={(e) =>
                                      updateSettings({
                                        ...settings,
                                        comfyAutoBind: {
                                          ...autoBindConfig,
                                          [opt.key]: e.target.checked,
                                        },
                                      })
                                    }
                                    className="rounded accent-blue-600"
                                  />
                                  <span>{opt.label}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <textarea
                    rows={5}
                    value={settings.comfyWorkflowTemplate}
                    onChange={(e) =>
                      updateSettings({
                        ...settings,
                        comfyPipeline: e.target.value.trim() ? 'custom-json' : 'auto',
                        comfyWorkflowTemplate: e.target.value,
                      })
                    }
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleWorkflowFileUpload(f);
                    }}
                    placeholder="Drop a ComfyUI Save (API Format) .json file or paste JSON here..."
                    className="w-full p-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={workflowSaveName}
                        onChange={(e) => setWorkflowSaveName(e.target.value)}
                        placeholder="Preset name (e.g. Qwen 2.1 Edit)"
                        aria-label="Workflow preset name"
                        className="h-7 w-56 max-w-full px-2.5 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        disabled={!settings.comfyWorkflowTemplate.trim()}
                        onClick={() => {
                          const updated = saveComfyWorkflowPreset(
                            workflowSaveName || 'Custom Workflow',
                            settings.comfyWorkflowTemplate
                          );
                          setSavedWorkflows(updated);
                          setWorkflowSaveName('');
                          onNotify?.('Saved workflow preset');
                        }}
                        className="h-7 px-2.5 rounded-md bg-[#111113] dark:bg-blue-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>Save Preset</span>
                      </button>
                    </div>

                    {savedWorkflows.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {savedWorkflows.map((wf) => (
                          <div
                            key={wf.id}
                            className="inline-flex items-center rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                updateSettings({
                                  ...settings,
                                  comfyPipeline: 'custom-json',
                                  comfyWorkflowTemplate: wf.workflowJson,
                                });
                                onNotify?.(`Loaded workflow "${wf.name}"`);
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {wf.name}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete workflow ${wf.name}`}
                              onClick={() => setSavedWorkflows(deleteComfyWorkflowPreset(wf.id))}
                              className="px-1.5 py-1 text-slate-400 hover:text-red-500 border-l border-[#E2E2DF] dark:border-white/[0.08] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {connectionState.status !== 'idle' && (
                <div
                  role="status"
                  className={`flex items-start gap-2 px-3 py-2 rounded-lg text-xs border ${
                    connectionState.status === 'ok'
                      ? 'bg-emerald-500/8 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                      : 'bg-red-500/8 border-red-500/25 text-red-700 dark:text-red-300'
                  }`}
                >
                  {connectionState.status === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{connectionState.message}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
