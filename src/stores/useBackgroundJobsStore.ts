'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import {
  isTerminalJobStatus,
  type BackgroundJobSnapshot,
  type JobsTelemetryPayload,
} from '@/utils/core/backgroundJobTypes';

const MAX_CLIENT_JOBS = 20;

export interface BackgroundJobsStoreState {
  jobs: BackgroundJobSnapshot[];
  workload: JobsTelemetryPayload['workload'] | null;
  workers: JobsTelemetryPayload['workers'] | null;
  lastSyncedAt: number | null;
  isSyncing: boolean;
  isDrawerOpen: boolean;
  upsertJob: (job: BackgroundJobSnapshot) => void;
  replaceServerSnapshot: (payload: {
    jobs: BackgroundJobSnapshot[];
    workload?: JobsTelemetryPayload['workload'];
    workers?: JobsTelemetryPayload['workers'];
  }) => void;
  setIsSyncing: (syncing: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  dismissJob: (jobId: string) => void;
  clearTerminalJobs: () => void;
}

export const useBackgroundJobsStore = create<BackgroundJobsStoreState>()(
  subscribeWithSelector((set) => ({
    jobs: [],
    workload: null,
    workers: null,
    lastSyncedAt: null,
    isSyncing: false,
    isDrawerOpen: false,

    upsertJob: (nextJob) =>
      set((state) => {
        const idx = state.jobs.findIndex((j) => j.id === nextJob.id);
        if (idx >= 0) {
          const copy = [...state.jobs];
          copy[idx] = nextJob;
          return { jobs: copy };
        }
        return { jobs: [nextJob, ...state.jobs].slice(0, MAX_CLIENT_JOBS) };
      }),

    replaceServerSnapshot: ({ jobs, workload, workers }) =>
      set((state) => ({
        jobs: jobs.slice(0, MAX_CLIENT_JOBS),
        workload: workload ?? state.workload,
        workers: workers ?? state.workers,
        lastSyncedAt: Date.now(),
      })),

    setIsSyncing: (isSyncing) => set({ isSyncing }),

    setDrawerOpen: (isDrawerOpen) => set({ isDrawerOpen }),

    toggleDrawer: () => set((state) => ({ isDrawerOpen: !state.isDrawerOpen })),

    dismissJob: (jobId) =>
      set((state) => ({
        jobs: state.jobs.filter((j) => j.id !== jobId),
      })),

    clearTerminalJobs: () =>
      set((state) => ({
        jobs: state.jobs.filter((j) => !isTerminalJobStatus(j.status)),
      })),
  }))
);
