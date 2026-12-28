'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Download,
  FileCode2,
  ListChecks,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AI_WORKFLOW_CONSISTENCY_OPTIONS,
  type AiGalleryWorkflowPlan,
  type AiWorkflowAspectRatio,
  type AiWorkflowConsistencyMode,
  type AiWorkflowSummary,
} from '@/utils/image-gen/aiWorkflowPlanner';
import {
  PROMPT_SCRIPT_TEMPLATES,
  parsePromptScript,
  type PromptScriptTemplate,
  type SavedPromptScript,
} from '@/utils/image-gen/promptScriptLogic';

interface PromptScriptPanelProps {
  scriptText: string;
  onScriptTextChange: (value: string) => void;
  prefix: string;
  onPrefixChange: (value: string) => void;
  suffix: string;
  onSuffixChange: (value: string) => void;
  negativePrompt: string;
  onNegativePromptChange: (value: string) => void;
  defaultAspectRatio: AiWorkflowAspectRatio;
  onDefaultAspectRatioChange: (ratio: AiWorkflowAspectRatio) => void;
  savedScripts: SavedPromptScript[];
  onSaveScript: (name: string) => void;
  onLoadSavedScript: (script: SavedPromptScript) => void;
  onDeleteSavedScript: (id: string) => void;
  onApplyTemplate: (template: PromptScriptTemplate) => void;
  consistencyMode: AiWorkflowConsistencyMode;
  onConsistencyModeChange: (mode: AiWorkflowConsistencyMode) => void;
  referenceImageDataUrl: string;
  onReferenceImageChange: (dataUrl: string) => void;
  onPasteReferenceFromClipboard: () => void;
  anchorOutputDataUrl: string;
  activeEngineLabel: string;
  comfyWorkflowHint?: string;
  plan: AiGalleryWorkflowPlan | null;
  summary: AiWorkflowSummary;
  isRunningWorkflow: boolean;
  workflowProgressText: string;
  workflowError: string | null;
  onLoadScriptQueue: () => void;
  onRunScript: () => void;
  onStopWorkflow: () => void;
  onResetWorkflowQueue: () => void;
  onRetryFailedWorkflow: () => void;
}

