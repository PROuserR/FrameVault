'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  isTerminalJobStatus,
  type BackgroundJobEvent,
  type BackgroundJobKind,
  type BackgroundJobSnapshot,
  type JobsTelemetryPayload,
} from '@/utils/core/backgroundJobTypes';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { resolveFolderItemBlob } from '@/utils/gallery/folderThumbnailCache';
import { useBackgroundJobsStore } from '@/stores/useBackgroundJobsStore';

const activeStreams = new Map<string, EventSource>();
const pollTimers = new Map<string, ReturnType<typeof setTimeout>>();

function upsertJobRecord(nextJob: BackgroundJobSnapshot) {
  useBackgroundJobsStore.getState().upsertJob(nextJob);
}

function cleanupJobConnection(jobId: string) {
  const es = activeStreams.get(jobId);
  if (es) {
    es.close();
    activeStreams.delete(jobId);
  }
  const timer = pollTimers.get(jobId);
  if (timer) {
    clearTimeout(timer);
    pollTimers.delete(jobId);
  }
}

function startPollingFallback(jobId: string) {
  if (pollTimers.has(jobId)) return;
  const tick = async () => {
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        pollTimers.delete(jobId);
        return;
      }
      const data = (await res.json()) as { job?: BackgroundJobSnapshot };
      if (data.job) {
        upsertJobRecord(data.job);
        if (isTerminalJobStatus(data.job.status)) {
          cleanupJobConnection(jobId);
          return;
        }
      }
    } catch {
      // retry silently once
    }
    if (pollTimers.has(jobId)) {
      const next = setTimeout(() => {
        void tick();
      }, 650);
      pollTimers.set(jobId, next);
    }
  };
  const timer = setTimeout(() => {
    void tick();
  }, 400);
  pollTimers.set(jobId, timer);
}

