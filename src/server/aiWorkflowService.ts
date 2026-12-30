/**
 * @module aiWorkflowService
 * Server-side AI Gallery Workflow planner and execution service backing `GET|POST /api/ai/workflow`.
 * Plans natural-language multi-stage visual briefs (via Gemini or deterministic pattern compiler)
 * and optionally executes stage items via Online Gemini Image Generation with consistency anchoring.
 */
import {
  buildWorkflowPlannerSystemInstruction,
  compileWorkflowPromptFallback,
  expandWorkflowPlanToItems,
  parseAiWorkflowPlanJson,
  summarizeWorkflowItems,
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStepItem,
} from '@/utils/image-gen/aiWorkflowPlanner.ts';
import {
  generateImagesWithGeminiOnline,
  isGeminiApiKeyConfigured,
  runGeminiVisionChatTurn,
} from './geminiOnlineService.ts';
import {
  ONLINE_GEMINI_IMAGE_MODELS,
  type GeminiImageSize,
} from '@/utils/image-gen/localImageGenConfig.ts';
import { buildCompressedArchive, type ArchiveEntry } from './archiveBuilder.ts';
import { decodeInputBase64Image } from './imageProcessService.ts';

import { WorkloadOverloadError } from './workloadGovernor.ts';

export const MAX_SERVER_WORKFLOW_RUN_ITEMS = 24;
export const DEFAULT_SERVER_WORKFLOW_RUN_ITEMS = 8;

export interface PlanWorkflowRequestInput {
  prompt: string;
  consistencyMode?: AiWorkflowConsistencyMode;
  referenceImageDataUrl?: string;
  useLlm?: boolean;
  llmModel?: string;
}

