'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  Image as ImageIcon,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  formatMetadataForClipboard,
  type ParsedAiImageMetadata,
} from '@/utils/image-gen/aiMetadataParser';

interface AiMetadataInspectorCardProps {
  inspectedMeta: ParsedAiImageMetadata | null;
  previewDataUrl: string;
  isReading: boolean;
  isStudioDragOver: boolean;
  onSelectFile: (file: File) => void;
  onApplyAll: () => void;
  onApplyPromptOnly: () => void;
  onApplySettingsOnly: () => void;
  onUseInAiEdit: () => void;
  onLoadComfyWorkflow?: () => void;
  onClear: () => void;
  onNotify?: (message: string) => void;
}

export const AiMetadataInspectorCard: React.FC<AiMetadataInspectorCardProps> = ({
  inspectedMeta,
  previewDataUrl,
  isReading,
  isStudioDragOver,
  onSelectFile,
  onApplyAll,
  onApplyPromptOnly,
  onApplySettingsOnly,
  onUseInAiEdit,
  onLoadComfyWorkflow,
  onClear,
  onNotify,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isCardDragOver, setIsCardDragOver] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'prompt' | 'negative' | 'formatted' | 'raw' | null>(null);

  const highlightDrop = isStudioDragOver || isCardDragOver;

  const copyText = async (
    key: 'prompt' | 'negative' | 'formatted' | 'raw',
    text: string,
    notifyLabel: string
  ) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
      onNotify?.(`Copied ${notifyLabel} to clipboard.`);
    } catch {
      onNotify?.('Clipboard access blocked by browser.');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = '';
  };

  const handleCardDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
      setIsCardDragOver(true);
    }
  };

  const handleCardDragLeave = (e: React.DragEvent) => {
    e.stopPropagation();
    setIsCardDragOver(false);
  };

  const handleCardDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    setIsCardDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      onSelectFile(file);
    }
  };

  const hiddenInput = (
    <input
      ref={inputRef}
      data-testid="ai-metadata-file-input"
      type="file"
      accept="image/png,image/jpeg,image/webp,image/*"
      onChange={handleFileInputChange}
      className="hidden"
    />
  );

  if (!inspectedMeta && !isReading) {
    return (
      <div
        data-testid="ai-metadata-dropzone"
        onDragOver={handleCardDragOver}
        onDragLeave={handleCardDragLeave}
        onDrop={handleCardDrop}
        className={`rounded-xl border transition-colors px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0 ${
          highlightDrop
            ? 'border-blue-600 bg-blue-600/8 dark:bg-blue-500/10'
            : 'border-dashed border-[#D6D6D2] dark:border-white/[0.14] fv-surface'
        }`}
      >
        {hiddenInput}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              highlightDrop
                ? 'border-blue-600/40 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <Upload className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {highlightDrop
                ? 'Release image to inspect AI generation metadata'
                : 'Drop an AI-generated image anywhere here to extract prompt & settings'}
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              Supports AUTOMATIC1111, Forge, ComfyUI workflows, SwarmUI, NovelAI, InvokeAI & EXIF (PNG, JPG, WebP)
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="ai-metadata-browse-btn"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Inspect Image File</span>
        </button>
      </div>
    );
  }

  if (isReading) {
    return (
      <div
        data-testid="ai-metadata-loading"
        className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300"
      >
        {hiddenInput}
        <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
        <span className="font-medium">Reading embedded AI generation metadata...</span>
      </div>
    );
  }

  if (!inspectedMeta) return null;

  const formattedText = formatMetadataForClipboard(inspectedMeta);
  const rawPayload =
    inspectedMeta.rawText ||
    inspectedMeta.comfyPromptJson ||
    inspectedMeta.comfyWorkflowJson ||
    '';

  const paramEntries: Array<{ label: string; value: string }> = [];
  if (inspectedMeta.width && inspectedMeta.height) {
    paramEntries.push({
      label: 'Size',
      value: `${inspectedMeta.width}×${inspectedMeta.height}`,
    });
  }
  if (inspectedMeta.steps !== undefined) {
    paramEntries.push({ label: 'Steps', value: String(inspectedMeta.steps) });
  }
  if (inspectedMeta.cfgScale !== undefined) {
    paramEntries.push({ label: 'CFG', value: String(inspectedMeta.cfgScale) });
  }
  if (inspectedMeta.sampler) {
    paramEntries.push({ label: 'Sampler', value: inspectedMeta.sampler });
  }
  if (inspectedMeta.scheduler) {
    paramEntries.push({ label: 'Scheduler', value: inspectedMeta.scheduler });
  }
  if (inspectedMeta.seed !== undefined) {
    paramEntries.push({ label: 'Seed', value: String(inspectedMeta.seed) });
  }
  if (inspectedMeta.denoisingStrength !== undefined) {
    paramEntries.push({
      label: 'Denoise',
      value: String(inspectedMeta.denoisingStrength),
    });
  }
  if (inspectedMeta.clipSkip !== undefined) {
    paramEntries.push({ label: 'Clip Skip', value: String(inspectedMeta.clipSkip) });
  }
  if (inspectedMeta.model) {
    paramEntries.push({ label: 'Model', value: inspectedMeta.model });
  }
  if (inspectedMeta.loras.length > 0) {
    paramEntries.push({
      label: 'LoRAs',
      value: inspectedMeta.loras
        .map((l) => (l.weight ? `${l.name}:${l.weight}` : l.name))
        .join(', '),
    });
  }

  const hasNumericParams = Boolean(
    (inspectedMeta.width && inspectedMeta.height) ||
      inspectedMeta.steps !== undefined ||
      inspectedMeta.cfgScale !== undefined ||
      inspectedMeta.sampler ||
      inspectedMeta.scheduler ||
      inspectedMeta.seed !== undefined ||
      inspectedMeta.denoisingStrength !== undefined
  );

  return (
    <div
      data-testid="ai-metadata-inspector"
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={handleCardDrop}
      className={`fv-surface rounded-2xl border p-4 space-y-3.5 transition-colors min-w-0 ${
        highlightDrop
          ? 'border-blue-600 ring-2 ring-blue-600/20'
          : 'border-[#E2E2DF] dark:border-white/[0.08]'
      }`}
    >
      {hiddenInput}

      {/* Top row: thumbnail + source metadata summary + utilities */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#E2E2DF] dark:border-white/[0.08] bg-[#EEEEEC] dark:bg-[#18181D] shrink-0 flex items-center justify-center">
            {previewDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewDataUrl}
                alt={inspectedMeta.filename}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <ImageIcon className="w-5 h-5 text-zinc-400" />
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[260px] sm:max-w-[380px]">
                {inspectedMeta.filename}
              </span>
              <span aria-hidden="true" className="text-zinc-400">
                ·
              </span>
              <span
                className={`font-semibold ${
                  inspectedMeta.hasAiMetadata
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {inspectedMeta.sourceLabel}
              </span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums break-words">
              {inspectedMeta.summaryLine}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Drop / Inspect Another</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear inspected metadata"
            className="p-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Extracted Prompt & Negative Prompt */}
      {inspectedMeta.hasAiMetadata ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {inspectedMeta.prompt && (
            <div
              className={`${
                inspectedMeta.negativePrompt ? 'lg:col-span-7' : 'lg:col-span-12'
              } rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F7F7F5] dark:bg-[#121216] p-3 space-y-1.5 min-w-0`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  Prompt
                </span>
                <button
                  type="button"
                  data-testid="ai-metadata-copy-prompt"
                  onClick={() =>
                    void copyText('prompt', inspectedMeta.prompt || '', 'prompt')
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'prompt' ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <p
                data-testid="ai-metadata-prompt-text"
                className="text-xs leading-relaxed text-[#111113] dark:text-zinc-200 max-h-28 overflow-y-auto break-words whitespace-pre-wrap"
              >
                {inspectedMeta.prompt}
              </p>
            </div>
          )}

          {inspectedMeta.negativePrompt && (
            <div
              className={`${
                inspectedMeta.prompt ? 'lg:col-span-5' : 'lg:col-span-12'
              } rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F7F7F5] dark:bg-[#121216] p-3 space-y-1.5 min-w-0`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  Negative Prompt
                </span>
                <button
                  type="button"
                  data-testid="ai-metadata-copy-negative"
                  onClick={() =>
                    void copyText(
                      'negative',
                      inspectedMeta.negativePrompt || '',
                      'negative prompt'
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'negative' ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Negative</span>
                    </>
                  )}
                </button>
              </div>
              <p
                data-testid="ai-metadata-negative-text"
                className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300 max-h-28 overflow-y-auto break-words whitespace-pre-wrap"
              >
                {inspectedMeta.negativePrompt}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          No AI generation prompt or sampler metadata was found inside this image (it may be a camera photo, screenshot, or social-recompressed file). You can still load it directly into AI Edit.
        </p>
      )}

      {/* Structured Parameter Readout */}
      {paramEntries.length > 0 && (
        <div
          data-testid="ai-metadata-params-grid"
          className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs border-t border-[#E2E2DF] dark:border-white/[0.06]"
        >
          {paramEntries.map((entry) => (
            <div key={entry.label} className="flex items-baseline gap-1.5 min-w-0 max-w-full">
              <span className="text-zinc-500 dark:text-zinc-400 shrink-0">
                {entry.label}:
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[260px]">
                {entry.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Primary Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E2E2DF] dark:border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2">
          {inspectedMeta.hasAiMetadata && (
            <>
              <button
                type="button"
                data-testid="ai-metadata-apply-all"
                onClick={onApplyAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Apply All to Studio</span>
              </button>

              {inspectedMeta.prompt && (
                <button
                  type="button"
                  data-testid="ai-metadata-apply-prompt"
                  onClick={onApplyPromptOnly}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Apply Prompt Only</span>
                </button>
              )}

              {hasNumericParams && (
                <button
                  type="button"
                  data-testid="ai-metadata-apply-params"
                  onClick={onApplySettingsOnly}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Apply Settings Only</span>
                </button>
              )}

              {formattedText && (
                <button
                  type="button"
                  data-testid="ai-metadata-copy-settings"
                  onClick={() =>
                    void copyText('formatted', formattedText, 'formatted parameters')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#141418] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'formatted' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied Settings</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-zinc-500" />
                      <span>Copy Settings</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}

          {previewDataUrl && (
            <button
              type="button"
              data-testid="ai-metadata-use-edit"
              onClick={onUseInAiEdit}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#141418] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Use in AI Edit</span>
            </button>
          )}

          {(inspectedMeta.comfyPromptJson || inspectedMeta.comfyWorkflowJson) &&
            onLoadComfyWorkflow && (
              <button
                type="button"
                data-testid="ai-metadata-load-comfy"
                onClick={onLoadComfyWorkflow}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-600/35 bg-blue-600/10 hover:bg-blue-600/15 text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Load ComfyUI Graph</span>
              </button>
            )}
        </div>

        {rawPayload && (
          <button
            type="button"
            aria-expanded={showRaw}
            onClick={() => setShowRaw((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white whitespace-nowrap cursor-pointer"
          >
            <span>Raw Metadata</span>
            {showRaw ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {showRaw && rawPayload && (
        <div className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F7F7F5] dark:bg-[#0D0D11] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              Raw Embedded Payload
            </span>
            <button
              type="button"
              onClick={() => void copyText('raw', rawPayload, 'raw metadata')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'raw' ? (
                <>
                  <Check className="w-3 h-3" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy Raw</span>
                </>
              )}
            </button>
          </div>
          <pre className="text-[11px] leading-relaxed font-mono text-zinc-700 dark:text-zinc-300 max-h-48 overflow-auto whitespace-pre-wrap break-all">
            {rawPayload}
          </pre>
        </div>
      )}
    </div>
  );
};
