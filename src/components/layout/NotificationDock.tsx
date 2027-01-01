'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, m } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import type {
  NotificationItem,
  NotificationVariant,
} from '@/utils/core/notificationLogic';
import {
  isTerminalJobStatus,
  type BackgroundJobSnapshot,
} from '@/utils/core/backgroundJobTypes';
import { useBackgroundJobs } from '@/hooks/useBackgroundJobs';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ArchiveDownloadProgress } from '@/utils/scraper/archiveDownloader';
import type { ProgressiveDownloadProgress } from '@/utils/scraper/progressiveDownloader';

const ArchiveDownloadBar = dynamic(
  () => import('@/components/scraper/ArchiveDownloadBar').then((mod) => mod.ArchiveDownloadBar),
  { ssr: false }
);
const ProgressiveDownloadBar = dynamic(
  () =>
    import('@/components/scraper/ProgressiveDownloadBar').then(
      (mod) => mod.ProgressiveDownloadBar
    ),
  { ssr: false }
);

interface NotificationDockProps {
  notifications?: NotificationItem[];
  onDismissNotification?: (id: string) => void;
  onClearAllNotifications?: () => void;
  archiveProgress: ArchiveDownloadProgress | null;
  onPauseArchiveDownload?: () => void;
  onResumeArchiveDownload?: () => void;
  onCancelArchiveDownload?: () => void;
  onDismissArchiveDownload?: () => void;
  onRetryMissingArchive?: () => void;
  onDownloadArchiveChecksum?: () => void;
  onOpenArchiveChecksumVerifier?: () => void;
  progressiveState: ProgressiveDownloadProgress | null;
  progressiveModeLabel?: string;
  onPauseDirectSave?: () => void;
  onResumeDirectSave?: () => void;
  onCancelDirectSave?: () => void;
  onRetryFailedDirectSave?: () => void;
  onDownloadDirectChecksum?: () => void;
  onOpenDirectChecksumVerifier?: () => void;
  onDismissDirectSave?: () => void;
}

const VARIANT_META: Record<
  NotificationVariant,
  {
    icon: React.FC<{ className?: string }>;
    iconClass: string;
    titleClass: string;
    barClass: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    titleClass: 'text-emerald-800 dark:text-emerald-300',
    barClass: 'bg-emerald-500/80',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-600 dark:text-amber-400',
    titleClass: 'text-amber-800 dark:text-amber-300',
    barClass: 'bg-amber-500/80',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-rose-600 dark:text-rose-400',
    titleClass: 'text-rose-800 dark:text-rose-300',
    barClass: 'bg-rose-500/80',
  },
  info: {
    icon: Info,
    iconClass: 'text-blue-600 dark:text-blue-400',
    titleClass: 'text-blue-800 dark:text-blue-300',
    barClass: 'bg-blue-500/80',
  },
};

interface ToastCardProps {
  item: NotificationItem;
  onDismiss: (id: string) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ item, onDismiss }) => {
  const [isPaused, setIsPaused] = useState(false);
  const [progressFraction, setProgressFraction] = useState(1);
  const [remainingMs, setRemainingMs] = useState(item.durationMs);
  const remainingRef = useRef<number>(item.durationMs);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    remainingRef.current = item.durationMs;
    startedAtRef.current = Date.now();
    setRemainingMs(item.durationMs);
    setProgressFraction(1);
  }, [item.id, item.createdAt, item.durationMs]);

  useEffect(() => {
    if (item.sticky || item.durationMs <= 0 || isPaused) {
      return;
    }

    startedAtRef.current = Date.now();
    const waitMs = Math.max(250, remainingRef.current);
    const timer = setTimeout(() => {
      onDismiss(item.id);
    }, waitMs);

    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      const nextRemaining = Math.max(0, remainingRef.current - elapsed);
      remainingRef.current = nextRemaining;
    };
  }, [item.id, item.sticky, item.durationMs, item.createdAt, isPaused, onDismiss]);

  const handlePause = () => {
    const elapsed = Date.now() - startedAtRef.current;
    const nextRemaining = Math.max(0, remainingRef.current - elapsed);
    remainingRef.current = nextRemaining;
    setRemainingMs(nextRemaining);
    if (item.durationMs > 0) {
      setProgressFraction(Math.max(0, Math.min(1, nextRemaining / item.durationMs)));
    }
    setIsPaused(true);
  };

  const handleResume = () => {
    setRemainingMs(remainingRef.current);
    if (item.durationMs > 0) {
      setProgressFraction(Math.max(0, Math.min(1, remainingRef.current / item.durationMs)));
    }
    setIsPaused(false);
  };

  const meta = VARIANT_META[item.variant];
  const Icon = meta.icon;

  return (
    <div
      role={item.variant === 'error' || item.variant === 'warning' ? 'alert' : 'status'}
      onMouseEnter={handlePause}
      onMouseLeave={handleResume}
      onFocusCapture={handlePause}
      onBlurCapture={handleResume}
      data-testid={`toast-${item.variant}`}
      className="pointer-events-auto relative overflow-hidden bg-white/95 dark:bg-[#141418]/95 backdrop-blur-md border border-[#E2E2DF] dark:border-white/[0.14] rounded-xl px-3 py-2.5 text-xs text-[#111113] dark:text-[#F4F4F6] shadow-xl"
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${meta.iconClass}`} />

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className={`text-[11px] font-semibold tracking-tight ${meta.titleClass}`}>
              {item.title}
            </span>
            {item.count > 1 && (
              <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                ×{item.count}
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 break-words">
            {item.message}
          </p>
          {item.actions && item.actions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
              {item.actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    action.onClick();
                    onDismiss(item.id);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    action.variant === 'primary'
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'bg-[#EEEEEC] dark:bg-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.14] text-[#111113] dark:text-zinc-100 border border-[#E2E2DF] dark:border-white/[0.1]'
                  }`}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label={`Dismiss ${item.title} notification`}
          title="Dismiss"
          className="p-1 -mr-1 -mt-0.5 rounded-lg text-slate-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {!item.sticky && item.durationMs > 0 && (
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[2px] bg-slate-200/70 dark:bg-white/[0.06]"
        >
          <m.div
            key={`${item.id}-${item.createdAt}-${isPaused ? 'paused' : 'running'}`}
            initial={{ scaleX: progressFraction }}
            animate={{
              scaleX: isPaused ? progressFraction : 0,
            }}
            transition={{
              duration: isPaused ? 0 : Math.max(0.25, remainingMs / 1000),
              ease: 'linear',
            }}
            style={{ transformOrigin: 'left center' }}
            className={`h-full w-full ${meta.barClass}`}
          />
        </div>
      )}
    </div>
  );
};

