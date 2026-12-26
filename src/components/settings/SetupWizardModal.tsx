'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  Gauge,
  LayoutPanelLeft,
  Palette,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  STUDIO_THEME_PRESETS,
  type StudioDensityStyle,
  type StudioRadiusStyle,
  type StudioThemeConfig,
  type StudioThemeId,
} from '@/utils/settings/studioThemes';
import {
  loadBatchExportPresets,
  getActiveExportPreset,
  type BatchExportPreset,
} from '@/utils/editor/batchExportPresets';
import { loadCustomLlmSettings, type LlmProviderMode } from '@/utils/assistant/customLlmConfig';
import {
  loadImageGenSettings,
  ONLINE_GEMINI_IMAGE_MODELS,
  type ImageGenBackendType,
} from '@/utils/image-gen/localImageGenConfig';
import { readImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import {
  SETUP_WIZARD_PROFILES,
  WIZARD_STARTING_TAB_OPTIONS,
  buildConfigFromProfile,
  buildSetupWizardSummary,
  type SetupWizardConfig,
  type SetupWizardProfileId,
  type WizardStartingTab,
} from '@/utils/settings/setupWizardLogic';

interface SetupWizardModalProps {
  isOpen: boolean;
  initialProfileId?: SetupWizardProfileId;
  initialStartingTab?: WizardStartingTab;
  currentThemeConfig: StudioThemeConfig;
  currentSidebarCollapsed: boolean;
  currentShowCapturePreviews: boolean;
  onPreviewThemeConfig?: (next: StudioThemeConfig) => void;
  onApply: (config: SetupWizardConfig) => void;
  onDismiss: (dontShowAgain: boolean) => void;
}

type WizardStepId = 'profile' | 'appearance' | 'ai' | 'workflow' | 'review';

const WIZARD_STEPS: ReadonlyArray<{
  id: WizardStepId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'profile', label: 'Goal & Profile', shortLabel: 'Goal', icon: Sparkles },
  { id: 'appearance', label: 'Appearance & Layout', shortLabel: 'Look', icon: Palette },
  { id: 'ai', label: 'AI Engines', shortLabel: 'AI', icon: Cpu },
  { id: 'workflow', label: 'Capture & Export', shortLabel: 'Flow', icon: Download },
  { id: 'review', label: 'Review & Apply', shortLabel: 'Apply', icon: Check },
];

const THEME_SWATCHES: Record<
  StudioThemeId,
  { bg: string; card: string; accent: string }
> = {
  'obsidian-atelier': { bg: 'bg-[#09090B]', card: 'bg-[#17171C]', accent: 'bg-[#3B6CFF]' },
  'midnight-indigo': { bg: 'bg-[#070B14]', card: 'bg-[#121B2E]', accent: 'bg-[#0EA5E9]' },
  'amber-darkroom': { bg: 'bg-[#0D0A08]', card: 'bg-[#201A15]', accent: 'bg-[#D97706]' },
  'forest-studio': { bg: 'bg-[#070D0B]', card: 'bg-[#14201C]', accent: 'bg-[#10B981]' },
  'archival-paper': { bg: 'bg-[#F6F6F4]', card: 'bg-[#FFFFFF]', accent: 'bg-[#2F6BFF]' },
  'gallery-monograph': { bg: 'bg-[#F4F1EA]', card: 'bg-[#FDFBF7]', accent: 'bg-[#E11D48]' },
  'liquid-glass': {
    bg: 'bg-gradient-to-br from-[#DCEBFF] via-[#EEF3FC] to-[#F3E8FF]',
    card: 'bg-white/80',
    accent: 'bg-[#007AFF]',
  },
  'liquid-glass-dark': {
    bg: 'bg-gradient-to-br from-[#06122B] via-[#0B1633] to-[#1A1038]',
    card: 'bg-white/25',
    accent: 'bg-[#0A84FF]',
  },
};

const IMAGE_GEN_OPTIONS: ReadonlyArray<{
  id: ImageGenBackendType;
  label: string;
  detail: string;
}> = [
  {
    id: 'gemini',
    label: 'Online Gemini AI',
    detail: 'Zero setup · fast text-to-image & editing',
  },
  {
    id: 'comfyui',
    label: 'ComfyUI (Local)',
    detail: 'Node graphs, Qwen & Flux pipelines on port 8188',
  },
  {
    id: 'a1111',
    label: 'SD WebUI / Forge',
    detail: 'Classic Stable Diffusion API on port 7860',
  },
  {
    id: 'custom-rest',
    label: 'MOSS / Custom REST',
    detail: 'Connect a local or self-hosted HTTP endpoint',
  },
];

