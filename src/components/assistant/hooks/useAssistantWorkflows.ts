'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import type { CustomLlmSettings } from '@/utils/assistant/customLlmConfig';
import type { GemmaImageAttachment } from '@/utils/assistant/gemmaCaptionLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type { AssistantTaskAction } from '@/utils/assistant/assistantTaskRunner';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowTemplate,
  planGalleryWorkflowWithLlm,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  type SavedAiWorkflow,
  addStageToWorkflowPlan,
  deleteAiWorkflowEntry,
  loadSavedAiWorkflows,
  persistSavedAiWorkflows,
  removeStageFromWorkflowPlan,
  saveAiWorkflowEntry,
  updateStageInWorkflowPlan,
  updateWorkflowPlanConsistency,
  updateWorkflowPlanTitle,
} from '@/utils/assistant/assistantWorkflowLogic';
import type {
  AssistantActionExecutionContext,
  AssistantActionExecutionOutcome,
} from '@/components/assistant/FloatingAssistant';

interface UseAssistantWorkflowsOptions {
  llmSettings: CustomLlmSettings;
  attachments: GemmaImageAttachment[];
  onExecuteAppAction?: (
    action: AssistantTaskAction,
    context?: AssistantActionExecutionContext
  ) => Promise<AssistantActionExecutionOutcome>;
  onSendPromptToImageGen?: (draft: ImageGenPromptDraft) => void;
  onOpenChange: (open: boolean) => void;
  onNotify?: (message: string) => void;
}

