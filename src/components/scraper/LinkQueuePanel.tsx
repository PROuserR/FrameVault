'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  Globe,
  Images,
  Layers,
  ListChecks,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  StepForward,
  Trash2,
  X,
} from 'lucide-react';
import {
  LINK_QUEUE_DELAY_OPTIONS,
  LINK_TASK_ACTION_OPTIONS,
  summarizeLinkQueue,
  type LinkQueueItem,
  type LinkTaskActionMode,
} from '@/utils/scraper/linkQueueLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';

interface LinkQueuePanelProps {
  items: LinkQueueItem[];
  taskGalleriesById: Record<string, ScrapedImage[]>;
  activeViewedTaskId: string | null;
  isRunning: boolean;
  isPaused: boolean;
  activeItemId: string | null;
  taskActionMode: LinkTaskActionMode;
  onTaskActionModeChange: (mode: LinkTaskActionMode) => void;
  followLinkedPages: boolean;
  onFollowLinkedPagesChange: (enabled: boolean) => void;
  delayMs: number;
  onDelayMsChange: (ms: number) => void;
  supportsFolderPicker: boolean;
  saveFolderName: string | null;
  onPickSaveFolder: () => void;
  onClearSaveFolder: () => void;
  onStartAll: () => void;
  onRunNextOne: () => void;
  onRunSingleTask: (id: string) => void;
  onViewTaskGallery: (id: string) => void;
  onViewCombinedGallery: () => void;
  onDownloadTaskZip: (id: string) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRetryFailed: () => void;
  onResetAll: () => void;
  onClearDone: () => void;
  onClearAll: () => void;
  onExportLinks: () => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, direction: 'up' | 'down') => void;
  onRenameItem: (id: string, nextTitle: string) => void;
  onLoadSamples?: () => void;
}