export function attachJobSseStream(jobId: string) {
  if (typeof window === 'undefined' || activeStreams.has(jobId)) return;

  if (typeof EventSource === 'undefined') {
    startPollingFallback(jobId);
    return;
  }

  const es = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`);
  activeStreams.set(jobId, es);

  const handleEventPayload = (rawEvent: MessageEvent<string>) => {
    try {
      const parsed = JSON.parse(rawEvent.data) as BackgroundJobEvent;
      if (parsed?.job) {
        upsertJobRecord(parsed.job);
        if (isTerminalJobStatus(parsed.job.status)) {
          cleanupJobConnection(jobId);
        }
      }
    } catch {
      // ignore malformed frame
    }
  };

  es.addEventListener('snapshot', handleEventPayload);
  es.addEventListener('progress', handleEventPayload);
  es.addEventListener('completed', handleEventPayload);
  es.addEventListener('failed', handleEventPayload);
  es.addEventListener('cancelled', handleEventPayload);
  es.onmessage = handleEventPayload;

  es.onerror = () => {
    const current = useBackgroundJobsStore.getState().jobs.find((j) => j.id === jobId);
    es.close();
    activeStreams.delete(jobId);
    if (!current || !isTerminalJobStatus(current.status)) {
      startPollingFallback(jobId);
    }
  };
}

export function getBackgroundJobsSnapshot(): BackgroundJobSnapshot[] {
  return useBackgroundJobsStore.getState().jobs;
}

export function subscribeBackgroundJobs(listener: () => void): () => void {
  return useBackgroundJobsStore.subscribe((s) => s.jobs, listener);
}

export async function syncBackgroundJobsFromServer(): Promise<JobsTelemetryPayload | null> {
  const store = useBackgroundJobsStore.getState();
  store.setIsSyncing(true);
  try {
    const res = await fetch('/api/jobs', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as JobsTelemetryPayload;
    if (!data || !Array.isArray(data.jobs)) return null;

    store.replaceServerSnapshot({
      jobs: data.jobs,
      workload: data.workload,
      workers: data.workers,
    });

    for (const job of data.jobs) {
      if (!isTerminalJobStatus(job.status)) {
        attachJobSseStream(job.id);
      }
    }
    return data;
  } catch {
    return null;
  } finally {
    useBackgroundJobsStore.getState().setIsSyncing(false);
  }
}

export async function enqueueBackgroundJob(input: {
  kind: BackgroundJobKind;
  title?: string;
  payload: Record<string, unknown>;
}): Promise<BackgroundJobSnapshot> {
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => null)) as {
    job?: BackgroundJobSnapshot;
    error?: string;
  } | null;

  if (!res.ok || !data?.job) {
    throw new Error(data?.error || `Failed to start background job (${res.status}).`);
  }

  upsertJobRecord(data.job);
  if (!isTerminalJobStatus(data.job.status)) {
    attachJobSseStream(data.job.id);
  }
  return data.job;
}

export async function cancelBackgroundJob(jobId: string): Promise<BackgroundJobSnapshot | null> {
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { job?: BackgroundJobSnapshot };
    if (data.job) {
      upsertJobRecord(data.job);
      cleanupJobConnection(jobId);
      return data.job;
    }
    return null;
  } catch {
    return null;
  }
}

export async function cancelAllBackgroundJobs(): Promise<JobsTelemetryPayload | null> {
  try {
    const res = await fetch('/api/jobs?action=cancel-all', { method: 'DELETE' });
    if (!res.ok) return null;
    const data = (await res.json()) as JobsTelemetryPayload;
    if (Array.isArray(data.jobs)) {
      for (const job of data.jobs) {
        if (isTerminalJobStatus(job.status)) {
          cleanupJobConnection(job.id);
        }
      }
      useBackgroundJobsStore.getState().replaceServerSnapshot({
        jobs: data.jobs,
        workload: data.workload,
        workers: data.workers,
      });
    }
    return data;
  } catch {
    return null;
  }
}

export async function clearTerminalServerJobs(): Promise<JobsTelemetryPayload | null> {
  try {
    const res = await fetch('/api/jobs?action=clear-terminal', { method: 'DELETE' });
    if (!res.ok) {
      useBackgroundJobsStore.getState().clearTerminalJobs();
      return null;
    }
    const data = (await res.json()) as JobsTelemetryPayload;
    if (Array.isArray(data.jobs)) {
      useBackgroundJobsStore.getState().replaceServerSnapshot({
        jobs: data.jobs,
        workload: data.workload,
        workers: data.workers,
      });
    }
    return data;
  } catch {
    useBackgroundJobsStore.getState().clearTerminalJobs();
    return null;
  }
}

export function dismissBackgroundJob(jobId: string): void {
  cleanupJobConnection(jobId);
  useBackgroundJobsStore.getState().dismissJob(jobId);
}

function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode image data.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function enqueueGalleryBatchWebpJob(
  items: FolderGalleryItem[],
  folderName: string
): Promise<BackgroundJobSnapshot> {
  const capped = items.slice(0, 20);
  if (capped.length === 0) {
    throw new Error('Select or display at least one image to queue WebP conversion.');
  }

  const encodedImages: Array<{ filename: string; imageBase64: string }> = [];
  for (const item of capped) {
    const blob = await resolveFolderItemBlob(item.id, item.previewUrl);
    const dataUri = await blobToBase64DataUrl(blob);
    encodedImages.push({
      filename: item.filename,
      imageBase64: dataUri,
    });
  }

  const safeFolder =
    (folderName || 'gallery')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 48) || 'gallery';

  return enqueueBackgroundJob({
    kind: 'gallery-batch-export',
    title: `WebP Export · ${encodedImages.length} photo${encodedImages.length === 1 ? '' : 's'}`,
    payload: {
      format: 'webp',
      quality: 84,
      responseType: 'zip',
      archiveName: `${safeFolder}_webp_batch.zip`,
      images: encodedImages,
    },
  });
}
