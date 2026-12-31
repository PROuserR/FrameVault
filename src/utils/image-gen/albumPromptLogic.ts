/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { stripModelThoughtBlocks } from '@/utils/assistant/gemmaCaptionLogic';

export type AlbumPromptStyle =
  | 'detailed-gen'
  | 'flux-natural'
  | 'sdxl-tags'
  | 'concise'
  | 'edit-instruction';

export interface AlbumPromptStyleMeta {
  id: AlbumPromptStyle;
  label: string;
  shortDescription: string;
}

export const ALBUM_PROMPT_STYLES: AlbumPromptStyleMeta[] = [
  {
    id: 'detailed-gen',
    label: 'Detailed Gen Prompt',
    shortDescription: 'Rich subject, wardrobe, lighting, composition & camera details',
  },
  {
    id: 'flux-natural',
    label: 'Flux / Gemini Natural',
    shortDescription: 'Cohesive editorial prose tailored for Gemini, Flux & Qwen-Image',
  },
  {
    id: 'sdxl-tags',
    label: 'Tags / Keywords',
    shortDescription: 'Comma-separated visual descriptors for SDXL, ComfyUI & A1111',
  },
  {
    id: 'concise',
    label: 'Concise Core Prompt',
    shortDescription: 'Crisp single-sentence 15–30 word scene prompt',
  },
  {
    id: 'edit-instruction',
    label: 'Edit / Style Transfer',
    shortDescription: 'Describes visual look + transferable stylistic cues',
  },
];

export type AlbumPromptExportFormat =
  | 'double-newline'
  | 'numbered'
  | 'one-per-line'
  | 'filename-prefixed'
  | 'json'
  | 'csv';

export type AlbumPromptItemStatus = 'pending' | 'processing' | 'done' | 'error';

export type AlbumSourceKind = 'local-picker' | 'server-dir' | 'gallery-album';

export interface AlbumPromptItem {
  id: string;
  filename: string;
  relativePath: string;
  previewUrl: string;
  objectUrlToRevoke?: string;
  dataUrl?: string;
  serverRootDir?: string;
  serverRelativePath?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  status: AlbumPromptItemStatus;
  prompt: string;
  error?: string;
  engineLabel?: string;
  durationMs?: number;
}

export interface AlbumPromptSummary {
  total: number;
  pending: number;
  processing: number;
  done: number;
  error: number;
  completedPercent: number;
}

export const MAX_ALBUM_PROMPT_ITEMS = 150;

const SUPPORTED_ALBUM_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?)$/i;

export function normalizeAlbumPromptStyle(raw: unknown): AlbumPromptStyle {
  if (
    raw === 'flux-natural' ||
    raw === 'sdxl-tags' ||
    raw === 'concise' ||
    raw === 'edit-instruction'
  ) {
    return raw;
  }
  return 'detailed-gen';
}

export function isSupportedAlbumImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/') && !mime.includes('svg')) {
    return true;
  }
  return SUPPORTED_ALBUM_EXT_RE.test(file.name || '');
}

export function sortAlbumEntriesNatural<T extends { relativePath?: string; filename: string }>(
  items: T[]
): T[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...items].sort((a, b) =>
    collator.compare(a.relativePath || a.filename, b.relativePath || b.filename)
  );
}

export function summarizeAlbumPromptItems(items: AlbumPromptItem[]): AlbumPromptSummary {
  let pending = 0;
  let processing = 0;
  let done = 0;
  let error = 0;

  for (const item of items) {
    if (item.status === 'pending') pending += 1;
    else if (item.status === 'processing') processing += 1;
    else if (item.status === 'done') done += 1;
    else if (item.status === 'error') error += 1;
  }

  const total = items.length;
  const finished = done + error;
  const completedPercent = total > 0 ? Math.round((finished / total) * 100) : 0;

  return {
    total,
    pending,
    processing,
    done,
    error,
    completedPercent,
  };
}

export function buildAlbumPromptSystemInstruction(style: AlbumPromptStyle): string {
  const styleRule = (() => {
    switch (style) {
      case 'flux-natural':
        return 'Write a single cohesive, vivid natural-language photograph or artwork generation paragraph optimized for modern multimodal models (Flux, Qwen-Image, Gemini). Describe subjects, poses, wardrobe/materials, spatial framing, lighting quality, color palette, and environment naturally.';
      case 'sdxl-tags':
        return 'Output a crisp comma-separated list of descriptive generation tags/phrases ordered by importance: shot type & subject, appearance/wardrobe, pose/action, background setting, lighting, color tone, and lens/medium aesthetic. Avoid buzzword spam like "8k, masterpiece, trending on artstation".';
      case 'concise':
        return 'Write a crisp, high-signal 15 to 35 word image generation prompt capturing the core subject, action, setting, and lighting mood cleanly.';
      case 'edit-instruction':
        return 'Write a clear visual prompt suitable for recreating or adapting this image look in AI Edit workflows: specify main subject composition, key visual motifs, surface textures, lighting setup, and palette.';
      case 'detailed-gen':
      default:
        return 'Write a rich, concrete image generation prompt describing the exact visible subject(s), pose or expression, clothing/materials, props, background environment, framing/camera angle, lighting direction, and color/atmosphere.';
    }
  })();

  return [
    'You are an expert AI image-generation prompt engineer analyzing an image from a visual album.',
    styleRule,
    'Return ONLY the final ready-to-use prompt text for generating an image.',
    'Do NOT include preambles like "Here is the prompt:", labels like "Prompt:", markdown code fences, bullet points, or meta commentary.',
  ].join(' ');
}

