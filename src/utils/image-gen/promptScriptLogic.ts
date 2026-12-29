/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStageOperation,
  type AiWorkflowStepItem,
  MAX_WORKFLOW_TOTAL_IMAGES,
} from '@/utils/image-gen/aiWorkflowPlanner';
import { getDimensionsForAspectRatio } from '@/utils/image-gen/promptArchitectLogic';

export const VALID_SCRIPT_ASPECT_RATIOS: ReadonlySet<AiWorkflowAspectRatio> = new Set([
  '1:1',
  '3:4',
  '4:3',
  '16:9',
  '9:16',
]);

export const MAX_SAVED_PROMPT_SCRIPTS = 30;

export interface PromptScriptDefaults {
  title?: string;
  prefix?: string;
  suffix?: string;
  negativePrompt?: string;
  aspectRatio?: AiWorkflowAspectRatio;
  operation?: AiWorkflowStageOperation;
}

export interface ParsedPromptScriptStep {
  id: string;
  index: number;
  label: string;
  rawPrompt: string;
  prompt: string;
  negativePrompt: string;
  aspectRatio: AiWorkflowAspectRatio;
  operation: AiWorkflowStageOperation;
  lineNumber: number;
}

export interface ParsedPromptScript {
  title: string;
  prefix: string;
  suffix: string;
  negativePrompt: string;
  defaultAspectRatio: AiWorkflowAspectRatio;
  defaultOperation: AiWorkflowStageOperation;
  steps: ParsedPromptScriptStep[];
  totalImages: number;
  truncatedCount: number;
  warnings: string[];
}

export interface PromptScriptTemplate {
  id: string;
  label: string;
  badge: string;
  consistencyMode: AiWorkflowConsistencyMode;
  prefix: string;
  suffix: string;
  aspectRatio: AiWorkflowAspectRatio;
  script: string;
}

export interface SavedPromptScript {
  id: string;
  name: string;
  script: string;
  prefix: string;
  suffix: string;
  negativePrompt: string;
  aspectRatio: AiWorkflowAspectRatio;
  consistencyMode: AiWorkflowConsistencyMode;
  updatedAt: number;
}

export const PROMPT_SCRIPT_TEMPLATES: ReadonlyArray<PromptScriptTemplate> = [
  {
    id: 'character-shots',
    label: 'Character Sheet',
    badge: '5 prompts',
    consistencyMode: 'chain-first-output',
    aspectRatio: '3:4',
    prefix: 'editorial portrait of a red-haired botanist wearing a linen overshirt',
    suffix: 'natural window light, 50mm lens, sharp focus, film grain',
    script: `neutral studio backdrop, calm expression, chest-up framing

clean side profile silhouette, warm rim lighting

tending rare ferns inside a sunlit glass conservatory

close-up holding an open botanical sketchbook with pencil notes

standing under a clear umbrella in a courtyard during soft morning drizzle`,
  },
  {
    id: 'product-campaign',
    label: 'Product Shoot',
    badge: '4 prompts',
    consistencyMode: 'prompt-only',
    aspectRatio: '1:1',
    prefix: 'matte obsidian ceramic pour-over coffee dripper',
    suffix: 'commercial photography, crisp highlights, clean art direction',
    script: `centered on a seamless pale stone pedestal, soft overhead light box

hot water streaming from a gooseneck kettle into freshly ground coffee

extreme close-up of glazed ridges and brushed brass collar detail

sunlit oak kitchen counter beside a folded linen napkin`,
  },
  {
    id: 'cinematic-storyboard',
    label: 'Storyboard',
    badge: '4 prompts',
    consistencyMode: 'prompt-only',
    aspectRatio: '16:9',
    prefix: 'cinematic film still, anamorphic lens',
    suffix: 'atmospheric color grading, subtle halation, dramatic lighting',
    script: `misty coastal train station at blue hour, lone glowing platform lamp

vintage silver commuter train braking slowly through drifting sea fog

traveler in a dark wool trench coat glancing out toward the seawall

red tail lights receding into rain-slicked tracks at dusk`,
  },
  {
    id: 'style-explorer',
    label: 'Style Matrix',
    badge: '4 prompts',
    consistencyMode: 'prompt-only',
    aspectRatio: '4:3',
    prefix: 'solitary wooden lighthouse on basalt cliffs at dusk',
    suffix: '',
    script: `delicate wet-on-wet watercolor wash on textured cotton paper

expressive palette-knife oil painting with glowing amber lantern light

architectural cyanotype technical ink drawing with crisp fine linework

moody 35mm documentary photograph with ocean spray and storm clouds`,
  },
];

