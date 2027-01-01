'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  isTerminalJobStatus,
  type ClientPipelineStatusItem,
  type JobCenterFilter,
} from '@/utils/core/backgroundJobTypes';
import {
  filterAndSortBackgroundJobs,
  formatCompactByteSize,
  formatJobDuration,
  formatWorkloadLanes,
  getJobKindLabel,
  summarizeJobCounts,
} from '@/utils/core/jobCenterLogic';
import { useBackgroundJobs } from '@/hooks/useBackgroundJobs';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import type { WorkspaceTabId } from '@/components/layout/Header';

interface JobCenterDrawerProps {
  clientPipelines: ClientPipelineStatusItem[];
  onNavigateTab?: (tab: WorkspaceTabId) => void;
  onNotify?: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

const FILTER_TABS: Array<{ id: JobCenterFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Done' },
  { id: 'issues', label: 'Issues' },
];

export const JobCenterDrawer: React.FC<JobCenterDrawerProps> = ({
  clientPipelines,
  onNavigateTab,
  onNotify,
}) => {
  const {
    jobs,
    workload,
    workers,
    isSyncing,
    isDrawerOpen,
    closeDrawer,
    syncJobs,
    cancelJob,
    cancelAllJobs,
    clearTerminalJobs,
    dismissJob,
  } = useBackgroundJobs();

  const [filter, setFilter] = useState<JobCenterFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLanes, setShowLanes] = useState(true);
  const [isCancellingAll, setIsCancellingAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const summary = useMemo(
    () => summarizeJobCounts(jobs, clientPipelines),
    [jobs, clientPipelines]
  );

  const filteredJobs = useMemo(
    () => filterAndSortBackgroundJobs(jobs, filter, searchQuery),
    [jobs, filter, searchQuery]
  );

  const formattedLanes = useMemo(
    () => formatWorkloadLanes(workload?.lanes),
    [workload?.lanes]
  );

  const visibleClientPipelines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clientPipelines.filter((item) => {
      if (filter === 'active' && item.status !== 'running' && item.status !== 'paused') {
        return false;
      }
      if (filter === 'completed' && item.status !== 'completed') {
        return false;
      }
      if (filter === 'issues' && item.status !== 'cancelled' && item.status !== 'error') {
        return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [clientPipelines, filter, searchQuery]);

  // Keep drawer synchronized with server job queue and update elapsed timers when open
  useEffect(() => {
    if (!isDrawerOpen) return;
    void syncJobs();
    const syncInterval = setInterval(() => {
      setNowMs(Date.now());
      void syncJobs();
    }, 3000);

    return () => clearInterval(syncInterval);
  }, [isDrawerOpen, syncJobs]);

  // Escape closes slide-over drawer
  useEffect(() => {
    if (!isDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  const handleCancelSingle = async (jobId: string, title: string) => {
    const updated = await cancelJob(jobId);
    if (updated) {
      onNotify?.(`Cancelled "${title}".`, {
        variant: 'info',
        title: 'Job Cancelled',
      });
    }
  };

  const handleCancelAll = async () => {
    if (isCancellingAll) return;
    setIsCancellingAll(true);
    try {
      for (const pipeline of clientPipelines) {
        if ((pipeline.status === 'running' || pipeline.status === 'paused') && pipeline.onCancel) {
          pipeline.onCancel();
        }
      }
      await cancelAllJobs();
      onNotify?.('Cancelled all active background jobs and transfers.', {
        variant: 'info',
        title: 'Jobs Cancelled',
      });
    } finally {
      setIsCancellingAll(false);
    }
  };

  const handleClearFinished = async () => {
    for (const pipeline of clientPipelines) {
      if (
        (pipeline.status === 'completed' ||
          pipeline.status === 'cancelled' ||
          pipeline.status === 'error') &&
        pipeline.onDismiss
      ) {
        pipeline.onDismiss();
      }
    }
    await clearTerminalJobs();
    onNotify?.('Cleared finished job records.', {
      variant: 'success',
      title: 'Queue Cleared',
    });
  };

  const hasTerminalJobs =
    summary.completed > 0 ||
    summary.issues > 0 ||
    clientPipelines.some(
      (p) => p.status === 'completed' || p.status === 'cancelled' || p.status === 'error'
    );

  return (
    <AnimatePresence>
      {isDrawerOpen && (
        <div
          key="job-center-root"
          className="fixed inset-0 z-50 flex justify-end"
          role="presentation"
        >
          {/* Backdrop */}
          <m.div
            key="job-center-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={closeDrawer}
            aria-hidden="true"
            className="fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-[2px]"
          />

          {/* Slide-Over Panel */}
          <m.aside
            key="job-center-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="job-center-title"
            data-testid="job-center-drawer"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            className="relative z-10 w-full max-w-[460px] h-full flex flex-col fv-glass border-l border-[var(--fv-border)] shadow-2xl text-[#111113] dark:text-[#F4F4F6]"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--fv-border)] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600/10 border border-blue-600/20 flex items-center justify-center shrink-0">
                  <Activity
                    className={`w-4 h-4 text-blue-600 dark:text-blue-400 ${
                      summary.totalActive > 0 ? 'animate-pulse' : ''
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <h2
                    id="job-center-title"
                    className="font-display text-sm sm:text-base font-bold tracking-tight truncate"
                  >
                    Job Center &amp; Workers
                  </h2>
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
                    {summary.totalActive > 0
                      ? `${summary.running + summary.activeClient} running${
                          summary.queued > 0 ? ` · ${summary.queued} queued` : ''
                        }`
                      : 'Idle'}
                    {workload?.memoryMb ? ` · ${workload.memoryMb.rss} MB RSS` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void syncJobs()}
                  disabled={isSyncing}
                  aria-label="Refresh background jobs"
                  title="Refresh queue & telemetry"
                  className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close Job Center"
                  className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="px-4 sm:px-5 py-3 border-b border-[var(--fv-border)] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Filter jobs by status"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]"
                >
                  {FILTER_TABS.map((tab) => {
                    const active = filter === tab.id;
                    const badgeCount =
                      tab.id === 'all'
                        ? summary.totalServer + clientPipelines.length
                        : tab.id === 'active'
                          ? summary.totalActive
                          : tab.id === 'completed'
                            ? summary.completed
                            : summary.issues;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`job-filter-${tab.id}`}
                        onClick={() => setFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                          active
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {badgeCount > 0 && (
                          <span className="font-mono tabular-nums text-[10px] opacity-75">
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {summary.totalActive > 0 && (
                    <button
                      type="button"
                      data-testid="job-center-cancel-all-btn"
                      onClick={() => void handleCancelAll()}
                      disabled={isCancellingAll}
                      className="h-8 px-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15 text-[11px] font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Cancel All</span>
                    </button>
                  )}
                  {hasTerminalJobs && (
                    <button
                      type="button"
                      data-testid="job-center-clear-btn"
                      onClick={() => void handleClearFinished()}
                      className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] hover:text-rose-600 dark:hover:text-rose-400 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear Done</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by job title, asset, or type..."
                  aria-label="Search background jobs"
                  className="w-full h-8 pl-8 pr-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-5">
              {/* Active Client Studio Pipelines */}
              {visibleClientPipelines.length > 0 && (
                <section aria-label="Studio transfer pipelines" className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Active Browser Pipelines ({visibleClientPipelines.length})
                  </div>
                  <div className="border border-[var(--fv-border)] rounded-xl divide-y divide-[var(--fv-border)] overflow-hidden bg-white/60 dark:bg-[#111114]/70">
                    {visibleClientPipelines.map((pipeline) => {
                      const isPaused = pipeline.status === 'paused';
                      const isRunning = pipeline.status === 'running';
                      return (
                        <div key={pipeline.id} className="p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {isRunning ? (
                                  <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                                ) : isPaused ? (
                                  <Pause className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                ) : pipeline.status === 'completed' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                )}
                                <span className="text-xs font-semibold truncate">
                                  {pipeline.label}
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                  {pipeline.progress}%
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {pipeline.subtitle}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {pipeline.canPause && pipeline.onPause && (
                                <button
                                  type="button"
                                  onClick={pipeline.onPause}
                                  className="h-7 px-2 rounded-lg border border-[var(--fv-border)] text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pause className="w-3 h-3" />
                                  <span>Pause</span>
                                </button>
                              )}
                              {pipeline.canResume && pipeline.onResume && (
                                <button
                                  type="button"
                                  onClick={pipeline.onResume}
                                  className="h-7 px-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Resume</span>
                                </button>
                              )}
                              {pipeline.canCancel && pipeline.onCancel && (
                                <button
                                  type="button"
                                  onClick={pipeline.onCancel}
                                  className="h-7 px-2 rounded-lg border border-rose-500/35 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                              {!isRunning && !isPaused && pipeline.onDismiss && (
                                <button
                                  type="button"
                                  onClick={pipeline.onDismiss}
                                  aria-label={`Dismiss ${pipeline.label}`}
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/[0.08] overflow-hidden">
                            <div
                              className={`h-full transition-[width] duration-200 ${
                                pipeline.status === 'completed'
                                  ? 'bg-emerald-500'
                                  : isPaused
                                    ? 'bg-amber-500'
                                    : pipeline.status === 'error' || pipeline.status === 'cancelled'
                                      ? 'bg-rose-500'
                                      : 'bg-blue-600'
                              }`}
                              style={{ width: `${Math.max(4, Math.min(100, pipeline.progress))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Server Queue Section */}
              <section aria-label="Server background jobs" className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <span>Background Queue ({filteredJobs.length})</span>
                  {summary.running > 0 && (
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {summary.running} running
                    </span>
                  )}
                </div>

                {filteredJobs.length === 0 ? (
                  <div
                    data-testid="job-center-empty"
                    className="rounded-xl border border-dashed border-[var(--fv-border)] p-6 text-center space-y-2"
                  >
                    <Cpu className="w-6 h-6 text-zinc-400 mx-auto" />
                    <p className="text-xs font-semibold">
                      {searchQuery.trim()
                        ? 'No matching background jobs'
                        : filter === 'all'
                          ? 'No background jobs in queue'
                          : `No ${filter} background jobs`}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
                      Batch WebP/ZIP exports, GIF89a encoding, and async AI image workflows automatically stream live progress and cancellation controls here.
                    </p>
                    {onNavigateTab && filter === 'all' && !searchQuery.trim() && (
                      <div className="pt-1 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateTab('editor');
                            closeDrawer();
                          }}
                          className="h-8 px-3 rounded-lg border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[11px] font-semibold cursor-pointer"
                        >
                          Open Photo Editor
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="border border-[var(--fv-border)] rounded-xl divide-y divide-[var(--fv-border)] overflow-hidden bg-white/60 dark:bg-[#111114]/70">
                    {filteredJobs.map((job) => {
                      const terminal = isTerminalJobStatus(job.status);
                      const isCompleted = job.status === 'completed';
                      const isFailed = job.status === 'failed';
                      const isCancelled = job.status === 'cancelled';
                      const sizeStr = formatCompactByteSize(job.result?.downloadSizeBytes);
                      const durationStr = formatJobDuration(
                        job.createdAt,
                        job.startedAt,
                        job.finishedAt,
                        nowMs
                      );

                      return (
                        <div
                          key={job.id}
                          data-testid={`job-center-row-${job.id}`}
                          data-job-status={job.status}
                          className="p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                {isCompleted ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                ) : isFailed ? (
                                  <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                ) : isCancelled ? (
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                ) : (
                                  <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                                )}
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300">
                                  {getJobKindLabel(job.kind)}
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-zinc-500 dark:text-zinc-400 capitalize">
                                  {job.status} · {durationStr}
                                </span>
                              </div>
                              <div className="text-xs font-semibold truncate" title={job.title}>
                                {job.title}
                              </div>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 break-words line-clamp-2">
                                {job.error || job.message}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {!terminal ? (
                                <button
                                  type="button"
                                  data-testid="job-center-cancel-btn"
                                  onClick={() => void handleCancelSingle(job.id, job.title)}
                                  className="h-7 px-2.5 rounded-lg border border-rose-500/35 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              ) : (
                                <>
                                  {isCompleted && job.result?.downloadUrl && (
                                    <a
                                      href={job.result.downloadUrl}
                                      download={job.result.downloadFilename || 'framevault_job_output'}
                                      className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>{sizeStr || 'Save'}</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    data-testid="job-center-dismiss-btn"
                                    onClick={() => dismissJob(job.id)}
                                    aria-label={`Dismiss ${job.title}`}
                                    className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/[0.08] overflow-hidden">
                              <div
                                className={`h-full transition-[width] duration-200 ${
                                  isCompleted
                                    ? 'bg-emerald-500'
                                    : isFailed
                                      ? 'bg-rose-500'
                                      : isCancelled
                                        ? 'bg-amber-500'
                                        : 'bg-blue-600'
                                }`}
                                style={{
                                  width: `${Math.max(terminal ? 100 : 4, job.progress)}%`,
                                }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                              <span>
                                {job.completedItems}/{job.totalItems} item
                                {job.totalItems === 1 ? '' : 's'} ({job.progress}%)
                              </span>
                              {job.currentItem && (
                                <span className="truncate max-w-[180px]">{job.currentItem}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Server Concurrency Lanes & Worker Pools */}
              <section
                aria-label="Server workload lanes and worker pools"
                className="border border-[var(--fv-border)] rounded-xl overflow-hidden bg-white/40 dark:bg-[#0D0D10]/70"
              >
                <button
                  type="button"
                  onClick={() => setShowLanes((s) => !s)}
                  aria-expanded={showLanes}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {showLanes ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                    )}
                    <span>Server Concurrency Lanes</span>
                  </span>
                  {workload?.memoryMb && (
                    <span className="font-mono tabular-nums text-[10px] text-zinc-500 dark:text-zinc-400">
                      Heap {workload.memoryMb.heapUsed}/{workload.memoryMb.heapTotal} MB
                    </span>
                  )}
                </button>

                {showLanes && (
                  <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-[var(--fv-border)]">
                    {/* Worker Pool Health Summary */}
                    {workers && (
                      <div className="grid grid-cols-2 gap-2 pt-2 text-[11px]">
                        <div className="rounded-lg border border-[var(--fv-border)] px-2.5 py-2 space-y-0.5">
                          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                            Playwright Pool
                          </div>
                          <div className="font-mono tabular-nums font-semibold">
                            {workers.playwrightPool?.activeContexts ?? 0} ctx ·{' '}
                            {workers.playwrightPool?.browsers ?? 0}/
                            {workers.playwrightPool?.maxBrowsers ?? 2} browsers
                          </div>
                        </div>
                        <div className="rounded-lg border border-[var(--fv-border)] px-2.5 py-2 space-y-0.5">
                          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                            Python Vision Worker
                          </div>
                          <div className="font-mono tabular-nums font-semibold">
                            {workers.pythonWorker?.busy
                              ? 'Busy'
                              : workers.pythonWorker?.ready
                                ? 'Ready'
                                : 'Standby'}
                            {workers.pythonWorker?.pid ? ` · #${workers.pythonWorker.pid}` : ''}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Bounded Lanes */}
                    {formattedLanes.length > 0 ? (
                      <div className="space-y-2">
                        {formattedLanes.map((lane) => (
                          <div key={lane.lane} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-zinc-700 dark:text-zinc-200">
                                {lane.label}
                              </span>
                              <span className="font-mono tabular-nums text-[10px] text-zinc-500 dark:text-zinc-400">
                                {lane.active}/{lane.maxConcurrent} active
                                {lane.queued > 0 ? ` · ${lane.queued} queued` : ''}
                                {lane.completed > 0 ? ` · ${lane.completed} done` : ''}
                              </span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-white/[0.08] overflow-hidden">
                              <div
                                className={`h-full transition-[width] duration-200 ${
                                  lane.isSaturated
                                    ? 'bg-amber-500'
                                    : lane.isBusy
                                      ? 'bg-blue-600'
                                      : 'bg-zinc-400/50 dark:bg-zinc-600/60'
                                }`}
                                style={{
                                  width: `${lane.isBusy ? Math.max(12, lane.utilizationPct) : 0}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1">
                        Click Refresh to load live server workload metrics.
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>
          </m.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
