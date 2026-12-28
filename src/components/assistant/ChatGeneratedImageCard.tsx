'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Film,
  Loader2,
  Maximize2,
  Paintbrush2,
  RefreshCw,
  Settings2,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildChatImageArtifactPreview,
  type ChatGeneratedImageItem,
} from '@/utils/assistant/chatImageGenLogic';
import type { AssistantTaskArtifactPreview } from '@/utils/assistant/assistantTaskRunner';

interface ChatGeneratedImageCardProps {
  item: ChatGeneratedImageItem;
  compact?: boolean;
  onCancel?: (itemId: string) => void;
  onRetry?: (item: ChatGeneratedImageItem) => void;
  onRegenerate?: (item: ChatGeneratedImageItem) => void;
  onEdit?: (item: ChatGeneratedImageItem) => void;
  onOpenSettings?: () => void;
  onOpenArtifactStudio?: (
    artifact: AssistantTaskArtifactPreview,
    target: 'editor' | 'gif' | 'generate'
  ) => void;
}

function getAspectClass(ratio: ChatGeneratedImageItem['aspectRatio']): string {
  switch (ratio) {
    case '16:9':
      return 'aspect-video';
    case '9:16':
      return 'aspect-[9/16] max-h-[420px]';
    case '4:3':
      return 'aspect-[4/3]';
    case '3:4':
      return 'aspect-[3/4] max-h-[400px]';
    case '1:1':
    default:
      return 'aspect-square';
  }
}