export const PromptScriptPanel: React.FC<PromptScriptPanelProps> = React.memo(
  ({
    scriptText,
    onScriptTextChange,
    prefix,
    onPrefixChange,
    suffix,
    onSuffixChange,
    negativePrompt,
    onNegativePromptChange,
    defaultAspectRatio,
    onDefaultAspectRatioChange,
    savedScripts,
    onSaveScript,
    onLoadSavedScript,
    onDeleteSavedScript,
    onApplyTemplate,
    consistencyMode,
    onConsistencyModeChange,
    referenceImageDataUrl,
    onReferenceImageChange,
    onPasteReferenceFromClipboard,
    anchorOutputDataUrl,
    activeEngineLabel,
    comfyWorkflowHint,
    plan,
    summary,
    isRunningWorkflow,
    workflowProgressText,
    workflowError,
    onLoadScriptQueue,
    onRunScript,
    onStopWorkflow,
    onResetWorkflowQueue,
    onRetryFailedWorkflow,
  }) => {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const refUploadInputRef = useRef<HTMLInputElement | null>(null);
    const [showDefaults, setShowDefaults] = useState<boolean>(false);
    const [showPreview, setShowPreview] = useState<boolean>(true);
    const [saveName, setSaveName] = useState<string>('');
    const [showSaveBar, setShowSaveBar] = useState<boolean>(false);

    const parsed = useMemo(
      () =>
        parsePromptScript(scriptText, {
          prefix,
          suffix,
          negativePrompt,
          aspectRatio: defaultAspectRatio,
          operation: consistencyMode === 'reference-edit' ? 'edit' : 'generate',
        }),
      [scriptText, prefix, suffix, negativePrompt, defaultAspectRatio, consistencyMode]
    );

    const handleImportFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onScriptTextChange(reader.result);
        }
      };
      reader.readAsText(file);
    };

    const handleExportTxt = () => {
      const content = parsed.steps.map((s) => s.rawPrompt).join('\n\n');
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prompt-list-${parsed.steps.length || 0}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const handleRefUpload = (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onReferenceImageChange(reader.result);
        }
      };
      reader.readAsDataURL(file);
    };

    const handleConfirmSave = () => {
      const trimmed = saveName.trim();
      if (!trimmed || !scriptText.trim()) return;
      onSaveScript(trimmed);
      setSaveName('');
      setShowSaveBar(false);
    };

    const showReferenceUploader =
      consistencyMode === 'reference-edit' || Boolean(referenceImageDataUrl);

    const isSamePlanLoaded =
      Boolean(plan) &&
      plan!.plannerSource.startsWith('Prompt Script') &&
      summary.total === parsed.totalImages &&
      summary.done > 0 &&
      summary.pending > 0;

    return (
      <div data-testid="prompt-script-panel" className="space-y-4">
        {/* Starter Templates */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Starters
            </span>
            <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
              empty line between prompts · max 100
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_SCRIPT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                data-testid={`ps-template-${tpl.id}`}
                disabled={isRunningWorkflow}
                onClick={() => onApplyTemplate(tpl)}
                className="px-2.5 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/45 text-[11px] font-medium text-[#111113] dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>{tpl.label}</span>
                <span className="ml-1.5 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                  {tpl.badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Prompt List Editor */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ps-script-textarea"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113] dark:text-zinc-200"
            >
              <FileCode2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Prompt List</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.prompt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isRunningWorkflow}
                onClick={() => fileInputRef.current?.click()}
                title="Import prompts from a .txt file"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                <span>Import</span>
              </button>
              <button
                type="button"
                disabled={parsed.steps.length === 0}
                onClick={handleExportTxt}
                title="Export prompt list as .txt"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3 h-3" />
                <span>Export</span>
              </button>
              <button
                type="button"
                disabled={isRunningWorkflow || !scriptText.trim()}
                onClick={() => setShowSaveBar((v) => !v)}
                title="Save this prompt list to your workspace"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E2E2DF] dark:border-white/[0.1] text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40 cursor-pointer disabled:opacity-40"
              >
                <Bookmark className="w-3 h-3" />
                <span>Save</span>
              </button>
              {scriptText && !isRunningWorkflow && (
                <button
                  type="button"
                  onClick={() => onScriptTextChange('')}
                  className="text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer px-1"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {showSaveBar && (
            <div className="flex items-center gap-2 p-2 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]">
              <input
                type="text"
                data-testid="ps-save-name-input"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSave();
                }}
                placeholder="List name (e.g. Lookbook Autumn)"
                className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
              <button
                type="button"
                data-testid="ps-save-confirm-btn"
                disabled={!saveName.trim()}
                onClick={handleConfirmSave}
                className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>Save</span>
              </button>
            </div>
          )}

          <textarea
            id="ps-script-textarea"
            data-testid="ps-script-textarea"
            rows={8}
            spellCheck={false}
            disabled={isRunningWorkflow}
            value={scriptText}
            onChange={(e) => onScriptTextChange(e.target.value)}
            placeholder={`Golden-hour portrait of a jazz saxophonist in a velvet jacket

Smoky blue spotlight cutting across a brass stage at dusk

Macro close-up on worn brass saxophone keys, shallow depth of field`}
            className="w-full p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11.5px] leading-relaxed text-[#111113] dark:text-[#F4F4F6] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y disabled:opacity-60"
          />

          <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 leading-snug">
            Separate each prompt with an empty line. Every block is sent verbatim to the active engine in order.
          </p>
        </div>

        {/* Saved Lists Library */}
        {savedScripts.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Saved Lists ({savedScripts.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {savedScripts.map((saved) => (
                <div
                  key={saved.id}
                  className="inline-flex items-center rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] overflow-hidden"
                >
                  <button
                    type="button"
                    disabled={isRunningWorkflow}
                    onClick={() => onLoadSavedScript(saved)}
                    className="px-2.5 py-1 text-[11px] font-medium text-[#111113] dark:text-zinc-200 hover:bg-blue-600/10 cursor-pointer disabled:opacity-50"
                  >
                    {saved.name}
                  </button>
                  <button
                    type="button"
                    disabled={isRunningWorkflow}
                    aria-label={`Delete saved list ${saved.name}`}
                    onClick={() => onDeleteSavedScript(saved.id)}
                    className="px-1.5 py-1 border-l border-[#E2E2DF] dark:border-white/[0.08] text-zinc-400 hover:text-red-500 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Shared Prompt Defaults (collapsible UI fields) */}
        <div className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDefaults((v) => !v)}
            className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-[#111113] dark:text-zinc-200 cursor-pointer"
          >
            <span>Shared Prefix, Suffix &amp; Ratio</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              <span>{defaultAspectRatio}</span>
              {showDefaults ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {showDefaults && (
            <div className="px-3 pb-3 pt-1 space-y-2 border-t border-[#E2E2DF] dark:border-white/[0.08]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Shared Prefix
                  </label>
                  <input
                    type="text"
                    disabled={isRunningWorkflow}
                    value={prefix}
                    onChange={(e) => onPrefixChange(e.target.value)}
                    placeholder="Prepended to every prompt"
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Shared Suffix
                  </label>
                  <input
                    type="text"
                    disabled={isRunningWorkflow}
                    value={suffix}
                    onChange={(e) => onSuffixChange(e.target.value)}
                    placeholder="Appended to every prompt"
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_132px] gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Negative Prompt
                  </label>
                  <input
                    type="text"
                    disabled={isRunningWorkflow}
                    value={negativePrompt}
                    onChange={(e) => onNegativePromptChange(e.target.value)}
                    placeholder="lowres, blurry, watermark"
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Aspect Ratio
                  </label>
                  <select
                    aria-label="Prompt list aspect ratio"
                    disabled={isRunningWorkflow}
                    value={defaultAspectRatio}
                    onChange={(e) =>
                      onDefaultAspectRatioChange(e.target.value as AiWorkflowAspectRatio)
                    }
                    className="w-full h-8 px-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6]"
                  >
                    <option value="3:4">3:4 Portrait</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="4:3">4:3 Editorial</option>
                    <option value="16:9">16:9 Wide</option>
                    <option value="9:16">9:16 Vertical</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Subject Consistency & Reference Photo */}
        <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
              Subject Consistency
            </span>
            <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 truncate max-w-[60%]">
              {comfyWorkflowHint || activeEngineLabel}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Prompt List Subject Consistency"
            className="grid grid-cols-3 gap-1"
          >
            {AI_WORKFLOW_CONSISTENCY_OPTIONS.map((opt) => {
              const active = consistencyMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isRunningWorkflow}
                  onClick={() => onConsistencyModeChange(opt.id)}
                  title={opt.shortDesc}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold leading-tight text-center transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'border-blue-600 bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'border-[#E2E2DF] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {(showReferenceUploader || consistencyMode === 'chain-first-output') && (
            <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                  {consistencyMode === 'reference-edit'
                    ? 'Reference Photo (AI Edit Source)'
                    : 'Optional Anchor Photo (Seed #1)'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isRunningWorkflow}
                    onClick={onPasteReferenceFromClipboard}
                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Paste</span>
                  </button>
                  {referenceImageDataUrl && !isRunningWorkflow && (
                    <button
                      type="button"
                      onClick={() => onReferenceImageChange('')}
                      className="text-[11px] text-zinc-500 hover:text-red-500 font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <input
                ref={refUploadInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleRefUpload(file);
                  e.target.value = '';
                }}
              />
              {referenceImageDataUrl ? (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={referenceImageDataUrl}
                    alt="Reference subject"
                    className="w-10 h-10 rounded-md object-cover shrink-0 border border-[#E2E2DF] dark:border-white/[0.08]"
                  />
                  <span className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-snug">
                    {consistencyMode === 'reference-edit'
                      ? 'Uploaded once and reused across every prompt.'
                      : 'Prompt #1 starts from this photo and locks forward.'}
                  </span>
                </div>
              ) : consistencyMode === 'chain-first-output' && anchorOutputDataUrl ? (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-emerald-500/8 border border-emerald-500/25">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={anchorOutputDataUrl}
                    alt="Locked Image #1 anchor"
                    className="w-10 h-10 rounded-md object-cover shrink-0"
                  />
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-snug">
                    Generated #1 locked as anchor for remaining prompts.
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isRunningWorkflow}
                  onClick={() => refUploadInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-zinc-300 dark:border-white/[0.15] hover:border-blue-500/50 text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Reference Image (optional)</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Parsed Execution Queue Preview */}
        {parsed.steps.length > 0 && (
          <div
            data-testid="ps-parsed-preview"
            className="rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-[#111113] dark:text-zinc-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Execution Queue</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-blue-700 dark:text-blue-300 font-bold tabular-nums">
                <span>
                  {parsed.steps.length} prompt{parsed.steps.length === 1 ? '' : 's'}
                </span>
                {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {showPreview && (
              <div className="max-h-[220px] overflow-y-auto border-t border-[#E2E2DF] dark:border-white/[0.08] divide-y divide-[#E2E2DF] dark:divide-white/[0.06]">
                {parsed.steps.map((step) => (
                  <div key={step.id} className="px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                        #{String(step.index + 1).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono text-[9.5px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        <span>{step.aspectRatio}</span>
                        {step.operation === 'edit' && (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            EDIT
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300 whitespace-pre-line line-clamp-3 leading-snug">
                      {step.prompt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Warnings */}
        {parsed.warnings.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-200 space-y-0.5">
            {parsed.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}

        {/* Error Feedback */}
        {workflowError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/25 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{workflowError}</span>
          </div>
        )}

        {/* Execution Controls */}
        <div className="pt-1 space-y-2">
          {isRunningWorkflow ? (
            <div className="space-y-2">
              <button
                type="button"
                data-testid="ps-stop-btn"
                onClick={onStopWorkflow}
                className="w-full h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="tabular-nums">
                  Pause ({Math.min(summary.total, summary.done + summary.error + 1)}/{summary.total})
                </span>
              </button>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">{workflowProgressText || 'Executing prompts...'}</span>
                  <span className="font-mono tabular-nums shrink-0">{summary.completedPercent}%</span>
                </div>
                <progress
                  max={100}
                  value={Math.max(4, summary.completedPercent)}
                  aria-label="Prompt list progress"
                  className="w-full h-1.5 rounded-full overflow-hidden accent-blue-600 [&::-webkit-progress-bar]:bg-[#EEEEEC] dark:[&::-webkit-progress-bar]:bg-white/[0.08] [&::-webkit-progress-value]:bg-blue-600"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="ps-load-queue-btn"
                  disabled={parsed.steps.length === 0}
                  onClick={onLoadScriptQueue}
                  className="h-10 px-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/45 text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  Preview Slots
                </button>
                <button
                  type="button"
                  data-testid="ps-run-btn"
                  disabled={parsed.steps.length === 0}
                  onClick={onRunScript}
                  className="flex-1 h-10 px-4 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isSamePlanLoaded ? (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span className="tabular-nums">Resume ({summary.pending} Left)</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span className="tabular-nums">
                        Run ({parsed.totalImages}{' '}
                        {parsed.totalImages === 1 ? 'Prompt' : 'Prompts'})
                      </span>
                    </>
                  )}
                </button>
              </div>

              {(summary.done > 0 || summary.error > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {summary.error > 0 && (
                    <button
                      type="button"
                      onClick={onRetryFailedWorkflow}
                      className="flex-1 h-8 px-3 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry Failed ({summary.error})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onResetWorkflowQueue}
                    className="h-8 px-3 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-red-500/40 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset Outputs</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

PromptScriptPanel.displayName = 'PromptScriptPanel';
