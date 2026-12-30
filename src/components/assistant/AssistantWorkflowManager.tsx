'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Brief Planner & Workflow Management Hub integrated inside the Chatbot drawer.
 */

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Layers,
  Loader2,
  Play,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AI_WORKFLOW_CONSISTENCY_OPTIONS,
  AI_WORKFLOW_TEMPLATES,
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowStage,
  type AiWorkflowStageOperation,
  type AiWorkflowTemplate,
  clampWorkflowCount,
} from '@/utils/image-gen/aiWorkflowPlanner';
import type { SavedAiWorkflow } from '@/utils/assistant/assistantWorkflowLogic';

const ASPECT_RATIO_OPTIONS: AiWorkflowAspectRatio[] = ['3:4', '1:1', '4:3', '16:9', '9:16'];

const CONSISTENCY_COMPACT_LABELS: Record<AiWorkflowConsistencyMode, string> = {
  'prompt-only': 'Prompt Only',
  'chain-first-output': 'Anchor #1',
  'reference-edit': 'Ref Edit',
};

interface AssistantWorkflowManagerProps {
  briefPrompt: string;
  onBriefPromptChange: (value: string) => void;
  consistencyMode: AiWorkflowConsistencyMode;
  onConsistencyModeChange: (mode: AiWorkflowConsistencyMode) => void;
  referenceDataUrl: string;
  onReferenceDataUrlChange: (dataUrl: string) => void;
  attachedChatImageUrl?: string;
  activePlan: AiGalleryWorkflowPlan | null;
  savedWorkflows: SavedAiWorkflow[];
  isPlanning: boolean;
  planningStatus: string;
  planError: string | null;
  isAutomating: boolean;
  onCompileBrief: () => void;
  onApplyTemplate: (template: AiWorkflowTemplate) => void;
  onUpdatePlanTitle: (title: string) => void;
  onUpdateStage: (stageId: string, patch: Partial<AiWorkflowStage>) => void;
  onAddStage: () => void;
  onRemoveStage: (stageId: string) => void;
  onSaveWorkflow: (name: string) => void;
  onLoadSavedWorkflow: (entry: SavedAiWorkflow) => void;
  onDeleteSavedWorkflow: (id: string) => void;
  onDispatchWorkflow: (autoStart: boolean, overridePlan?: AiGalleryWorkflowPlan, overrideRef?: string) => void;
  onClearPlan: () => void;
}