export const ChatGeneratedImageCard: React.FC<ChatGeneratedImageCardProps> = ({
  item,
  compact = false,
  onCancel,
  onRetry,
  onRegenerate,
  onEdit,
  onOpenSettings,
  onOpenArtifactStudio,
}) => {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(item.rawPrompt || item.prompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1600);
    } catch {
      // ignore clipboard denial
    }
  };

  const handleDownload = () => {
    if (!item.dataUrl) return;
    const slug = (item.rawPrompt || item.prompt)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const a = document.createElement('a');
    a.href = item.dataUrl;
    a.download = `${slug || 'comfyui-image'}-${item.seed ?? Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const preview = buildChatImageArtifactPreview(item);
  const aspectClass = getAspectClass(item.aspectRatio);
  const widthCap = compact ? 'max-w-[330px]' : 'max-w-[440px]';

  if (item.status === 'generating') {
    const pct = Math.max(8, Math.min(96, Math.round((item.progress || 0.1) * 100)));
    return (
      <div
        data-testid="chat-generated-image-card"
        data-status="generating"
        className={`w-full ${widthCap} rounded-2xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#141419] overflow-hidden`}
      >
        <div
          className={`relative w-full ${aspectClass} flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-blue-500/[0.06] via-transparent to-indigo-500/[0.08]`}
        >
          <div className="w-10 h-10 rounded-full bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
          <div className="text-xs font-semibold text-[#111113] dark:text-white">
            {item.mode === 'img2img' ? 'Editing via ComfyUI' : 'Creating via ComfyUI'}
          </div>
          <div className="mt-1 text-[11px] text-[#64646D] dark:text-[#989AA6] max-w-[85%] line-clamp-2">
            {item.statusText || 'Queueing ComfyUI workflow...'}
          </div>
          <div className="mt-3 w-full max-w-[200px]">
            <progress
              max={100}
              value={pct}
              aria-label="ComfyUI generation progress"
              className="w-full h-1.5 rounded-full overflow-hidden accent-blue-600 [&::-webkit-progress-bar]:bg-black/10 dark:[&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-blue-600"
            />
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={() => onCancel(item.id)}
              className="mt-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/15 text-[11px] font-semibold text-red-600 dark:text-red-400 cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Cancel</span>
            </button>
          )}
        </div>
        <div className="px-3 py-2 border-t border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2 text-[10px] font-mono text-[#64646D] dark:text-[#8E909C]">
          <span className="truncate">{item.rawPrompt || item.prompt}</span>
          <span className="shrink-0 tabular-nums">{item.aspectRatio}</span>
        </div>
      </div>
    );
  }

  if (item.status === 'error') {
    return (
      <div
        data-testid="chat-generated-image-card"
        data-status="error"
        className={`w-full ${widthCap} rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-3 space-y-2`}
      >
        <div className="flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-red-700 dark:text-red-300">
              ComfyUI generation failed
            </div>
            <p className="text-[11px] text-red-700/90 dark:text-red-200/90 leading-snug break-words">
              {item.error || 'Could not reach ComfyUI API.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pl-6">
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(item)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/30 bg-white/70 dark:bg-black/25 text-[11px] font-semibold text-[#111113] dark:text-slate-200 hover:border-blue-500/45 cursor-pointer"
            >
              <Settings2 className="w-3 h-3" />
              <span>ComfyUI Setup</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        data-testid="chat-generated-image-card"
        data-status="done"
        className={`w-full ${widthCap} rounded-2xl border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#141419] overflow-hidden shadow-sm`}
      >
        <div className="relative group bg-[#0D0D10]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.dataUrl}
            alt={item.rawPrompt || item.prompt}
            onClick={() => setLightboxOpen(true)}
            className="w-full h-auto max-h-[440px] object-cover cursor-zoom-in block transition-transform duration-300 group-hover:scale-[1.01]"
          />
          <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Expand generated image"
              title="Fullscreen view"
              className="p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              aria-label="Download generated image"
              title="Download PNG"
              className="p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-[10px] font-mono text-white/90 tabular-nums pointer-events-none">
            {item.width}×{item.height}
            {item.durationMs ? ` · ${(item.durationMs / 1000).toFixed(1)}s` : ''}
          </div>
        </div>

        {/* Pro Action Bar */}
        <div className="px-2.5 py-2 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center gap-1">
          {onRegenerate && (
            <button
              type="button"
              data-testid="chat-img-regenerate-btn"
              onClick={() => onRegenerate(item)}
              title="Generate another variation with a new seed"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              data-testid="chat-img-edit-btn"
              onClick={() => onEdit(item)}
              title="Use this image as reference to refine it in ComfyUI"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            title="Copy prompt"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
          >
            {copiedPrompt ? (
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedPrompt ? 'Copied' : 'Prompt'}</span>
          </button>
          {preview && onOpenArtifactStudio && (
            <>
              <button
                type="button"
                onClick={() => onOpenArtifactStudio(preview, 'editor')}
                title="Open in Photo Editor"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
              >
                <Paintbrush2 className="w-3 h-3" />
                <span>Editor</span>
              </button>
              {!compact && (
                <button
                  type="button"
                  onClick={() => onOpenArtifactStudio(preview, 'gif')}
                  title="Send to GIF89a Motion"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
                >
                  <Film className="w-3 h-3" />
                  <span>GIF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenArtifactStudio(preview, 'generate')}
                title="Open in AI Image Gen Studio"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-white/[0.04] hover:border-blue-500/45 text-[10.5px] font-semibold text-[#111113] dark:text-slate-200 cursor-pointer"
              >
                <Wand2 className="w-3 h-3" />
                <span>Studio</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] font-semibold cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxOpen && item.dataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Generated image preview"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full rounded-2xl border border-white/10 bg-[#141419] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {item.rawPrompt || item.prompt}
                </div>
                <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {item.width}×{item.height}
                  {typeof item.seed === 'number' ? ` · seed ${item.seed}` : ''}
                  {item.model ? ` · ${item.model}` : ''}
                  {item.durationMs ? ` · ${(item.durationMs / 1000).toFixed(1)}s` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  aria-label="Close image preview"
                  onClick={() => setLightboxOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[78vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.dataUrl}
                alt={item.rawPrompt || item.prompt}
                className="max-h-[78vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
