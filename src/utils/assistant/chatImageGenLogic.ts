/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_COMFYUI_BASE_URL,
  DEFAULT_IMAGE_GEN_SETTINGS,
  type ImageGenEndpointSettings,
  type ImageGenRequestParams,
} from '@/utils/image-gen/localImageGenConfig';
import {
  IMAGE_GEN_STYLES,
  composeStyledNegativePrompt,
  composeStyledPrompt,
  type ImageGenStyleIntensity,
} from '@/utils/image-gen/imageGenStyles';
import {
  getDimensionsForAspectRatio,
  type PromptAspectRatio,
} from '@/utils/image-gen/promptArchitectLogic';
import type {
  AssistantFollowupDestination,
  AssistantTaskArtifactPreview,
} from '@/utils/assistant/assistantTaskRunner';

export const CHAT_ASPECT_RATIO_OPTIONS: ReadonlyArray<{
  value: PromptAspectRatio;
  label: string;
}> = [
  { value: '1:1', label: '1:1' },
  { value: '3:4', label: '3:4' },
  { value: '4:3', label: '4:3' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
];

export const DEFAULT_CHAT_IMAGE_NEGATIVE_PROMPT =
  'lowres, blurry, deformed, bad anatomy, watermark, signature, text';

const CHAT_IMAGE_RATIO_STORAGE_KEY = 'uip_chat_image_ratio_v1';
const VALID_RATIOS = new Set<PromptAspectRatio>(['1:1', '3:4', '4:3', '16:9', '9:16']);
const VALID_STYLE_IDS = new Set<string>(IMAGE_GEN_STYLES.map((s) => s.id));

export interface ChatGeneratedImageItem {
  id: string;
  prompt: string;
  rawPrompt: string;
  negativePrompt: string;
  aspectRatio: PromptAspectRatio;
  width: number;
  height: number;
  mode: 'txt2img' | 'img2img';
  status: 'generating' | 'done' | 'error';
  progress: number;
  statusText: string;
  dataUrl?: string;
  seed?: number;
  model?: string;
  durationMs?: number;
  error?: string;
  referenceDataUrl?: string;
  styleIds?: string[];
  followUp?: AssistantFollowupDestination;
}

export interface ChatImageCommand {
  kind: 'generate' | 'edit' | 'regenerate';
  prompt: string;
  negativePrompt?: string;
  aspectRatio: PromptAspectRatio;
  styleIds: string[];
  intensity: ImageGenStyleIntensity;
  mode: 'txt2img' | 'img2img';
  useReference: 'attachment' | 'last-generated' | 'none';
  followUp: AssistantFollowupDestination;
}

/**
 * Always resolves a safe ComfyUI endpoint configuration for chat image generation.
 * When the studio currently uses a different backend (e.g., A1111 on :7860 or Gemini),
 * this prevents sending ComfyUI `/prompt` calls to an incompatible URL.
 */
export function resolveComfyChatSettings(
  current: ImageGenEndpointSettings | null | undefined,
  overrides?: Partial<ImageGenEndpointSettings>
): ImageGenEndpointSettings {
  const base = current || DEFAULT_IMAGE_GEN_SETTINGS;
  const isAlreadyComfy = base.backend === 'comfyui';
  const resolvedBaseUrl =
    overrides?.baseUrl?.trim() ||
    (isAlreadyComfy && base.baseUrl?.trim() ? base.baseUrl.trim() : DEFAULT_COMFYUI_BASE_URL);

  return {
    ...DEFAULT_IMAGE_GEN_SETTINGS,
    ...base,
    ...overrides,
    backend: 'comfyui',
    baseUrl: resolvedBaseUrl.replace(/\/+$/, ''),
    model:
      overrides?.model !== undefined
        ? overrides.model
        : isAlreadyComfy
          ? base.model
          : '',
    comfyPipeline: overrides?.comfyPipeline ?? base.comfyPipeline ?? 'auto',
    comfyWorkflowTemplate:
      overrides?.comfyWorkflowTemplate ?? base.comfyWorkflowTemplate ?? '',
    comfyClipModel: overrides?.comfyClipModel ?? base.comfyClipModel ?? '',
    comfyVaeModel: overrides?.comfyVaeModel ?? base.comfyVaeModel ?? '',
    comfyAutoBind: overrides?.comfyAutoBind ?? base.comfyAutoBind,
    transport: overrides?.transport ?? base.transport ?? 'auto',
  };
}

export function getComfyChatModeLabel(settings: ImageGenEndpointSettings): string {
  if (settings.comfyWorkflowTemplate?.trim()) return 'Custom JSON';
  if (settings.model?.trim()) return settings.model.trim();
  const pipe = settings.comfyPipeline || 'auto';
  return pipe === 'auto' ? 'Auto pipeline' : pipe;
}

export function stripSlashImagePrefix(text: string): { matched: boolean; body: string } {
  const m = text.trim().match(/^\/(?:image|img|imagine|draw|gen)(?:\s+([\s\S]*))?$/i);
  if (!m) return { matched: false, body: text.trim() };
  return { matched: true, body: (m[1] || '').trim() };
}

function inferAspectRatio(
  text: string,
  fallback: PromptAspectRatio
): { ratio: PromptAspectRatio; explicit: boolean } {
  if (/\b16\s*:\s*9\b|\b(?:wide|widescreen|landscape|banner|wallpaper|desktop)\b/i.test(text)) {
    return { ratio: '16:9', explicit: true };
  }
  if (/\b9\s*:\s*16\b|\b(?:vertical|story|reel|phone\s+wallpaper|mobile)\b/i.test(text)) {
    return { ratio: '9:16', explicit: true };
  }
  if (/\b3\s*:\s*4\b|\b(?:portrait|headshot|poster)\b/i.test(text)) {
    return { ratio: '3:4', explicit: true };
  }
  if (/\b4\s*:\s*3\b|\b(?:editorial|classic)\b/i.test(text)) {
    return { ratio: '4:3', explicit: true };
  }
  if (/\b1\s*:\s*1\b|\b(?:square|avatar|icon)\b/i.test(text)) {
    return { ratio: '1:1', explicit: true };
  }
  return { ratio: fallback, explicit: false };
}

function inferStyleIds(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];

  const rules: Array<{ regex: RegExp; id: string }> = [
    { regex: /\b(noir|rainy|cyberpunk|neon|cinematic|anamorphic)\b/i, id: 'anamorphic-noir' },
    { regex: /\b(vintage|analog|35mm|film|kodachrome|retro)\b/i, id: 'kodachrome-64' },
    { regex: /\b(studio|editorial|commercial|medium format|product)\b/i, id: 'medium-format' },
    { regex: /\b(watercolor|aquarelle)\b/i, id: 'botanical-watercolor' },
    { regex: /\b(impasto|oil\s+painting)\b/i, id: 'impasto-oil' },
    { regex: /\b(anime|cel[\s-]shad(?:ed|ing))\b/i, id: 'cel-anime' },
  ];

  for (const rule of rules) {
    if (rule.regex.test(lower) && VALID_STYLE_IDS.has(rule.id) && !hits.includes(rule.id)) {
      hits.push(rule.id);
    }
  }

  return hits.slice(0, 2);
}