export async function planWorkflowOnServer(input: PlanWorkflowRequestInput): Promise<{
  plan: AiGalleryWorkflowPlan;
  items: AiWorkflowStepItem[];
  summary: ReturnType<typeof summarizeWorkflowItems>;
}> {
  const cleanPrompt = String(input.prompt || '').trim();
  const hasRef = Boolean(input.referenceImageDataUrl && input.referenceImageDataUrl.trim());
  const useLlm = input.useLlm !== false && isGeminiApiKeyConfigured();

  let plan: AiGalleryWorkflowPlan;

  if (useLlm && cleanPrompt) {
    try {
      const userMessage = [
        `User Workflow Brief: ${cleanPrompt}`,
        input.consistencyMode ? `Consistency Mode: ${input.consistencyMode}` : '',
        hasRef
          ? 'Reference photo is attached: default stages to "edit" preserving the reference subject.'
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const { reply } = await runGeminiVisionChatTurn({
        model: input.llmModel || 'gemini-4-hydrogen',
        history: [],
        userText: userMessage,
        systemPrompt: buildWorkflowPlannerSystemInstruction(),
      });

      plan = parseAiWorkflowPlanJson(reply, cleanPrompt, {
        consistencyMode: input.consistencyMode,
        hasReferenceImage: hasRef,
        plannerSource: 'Server Gemini Planner',
      });
    } catch {
      plan = compileWorkflowPromptFallback(cleanPrompt, {
        consistencyMode: input.consistencyMode,
        hasReferenceImage: hasRef,
      });
    }
  } else {
    plan = compileWorkflowPromptFallback(cleanPrompt, {
      consistencyMode: input.consistencyMode,
      hasReferenceImage: hasRef,
    });
  }

  const items = expandWorkflowPlanToItems(plan);
  return {
    plan,
    items,
    summary: summarizeWorkflowItems(items),
  };
}

export interface RunWorkflowRequestInput extends PlanWorkflowRequestInput {
  model?: string;
  imageSize?: GeminiImageSize;
  maxRunImages?: number;
  responseType?: 'json' | 'zip';
  deferZipBuild?: boolean;
  signal?: AbortSignal;
  onItemProgress?: (info: { completed: number; total: number; currentItem: string }) => void;
}

export async function executeWorkflowOnServer(input: RunWorkflowRequestInput): Promise<{
  plan: AiGalleryWorkflowPlan;
  items: AiWorkflowStepItem[];
  summary: ReturnType<typeof summarizeWorkflowItems>;
  archiveEntries?: ArchiveEntry[];
  zipBuffer?: Buffer;
}> {
  const planned = await planWorkflowOnServer(input);
  const limit = Math.max(
    1,
    Math.min(
      MAX_SERVER_WORKFLOW_RUN_ITEMS,
      Math.round(Number(input.maxRunImages || DEFAULT_SERVER_WORKFLOW_RUN_ITEMS))
    )
  );

  const runItems = planned.items.slice(0, limit);
  const model = input.model || ONLINE_GEMINI_IMAGE_MODELS[0].id;
  const imageSize: GeminiImageSize =
    input.imageSize === '2K' || input.imageSize === '4K' ? input.imageSize : '1K';

  let anchorDataUrl: string | undefined = input.referenceImageDataUrl?.trim() || undefined;
  const archiveEntries: ArchiveEntry[] = [];

  for (let i = 0; i < runItems.length; i++) {
    if (input.signal?.aborted) {
      throw new Error('Workflow execution was cancelled.');
    }

    const item = runItems[i];
    item.status = 'processing';
    item.startedAt = Date.now();
    input.onItemProgress?.({
      completed: i,
      total: runItems.length,
      currentItem: item.zipPath || `stage_${i + 1}`,
    });

    const useEditMode =
      Boolean(anchorDataUrl) &&
      (planShouldUseReference(planned.plan.consistencyMode, i, item.operation));

    try {
      const genResult = await generateImagesWithGeminiOnline({
        model,
        mode: useEditMode ? 'img2img' : 'txt2img',
        prompt: item.prompt,
        negativePrompt: item.negativePrompt,
        aspectRatio: item.aspectRatio,
        imageSize,
        batchCount: 1,
        initImageDataUrl: useEditMode ? anchorDataUrl : undefined,
        signal: input.signal,
      });

      const first = genResult.images[0];
      if (!first) {
        item.status = 'error';
        item.error = 'Gemini returned no image artifact for this stage item.';
      } else {
        item.status = 'done';
        item.finishedAt = Date.now();
        item.outputArtifact = {
          id: `wf-out-${item.index + 1}`,
          dataUrl: first.dataUrl,
          width: item.width,
          height: item.height,
          seed: -1,
          prompt: item.prompt,
          negativePrompt: item.negativePrompt,
          model: genResult.model,
          backend: 'gemini',
          steps: 1,
          cfgScale: 1,
          sampler: 'auto',
          mode: useEditMode ? 'img2img' : 'txt2img',
          durationMs: item.finishedAt - (item.startedAt || item.finishedAt),
          createdAt: Date.now(),
        };

        if (planned.plan.consistencyMode === 'chain-first-output' && i === 0) {
          anchorDataUrl = first.dataUrl;
        }

        if (input.responseType === 'zip' && first.dataUrl) {
          archiveEntries.push({
            path: item.zipPath,
            data: decodeInputBase64Image(first.dataUrl),
          });
        }
      }
    } catch (err: unknown) {
      if (err instanceof WorkloadOverloadError) {
        throw err;
      }
      item.status = 'error';
      item.finishedAt = Date.now();
      item.error = err instanceof Error ? err.message : 'Workflow step generation failed.';
    }

    input.onItemProgress?.({
      completed: i + 1,
      total: runItems.length,
      currentItem: item.zipPath || `stage_${i + 1}`,
    });
  }

  let zipBuffer: Buffer | undefined;
  if (input.responseType === 'zip' && archiveEntries.length > 0 && !input.deferZipBuild) {
    const built = await buildCompressedArchive(archiveEntries, 'zip', { signal: input.signal });
    zipBuffer = built.buffer;
  }

  return {
    plan: planned.plan,
    items: planned.items,
    summary: summarizeWorkflowItems(planned.items),
    ...(input.responseType === 'zip' ? { archiveEntries } : {}),
    zipBuffer,
  };
}

function planShouldUseReference(
  mode: AiWorkflowConsistencyMode,
  itemIndex: number,
  operation: 'generate' | 'edit'
): boolean {
  if (mode === 'reference-edit') return true;
  if (mode === 'chain-first-output') return itemIndex > 0;
  return operation === 'edit';
}
