'use client';

import React, { type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Dices,
  History,
  Loader2,
  MessageCircle,
  Palette,
  Search,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  IMAGE_GEN_STYLE_CATEGORIES,
  IMAGE_GEN_STYLE_INTENSITIES,
  IMAGE_GEN_STYLES,
  type ImageGenStyleCategory,
  type ImageGenStyleIntensity,
  type ImageGenStylePreset,
  MAX_ACTIVE_IMAGE_STYLES,
} from '@/utils/image-gen/imageGenStyles';
import type { ImageGenGenerationMode } from '@/utils/image-gen/localImageGenConfig';
import type { PromptVariationItem } from '@/utils/image-gen/promptArchitectLogic';
import type { ImageGenUiMode, PromptHistoryEntry } from '@/utils/image-gen/imageGenUxLogic';

export interface PromptStylesAndDirectorSectionProps {
  uiMode: ImageGenUiMode;
  mode: ImageGenGenerationMode;
  prompt: string;
  setPrompt: Dispatch<SetStateAction<string>>;
  initImageDataUrl: string;
  isGenerating: boolean;
  isHistoryOpen: boolean;
  setIsHistoryOpen: Dispatch<SetStateAction<boolean>>;
  promptHistory: PromptHistoryEntry[];
  handleRestoreHistoryEntry: (entry: PromptHistoryEntry) => void;
  handleSurpriseMix: () => void;
  handleGenerate: () => Promise<void>;
  onOpenChatForPrompt?: (seedPrompt: string, initImageDataUrl?: string) => void;
  isEnhancingPrompt: boolean;
  promptAbortRef: MutableRefObject<AbortController | null>;
  promptEnhanceStatus: string;
  activeChatLlmLabel: string;
  handleRunPromptArchitect: (action: 'expand' | 'variations') => Promise<void>;
  promptDirectorError: string | null;
  promptDirectorNotice: { sourceLabel: string; rationale: string } | null;
  setPromptDirectorNotice: Dispatch<
    SetStateAction<{ sourceLabel: string; rationale: string } | null>
  >;
  hasPromptUndoSnapshot: boolean;
  handleUndoPromptEnhancement: () => void;
  promptVariations: PromptVariationItem[];
  setPromptVariations: Dispatch<SetStateAction<PromptVariationItem[]>>;
  applyDirectorSuggestion: (suggestion: {
    prompt: string;
    negativePrompt?: string;
    styleIds?: string[];
    intensity?: ImageGenStyleIntensity;
    aspectRatio?: '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
    rationale?: string;
    sourceLabel: string;
  }) => void;
  selectedStyleIds: string[];
  setSelectedStyleIds: Dispatch<SetStateAction<string[]>>;
  styleSearchQuery: string;
  setStyleSearchQuery: Dispatch<SetStateAction<string>>;
  activeStyleCategory: ImageGenStyleCategory;
  setActiveStyleCategory: Dispatch<SetStateAction<ImageGenStyleCategory>>;
  visibleStylePresets: ImageGenStylePreset[];
  selectedStylePresets: ImageGenStylePreset[];
  handleToggleStyle: (styleId: string) => void;
  styleIntensity: ImageGenStyleIntensity;
  setStyleIntensity: Dispatch<SetStateAction<ImageGenStyleIntensity>>;
  compiledPrompt: string;
  handleApplyCompiledPromptToBox: () => void;
}

