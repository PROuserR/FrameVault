'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useMemo } from 'react';
import {
  cancelAllBackgroundJobs,
  cancelBackgroundJob,
  clearTerminalServerJobs,
  dismissBackgroundJob,
  enqueueBackgroundJob,
  syncBackgroundJobsFromServer,
} from '@/utils/core/backgroundJobsClient';
import { isTerminalJobStatus } from '@/utils/core/backgroundJobTypes';
import { useBackgroundJobsStore } from '@/stores/useBackgroundJobsStore';

export function useBackgroundJobs() {
  const jobs = useBackgroundJobsStore((state) => state.jobs);
  const workload = useBackgroundJobsStore((state) => state.workload);
  const workers = useBackgroundJobsStore((state) => state.workers);
  const lastSyncedAt = useBackgroundJobsStore((state) => state.lastSyncedAt);
  const isSyncing = useBackgroundJobsStore((state) => state.isSyncing);
  const isDrawerOpen = useBackgroundJobsStore((state) => state.isDrawerOpen);
  const setDrawerOpen = useBackgroundJobsStore((state) => state.setDrawerOpen);
  const toggleDrawer = useBackgroundJobsStore((state) => state.toggleDrawer);

  const activeJobsCount = useMemo(
    () => jobs.filter((job) => !isTerminalJobStatus(job.status)).length,
    [jobs]
  );

  const openDrawer = useCallback(() => setDrawerOpen(true), [setDrawerOpen]);
  const closeDrawer = useCallback(() => setDrawerOpen(false), [setDrawerOpen]);

  return {
    jobs,
    activeJobsCount,
    workload,
    workers,
    lastSyncedAt,
    isSyncing,
    isDrawerOpen,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    syncJobs: syncBackgroundJobsFromServer,
    enqueueJob: enqueueBackgroundJob,
    cancelJob: cancelBackgroundJob,
    cancelAllJobs: cancelAllBackgroundJobs,
    clearTerminalJobs: clearTerminalServerJobs,
    dismissJob: dismissBackgroundJob,
  };
}
