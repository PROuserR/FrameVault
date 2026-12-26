/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_STUDIO_THEME_CONFIG,
  resolveEffectiveAccent,
  resolveEffectiveFontPairing,
  resolveStudioThemePreset,
  sanitizeStudioThemeConfig,
  type StudioThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  type ImageGenUiMode,
  type StorageLike,
} from '@/utils/image-gen/imageGenUxLogic';
import {
  DEFAULT_ONLINE_GEMINI_VISION_MODEL,
  type LlmProviderMode,
} from '@/utils/assistant/customLlmConfig';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  type ImageGenBackendType,
} from '@/utils/image-gen/localImageGenConfig';
import { DEFAULT_EXPORT_PRESETS } from '@/utils/editor/batchExportPresets';

export const SETUP_WIZARD_STATE_STORAGE_KEY = 'fv_setup_wizard_v1';

export type SetupWizardStatus = 'pending' | 'completed' | 'dismissed';

export type SetupWizardProfileId =
  | 'balanced'
  | 'creator'
  | 'archivist'
  | 'ai-power'
  | 'speed-saver';

export type WizardStartingTab =
  | 'home'
  | 'scraper'
  | 'gallery'
  | 'editor'
  | 'gif'
  | 'classifier'
  | 'generate';

export interface SetupWizardState {
  status: SetupWizardStatus;
  profileId: SetupWizardProfileId;
  startingTab: WizardStartingTab;
  dontShowAgain: boolean;
  updatedAt: number;
}

export interface SetupWizardConfig {
  profileId: SetupWizardProfileId;
  themeConfig: StudioThemeConfig;
  sidebarCollapsed: boolean;
  showCapturePreviews: boolean;
  imageGenUiMode: ImageGenUiMode;
  imageGenBackend: ImageGenBackendType;
  imageGenModel: string;
  llmProvider: LlmProviderMode;
  llmModel: string;
  activeExportPresetId: string;
  startingTab: WizardStartingTab;
  dontShowAgain: boolean;
}

export interface SetupWizardProfilePreset {
  id: SetupWizardProfileId;
  name: string;
  tagline: string;
  highlights: string[];
  config: Omit<SetupWizardConfig, 'profileId' | 'dontShowAgain'>;
}

export const WIZARD_STARTING_TAB_OPTIONS: ReadonlyArray<{
  id: WizardStartingTab;
  label: string;
  description: string;
}> = [
  {
    id: 'home',
    label: 'Overview & Vision',
    description: 'Workstation manifesto, studio map & quick workflows',
  },
  {
    id: 'scraper',
    label: 'Capture Studio',
    description: 'Extract web galleries, nested hubs & Instagram feeds',
  },
  {
    id: 'gallery',
    label: 'Gallery',
    description: 'Browse local folders or LAN/SMB media shares',
  },
  {
    id: 'editor',
    label: 'Photo Editor',
    description: 'Batch resize, crop, convert formats & watermarks',
  },
  {
    id: 'gif',
    label: 'GIF Maker',
    description: 'Turn frames and clips into optimized looping GIFs',
  },
  {
    id: 'classifier',
    label: 'Face Sort',
    description: 'Cluster and sort photos by detected subjects',
  },
  {
    id: 'generate',
    label: 'AI Gen & Edit',
    description: 'Synthesize, inpaint & remix images with AI engines',
  },
];

const VALID_PROFILE_IDS = new Set<string>([
  'balanced',
  'creator',
  'archivist',
  'ai-power',
  'speed-saver',
]);

const VALID_STARTING_TABS = new Set<string>(
  WIZARD_STARTING_TAB_OPTIONS.map((t) => t.id)
);