export function useAssistantWorkflows({
  llmSettings,
  attachments,
  onExecuteAppAction,
  onSendPromptToImageGen,
  onOpenChange,
  onNotify,
}: UseAssistantWorkflowsOptions) {
  const [wfBriefPrompt, setWfBriefPrompt] = useState<string>('');
  const [wfConsistencyMode, setWfConsistencyMode] =
    useState<AiWorkflowConsistencyMode>('prompt-only');
  const [wfReferenceDataUrl, setWfReferenceDataUrl] = useState<string>('');
  const [activeWorkflowPlan, setActiveWorkflowPlan] = useState<AiGalleryWorkflowPlan | null>(
    null
  );
  const [savedWorkflows, setSavedWorkflows] = useState<SavedAiWorkflow[]>([]);
  const [isPlanningWorkflow, setIsPlanningWorkflow] = useState<boolean>(false);
  const [wfPlanningStatus, setWfPlanningStatus] = useState<string>('');
  const [wfPlanError, setWfPlanError] = useState<string | null>(null);
  const [isDispatchingWorkflow, setIsDispatchingWorkflow] = useState<boolean>(false);

  useEffect(() => {
    setSavedWorkflows(loadSavedAiWorkflows());
  }, []);

  const handleCompileWorkflowBrief = useCallback(
    async (briefOverride?: string, modeOverride?: AiWorkflowConsistencyMode) => {
      const cleanBrief = (briefOverride ?? wfBriefPrompt).trim();
      if (!cleanBrief || isPlanningWorkflow) return;
      setIsPlanningWorkflow(true);
      setWfPlanError(null);
      setWfPlanningStatus('Compiling workflow stages...');
      try {
        const effectiveConsistency = modeOverride ?? wfConsistencyMode;
        const nextPlan = await planGalleryWorkflowWithLlm(llmSettings, cleanBrief, {
          consistencyMode: effectiveConsistency,
          hasReferenceImage: Boolean(wfReferenceDataUrl),
          onStatus: setWfPlanningStatus,
        });
        setWfConsistencyMode(nextPlan.consistencyMode);
        setActiveWorkflowPlan(nextPlan);
        onNotify?.(
          `Planned ${nextPlan.totalTargetImages} images across ${nextPlan.stages.length} stages`
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to compile workflow brief.';
        setWfPlanError(message);
      } finally {
        setIsPlanningWorkflow(false);
        setWfPlanningStatus('');
      }
    },
    [wfBriefPrompt, wfConsistencyMode, wfReferenceDataUrl, isPlanningWorkflow, llmSettings, onNotify]
  );

  const handleApplyWorkflowTemplate = useCallback(
    (tpl: AiWorkflowTemplate) => {
      setWfBriefPrompt(tpl.prompt);
      setWfConsistencyMode(tpl.consistencyMode);
      void handleCompileWorkflowBrief(tpl.prompt, tpl.consistencyMode);
    },
    [handleCompileWorkflowBrief]
  );

  const handleSaveWorkflowEntry = useCallback(
    (name: string, planToSave?: AiGalleryWorkflowPlan) => {
      const targetPlan = planToSave ?? activeWorkflowPlan;
      if (!targetPlan) return;
      const next = saveAiWorkflowEntry(
        savedWorkflows,
        name,
        targetPlan,
        wfReferenceDataUrl || undefined
      );
      setSavedWorkflows(next);
      persistSavedAiWorkflows(next);
      onNotify?.(`Saved workflow "${next[0]?.name || name}"`);
    },
    [activeWorkflowPlan, savedWorkflows, wfReferenceDataUrl, onNotify]
  );

  const handleDeleteSavedWorkflowEntry = useCallback(
    (id: string) => {
      const next = deleteAiWorkflowEntry(savedWorkflows, id);
      setSavedWorkflows(next);
      persistSavedAiWorkflows(next);
    },
    [savedWorkflows]
  );

  const handleDispatchWorkflowPlan = useCallback(
    async (
      autoStart: boolean,
      overridePlan?: AiGalleryWorkflowPlan,
      overrideRef?: string
    ) => {
      const planToRun = overridePlan ?? activeWorkflowPlan;
      if (!planToRun || isDispatchingWorkflow) return;
      const refUrl = overrideRef ?? (wfReferenceDataUrl || attachments[0]?.dataUrl || undefined);
      setIsDispatchingWorkflow(true);
      setWfPlanError(null);
      try {
        if (onExecuteAppAction) {
          const outcome = await onExecuteAppAction(
            {
              type: 'generate_workflow',
              label: autoStart
                ? `Automate ${planToRun.galleryTitle}`
                : `Stage ${planToRun.galleryTitle}`,
              brief: planToRun.briefPrompt,
              autoStart,
              count: planToRun.totalTargetImages,
              workflowPlan: planToRun,
            },
            { attachmentDataUrl: refUrl }
          );
          if (!outcome.ok) {
            setWfPlanError(outcome.error || 'Failed to dispatch workflow.');
          } else if (outcome.detail) {
            onNotify?.(outcome.detail);
          }
        } else if (onSendPromptToImageGen) {
          onSendPromptToImageGen({
            id: `chat-wf-${Date.now()}`,
            prompt: planToRun.briefPrompt,
            sourceLabel: 'Chatbot Brief Planner',
            workflowBrief: planToRun.briefPrompt,
            workflowPlan: planToRun,
            workflowAutoStart: autoStart,
            initImageDataUrl: refUrl,
          });
        }
        if (typeof window !== 'undefined' && window.innerWidth < 640) {
          onOpenChange(false);
        }
      } finally {
        setIsDispatchingWorkflow(false);
      }
    },
    [
      activeWorkflowPlan,
      attachments,
      isDispatchingWorkflow,
      onExecuteAppAction,
      onNotify,
      onOpenChange,
      onSendPromptToImageGen,
      wfReferenceDataUrl,
    ]
  );

  const handleConsistencyModeChange = useCallback((nextMode: AiWorkflowConsistencyMode) => {
    setWfConsistencyMode(nextMode);
    setActiveWorkflowPlan((prev) => (prev ? updateWorkflowPlanConsistency(prev, nextMode) : prev));
  }, []);

  const handleUpdatePlanTitle = useCallback((title: string) => {
    setActiveWorkflowPlan((prev) => (prev ? updateWorkflowPlanTitle(prev, title) : prev));
  }, []);

  const handleUpdateStage = useCallback((stageId: string, patch: Partial<AiWorkflowStage>) => {
    setActiveWorkflowPlan((prev) =>
      prev ? updateStageInWorkflowPlan(prev, stageId, patch) : prev
    );
  }, []);

  const handleAddStage = useCallback(() => {
    setActiveWorkflowPlan((prev) => (prev ? addStageToWorkflowPlan(prev) : prev));
  }, []);

  const handleRemoveStage = useCallback((stageId: string) => {
    setActiveWorkflowPlan((prev) => (prev ? removeStageFromWorkflowPlan(prev, stageId) : prev));
  }, []);

  const handleLoadSavedWorkflow = useCallback(
    (entry: SavedAiWorkflow) => {
      setActiveWorkflowPlan(entry.plan);
      setWfBriefPrompt(entry.plan.briefPrompt);
      setWfConsistencyMode(entry.plan.consistencyMode);
      if (entry.referenceDataUrl) {
        setWfReferenceDataUrl(entry.referenceDataUrl);
      }
      onNotify?.(`Loaded "${entry.name}" into workflow manager`);
    },
    [onNotify]
  );

  const handleClearWorkflowPlan = useCallback(() => {
    setActiveWorkflowPlan(null);
    setWfPlanError(null);
  }, []);

  return {
    wfBriefPrompt,
    setWfBriefPrompt,
    wfConsistencyMode,
    setWfConsistencyMode,
    wfReferenceDataUrl,
    setWfReferenceDataUrl,
    activeWorkflowPlan,
    setActiveWorkflowPlan,
    savedWorkflows,
    isPlanningWorkflow,
    wfPlanningStatus,
    wfPlanError,
    isDispatchingWorkflow,
    handleCompileWorkflowBrief,
    handleApplyWorkflowTemplate,
    handleSaveWorkflowEntry,
    handleDeleteSavedWorkflowEntry,
    handleDispatchWorkflowPlan,
    handleConsistencyModeChange,
    handleUpdatePlanTitle,
    handleUpdateStage,
    handleAddStage,
    handleRemoveStage,
    handleLoadSavedWorkflow,
    handleClearWorkflowPlan,
  };
}