function parseFollowUp(text: string): AssistantFollowupDestination {
  const match = text.match(
    /\b(?:and\s+(?:then\s+)?)?(?:open|send|put|move|stage|take|convert|crop|resize|rotate|filter|grade)\s+(?:it|that|them|the\s+image|the\s+photo)[^.;]*/i
  );
  if (!match) return 'stay';
  const c = match[0].toLowerCase();
  if (/\b(convert|webp|avif|png|jpg|jpeg|ico|format)\b/.test(c)) return 'editor-convert';
  if (/\b(crop|resize)\b/.test(c)) return 'editor-crop';
  if (/\b(filter|grade|grading|lens|color)\b/.test(c)) return 'editor-filters';
  if (/\b(rotate|flip)\b/.test(c)) return 'editor-rotate';
  if (/\b(paint|brush|draw)\b/.test(c)) return 'editor-paint';
  if (/\b(text|caption|watermark)\b/.test(c)) return 'editor-text';
  if (/\b(sticker|stamp)\b/.test(c)) return 'editor-stickers';
  if (/\b(editor|photo editor|edit it)\b/.test(c)) return 'editor';
  if (/\b(gif|gif89a|animate)\b/.test(c)) return 'gif';
  if (/\b(face|portrait sort|classifier)\b/.test(c)) return 'classifier';
  if (/\b(tray|stage)\b/.test(c)) return 'tray';
  return 'stay';
}

