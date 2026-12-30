'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ClipboardPaste,
  ImagePlus,
  Send,
  Settings2,
  Sparkles,
  Square,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { GemmaImageAttachment } from '@/utils/assistant/gemmaCaptionLogic';
import {
  getActiveEngineDisplayName,
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import { CHAT_ASPECT_RATIO_OPTIONS } from '@/utils/assistant/chatImageGenLogic';
import {
  IMAGE_GEN_BACKEND_PRESETS,
  type ImageGenEndpointSettings,
} from '@/utils/image-gen/localImageGenConfig';
import type { PromptAspectRatio } from '@/utils/image-gen/promptArchitectLogic';

interface AssistantComposerProps {
  llmSettings: CustomLlmSettings;
  input: string;
  setInput: (value: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  attachments: GemmaImageAttachment[];
  onRemoveAttachment: (id: string) => void;
  onAttachFiles: (files: FileList | File[]) => void;
  onPasteFromClipboard: () => void;
  isStreaming: boolean;
  onStopStreaming: () => void;
  onSend: () => void;
  imageModeEnabled: boolean;
  onToggleImageMode: () => void;
  automateEnabled: boolean;
  onToggleAutomate: () => void;
  hasExecuteAppAction: boolean;
  onOpenSettings: () => void;
  onOpenStudio: () => void;
  imageGenSettings: ImageGenEndpointSettings;
  comfyAspectRatio: PromptAspectRatio;
  onComfyAspectRatioChange: (ratio: PromptAspectRatio) => void;
}

export const AssistantComposer: React.FC<AssistantComposerProps> = ({
  llmSettings,
  input,
  setInput,
  inputRef,
  fileInputRef,
  attachments,
  onRemoveAttachment,
  onAttachFiles,
  onPasteFromClipboard,
  isStreaming,
  onStopStreaming,
  onSend,
  imageModeEnabled,
  onToggleImageMode,
  automateEnabled,
  onToggleAutomate,
  hasExecuteAppAction,
  onOpenSettings,
  onOpenStudio,
  imageGenSettings,
  comfyAspectRatio,
  onComfyAspectRatioChange,
}) => {
  const activeImageBackendLabel =
    IMAGE_GEN_BACKEND_PRESETS.find((p) => p.id === imageGenSettings.backend)?.label ||
    'Image Engine';

  return (
    <div className="p-3 border-t border-[#E2E2DF] dark:border-white/[0.08] bg-white/80 dark:bg-[#111114]/80 space-y-2">
      {imageModeEnabled && (
        <div
          data-testid="assistant-image-mode-bar"
          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-blue-500/8 border border-blue-500/25"
        >
          <div className="flex items-center gap-1 min-w-0">
            <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-[10.5px] font-semibold text-blue-700 dark:text-blue-300 truncate">
              Quick Run · {activeImageBackendLabel}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {CHAT_ASPECT_RATIO_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onComfyAspectRatioChange(opt.value)}
                className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold cursor-pointer ${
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

      {attachments.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="relative w-12 h-12 rounded-lg overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] shrink-0"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.dataUrl}
                alt={att.filename}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={`Remove ${att.filename}`}
                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) onAttachFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="rounded-2xl border border-[#E2E2DF] dark:border-white/[0.11] bg-[#F6F6F4] dark:bg-[#0D0D10] p-1.5 flex items-end gap-1 focus-within:ring-2 focus-within:ring-blue-500/30 focus-within:border-blue-500/60 transition-shadow">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach image to assistant"
          title="Attach image"
          className="h-8 w-8 rounded-xl text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <ImagePlus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPasteFromClipboard}
          aria-label="Paste image from clipboard"
          title="Paste image from clipboard"
          className="h-8 w-8 rounded-xl text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <ClipboardPaste className="w-4 h-4" />
        </button>

        <button
          type="button"
          data-testid="assistant-imagine-toggle"
          aria-pressed={imageModeEnabled}
          aria-label="Toggle quick image generation mode"
          title={`Run quick generations directly via ${activeImageBackendLabel}`}
          onClick={onToggleImageMode}
          className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            imageModeEnabled
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-[#64646D] dark:text-[#8E909C] hover:text-blue-600 dark:hover:text-blue-400 hover:bg-black/5 dark:hover:bg-white/[0.08]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <textarea
          ref={inputRef}
          data-testid="assistant-chat-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            const imgFiles: File[] = [];
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const f = item.getAsFile();
                if (f) imgFiles.push(f);
              }
            }
            if (imgFiles.length > 0) {
              e.preventDefault();
              onAttachFiles(imgFiles);
            }
          }}
          placeholder={
            imageModeEnabled
              ? attachments.length > 0
                ? 'Describe how to edit this image...'
                : `Quick generate via ${activeImageBackendLabel}...`
              : 'Draft a prompt, plan a workflow, or /image...'
          }
          aria-label="Message AI Assistant"
          className="flex-1 min-h-[40px] max-h-24 px-2 py-1 bg-transparent text-xs leading-5 text-[#111113] dark:text-white placeholder:text-[#8E909C] placeholder:truncate focus:outline-none resize-none"
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={onStopStreaming}
            aria-label="Stop response"
            className="h-8 w-8 rounded-xl bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={!input.trim() && attachments.length === 0}
            aria-label="Send message to AI Assistant"
            className="h-8 w-8 rounded-xl bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-35 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] text-[#8E909C] dark:text-[#6C6E79] px-0.5">
        <span className="min-w-0 truncate" title={`Active chat LLM: ${getActiveEngineDisplayName(llmSettings)}`}>
          {getActiveEngineDisplayName(llmSettings)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasExecuteAppAction && (
            <button
              type="button"
              data-testid="assistant-automate-toggle"
              aria-pressed={automateEnabled}
              onClick={onToggleAutomate}
              title="Toggle automatic task execution across studios"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                automateEnabled
                  ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                  : 'bg-black/5 dark:bg-white/[0.06] text-[#8E909C]'
              }`}
            >
              <Zap className="w-2.5 h-2.5" />
              <span>{automateEnabled ? 'Auto' : 'Manual'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="assistant-open-studio-btn"
            onClick={onOpenStudio}
            title="Open AI Gen & Edit to tweak styles, resolution, steps, CFG & workflows"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-semibold bg-black/5 dark:bg-white/[0.06] text-[#64646D] dark:text-[#989AA6] hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Wand2 className="w-2.5 h-2.5" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            data-testid="assistant-open-settings-btn"
            onClick={onOpenSettings}
            title={`Configure ${activeImageBackendLabel} and LLM models in Settings`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-semibold bg-black/5 dark:bg-white/[0.06] text-[#64646D] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Settings2 className="w-2.5 h-2.5" />
            <span>Settings</span>
          </button>
        </div>
      </div>
    </div>
  );
};