export const LinkQueuePanel: React.FC<LinkQueuePanelProps> = ({
  items,
  taskGalleriesById,
  activeViewedTaskId,
  isRunning,
  isPaused,
  activeItemId,
  taskActionMode,
  onTaskActionModeChange,
  followLinkedPages,
  onFollowLinkedPagesChange,
  delayMs,
  onDelayMsChange,
  supportsFolderPicker,
  saveFolderName,
  onPickSaveFolder,
  onClearSaveFolder,
  onStartAll,
  onRunNextOne,
  onRunSingleTask,
  onViewTaskGallery,
  onViewCombinedGallery,
  onDownloadTaskZip,
  onPause,
  onResume,
  onStop,
  onRetryFailed,
  onResetAll,
  onClearDone,
  onClearAll,
  onExportLinks,
  onRemoveItem,
  onMoveItem,
  onRenameItem,
  onLoadSamples,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const summary = useMemo(() => summarizeLinkQueue(items), [items]);
  const activeItem = useMemo(
    () => (activeItemId ? items.find((item) => item.id === activeItemId) || null : null),
    [items, activeItemId]
  );

  const loadedGalleriesCount = useMemo(
    () => items.filter((item) => (taskGalleriesById[item.id]?.length ?? 0) > 0).length,
    [items, taskGalleriesById]
  );
  const totalLoadedImages = useMemo(
    () => items.reduce((sum, item) => sum + (taskGalleriesById[item.id]?.length ?? 0), 0),
    [items, taskGalleriesById]
  );

  const commitRename = () => {
    if (editingId && editingDraft.trim()) {
      onRenameItem(editingId, editingDraft.trim());
    }
    setEditingId(null);
    setEditingDraft('');
  };

  return (
    <section
      aria-label="Sequential gallery extraction task queue"
      data-testid="link-queue-panel"
      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden transition-colors"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-[#E2E2DF] dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#2F6BFF] dark:text-[#3B6CFF] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
              Gallery Task Queue
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
            <span className="font-medium text-[#111113] dark:text-[#E4E4E7]">
              {summary.total} {summary.total === 1 ? 'task' : 'tasks'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{summary.done} completed</span>
            <span aria-hidden="true">·</span>
            <span>{summary.pending} queued</span>
            {summary.totalExtractedImages > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#2F6BFF] dark:text-[#3B6CFF] font-medium">
                  {summary.totalExtractedImages} full-res images
                </span>
              </>
            )}
            {summary.error > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400 font-medium">
                  {summary.error} failed
                </span>
              </>
            )}
          </div>
        </div>

        {/* Queue Execution Controls */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {isRunning ? (
            <>
              <button
                type="button"
                onClick={onPause}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </button>
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            </>
          ) : isPaused && summary.pending > 0 ? (
            <>
              <button
                type="button"
                onClick={onResume}
                data-testid="link-queue-resume-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume Tasks ({summary.pending})</span>
              </button>
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#52525B] dark:text-[#A1A1AA] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset Run</span>
              </button>
            </>
          ) : summary.pending === 0 && summary.done > 0 ? (
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-queue All</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={summary.pending === 0}
              onClick={onStartAll}
              data-testid="link-queue-start-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-45 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                Run Tasks One by One{summary.pending > 0 ? ` (${summary.pending})` : ''}
              </span>
            </button>
          )}

          {!isRunning && summary.pending > 0 && (
            <button
              type="button"
              onClick={onRunNextOne}
              data-testid="link-queue-step-btn"
              title="Run only the next pending gallery extraction task"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <StepForward className="w-3.5 h-3.5" />
              <span>Next (1)</span>
            </button>
          )}

          {loadedGalleriesCount > 1 && (
            <button
              type="button"
              onClick={onViewCombinedGallery}
              data-testid="link-queue-view-all-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
              <span>View All Galleries ({totalLoadedImages})</span>
            </button>
          )}

          {!isRunning && summary.error > 0 && (
            <button
              type="button"
              onClick={onRetryFailed}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-rose-300 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Failed ({summary.error})</span>
            </button>
          )}

          {!isRunning && summary.done > 0 && (
            <button
              type="button"
              onClick={onClearDone}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#52525B] dark:text-[#A1A1AA] rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Clear Done</span>
            </button>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={onExportLinks}
              title="Export task links as a .txt file"
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#52525B] dark:text-[#A1A1AA] rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .txt</span>
            </button>
          )}

          {!isRunning && items.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              aria-label="Clear entire gallery task queue"
              title="Clear entire gallery task queue"
              className="p-2 text-[#71717A] hover:text-rose-600 dark:hover:text-rose-400 rounded-xl hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Task Pipeline Settings Strip */}
      <div className="px-5 py-3 bg-[#F6F6F4] dark:bg-[#09090B] border-b border-[#E2E2DF] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA]">
            <span className="font-medium whitespace-nowrap">Task Action</span>
            <select
              aria-label="Action to run for each gallery task"
              data-testid="link-queue-action-select"
              value={taskActionMode}
              disabled={isRunning}
              onChange={(e) => onTaskActionModeChange(e.target.value as LinkTaskActionMode)}
              className="px-2.5 py-1.5 bg-white dark:bg-[#111114] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40 disabled:opacity-55"
            >
              {LINK_TASK_ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA]">
            <span className="font-medium whitespace-nowrap">Pace</span>
            <select
              aria-label="Delay between sequential gallery tasks"
              value={delayMs}
              disabled={isRunning}
              onChange={(e) => onDelayMsChange(Number(e.target.value))}
              className="px-2.5 py-1.5 bg-white dark:bg-[#111114] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40 disabled:opacity-55"
            >
              {LINK_QUEUE_DELAY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label
            className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
            title="Follow linked detail/photo subpages inside each webpage to recover un-shrunk full-resolution originals"
          >
            <input
              type="checkbox"
              checked={followLinkedPages}
              disabled={isRunning}
              onChange={(e) => onFollowLinkedPagesChange(e.target.checked)}
              className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
            />
            <span>Follow Linked Detail Webpages</span>
          </label>
        </div>

        {/* Save Folder Picker (for Extract + Save Images mode) */}
        {taskActionMode === 'extract-images' && supportsFolderPicker && (
          <div className="flex items-center gap-2 shrink-0">
            {saveFolderName ? (
              <div className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA]">
                <FolderOpen className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF] shrink-0" />
                <span className="font-mono text-[11px] text-[#111113] dark:text-[#F4F4F6] max-w-[180px] truncate">
                  {saveFolderName}/
                </span>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={onPickSaveFolder}
                  className="text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  Change
                </button>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={onClearSaveFolder}
                  aria-label="Reset save destination to browser downloads"
                  className="text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isRunning}
                onClick={onPickSaveFolder}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-[#111114] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg text-xs font-medium text-[#111113] dark:text-[#E4E4E7] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#71717A]" />
                <span>Save Each Gallery to Subfolder...</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Progress Bar */}
      {(isRunning || isPaused || summary.completed > 0) && summary.total > 0 && (
        <div
          data-testid="link-queue-progress"
          className="px-5 py-2.5 bg-white dark:bg-[#111114] border-b border-[#E2E2DF] dark:border-white/[0.06]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
            <div className="flex items-center gap-2 font-medium text-[#111113] dark:text-[#F4F4F6] min-w-0">
              {isRunning ? (
                <Loader2 className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF] animate-spin shrink-0" />
              ) : isPaused ? (
                <Pause className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : summary.error > 0 && summary.done === 0 ? (
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span className="truncate">
                {isRunning
                  ? activeItem
                    ? `${activeItem.progressDetail || 'Extracting full-res gallery'}: ${activeItem.title}`
                    : 'Running gallery task...'
                  : isPaused
                    ? `Paused after ${summary.completed} of ${summary.total} tasks`
                    : summary.pending === 0
                      ? `All tasks finished — ${summary.done} galleries extracted (${summary.totalExtractedImages} full-res photos)`
                      : `${summary.done} of ${summary.total} tasks completed`}
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-[#71717A] dark:text-[#A1A1AA] shrink-0">
              {summary.completed} / {summary.total} tasks · {summary.percent}%
            </span>
          </div>
          <progress
            aria-label="Sequential gallery task queue progress"
            value={summary.completed}
            max={Math.max(1, summary.total)}
            className="block w-full h-1.5 rounded-full overflow-hidden appearance-none bg-[#E2E2DF] dark:bg-white/[0.08] [&::-webkit-progress-bar]:bg-[#E2E2DF] dark:[&::-webkit-progress-bar]:bg-white/[0.08] [&::-webkit-progress-value]:bg-[#2F6BFF] dark:[&::-webkit-progress-value]:bg-[#3B6CFF] [&::-webkit-progress-value]:transition-all [&::-moz-progress-bar]:bg-[#2F6BFF]"
          />
        </div>
      )}

      {/* Task Rows or Empty State */}
      {items.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-[#EEEEEC] dark:bg-white/[0.06] flex items-center justify-center text-[#71717A] dark:text-[#A1A1AA]">
            <Images className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h3 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              No gallery tasks queued yet
            </h3>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] leading-relaxed">
              Paste multiple webpage gallery URLs above instead of scraping them one at a time. Each
              URL becomes its own full-resolution gallery extraction task that runs sequentially and
              can automatically download its full-res gallery .ZIP or images.
            </p>
          </div>
          {onLoadSamples && (
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Images className="w-3.5 h-3.5" />
              <span>Load 3 Sample Gallery Tasks</span>
            </button>
          )}
        </div>
      ) : (
        <div className="max-h-[440px] overflow-y-auto divide-y divide-[#E2E2DF] dark:divide-white/[0.06]">
          {items.map((item, idx) => {
            const isActive =
              item.status === 'extracting' ||
              item.status === 'downloading' ||
              activeItemId === item.id;
            const isEditing = editingId === item.id;
            const taskImages = taskGalleriesById[item.id] || [];
            const hasLoadedGallery = taskImages.length > 0;
            const coverThumb = taskImages[0]?.thumbnailUrl || taskImages[0]?.fullUrl || '';
            const isCurrentlyViewed = activeViewedTaskId === item.id && hasLoadedGallery;

            return (
              <div
                key={item.id}
                data-testid={`link-queue-row-${idx}`}
                data-status={item.status}
                className={`px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isActive
                    ? 'bg-[#2F6BFF]/[0.05] dark:bg-[#3B6CFF]/[0.09]'
                    : isCurrentlyViewed
                      ? 'bg-[#2F6BFF]/[0.03] dark:bg-white/[0.04]'
                      : 'bg-white dark:bg-[#111114] hover:bg-[#F6F6F4] dark:hover:bg-white/[0.03]'
                }`}
              >
                {/* Left: Task Number + Cover Thumb + Title & URL */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="font-mono text-[11px] tabular-nums text-[#71717A] w-6 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <div className="w-11 h-8 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] overflow-hidden flex items-center justify-center shrink-0">
                    {coverThumb ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={coverThumb}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-[#71717A] dark:text-[#A1A1AA]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editingDraft}
                        autoFocus
                        aria-label={`Edit task name for ${item.title}`}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitRename();
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                            setEditingDraft('');
                          }
                        }}
                        onBlur={commitRename}
                        className="w-full max-w-sm px-2 py-0.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#2F6BFF] rounded text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate"
                          title={item.title}
                        >
                          {item.title}
                        </span>
                        {!isRunning && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingDraft(item.title);
                            }}
                            aria-label={`Rename task ${item.title}`}
                            title="Rename gallery task (used for archive/folder name)"
                            className="p-0.5 text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA] hover:text-[#2F6BFF] dark:hover:text-[#3B6CFF] truncate max-w-full mt-0.5"
                      title={item.url}
                    >
                      <span className="truncate">{item.url}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                    </a>

                    {item.status === 'error' && item.error && (
                      <p
                        className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 truncate"
                        title={item.error}
                      >
                        {item.error}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Unboxed Status + Per-Task Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="font-mono text-[11px] tabular-nums text-right">
                    {(item.status === 'extracting' || item.status === 'downloading') && (
                      <span className="inline-flex items-center gap-1.5 text-[#2F6BFF] dark:text-[#3B6CFF] font-semibold">
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        <span className="max-w-[180px] truncate">
                          {item.progressDetail ||
                            (item.status === 'extracting'
                              ? 'Extracting gallery...'
                              : 'Downloading gallery...')}
                        </span>
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <Check className="w-3 h-3 shrink-0" />
                        <span>
                          {item.extractedCount ?? 0} full-res
                          {item.downloadedAs === 'zip'
                            ? ' · .ZIP saved'
                            : item.downloadedAs === 'folder'
                              ? ' · Folder saved'
                              : item.downloadedAs === 'images'
                                ? ' · Saved'
                                : ''}
                        </span>
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span
                        className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold"
                        title={item.error}
                      >
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>Failed</span>
                      </span>
                    )}
                    {item.status === 'pending' && (
                      <span className="text-[#71717A] dark:text-[#A1A1AA]">Queued</span>
                    )}
                    {item.status === 'skipped' && (
                      <span className="text-[#71717A] dark:text-[#A1A1AA]">Skipped</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {hasLoadedGallery && (
                      <>
                        <button
                          type="button"
                          onClick={() => onViewTaskGallery(item.id)}
                          data-testid={`link-queue-view-row-${idx}`}
                          title="Inspect this task's extracted full-resolution gallery below"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            isCurrentlyViewed
                              ? 'bg-[#2F6BFF] text-white'
                              : 'bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] text-[#111113] dark:text-[#F4F4F6]'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isCurrentlyViewed ? 'Viewing' : 'View'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => onDownloadTaskZip(item.id)}
                          aria-label={`Download full-res ZIP for ${item.title}`}
                          title="Download this task's full-res gallery as .ZIP"
                          className="p-1.5 rounded-lg text-[#52525B] dark:text-[#A1A1AA] hover:text-[#2F6BFF] dark:hover:text-[#3B6CFF] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => onRunSingleTask(item.id)}
                      aria-label={`Run gallery task ${item.title}`}
                      title={hasLoadedGallery ? 'Re-extract & run this task' : 'Run this task now'}
                      className="p-1.5 rounded-lg text-[#52525B] dark:text-[#A1A1AA] hover:text-[#2F6BFF] dark:hover:text-[#3B6CFF] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isRunning || idx === 0}
                      onClick={() => onMoveItem(item.id, 'up')}
                      aria-label={`Move task ${item.title} up`}
                      title="Move task up"
                      className="p-1.5 rounded-lg text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isRunning || idx === items.length - 1}
                      onClick={() => onMoveItem(item.id, 'down')}
                      aria-label={`Move task ${item.title} down`}
                      title="Move task down"
                      className="p-1.5 rounded-lg text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isActive}
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove task ${item.title}`}
                      title="Remove task from queue"
                      className="p-1.5 rounded-lg text-[#71717A] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
