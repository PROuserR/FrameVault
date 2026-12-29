import test from 'node:test';
import assert from 'node:assert/strict';
import { compileWorkflowPromptFallback } from '@/utils/image-gen/aiWorkflowPlanner';
import {
  SAVED_ASSISTANT_WORKFLOWS_KEY,
  addStageToWorkflowPlan,
  deleteAiWorkflowEntry,
  loadSavedAiWorkflows,
  persistSavedAiWorkflows,
  removeStageFromWorkflowPlan,
  saveAiWorkflowEntry,
  updateStageInWorkflowPlan,
  updateWorkflowPlanConsistency,
  updateWorkflowPlanTitle,
  workflowPlanToPromptScriptText,
} from '@/utils/assistant/assistantWorkflowLogic';

test('stage mutators add, edit, remove stages and recompute totalTargetImages cleanly', () => {
  const basePlan = compileWorkflowPromptFallback(
    'Generate 8 photos of a ceramic espresso cup: first 4 morning light angles, next 4 moody twilight scenes'
  );
  assert.equal(basePlan.stages.length, 2);
  assert.equal(basePlan.totalTargetImages, 8);

  const firstId = basePlan.stages[0].id;
  const edited = updateStageInWorkflowPlan(basePlan, firstId, {
    title: 'Golden Sunrise Studiolight',
    count: 6,
    aspectRatio: '16:9',
  });
  assert.equal(edited.totalTargetImages, 10);
  assert.equal(edited.stages[0].title, 'Golden Sunrise Studiolight');
  assert.equal(edited.stages[0].folderSlug, '01-golden-sunrise-studiolight');
  assert.equal(edited.stages[0].aspectRatio, '16:9');

  const withAdded = addStageToWorkflowPlan(edited, 'Overhead Flat-Lay');
  assert.equal(withAdded.stages.length, 3);
  assert.equal(withAdded.totalTargetImages, 14);
  assert.equal(withAdded.stages[2].folderSlug, '03-overhead-flat-lay');

  const afterRemove = removeStageFromWorkflowPlan(withAdded, firstId);
  assert.equal(afterRemove.stages.length, 2);
  assert.equal(afterRemove.totalTargetImages, 8);
  assert.equal(afterRemove.stages[0].folderSlug.startsWith('01-'), true);

  // Removing the last remaining stage must be prevented
  const oneStage = removeStageFromWorkflowPlan(afterRemove, afterRemove.stages[0].id);
  assert.equal(oneStage.stages.length, 1);
  const stillOneStage = removeStageFromWorkflowPlan(oneStage, oneStage.stages[0].id);
  assert.equal(stillOneStage.stages.length, 1);
});

test('workflow title, consistency, and prompt script conversion produce valid blank-line script blocks', () => {
  const plan = compileWorkflowPromptFallback('Generate 4 shots of cedar cabin architecture');
  const renamed = updateWorkflowPlanTitle(
    updateWorkflowPlanConsistency(plan, 'chain-first-output'),
    'Nordic Cabin Campaign'
  );
  assert.equal(renamed.galleryTitle, 'Nordic Cabin Campaign');
  assert.equal(renamed.consistencyMode, 'chain-first-output');

  const scriptText = workflowPlanToPromptScriptText(renamed);
  const blocks = scriptText.split(/\n\s*\n/).filter(Boolean);
  assert.equal(blocks.length, 4);
  assert.match(blocks[0], /cedar cabin/i);
});

test('saved workflow library save, deduplicate by name, persist, reload, and delete', () => {
  const map = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };

  const plan = compileWorkflowPromptFallback('Generate 4 editorial portraits of an architect');
  let list = saveAiWorkflowEntry([], 'Architect Portraits', plan);
  assert.equal(list.length, 1);

  const editedPlan = updateStageInWorkflowPlan(plan, plan.stages[0].id, { count: 7 });
  list = saveAiWorkflowEntry(list, 'architect portraits', editedPlan);
  assert.equal(list.length, 1);
  assert.equal(list[0].plan.totalTargetImages, 7);

  persistSavedAiWorkflows(list, mockStorage);
  assert.ok(mockStorage.getItem(SAVED_ASSISTANT_WORKFLOWS_KEY));

  const reloaded = loadSavedAiWorkflows(mockStorage);
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].name, 'architect portraits');
  assert.equal(reloaded[0].plan.totalTargetImages, 7);

  const deleted = deleteAiWorkflowEntry(reloaded, reloaded[0].id);
  assert.equal(deleted.length, 0);
});

test('hyphenated planning brief parses target count and subject accurately', () => {
  const plan = compileWorkflowPromptFallback('Plan a 6-shot workflow of coastal Nordic cabins');
  assert.equal(plan.totalTargetImages, 6);
  assert.match(plan.subjectAnchor, /coastal Nordic cabins/i);
});