export const PromptStylesAndDirectorSection: React.FC<PromptStylesAndDirectorSectionProps> = ({
  uiMode,
  mode,
  prompt,
  setPrompt,
  initImageDataUrl,
  isGenerating,
  isHistoryOpen,
  setIsHistoryOpen,
  promptHistory,
  handleRestoreHistoryEntry,
  handleSurpriseMix,
  handleGenerate,
  onOpenChatForPrompt,
  isEnhancingPrompt,
  promptAbortRef,
  promptEnhanceStatus,
  activeChatLlmLabel,
  handleRunPromptArchitect,
  promptDirectorError,
  promptDirectorNotice,
  setPromptDirectorNotice,
  hasPromptUndoSnapshot,
  handleUndoPromptEnhancement,
  promptVariations,
  setPromptVariations,
  applyDirectorSuggestion,
  selectedStyleIds,
  setSelectedStyleIds,
  styleSearchQuery,
  setStyleSearchQuery,
  activeStyleCategory,
  setActiveStyleCategory,
  visibleStylePresets,
  selectedStylePresets,
  handleToggleStyle,
  styleIntensity,
  setStyleIntensity,
  compiledPrompt,
  handleApplyCompiledPromptToBox,
}) => {
  return (
    <>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="img-gen-prompt"
            className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap"
          >
            Prompt
          </label>
          <div className="relative flex flex-wrap items-center gap-2 shrink-0">
            {uiMode === 'pro' && (
              <>
                <button
                  type="button"
                  data-testid="img-gen-history-btn"
                  onClick={() => setIsHistoryOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                  title="Restore recent prompts & seeds"
                >
                  <History className="w-3 h-3" />
                  <span>History{promptHistory.length > 0 ? ` (${promptHistory.length})` : ''}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSurpriseMix}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                  title="Load an unexpected scene prompt paired with curated artistic styles"
                >
                  <Dices className="w-3 h-3" />
                  <span>Surprise Mix</span>
                </button>
                {onOpenChatForPrompt && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenChatForPrompt(
                        prompt.trim(),
                        mode === 'img2img' ? initImageDataUrl : undefined
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                    title="Open the Assistant to brainstorm prompts or multi-shot workflows and send them back here"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>Draft in Chat</span>
                  </button>
                )}
              </>
            )}
            {prompt && (
              <button
                type="button"
                onClick={() => setPrompt('')}
                className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            )}

            {uiMode === 'pro' && isHistoryOpen && (
              <div
                data-testid="img-gen-history-popover"
                className="absolute right-0 top-full mt-1.5 z-30 w-80 max-w-[90vw] bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.14] rounded-xl shadow-2xl p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-bold text-[#111113] dark:text-[#F4F4F6]">
                    Recent Prompts &amp; Seeds
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsHistoryOpen(false)}
                    aria-label="Close prompt history"
                    className="text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {promptHistory.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 px-1 py-2">
                    Generated prompts and seeds appear here automatically for 1-click recall.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {promptHistory.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleRestoreHistoryEntry(item)}
                        className="w-full text-left p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/45 transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                          <span>{item.mode === 'img2img' ? 'AI Edit' : 'Text to Image'}</span>
                          <span>Seed {item.seed}</span>
                        </div>
                        <div className="text-[11px] text-[#111113] dark:text-zinc-200 line-clamp-2 leading-snug">
                          {item.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <textarea
          id="img-gen-prompt"
          rows={uiMode === 'simple' ? 4 : 3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleGenerate();
            }
          }}
          placeholder={
            uiMode === 'simple'
              ? mode === 'img2img'
                ? 'Describe the edits AI should make to your image... (Ctrl/Cmd + Enter)'
                : 'Describe what you want to create... (Ctrl/Cmd + Enter)'
              : 'Describe your shot, tweak a draft from Chat, or click AI Enhance... (Ctrl/Cmd + Enter)'
          }
          className="w-full p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-xs sm:text-[13px] leading-relaxed text-[#111113] dark:text-[#F4F4F6] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y"
        />

        {uiMode === 'pro' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {isEnhancingPrompt ? (
                  <button
                    type="button"
                    onClick={() => promptAbortRef.current?.abort()}
                    className="h-7 px-2.5 rounded-lg border border-red-500/35 bg-red-500/10 text-[11px] font-semibold text-red-600 dark:text-red-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="llm-enhance-prompt-btn"
                      onClick={() => void handleRunPromptArchitect('expand')}
                      disabled={isGenerating}
                      title="Expand your idea (or AI Edit reference photo) into an art-directed prompt + matching styles via the linked Chat LLM"
                      className="h-7 px-2.5 rounded-lg bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>
                        {mode === 'img2img' && initImageDataUrl
                          ? 'Describe Photo Prompt'
                          : 'AI Enhance Prompt'}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="llm-3-ideas-btn"
                      onClick={() => void handleRunPromptArchitect('variations')}
                      disabled={isGenerating}
                      title="Generate 3 distinct prompt & style concepts using the linked Chat LLM"
                      className="h-7 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/40 text-[11px] font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span>3 Concepts</span>
                    </button>
                  </>
                )}
              </div>

              <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate max-w-full">
                {promptEnhanceStatus || `LLM: ${activeChatLlmLabel}`}
              </span>
            </div>

            {promptDirectorError && (
              <div
                role="alert"
                className="flex items-start gap-2 px-3 py-2 rounded-lg bg-red-500/8 border border-red-500/25 text-[11px] text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{promptDirectorError}</span>
              </div>
            )}

            {promptDirectorNotice && (
              <div className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg bg-blue-600/8 border border-blue-600/20 text-[11px] text-[#111113] dark:text-zinc-200">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-blue-700 dark:text-blue-300 truncate">
                    {promptDirectorNotice.sourceLabel}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-snug">
                    {promptDirectorNotice.rationale}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasPromptUndoSnapshot && (
                    <button
                      type="button"
                      onClick={handleUndoPromptEnhancement}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E2E2DF] dark:border-white/[0.12] bg-white dark:bg-[#18181D] text-[10px] font-semibold hover:border-blue-500/40 cursor-pointer"
                    >
                      <Undo2 className="w-2.5 h-2.5" />
                      <span>Undo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPromptDirectorNotice(null)}
                    aria-label="Dismiss prompt note"
                    className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {promptVariations.length > 0 && (
              <div className="p-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#111113] dark:text-zinc-200">
                    LLM Prompt Concepts (Click to load)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPromptVariations([])}
                    className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="space-y-1.5">
                  {promptVariations.map((variant, idx) => (
                    <button
                      key={`${variant.title}-${idx}`}
                      type="button"
                      data-testid={`llm-variation-card-${idx}`}
                      onClick={() => {
                        applyDirectorSuggestion({
                          ...variant,
                          rationale: `Loaded concept "${variant.title}".`,
                          sourceLabel: activeChatLlmLabel,
                        });
                        setPromptVariations([]);
                      }}
                      className="w-full p-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] hover:border-blue-500/50 text-left transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                          {variant.title}
                        </span>
                        {variant.aspectRatio && (
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {variant.aspectRatio}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-snug">
                        {variant.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {uiMode === 'pro' && (
        <div className="p-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Palette className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap">
                Prompt Styles
              </span>
              <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                {selectedStyleIds.length}/{MAX_ACTIVE_IMAGE_STYLES}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(styleSearchQuery.trim() || activeStyleCategory !== 'all') && (
                <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {visibleStylePresets.length}/{IMAGE_GEN_STYLES.length}
                </span>
              )}
              {selectedStyleIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedStyleIds([])}
                  className="text-[11px] font-medium text-slate-500 hover:text-red-500 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
                >
                  Clear Styles
                </button>
              )}
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={styleSearchQuery}
              onChange={(e) => setStyleSearchQuery(e.target.value)}
              aria-label="Filter prompt styles"
              placeholder={`Search ${IMAGE_GEN_STYLES.length} styles (e.g. anime, cyberpunk, polaroid)...`}
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-[#111113] dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {styleSearchQuery && (
              <button
                type="button"
                onClick={() => setStyleSearchQuery('')}
                aria-label="Clear style search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Style Categories"
            className="flex flex-wrap items-center gap-1"
          >
            {IMAGE_GEN_STYLE_CATEGORIES.map((category) => {
              const isActive = activeStyleCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveStyleCategory(category.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] border border-[#E2E2DF] dark:border-white/[0.12] shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {category.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5 max-h-[244px] overflow-y-auto pr-0.5">
            {visibleStylePresets.length > 0 ? (
              visibleStylePresets.map((style) => {
                const isSelected = selectedStyleIds.includes(style.id);
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleToggleStyle(style.id)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600/10 text-[#111113] dark:text-[#F4F4F6]'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-[#111113] dark:text-zinc-200 hover:border-slate-300 dark:hover:border-white/20'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className="grid grid-cols-3 h-1 w-full rounded-[2px] overflow-hidden gap-0.5"
                    >
                      {style.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-full w-full"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span className="text-[11px] font-semibold leading-tight truncate">
                          {style.name}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400 truncate">
                        {style.tagline}
                      </p>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="col-span-2 py-4 px-3 rounded-lg border border-dashed border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-center space-y-1.5">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  No styles match &ldquo;{styleSearchQuery.trim()}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStyleSearchQuery('');
                    setActiveStyleCategory('all');
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Reset style filters
                </button>
              </div>
            )}
          </div>

          {selectedStyleIds.length > 0 && (
            <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Style Strength
                </span>
                <div
                  role="radiogroup"
                  aria-label="Style Strength"
                  className="inline-flex p-0.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
                >
                  {IMAGE_GEN_STYLE_INTENSITIES.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={styleIntensity === opt.id}
                      title={opt.hint}
                      onClick={() => setStyleIntensity(opt.id)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        styleIntensity === opt.id
                          ? 'bg-[#111113] text-white dark:bg-blue-600'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate">
                    Active Stack: {selectedStylePresets.map((s) => s.name).join(' + ')}
                  </span>
                  {compiledPrompt && (
                    <button
                      type="button"
                      onClick={handleApplyCompiledPromptToBox}
                      className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      title="Bake styled text directly into your Prompt box so you can customize every word"
                    >
                      Apply to Box
                    </button>
                  )}
                </div>
                <p
                  data-testid="compiled-prompt-preview"
                  className="text-[11px] leading-relaxed text-[#111113] dark:text-zinc-200 line-clamp-3"
                >
                  {compiledPrompt
                    ? compiledPrompt
                    : 'Enter a subject above to preview the stylized generation prompt.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