function cleanPromptTail(raw: string): string {
  return raw
    .replace(
      /\b(?:and\s+(?:then\s+)?)?(?:open|send|put|move|stage|take)\s+(?:it|that|them|the\s+image|the\s+photo)\s+(?:to|in|into)\s+[^,.!?;]+$/i,
      ''
    )
    .replace(
      /\b(?:and\s+(?:then\s+)?)?(?:convert|crop|resize|rotate|filter|grade)\s+(?:it|that|the\s+image)(?:\s+to\s+\w+)?$/i,
      ''
    )
    .replace(/\b(?:using|with|via)\s+(?:comfyui|ai\s+image\s+gen)\b/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,:;\s-]+|[,:;\s-]+$/g, '')
    .trim();
}

/**
 * Determines whether a chat turn should invoke ComfyUI inline image generation/editing.
 * Returns null for normal conversation, Q&A, prompt-writing requests, or multi-image workflows.
 */
export function parseChatImageCommand(
  userText: string,
  options: {
    forceImageMode?: boolean;
    hasAttachment?: boolean;
    hasPreviousGeneratedImage?: boolean;
    lastGeneratedPrompt?: string;
    lastGeneratedAspectRatio?: PromptAspectRatio;
    defaultAspectRatio?: PromptAspectRatio;
  }
): ChatImageCommand | null {
  const raw = userText.trim();
  const fallbackRatio = VALID_RATIOS.has(options.defaultAspectRatio as PromptAspectRatio)
    ? (options.defaultAspectRatio as PromptAspectRatio)
    : '1:1';

  // 1. Explicit slash commands always generate inline via ComfyUI
  const slash = stripSlashImagePrefix(raw);
  if (slash.matched) {
    if (!slash.body) return null;
    const { ratio } = inferAspectRatio(slash.body, fallbackRatio);
    const cleaned = cleanPromptTail(slash.body);
    if (!cleaned) return null;
    const useRef = options.hasAttachment ? 'attachment' : 'none';
    return {
      kind: useRef === 'attachment' ? 'edit' : 'generate',
      prompt: cleaned,
      aspectRatio: ratio,
      styleIds: inferStyleIds(cleaned),
      intensity: 'balanced',
      mode: useRef === 'attachment' ? 'img2img' : 'txt2img',
      useReference: useRef,
      followUp: parseFollowUp(slash.body),
    };
  }

  if (!raw) return null;

  // 2. Composer Imagine/Create Image mode toggle sends any message straight to ComfyUI
  if (options.forceImageMode) {
    const { ratio, explicit } = inferAspectRatio(
      raw,
      options.lastGeneratedAspectRatio || fallbackRatio
    );
    const cleaned = cleanPromptTail(raw);
    if (!cleaned) return null;
    const isRefEdit = Boolean(options.hasAttachment);
    const isFollowUpEdit =
      !isRefEdit &&
      Boolean(options.hasPreviousGeneratedImage) &&
      /^(?:make\s+it|change|add|remove|replace|turn\s+it|restyle|adjust|more|less|warmer|cooler|brighter|darker|zoom|keep)\b/i.test(
        raw
      );
    const useRef = isRefEdit ? 'attachment' : isFollowUpEdit ? 'last-generated' : 'none';
    return {
      kind: useRef === 'none' ? 'generate' : 'edit',
      prompt:
        isFollowUpEdit && options.lastGeneratedPrompt
          ? `${options.lastGeneratedPrompt}, ${cleaned}`
          : cleaned,
      aspectRatio: explicit ? ratio : isFollowUpEdit && options.lastGeneratedAspectRatio ? options.lastGeneratedAspectRatio : ratio,
      styleIds: inferStyleIds(cleaned),
      intensity: 'balanced',
      mode: useRef === 'none' ? 'txt2img' : 'img2img',
      useReference: useRef,
      followUp: parseFollowUp(raw),
    };
  }

  // Never intercept questions, prompt-writing requests, or multi-image workflow commands
  if (
    /^(?:how|where|what|why|when|which|explain|describe|who|can\s+you\s+explain|tell\s+me)\b/i.test(
      raw
    )
  ) {
    return null;
  }
  if (
    /\b(?:write|craft|draft|suggest|give\s+me)\s+(?:a\s+|an\s+)?(?:image\s+)?prompt\b/i.test(raw)
  ) {
    return null;
  }
  if (
    /\b(?:generate|create|make|build|produce|render|run)\s+(?:a\s+)?(?:(\d{1,3})\s*(?:images?|photos?|shots?|renders?|pictures?|frames?|edits?)|(?:an?\s+)?(?:ai\s+)?workflow\b)/i.test(
      raw
    ) &&
    !/\b(?:1\s*(?:image|photo|shot|picture))\b/i.test(raw)
  ) {
    return null;
  }

  // 3. Explicit regenerate / variation command referencing the previous inline image
  if (
    options.hasPreviousGeneratedImage &&
    options.lastGeneratedPrompt &&
    /^(?:regenerate|re-generate|try\s+again|reroll|re-roll|another\s+one|make\s+another(?:\s+(?:one|version|variation))?|new\s+(?:seed|variation))(?:\s+(?:in|at|as)\s+[\d:a-z\s]+)?[.!]?$/i.test(
      raw
    )
  ) {
    const { ratio, explicit } = inferAspectRatio(
      raw,
      options.lastGeneratedAspectRatio || fallbackRatio
    );
    return {
      kind: 'regenerate',
      prompt: options.lastGeneratedPrompt,
      aspectRatio: explicit ? ratio : options.lastGeneratedAspectRatio || fallbackRatio,
      styleIds: [],
      intensity: 'balanced',
      mode: 'txt2img',
      useReference: 'none',
      followUp: 'stay',
    };
  }

  // 4. Editing an attached image or refining the previously generated image
  if (options.hasAttachment) {
    const editMatch = raw.match(
      /^(?:edit|restyle|transform|turn|make|change|convert\s+style|add|remove|replace|apply)\b[\s\S]*/i
    );
    if (editMatch) {
      const cleaned = cleanPromptTail(raw);
      const { ratio } = inferAspectRatio(raw, fallbackRatio);
      return {
        kind: 'edit',
        prompt: cleaned,
        aspectRatio: ratio,
        styleIds: inferStyleIds(cleaned),
        intensity: 'balanced',
        mode: 'img2img',
        useReference: 'attachment',
        followUp: parseFollowUp(raw),
      };
    }
  } else if (options.hasPreviousGeneratedImage && options.lastGeneratedPrompt) {
    const followUpEdit = raw.match(
      /^(?:make\s+it|change\s+the|change\s+it|add\s+(?:a|an|some|more)?|remove\s+the|replace\s+the|turn\s+(?:it|the)|restyle\s+it|give\s+it|now\s+make\s+it)\b[\s\S]+/i
    );
    if (followUpEdit && !/\b(?:theme|dark\s+mode|light\s+mode|album|zip)\b/i.test(raw)) {
      const cleaned = cleanPromptTail(raw);
      const { ratio, explicit } = inferAspectRatio(
        raw,
        options.lastGeneratedAspectRatio || fallbackRatio
      );
      return {
        kind: 'edit',
        prompt: `${options.lastGeneratedPrompt}, ${cleaned}`,
        aspectRatio: explicit ? ratio : options.lastGeneratedAspectRatio || fallbackRatio,
        styleIds: inferStyleIds(cleaned),
        intensity: 'balanced',
        mode: 'img2img',
        useReference: 'last-generated',
        followUp: parseFollowUp(raw),
      };
    }
  }

  // 5. Natural-language single image generation requests
  const genMatch =
    raw.match(
      /\b(?:generate|create|make|draw|paint|render|design|show)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:(?:\d+:\d+|wide|widescreen|vertical|square|portrait|landscape|cinematic|photo-?realistic|editorial|vintage|retro|neon|cyberpunk|3d|watercolor|oil|anime|minimalist|moody|cozy|futuristic|dark|bright)\s+)*(?:image|photo|photograph|picture|illustration|wallpaper|banner|poster|portrait|artwork|render|scene|shot|visual|logo|icon|concept\s+art)\s+(?:of|about|showing|with|depicting|featuring|for)\s+(.+)/i
    ) || raw.match(/^(?:draw|paint|imagine|render|sketch)\s+(?:me\s+)?(.+)/i);

  if (!genMatch) return null;

  const cleaned = cleanPromptTail(genMatch[1] || raw);
  if (cleaned.length < 2) return null;
  const { ratio } = inferAspectRatio(raw, fallbackRatio);
  return {
    kind: 'generate',
    prompt: cleaned,
    aspectRatio: ratio,
    styleIds: inferStyleIds(raw),
    intensity: 'balanced',
    mode: 'txt2img',
    useReference: 'none',
    followUp: parseFollowUp(raw),
  };
}

