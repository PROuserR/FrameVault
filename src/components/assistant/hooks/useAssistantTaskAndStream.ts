'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import type { GemmaChatTurn, GemmaImageAttachment } from '@/utils/assistant/gemmaCaptionLogic';
import {
  CustomLlmSettings,
  DEFAULT_ONLINE_GEMINI_VISION_MODEL,
  getActiveEngineDisplayName,
  isOnlineLlmProvider,
  usesCustomEndpointLlm,
} from '@/utils/assistant/customLlmConfig';
import {
  fetchOnlineGeminiVisionStatus,
  runCustomLlmChatTurn,
} from '@/utils/assistant/customLlmClient';
import {
  answerAppGuideOffline,
  buildAssistantSystemPrompt,
} from '@/utils/assistant/assistantGuideLogic';
import {
  extractAssistantTaskPlanFromText,
  parseOfflineAutomationCommand,
  type AssistantTaskAction,
  type AssistantTaskArtifactPreview,
  type AssistantTaskStepResult,
} from '@/utils/assistant/assistantTaskRunner';
import {
  buildChatImageArtifactPreview,
  getComfyChatModeLabel,
  parseChatImageCommand,
  stripSlashImagePrefix,
  type ChatGeneratedImageItem,
  type ChatImageCommand,
} from '@/utils/assistant/chatImageGenLogic';
import type { ImageGenEndpointSettings } from '@/utils/image-gen/localImageGenConfig';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';
import {
  type AiGalleryWorkflowPlan,
  type AiWorkflowConsistencyMode,
  planGalleryWorkflowWithLlm,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  type AssistantDisplayMessage,
  consumeNdjsonStream,
} from '@/components/assistant/assistantChatUtils';
import type {
  AssistantActionExecutionContext,
  AssistantActionExecutionOutcome,
} from '@/components/assistant/FloatingAssistant';

interface UseAssistantTaskAndStreamOptions {
  activeTab: WorkspaceTabId;
  extractedCount: number;
  trayCount: number;
  llmSettings: CustomLlmSettings;
  onlineGeminiReady: boolean | null;
  automateEnabled: boolean;
  imageModeEnabled: boolean;
  setImageModeEnabled: (enabled: boolean) => void;
  input: string;
  setInput: (value: string) => void;
  attachments: GemmaImageAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<GemmaImageAttachment[]>>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  comfySettings: ImageGenEndpointSettings;
  comfyAspectRatio: PromptAspectRatio;
  setComfyAspectRatio: (ratio: PromptAspectRatio) => void;
  startComfyGeneration: (options: {
    itemId: string;
    command: ChatImageCommand;
    referenceDataUrl?: string;
    onUpdate: (patch: Partial<ChatGeneratedImageItem>) => void;
  }) => Promise<ChatGeneratedImageItem | null>;
  wfReferenceDataUrl: string;
  setWfBriefPrompt: (value: string) => void;
  setWfConsistencyMode: (mode: AiWorkflowConsistencyMode) => void;
  setActiveWorkflowPlan: (plan: AiGalleryWorkflowPlan | null) => void;
  setWfReferenceDataUrl: (url: string) => void;
  onExecuteAppAction?: (
    action: AssistantTaskAction,
    context?: AssistantActionExecutionContext
  ) => Promise<AssistantActionExecutionOutcome>;
  onRouteArtifact?: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
}

