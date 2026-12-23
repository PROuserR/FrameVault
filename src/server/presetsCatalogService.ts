/**
 * @module presetsCatalogService
 * Exposes all FrameVault studio presets, themes, aspect ratios, AI styles,
 * diffusion schedulers, workflow templates, and export presets via `GET /api/presets`.
 */
import {
  buildPresetAdjustments,
  COLOR_PRESETS,
  DEFAULT_ADJUSTMENTS,
} from '@/utils/editor/imageFilterLogic.ts';
import {
  FAMOUS_ASPECT_CATEGORIES,
  FAMOUS_ASPECT_PRESETS,
} from '@/utils/image-gen/famousAspectPresets.ts';
import {
  STUDIO_ACCENT_OPTIONS,
  STUDIO_FONT_PAIRINGS,
  STUDIO_THEME_PRESETS,
} from '@/utils/settings/studioThemes.ts';
import {
  IMAGE_GEN_STYLES,
  IMAGE_GEN_STYLE_CATEGORIES,
  IMAGE_GEN_STYLE_INTENSITIES,
} from '@/utils/image-gen/imageGenStyles.ts';
import {
  DEFAULT_SAMPLERS_BY_BACKEND,
  DEFAULT_SCHEDULERS_BY_BACKEND,
  IMAGE_GEN_BACKEND_PRESETS,
  ONLINE_GEMINI_IMAGE_MODELS,
} from '@/utils/image-gen/localImageGenConfig.ts';
import { QUICK_LOCAL_MODEL_SUGGESTIONS } from '@/utils/image-gen/imageGenModelPresets.ts';
import {
  AI_WORKFLOW_CONSISTENCY_OPTIONS,
  AI_WORKFLOW_TEMPLATES,
  MAX_WORKFLOW_TOTAL_IMAGES,
} from '@/utils/image-gen/aiWorkflowPlanner.ts';
import {
  DEFAULT_EXPORT_PRESETS,
  NAMING_TEMPLATE_TOKENS,
} from '@/utils/editor/batchExportPresets.ts';
import { IMAGE_CONVERTER_FORMATS } from '@/utils/editor/imageConverterLogic.ts';

export type PresetsCatalogCategory =
  | 'color'
  | 'aspect'
  | 'themes'
  | 'ai-styles'
  | 'ai-models'
  | 'workflows'
  | 'export'
  | 'formats';

export function buildPresetsCatalogObject() {
  return {
    color: {
      presets: COLOR_PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        tagline: p.tagline,
        adjustments: buildPresetAdjustments(p.id),
      })),
      defaultAdjustments: DEFAULT_ADJUSTMENTS,
    },
    aspect: {
      categories: FAMOUS_ASPECT_CATEGORIES,
      presets: FAMOUS_ASPECT_PRESETS,
    },
    themes: {
      themes: STUDIO_THEME_PRESETS,
      accents: STUDIO_ACCENT_OPTIONS,
      fonts: STUDIO_FONT_PAIRINGS,
      radiusStyles: ['sharp', 'balanced', 'editorial'],
      densityStyles: ['studio', 'compact'],
    },
    'ai-styles': {
      categories: IMAGE_GEN_STYLE_CATEGORIES,
      intensities: IMAGE_GEN_STYLE_INTENSITIES,
      styles: IMAGE_GEN_STYLES,
    },
    'ai-models': {
      backends: IMAGE_GEN_BACKEND_PRESETS,
      onlineGeminiModels: ONLINE_GEMINI_IMAGE_MODELS,
      quickLocalModels: QUICK_LOCAL_MODEL_SUGGESTIONS,
      samplersByBackend: DEFAULT_SAMPLERS_BY_BACKEND,
      schedulersByBackend: DEFAULT_SCHEDULERS_BY_BACKEND,
    },
    workflows: {
      templates: AI_WORKFLOW_TEMPLATES,
      consistencyModes: AI_WORKFLOW_CONSISTENCY_OPTIONS,
      maxWorkflowImages: MAX_WORKFLOW_TOTAL_IMAGES,
    },
    export: {
      presets: DEFAULT_EXPORT_PRESETS,
      namingTokens: NAMING_TEMPLATE_TOKENS,
    },
    formats: {
      converterFormats: IMAGE_CONVERTER_FORMATS,
      processFormats: ['keep', 'jpeg', 'png', 'webp', 'avif'],
    },
  };
}

export function buildPresetsCatalog(categoryFilter?: string | null) {
  const full = buildPresetsCatalogObject();
  const normalized = (categoryFilter || '').trim().toLowerCase() as PresetsCatalogCategory;

  if (normalized && normalized in full) {
    return {
      category: normalized,
      data: full[normalized as keyof typeof full],
    };
  }

  return {
    categories: Object.keys(full),
    catalog: full,
  };
}
