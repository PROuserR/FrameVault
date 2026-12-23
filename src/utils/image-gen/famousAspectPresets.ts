/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AspectRatioPreset } from '@/utils/editor/imageTransformLogic';

export type FamousAspectCategory = 'social' | 'wallpaper' | 'cinema-print';

export interface FamousAspectCategoryMeta {
  id: FamousAspectCategory;
  label: string;
}

export interface FamousAspectPreset {
  id: string;
  category: FamousAspectCategory;
  name: string;
  shortDesc: string;
  ratioLabel: string;
  cropAspectId: Exclude<AspectRatioPreset, 'free'>;
  /** Diffusion-friendly dimensions (multiples of 8, ~1MP) for AI Image Generation */
  genWidth: number;
  genHeight: number;
  /** Native platform/device export dimensions (px) for Crop & Resize */
  exportWidth: number;
  exportHeight: number;
}

export const FAMOUS_ASPECT_CATEGORIES: readonly FamousAspectCategoryMeta[] = [
  { id: 'social', label: 'Social' },
  { id: 'wallpaper', label: 'Wallpapers' },
  { id: 'cinema-print', label: 'Cinema & Print' },
];

export const FAMOUS_ASPECT_PRESETS: readonly FamousAspectPreset[] = [
  // Social Media
  {
    id: 'ig-post',
    category: 'social',
    name: 'Instagram Post',
    shortDesc: 'Square feed post',
    ratioLabel: '1:1',
    cropAspectId: '1:1',
    genWidth: 1024,
    genHeight: 1024,
    exportWidth: 1080,
    exportHeight: 1080,
  },
  {
    id: 'ig-portrait',
    category: 'social',
    name: 'Instagram Portrait',
    shortDesc: 'Tall feed post',
    ratioLabel: '4:5',
    cropAspectId: '4:5',
    genWidth: 896,
    genHeight: 1120,
    exportWidth: 1080,
    exportHeight: 1350,
  },
  {
    id: 'ig-story-reels',
    category: 'social',
    name: 'Story / Reels / TikTok',
    shortDesc: 'Full-screen vertical video',
    ratioLabel: '9:16',
    cropAspectId: '9:16',
    genWidth: 768,
    genHeight: 1344,
    exportWidth: 1080,
    exportHeight: 1920,
  },
  {
    id: 'yt-thumbnail',
    category: 'social',
    name: 'YouTube Thumbnail',
    shortDesc: 'HD video cover',
    ratioLabel: '16:9',
    cropAspectId: '16:9',
    genWidth: 1344,
    genHeight: 768,
    exportWidth: 1280,
    exportHeight: 720,
  },
  {
    id: 'pinterest-pin',
    category: 'social',
    name: 'Pinterest Pin',
    shortDesc: 'Standard vertical pin',
    ratioLabel: '2:3',
    cropAspectId: '2:3',
    genWidth: 832,
    genHeight: 1248,
    exportWidth: 1000,
    exportHeight: 1500,
  },
  {
    id: 'x-header',
    category: 'social',
    name: 'X / Twitter Header',
    shortDesc: 'Profile banner',
    ratioLabel: '3:1',
    cropAspectId: '3:1',
    genWidth: 1536,
    genHeight: 512,
    exportWidth: 1500,
    exportHeight: 500,
  },
  {
    id: 'og-social-card',
    category: 'social',
    name: 'Link Preview (OG)',
    shortDesc: 'Open Graph share card',
    ratioLabel: '1.91:1',
    cropAspectId: '1.91:1',
    genWidth: 1344,
    genHeight: 704,
    exportWidth: 1200,
    exportHeight: 630,
  },

  // Device Wallpapers
  {
    id: 'iphone-wallpaper',
    category: 'wallpaper',
    name: 'iPhone Wallpaper',
    shortDesc: 'Modern iPhone lock screen',
    ratioLabel: '9:19.5',
    cropAspectId: '9:19.5',
    genWidth: 768,
    genHeight: 1664,
    exportWidth: 1290,
    exportHeight: 2796,
  },
  {
    id: 'android-wallpaper',
    category: 'wallpaper',
    name: 'Android Wallpaper',
    shortDesc: 'Tall OLED phone screen',
    ratioLabel: '9:20',
    cropAspectId: '9:20',
    genWidth: 720,
    genHeight: 1600,
    exportWidth: 1080,
    exportHeight: 2400,
  },
  {
    id: 'ipad-wallpaper',
    category: 'wallpaper',
    name: 'iPad / Tablet',
    shortDesc: 'Portrait tablet screen',
    ratioLabel: '3:4',
    cropAspectId: '3:4',
    genWidth: 896,
    genHeight: 1152,
    exportWidth: 2048,
    exportHeight: 2732,
  },
  {
    id: 'desktop-4k',
    category: 'wallpaper',
    name: 'Desktop 4K',
    shortDesc: 'Widescreen monitor',
    ratioLabel: '16:9',
    cropAspectId: '16:9',
    genWidth: 1344,
    genHeight: 768,
    exportWidth: 3840,
    exportHeight: 2160,
  },
  {
    id: 'macbook-display',
    category: 'wallpaper',
    name: 'MacBook Display',
    shortDesc: 'Retina 16:10 laptop',
    ratioLabel: '16:10',
    cropAspectId: '16:10',
    genWidth: 1280,
    genHeight: 800,
    exportWidth: 2560,
    exportHeight: 1600,
  },
  {
    id: 'ultrawide-monitor',
    category: 'wallpaper',
    name: 'Ultrawide 21:9',
    shortDesc: 'Curved panoramic monitor',
    ratioLabel: '21:9',
    cropAspectId: '21:9',
    genWidth: 1536,
    genHeight: 640,
    exportWidth: 3440,
    exportHeight: 1440,
  },

  // Cinema & Print
  {
    id: 'cinema-anamorphic',
    category: 'cinema-print',
    name: 'Cinema Scope',
    shortDesc: 'Anamorphic theatrical frame',
    ratioLabel: '2.39:1',
    cropAspectId: '2.39:1',
    genWidth: 1536,
    genHeight: 640,
    exportWidth: 2560,
    exportHeight: 1072,
  },
  {
    id: 'film-35mm',
    category: 'cinema-print',
    name: '35mm / DSLR Photo',
    shortDesc: 'Classic photography frame',
    ratioLabel: '3:2',
    cropAspectId: '3:2',
    genWidth: 1248,
    genHeight: 832,
    exportWidth: 1800,
    exportHeight: 1200,
  },
  {
    id: 'movie-poster',
    category: 'cinema-print',
    name: 'Movie Poster',
    shortDesc: '27×40 theatrical one-sheet',
    ratioLabel: '2:3',
    cropAspectId: '2:3',
    genWidth: 832,
    genHeight: 1248,
    exportWidth: 2000,
    exportHeight: 3000,
  },
  {
    id: 'a4-print',
    category: 'cinema-print',
    name: 'A4 / Magazine Print',
    shortDesc: 'ISO 216 vertical page',
    ratioLabel: '1:1.41',
    cropAspectId: '1:1.41',
    genWidth: 832,
    genHeight: 1184,
    exportWidth: 2480,
    exportHeight: 3508,
  },
  {
    id: 'book-cover',
    category: 'cinema-print',
    name: 'Book / Kindle Cover',
    shortDesc: '5:8 editorial cover',
    ratioLabel: '5:8',
    cropAspectId: '5:8',
    genWidth: 800,
    genHeight: 1280,
    exportWidth: 1600,
    exportHeight: 2560,
  },
  {
    id: 'medium-format',
    category: 'cinema-print',
    name: 'Medium Format',
    shortDesc: 'Classic 4:3 editorial frame',
    ratioLabel: '4:3',
    cropAspectId: '4:3',
    genWidth: 1152,
    genHeight: 896,
    exportWidth: 1600,
    exportHeight: 1200,
  },
];

