/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  isTerminalJobStatus,
  type BackgroundJobKind,
  type BackgroundJobSnapshot,
  type ClientPipelineStatusItem,
  type JobCenterFilter,
  type WorkloadLaneSnapshot,
} from '@/utils/core/backgroundJobTypes';

const JOB_KIND_LABELS: Record<BackgroundJobKind, string> = {
  'gallery-batch-export': 'Batch Export',
  'batch-image-process': 'Batch Process',
  'ai-image-gen': 'AI Image Gen',
  'ai-workflow-run': 'AI Workflow',
  'gif-encode': 'GIF89a Encode',
  'workspace-task': 'Workspace Task',
};

const LANE_DISPLAY_LABELS: Record<string, string> = {
  sharp: 'Sharp Imaging',
  playwright: 'Browser Pool',
  zip: 'ZIP Archives',
  python: 'Python Vision',
  gif: 'GIF Threads',
  aiGen: 'AI Inference',
  scrape: 'Web Crawls',
};

const LANE_ORDER = ['sharp', 'zip', 'aiGen', 'gif', 'playwright', 'python', 'scrape'];

export function getJobKindLabel(kind: BackgroundJobKind): string {
  return JOB_KIND_LABELS[kind] || kind;
}

export function formatJobDuration(
  createdAt: number,
  startedAt: number | null,
  finishedAt: number | null,
  now: number = Date.now()
): string {
  const anchor = startedAt ?? createdAt;
  const end = finishedAt ?? now;
  const elapsedMs = Math.max(0, end - anchor);
  if (elapsedMs < 1000) return '<1s';
  const totalSec = Math.round(elapsedMs / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatCompactByteSize(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function filterAndSortBackgroundJobs(
  jobs: BackgroundJobSnapshot[],
  filter: JobCenterFilter,
  searchQuery: string
): BackgroundJobSnapshot[] {
  const q = searchQuery.trim().toLowerCase();

  const matchesFilter = (job: BackgroundJobSnapshot): boolean => {
    if (filter === 'active') return !isTerminalJobStatus(job.status);
    if (filter === 'completed') return job.status === 'completed';
    if (filter === 'issues') return job.status === 'failed' || job.status === 'cancelled';
    return true;
  };

  const matchesQuery = (job: BackgroundJobSnapshot): boolean => {
    if (!q) return true;
    const kindLabel = getJobKindLabel(job.kind).toLowerCase();
    return (
      job.title.toLowerCase().includes(q) ||
      job.message.toLowerCase().includes(q) ||
      job.currentItem.toLowerCase().includes(q) ||
      job.id.toLowerCase().includes(q) ||
      job.kind.toLowerCase().includes(q) ||
      kindLabel.includes(q)
    );
  };

  const statusRank = (job: BackgroundJobSnapshot): number => {
    if (job.status === 'running') return 0;
    if (job.status === 'queued') return 1;
    return 2;
  };

  return jobs
    .filter((job) => matchesFilter(job) && matchesQuery(job))
    .sort((a, b) => {
      const rankDiff = statusRank(a) - statusRank(b);
      if (rankDiff !== 0) return rankDiff;
      return b.createdAt - a.createdAt;
    });
}

export interface JobCenterSummaryCounts {
  totalServer: number;
  running: number;
  queued: number;
  completed: number;
  issues: number;
  activeClient: number;
  totalActive: number;
}

export function summarizeJobCounts(
  jobs: BackgroundJobSnapshot[],
  clientPipelines: ClientPipelineStatusItem[] = []
): JobCenterSummaryCounts {
  let running = 0;
  let queued = 0;
  let completed = 0;
  let issues = 0;

  for (const job of jobs) {
    if (job.status === 'running') running += 1;
    else if (job.status === 'queued') queued += 1;
    else if (job.status === 'completed') completed += 1;
    else if (job.status === 'failed' || job.status === 'cancelled') issues += 1;
  }

  const activeClient = clientPipelines.filter(
    (p) => p.status === 'running' || p.status === 'paused'
  ).length;

  return {
    totalServer: jobs.length,
    running,
    queued,
    completed,
    issues,
    activeClient,
    totalActive: running + queued + activeClient,
  };
}

export interface FormattedWorkloadLane extends WorkloadLaneSnapshot {
  label: string;
  utilizationPct: number;
  isBusy: boolean;
  isSaturated: boolean;
}

export function formatWorkloadLanes(
  lanes?: Record<string, WorkloadLaneSnapshot> | null
): FormattedWorkloadLane[] {
  if (!lanes) return [];

  const keys = Object.keys(lanes).sort((a, b) => {
    const ia = LANE_ORDER.indexOf(a);
    const ib = LANE_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  return keys.map((key) => {
    const lane = lanes[key];
    const maxC = Math.max(1, lane.maxConcurrent);
    const utilizationPct = Math.min(100, Math.round((lane.active / maxC) * 100));
    return {
      ...lane,
      label: LANE_DISPLAY_LABELS[key] || key,
      utilizationPct,
      isBusy: lane.active > 0 || lane.queued > 0,
      isSaturated: lane.active >= lane.maxConcurrent && lane.queued > 0,
    };
  });
}