export function useAssistantTaskAndStream({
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
  wfReferenceDataUrl,
  setWfBriefPrompt,
  setWfConsistencyMode,
  setActiveWorkflowPlan,
  setWfReferenceDataUrl,
  onExecuteAppAction,
  onRouteArtifact,
}: UseAssistantTaskAndStreamOptions) {
  const [messages, setMessages] = useState<AssistantDisplayMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [statusLine, setStatusLine] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const taskAbortRef = useRef<AbortController | null>(null);

  const lastGeneratedImage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const list = messages[i].generatedImages;
      if (!list) continue;
      for (let j = list.length - 1; j >= 0; j--) {
        if (list[j].status === 'done' && list[j].dataUrl) return list[j];
      }
    }
    return null;
  }, [messages]);

  const updateGeneratedImageOnMessage = useCallback(
    (messageId: string, itemId: string, patch: Partial<ChatGeneratedImageItem>) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const existing = m.generatedImages || [];
          const found = existing.some((it) => it.id === itemId);
          const next = found
            ? existing.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
            : [...existing, patch as ChatGeneratedImageItem];
          return { ...m, generatedImages: next };
        })
      );
    },
    []
  );

  const runInlineComfyImage = useCallback(
    async (options: {
      messageId: string;
      itemId: string;
      command: ChatImageCommand;
      referenceDataUrl?: string;
    }) => {
      const completed = await startComfyGeneration({
        itemId: options.itemId,
        command: options.command,
        referenceDataUrl: options.referenceDataUrl,
        onUpdate: (patch) =>
          updateGeneratedImageOnMessage(options.messageId, options.itemId, patch),
      });
      if (completed && options.command.followUp !== 'stay' && onRouteArtifact) {
        const preview = buildChatImageArtifactPreview(completed);
        if (preview) {
          const target =
            options.command.followUp === 'gif'
              ? 'gif'
              : options.command.followUp === 'tray' || options.command.followUp === 'classifier'
                ? 'generate'
                : 'editor';
          onRouteArtifact(preview, target);
        }
      }
      return completed;
    },
    [startComfyGeneration, updateGeneratedImageOnMessage, onRouteArtifact]
  );

  const handleRegenerateImage = useCallback(
    (msgId: string, item: ChatGeneratedImageItem) => {
      const newItemId = `chat-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cmd: ChatImageCommand = {
        kind: item.mode === 'img2img' ? 'edit' : 'regenerate',
        prompt: item.rawPrompt || item.prompt,
        negativePrompt: item.negativePrompt,
        aspectRatio: item.aspectRatio,
        styleIds: item.styleIds || [],
        intensity: 'balanced',
        mode: item.mode,
        useReference: item.referenceDataUrl ? 'attachment' : 'none',
        followUp: 'stay',
      };
      void runInlineComfyImage({
        messageId: msgId,
        itemId: newItemId,
        command: cmd,
        referenceDataUrl: item.referenceDataUrl,
      });
    },
    [runInlineComfyImage]
  );

  const handleRetryImage = useCallback(
    (msgId: string, item: ChatGeneratedImageItem) => {
      const cmd: ChatImageCommand = {
        kind: item.mode === 'img2img' ? 'edit' : 'generate',
        prompt: item.rawPrompt || item.prompt,
        negativePrompt: item.negativePrompt,
        aspectRatio: item.aspectRatio,
        styleIds: item.styleIds || [],
        intensity: 'balanced',
        mode: item.mode,
        useReference: item.referenceDataUrl ? 'attachment' : 'none',
        followUp: item.followUp || 'stay',
      };
      void runInlineComfyImage({
        messageId: msgId,
        itemId: item.id,
        command: cmd,
        referenceDataUrl: item.referenceDataUrl,
      });
    },
    [runInlineComfyImage]
  );

  const handleEditGeneratedImage = useCallback(
    (item: ChatGeneratedImageItem) => {
      if (!item.dataUrl) return;
      setAttachments([
        {
          id: `edit-ref-${Date.now()}`,
          filename: 'generated-ref.png',
          dataUrl: item.dataUrl,
        },
      ]);
      setComfyAspectRatio(item.aspectRatio);
      setImageModeEnabled(true);
      setInput('');
      setErrorMsg(null);
      setTimeout(() => inputRef.current?.focus(), 60);
    },
    [setAttachments, setComfyAspectRatio, setImageModeEnabled, setInput, inputRef]
  );

  const executeTaskPlan = useCallback(
    async (messageId: string, actions: AssistantTaskAction[], attachmentDataUrl?: string) => {
      if (!onExecuteAppAction || actions.length === 0) return;
      const initialSteps: AssistantTaskStepResult[] = actions.map((action, idx) => ({
        id: `${messageId}-step-${idx}`,
        action,
        status: 'pending',
      }));

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, taskSteps: initialSteps, taskRunning: true } : m
        )
      );

      const controller = new AbortController();
      taskAbortRef.current = controller;

      for (let i = 0; i < initialSteps.length; i++) {
        if (controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    taskRunning: false,
                    taskSteps: (m.taskSteps || []).map((s, idx) =>
                      idx >= i && s.status === 'pending'
                        ? { ...s, status: 'skipped', detail: 'Stopped by user' }
                        : s
                    ),
                  }
                : m
            )
          );
          break;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  taskSteps: (m.taskSteps || []).map((s, idx) =>
                    idx === i ? { ...s, status: 'running', error: undefined } : s
                  ),
                }
              : m
          )
        );

        let stepAction = initialSteps[i].action;
        let stepCompiledWorkflow: AiGalleryWorkflowPlan | undefined;
        try {
          if (stepAction.type === 'generate_workflow') {
            stepCompiledWorkflow =
              stepAction.workflowPlan ||
              (await planGalleryWorkflowWithLlm(llmSettings, stepAction.brief, {
                hasReferenceImage: Boolean(attachmentDataUrl),
                consistencyMode: attachmentDataUrl ? 'reference-edit' : undefined,
                signal: controller.signal,
              }));
            setWfBriefPrompt(stepCompiledWorkflow.briefPrompt || stepAction.brief);
            setWfConsistencyMode(stepCompiledWorkflow.consistencyMode);
            setActiveWorkflowPlan(stepCompiledWorkflow);
            if (attachmentDataUrl && !wfReferenceDataUrl) {
              setWfReferenceDataUrl(attachmentDataUrl);
            }
            stepAction = {
              ...stepAction,
              workflowPlan: stepCompiledWorkflow,
            };
          }

          const outcome: AssistantActionExecutionOutcome =
            stepAction.type === 'generate_workflow' &&
            stepAction.autoStart === false &&
            stepCompiledWorkflow
              ? {
                  ok: true,
                  detail: `Planned ${stepCompiledWorkflow.totalTargetImages} images across ${stepCompiledWorkflow.stages.length} stages — manage, save, or run below`,
                }
              : await onExecuteAppAction(stepAction, {
                  attachmentDataUrl,
                  signal: controller.signal,
                });

          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    taskSteps: (m.taskSteps || []).map((s, idx) =>
                      idx === i
                        ? {
                            ...s,
                            action: stepAction,
                            status: outcome.ok ? 'done' : 'error',
                            detail: outcome.detail,
                            error: outcome.error,
                            artifact: outcome.artifact,
                            workflowPlan: stepCompiledWorkflow,
                            searchHits: outcome.searchHits,
                          }
                        : s
                    ),
                  }
                : m
            )
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Task step failed.';
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    taskSteps: (m.taskSteps || []).map((s, idx) =>
                      idx === i
                        ? {
                            ...s,
                            status: 'error',
                            error: message,
                            ...(stepCompiledWorkflow ? { workflowPlan: stepCompiledWorkflow } : {}),
                          }
                        : s
                    ),
                  }
                : m
            )
          );
        }
      }

      if (taskAbortRef.current === controller) {
        taskAbortRef.current = null;
      }
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, taskRunning: false } : m))
      );
    },
    [
      onExecuteAppAction,
      llmSettings,
      wfReferenceDataUrl,
      setWfBriefPrompt,
      setWfConsistencyMode,
      setActiveWorkflowPlan,
      setWfReferenceDataUrl,
    ]
  );

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      if (isStreaming) return;
      const rawText = (overridePrompt ?? input).trim();
      if (!rawText && attachments.length === 0) return;

      const outgoingImages = [...attachments];
      const userText =
        rawText ||
        (outgoingImages.length === 1
          ? 'Analyze this image and suggest useful next tools.'
          : `Compare these ${outgoingImages.length} images.`);

      const userTurn: AssistantDisplayMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        text: userText,
        images: outgoingImages.length > 0 ? outgoingImages : undefined,
      };

      const prevHistory: GemmaChatTurn[] = messages.map((m) => ({
        role: m.role,
        text: m.text,
        images: m.images,
      }));

      setMessages((prev) => [...prev, userTurn]);
      if (overridePrompt === undefined) setInput('');
      setAttachments([]);
      setErrorMsg(null);
      setStreamingText('');

      const appCtx = { activeTab, extractedCount, trayCount };
      const slashCmd = stripSlashImagePrefix(userText);
      const imageCmd =
        slashCmd.matched || imageModeEnabled || automateEnabled
          ? parseChatImageCommand(userText, {
              forceImageMode: imageModeEnabled,
              hasAttachment: outgoingImages.length > 0,
              hasPreviousGeneratedImage: Boolean(lastGeneratedImage),
              lastGeneratedPrompt: lastGeneratedImage?.rawPrompt || lastGeneratedImage?.prompt,
              lastGeneratedAspectRatio: lastGeneratedImage?.aspectRatio,
              defaultAspectRatio: comfyAspectRatio,
            })
          : null;

      if (imageCmd) {
        const assistantId = `msg-${Date.now()}-a`;
        const itemId = `chat-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const refDataUrl =
          imageCmd.useReference === 'attachment'
            ? outgoingImages[0]?.dataUrl
            : imageCmd.useReference === 'last-generated'
              ? lastGeneratedImage?.dataUrl
              : undefined;

        const leadText =
          imageCmd.kind === 'edit'
            ? `Editing with **ComfyUI** (${imageCmd.aspectRatio}) — *${imageCmd.prompt.slice(0, 110)}${imageCmd.prompt.length > 110 ? '…' : ''}*`
            : imageCmd.kind === 'regenerate'
              ? `Generating a new variation with **ComfyUI** (${imageCmd.aspectRatio}):`
              : `Generating via **ComfyUI** (${imageCmd.aspectRatio}) — *${imageCmd.prompt.slice(0, 110)}${imageCmd.prompt.length > 110 ? '…' : ''}*`;

        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: leadText,
            sourceLabel: `ComfyUI · ${getComfyChatModeLabel(comfySettings)}`,
            userPromptContext: userText,
            sourceAttachmentDataUrl: refDataUrl,
            generatedImages: [],
          },
        ]);
        void runInlineComfyImage({
          messageId: assistantId,
          itemId,
          command: imageCmd,
          referenceDataUrl: refDataUrl,
        });
        return;
      }

      const offlinePlan =
        automateEnabled && onExecuteAppAction
          ? parseOfflineAutomationCommand(userText, { hasAttachment: outgoingImages.length > 0 })
          : null;

      if (offlinePlan && offlinePlan.actions.length > 0) {
        const assistantId = `msg-${Date.now()}-a`;
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            text: offlinePlan.reply,
            sourceLabel: 'Task Automation',
            userPromptContext: userText,
            sourceAttachmentDataUrl: outgoingImages[0]?.dataUrl,
          },
        ]);
        void executeTaskPlan(assistantId, offlinePlan.actions, outgoingImages[0]?.dataUrl);
        return;
      }

      const offlineGuide =
        outgoingImages.length === 0 ? answerAppGuideOffline(userText, appCtx) : null;

      const shouldUseOfflineFirst =
        Boolean(offlineGuide) &&
        ((isOnlineLlmProvider(llmSettings.provider) && onlineGeminiReady === false) ||
          llmSettings.provider === 'builtin');

      if (shouldUseOfflineFirst && offlineGuide) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now()}-a`,
            role: 'assistant',
            text: offlineGuide.reply,
            sourceLabel: 'App Guide',
            userPromptContext: userText,
          },
        ]);
        return;
      }

      const systemContextPrompt = [
        buildAssistantSystemPrompt(appCtx),
        llmSettings.systemPrompt.trim(),
      ]
        .filter(Boolean)
        .join('\n\n');

      setStatusLine(
        llmSettings.provider === 'builtin'
          ? 'Connecting to Gemma 4...'
          : `Asking ${getActiveEngineDisplayName(llmSettings)}...`
      );
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      let assembled = '';
      let usedSourceLabel = getActiveEngineDisplayName(llmSettings);

      const streamOnlineGemini = async (modelOverride?: string) => {
        const resp = await fetch('/api/ai/gemini/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'chat',
            model: modelOverride || llmSettings.model,
            history: prevHistory,
            userText,
            userImages: outgoingImages,
            systemPrompt: systemContextPrompt,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) {
          const errPayload = await resp.json().catch(() => ({}));
          throw new Error(errPayload?.error || `HTTP ${resp.status}`);
        }
        await consumeNdjsonStream(resp, (ev) => {
          if (ev.type === 'status' && typeof ev.message === 'string') {
            setStatusLine(ev.message);
          } else if (ev.type === 'delta' && typeof ev.text === 'string') {
            setStatusLine('');
            assembled += ev.text;
            setStreamingText(assembled);
          } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
            assembled = ev.reply;
          } else if (ev.type === 'error') {
            throw new Error(
              typeof ev.error === 'string' ? ev.error : 'Online Gemini request failed'
            );
          }
        });
      };

      try {
        if (isOnlineLlmProvider(llmSettings.provider)) {
          await streamOnlineGemini();
        } else if (usesCustomEndpointLlm(llmSettings.provider)) {
          const effectiveSettings: CustomLlmSettings = {
            ...llmSettings,
            systemPrompt: systemContextPrompt,
          };
          const res = await runCustomLlmChatTurn(effectiveSettings, {
            history: prevHistory,
            userText,
            userImages: outgoingImages,
            signal: controller.signal,
            onDelta: (delta) => {
              setStatusLine('');
              assembled += delta;
              setStreamingText(assembled);
            },
          });
          if (res.reply.trim()) {
            assembled = res.reply;
          }
        } else {
          try {
            const resp = await fetch('/api/ai/gemma/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                history: prevHistory,
                userText,
                userImages: outgoingImages,
              }),
              signal: controller.signal,
            });
            if (!resp.ok) {
              const errPayload = await resp.json().catch(() => ({}));
              throw new Error(errPayload?.error || `HTTP ${resp.status}`);
            }
            await consumeNdjsonStream(resp, (ev) => {
              if (ev.type === 'status' && typeof ev.message === 'string') {
                setStatusLine(ev.message);
              } else if (ev.type === 'delta' && typeof ev.text === 'string') {
                setStatusLine('');
                assembled += ev.text;
                setStreamingText(assembled);
              } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
                assembled = ev.reply;
              } else if (ev.type === 'error') {
                throw new Error(typeof ev.error === 'string' ? ev.error : 'Chat request failed');
              }
            });
          } catch (gemmaErr: unknown) {
            if (gemmaErr instanceof Error && gemmaErr.name === 'AbortError') {
              throw gemmaErr;
            }
            const hasOnlineGemini =
              onlineGeminiReady === true
                ? true
                : (await fetchOnlineGeminiVisionStatus()).configured;
            if (!hasOnlineGemini) {
              throw gemmaErr;
            }
            assembled = '';
            setStreamingText('');
            setStatusLine('Switching to Online Gemini...');
            usedSourceLabel = 'Online · Gemini 4 Hydrogen';
            await streamOnlineGemini(DEFAULT_ONLINE_GEMINI_VISION_MODEL);
          }
        }

        if (assembled.trim()) {
          const parsedPlan = extractAssistantTaskPlanFromText(assembled.trim());
          const displayReply =
            parsedPlan.cleanText ||
            (parsedPlan.actions.length > 0
              ? `Running **${parsedPlan.actions.length} automated step${parsedPlan.actions.length === 1 ? '' : 's'}** in FrameVault:`
              : assembled.trim());
          const assistantId = `msg-${Date.now()}-a`;
          setMessages((prev) => [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              text: displayReply,
              sourceLabel: usedSourceLabel,
              userPromptContext: userText,
              sourceAttachmentDataUrl: outgoingImages[0]?.dataUrl,
            },
          ]);
          const inlineGenActions = parsedPlan.actions.filter(
            (a): a is Extract<AssistantTaskAction, { type: 'generate_image' }> =>
              a.type === 'generate_image'
          );
          const otherActions = parsedPlan.actions.filter((a) => a.type !== 'generate_image');

          if (inlineGenActions.length > 0) {
            for (const genAct of inlineGenActions) {
              const itemId = `chat-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const useRef = genAct.mode === 'img2img' && Boolean(outgoingImages[0]?.dataUrl);
              void runInlineComfyImage({
                messageId: assistantId,
                itemId,
                command: {
                  kind: useRef ? 'edit' : 'generate',
                  prompt: genAct.prompt,
                  negativePrompt: genAct.negativePrompt,
                  aspectRatio: genAct.aspectRatio || comfyAspectRatio,
                  styleIds: genAct.styleIds || [],
                  intensity: genAct.intensity || 'balanced',
                  mode: useRef ? 'img2img' : 'txt2img',
                  useReference: useRef ? 'attachment' : 'none',
                  followUp: genAct.followUp || 'stay',
                },
                referenceDataUrl: useRef ? outgoingImages[0]?.dataUrl : undefined,
              });
            }
          }

          if (automateEnabled && onExecuteAppAction && otherActions.length > 0) {
            void executeTaskPlan(assistantId, otherActions, outgoingImages[0]?.dataUrl);
          }
        } else {
          setErrorMsg('The AI model returned an empty response. Please try again.');
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          if (assembled.trim()) {
            setMessages((prev) => [
              ...prev,
              {
                id: `msg-${Date.now()}-a`,
                role: 'assistant',
                text: `${assembled.trim()} [stopped]`,
                sourceLabel: usedSourceLabel,
                userPromptContext: userText,
                sourceAttachmentDataUrl: outgoingImages[0]?.dataUrl,
              },
            ]);
          }
        } else if (offlineGuide) {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now()}-a`,
              role: 'assistant',
              text: offlineGuide.reply,
              sourceLabel: 'App Guide',
              userPromptContext: userText,
            },
          ]);
        } else {
          const message =
            err instanceof Error
              ? err.message
              : 'Could not reach an AI model. Check AI Engines in the header or ask a question about FrameVault studios.';
          setErrorMsg(message);
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
        setStreamingText('');
        setStatusLine('');
      }
    },
    [
      isStreaming,
      input,
      attachments,
      messages,
      activeTab,
      extractedCount,
      trayCount,
      llmSettings,
      onlineGeminiReady,
      automateEnabled,
      imageModeEnabled,
      lastGeneratedImage,
      comfyAspectRatio,
      comfySettings,
      runInlineComfyImage,
      executeTaskPlan,
      onExecuteAppAction,
      setInput,
      setAttachments,
    ]
  );

  const handleRetryTaskMessage = useCallback(
    (msg: AssistantDisplayMessage) => {
      if (!onExecuteAppAction || !msg.taskSteps || msg.taskSteps.length === 0) return;
      const failedOrAll = msg.taskSteps.map((s) => s.action);
      const resetSteps: AssistantTaskStepResult[] = failedOrAll.map((action, idx) => ({
        id: `${msg.id}-retry-${Date.now()}-${idx}`,
        action,
        status: 'pending',
      }));
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, taskSteps: resetSteps, taskRunning: true } : m))
      );
      void (async () => {
        const controller = new AbortController();
        taskAbortRef.current = controller;
        for (let i = 0; i < resetSteps.length; i++) {
          if (controller.signal.aborted) break;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    taskSteps: (m.taskSteps || []).map((s, idx) =>
                      idx === i ? { ...s, status: 'running', error: undefined } : s
                    ),
                  }
                : m
            )
          );
          const outcome: AssistantActionExecutionOutcome = await onExecuteAppAction(
            resetSteps[i].action,
            {
              attachmentDataUrl: msg.sourceAttachmentDataUrl,
              signal: controller.signal,
            }
          ).catch((err: unknown): AssistantActionExecutionOutcome => ({
            ok: false,
            error: err instanceof Error ? err.message : 'Task step failed.',
          }));
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    taskSteps: (m.taskSteps || []).map((s, idx) =>
                      idx === i
                        ? {
                            ...s,
                            status: outcome.ok ? 'done' : 'error',
                            detail: outcome.detail,
                            error: outcome.error,
                            artifact: outcome.artifact,
                            searchHits: outcome.searchHits,
                          }
                        : s
                    ),
                  }
                : m
            )
          );
        }
        if (taskAbortRef.current === controller) taskAbortRef.current = null;
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, taskRunning: false } : m))
        );
      })();
    },
    [onExecuteAppAction]
  );

  return {
    messages,
    setMessages,
    isStreaming,
    streamingText,
    statusLine,
    errorMsg,
    setErrorMsg,
    abortRef,
    taskAbortRef,
    handleRegenerateImage,
    handleRetryImage,
    handleEditGeneratedImage,
    handleSend,
    handleRetryTaskMessage,
  };
}