export function filterFamousAspectPresets(
  category: FamousAspectCategory
): FamousAspectPreset[] {
  return FAMOUS_ASPECT_PRESETS.filter((preset) => preset.category === category);
}

export function getFamousPresetDimensions(
  preset: FamousAspectPreset,
  mode: 'gen' | 'export'
): { width: number; height: number } {
  return mode === 'gen'
    ? { width: preset.genWidth, height: preset.genHeight }
    : { width: preset.exportWidth, height: preset.exportHeight };
}

export function findMatchingFamousAspectPreset(
  width: number,
  height: number,
  mode: 'gen' | 'export',
  preferredCategory?: FamousAspectCategory
): FamousAspectPreset | null {
  const ordered = preferredCategory
    ? [
        ...FAMOUS_ASPECT_PRESETS.filter((p) => p.category === preferredCategory),
        ...FAMOUS_ASPECT_PRESETS.filter((p) => p.category !== preferredCategory),
      ]
    : FAMOUS_ASPECT_PRESETS;

  for (const preset of ordered) {
    const dims = getFamousPresetDimensions(preset, mode);
    if (dims.width === width && dims.height === height) {
      return preset;
    }
  }
  return null;
}

/**
 * Computes crisp miniature SVG rectangle geometry centered inside a square viewBox
 * so each aspect preset displays its true visual shape.
 */
export function computeMiniFrameRect(
  width: number,
  height: number,
  viewBoxSize = 18,
  maxSpan = 13
): { x: number; y: number; width: number; height: number } {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const ratio = safeW / safeH;

  let rectW = maxSpan;
  let rectH = maxSpan;
  if (ratio >= 1) {
    rectW = maxSpan;
    rectH = Math.max(4, Math.round((maxSpan / ratio) * 10) / 10);
  } else {
    rectH = maxSpan;
    rectW = Math.max(4, Math.round(maxSpan * ratio * 10) / 10);
  }

  return {
    x: Math.round(((viewBoxSize - rectW) / 2) * 10) / 10,
    y: Math.round(((viewBoxSize - rectH) / 2) * 10) / 10,
    width: rectW,
    height: rectH,
  };
}
