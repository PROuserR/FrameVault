'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Layers,
  Loader2,
  Paintbrush2,
  Play,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Square,
  Wand2,
} from 'lucide-react';
import type {
  AssistantTaskArtifactPreview,
  AssistantTaskStepResult,
} from '@/utils/assistant/assistantTaskRunner';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import type { AiGalleryWorkflowPlan } from '@/utils/image-gen/aiWorkflowPlanner';

interface AssistantTaskCardProps {
  steps: AssistantTaskStepResult[];
  isRunning?: boolean;
  onStop?: () => void;
  onRetry?: () => void;
  onOpenArtifactStudio?: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
  onOpenSearchTarget?: (tab: WorkspaceTabId, filterText?: string) => void;
  onManageWorkflow?: (plan: AiGalleryWorkflowPlan) => void;
  onSaveWorkflow?: (plan: AiGalleryWorkflowPlan) => void;
  onAutomateWorkflow?: (plan: AiGalleryWorkflowPlan) => void;
}

export const AssistantTaskCard: React.FC<AssistantTaskCardProps> = ({
  steps,
  isRunning = false,
  onStop,
  onRetry,
  onOpenArtifactStudio,
  onOpenSearchTarget,
  onManageWorkflow,
  onSaveWorkflow,
  onAutomateWorkflow,
}) => {
  if (!steps || steps.length === 0) return null;

  const hasError = steps.some((s) => s.status === 'error');
  const doneCount = steps.filter((s) => s.status === 'done').length;

  const handleDownloadArtifact = (artifact: AssistantTaskArtifactPreview) => {
    const a = document.createElement('a');
    a.href = artifact.dataUrl;
    a.download = `framevault-ai-${artifact.id.slice(-6)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      data-testid="assistant-task-card"
      className="w-full max-w-[95%] rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#141419] overflow-hidden"
    >
      <div className="px-3 py-1.5 border-b border-[#E2E2DF] dark:border-white/[0.07] bg-[#F6F6F4] dark:bg-[#1A1A21] flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[#64646D] dark:text-[#989AA6]">
          Task Automation · {doneCount}/{steps.length} done
        </span>
        <div className="flex items-center gap-1">
          {isRunning && onStop && (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-500/12 hover:bg-red-500/20 text-[10px] font-semibold text-red-600 dark:text-red-400 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Stop</span>
            </button>
          )}
          {!isRunning && hasError && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-500/12 hover:bg-blue-500/20 text-[10px] font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-[#E2E2DF] dark:divide-white/[0.06]">
        {steps.map((step) => (
          <div key={step.id} className="px-3 py-2 space-y-1.5">
            <div className="flex items-start gap-2">
              <div className="mt-0.5 shrink-0">
                {step.status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />
                ) : step.status === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : step.status === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                ) : (
                  <span className="block w-3.5 h-3.5 rounded-full border border-[#C8C8C4] dark:border-white/25" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-medium text-[#111113] dark:text-slate-100 leading-snug">
                  {step.action.label}
                </div>
                {step.detail && (
                  <div className="text-[11px] text-[#64646D] dark:text-[#989AA6] leading-snug">
                    {step.detail}
                  </div>
                )}
                {step.error && (
                  <div className="text-[11px] text-red-600 dark:text-red-400 leading-snug">
                    {step.error}
                  </div>
                )}
              </div>
            </div>

            {step.artifact && (
              <div className="pl-5 space-y-1.5">
                <div className="flex items-start gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={step.artifact.dataUrl}
                    alt={step.artifact.prompt}
                    className="w-20 h-20 rounded-lg object-cover border border-[#E2E2DF] dark:border-white/[0.1] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-[10px] font-mono text-[#64646D] dark:text-[#8E909C]">
                      {step.artifact.width}×{step.artifact.height}
                      {step.artifact.durationMs
                        ? ` · ${(step.artifact.durationMs / 1000).toFixed(1)}s`
                        : ''}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenArtifactStudio?.(step.artifact!, 'editor')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
                      >
                        <Paintbrush2 className="w-2.5 h-2.5" />
                        <span>Editor</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenArtifactStudio?.(step.artifact!, 'gif')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
                      >
                        <Film className="w-2.5 h-2.5" />
                        <span>GIF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenArtifactStudio?.(step.artifact!, 'generate')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
                      >
                        <Wand2 className="w-2.5 h-2.5" />
                        <span>Studio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadArtifact(step.artifact!)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-[10px] font-semibold text-white cursor-pointer"
                      >
                        <Download className="w-2.5 h-2.5" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step.searchHits && (
              <div className="pl-5 space-y-1">
                {step.searchHits.albums.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {step.searchHits.albums.slice(0, 4).map((album) => (
                      <button
                        key={album.id}
                        type="button"
                        onClick={() => onOpenSearchTarget?.('gallery', album.name)}
                        className="px-2 py-0.5 rounded-md border border-blue-500/25 bg-blue-500/8 text-[10px] font-medium text-blue-700 dark:text-blue-300 cursor-pointer"
                      >
                        Album: {album.name} ({album.count})
                      </button>
                    ))}
                  </div>
                )}
                {step.searchHits.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {step.searchHits.tags.slice(0, 5).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onOpenSearchTarget?.('gallery', tag)}
                        className="px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] text-[10px] font-mono text-[#52525B] dark:text-slate-300 cursor-pointer"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step.workflowPlan && (
              <div
                data-testid="assistant-task-workflow-card"
                className="pl-5 space-y-2 pt-0.5"
              >
                <div className="p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-white/[0.03] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#111113] dark:text-slate-100 truncate">
                      <Layers className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">{step.workflowPlan.galleryTitle}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#64646D] dark:text-[#8E909C] tabular-nums shrink-0">
                      {step.workflowPlan.stages.length} stages · {step.workflowPlan.totalTargetImages} imgs
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {step.workflowPlan.stages.slice(0, 4).map((st, sIdx) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 text-[10px] text-[#52525B] dark:text-[#989AA6]"
                      >
                        <span className="truncate">
                          {String(sIdx + 1).padStart(2, '0')} · {st.title}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {st.count} · {st.aspectRatio}
                        </span>
                      </div>
                    ))}
                    {step.workflowPlan.stages.length > 4 && (
                      <div className="text-[10px] font-mono text-[#8E909C]">
                        +{step.workflowPlan.stages.length - 4} more stages
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {onManageWorkflow && (
                    <button
                      type="button"
                      data-testid="task-card-manage-workflow"
                      onClick={() => onManageWorkflow(step.workflowPlan!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.12] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-2.5 h-2.5" />
                      <span>Manage</span>
                    </button>
                  )}
                  {onSaveWorkflow && (
                    <button
                      type="button"
                      data-testid="task-card-save-workflow"
                      onClick={() => onSaveWorkflow(step.workflowPlan!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E2DF] dark:border-white/[0.12] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-2.5 h-2.5" />
                      <span>Save</span>
                    </button>
                  )}
                  {onAutomateWorkflow && (
                    <button
                      type="button"
                      data-testid="task-card-run-workflow"
                      onClick={() => onAutomateWorkflow(step.workflowPlan!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-[10px] font-semibold text-white cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      <span>Automate &amp; Run</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
