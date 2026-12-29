'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  ImagePlus,
  Loader2,
  Palette,
  RotateCcw,
  ScanSearch,
  Settings,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  VISUAL_SEARCH_MODES,
  buildSuggestedSearchQueries,
  type VisualSearchEngine,
  type VisualSearchIndexStats,
  type VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
import { imageSourceToCompactDataUrl } from '@/utils/gallery/visualSearchClient';
import type { LocalLlmVisualBackendInfo } from '@/utils/gallery/localLlmVisualSearchLogic';
import type { LocalLlmVisualProgress } from '@/utils/gallery/localLlmVisualSearch';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

export interface VisualReferencePreview {
  kind: 'gallery' | 'upload';
  label: string;
  previewUrl: string;
  galleryItemId?: string;
  uploadedDataUrl?: string;
}

export interface VisualSearchActiveSummary {
  querySummary: string;
  matchCount: number;
  durationMs: number;
  engineUsed: VisualSearchEngine;
  aiReranked: boolean;
  newlyEmbeddedCount: number;
  reusedFromCacheCount: number;
  warning?: string;
}

interface GalleryVisualSearchBarProps {
  query: string;
  mode: VisualSearchMode;
  engine: VisualSearchEngine;
  minScore: number;
  reference: VisualReferencePreview | null;
  availableTags: string[];
  totalPhotoCount: number;
  isSearching: boolean;
  isIndexing: boolean;
  error: string | null;
  activeSummary: VisualSearchActiveSummary | null;
  indexStats: VisualSearchIndexStats | null;
  localLlmBackend?: LocalLlmVisualBackendInfo;
  progress?: LocalLlmVisualProgress | null;
  onChangeQuery: (value: string) => void;
  onChangeMode: (mode: VisualSearchMode) => void;
  onChangeEngine: (engine: VisualSearchEngine) => void;
  onChangeMinScore: (minScore: number) => void;
  onSetReference: (ref: VisualReferencePreview | null) => void;
  onSubmitSearch: (override?: {
    query?: string;
    mode?: VisualSearchMode;
    engine?: VisualSearchEngine;
    reference?: VisualReferencePreview | null;
    minScore?: number;
  }) => void;
  onCancelSearch?: () => void;
  onIndexAll: () => void;
  onClearIndex: () => void;
  onClearSearch: () => void;
  onClosePanel: () => void;
}

