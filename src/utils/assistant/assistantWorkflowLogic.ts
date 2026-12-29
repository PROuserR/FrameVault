/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure workflow management logic for Chatbot Brief Planner & Saved Workflows Library.
 */

import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  clampWorkflowCount,
  expandWorkflowPlanToItems,
} from '@/utils/image-gen/aiWorkflowPlanner';

export const SAVED_ASSISTANT_WORKFLOWS_KEY = 'framevault.assistantWorkflows.v1';
export const MAX_SAVED_ASSISTANT_WORKFLOWS = 30;
export const MAX_WORKFLOW_STAGES = 12;

export interface SavedAiWorkflow {
  id: string;
  name: string;
  plan: AiGalleryWorkflowPlan;
  referenceDataUrl?: string;
  updatedAt: number;
}

function slugifyStageTitle(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

function recomputePlanTotals(
  plan: AiGalleryWorkflowPlan,
  stages: AiWorkflowStage[]
): AiGalleryWorkflowPlan {
  const normalizedStages = stages.map((st, idx) => ({
    ...st,
    count: clampWorkflowCount(st.count),
    folderSlug: `${String(idx + 1).padStart(2, '0')}-${slugifyStageTitle(
      st.title,
      `stage-${idx + 1}`
    )}`,
  }));
  const totalTargetImages = normalizedStages.reduce((sum, st) => sum + st.count, 0);
  return {
    ...plan,
    stages: normalizedStages,
    totalTargetImages,
  };
}

export function updateStageInWorkflowPlan(
  plan: AiGalleryWorkflowPlan,
  stageId: string,
  patch: Partial<AiWorkflowStage>
): AiGalleryWorkflowPlan {
  const nextStages = plan.stages.map((st) => {
    if (st.id !== stageId) return st;
    const nextCount =
      typeof patch.count === 'number' ? clampWorkflowCount(patch.count) : st.count;
    return {
      ...st,
      ...patch,
      count: nextCount,
    };
  });
  return recomputePlanTotals(plan, nextStages);
}

export function addStageToWorkflowPlan(
  plan: AiGalleryWorkflowPlan,
  customTitle?: string
): AiGalleryWorkflowPlan {
  if (plan.stages.length >= MAX_WORKFLOW_STAGES) {
    return plan;
  }
  const idx = plan.stages.length + 1;
  const title = (customTitle || `Custom Stage ${idx}`).trim().slice(0, 48) || `Stage ${idx}`;
  const defaultRatio = plan.stages[0]?.aspectRatio || '3:4';
  const defaultOp = plan.consistencyMode === 'reference-edit' ? 'edit' : 'generate';

  const newStage: AiWorkflowStage = {
    id: `wf-stage-${idx}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title,
    folderSlug: `${String(idx).padStart(2, '0')}-${slugifyStageTitle(title, `stage-${idx}`)}`,
    count: 4,
    operation: defaultOp,
    promptTemplate: `${plan.subjectAnchor || 'Primary subject'}, curated visual variation`,
    negativePrompt: 'lowres, deformed, blurry, watermark, text, extra limbs, distorted face',
    aspectRatio: defaultRatio,
    variationHints: [
      'balanced three-quarter framing with crisp directional light',
      'soft side illumination highlighting surface detail',
      'editorial candid angle in natural atmosphere',
      'intimate detail close-up portrait study',
    ],
  };

  return recomputePlanTotals(plan, [...plan.stages, newStage]);
}

export function removeStageFromWorkflowPlan(
  plan: AiGalleryWorkflowPlan,
  stageId: string
): AiGalleryWorkflowPlan {
  if (plan.stages.length <= 1) return plan;
  const nextStages = plan.stages.filter((st) => st.id !== stageId);
  if (nextStages.length === plan.stages.length) return plan;
  return recomputePlanTotals(plan, nextStages);
}

export function updateWorkflowPlanConsistency(
  plan: AiGalleryWorkflowPlan,
  consistencyMode: AiWorkflowConsistencyMode
): AiGalleryWorkflowPlan {
  return {
    ...plan,
    consistencyMode,
  };
}

export function updateWorkflowPlanTitle(
  plan: AiGalleryWorkflowPlan,
  galleryTitle: string
): AiGalleryWorkflowPlan {
  const cleanTitle = galleryTitle.trim().slice(0, 72);
  if (!cleanTitle) return plan;
  return {
    ...plan,
    galleryTitle: cleanTitle,
  };
}

/**
 * Expands a structured workflow plan into blank-line separated prompt blocks
 * so AI Workflow's Prompt Script editor displays the exact generated queue cleanly.
 */
export function workflowPlanToPromptScriptText(plan: AiGalleryWorkflowPlan): string {
  const items = expandWorkflowPlanToItems(plan);
  return items.map((item) => item.prompt.trim()).filter(Boolean).join('\n\n');
}

function isValidWorkflowStage(raw: unknown): raw is AiWorkflowStage {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.title === 'string' &&
    typeof s.count === 'number' &&
    Number.isFinite(s.count) &&
    typeof s.promptTemplate === 'string'
  );
}

export function sanitizeSavedAiWorkflows(raw: unknown): SavedAiWorkflow[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedAiWorkflow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const plan = entry.plan as AiGalleryWorkflowPlan | undefined;
    if (
      typeof entry.id !== 'string' ||
      typeof entry.name !== 'string' ||
      !entry.name.trim() ||
      !plan ||
      typeof plan !== 'object' ||
      !Array.isArray(plan.stages) ||
      plan.stages.length === 0 ||
      !plan.stages.every(isValidWorkflowStage)
    ) {
      continue;
    }

    const sanitizedPlan = recomputePlanTotals(
      {
        id: typeof plan.id === 'string' ? plan.id : `wf-plan-${Date.now()}`,
        briefPrompt: typeof plan.briefPrompt === 'string' ? plan.briefPrompt : '',
        galleryTitle:
          typeof plan.galleryTitle === 'string' && plan.galleryTitle.trim()
            ? plan.galleryTitle.trim()
            : entry.name.trim(),
        subjectAnchor:
          typeof plan.subjectAnchor === 'string' ? plan.subjectAnchor : 'main subject',
        totalTargetImages:
          typeof plan.totalTargetImages === 'number' ? plan.totalTargetImages : 0,
        consistencyMode:
          plan.consistencyMode === 'chain-first-output' ||
          plan.consistencyMode === 'reference-edit' ||
          plan.consistencyMode === 'prompt-only'
            ? plan.consistencyMode
            : 'prompt-only',
        stages: plan.stages.map((st) => ({
          ...st,
          aspectRatio:
            st.aspectRatio === '1:1' ||
            st.aspectRatio === '3:4' ||
            st.aspectRatio === '4:3' ||
            st.aspectRatio === '16:9' ||
            st.aspectRatio === '9:16'
              ? st.aspectRatio
              : '3:4',
          operation: st.operation === 'edit' ? 'edit' : 'generate',
          negativePrompt:
            typeof st.negativePrompt === 'string'
              ? st.negativePrompt
              : 'lowres, deformed, blurry',
          variationHints: Array.isArray(st.variationHints)
            ? st.variationHints.filter((h): h is string => typeof h === 'string')
            : [],
        })),
        plannerSource:
          typeof plan.plannerSource === 'string' ? plan.plannerSource : 'Saved Workflow',
        createdAt: typeof plan.createdAt === 'number' ? plan.createdAt : Date.now(),
      },
      plan.stages
    );

    out.push({
      id: entry.id,
      name: entry.name.trim().slice(0, 64),
      plan: sanitizedPlan,
      ...(typeof entry.referenceDataUrl === 'string' &&
      entry.referenceDataUrl.startsWith('data:') &&
      entry.referenceDataUrl.length < 300_000
        ? { referenceDataUrl: entry.referenceDataUrl }
        : {}),
      updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
    });
    if (out.length >= MAX_SAVED_ASSISTANT_WORKFLOWS) break;
  }
  return out;
}

export function loadSavedAiWorkflows(storage?: Pick<Storage, 'getItem'>): SavedAiWorkflow[] {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return [];
  try {
    const raw = store.getItem(SAVED_ASSISTANT_WORKFLOWS_KEY);
    if (!raw) return [];
    return sanitizeSavedAiWorkflows(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function persistSavedAiWorkflows(
  list: SavedAiWorkflow[],
  storage?: Pick<Storage, 'setItem'>
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(
      SAVED_ASSISTANT_WORKFLOWS_KEY,
      JSON.stringify(list.slice(0, MAX_SAVED_ASSISTANT_WORKFLOWS))
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function saveAiWorkflowEntry(
  list: SavedAiWorkflow[],
  name: string,
  plan: AiGalleryWorkflowPlan,
  referenceDataUrl?: string
): SavedAiWorkflow[] {
  const cleanName = name.trim().slice(0, 64) || plan.galleryTitle.slice(0, 64) || 'Saved Workflow';
  const entry: SavedAiWorkflow = {
    id: `awf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    plan: {
      ...plan,
      galleryTitle: plan.galleryTitle || cleanName,
    },
    ...(referenceDataUrl && referenceDataUrl.length < 300_000
      ? { referenceDataUrl }
      : {}),
    updatedAt: Date.now(),
  };

  return [entry, ...list.filter((item) => item.name.toLowerCase() !== cleanName.toLowerCase())].slice(
    0,
    MAX_SAVED_ASSISTANT_WORKFLOWS
  );
}

export function deleteAiWorkflowEntry(
  list: SavedAiWorkflow[],
  workflowId: string
): SavedAiWorkflow[] {
  return list.filter((item) => item.id !== workflowId);
}
