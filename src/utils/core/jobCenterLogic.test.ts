/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  BackgroundJobSnapshot,
  ClientPipelineStatusItem,
  WorkloadLaneSnapshot,
} from '@/utils/core/backgroundJobTypes';
import {
  filterAndSortBackgroundJobs,
  formatCompactByteSize,
  formatJobDuration,
  formatWorkloadLanes,
  getJobKindLabel,
  summarizeJobCounts,
} from '@/utils/core/jobCenterLogic';

function makeJob(
  id: string,
  status: BackgroundJobSnapshot['status'],
  createdAt: number,
  overrides: Partial<BackgroundJobSnapshot> = {}
): BackgroundJobSnapshot {
  return {
    id,
    kind: 'gallery-batch-export',
    title: `Job ${id}`,
    status,
    progress: status === 'completed' ? 100 : 35,
    completedItems: status === 'completed' ? 5 : 2,
    totalItems: 5,
    currentItem: 'photo_02.webp',
    message: 'Working…',
    error: status === 'failed' ? 'Disk quota hit' : null,
    result: null,
    createdAt,
    startedAt: status === 'queued' ? null : createdAt + 100,
    finishedAt: status === 'completed' || status === 'failed' ? createdAt + 2600 : null,
    ...overrides,
  };
}

test('filterAndSortBackgroundJobs prioritizes active jobs and respects filter + search query', () => {
  const jobs = [
    makeJob('done-old', 'completed', 100, { title: 'Old Archive' }),
    makeJob('queued-1', 'queued', 200, { title: 'GIF Loop', kind: 'gif-encode' }),
    makeJob('running-1', 'running', 150, { title: 'WebP Batch', currentItem: 'hero.png' }),
    makeJob('failed-1', 'failed', 300, { title: 'Broken Crawl' }),
    makeJob('cancelled-1', 'cancelled', 400, { title: 'Stopped AI Gen', kind: 'ai-image-gen' }),
  ];

  const allSorted = filterAndSortBackgroundJobs(jobs, 'all', '');
  assert.deepEqual(
    allSorted.map((j) => j.id),
    ['running-1', 'queued-1', 'cancelled-1', 'failed-1', 'done-old']
  );

  const activeOnly = filterAndSortBackgroundJobs(jobs, 'active', '');
  assert.deepEqual(
    activeOnly.map((j) => j.id),
    ['running-1', 'queued-1']
  );

  const issuesOnly = filterAndSortBackgroundJobs(jobs, 'issues', '');
  assert.deepEqual(
    issuesOnly.map((j) => j.id),
    ['cancelled-1', 'failed-1']
  );

  const byKindLabel = filterAndSortBackgroundJobs(jobs, 'all', 'gif89a');
  assert.deepEqual(
    byKindLabel.map((j) => j.id),
    ['queued-1']
  );

  const byItem = filterAndSortBackgroundJobs(jobs, 'all', 'hero.png');
  assert.deepEqual(
    byItem.map((j) => j.id),
    ['running-1']
  );
});

test('summarizeJobCounts tallies server jobs and active client pipelines accurately', () => {
  const jobs = [
    makeJob('r1', 'running', 10),
    makeJob('q1', 'queued', 20),
    makeJob('c1', 'completed', 30),
    makeJob('f1', 'failed', 40),
    makeJob('x1', 'cancelled', 50),
  ];
  const clientPipelines: ClientPipelineStatusItem[] = [
    {
      id: 'capture-archive',
      label: 'ZIP Archive Download',
      subtitle: '12/20 files',
      status: 'running',
      progress: 60,
      completedItems: 12,
      totalItems: 20,
    },
    {
      id: 'capture-direct-save',
      label: 'Direct Save',
      subtitle: 'Paused',
      status: 'paused',
      progress: 40,
      completedItems: 4,
      totalItems: 10,
    },
    {
      id: 'capture-nested-crawl',
      label: 'Nested Crawl',
      subtitle: 'Done',
      status: 'completed',
      progress: 100,
      completedItems: 3,
      totalItems: 3,
    },
  ];

  const summary = summarizeJobCounts(jobs, clientPipelines);
  assert.equal(summary.totalServer, 5);
  assert.equal(summary.running, 1);
  assert.equal(summary.queued, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.issues, 2);
  assert.equal(summary.activeClient, 2);
  assert.equal(summary.totalActive, 4);
});

test('formatWorkloadLanes orders lanes canonically and computes saturation', () => {
  const raw: Record<string, WorkloadLaneSnapshot> = {
    playwright: {
      lane: 'playwright',
      active: 2,
      queued: 3,
      maxConcurrent: 2,
      maxQueued: 6,
      completed: 9,
      rejected: 1,
      description: 'Browser contexts',
    },
    sharp: {
      lane: 'sharp',
      active: 1,
      queued: 0,
      maxConcurrent: 4,
      maxQueued: 32,
      completed: 42,
      rejected: 0,
      description: 'Image conversions',
    },
  };

  const formatted = formatWorkloadLanes(raw);
  assert.deepEqual(
    formatted.map((l) => l.lane),
    ['sharp', 'playwright']
  );
  assert.equal(formatted[0].label, 'Sharp Imaging');
  assert.equal(formatted[0].utilizationPct, 25);
  assert.equal(formatted[0].isBusy, true);
  assert.equal(formatted[0].isSaturated, false);

  assert.equal(formatted[1].utilizationPct, 100);
  assert.equal(formatted[1].isSaturated, true);
});

test('formatting helpers return clean durations, sizes, and kind labels', () => {
  assert.equal(getJobKindLabel('ai-workflow-run'), 'AI Workflow');
  assert.equal(formatJobDuration(1000, 1000, 1400), '<1s');
  assert.equal(formatJobDuration(1000, 1000, 15000), '14s');
  assert.equal(formatJobDuration(1000, 1000, 127000), '2m 06s');
  assert.equal(formatCompactByteSize(512), '512 B');
  assert.equal(formatCompactByteSize(42 * 1024), '42 KB');
  assert.equal(formatCompactByteSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(formatCompactByteSize(0), '');
});