export const AssistantWorkflowManager: React.FC<AssistantWorkflowManagerProps> = ({
  briefPrompt,
  onBriefPromptChange,
  consistencyMode,
  onConsistencyModeChange,
  referenceDataUrl,
  onReferenceDataUrlChange,
  attachedChatImageUrl,
  activePlan,
  savedWorkflows,
  isPlanning,
  planningStatus,
  planError,
  isAutomating,
  onCompileBrief,
  onApplyTemplate,
  onUpdatePlanTitle,
  onUpdateStage,
  onAddStage,
  onRemoveStage,
  onSaveWorkflow,
  onLoadSavedWorkflow,
  onDeleteSavedWorkflow,
  onDispatchWorkflow,
  onClearPlan,
}) => {
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const [saveNameDraft, setSaveNameDraft] = useState('');

  const handleFileUpload = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onReferenceDataUrlChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const showRefUploader = consistencyMode === 'reference-edit' || Boolean(referenceDataUrl);

  return (
    <div
      data-testid="assistant-workflow-manager"
      className="flex-1 overflow-y-auto p-3.5 space-y-4 text-[#111113] dark:text-slate-100"
    >
      {/* Section 1: Generate Workflow from Brief or Starter */}
      <section className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-xs font-bold tracking-tight truncate">
              Brief Planner · Generate Workflow
            </h3>
          </div>
          <span className="font-mono text-[10px] text-[#64646D] dark:text-[#8E909C] tabular-nums shrink-0">
            Up to 100 imgs
          </span>
        </div>

        {/* Starter Templates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {AI_WORKFLOW_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              data-testid={`chat-wf-template-${tpl.id}`}
              disabled={isPlanning || isAutomating}
              onClick={() => onApplyTemplate(tpl)}
              className="px-2.5 py-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#111115] hover:border-blue-500/45 text-left transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-between gap-2"
            >
              <span className="text-[11px] font-semibold truncate">{tpl.label}</span>
              <span className="font-mono text-[9.5px] text-[#64646D] dark:text-[#8E909C] whitespace-nowrap shrink-0">
                {tpl.badge}
              </span>
            </button>
          ))}
        </div>

        {/* Brief Textarea */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="chat-wf-brief-input"
              className="text-[11px] font-semibold text-[#52525B] dark:text-[#989AA6]"
            >
              Workflow Brief
            </label>
            {briefPrompt && !isPlanning && (
              <button
                type="button"
                onClick={() => onBriefPromptChange('')}
                className="text-[10.5px] text-[#64646D] hover:text-[#111113] dark:text-[#8E909C] dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="chat-wf-brief-input"
            data-testid="chat-wf-brief-input"
            rows={3}
            disabled={isPlanning || isAutomating}
            value={briefPrompt}
            onChange={(e) => onBriefPromptChange(e.target.value)}
            placeholder="e.g. Generate 12 photos of a titanium watch: first 4 macro dial details, next 4 studio portraits on wrist, final 4 golden-hour lifestyle scenes."
            className="w-full rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#0D0D10] px-2.5 py-2 text-xs leading-relaxed text-[#111113] dark:text-white placeholder:text-[#8E909C] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500/60 resize-none"
          />
        </div>

        {/* Consistency Mode Selector */}
        <div className="grid grid-cols-3 gap-1">
          {AI_WORKFLOW_CONSISTENCY_OPTIONS.map((opt) => {
            const active = consistencyMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`chat-wf-consistency-${opt.id}`}
                title={opt.shortDesc}
                aria-pressed={active}
                disabled={isPlanning || isAutomating}
                onClick={() => onConsistencyModeChange(opt.id)}
                className={`px-1.5 py-1.5 rounded-lg border text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#111115] text-[#52525B] dark:text-slate-300 hover:border-blue-500/40'
                }`}
              >
                {CONSISTENCY_COMPACT_LABELS[opt.id]}
              </button>
            );
          })}
        </div>

        {/* Optional Reference Photo Uploader */}
        {showRefUploader && (
          <div className="p-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#111115] flex items-center gap-2.5">
            {referenceDataUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={referenceDataUrl}
                  alt="Workflow anchor reference"
                  className="w-11 h-11 rounded-lg object-cover border border-[#E2E2DF] dark:border-white/[0.1] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold truncate">Reference photo linked</div>
                  <div className="text-[10px] text-[#64646D] dark:text-[#8E909C]">
                    Preserves subject identity across stages
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onReferenceDataUrlChange('')}
                  aria-label="Clear reference photo"
                  className="p-1.5 rounded-lg text-[#8E909C] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#64646D] dark:text-[#8E909C]">
                  Attach subject reference for AI Edit
                </span>
                <div className="flex items-center gap-1.5">
                  {attachedChatImageUrl && (
                    <button
                      type="button"
                      onClick={() => onReferenceDataUrlChange(attachedChatImageUrl)}
                      className="px-2 py-1 rounded-md border border-blue-500/35 bg-blue-500/10 text-[10.5px] font-semibold text-blue-600 dark:text-blue-400 cursor-pointer whitespace-nowrap"
                    >
                      Use Chat Photo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => refInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.12] bg-[#F6F6F4] dark:bg-white/[0.05] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload</span>
                  </button>
                </div>
              </div>
            )}
            <input
              ref={refInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
                e.target.value = '';
              }}
            />
          </div>
        )}

        {/* Compile Plan CTA */}
        <button
          type="button"
          data-testid="chat-wf-compile-btn"
          disabled={!briefPrompt.trim() || isPlanning || isAutomating}
          onClick={onCompileBrief}
          className="w-full h-9 px-3 rounded-xl bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          {isPlanning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{planningStatus || 'Compiling Workflow...'}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Compile Workflow Plan</span>
            </>
          )}
        </button>

        {planError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-2 rounded-lg bg-red-500/10 border border-red-500/25 text-[11px] text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{planError}</span>
          </div>
        )}
      </section>

      {/* Section 2: Active Compiled Plan Manager & Automation Controls */}
      {activePlan && (
        <section
          data-testid="chat-wf-active-plan"
          className="p-3 rounded-xl bg-white dark:bg-[#131317] border border-[#E2E2DF] dark:border-white/[0.1] space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#64646D] dark:text-[#8E909C] tabular-nums truncate">
                {activePlan.stages.length} stages · {activePlan.totalTargetImages} imgs
              </span>
            </div>
            <button
              type="button"
              onClick={onClearPlan}
              title="Discard active plan"
              className="text-[10.5px] text-[#8E909C] hover:text-red-500 cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          </div>

          {/* Editable Gallery Title + Save to Library */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid="chat-wf-title-input"
              aria-label="Workflow title"
              value={activePlan.galleryTitle}
              onChange={(e) => onUpdatePlanTitle(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#0D0D10] text-xs font-semibold focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              data-testid="chat-wf-save-btn"
              onClick={() => {
                onSaveWorkflow(saveNameDraft.trim() || activePlan.galleryTitle);
                setSaveNameDraft('');
              }}
              title="Save workflow to library"
              className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.12] bg-[#F6F6F4] dark:bg-white/[0.06] hover:border-blue-500/45 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              <span>Save</span>
            </button>
          </div>

          {/* Stage Editor Cards */}
          <div className="space-y-2">
            {activePlan.stages.map((stage, idx) => (
              <div
                key={stage.id}
                data-testid={`chat-wf-stage-${idx}`}
                className="p-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#17171C] space-y-2"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400 w-5 shrink-0 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    aria-label={`Stage ${idx + 1} title`}
                    value={stage.title}
                    onChange={(e) => onUpdateStage(stage.id, { title: e.target.value })}
                    className="flex-1 min-w-0 h-7 px-2 rounded-md border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#0D0D10] text-[11px] font-semibold focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    aria-label={`Stage ${idx + 1} image count`}
                    value={stage.count}
                    onChange={(e) =>
                      onUpdateStage(stage.id, {
                        count: clampWorkflowCount(Number(e.target.value) || 1),
                      })
                    }
                    className="w-12 h-7 px-1.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#0D0D10] font-mono text-[11px] text-center tabular-nums focus:outline-none focus:border-blue-500"
                  />
                  {activePlan.stages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveStage(stage.id)}
                      aria-label={`Remove ${stage.title}`}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-[#8E909C] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Stage ${idx + 1} operation`}
                    value={stage.operation}
                    onChange={(e) =>
                      onUpdateStage(stage.id, {
                        operation: e.target.value as AiWorkflowStageOperation,
                      })
                    }
                    className="h-7 px-2 rounded-md border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#0D0D10] text-[10.5px] font-medium focus:outline-none focus:border-blue-500"
                  >
                    <option value="generate">Generate</option>
                    <option value="edit">AI Edit</option>
                  </select>
                  <select
                    aria-label={`Stage ${idx + 1} aspect ratio`}
                    value={stage.aspectRatio}
                    onChange={(e) =>
                      onUpdateStage(stage.id, {
                        aspectRatio: e.target.value as AiWorkflowAspectRatio,
                      })
                    }
                    className="h-7 px-2 rounded-md border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#0D0D10] font-mono text-[10.5px] font-medium focus:outline-none focus:border-blue-500"
                  >
                    {ASPECT_RATIO_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <span className="font-mono text-[9.5px] text-[#8E909C] truncate">
                    /{stage.folderSlug}
                  </span>
                </div>

                <textarea
                  rows={2}
                  aria-label={`Stage ${idx + 1} prompt template`}
                  value={stage.promptTemplate}
                  onChange={(e) => onUpdateStage(stage.id, { promptTemplate: e.target.value })}
                  className="w-full rounded-md border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#0D0D10] px-2 py-1.5 text-[11px] leading-snug focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>
            ))}

            <button
              type="button"
              data-testid="chat-wf-add-stage-btn"
              onClick={onAddStage}
              className="w-full h-8 rounded-lg border border-dashed border-[#C8C8C4] dark:border-white/[0.18] hover:border-blue-500/60 text-[11px] font-semibold text-[#52525B] dark:text-slate-300 inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Stage</span>
            </button>
          </div>

          {/* Primary Automation & Staging Actions */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              data-testid="chat-wf-stage-btn"
              disabled={isAutomating}
              onClick={() => onDispatchWorkflow(false)}
              title="Open this drafted workflow inside AI Gen & Edit to tweak prompts or settings before running"
              className="h-9 px-2.5 rounded-xl border border-[#E2E2DF] dark:border-white/[0.14] bg-[#F6F6F4] hover:bg-[#EEEEEC] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Edit in AI Workflow</span>
            </button>
            <button
              type="button"
              data-testid="chat-wf-run-btn"
              disabled={isAutomating}
              onClick={() => onDispatchWorkflow(true)}
              title="Send this plan to AI Workflow and start generating immediately"
              className="h-9 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isAutomating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Starting...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>Run in AI Workflow</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Section 3: Saved Workflows Library */}
      <section
        data-testid="chat-wf-saved-library"
        className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-xs font-bold tracking-tight">Saved Workflows</h3>
          </div>
          <span className="font-mono text-[10px] text-[#64646D] dark:text-[#8E909C] tabular-nums">
            {savedWorkflows.length}
          </span>
        </div>

        {savedWorkflows.length === 0 ? (
          <p className="text-[11px] text-[#64646D] dark:text-[#8E909C] leading-relaxed">
            Compile a workflow above or ask Chat to plan one, then click Save to keep reusable multi-stage workflows here.
          </p>
        ) : (
          <div className="space-y-1.5">
            {savedWorkflows.map((entry) => (
              <div
                key={entry.id}
                data-testid={`chat-wf-saved-item-${entry.id}`}
                className="p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#111115] flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold truncate">{entry.name}</div>
                  <div className="font-mono text-[9.5px] text-[#64646D] dark:text-[#8E909C] tabular-nums">
                    {entry.plan.stages.length} stages · {entry.plan.totalTargetImages} imgs
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadSavedWorkflow(entry)}
                    className="h-7 px-2 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.05] hover:border-blue-500/45 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Manage
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onDispatchWorkflow(true, entry.plan, entry.referenceDataUrl)
                    }
                    className="h-7 px-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>Run</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${entry.name}`}
                    onClick={() => onDeleteSavedWorkflow(entry.id)}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[#8E909C] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
