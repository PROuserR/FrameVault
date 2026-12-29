/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { IMAGE_GEN_STYLES, type ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';
import type { UnifiedEditorTool, WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import { WORKSPACE_TABS } from '@/utils/editor/unifiedEditorLogic';
import { STUDIO_THEME_PRESETS } from '@/utils/settings/studioThemes';
import type { AiGalleryWorkflowPlan } from '@/utils/image-gen/aiWorkflowPlanner';

export type AssistantScraperMode = 'single' | 'links' | 'nested' | 'instagram' | 'harvester';

export type AssistantFollowupDestination =
  | 'stay'
  | 'editor'
  | 'editor-crop'
  | 'editor-filters'
  | 'editor-convert'
  | 'editor-rotate'
  | 'editor-paint'
  | 'editor-text'
  | 'editor-stickers'
  | 'gif'
  | 'classifier'
  | 'tray';

export type AssistantTaskAction =
  | {
      type: 'navigate';
      label: string;
      tab: WorkspaceTabId;
      editorTool?: UnifiedEditorTool;
      gallerySource?: 'local' | 'smb';
      scraperMode?: AssistantScraperMode;
    }
  | {
      type: 'set_theme';
      label: string;
      mode?: 'dark' | 'light' | 'toggle';
      presetId?: string;
      cycle?: boolean;
    }
  | {
      type: 'generate_image';
      label: string;
      prompt: string;
      negativePrompt?: string;
      styleIds?: string[];
      intensity?: ImageGenStyleIntensity;
      aspectRatio?: PromptAspectRatio;
      mode?: 'txt2img' | 'img2img';
      useAttachment?: boolean;
      followUp?: AssistantFollowupDestination;
    }
    | {
      type: 'generate_workflow';
      label: string;
      brief: string;
      autoStart?: boolean;
      count?: number;
      workflowPlan?: AiGalleryWorkflowPlan;
    }
  | {
      type: 'create_virtual_album';
      label: string;
      name: string;
      description?: string;
    }
  | {
      type: 'sqlite_search';
      label: string;
      query: string;
    }
  | {
      type: 'scrape_url';
      label: string;
      url: string;
    }
  | {
      type: 'run_sample_capture';
      label: string;
    }
  | {
      type: 'export_zip';
      label: string;
    };

export type AssistantTaskStepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface AssistantTaskArtifactPreview {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
  prompt: string;
  model?: string;
  durationMs?: number;
  seed?: number;
}

export interface AssistantTaskStepResult {
  id: string;
  action: AssistantTaskAction;
  status: AssistantTaskStepStatus;
  detail?: string;
  error?: string;
  artifact?: AssistantTaskArtifactPreview;
  workflowPlan?: AiGalleryWorkflowPlan;
  searchHits?: {
    albums: Array<{ id: string; name: string; count: number }>;
    tags: string[];
    files: Array<{ key: string; filename: string; scope: string }>;
  };
}

export interface ExtractedAssistantTaskPlan {
  cleanText: string;
  actions: AssistantTaskAction[];
}

const VALID_TABS = new Set<string>(WORKSPACE_TABS);
const VALID_EDITOR_TOOLS = new Set<string>([
  'rotate',
  'paint',
  'text',
  'stickers',
  'crop',
  'filters',
  'convert',
]);
const VALID_SCRAPER_MODES = new Set<string>([
  'single',
  'links',
  'nested',
  'instagram',
  'harvester',
]);
const VALID_ASPECT_RATIOS = new Set<string>(['1:1', '4:3', '3:4', '16:9', '9:16']);
const VALID_INTENSITIES = new Set<string>(['subtle', 'balanced', 'bold']);
const VALID_STYLE_IDS = new Set<string>(IMAGE_GEN_STYLES.map((s) => s.id));
const VALID_THEME_PRESETS = new Set<string>(STUDIO_THEME_PRESETS.map((p) => p.id));
const VALID_FOLLOWUPS = new Set<string>([
  'stay',
  'editor',
  'editor-crop',
  'editor-filters',
  'editor-convert',
  'editor-rotate',
  'editor-paint',
  'editor-text',
  'editor-stickers',
  'gif',
  'classifier',
  'tray',
]);

const ACTION_BLOCK_REGEX = /```framevault-actions\s*([\s\S]*?)```/gi;

export function buildAssistantTaskSystemInstruction(): string {
  const themeIds = STUDIO_THEME_PRESETS.map((p) => `${p.id} (${p.mode})`).join(', ');
  const sampleStyles = IMAGE_GEN_STYLES.slice(0, 14)
    .map((s) => s.id)
    .join(', ');

  return [
    'AUTONOMOUS APP AUTOMATION (IMPORTANT):',
    'You can automate FrameVault directly by appending ONE fenced ```framevault-actions``` JSON array block at the end of your reply whenever the user asks you to perform a task, open/control a studio, change a theme, search or create a SQLite virtual album, scrape a URL, export a ZIP, generate an AI image, or run a multi-image AI workflow.',
    'Do NOT append ```framevault-actions``` for pure Q&A/how-to questions.',
    'Valid action objects (max 6 per response):',
    '- {"type":"navigate","label":"Open Photo Editor · Crop","tab":"editor","editorTool":"crop"} — tabs: scraper|gallery|editor|gif|classifier|generate|docs|settings; editorTool: rotate|paint|text|stickers|crop|filters|convert; gallerySource: local|smb; scraperMode: single|links|nested|instagram|harvester',
    `- {"type":"set_theme","label":"Switch to Light Mode","mode":"light"} — mode: dark|light|toggle; presetId: ${themeIds}; cycle: true`,
    `- {"type":"generate_image","label":"Generate cinematic cabin","prompt":"vivid concrete prompt","negativePrompt":"optional","styleIds":["kodachrome-64"],"intensity":"balanced","aspectRatio":"16:9","mode":"txt2img","useAttachment":false,"followUp":"editor"} — styleIds (pick from: ${sampleStyles}, etc.), followUp: stay|editor|editor-crop|editor-filters|editor-convert|editor-rotate|editor-paint|editor-text|editor-stickers|gif|classifier|tray`,
    '- {"type":"generate_workflow","label":"Run 6-shot product workflow","brief":"Generate 6 photos of...","autoStart":true,"count":6}',
    '- {"type":"create_virtual_album","label":"Create album Japan Trip","name":"Japan Trip","description":"optional"}',
    '- {"type":"sqlite_search","label":"Search SQLite for neon","query":"neon"}',
    '- {"type":"scrape_url","label":"Capture https://example.com","url":"https://example.com"}',
    '- {"type":"run_sample_capture","label":"Run Sample Capture"}',
    '- {"type":"export_zip","label":"Export Extracted ZIP"}',
    'If the user asks to generate an image AND edit/crop/filter/convert it or send it to GIF89a/Tray, set `followUp` on the `generate_image` action so the app chains the real generated image automatically.',
  ].join('\n');
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeAssistantTaskAction(raw: unknown): AssistantTaskAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = typeof obj.type === 'string' ? obj.type.trim() : '';
  const fallbackLabel = (text: string) =>
    typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 64) : text;

  switch (type) {
    case 'navigate': {
      const tab = typeof obj.tab === 'string' ? obj.tab.trim().toLowerCase() : '';
      if (!VALID_TABS.has(tab)) return null;
      const action: Extract<AssistantTaskAction, { type: 'navigate' }> = {
        type: 'navigate',
        label: fallbackLabel(`Open ${tab}`),
        tab: tab as WorkspaceTabId,
      };
      if (typeof obj.editorTool === 'string' && VALID_EDITOR_TOOLS.has(obj.editorTool)) {
        action.editorTool = obj.editorTool as UnifiedEditorTool;
      }
      if (obj.gallerySource === 'local' || obj.gallerySource === 'smb') {
        action.gallerySource = obj.gallerySource;
      }
      if (typeof obj.scraperMode === 'string' && VALID_SCRAPER_MODES.has(obj.scraperMode)) {
        action.scraperMode = obj.scraperMode as AssistantScraperMode;
      }
      return action;
    }

    case 'set_theme': {
      const mode =
        obj.mode === 'dark' || obj.mode === 'light' || obj.mode === 'toggle'
          ? obj.mode
          : undefined;
      const presetId =
        typeof obj.presetId === 'string' && VALID_THEME_PRESETS.has(obj.presetId)
          ? obj.presetId
          : undefined;
      const cycle = obj.cycle === true ? true : undefined;
      if (!mode && !presetId && !cycle) return null;
      return {
        type: 'set_theme',
        label: fallbackLabel(
          presetId
            ? `Switch theme to ${presetId}`
            : mode === 'dark'
              ? 'Switch to Dark Mode'
              : mode === 'light'
                ? 'Switch to Light Mode'
                : cycle
                  ? 'Cycle Studio Theme'
                  : 'Toggle Light / Dark Mode'
        ),
        ...(mode ? { mode } : {}),
        ...(presetId ? { presetId } : {}),
        ...(cycle ? { cycle } : {}),
      };
    }

    case 'generate_image': {
      const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 1200) : '';
      if (!prompt) return null;
      const styleIds = Array.isArray(obj.styleIds)
        ? obj.styleIds
            .map((id) => String(id || '').trim().toLowerCase())
            .filter((id) => VALID_STYLE_IDS.has(id))
            .slice(0, 3)
        : undefined;
      const intensity =
        typeof obj.intensity === 'string' && VALID_INTENSITIES.has(obj.intensity)
          ? (obj.intensity as ImageGenStyleIntensity)
          : undefined;
      const aspectRatio =
        typeof obj.aspectRatio === 'string' && VALID_ASPECT_RATIOS.has(obj.aspectRatio)
          ? (obj.aspectRatio as PromptAspectRatio)
          : undefined;
      const followUp =
        typeof obj.followUp === 'string' && VALID_FOLLOWUPS.has(obj.followUp)
          ? (obj.followUp as AssistantFollowupDestination)
          : 'stay';
      const mode = obj.mode === 'img2img' ? 'img2img' : 'txt2img';
      return {
        type: 'generate_image',
        label: fallbackLabel(`Generate image`),
        prompt,
        ...(typeof obj.negativePrompt === 'string' && obj.negativePrompt.trim()
          ? { negativePrompt: obj.negativePrompt.trim().slice(0, 400) }
          : {}),
        ...(styleIds && styleIds.length > 0 ? { styleIds } : {}),
        ...(intensity ? { intensity } : {}),
        ...(aspectRatio ? { aspectRatio } : {}),
        mode,
        ...(obj.useAttachment === true ? { useAttachment: true } : {}),
        followUp,
      };
    }

    case 'generate_workflow': {
      const brief = typeof obj.brief === 'string' ? obj.brief.trim().slice(0, 1200) : '';
      if (!brief) return null;
      const rawCount = typeof obj.count === 'number' && Number.isFinite(obj.count) ? Math.round(obj.count) : undefined;
      const count = rawCount !== undefined ? Math.min(100, Math.max(2, rawCount)) : undefined;
      return {
        type: 'generate_workflow',
        label: fallbackLabel(`Run ${count ? `${count}-image ` : ''}AI workflow`),
        brief,
        autoStart: obj.autoStart !== false,
        ...(count ? { count } : {}),
      };
    }

    case 'create_virtual_album': {
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
      if (!name) return null;
      return {
        type: 'create_virtual_album',
        label: fallbackLabel(`Create album "${name}"`),
        name,
        ...(typeof obj.description === 'string' && obj.description.trim()
          ? { description: obj.description.trim().slice(0, 200) }
          : {}),
      };
    }

    case 'sqlite_search': {
      const query = typeof obj.query === 'string' ? obj.query.trim().slice(0, 80) : '';
      if (!query) return null;
      return {
        type: 'sqlite_search',
        label: fallbackLabel(`Search SQLite for "${query}"`),
        query,
      };
    }

    case 'scrape_url': {
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      if (!url || !isSafeHttpUrl(url)) return null;
      return {
        type: 'scrape_url',
        label: fallbackLabel(`Capture ${url.replace(/^https?:\/\//i, '').slice(0, 32)}`),
        url,
      };
    }

    case 'run_sample_capture':
      return {
        type: 'run_sample_capture',
        label: fallbackLabel('Run Sample Capture'),
      };

    case 'export_zip':
      return {
        type: 'export_zip',
        label: fallbackLabel('Export Extracted .ZIP'),
      };

    default:
      return null;
  }
}

