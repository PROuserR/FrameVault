'use client';

import React from 'react';
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  MessageSquare,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { GemmaChatTurn, GemmaImageAttachment } from '@/utils/assistant/gemmaCaptionLogic';
import { ChatGeneratedImageCard } from '@/components/assistant/ChatGeneratedImageCard';
import { ChatComfyPopover } from '@/components/assistant/ChatComfyPopover';
import { FormattedChatText } from '@/components/assistant/gemmaChatHelpers';
import {
  CHAT_ASPECT_RATIO_OPTIONS,
  getComfyChatModeLabel,
  type ChatGeneratedImageItem,
  type ChatImageCommand,
} from '@/utils/assistant/chatImageGenLogic';
import type { ImageGenEndpointSettings } from '@/utils/image-gen/localImageGenConfig';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';

export interface GemmaDisplayChatTurn extends GemmaChatTurn {
  id?: string;
  generatedImages?: ChatGeneratedImageItem[];
}

export interface GemmaChatPanelProps {
  isCustomProvider: boolean;
  activeEngineLabel: string;
  chatMessages: GemmaDisplayChatTurn[];
  chatInput: string;
  setChatInput: React.Dispatch<React.SetStateAction<string>>;
  chatAttachments: GemmaImageAttachment[];
  setChatAttachments: React.Dispatch<React.SetStateAction<GemmaImageAttachment[]>>;
  isChatStreaming: boolean;
  streamingAssistantText: string;
  chatStatusText: string;
  chatError: string | null;
  isChatDragging: boolean;
  setIsChatDragging: React.Dispatch<React.SetStateAction<boolean>>;
  chatScrollRef: React.RefObject<HTMLDivElement | null>;
  chatFileInputRef: React.RefObject<HTMLInputElement | null>;
  chatAbortRef: React.MutableRefObject<AbortController | null>;
  showComfyPopover: boolean;
  setShowComfyPopover: React.Dispatch<React.SetStateAction<boolean>>;
  comfySettings: ImageGenEndpointSettings;
  setComfySettings: (next: ImageGenEndpointSettings) => void;
  comfyAspectRatio: PromptAspectRatio;
  setComfyAspectRatio: (next: PromptAspectRatio) => void;
  imageModeEnabled: boolean;
  setImageModeEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  onClearChat: () => void;
  onAttachSamplePair: () => void;
  onAddChatFiles: (files: FileList | File[]) => void;
  onSendChat: (overridePrompt?: string) => void;
  onRunStudioComfyImage: (
    turnId: string,
    itemId: string,
    command: ChatImageCommand,
    referenceDataUrl?: string
  ) => void;
  onCancelComfyItem: (itemId: string) => void;
  onSwitchToCaptionMode: () => void;
}

const QUICK_MULTI_IMAGE_PROMPTS = [
  {
    title: 'Describe Each Image',
    prompt:
      'Describe every attached image clearly with subjects, setting, colors, and mood.',
  },
  {
    title: 'Compare Differences',
    prompt:
      'Compare all attached images side by side. What stays consistent and what differs?',
  },
  {
    title: 'Extract Visible Text & Objects',
    prompt:
      'List all readable text, signage, logos, clothing items, and prominent objects in these images.',
  },
  {
    title: 'Write Dataset Captions',
    prompt:
      'Provide a concise 1-sentence training caption for each attached image numbered 1..N.',
  },
];