const LLM_OPTIONS: ReadonlyArray<{
  id: LlmProviderMode;
  label: string;
  detail: string;
}> = [
  {
    id: 'builtin',
    label: 'Built-in Local / Auto',
    detail: 'Standard FrameVault defaults with minimal config',
  },
  {
    id: 'gemini',
    label: 'Online Gemini Vision',
    detail: 'Fast cloud reasoning & image inspection',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    detail: 'Run private local models via localhost:11434',
  },
  {
    id: 'openai-compat',
    label: 'LM Studio / OpenAI-Compat',
    detail: 'Connect llama.cpp, LM Studio, or vLLM',
  },
];

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  isOpen,
  initialProfileId = 'balanced',
  initialStartingTab = 'scraper',
  currentThemeConfig,
  currentSidebarCollapsed,
  currentShowCapturePreviews,
  onPreviewThemeConfig,
  onApply,
  onDismiss,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [exportPresets, setExportPresets] = useState<BatchExportPreset[]>([]);
  const [draft, setDraft] = useState<SetupWizardConfig>(() =>
    buildConfigFromProfile(initialProfileId, true)
  );
  const [hasAppliedThemePreview, setHasAppliedThemePreview] = useState(false);
  const originalThemeRef = useRef<StudioThemeConfig>(currentThemeConfig);
  const didApplyRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    didApplyRef.current = false;
    originalThemeRef.current = currentThemeConfig;
    setHasAppliedThemePreview(false);
    setStepIdx(0);

    const presets = loadBatchExportPresets();
    setExportPresets(presets);
    const activePreset = getActiveExportPreset();
    const currentLlm = loadCustomLlmSettings();
    const currentImg = loadImageGenSettings();
    const currentUiMode = readImageGenUiMode(
      typeof window !== 'undefined' ? window.localStorage : null
    );

    setDraft({
      profileId: initialProfileId,
      themeConfig: { ...currentThemeConfig },
      sidebarCollapsed: currentSidebarCollapsed,
      showCapturePreviews: currentShowCapturePreviews,
      imageGenUiMode: currentUiMode,
      imageGenBackend: currentImg.backend,
      imageGenModel: currentImg.model,
      llmProvider: currentLlm.provider,
      llmModel: currentLlm.model,
      activeExportPresetId: activePreset?.id || presets[0]?.id || 'preset-archival-original',
      startingTab: initialStartingTab,
      dontShowAgain: true,
    });
    // Re-seed only when modal transitions open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const restoreThemeIfPreviewed = () => {
    if (hasAppliedThemePreview && !didApplyRef.current) {
      onPreviewThemeConfig?.(originalThemeRef.current);
    }
  };

  const handleClose = () => {
    restoreThemeIfPreviewed();
    onDismiss(draft.dontShowAgain);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (hasAppliedThemePreview && !didApplyRef.current) {
          onPreviewThemeConfig?.(originalThemeRef.current);
        }
        onDismiss(draft.dontShowAgain);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, hasAppliedThemePreview, onPreviewThemeConfig, onDismiss, draft.dontShowAgain]);

  const updateTheme = (patch: Partial<StudioThemeConfig>) => {
    setDraft((prev) => {
      const nextTheme = { ...prev.themeConfig, ...patch };
      setHasAppliedThemePreview(true);
      onPreviewThemeConfig?.(nextTheme);
      return { ...prev, themeConfig: nextTheme };
    });
  };

  const handlePickProfile = (profileId: SetupWizardProfileId) => {
    const next = buildConfigFromProfile(profileId, draft.dontShowAgain);
    setDraft(next);
    setHasAppliedThemePreview(true);
    onPreviewThemeConfig?.(next.themeConfig);
  };

  const handleApply = () => {
    didApplyRef.current = true;
    onApply(draft);
  };

  const summaryRows = useMemo(
    () => buildSetupWizardSummary(draft, exportPresets),
    [draft, exportPresets]
  );

  if (!isOpen) return null;

  const activeStep = WIZARD_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === WIZARD_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
      data-testid="setup-wizard-modal"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--fv-border)] bg-white dark:bg-[#131317] text-[#111113] dark:text-[#F4F4F6] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#0D0D10]">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2
                id="setup-wizard-title"
                className="font-display text-base sm:text-lg font-bold tracking-tight"
              >
                Optional Setup Wizard
              </h2>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Tailor FrameVault&apos;s look, AI engines, bandwidth, and export defaults. Skip anytime or reopen from Settings.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close setup wizard"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Navigation Bar */}
        <nav
          aria-label="Setup wizard steps"
          className="flex items-center gap-1 px-4 sm:px-5 py-2.5 border-b border-[var(--fv-border)] overflow-x-auto"
        >
          {WIZARD_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const active = idx === stepIdx;
            const done = idx < stepIdx;
            return (
              <button
                key={step.id}
                type="button"
                data-testid={`setup-wizard-step-${step.id}`}
                onClick={() => setStepIdx(idx)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : done
                      ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/15'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {done ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">{step.label}</span>
                <span className="sm:hidden">{step.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Step Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {activeStep.id === 'profile' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold">Choose a starting profile</h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Pick the setup closest to how you work. You can fine-tune every setting in the next steps.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SETUP_WIZARD_PROFILES.map((profile, idx) => {
                  const selected = draft.profileId === profile.id;
                  const sw = THEME_SWATCHES[profile.config.themeConfig.themeId];
                  const isOddLast =
                    idx === SETUP_WIZARD_PROFILES.length - 1 &&
                    SETUP_WIZARD_PROFILES.length % 2 === 1;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      data-testid={`setup-wizard-profile-${profile.id}`}
                      aria-pressed={selected}
                      onClick={() => handlePickProfile(profile.id)}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer space-y-2.5 ${
                        isOddLast ? 'sm:col-span-2' : ''
                      } ${
                        selected
                          ? 'border-blue-600 bg-blue-600/[0.07]'
                          : 'border-[var(--fv-border)] bg-[#F7F7F5]/70 dark:bg-[#0D0D10]/70 hover:border-blue-500/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md border border-black/15 dark:border-white/15 flex items-center justify-center shrink-0 ${sw.bg}`}
                          >
                            <span className={`w-2.5 h-2.5 rounded-sm ${sw.accent}`} />
                          </span>
                          <span className="text-sm font-bold truncate">{profile.name}</span>
                        </div>
                        {selected && (
                          <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {profile.tagline}
                      </p>
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {profile.highlights.join(' · ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeStep.id === 'appearance' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">Studio Theme</h3>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Live preview active
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {STUDIO_THEME_PRESETS.map((preset) => {
                    const selected = draft.themeConfig.themeId === preset.id;
                    const sw = THEME_SWATCHES[preset.id];
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        data-testid={`setup-wizard-theme-${preset.id}`}
                        onClick={() => updateTheme({ themeId: preset.id, accentId: 'preset' })}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600/[0.08]'
                            : 'border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 hover:border-blue-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-1.5">
                            <span className={`w-4 h-4 rounded-sm border border-black/15 ${sw.bg}`} />
                            <span className={`w-4 h-4 rounded-sm border border-black/15 ${sw.card}`} />
                            <span className={`w-4 h-4 rounded-sm ${sw.accent}`} />
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                        </div>
                        <div className="text-xs font-bold">{preset.name}</div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {preset.mode === 'dark' ? 'Darkroom' : 'Daylight'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-[var(--fv-border)]">
                <div className="space-y-2 pt-3">
                  <span className="text-xs font-semibold block">Corner Style</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['sharp', 'balanced', 'editorial'] as StudioRadiusStyle[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => updateTheme({ radius: r })}
                        className={`py-2 px-2 rounded-lg border text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                          draft.themeConfig.radius === r
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-[var(--fv-border)] hover:border-blue-500/40'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-3">
                  <span className="text-xs font-semibold block">Workspace Density</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['studio', 'compact'] as StudioDensityStyle[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateTheme({ density: d })}
                        className={`py-2 px-2 rounded-lg border text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                          draft.themeConfig.density === d
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-[var(--fv-border)] hover:border-blue-500/40'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-3">
                  <span className="text-xs font-semibold inline-flex items-center gap-1.5">
                    <LayoutPanelLeft className="w-3.5 h-3.5" />
                    Left Sidebar
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, sidebarCollapsed: false }))}
                      className={`py-2 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        !draft.sidebarCollapsed
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-[var(--fv-border)] hover:border-blue-500/40'
                      }`}
                    >
                      Expanded
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, sidebarCollapsed: true }))}
                      className={`py-2 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        draft.sidebarCollapsed
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-[var(--fv-border)] hover:border-blue-500/40'
                      }`}
                    >
                      Collapsed
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeStep.id === 'ai' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">AI Gen &amp; Edit Backend</h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      Choose your default synthesis &amp; editing engine. Local endpoints can be configured later in Settings.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-[var(--fv-border)] p-0.5 bg-[#F7F7F5] dark:bg-[#0D0D10] shrink-0">
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, imageGenUiMode: 'simple' }))}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        draft.imageGenUiMode === 'simple'
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Prompt Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, imageGenUiMode: 'pro' }))}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        draft.imageGenUiMode === 'pro'
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Advanced
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {IMAGE_GEN_OPTIONS.map((opt) => {
                    const selected = draft.imageGenBackend === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            imageGenBackend: opt.id,
                            imageGenModel:
                              opt.id === 'gemini'
                                ? p.imageGenModel && ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === p.imageGenModel)
                                  ? p.imageGenModel
                                  : ONLINE_GEMINI_IMAGE_MODELS[0].id
                                : '',
                          }))
                        }
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600/[0.08]'
                            : 'border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 hover:border-blue-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{opt.label}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                          {opt.detail}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-[var(--fv-border)]">
                <div>
                  <h3 className="text-sm font-bold">AI Assistant &amp; Vision Provider</h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Used for workspace guidance, image captioning, and visual analysis.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {LLM_OPTIONS.map((opt) => {
                    const selected = draft.llmProvider === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDraft((p) => ({ ...p, llmProvider: opt.id }))}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600/[0.08]'
                            : 'border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 hover:border-blue-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{opt.label}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                          {opt.detail}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeStep.id === 'workflow' && (
            <div className="space-y-5">
              {/* Capture Data Saver */}
              <div className="p-4 rounded-xl border border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h3 className="text-sm font-bold">Capture Thumbnail Previews</h3>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Pause inline thumbnail downloads during web extraction to save bandwidth and speed up large galleries.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[var(--fv-border)] p-0.5 bg-white dark:bg-[#17171C] shrink-0">
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, showCapturePreviews: true }))}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      draft.showCapturePreviews
                        ? 'bg-blue-600 text-white'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Show Previews
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, showCapturePreviews: false }))}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      !draft.showCapturePreviews
                        ? 'bg-blue-600 text-white'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Data Saver
                  </button>
                </div>
              </div>

              {/* Default Batch Export Preset */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Default Batch Export Preset</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {exportPresets.map((preset) => {
                    const selected = draft.activeExportPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setDraft((p) => ({ ...p, activeExportPresetId: preset.id }))
                        }
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600/[0.08]'
                            : 'border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 hover:border-blue-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{preset.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                          {preset.outputFormat === 'keep' ? 'Original format' : preset.outputFormat.toUpperCase()} · Q{preset.quality}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Starting Studio */}
              <div className="space-y-2.5 pt-3 border-t border-[var(--fv-border)]">
                <h3 className="text-sm font-bold">Preferred Starting Studio</h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Opens automatically when no specific URL tab is requested.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {WIZARD_STARTING_TAB_OPTIONS.map((opt) => {
                    const selected = draft.startingTab === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDraft((p) => ({ ...p, startingTab: opt.id }))}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600/[0.08]'
                            : 'border-[var(--fv-border)] bg-[#F7F7F5]/60 dark:bg-[#0D0D10]/60 hover:border-blue-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{opt.label}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                          {opt.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeStep.id === 'review' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold">Review your setup</h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Applying saves these preferences to your workspace immediately. Every option can be changed later in Settings.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--fv-border)] divide-y divide-[var(--fv-border)] overflow-hidden">
                {summaryRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-4 py-2.5 bg-[#F7F7F5]/50 dark:bg-[#0D0D10]/60 text-xs"
                  >
                    <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                      {row.label}
                    </span>
                    <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1">
                You can re-run this wizard anytime from Settings or the Ctrl+K quick-jump palette.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#0D0D10]">
          <button
            type="button"
            data-testid="setup-wizard-skip-btn"
            onClick={handleClose}
            className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer px-2 py-1.5"
          >
            Skip for Now
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="h-9 px-3 rounded-lg border border-[var(--fv-border)] bg-white dark:bg-[#1A1A20] text-xs font-semibold inline-flex items-center gap-1 hover:border-blue-500/50 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                data-testid="setup-wizard-next-btn"
                onClick={() => setStepIdx((i) => Math.min(WIZARD_STEPS.length - 1, i + 1))}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="setup-wizard-apply-btn"
                onClick={handleApply}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Apply &amp; Optimize
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
