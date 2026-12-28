'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import {
  cancelBackgroundJob,
  dismissBackgroundJob,
  enqueueBackgroundJob,
} from '@/utils/core/backgroundJobsClient';
import { isTerminalJobStatus } from '@/utils/core/backgroundJobTypes';
import { useBackgroundJobsStore } from '@/stores/useBackgroundJobsStore';

export function useBackgroundJobs() {
  const jobs = useBackgroundJobsStore((state) => state.jobs);

  const activeJobsCount = useMemo(
    () => jobs.filter((job) => !isTerminalJobStatus(job.status)).length,
    [jobs]
  );

  return {
    jobs,
    activeJobsCount,
    enqueueJob: enqueueBackgroundJob,
    cancelJob: cancelBackgroundJob,
    dismissJob: dismissBackgroundJob,
  };
}