interface BackgroundJobCardProps {
  job: BackgroundJobSnapshot;
  onInspect: () => void;
  onCancel: (id: string) => void;
  onDismiss: (id: string) => void;
}

const BackgroundJobCard: React.FC<BackgroundJobCardProps> = ({
  job,
  onInspect,
  onCancel,
  onDismiss,
}) => {
  const terminal = isTerminalJobStatus(job.status);
  const isCompleted = job.status === 'completed';
  const isFailed = job.status === 'failed';
  const isCancelled = job.status === 'cancelled';

  return (
    <div
      data-testid={`background-job-card-${job.id}`}
      data-job-status={job.status}
      className="pointer-events-auto relative overflow-hidden bg-white/95 dark:bg-[#141418]/95 backdrop-blur-md border border-[#E2E2DF] dark:border-white/[0.14] rounded-xl px-3 py-2.5 text-xs text-[#111113] dark:text-[#F4F4F6] shadow-xl space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          {isCompleted ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-500 shrink-0" />
          ) : isFailed || isCancelled ? (
            <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" />
          ) : (
            <Loader2 className="w-4 h-4 mt-0.5 text-blue-500 animate-spin shrink-0" />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold truncate">{job.title}</span>
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-zinc-600 dark:text-zinc-300 shrink-0">
                {job.progress}%
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
              {job.message}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onInspect}
            className="min-h-[32px] px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.12] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer"
          >
            Queue
          </button>
          {!terminal ? (
            <button
              type="button"
              onClick={() => onCancel(job.id)}
              data-testid="background-job-cancel-btn"
              className="min-h-[32px] px-2 py-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.12] hover:border-rose-500/50 text-[11px] font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
            >
              Cancel
            </button>
          ) : (
            <>
              {isCompleted && job.result?.downloadUrl && (
                <a
                  href={job.result.downloadUrl}
                  download={job.result.downloadFilename || 'framevault_batch.zip'}
                  data-testid="background-job-download-link"
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                >
                  <Download className="w-3 h-3" />
                  <span>ZIP</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onDismiss(job.id)}
                aria-label="Dismiss background job"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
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
                : isFailed || isCancelled
                  ? 'bg-amber-500'
                  : 'bg-blue-600'
            }`}
            style={{ width: `${Math.max(4, job.progress)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1 truncate">
            <Cpu className="w-3 h-3 shrink-0" />
            <span>
              {job.completedItems}/{job.totalItems} item{job.totalItems === 1 ? '' : 's'}
            </span>
          </span>
          {job.currentItem && <span className="truncate max-w-[160px]">{job.currentItem}</span>}
        </div>
      </div>
    </div>
  );
};

export const NotificationDock: React.FC<NotificationDockProps> = ({
  notifications: notificationsProp,
  onDismissNotification: onDismissProp,
  onClearAllNotifications: onClearAllProp,
  archiveProgress,
  onPauseArchiveDownload,
  onResumeArchiveDownload,
  onCancelArchiveDownload,
  onDismissArchiveDownload,
  onRetryMissingArchive,
  onDownloadArchiveChecksum,
  onOpenArchiveChecksumVerifier,
  progressiveState,
  progressiveModeLabel,
  onPauseDirectSave,
  onResumeDirectSave,
  onCancelDirectSave,
  onRetryFailedDirectSave,
  onDownloadDirectChecksum,
  onOpenDirectChecksumVerifier,
  onDismissDirectSave,
}) => {
  const [isArchiveCollapsed, setIsArchiveCollapsed] = useState(false);
  const [isDirectCollapsed, setIsDirectCollapsed] = useState(false);
  const storeNotifications = useWorkspaceStore((s) => s.notifications);
  const storeDismissNotification = useWorkspaceStore((s) => s.dismissNotification);
  const storeClearAllNotifications = useWorkspaceStore((s) => s.clearAllNotifications);

  const notifications = notificationsProp ?? storeNotifications;
  const onDismissNotification = onDismissProp ?? storeDismissNotification;
  const onClearAllNotifications = onClearAllProp ?? storeClearAllNotifications;

  const { jobs: backgroundJobs, cancelJob, dismissJob, openDrawer, isDrawerOpen } = useBackgroundJobs();

  const visibleBackgroundJobs = isDrawerOpen ? [] : backgroundJobs.slice(0, 2);
  const hasContent =
    notifications.length > 0 ||
    Boolean(archiveProgress) ||
    Boolean(progressiveState) ||
    visibleBackgroundJobs.length > 0;

  if (!hasContent) return null;

  const prioritized = [...notifications].sort((a, b) => {
    const aHigh = a.variant === 'error' || a.sticky ? 1 : 0;
    const bHigh = b.variant === 'error' || b.sticky ? 1 : 0;
    if (bHigh !== aHigh) return bHigh - aHigh;
    return b.createdAt - a.createdAt;
  });
  const hasPriorityError = prioritized.some((n) => n.variant === 'error' || n.sticky);
  const maxVisible = hasPriorityError ? 2 : 1;
  const visibleNotifications = prioritized.slice(0, maxVisible);
  const hiddenCount = Math.max(0, prioritized.length - visibleNotifications.length);

  return (
    <aside
      aria-label="Workspace notifications and transfers"
      aria-live="polite"
      data-testid="notification-dock"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 md:left-1/2 md:right-auto md:-translate-x-1/2 md:bottom-3 md:w-[420px] z-[45] pointer-events-none flex flex-col gap-1.5 max-h-[38vh] overflow-y-auto"
    >
      {/* Compact Clear Utility tucked cleanly when multiple notices exist */}
      {notifications.length >= 2 && onClearAllNotifications && (
        <div className="flex justify-end pointer-events-none px-0.5">
          <button
            type="button"
            onClick={onClearAllNotifications}
            className="pointer-events-auto px-2 py-0.5 rounded-md bg-[#111113]/85 dark:bg-[#18181D]/95 border border-white/[0.12] text-[10px] font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            {hiddenCount > 0
              ? `+${hiddenCount} more · Clear all`
              : `Clear all (${notifications.length})`}
          </button>
        </div>
      )}

      {/* Floating Download Progress Cards (zero document push + persists across studios) */}
      <AnimatePresence>
        {archiveProgress && (
          <m.div
            key="dock-archive-progress"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto"
          >
            <ArchiveDownloadBar
              compact
              isCollapsed={isArchiveCollapsed}
              onToggleCollapse={() => setIsArchiveCollapsed((c) => !c)}
              className="shadow-xl"
              progress={archiveProgress}
              onPause={onPauseArchiveDownload}
              onResume={onResumeArchiveDownload}
              onCancel={onCancelArchiveDownload}
              onDismiss={onDismissArchiveDownload}
              onRetryMissing={onRetryMissingArchive}
              onDownloadChecksum={onDownloadArchiveChecksum}
              onOpenChecksumVerifier={onOpenArchiveChecksumVerifier}
            />
          </m.div>
        )}

        {progressiveState && onCancelDirectSave && onRetryFailedDirectSave && onDismissDirectSave && (
          <m.div
            key="dock-progressive-progress"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto"
          >
            <ProgressiveDownloadBar
              compact
              isCollapsed={isDirectCollapsed}
              onToggleCollapse={() => setIsDirectCollapsed((c) => !c)}
              className="shadow-xl"
              progress={progressiveState}
              modeLabel={progressiveModeLabel}
              onPause={onPauseDirectSave}
              onResume={onResumeDirectSave}
              onCancel={onCancelDirectSave}
              onRetryFailed={onRetryFailedDirectSave}
              onDownloadChecksum={onDownloadDirectChecksum}
              onOpenChecksumVerifier={onOpenDirectChecksumVerifier}
              onDismiss={onDismissDirectSave}
            />
          </m.div>
        )}

        {visibleBackgroundJobs.map((job) => (
          <m.div
            key={`dock-job-${job.id}`}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            data-testid="notification-dock-jobs"
          >
            <BackgroundJobCard
              job={job}
              onInspect={openDrawer}
              onCancel={(id) => void cancelJob(id)}
              onDismiss={dismissJob}
            />
          </m.div>
        ))}

        {visibleNotifications.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            onDismiss={onDismissNotification}
          />
        ))}
      </AnimatePresence>
    </aside>
  );
};