export const GemmaChatPanel: React.FC<GemmaChatPanelProps> = ({
  isCustomProvider,
  activeEngineLabel,
  chatMessages,
  chatInput,
  setChatInput,
  chatAttachments,
  setChatAttachments,
  isChatStreaming,
  streamingAssistantText,
  chatStatusText,
  chatError,
  isChatDragging,
  setIsChatDragging,
  chatScrollRef,
  chatFileInputRef,
  chatAbortRef,
  showComfyPopover,
  setShowComfyPopover,
  comfySettings,
  setComfySettings,
  comfyAspectRatio,
  setComfyAspectRatio,
  imageModeEnabled,
  setImageModeEnabled,
  onClearChat,
  onAttachSamplePair,
  onAddChatFiles,
  onSendChat,
  onRunStudioComfyImage,
  onCancelComfyItem,
  onSwitchToCaptionMode,
}) => {
  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-8 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Conversation Thread</span>
            <span className="font-mono tabular-nums text-zinc-400">
              ({chatMessages.length} messages)
            </span>
          </div>
          {chatMessages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Chat</span>
            </button>
          )}
        </div>

        <div
          ref={chatScrollRef}
          className="h-[440px] sm:h-[480px] overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F6F6F4] dark:bg-[#09090B]"
        >
          {chatMessages.length === 0 && !isChatStreaming ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto px-4 space-y-3">
              <div className="w-11 h-11 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-base font-display font-bold text-zinc-950 dark:text-white">
                Ask {isCustomProvider ? activeEngineLabel : 'Gemma 4'} about one or multiple images
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Attach up to 6 images in a single turn to compare subjects, describe outfits, extract visible text, or ask follow-up questions — running on {activeEngineLabel}.
              </p>
              <button
                type="button"
                onClick={onAttachSamplePair}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Attach 2 Sample Portraits &amp; Draft Prompt</span>
              </button>
            </div>
          ) : (
            <>
              {chatMessages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const turnId = msg.id || `turn-${idx}`;
                return (
                  <div
                    key={turnId}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2`}
                  >
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed border ${
                        isUser
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'fv-surface text-[#111113] dark:text-[#F4F4F6] border-[#E2E2DF] dark:border-white/[0.08]'
                      }`}
                    >
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2.5">
                          {msg.images.map((att) => (
                            <div
                              key={att.id}
                              className="relative w-20 h-20 rounded-lg overflow-hidden border border-white/25 bg-black/20 shrink-0"
                            >
                              <img
                                src={att.dataUrl}
                                alt={att.filename}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      <FormattedChatText text={msg.text} />
                    </div>

                    {msg.generatedImages && msg.generatedImages.length > 0 && (
                      <div className="space-y-2 w-full max-w-[90%] sm:max-w-[82%]">
                        {msg.generatedImages.map((imgItem) => (
                          <ChatGeneratedImageCard
                            key={imgItem.id}
                            item={imgItem}
                            onCancel={onCancelComfyItem}
                            onRetry={(it) => {
                              onRunStudioComfyImage(
                                turnId,
                                it.id,
                                {
                                  kind: it.mode === 'img2img' ? 'edit' : 'generate',
                                  prompt: it.rawPrompt || it.prompt,
                                  negativePrompt: it.negativePrompt,
                                  aspectRatio: it.aspectRatio,
                                  styleIds: it.styleIds || [],
                                  intensity: 'balanced',
                                  mode: it.mode,
                                  useReference: it.referenceDataUrl ? 'attachment' : 'none',
                                  followUp: it.followUp || 'stay',
                                },
                                it.referenceDataUrl
                              );
                            }}
                            onRegenerate={(it) => {
                              const newItemId = `studio-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                              onRunStudioComfyImage(
                                turnId,
                                newItemId,
                                {
                                  kind: it.mode === 'img2img' ? 'edit' : 'regenerate',
                                  prompt: it.rawPrompt || it.prompt,
                                  negativePrompt: it.negativePrompt,
                                  aspectRatio: it.aspectRatio,
                                  styleIds: it.styleIds || [],
                                  intensity: 'balanced',
                                  mode: it.mode,
                                  useReference: it.referenceDataUrl ? 'attachment' : 'none',
                                  followUp: 'stay',
                                },
                                it.referenceDataUrl
                              );
                            }}
                            onEdit={(it) => {
                              if (!it.dataUrl) return;
                              setChatAttachments([
                                {
                                  id: `edit-ref-${Date.now()}`,
                                  filename: 'generated-ref.png',
                                  dataUrl: it.dataUrl,
                                },
                              ]);
                              setComfyAspectRatio(it.aspectRatio);
                              setImageModeEnabled(true);
                              setChatInput('');
                            }}
                            onOpenSettings={() => setShowComfyPopover(true)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {isChatStreaming && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed border fv-surface text-[#111113] dark:text-[#F4F4F6] border-[#E2E2DF] dark:border-white/[0.08]">
                    {streamingAssistantText ? (
                      <FormattedChatText text={streamingAssistantText} streaming />
                    ) : (
                      <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        <span>{chatStatusText || 'Thinking...'}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {chatError && (
          <div className="mx-4 mt-3 px-3.5 py-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="flex-1">{chatError}</span>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsChatDragging(true);
          }}
          onDragLeave={() => setIsChatDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsChatDragging(false);
            if (e.dataTransfer.files?.length) {
              onAddChatFiles(e.dataTransfer.files);
            }
          }}
          className={`p-3.5 sm:p-4 border-t transition-colors ${
            isChatDragging
              ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-[#E2E2DF] dark:border-white/[0.08] fv-surface'
          }`}
        >
          {chatAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {chatAttachments.map((att) => (
                <div
                  key={att.id}
                  className="relative group w-16 h-16 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900"
                >
                  <img
                    src={att.dataUrl}
                    alt={att.filename}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setChatAttachments((prev) => prev.filter((p) => p.id !== att.id))
                    }
                    aria-label={`Remove ${att.filename}`}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-zinc-950/80 text-white flex items-center justify-center hover:bg-rose-600 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {showComfyPopover && (
            <div className="mb-3">
              <ChatComfyPopover
                settings={comfySettings}
                aspectRatio={comfyAspectRatio}
                onAspectRatioChange={setComfyAspectRatio}
                onSettingsChange={setComfySettings}
                onClose={() => setShowComfyPopover(false)}
              />
            </div>
          )}

          {imageModeEnabled && !showComfyPopover && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-500/8 border border-blue-500/25">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>ComfyUI Image Mode ({getComfyChatModeLabel(comfySettings)})</span>
              </span>
              <div className="flex items-center gap-1">
                {CHAT_ASPECT_RATIO_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setComfyAspectRatio(opt.value)}
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold cursor-pointer ${
                      comfyAspectRatio === opt.value
                        ? 'bg-blue-600 text-white'
                        : 'text-blue-700/80 dark:text-blue-300/80 hover:bg-blue-500/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              ref={chatFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) onAddChatFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => chatFileInputRef.current?.click()}
                disabled={chatAttachments.length >= 6 || isChatStreaming}
                className="flex items-center gap-1.5 px-3 py-2.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 text-zinc-700 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap"
                title="Attach up to 6 images to this message"
              >
                <ImagePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Images ({chatAttachments.length}/6)</span>
              </button>
              <button
                type="button"
                data-testid="studio-imagine-toggle"
                aria-pressed={imageModeEnabled}
                onClick={() => setImageModeEnabled((v) => !v)}
                title="Toggle inline ComfyUI Image Generation mode"
                className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  imageModeEnabled
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 hover:border-blue-500'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Create</span>
              </button>
              <button
                type="button"
                aria-pressed={showComfyPopover}
                onClick={() => setShowComfyPopover((v) => !v)}
                title={`ComfyUI API: ${comfySettings.baseUrl}`}
                className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
                  showComfyPopover
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-blue-500'
                }`}
              >
                <Settings2 className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              aria-label="Message AI vision model"
              placeholder={
                imageModeEnabled
                  ? chatAttachments.length > 0
                    ? 'Describe how to edit this image via ComfyUI...'
                    : 'Describe the image to create via ComfyUI...'
                  : `Ask anything, type /image prompt, or attach images...`
              }
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onSendChat();
                }
              }}
              disabled={isChatStreaming}
              className="flex-1 min-w-0 px-3.5 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs sm:text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />

            {isChatStreaming ? (
              <button
                type="button"
                onClick={() => chatAbortRef.current?.abort()}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSendChat()}
                disabled={!chatInput.trim() && chatAttachments.length === 0}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <aside className="lg:col-span-4 space-y-4">
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-3.5">
          <h3 className="text-sm font-display font-bold text-zinc-950 dark:text-white">
            Quick Multi-Image Prompts
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Attach 1–6 images, then click any prompt template to send or customize:
          </p>
          <div className="space-y-2">
            {QUICK_MULTI_IMAGE_PROMPTS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => {
                  setChatInput(preset.prompt);
                  if (chatAttachments.length > 0 && !isChatStreaming) {
                    onSendChat(preset.prompt);
                  }
                }}
                className="w-full text-left p-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {preset.title}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                  {preset.prompt}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Need Bulk Folder Captioning?
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Switch to <strong>Batch Auto-Captioner</strong> to process an entire directory or multi-file batch and export CSV, JSON, Markdown, or .txt sidecar caption files.
          </p>
          <button
            type="button"
            onClick={onSwitchToCaptionMode}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Open Batch Auto-Captioner</span>
          </button>
        </div>
      </aside>
    </section>
  );
};
