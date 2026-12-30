'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Compass,
  Layers,
  Maximize2,
  MessageSquare,
  Minimize2,
  Trash2,
  X,
} from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { UnifiedEditorTool, WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import type { CustomLlmSettings } from '@/utils/assistant/customLlmConfig';
import { useAiSettingsStore } from '@/stores/useAiSettingsStore';
import { fetchOnlineGeminiVisionStatus } from '@/utils/assistant/customLlmClient';
import {
  getAssistantQuickPrompts,
  STUDIO_DIRECTORY_META,
} from '@/utils/assistant/assistantGuideLogic';
import type { ImageGenPromptDraft } from '@/utils/image-gen/promptArchitectLogic';
import type {
  AssistantTaskAction,
  AssistantTaskArtifactPreview,
  AssistantTaskStepResult,
} from '@/utils/assistant/assistantTaskRunner';
import { AssistantWorkflowManager } from '@/components/assistant/AssistantWorkflowManager';
import { AssistantMessageList } from '@/components/assistant/AssistantMessageList';
import { AssistantComposer } from '@/components/assistant/AssistantComposer';
import { ChatLogoIcon } from '@/components/assistant/FormattedMessageText';
import { useAssistantWorkflows } from '@/components/assistant/hooks/useAssistantWorkflows';
import { useAssistantAttachments } from '@/components/assistant/hooks/useAssistantAttachments';
import { useAssistantTaskAndStream } from '@/components/assistant/hooks/useAssistantTaskAndStream';
import { useComfyChatImageGenerator } from '@/hooks/useComfyChatImageGenerator';

export interface AssistantActionExecutionContext {
  attachmentDataUrl?: string;
  signal?: AbortSignal;
}

export interface AssistantActionExecutionOutcome {
  ok: boolean;
  detail?: string;
  error?: string;
  artifact?: AssistantTaskArtifactPreview;
  searchHits?: AssistantTaskStepResult['searchHits'];
}

interface FloatingAssistantProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: WorkspaceTabId;
  extractedCount: number;
  trayCount: number;
  seededImages?: ScrapedImage[];
  onClearSeeded?: () => void;
  seededChatPrompt?: { id: string; text: string; imageDataUrl?: string } | null;
  onClearSeededChatPrompt?: () => void;
  onSendPromptToImageGen?: (draft: ImageGenPromptDraft) => void;
  onNavigateToStudio: (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => void;
  onExecuteAppAction?: (
    action: AssistantTaskAction,
    context?: AssistantActionExecutionContext
  ) => Promise<AssistantActionExecutionOutcome>;
  onRouteArtifact?: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
  onNotify?: (message: string) => void;
}

export const FloatingAssistant: React.FC<FloatingAssistantProps> = ({
  isOpen,
  onOpenChange,
  activeTab,
  extractedCount,
  trayCount,
  seededImages = [],
  onClearSeeded,
  seededChatPrompt = null,
  onClearSeededChatPrompt,
  onSendPromptToImageGen,
  onNavigateToStudio,
  onExecuteAppAction,
  onRouteArtifact,
  onNotify,
}) => {
  const llmSettings: CustomLlmSettings = useAiSettingsStore((s) => s.customLlmSettings);
  const [onlineGeminiReady, setOnlineGeminiReady] = useState<boolean | null>(null);
  const [input, setInput] = useState<string>('');
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [showDirectory, setShowDirectory] = useState<boolean>(false);
  const [assistantView, setAssistantView] = useState<'chat' | 'workflows'>('chat');
  const [automateEnabled, setAutomateEnabled] = useState<boolean>(true);
  const [imageModeEnabled, setImageModeEnabled] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const {
    comfySettings,
    aspectRatio: comfyAspectRatio,
    setAspectRatio: setComfyAspectRatio,
    cancelItem: cancelComfyItem,
    startGeneration: startComfyGeneration,
  } = useComfyChatImageGenerator();

  // Bridges errorMsg setter from task/stream hook into attachments hook
  const setErrorMsgProxyRef = useRef<(msg: string | null) => void>(() => {});
  const setErrorMsgStable = useCallback((msg: string | null) => {
    setErrorMsgProxyRef.current(msg);
  }, []);

  const { attachments, setAttachments, handleAttachFiles, handlePasteFromClipboard } =
    useAssistantAttachments({
      seededImages,
      onClearSeeded,
      seededChatPrompt,
      onClearSeededChatPrompt,
      setInput,
      setErrorMsg: setErrorMsgStable,
      inputRef,
      onNotify,
    });

  const wf = useAssistantWorkflows({
    llmSettings,
    attachments,
    onExecuteAppAction,
    onSendPromptToImageGen,
    onOpenChange,
    onNotify,
  });

  const chat = useAssistantTaskAndStream({
    activeTab,
    extractedCount,
    trayCount,
    llmSettings,
    onlineGeminiReady,
    automateEnabled,
    imageModeEnabled,
    setImageModeEnabled,
    input,
    setInput,
    attachments,
    setAttachments,
    inputRef,
    comfySettings,
    comfyAspectRatio,
    setComfyAspectRatio,
    startComfyGeneration,
    wfReferenceDataUrl: wf.wfReferenceDataUrl,
    setWfBriefPrompt: wf.setWfBriefPrompt,
    setWfConsistencyMode: wf.setWfConsistencyMode,
    setActiveWorkflowPlan: wf.setActiveWorkflowPlan,
    setWfReferenceDataUrl: wf.setWfReferenceDataUrl,
    onExecuteAppAction,
    onRouteArtifact,
  });

  useEffect(() => {
    setErrorMsgProxyRef.current = chat.setErrorMsg;
  }, [chat.setErrorMsg]);

  const studioMeta = STUDIO_DIRECTORY_META[activeTab];
  const quickPrompts = useMemo(() => getAssistantQuickPrompts(activeTab), [activeTab]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void fetchOnlineGeminiVisionStatus().then((res) => {
      if (!cancelled) setOnlineGeminiReady(res.configured);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, llmSettings.provider]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (scrollRef.current && assistantView === 'chat') {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chat.messages, chat.streamingText, isOpen, assistantView]);

  const handleStudioJump = useCallback(
    (tab: WorkspaceTabId, editorTool?: UnifiedEditorTool) => {
      onNavigateToStudio(tab, editorTool);
      setShowDirectory(false);
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        onOpenChange(false);
      }
    },
    [onNavigateToStudio, onOpenChange]
  );

  return (
    <>
      {!isOpen && (
        <motion.button
          type="button"
          data-testid="floating-assistant-trigger"
          aria-label="Open chat assistant"
          title="Chat & App Guide"
          aria-expanded={false}
          onClick={() => onOpenChange(true)}
          initial={{ opacity: 0, y: 10, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={{ y: -2, scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-[calc(4.65rem+env(safe-area-inset-bottom,0px))] right-4 md:bottom-5 md:right-5 z-[46] w-12 h-12 rounded-full bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 text-white border border-black/15 dark:border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_30px_-8px_rgba(17,17,19,0.42)] dark:shadow-[0_14px_32px_-8px_rgba(0,0,0,0.65)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F6F4] dark:focus-visible:ring-offset-[#09090B]"
        >
          <ChatLogoIcon className="w-[22px] h-[22px]" />
          {attachments.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-[#111113] dark:bg-[#111114] dark:text-white border border-blue-500 text-[10px] font-mono tabular-nums font-bold flex items-center justify-center shadow-sm">
              {attachments.length}
            </span>
          )}
        </motion.button>
      )}

      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="floating-assistant-scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => onOpenChange(false)}
            className="fixed inset-0 z-[47] bg-black/45 dark:bg-black/65 backdrop-blur-[3px] sm:hidden"
          />
        )}
        {isOpen && (
          <motion.section
            key="floating-assistant-panel"
            role="dialog"
            aria-modal="false"
            aria-label="FrameVault Chat Assistant"
            data-testid="floating-assistant-panel"
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed inset-0 pt-safe pb-safe sm:pt-0 sm:pb-0 sm:inset-auto sm:bottom-5 sm:right-5 ${
              isExpanded ? 'sm:w-[540px]' : 'sm:w-[404px]'
            } sm:h-[576px] sm:max-h-[82vh] z-[48] bg-white/[0.97] dark:bg-[#131317]/[0.97] backdrop-blur-2xl sm:border sm:border-[#E2E2DF] sm:dark:border-white/[0.12] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_28px_72px_-12px_rgba(0,0,0,0.8)] rounded-none sm:rounded-2xl flex flex-col overflow-hidden`}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2 bg-[#F6F6F4]/85 dark:bg-[#18181D]/85">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <ChatLogoIcon className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-bold text-[#111113] dark:text-white leading-tight truncate">
                    Chat &amp; Guide
                  </div>
                  <div className="text-[11px] text-[#64646D] dark:text-[#8E909C] truncate">
                    In {studioMeta.name}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDirectory((prev) => !prev)}
                  aria-pressed={showDirectory}
                  title="Browse all FrameVault studios"
                  className={`h-7 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    showDirectory
                      ? 'bg-blue-600 text-white'
                      : 'text-[#52525B] dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Guide</span>
                </button>

                {chat.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      chat.setMessages([]);
                      chat.setErrorMsg(null);
                    }}
                    aria-label="Clear assistant conversation"
                    title="Clear conversation"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E909C] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  aria-label={isExpanded ? 'Compact assistant width' : 'Expand assistant width'}
                  className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  {isExpanded ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close AI Assistant"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Chat | Workflows View Switcher */}
            <div className="px-3.5 py-2 border-b border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/60 dark:bg-[#141418]/80">
              <div
                role="tablist"
                aria-label="Assistant Workspace View"
                className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#EEEEEC] dark:bg-[#0D0D10] border border-[#E2E2DF] dark:border-white/[0.08]"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="assistant-tab-chat"
                  aria-selected={assistantView === 'chat'}
                  onClick={() => setAssistantView('chat')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    assistantView === 'chat'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-slate-200'
                  }`}
                >
                  <MessageSquare className="w-3 h-3 shrink-0" />
                  <span>Chat</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="assistant-tab-workflows"
                  aria-selected={assistantView === 'workflows'}
                  onClick={() => setAssistantView('workflows')}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    assistantView === 'workflows'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Workflows</span>
                  {(wf.activeWorkflowPlan || wf.savedWorkflows.length > 0) && (
                    <span className="font-mono text-[9.5px] opacity-75 tabular-nums">
                      (
                      {wf.activeWorkflowPlan
                        ? `${wf.activeWorkflowPlan.totalTargetImages}`
                        : wf.savedWorkflows.length}
                      )
                    </span>
                  )}
                </button>
              </div>
            </div>

            {showDirectory && (
              <div className="p-3 border-b border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#0C0C0F] max-h-56 overflow-y-auto space-y-1.5">
                <div className="text-[11px] font-medium text-[#64646D] dark:text-[#8E909C] px-1">
                  Jump to any studio
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(STUDIO_DIRECTORY_META) as WorkspaceTabId[]).map((tabId) => {
                    const meta = STUDIO_DIRECTORY_META[tabId];
                    const isHere = tabId === activeTab;
                    return (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => handleStudioJump(tabId)}
                        className={`p-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isHere
                            ? 'border-blue-500 bg-blue-500/10 text-[#111113] dark:text-white'
                            : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#17171C] hover:border-[#C8C8C4] dark:hover:border-white/20 text-[#111113] dark:text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{meta.name}</div>
                          <div className="text-[11px] text-[#64646D] dark:text-[#8E909C] truncate">
                            {meta.summary}
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#8E909C] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {assistantView === 'workflows' ? (
              <AssistantWorkflowManager
                briefPrompt={wf.wfBriefPrompt}
                onBriefPromptChange={wf.setWfBriefPrompt}
                consistencyMode={wf.wfConsistencyMode}
                onConsistencyModeChange={wf.handleConsistencyModeChange}
                referenceDataUrl={wf.wfReferenceDataUrl}
                onReferenceDataUrlChange={wf.setWfReferenceDataUrl}
                attachedChatImageUrl={attachments[0]?.dataUrl}
                activePlan={wf.activeWorkflowPlan}
                savedWorkflows={wf.savedWorkflows}
                isPlanning={wf.isPlanningWorkflow}
                planningStatus={wf.wfPlanningStatus}
                planError={wf.wfPlanError}
                isAutomating={wf.isDispatchingWorkflow}
                onCompileBrief={() => void wf.handleCompileWorkflowBrief()}
                onApplyTemplate={wf.handleApplyWorkflowTemplate}
                onUpdatePlanTitle={wf.handleUpdatePlanTitle}
                onUpdateStage={wf.handleUpdateStage}
                onAddStage={wf.handleAddStage}
                onRemoveStage={wf.handleRemoveStage}
                onSaveWorkflow={(name) => wf.handleSaveWorkflowEntry(name)}
                onLoadSavedWorkflow={wf.handleLoadSavedWorkflow}
                onDeleteSavedWorkflow={wf.handleDeleteSavedWorkflowEntry}
                onDispatchWorkflow={(autoStart, overridePlan, overrideRef) =>
                  void wf.handleDispatchWorkflowPlan(autoStart, overridePlan, overrideRef)
                }
                onClearPlan={wf.handleClearWorkflowPlan}
              />
            ) : (
              <>
                <AssistantMessageList
                  scrollRef={scrollRef}
                  activeTab={activeTab}
                  messages={chat.messages}
                  quickPrompts={quickPrompts}
                  isStreaming={chat.isStreaming}
                  streamingText={chat.streamingText}
                  statusLine={chat.statusLine}
                  errorMsg={chat.errorMsg}
                  hasExecuteAppAction={Boolean(onExecuteAppAction)}
                  onSend={(override) => void chat.handleSend(override)}
                  onOpenWorkflows={() => setAssistantView('workflows')}
                  onSendPromptToImageGen={onSendPromptToImageGen}
                  onRouteArtifact={onRouteArtifact}
                  onOpenChange={onOpenChange}
                  onStudioJump={handleStudioJump}
                  onCancelComfyItem={cancelComfyItem}
                  onRetryImage={chat.handleRetryImage}
                  onRegenerateImage={chat.handleRegenerateImage}
                  onEditGeneratedImage={chat.handleEditGeneratedImage}
                  onOpenComfySettings={() => handleStudioJump('settings')}
                  onStopTask={() => chat.taskAbortRef.current?.abort()}
                  onRetryTaskMessage={chat.handleRetryTaskMessage}
                  onManageWorkflow={(plan) => {
                    wf.setActiveWorkflowPlan(plan);
                    wf.setWfBriefPrompt(plan.briefPrompt);
                    wf.setWfConsistencyMode(plan.consistencyMode);
                    setAssistantView('workflows');
                  }}
                  onSaveWorkflow={(name, plan) => wf.handleSaveWorkflowEntry(name, plan)}
                  onAutomateWorkflow={(plan) => void wf.handleDispatchWorkflowPlan(true, plan)}
                />
                <AssistantComposer
                  llmSettings={llmSettings}
                  input={input}
                  setInput={setInput}
                  inputRef={inputRef}
                  fileInputRef={fileInputRef}
                  attachments={attachments}
                  onRemoveAttachment={(id) =>
                    setAttachments((prev) => prev.filter((item) => item.id !== id))
                  }
                  onAttachFiles={(files) => void handleAttachFiles(files)}
                  onPasteFromClipboard={() => void handlePasteFromClipboard()}
                  isStreaming={chat.isStreaming}
                  onStopStreaming={() => chat.abortRef.current?.abort()}
                  onSend={() => void chat.handleSend()}
                  imageModeEnabled={imageModeEnabled}
                  onToggleImageMode={() => setImageModeEnabled((v) => !v)}
                  automateEnabled={automateEnabled}
                  onToggleAutomate={() => setAutomateEnabled((prev) => !prev)}
                  hasExecuteAppAction={Boolean(onExecuteAppAction)}
                  onOpenSettings={() => handleStudioJump('settings')}
                  onOpenStudio={() => handleStudioJump('generate')}
                  imageGenSettings={comfySettings}
                  comfyAspectRatio={comfyAspectRatio}
                  onComfyAspectRatioChange={setComfyAspectRatio}
                />
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
};
