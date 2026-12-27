'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import {
  cancelBackgroundJob,
  dismissBackgroundJob,
  enqueueBackgroundJob,
  getBackgroundJobsSnapshot,
  subscribeBackgroundJobs,
} from '@/utils/core/backgroundJobsClient';
import { isTerminalJobStatus } from '@/utils/core/backgroundJobTypes';

const EMPTY_SERVER_SNAPSHOT: ReturnType<typeof getBackgroundJobsSnapshot> = [];

export function useBackgroundJobs() {
  const jobs = useSyncExternalStore(
    subscribeBackgroundJobs,
    getBackgroundJobsSnapshot,
    () => EMPTY_SERVER_SNAPSHOT
  );

  const activeJobsCount = jobs.filter((job) => !isTerminalJobStatus(job.status)).length;

  return {
    jobs,
    activeJobsCount,
    enqueueJob: enqueueBackgroundJob,
    cancelJob: cancelBackgroundJob,
    dismissJob: dismissBackgroundJob,
  };
}