export const SETUP_WIZARD_PROFILES: ReadonlyArray<SetupWizardProfilePreset> = [
  {
    id: 'balanced',
    name: 'Balanced Studio',
    tagline: 'Clean darkroom defaults ready for capture, browsing, and editing.',
    highlights: ['Obsidian Atelier', 'Expanded sidebar', 'Archival ZIP preset'],
    config: {
      themeConfig: { ...DEFAULT_STUDIO_THEME_CONFIG },
      sidebarCollapsed: false,
      showCapturePreviews: true,
      imageGenUiMode: 'simple',
      imageGenBackend: 'gemini',
      imageGenModel: DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
      llmProvider: 'builtin',
      llmModel: 'gemma3:4b',
      activeExportPresetId: 'preset-archival-original',
      startingTab: 'scraper',
    },
  },
  {
    id: 'creator',
    name: 'AI Creator',
    tagline: 'Focused canvas tuned for rapid prompting, remixing, and image edits.',
    highlights: ['Midnight Cobalt', 'Starts in AI Gen & Edit', 'Advanced controls'],
    config: {
      themeConfig: {
        themeId: 'midnight-indigo',
        accentId: 'sky',
        fontId: 'atelier-sans',
        radius: 'balanced',
        density: 'studio',
      },
      sidebarCollapsed: true,
      showCapturePreviews: true,
      imageGenUiMode: 'pro',
      imageGenBackend: 'gemini',
      imageGenModel: 'gemini-nano-banana-2.1',
      llmProvider: 'gemini',
      llmModel: DEFAULT_ONLINE_GEMINI_VISION_MODEL,
      activeExportPresetId: 'preset-social-square-1080',
      startingTab: 'generate',
    },
  },
  {
    id: 'archivist',
    name: 'Gallery Archivist',
    tagline: 'High-clarity daylight workspace built for inspecting large photo sets.',
    highlights: ['Archival Paper', 'Starts in Gallery', 'Original ZIP export'],
    config: {
      themeConfig: {
        themeId: 'archival-paper',
        accentId: 'cobalt',
        fontId: 'editorial-serif',
        radius: 'editorial',
        density: 'studio',
      },
      sidebarCollapsed: false,
      showCapturePreviews: true,
      imageGenUiMode: 'simple',
      imageGenBackend: 'gemini',
      imageGenModel: DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
      llmProvider: 'builtin',
      llmModel: 'gemma3:4b',
      activeExportPresetId: 'preset-archival-original',
      startingTab: 'gallery',
    },
  },
  {
    id: 'ai-power',
    name: 'Local AI Power User',
    tagline: 'Compact pro layout configured for ComfyUI and local Ollama endpoints.',
    highlights: ['Botanical Obsidian', 'ComfyUI + Ollama', 'Compact density'],
    config: {
      themeConfig: {
        themeId: 'forest-studio',
        accentId: 'emerald',
        fontId: 'swiss-geometric',
        radius: 'sharp',
        density: 'compact',
      },
      sidebarCollapsed: true,
      showCapturePreviews: true,
      imageGenUiMode: 'pro',
      imageGenBackend: 'comfyui',
      imageGenModel: '',
      llmProvider: 'ollama',
      llmModel: 'gemma3:4b',
      activeExportPresetId: 'preset-web-webp-1600',
      startingTab: 'generate',
    },
  },
  {
    id: 'speed-saver',
    name: 'Low-Bandwidth Saver',
    tagline: 'Lightweight capture mode that skips inline thumbnails and exports WebP.',
    highlights: ['Data Saver previews off', 'Compact rail', 'WebP 1600px export'],
    config: {
      themeConfig: {
        themeId: 'amber-darkroom',
        accentId: 'amber',
        fontId: 'atelier-sans',
        radius: 'sharp',
        density: 'compact',
      },
      sidebarCollapsed: true,
      showCapturePreviews: false,
      imageGenUiMode: 'simple',
      imageGenBackend: 'gemini',
      imageGenModel: DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
      llmProvider: 'builtin',
      llmModel: 'gemma3:4b',
      activeExportPresetId: 'preset-web-webp-1600',
      startingTab: 'scraper',
    },
  },
];

export const DEFAULT_SETUP_WIZARD_STATE: SetupWizardState = {
  status: 'pending',
  profileId: 'balanced',
  startingTab: 'scraper',
  dontShowAgain: false,
  updatedAt: 0,
};

export function getSetupWizardProfile(
  profileId: SetupWizardProfileId
): SetupWizardProfilePreset {
  return (
    SETUP_WIZARD_PROFILES.find((p) => p.id === profileId) ||
    SETUP_WIZARD_PROFILES[0]
  );
}

export function buildConfigFromProfile(
  profileId: SetupWizardProfileId,
  dontShowAgain = true
): SetupWizardConfig {
  const preset = getSetupWizardProfile(profileId);
  return {
    profileId: preset.id,
    themeConfig: { ...preset.config.themeConfig },
    sidebarCollapsed: preset.config.sidebarCollapsed,
    showCapturePreviews: preset.config.showCapturePreviews,
    imageGenUiMode: preset.config.imageGenUiMode,
    imageGenBackend: preset.config.imageGenBackend,
    imageGenModel: preset.config.imageGenModel,
    llmProvider: preset.config.llmProvider,
    llmModel: preset.config.llmModel,
    activeExportPresetId: preset.config.activeExportPresetId,
    startingTab: preset.config.startingTab,
    dontShowAgain,
  };
}

export function sanitizeSetupWizardState(raw: unknown): SetupWizardState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETUP_WIZARD_STATE };
  }
  const rec = raw as Partial<SetupWizardState>;
  const status: SetupWizardStatus =
    rec.status === 'completed' || rec.status === 'dismissed'
      ? rec.status
      : 'pending';
  const profileId: SetupWizardProfileId = VALID_PROFILE_IDS.has(
    String(rec.profileId || '')
  )
    ? (rec.profileId as SetupWizardProfileId)
    : 'balanced';
  const startingTab: WizardStartingTab = VALID_STARTING_TABS.has(
    String(rec.startingTab || '')
  )
    ? (rec.startingTab as WizardStartingTab)
    : 'scraper';
  return {
    status,
    profileId,
    startingTab,
    dontShowAgain: Boolean(rec.dontShowAgain),
    updatedAt: Number(rec.updatedAt) || 0,
  };
}