function slugify(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return cleaned || fallback;
}

function normalizeAspect(
  raw: string | undefined,
  fallback: AiWorkflowAspectRatio
): AiWorkflowAspectRatio {
  const clean = String(raw || '').trim() as AiWorkflowAspectRatio;
  return VALID_SCRIPT_ASPECT_RATIOS.has(clean) ? clean : fallback;
}

function joinPromptParts(prefix: string, body: string, suffix: string): string {
  const parts = [prefix.trim(), body.trim(), suffix.trim()].filter(Boolean);
  return parts.join(', ').replace(/\s*,\s*,+/g, ', ').trim();
}

interface RawPromptBlock {
  text: string;
  lineNumber: number;
}

/**
 * Splits text strictly on one or more empty (or whitespace-only) lines.
 * Preserves all characters inside each prompt verbatim (including #, //, @, ---, and single newlines).
 */
function splitByEmptyLines(rawScript: string): RawPromptBlock[] {
  const normalized = String(rawScript || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: RawPromptBlock[] = [];

  let currentLines: string[] = [];
  let startLine = 1;

  const flush = () => {
    if (currentLines.length === 0) return;
    const text = currentLines.join('\n').trim();
    if (text) {
      blocks.push({ text, lineNumber: startLine });
    }
    currentLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') {
      flush();
      continue;
    }
    if (currentLines.length === 0) {
      startLine = i + 1;
    }
    currentLines.push(line.trim());
  }
  flush();

  return blocks;
}

/**
 * Parses a plain list of prompts separated by one or more empty lines.
 * No comments or inline directives are interpreted or stripped.
 */
export function parsePromptScript(
  rawScript: string,
  defaults?: PromptScriptDefaults
): ParsedPromptScript {
  const title = (defaults?.title || 'Prompt Script Workflow').trim() || 'Prompt Script Workflow';
  const prefix = (defaults?.prefix || '').trim();
  const suffix = (defaults?.suffix || '').trim();
  const negativePrompt = (
    defaults?.negativePrompt || 'lowres, deformed, blurry, watermark, text'
  ).trim();
  const defaultAspectRatio = normalizeAspect(defaults?.aspectRatio, '3:4');
  const defaultOperation: AiWorkflowStageOperation =
    defaults?.operation === 'edit' ? 'edit' : 'generate';

  const blocks = splitByEmptyLines(rawScript);
  const warnings: string[] = [];
  const steps: ParsedPromptScriptStep[] = [];
  let truncatedCount = 0;

  for (const block of blocks) {
    const fullPrompt = joinPromptParts(prefix, block.text, suffix);
    if (!fullPrompt) continue;

    if (steps.length >= MAX_WORKFLOW_TOTAL_IMAGES) {
      truncatedCount += 1;
      continue;
    }

    const stepIndex = steps.length;
    steps.push({
      id: `ps-step-${stepIndex + 1}`,
      index: stepIndex,
      label: `Prompt ${stepIndex + 1}`,
      rawPrompt: block.text,
      prompt: fullPrompt,
      negativePrompt,
      aspectRatio: defaultAspectRatio,
      operation: defaultOperation,
      lineNumber: block.lineNumber,
    });
  }

  if (truncatedCount > 0) {
    warnings.push(
      `Capped at ${MAX_WORKFLOW_TOTAL_IMAGES} prompts (${truncatedCount} extra prompt${truncatedCount === 1 ? '' : 's'} skipped).`
    );
  }

  return {
    title,
    prefix,
    suffix,
    negativePrompt,
    defaultAspectRatio,
    defaultOperation,
    steps,
    totalImages: steps.length,
    truncatedCount,
    warnings,
  };
}

/**
 * Compiles a parsed prompt list into an `AiGalleryWorkflowPlan` + `AiWorkflowStepItem[]`
 * so it reuses the studio's sequential workflow execution queue, pause/resume, lightbox, and ZIP export.
 */
