'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Layers,
  Loader2,
  Wand2,
  Zap,
} from 'lucide-react';
import type { UnifiedEditorTool, WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import {
  STUDIO_DIRECTORY_META,
  suggestAssistantActions,
  type AssistantQuickPrompt,
} from '@/utils/assistant/assistantGuideLogic';
import {
  extractImagePromptFromChatMessage,
  type ImageGenPromptDraft,
} from '@/utils/image-gen/promptArchitectLogic';
import type { AssistantTaskArtifactPreview } from '@/utils/assistant/assistantTaskRunner';
import type { ChatGeneratedImageItem } from '@/utils/assistant/chatImageGenLogic';
import type { AiGalleryWorkflowPlan } from '@/utils/image-gen/aiWorkflowPlanner';
import { AssistantTaskCard } from '@/components/assistant/AssistantTaskCard';
import { ChatGeneratedImageCard } from '@/components/assistant/ChatGeneratedImageCard';
import { FormattedMessageText } from '@/components/assistant/FormattedMessageText';
import type { AssistantDisplayMessage } from '@/components/assistant/assistantChatUtils';

interface AssistantMessageListProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  activeTab: WorkspaceTabId;
  messages: AssistantDisplayMessage[];
  quickPrompts: AssistantQuickPrompt[];
  isStreaming: boolean;
  streamingText: string;
  statusLine: string;
  errorMsg: string | null;
  hasExecuteAppAction: boolean;
  onSend: (overridePrompt?: string) => void;
  onOpenWorkflows: () => void;
  onSendPromptToImageGen?: (draft: ImageGenPromptDraft) => void;
  onRouteArtifact?: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
  onOpenChange: (open: boolean) => void;
  onStudioJump: (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => void;
  onCancelComfyItem: (itemId: string) => void;
  onRetryImage: (msgId: string, item: ChatGeneratedImageItem) => void;
  onRegenerateImage: (msgId: string, item: ChatGeneratedImageItem) => void;
  onEditGeneratedImage: (item: ChatGeneratedImageItem) => void;
  onOpenComfySettings: () => void;
  onStopTask: () => void;
  onRetryTaskMessage: (msg: AssistantDisplayMessage) => void;
  onManageWorkflow: (plan: AiGalleryWorkflowPlan) => void;
  onSaveWorkflow: (name: string, plan: AiGalleryWorkflowPlan) => void;
  onAutomateWorkflow: (plan: AiGalleryWorkflowPlan) => void;
}

export const AssistantMessageList: React.FC<AssistantMessageListProps> = ({
  scrollRef,
  activeTab,
  messages,
  quickPrompts,
  isStreaming,
  streamingText,
  statusLine,
  errorMsg,
  hasExecuteAppAction,
  onSend,
  onOpenWorkflows,
  onSendPromptToImageGen,
  onRouteArtifact,
  onOpenChange,
  onStudioJump,
  onCancelComfyItem,
  onRetryImage,
  onRegenerateImage,
  onEditGeneratedImage,
  onOpenComfySettings,
  onStopTask,
  onRetryTaskMessage,
  onManageWorkflow,
  onSaveWorkflow,
  onAutomateWorkflow,
}) => {
  const studioMeta = STUDIO_DIRECTORY_META[activeTab];

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3.5">
      {messages.length === 0 ? (
        <div className="space-y-4 py-1">
          <div className="p-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
            <div className="text-xs font-semibold text-[#111113] dark:text-white">
              Draft here &rarr; tweak &amp; run in AI Gen &amp; Edit
            </div>
            <p className="text-xs text-[#64646D] dark:text-[#989AA6] leading-relaxed">
              Brainstorm prompts, plan multi-shot workflows, or run quick actions from{' '}
              <strong className="text-[#111113] dark:text-slate-200">{studioMeta.name}</strong> —
              then fine-tune styles, resolution, and seeds in the studio.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[#64646D] dark:text-[#8E909C] px-0.5">
              Try an automated task or question
            </div>
            <div className="space-y-1.5">
              {hasExecuteAppAction && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onSend(
                        'Generate a 16:9 cinematic image of a cozy lantern-lit cabin in snow and open it in Photo Editor'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-blue-500/35 bg-blue-500/8 hover:bg-blue-500/14 text-left text-xs font-medium text-[#111113] dark:text-slate-100 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">Generate image &amp; open in Editor</span>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenWorkflows}
                    className="w-full px-3 py-2 rounded-xl border border-blue-500/25 bg-blue-500/5 hover:bg-blue-500/12 text-left text-xs font-medium text-[#111113] dark:text-slate-100 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">Open Brief Planner &amp; Workflows</span>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSend(
                        'Generate 4 editorial photos of matte ceramic coffee cups in warm morning light'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-blue-500/25 bg-blue-500/5 hover:bg-blue-500/12 text-left text-xs font-medium text-[#111113] dark:text-slate-100 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate">Run 4-shot AI workflow</span>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  </button>
                </>
              )}
              {quickPrompts.map((qp) => (
                <button
                  key={qp.id}
                  type="button"
                  onClick={() => onSend(qp.prompt)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#17171C] hover:border-blue-500/45 text-left text-xs font-medium text-[#111113] dark:text-slate-200 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">{qp.label}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isTaskAuto = msg.sourceLabel === 'Task Automation';
          const isComfyGenMsg = Boolean(msg.generatedImages && msg.generatedImages.length > 0);
          const canSendToImageGen =
            !isUser &&
            !isTaskAuto &&
            !isComfyGenMsg &&
            msg.sourceLabel !== 'App Guide' &&
            Boolean(onSendPromptToImageGen);
          const navActions =
            !isUser && !isTaskAuto
              ? suggestAssistantActions(`${msg.userPromptContext || ''} ${msg.text}`, activeTab).filter(
                  (act) => !(canSendToImageGen && act.tab === 'generate')
                )
              : [];

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1.5`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                  isUser
                    ? 'bg-[#111113] dark:bg-blue-600 text-white'
                    : 'bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-slate-100'
                }`}
              >
                {msg.images && msg.images.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {msg.images.map((att) => (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        key={att.id}
                        src={att.dataUrl}
                        alt={att.filename}
                        className="w-16 h-16 rounded-lg object-cover border border-white/20"
                      />
                    ))}
                  </div>
                )}
                <FormattedMessageText text={msg.text} />
                {!isUser && msg.sourceLabel && (
                  <div className="mt-1.5 pt-1 border-t border-black/5 dark:border-white/[0.06] text-[10px] font-mono text-[#8E909C] dark:text-[#6C6E79]">
                    {msg.sourceLabel}
                  </div>
                )}
              </div>

              {msg.generatedImages && msg.generatedImages.length > 0 && (
                <div className="space-y-2 w-full">
                  {msg.generatedImages.map((imgItem) => (
                    <ChatGeneratedImageCard
                      key={imgItem.id}
                      item={imgItem}
                      compact
                      onCancel={onCancelComfyItem}
                      onRetry={(it) => onRetryImage(msg.id, it)}
                      onRegenerate={(it) => onRegenerateImage(msg.id, it)}
                      onEdit={onEditGeneratedImage}
                      onOpenSettings={onOpenComfySettings}
                      onOpenArtifactStudio={(artifact, target) => {
                        onRouteArtifact?.(artifact, target);
                        if (typeof window !== 'undefined' && window.innerWidth < 640) {
                          onOpenChange(false);
                        }
                      }}
                    />
                  ))}
                </div>
              )}

              {msg.taskSteps && msg.taskSteps.length > 0 && (
                <AssistantTaskCard
                  steps={msg.taskSteps}
                  isRunning={msg.taskRunning}
                  onStop={onStopTask}
                  onRetry={() => onRetryTaskMessage(msg)}
                  onOpenArtifactStudio={(artifact, target) => {
                    onRouteArtifact?.(artifact, target);
                    if (typeof window !== 'undefined' && window.innerWidth < 640) {
                      onOpenChange(false);
                    }
                  }}
                  onOpenSearchTarget={(tab) => onStudioJump(tab)}
                  onManageWorkflow={onManageWorkflow}
                  onSaveWorkflow={(plan) => onSaveWorkflow(plan.galleryTitle, plan)}
                  onAutomateWorkflow={onAutomateWorkflow}
                />
              )}

              {(canSendToImageGen || navActions.length > 0) && (
                <div className="flex flex-wrap gap-1.5 max-w-[92%]">
                  {canSendToImageGen && onSendPromptToImageGen && (
                    <button
                      type="button"
                      data-testid="chat-use-in-image-gen-btn"
                      onClick={() => {
                        const extracted = extractImagePromptFromChatMessage(msg.text);
                        onSendPromptToImageGen({
                          id: `chat-draft-${Date.now()}`,
                          prompt: extracted.prompt,
                          negativePrompt: extracted.negativePrompt || undefined,
                          styleIds: extracted.styleIds,
                          intensity: extracted.intensity,
                          aspectRatio: extracted.aspectRatio,
                          initImageDataUrl: msg.sourceAttachmentDataUrl,
                          mode: msg.sourceAttachmentDataUrl ? 'img2img' : 'txt2img',
                          rationale: extracted.rationale,
                          sourceLabel: msg.sourceLabel || 'Chat & Guide',
                        });
                        if (typeof window !== 'undefined' && window.innerWidth < 640) {
                          onOpenChange(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-[11px] font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Wand2 className="w-3 h-3 shrink-0" />
                      <span>Send to AI Gen &amp; Edit</span>
                    </button>
                  )}
                  {navActions.slice(0, 2).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onStudioJump(act.tab, act.editorTool)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-500/25 bg-blue-500/8 hover:bg-blue-500/15 text-[11px] font-semibold text-blue-600 dark:text-blue-400 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{act.label}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      {isStreaming && (
        <div className="flex flex-col items-start">
          <div className="max-w-[92%] rounded-2xl px-3.5 py-2.5 bg-[#F6F6F4] dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-slate-100">
            {streamingText ? (
              <FormattedMessageText text={streamingText} />
            ) : (
              <div className="flex items-center gap-2 text-xs text-[#64646D] dark:text-[#8E909C]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                <span>{statusLine || 'Thinking...'}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 p-2.5 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