export function buildChatImageRequestParams(
  command: Pick<
    ChatImageCommand,
    'prompt' | 'negativePrompt' | 'aspectRatio' | 'styleIds' | 'intensity' | 'mode'
  >,
  comfySettings: ImageGenEndpointSettings,
  referenceDataUrl?: string
): {
  reqParams: ImageGenRequestParams;
  composedPrompt: string;
  composedNegative: string;
  width: number;
  height: number;
} {
  const dims = getDimensionsForAspectRatio(command.aspectRatio);
  const composedPrompt =
    command.styleIds.length > 0
      ? composeStyledPrompt(command.prompt, command.styleIds, command.intensity)
      : command.prompt.trim();
  const baseNeg = command.negativePrompt?.trim() || DEFAULT_CHAT_IMAGE_NEGATIVE_PROMPT;
  const composedNegative =
    command.styleIds.length > 0
      ? composeStyledNegativePrompt(baseNeg, command.styleIds)
      : baseNeg;

  const useImg2Img = command.mode === 'img2img' && Boolean(referenceDataUrl?.trim());
  const isFastPipeline =
    comfySettings.comfyPipeline === 'qwen-image' ||
    /schnell|turbo|lightning/i.test(comfySettings.model || '');

  const reqParams: ImageGenRequestParams = {
    mode: useImg2Img ? 'img2img' : 'txt2img',
    img2imgSubMode: 'standard',
    prompt: composedPrompt,
    negativePrompt: composedNegative,
    width: dims.width,
    height: dims.height,
    steps: isFastPipeline ? 8 : 24,
    cfgScale: isFastPipeline ? 1.5 : 6.5,
    sampler: 'euler',
    seed: -1,
    batchCount: 1,
    denoisingStrength: useImg2Img ? 0.68 : 1.0,
    ...(useImg2Img && referenceDataUrl ? { initImageDataUrl: referenceDataUrl } : {}),
  };

  return {
    reqParams,
    composedPrompt,
    composedNegative,
    width: dims.width,
    height: dims.height,
  };
}

export function buildChatImageArtifactPreview(
  item: ChatGeneratedImageItem
): AssistantTaskArtifactPreview | null {
  if (item.status !== 'done' || !item.dataUrl) return null;
  return {
    id: item.id,
    dataUrl: item.dataUrl,
    width: item.width,
    height: item.height,
    prompt: item.prompt,
    model: item.model,
    durationMs: item.durationMs,
    seed: item.seed,
  };
}

export function loadChatImageAspectRatio(): PromptAspectRatio {
  if (typeof window === 'undefined' || !window.localStorage) return '1:1';
  try {
    const raw = window.localStorage.getItem(CHAT_IMAGE_RATIO_STORAGE_KEY) as PromptAspectRatio;
    return VALID_RATIOS.has(raw) ? raw : '1:1';
  } catch {
    return '1:1';
  }
}

export function saveChatImageAspectRatio(ratio: PromptAspectRatio): void {
  if (typeof window === 'undefined' || !window.localStorage || !VALID_RATIOS.has(ratio)) return;
  try {
    window.localStorage.setItem(CHAT_IMAGE_RATIO_STORAGE_KEY, ratio);
  } catch {
    // ignore storage errors
  }
}