export function readSetupWizardState(
  storage?: Pick<StorageLike, 'getItem'> | null
): SetupWizardState {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return { ...DEFAULT_SETUP_WIZARD_STATE };
  try {
    const raw = target.getItem(SETUP_WIZARD_STATE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETUP_WIZARD_STATE };
    return sanitizeSetupWizardState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETUP_WIZARD_STATE };
  }
}

export function writeSetupWizardState(
  state: SetupWizardState,
  storage?: Pick<StorageLike, 'setItem'> | null
): SetupWizardState {
  const clean = sanitizeSetupWizardState({
    ...state,
    updatedAt: state.updatedAt || Date.now(),
  });
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (target) {
    try {
      target.setItem(SETUP_WIZARD_STATE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function shouldShowOptionalWizardBanner(state: SetupWizardState): boolean {
  return state.status === 'pending' && !state.dontShowAgain;
}

export interface SetupWizardSummaryRow {
  label: string;
  value: string;
}

export function formatLlmProviderLabel(provider: LlmProviderMode): string {
  switch (provider) {
    case 'gemini':
      return 'Online Gemini Vision';
    case 'ollama':
      return 'Ollama (Local)';
    case 'openai-compat':
      return 'LM Studio / OpenAI-Compat';
    default:
      return 'Built-in Local / Auto';
  }
}

export function formatImageGenBackendLabel(backend: ImageGenBackendType): string {
  switch (backend) {
    case 'gemini':
      return 'Online Gemini AI';
    case 'comfyui':
      return 'ComfyUI (Local)';
    case 'a1111':
      return 'SD WebUI / Forge';
    case 'openai-images':
      return 'OpenAI Images API';
    case 'custom-rest':
      return 'MOSS / Custom REST';
    default:
      return backend;
  }
}

export function buildSetupWizardSummary(
  config: SetupWizardConfig,
  availableExportPresets: ReadonlyArray<{ id: string; name: string }> = DEFAULT_EXPORT_PRESETS
): SetupWizardSummaryRow[] {
  const cleanTheme = sanitizeStudioThemeConfig(config.themeConfig);
  const preset = resolveStudioThemePreset(cleanTheme.themeId);
  const accent = resolveEffectiveAccent(preset, cleanTheme.accentId);
  const font = resolveEffectiveFontPairing(preset, cleanTheme.fontId);
  const profile = getSetupWizardProfile(config.profileId);
  const startOption =
    WIZARD_STARTING_TAB_OPTIONS.find((t) => t.id === config.startingTab) ||
    WIZARD_STARTING_TAB_OPTIONS[0];
  const exportPreset =
    availableExportPresets.find((p) => p.id === config.activeExportPresetId) ||
    DEFAULT_EXPORT_PRESETS[0];

  return [
    {
      label: 'Profile',
      value: profile.name,
    },
    {
      label: 'Appearance',
      value: `${preset.name} · ${accent.name} · ${font.name}`,
    },
    {
      label: 'Layout',
      value: `${cleanTheme.density === 'compact' ? 'Compact' : 'Studio'} density · ${
        config.sidebarCollapsed ? 'Collapsed rail' : 'Expanded sidebar'
      }`,
    },
    {
      label: 'Starting Studio',
      value: startOption.label,
    },
    {
      label: 'AI Gen & Edit',
      value: `${formatImageGenBackendLabel(config.imageGenBackend)} (${
        config.imageGenUiMode === 'pro' ? 'Advanced' : 'Prompt Only'
      })`,
    },
    {
      label: 'AI Assistant',
      value: formatLlmProviderLabel(config.llmProvider),
    },
    {
      label: 'Capture Previews',
      value: config.showCapturePreviews ? 'Enabled (Standard)' : 'Paused (Data Saver)',
    },
    {
      label: 'Default Export',
      value: exportPreset ? exportPreset.name : 'Archival Original (.zip)',
    },
  ];
}

export function resolveBackendBaseUrlForWizard(backend: ImageGenBackendType): {
  baseUrl: string;
  customEndpointPath: string;
} {
  switch (backend) {
    case 'comfyui':
      return { baseUrl: 'http://127.0.0.1:8188', customEndpointPath: '' };
    case 'a1111':
      return { baseUrl: 'http://127.0.0.1:7860', customEndpointPath: '' };
    case 'openai-images':
      return { baseUrl: 'http://127.0.0.1:8000/v1', customEndpointPath: '' };
    case 'custom-rest':
      return { baseUrl: 'http://127.0.0.1:8000', customEndpointPath: '/generate' };
    default:
      return { baseUrl: '', customEndpointPath: '' };
  }
}

export function resolveLlmBaseUrlForWizard(provider: LlmProviderMode): string {
  if (provider === 'openai-compat') return 'http://localhost:1234/v1';
  return 'http://localhost:11434';
}