export function extractAssistantTaskPlanFromText(rawText: string): ExtractedAssistantTaskPlan {
  if (!rawText) return { cleanText: '', actions: [] };

  const actions: AssistantTaskAction[] = [];
  let match: RegExpExecArray | null;
  ACTION_BLOCK_REGEX.lastIndex = 0;

  while ((match = ACTION_BLOCK_REGEX.exec(rawText)) !== null) {
    const jsonText = (match[1] || '').trim();
    if (!jsonText) continue;
    try {
      const parsed = JSON.parse(jsonText);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        const valid = sanitizeAssistantTaskAction(item);
        if (valid && actions.length < 6) {
          actions.push(valid);
        }
      }
    } catch {
      // ignore malformed JSON block cleanly
    }
  }

  const cleanText = rawText.replace(ACTION_BLOCK_REGEX, '').replace(/\n{3,}/g, '\n\n').trim();
  return { cleanText, actions };
}

function inferAspectRatio(text: string): PromptAspectRatio | undefined {
  if (/\b16\s*:\s*9\b|\b(?:wide|widescreen|landscape|banner|wallpaper|desktop)\b/i.test(text)) {
    return '16:9';
  }
  if (/\b9\s*:\s*16\b|\b(?:vertical|story|reel|phone\s+wallpaper|mobile)\b/i.test(text)) {
    return '9:16';
  }
  if (/\b3\s*:\s*4\b|\b(?:portrait|headshot|poster)\b/i.test(text)) {
    return '3:4';
  }
  if (/\b4\s*:\s*3\b|\b(?:editorial|classic)\b/i.test(text)) {
    return '4:3';
  }
  if (/\b1\s*:\s*1\b|\b(?:square|avatar|icon)\b/i.test(text)) {
    return '1:1';
  }
  return undefined;
}

function inferStyleIdsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];

  const matchRules: Array<{ regex: RegExp; id: string }> = [
    { regex: /\b(noir|rain|cyberpunk|neon|cinematic|anamorphic)\b/i, id: 'anamorphic-noir' },
    { regex: /\b(vintage|analog|35mm|film|kodachrome|retro|warm)\b/i, id: 'kodachrome-64' },
    { regex: /\b(studio|editorial|commercial|medium format|product)\b/i, id: 'medium-format' },
  ];

  for (const rule of matchRules) {
    if (rule.regex.test(lower) && VALID_STYLE_IDS.has(rule.id) && !hits.includes(rule.id)) {
      hits.push(rule.id);
    }
  }

  if (hits.length === 0) {
    for (const style of IMAGE_GEN_STYLES) {
      if (lower.includes(style.name.toLowerCase()) && !hits.includes(style.id)) {
        hits.push(style.id);
        if (hits.length >= 2) break;
      }
    }
  }

  return hits.slice(0, 2);
}

function parseFollowUpDestination(clause: string): AssistantFollowupDestination {
  const c = clause.toLowerCase();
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

function cleanupImagePrompt(raw: string): string {
  return raw
    .replace(/\b(?:and\s+(?:then\s+)?)?(?:open|send|put|move|stage|take)\s+(?:it|that|them|the\s+image|the\s+photo)\s+(?:to|in|into)\s+[^,.!?;]+$/i, '')
    .replace(/\b(?:and\s+(?:then\s+)?)?(?:convert|crop|resize|rotate|filter|grade)\s+(?:it|that|the\s+image)(?:\s+to\s+\w+)?$/i, '')
    .replace(/\b(?:and\s+(?:then\s+)?)?(?:switch|change|set|turn)\s+(?:to\s+)?(?:dark|light)\s+mode$/i, '')
    .replace(/\b(?:using|with|via)\s+ai\s+image\s+gen\b/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,:;\s-]+|[,:;\s-]+$/g, '')
    .trim();
}

