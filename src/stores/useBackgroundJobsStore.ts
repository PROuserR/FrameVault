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
} from '@/utils/core/backgroundJobTypes';

const MAX_CLIENT_JOBS = 12;

export interface BackgroundJobsStoreState {
  jobs: BackgroundJobSnapshot[];
  upsertJob: (job: BackgroundJobSnapshot) => void;
  dismissJob: (jobId: string) => void;
  clearTerminalJobs: () => void;
}

export const useBackgroundJobsStore = create<BackgroundJobsStoreState>()(
  subscribeWithSelector((set) => ({
    jobs: [],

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