export function buildAlbumPromptUserInstruction(params: {
  style: AlbumPromptStyle;
  filename?: string;
  customGuidance?: string;
}): string {
  const lines: string[] = [];
  if (params.filename) {
    lines.push(`Inspect this album image (${params.filename}) and write its image generation prompt.`);
  } else {
    lines.push('Inspect this album image and write its image generation prompt.');
  }

  if (params.style === 'sdxl-tags') {
    lines.push('Format as a single comma-separated tag prompt with no bullets or headers.');
  } else {
    lines.push('Output strictly the single prompt paragraph with no extra commentary.');
  }

  const guidance = (params.customGuidance || '').trim();
  if (guidance) {
    lines.push(`Additional album guidance: ${guidance}`);
  }

  return lines.join('\n');
}

export function applyPromptAffixes(prompt: string, prefix?: string, suffix?: string): string {
  const core = (prompt || '').trim();
  if (!core) return '';
  const cleanPrefix = (prefix || '').trim().replace(/[,\s]+$/, '');
  const cleanSuffix = (suffix || '').trim().replace(/^[,\s]+/, '');

  const parts: string[] = [];
  if (cleanPrefix) parts.push(cleanPrefix);
  parts.push(core);
  if (cleanSuffix) parts.push(cleanSuffix);

  return parts.join(', ').replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim();
}

export function sanitizeGeneratedImagePrompt(
  rawResponse: string,
  options?: { prefix?: string; suffix?: string }
): string {
  let text = stripModelThoughtBlocks(rawResponse || '').trim();
  if (!text) return '';

  // Unwrap fenced block if model wrapped the prompt
  const fenced = text.match(/```[a-zA-Z]*\s*([\s\S]*?)```/);
  if (fenced && fenced[1]) {
    text = fenced[1].trim();
  }

  // Handle accidental JSON wrapper { "prompt": "..." }
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed.prompt === 'string' && parsed.prompt.trim()) {
        text = parsed.prompt.trim();
      }
    } catch {
      // Keep raw text if not valid JSON
    }
  }

  // Strip leading/trailing quotes and markdown wrappers early
  text = text.replace(/^["'`]+|["'`]+$/g, '').trim();

  // Strip common conversational preambles or markdown labels
  text = text
    .replace(
      /^(?:here(?:'s| is)\s+(?:a|an|the|your)\s+(?:detailed\s+|concise\s+|refined\s+|image\s+)?(?:generation\s+)?prompt(?:\s+for[^:.\n]+)?[:\-\s]*)/i,
      ''
    )
    .replace(/^(?:\*\*|#+)?\s*(?:image\s+)?prompt(?:\*\*)?\s*[:\-]\s*/i, '')
    .replace(/^(?:image\s+)?prompt\s*[:\-]\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!text) return '';

  return applyPromptAffixes(text, options?.prefix, options?.suffix);
}

function escapeCsvCell(value: string): string {
  let str = String(value ?? '');
  if (/^[\t\r=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatFinalPromptList(
  items: AlbumPromptItem[],
  options: {
    format: AlbumPromptExportFormat;
    albumName?: string;
    style?: AlbumPromptStyle;
    includeEmpty?: boolean;
  }
): string {
  const readyItems = options.includeEmpty
    ? items
    : items.filter((item) => item.status === 'done' && item.prompt.trim().length > 0);

  if (options.format === 'json') {
    return JSON.stringify(
      {
        albumName: options.albumName || 'Album Prompts',
        style: options.style || 'detailed-gen',
        generatedAt: new Date().toISOString(),
        totalImages: items.length,
        promptCount: readyItems.length,
        prompts: readyItems.map((item, idx) => ({
          index: idx + 1,
          filename: item.filename,
          relativePath: item.relativePath,
          prompt: item.prompt.trim(),
          engine: item.engineLabel || '',
          durationMs: item.durationMs ?? 0,
        })),
      },
      null,
      2
    );
  }

  if (options.format === 'csv') {
    const headers = [
      'index',
      'filename',
      'relative_path',
      'prompt',
      'status',
      'engine',
      'duration_ms',
      'error',
    ];
    const rows = [headers.join(',')];
    items.forEach((item, idx) => {
      rows.push(
        [
          String(idx + 1),
          escapeCsvCell(item.filename),
          escapeCsvCell(item.relativePath),
          escapeCsvCell(item.prompt.trim()),
          escapeCsvCell(item.status),
          escapeCsvCell(item.engineLabel || ''),
          String(Math.max(0, Math.round(item.durationMs || 0))),
          escapeCsvCell(item.error || ''),
        ].join(',')
      );
    });
    return rows.join('\n');
  }

  if (readyItems.length === 0) return '';

  if (options.format === 'numbered') {
    return readyItems.map((item, idx) => `${idx + 1}. ${item.prompt.trim()}`).join('\n\n');
  }

  if (options.format === 'one-per-line') {
    return readyItems
      .map((item) => item.prompt.replace(/\r?\n+/g, ' ').replace(/\s{2,}/g, ' ').trim())
      .join('\n');
  }

  if (options.format === 'filename-prefixed') {
    return readyItems
      .map((item) => `${item.relativePath || item.filename} | ${item.prompt.trim()}`)
      .join('\n');
  }

  // Default: 'double-newline' (compatible directly with AI Workflow Prompt Script)
  return readyItems.map((item) => item.prompt.trim()).join('\n\n');
}