export function isExplicitAutomationRequest(text: string): boolean {
  const q = text.trim();
  if (!q) return false;
  // Never steal pure question prompts asking how/where/what/why
  if (/^(?:how|where|what|why|when|can you explain|tell me about|list|show me how)\b/i.test(q)) {
    return false;
  }
  const hasWorkflowPlanVerb =
    /\b(?:plan|draft|design|outline|prepare|schedule)\b/i.test(q) &&
    /\b(?:workflow|dataset|multi-stage|turnaround|shots?|images?|photos?)\b/i.test(q) &&
    !/\bprompt\b/i.test(q);
  return (
    hasWorkflowPlanVerb ||
    /\b(open|go to|switch to|navigate|jump to|run|execute|automate|create|make|generate|draw|paint|render|restyle|edit this|search for|find album|turn on|turn off|set theme|toggle theme|cycle theme|scrape|extract from|export zip|download zip|convert to)\b/i.test(
      q
    )
  );
}

/**
 * Deterministic natural-language task parser so automation commands execute instantaneously
 * even when no external LLM is configured or online.
 */
export function parseOfflineAutomationCommand(
  userText: string,
  options?: { hasAttachment?: boolean }
): { reply: string; actions: AssistantTaskAction[] } | null {
  const raw = userText.trim();
  if (!raw) return null;

  // Reject pure informational questions ("how do I generate an image?", "what shortcuts exist?")
  if (/^(?:how|where|what|why|when|which|explain|describe)\b/i.test(raw) && !/\b(?:now|please\s+do)\b/i.test(raw)) {
    return null;
  }

  const actions: AssistantTaskAction[] = [];

  // 1. Check multi-image AI workflow commands ("generate 6 images of ...", "plan a 12-shot workflow ...")
  const workflowMatch = raw.match(
    /\b(?:generate|create|make|build|produce|render|run|automate|plan|draft|design|outline|prepare)\s+(?:a\s+|an\s+)?(?:(\d{1,3})[\s-]*(?:images?|photos?|shots?|renders?|pictures?|frames?|edits?)|(?:an?\s+)?(?:ai\s+)?workflow\b)/i
  );
  const inlineShotCountMatch = raw.match(/\b(\d{1,3})[\s-]*(?:images?|photos?|shots?|renders?|pictures?|frames?|edits?)\b/i);
  const workflowCountRaw = workflowMatch?.[1] || inlineShotCountMatch?.[1];
  const workflowCount = workflowCountRaw ? Math.min(100, Math.max(2, Number(workflowCountRaw))) : undefined;
  const isWorkflowRequest =
    Boolean(workflowCount && workflowCount >= 2) ||
    /\b(?:workflow|dataset|multi-stage|turnaround)\b/i.test(raw);
  const hasWorkflowActionVerb = /\b(generate|create|make|build|produce|render|run|automate|plan|draft|design|outline|prepare)\b/i.test(
    raw
  );
  const isPlanOnlyWorkflow =
    /\b(plan|draft|design|outline|prepare)\b/i.test(raw) &&
    !/\b(run|execute|automate|start|render\s+now)\b/i.test(raw);

  if (
    isWorkflowRequest &&
    hasWorkflowActionVerb &&
    !/\b(prompt|idea|shortcut|album)\b/i.test(raw)
  ) {
    const autoStart = !isPlanOnlyWorkflow;
    actions.push({
      type: 'generate_workflow',
      label: autoStart
        ? workflowCount
          ? `Run ${workflowCount}-image AI workflow`
          : 'Compile & run AI workflow'
        : workflowCount
          ? `Plan ${workflowCount}-image AI workflow`
          : 'Draft AI workflow plan',
      brief: raw,
      autoStart,
      ...(workflowCount ? { count: workflowCount } : {}),
    });
  } else {
    // 2. Single AI Image Generation or Image Edit ("generate an image of ...", "draw ...", "restyle this ...")
    const genMatch =
      !options?.hasAttachment
        ? raw.match(
            /\b(?:generate|create|make|draw|paint|render|design)\s+(?:me\s+)?(?:(?:a|an)\s+)?(?:(?:\d+:\d+|wide|widescreen|vertical|square|portrait|landscape|cinematic|photo-?realistic|editorial|vintage|retro|neon|cyberpunk|3d|watercolor|oil|anime|minimalist)\s+)*(?:image|photo|picture|illustration|wallpaper|banner|poster|portrait|artwork|render|scene|shot)\s+(?:of|about|showing|with|depicting|featuring)\s+(.+)/i
          ) ||
          raw.match(/^(?:draw|paint|imagine|render)\s+(?:me\s+)?(.+)/i)
        : null;

    const editMatch =
      options?.hasAttachment &&
      raw.match(/^(?:edit|restyle|transform|turn|make|change|convert\s+style|add|remove|replace)\b[\s\S]*/i);

    const isPromptWritingOnly = /\b(?:write|craft|draft|suggest|give me)\s+(?:a\s+|an\s+)?(?:image\s+)?prompt\b/i.test(
      raw
    );

    if (!isPromptWritingOnly && (genMatch || editMatch)) {
      const followUpClauseMatch = raw.match(
        /\b(?:and\s+(?:then\s+)?)?(?:open|send|put|move|stage|take|convert|crop|resize|rotate|filter|grade)\s+(?:it|that|them|the\s+image|the\s+photo)[^.;]*/i
      );
      const followUp = followUpClauseMatch
        ? parseFollowUpDestination(followUpClauseMatch[0])
        : 'stay';

      const rawPromptBody = editMatch ? raw : genMatch?.[1] || raw;
      const cleanedPrompt = cleanupImagePrompt(rawPromptBody);
      if (cleanedPrompt.length >= 2) {
        const aspectRatio = inferAspectRatio(raw);
        const styleIds = inferStyleIdsFromText(raw);
        actions.push({
          type: 'generate_image',
          label: editMatch
            ? 'AI Edit attached image'
            : `Generate: ${cleanedPrompt.slice(0, 34)}${cleanedPrompt.length > 34 ? '…' : ''}`,
          prompt: cleanedPrompt,
          ...(styleIds.length > 0 ? { styleIds } : {}),
          intensity: 'balanced',
          ...(aspectRatio ? { aspectRatio } : {}),
          mode: editMatch ? 'img2img' : 'txt2img',
          ...(editMatch ? { useAttachment: true } : {}),
          followUp,
        });
      }
    }
  }

  // 3. Create SQLite Virtual Album
  const albumMatch = raw.match(
    /\bcreate\s+(?:a\s+|an\s+)?(?:virtual\s+)?album\s+(?:called|named)?\s*["']?([^"',.;]+?)["']?(?=(?:\s+(?:and|then)\b|[,.;]|$))/i
  );
  if (albumMatch?.[1]?.trim()) {
    const albumName = albumMatch[1].trim().slice(0, 60);
    actions.push({
      type: 'create_virtual_album',
      label: `Create SQLite album "${albumName}"`,
      name: albumName,
    });
  }

  // 4. SQLite Global Search
  const searchMatch = raw.match(
    /\b(?:search|find|look\s+up)\s+(?:sqlite|gallery|albums?|tags?|files?|for)\s+(?:for\s+)?["']?([^"',.;]+?)["']?(?=(?:\s+(?:and|then)\b|[,.;]|$))/i
  );
  if (searchMatch?.[1]?.trim() && !/^(?:shares?|devices?|duplicates?)$/i.test(searchMatch[1].trim())) {
    const q = searchMatch[1].trim().slice(0, 60);
    actions.push({
      type: 'sqlite_search',
      label: `Search SQLite for "${q}"`,
      query: q,
    });
  }

  // 5. Capture URL / Sample Capture / Export ZIP
  const urlMatch = raw.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch && /\b(capture|scrape|extract|crawl|grab|download|open)\b/i.test(raw)) {
    const cleanUrl = urlMatch[0].replace(/[.,;!?)]+$/, '');
    if (isSafeHttpUrl(cleanUrl)) {
      actions.push({
        type: 'scrape_url',
        label: `Extract from ${cleanUrl.replace(/^https?:\/\//i, '').slice(0, 28)}`,
        url: cleanUrl,
      });
    }
  } else if (/\brun\s+(?:the\s+)?sample\s+(?:capture|scrape|gallery)\b/i.test(raw)) {
    actions.push({
      type: 'run_sample_capture',
      label: 'Run Sample Capture',
    });
  }

  if (/\b(?:export|download)\s+(?:the\s+)?(?:project\s+)?zip\b/i.test(raw)) {
    actions.push({
      type: 'export_zip',
      label: 'Export Extracted .ZIP',
    });
  }

  // 6. Theme Switching
  let matchedPresetId: string | undefined;
  for (const preset of STUDIO_THEME_PRESETS) {
    if (
      raw.toLowerCase().includes(preset.name.toLowerCase()) ||
      raw.toLowerCase().includes(preset.id.toLowerCase())
    ) {
      matchedPresetId = preset.id;
      break;
    }
  }
  if (matchedPresetId) {
    const presetObj = STUDIO_THEME_PRESETS.find((p) => p.id === matchedPresetId)!;
    actions.push({
      type: 'set_theme',
      label: `Switch theme to ${presetObj.name}`,
      presetId: presetObj.id,
      mode: presetObj.mode,
    });
  } else if (/\b(?:switch|change|turn|set|go)\b[^.;]{0,18}\blight\s+mode\b/i.test(raw)) {
    actions.push({ type: 'set_theme', label: 'Switch to Light Mode', mode: 'light' });
  } else if (/\b(?:switch|change|turn|set|go)\b[^.;]{0,18}\bdark\s+mode\b/i.test(raw)) {
    actions.push({ type: 'set_theme', label: 'Switch to Dark Mode', mode: 'dark' });
  } else if (/\bcycle\s+(?:the\s+)?theme\b/i.test(raw)) {
    actions.push({ type: 'set_theme', label: 'Cycle Studio Theme', cycle: true });
  } else if (/\btoggle\s+(?:the\s+)?(?:theme|dark|light)(?:\s+mode)?\b/i.test(raw)) {
    actions.push({ type: 'set_theme', label: 'Toggle Light / Dark Mode', mode: 'toggle' });
  }

  // 7. Navigation (skip redundant nav if generate_image already chains to that destination)
  const hasGenAction = actions.some((a) => a.type === 'generate_image' || a.type === 'generate_workflow');
  const navPatterns: Array<{
    regex: RegExp;
    action: Extract<AssistantTaskAction, { type: 'navigate' }>;
  }> = [
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:online\s+)?smb(?:\s+gallery)?\b/i,
      action: { type: 'navigate', label: 'Open Gallery · Online SMB', tab: 'gallery', gallerySource: 'smb' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:local\s+)?(?:folder\s+)?gallery\b/i,
      action: { type: 'navigate', label: 'Open Gallery · Local Folder', tab: 'gallery', gallerySource: 'local' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:format\s+)?converter\b/i,
      action: { type: 'navigate', label: 'Open Photo Editor · Convert', tab: 'editor', editorTool: 'convert' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:photo\s+)?editor(?:\s*·?\s*(rotate|paint|text|stickers|crop|filters|convert))?\b/i,
      action: { type: 'navigate', label: 'Open Photo Editor', tab: 'editor' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?instagram(?:\s+extractor)?\b/i,
      action: { type: 'navigate', label: 'Open Capture · Instagram', tab: 'scraper', scraperMode: 'instagram' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:link|gallery)\s+queue\b/i,
      action: { type: 'navigate', label: 'Open Capture · Link Queue', tab: 'scraper', scraperMode: 'links' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?nested(?:\s+crawler|\s+galleries)?\b/i,
      action: { type: 'navigate', label: 'Open Capture · Nested Crawler', tab: 'scraper', scraperMode: 'nested' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?capture(?:\s+studio)?\b/i,
      action: { type: 'navigate', label: 'Open Capture Studio', tab: 'scraper' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?gif(?:89a)?(?:\s+maker|\s+motion)?\b/i,
      action: { type: 'navigate', label: 'Open GIF89a Motion', tab: 'gif' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:face(?:\s*&?\s*id)?(?:\s+sort)?|classifier)\b/i,
      action: { type: 'navigate', label: 'Open Face & ID Sort', tab: 'classifier' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?ai\s+image(?:\s+gen)?\b/i,
      action: { type: 'navigate', label: 'Open AI Image Gen', tab: 'generate' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:user\s+)?(?:manual|docs|documentation|shortcuts)\b/i,
      action: { type: 'navigate', label: 'Open User Manual & Docs', tab: 'docs' },
    },
    {
      regex: /\b(?:open|go\s+to|switch\s+to|navigate\s+to|jump\s+to)\s+(?:the\s+)?(?:settings|preferences|backup|sqlite\s+backup)\b/i,
      action: { type: 'navigate', label: 'Open Settings', tab: 'settings' },
    },
  ];

  if (!hasGenAction) {
    for (const np of navPatterns) {
      const m = raw.match(np.regex);
      if (m) {
        const cloned = { ...np.action };
        if (cloned.tab === 'editor' && m[1] && VALID_EDITOR_TOOLS.has(m[1].toLowerCase())) {
          cloned.editorTool = m[1].toLowerCase() as UnifiedEditorTool;
          cloned.label = `Open Photo Editor · ${cloned.editorTool[0].toUpperCase()}${cloned.editorTool.slice(1)}`;
        }
        const alreadyAdded = actions.some((a) => a.type === 'navigate' && a.tab === cloned.tab);
        if (!alreadyAdded) {
          actions.push(cloned);
        }
        break;
      }
    }
  }

  if (actions.length === 0) return null;

  const summary =
    actions.length === 1
      ? `Running task: **${actions[0].label}**`
      : `Running **${actions.length} automated steps** in FrameVault:`;

  return {
    reply: summary,
    actions: actions.slice(0, 6),
  };
}