export const GalleryVisualSearchBar: React.FC<GalleryVisualSearchBarProps> = ({
  query,
  mode,
  engine,
  minScore,
  reference,
  availableTags,
  totalPhotoCount,
  isSearching,
  isIndexing,
  error,
  activeSummary,
  indexStats,
  localLlmBackend,
  progress,
  onChangeQuery,
  onChangeMode,
  onChangeEngine,
  onChangeMinScore,
  onSetReference,
  onSubmitSearch,
  onCancelSearch,
  onIndexAll,
  onClearIndex,
  onClearSearch,
  onClosePanel,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingRef, setIsDraggingRef] = useState(false);

  const openAiSettings = () => {
    useWorkspaceStore.getState().setActiveTab('settings');
  };

  const suggestedQueries = buildSuggestedSearchQueries(availableTags);

  const handleReferenceFile = async (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const dataUrl = await imageSourceToCompactDataUrl(file, 384);
    if (!dataUrl) return;
    const nextRef: VisualReferencePreview = {
      kind: 'upload',
      label: file.name || 'Reference image',
      previewUrl: dataUrl,
      uploadedDataUrl: dataUrl,
    };
    onSetReference(nextRef);
    onSubmitSearch({ reference: nextRef });
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        await handleReferenceFile(file);
      }
    }
  };

  const canSearch = Boolean(query.trim() || reference) && totalPhotoCount > 0;
  const effectiveIndexed = indexStats?.totalIndexed ?? 0;

  return (
    <div
      data-testid="gallery-visual-search-panel"
      onPaste={handlePaste}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingRef(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingRef(false);
      }}
      onDrop={async (e) => {
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          setIsDraggingRef(false);
          const first = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
          if (first) await handleReferenceFile(first);
        }
      }}
      className={`px-3.5 py-3 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2.5 text-xs transition-colors ${
        isDraggingRef
          ? 'bg-blue-600/[0.08] ring-1 ring-inset ring-blue-500/45'
          : 'bg-blue-500/[0.025] dark:bg-blue-400/[0.03]'
      }`}
    >
      {/* Top Row: Natural-Language Query + Reference Upload + Search CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 min-w-0 flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <ScanSearch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="visual-search-input"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canSearch && !isSearching) {
                  e.preventDefault();
                  onSubmitSearch();
                }
              }}
              placeholder={
                reference
                  ? 'Optional refinement — e.g. warmer light, same style, outdoors...'
                  : 'Describe images — e.g. "red sports cars", "warm portraits", "glass atrium"...'
              }
              aria-label="Natural language visual search"
              className="w-full h-9 pl-8 pr-8 rounded-xl bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.12] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {query && (
              <button
                type="button"
                onClick={() => onChangeQuery('')}
                aria-label="Clear visual search text"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              void handleReferenceFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload, drop, or paste a reference image"
            data-testid="visual-search-ref-upload"
            className="h-9 px-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.12] bg-white dark:bg-[#09090B] text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-blue-500/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{reference ? 'Change Ref' : 'Reference'}</span>
          </button>

          {isSearching && onCancelSearch ? (
            <button
              type="button"
              data-testid="visual-search-stop"
              onClick={onCancelSearch}
              className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="visual-search-submit"
              disabled={!canSearch || isSearching || isIndexing}
              onClick={() => onSubmitSearch()}
              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              {isSearching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : engine === 'local-llm' ? (
                <Bot className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isSearching ? 'Searching...' : 'Search'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClosePanel}
            aria-label="Close visual search panel"
            className="h-9 w-8 rounded-xl border border-transparent hover:border-[#E2E2DF] dark:hover:border-white/[0.12] text-zinc-500 hover:text-[#111113] dark:hover:text-white inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Reference Image Chip */}
      {reference && (
        <div
          data-testid="visual-search-ref-chip"
          className="inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-xl bg-white dark:bg-[#09090B]/90 border border-blue-500/40 shadow-xs"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={reference.previewUrl}
            alt={reference.label}
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-black/10 dark:border-white/10"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate max-w-[190px]">
              {reference.label}
            </div>
            <div className="text-[10px] text-blue-600 dark:text-blue-400">
              {reference.kind === 'gallery' ? 'Gallery reference' : 'Uploaded reference'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSetReference(null)}
            aria-label="Remove reference image"
            className="ml-1 p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Controls Row: Focus Mode + Engine + Min Match + Index Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Focus Mode Segmented Control */}
          <div
            role="group"
            aria-label="Visual search focus mode"
            className="inline-flex items-center p-0.5 rounded-xl bg-white/80 dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]"
          >
            {VISUAL_SEARCH_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.description}
                  aria-pressed={active}
                  onClick={() => {
                    onChangeMode(m.id);
                    if (canSearch && activeSummary) {
                      onSubmitSearch({ mode: m.id });
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Engine Switch: AI + Visual vs Local LLM vs Local Color */}
          <div
            role="group"
            aria-label="Visual search engine"
            className="inline-flex flex-wrap items-center p-0.5 rounded-xl bg-white/80 dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1]"
          >
            <button
              type="button"
              data-testid="visual-engine-hybrid"
              aria-pressed={engine === 'hybrid'}
              onClick={() => onChangeEngine('hybrid')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                engine === 'hybrid'
                  ? 'bg-[#111113] dark:bg-white/[0.14] text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>AI + Visual</span>
            </button>
            <button
              type="button"
              data-testid="visual-engine-local-llm"
              aria-pressed={engine === 'local-llm'}
              onClick={() => onChangeEngine('local-llm')}
              title="Run vision search using your configured Local LLM (Ollama, LM Studio, llama.cpp, or Gemma 4 E2B)"
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                engine === 'local-llm'
                  ? 'bg-[#111113] dark:bg-white/[0.14] text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Bot className="w-3 h-3" />
              <span>Local LLM</span>
            </button>
            <button
              type="button"
              data-testid="visual-engine-local"
              aria-pressed={engine === 'local'}
              onClick={() => onChangeEngine('local')}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                engine === 'local'
                  ? 'bg-[#111113] dark:bg-white/[0.14] text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              <Palette className="w-3 h-3" />
              <span>Local Color</span>
            </button>
          </div>

          {/* Minimum Score Filter */}
          <select
            aria-label="Minimum visual match score"
            value={minScore}
            onChange={(e) => onChangeMinScore(Number(e.target.value))}
            className="h-7 px-2 rounded-lg bg-white dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] font-medium text-[#111113] dark:text-[#F4F4F6] cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value={70}>Above 70%</option>
            <option value={80}>Above 80%</option>
            <option value={90}>Above 90%</option>
          </select>
        </div>

        {/* Right: Persisted Index Controls */}
        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          <span title="Cached visual fingerprints and embeddings stored in local SQLite">
            {effectiveIndexed} indexed
            {indexStats && indexStats.withEmbeddings > 0 ? ` · ${indexStats.withEmbeddings} AI` : ''}
          </span>
          {totalPhotoCount > 0 && (
            <button
              type="button"
              disabled={isIndexing || isSearching}
              onClick={onIndexAll}
              className="font-sans font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
            >
              {isIndexing && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>{isIndexing ? 'Indexing...' : 'Pre-Index'}</span>
            </button>
          )}
          {effectiveIndexed > 0 && (
            <button
              type="button"
              onClick={onClearIndex}
              title="Clear cached visual search index"
              aria-label="Clear visual search index"
              className="p-1 rounded-md text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Active Local LLM Model Indicator */}
      {engine === 'local-llm' && localLlmBackend && (
        <div
          data-testid="visual-search-local-llm-status"
          className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
            localLlmBackend.canRunLocalVision
              ? 'bg-white/75 dark:bg-white/[0.04] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Bot className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold truncate">
              {localLlmBackend.canRunLocalVision
                ? `Active model: ${localLlmBackend.displayName}`
                : localLlmBackend.setupHint || localLlmBackend.displayName}
            </span>
          </div>
          <button
            type="button"
            onClick={openAiSettings}
            className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
          >
            <Settings className="w-3 h-3" />
            <span>AI Settings</span>
          </button>
        </div>
      )}

      {/* Live Progress Bar for Local LLM Inspection */}
      {progress && (isSearching || isIndexing) && (
        <div
          data-testid="visual-search-progress"
          className="px-3 py-2 rounded-xl bg-white/80 dark:bg-white/[0.04] border border-blue-500/25 space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-[#111113] dark:text-[#F4F4F6] inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
              <span>
                {isIndexing ? 'Indexing' : 'Inspecting'} {progress.completed} / {progress.total} via{' '}
                {progress.backendLabel}
                {!isIndexing ? ` · ${progress.matchesFound} matched >${minScore}%` : ''}
              </span>
            </span>
            {onCancelSearch && (
              <button
                type="button"
                onClick={onCancelSearch}
                className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Stop
              </button>
            )}
          </div>
          <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{
                width: `${Math.max(4, Math.min(100, Math.round((progress.completed / Math.max(1, progress.total)) * 100)))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Starter Natural-Language Suggestions (when idle) */}
      {!activeSummary && !error && !reference && !progress && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">Try:</span>
          {suggestedQueries.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                onChangeQuery(sample);
                onSubmitSearch({ query: sample });
              }}
              className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-white/[0.06] border border-[#E2E2DF] dark:border-white/[0.1] text-[11px] text-zinc-700 dark:text-zinc-300 hover:border-blue-500/50 hover:text-blue-600 dark:hover:text-blue-300 cursor-pointer transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          data-testid="visual-search-error"
          className="flex flex-wrap items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1 min-w-[180px]">{error}</span>
          <div className="flex items-center gap-2 shrink-0">
            {engine === 'hybrid' && (
              <button
                type="button"
                onClick={() => {
                  onChangeEngine('local-llm');
                  onSubmitSearch({ engine: 'local-llm' });
                }}
                className="font-semibold underline cursor-pointer"
              >
                Try Local LLM
              </button>
            )}
            {engine === 'local-llm' && (
              <button
                type="button"
                onClick={openAiSettings}
                className="font-semibold underline cursor-pointer"
              >
                AI Settings
              </button>
            )}
            {engine !== 'local' && (
              <button
                type="button"
                onClick={() => {
                  onChangeEngine('local');
                  onSubmitSearch({ engine: 'local' });
                }}
                className="font-semibold underline cursor-pointer"
              >
                Try Local Color
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Results Summary Banner */}
      {activeSummary && (
        <div
          data-testid="visual-search-summary"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-blue-600/[0.08] dark:bg-blue-500/[0.14] border border-blue-500/25 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span className="font-semibold text-[#111113] dark:text-white truncate">
              {activeSummary.querySummary}
            </span>
            <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
              {activeSummary.matchCount} {activeSummary.matchCount === 1 ? 'match' : 'matches'} · &gt;{minScore}% · {(activeSummary.durationMs / 1000).toFixed(1)}s
              {activeSummary.engineUsed === 'local-llm'
                ? ' · Local LLM'
                : activeSummary.aiReranked
                  ? ' · AI Verified'
                  : activeSummary.engineUsed === 'local'
                    ? ' · Local Color'
                    : ' · Semantic + Color'}
            </span>
          </div>
          <button
            type="button"
            data-testid="visual-search-clear"
            onClick={onClearSearch}
            className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset View</span>
          </button>
        </div>
      )}
    </div>
  );
};