export function compilePromptScriptToWorkflow(
  parsed: ParsedPromptScript,
  consistencyMode: AiWorkflowConsistencyMode,
  previousItems?: AiWorkflowStepItem[],
  overrideWidth?: number,
  overrideHeight?: number
): { plan: AiGalleryWorkflowPlan; items: AiWorkflowStepItem[] } {
  const prevByKey = new Map<string, AiWorkflowStepItem>();
  if (previousItems) {
    for (const item of previousItems) {
      prevByKey.set(`${item.stageId}::${item.itemIndexInStage}`, item);
    }
  }

  const stages: AiWorkflowStage[] = [];
  const items: AiWorkflowStepItem[] = [];

  parsed.steps.forEach((step, stageIdx) => {
    const stageId = `ps-stage-${stageIdx + 1}`;
    const labelSlug = slugify(step.label, `prompt-${stageIdx + 1}`);
    const folderSlug = `${String(stageIdx + 1).padStart(2, '0')}-${labelSlug}`;
    const dims =
      overrideWidth && overrideHeight
        ? { width: overrideWidth, height: overrideHeight }
        : getDimensionsForAspectRatio(step.aspectRatio);
    const globalNumber = stageIdx + 1;
    const filename = `${String(globalNumber).padStart(3, '0')}_${labelSlug}.png`;

    stages.push({
      id: stageId,
      title: step.label,
      folderSlug,
      count: 1,
      operation: step.operation,
      promptTemplate: step.prompt,
      negativePrompt: step.negativePrompt,
      aspectRatio: step.aspectRatio,
      variationHints: [],
    });

    const prevMatch = prevByKey.get(`${stageId}::0`);
    const canPreserveDone =
      prevMatch &&
      prevMatch.status === 'done' &&
      prevMatch.outputArtifact &&
      prevMatch.prompt === step.prompt &&
      prevMatch.operation === step.operation &&
      prevMatch.aspectRatio === step.aspectRatio &&
      prevMatch.negativePrompt === step.negativePrompt;

    items.push({
      id: `ps-item-${stageIdx + 1}-1`,
      index: stageIdx,
      globalNumber,
      stageId,
      stageTitle: step.label,
      stageIndex: stageIdx,
      itemIndexInStage: 0,
      filename,
      zipPath: filename,
      operation: step.operation,
      prompt: step.prompt,
      variationLabel: '',
      negativePrompt: step.negativePrompt,
      aspectRatio: step.aspectRatio,
      width: dims.width,
      height: dims.height,
      status: canPreserveDone ? 'done' : 'pending',
      outputArtifact: canPreserveDone ? prevMatch.outputArtifact : undefined,
      startedAt: canPreserveDone ? prevMatch.startedAt : undefined,
      finishedAt: canPreserveDone ? prevMatch.finishedAt : undefined,
    });
  });

  const plan: AiGalleryWorkflowPlan = {
    id: `ps-plan-${Date.now().toString(36)}`,
    briefPrompt: parsed.steps.map((s) => s.rawPrompt).join('\n\n'),
    galleryTitle: parsed.title,
    subjectAnchor: parsed.prefix || parsed.steps[0]?.label || 'Prompt Script',
    totalTargetImages: items.length,
    consistencyMode,
    stages,
    plannerSource: `Prompt Script · ${parsed.steps.length} prompt${parsed.steps.length === 1 ? '' : 's'}`,
    createdAt: Date.now(),
  };

  return { plan, items };
}

export function sanitizeSavedPromptScripts(raw: unknown): SavedPromptScript[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedPromptScript[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const id = String(rec.id || '').trim().slice(0, 80);
    const name = String(rec.name || '').trim().slice(0, 64);
    const script = typeof rec.script === 'string' ? rec.script.slice(0, 20000) : '';
    if (!id || !name || !script.trim() || seen.has(id)) continue;
    seen.add(id);
    const aspectRatio = normalizeAspect(
      typeof rec.aspectRatio === 'string' ? rec.aspectRatio : undefined,
      '3:4'
    );
    const consistencyRaw = String(rec.consistencyMode || 'prompt-only');
    const consistencyMode: AiWorkflowConsistencyMode =
      consistencyRaw === 'reference-edit' || consistencyRaw === 'chain-first-output'
        ? consistencyRaw
        : 'prompt-only';
    out.push({
      id,
      name,
      script,
      prefix: typeof rec.prefix === 'string' ? rec.prefix.slice(0, 600) : '',
      suffix: typeof rec.suffix === 'string' ? rec.suffix.slice(0, 600) : '',
      negativePrompt:
        typeof rec.negativePrompt === 'string' ? rec.negativePrompt.slice(0, 600) : '',
      aspectRatio,
      consistencyMode,
      updatedAt:
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0
          ? Math.round(rec.updatedAt)
          : Date.now(),
    });
    if (out.length >= MAX_SAVED_PROMPT_SCRIPTS) break;
  }
  return out;
}
