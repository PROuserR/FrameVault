import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createBackgroundJobQueue, JobQueueError } from './jobQueue';
import type { BackgroundJobEvent } from '@/utils/core/backgroundJobTypes';

async function waitForTerminal(
  queue: ReturnType<typeof createBackgroundJobQueue>,
  jobId: string,
  timeoutMs = 3000
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = queue.getJob(jobId);
    if (job && (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled')) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

test('createBackgroundJobQueue runs queued jobs up to maxConcurrent and emits progress + completion events', async () => {
  const queue = createBackgroundJobQueue({
    maxConcurrent: 1,
    maxHistory: 10,
  });

  const events: BackgroundJobEvent[] = [];
  const job1 = queue.enqueue({
    kind: 'workspace-task',
    title: 'First batch',
    payload: { steps: 3, stepDelayMs: 12 },
  });
  const unsub = queue.subscribe(job1.id, (evt) => {
    events.push(evt);
  });

  const job2 = queue.enqueue({
    kind: 'workspace-task',
    title: 'Second batch',
    payload: { steps: 2, stepDelayMs: 8 },
  });

  assert.equal(job2.status, 'queued');

  const done1 = await waitForTerminal(queue, job1.id);
  const done2 = await waitForTerminal(queue, job2.id);
  unsub?.();

  assert.equal(done1.status, 'completed');
  assert.equal(done1.progress, 100);
  assert.equal(done1.completedItems, 3);
  assert.equal(done2.status, 'completed');
  assert.equal(events.some((e) => e.type === 'progress' && e.job.completedItems === 1), true);
  assert.equal(events.some((e) => e.type === 'completed' && e.job.progress === 100), true);
});

test('createBackgroundJobQueue cancels running jobs cleanly via AbortController', async () => {
  const queue = createBackgroundJobQueue({ maxConcurrent: 1 });
  const events: BackgroundJobEvent[] = [];

  const job = queue.enqueue({
    kind: 'workspace-task',
    title: 'Cancellable task',
    payload: { steps: 10, stepDelayMs: 25 },
  });
  queue.subscribe(job.id, (evt) => events.push(evt));

  await new Promise((r) => setTimeout(r, 15));
  const cancelled = queue.cancelJob(job.id);
  assert.ok(cancelled);
  assert.equal(cancelled.status, 'cancelled');

  const settled = await waitForTerminal(queue, job.id);
  assert.equal(settled.status, 'cancelled');
  assert.equal(events.some((e) => e.type === 'cancelled'), true);
});

test('createBackgroundJobQueue validates payload and executes batch-image-process into ZIP artifact', async () => {
  const queue = createBackgroundJobQueue({ maxConcurrent: 2 });

  assert.throws(
    () =>
      queue.enqueue({
        kind: 'batch-image-process',
        payload: { images: [] },
      }),
    JobQueueError
  );

  const samplePng = await sharp({
    create: {
      width: 16,
      height: 16,
      channels: 4,
      background: { r: 22, g: 120, b: 240, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const job = queue.enqueue({
    kind: 'batch-image-process',
    title: 'Convert to WebP ZIP',
    payload: {
      format: 'webp',
      quality: 82,
      responseType: 'zip',
      archiveName: 'unit_batch.zip',
      images: [
        {
          filename: 'swatch.png',
          imageBase64: `data:image/png;base64,${samplePng.toString('base64')}`,
        },
      ],
    },
  });

  const finished = await waitForTerminal(queue, job.id);
  assert.equal(finished.status, 'completed');
  assert.equal(finished.result?.succeeded, 1);
  assert.equal(finished.result?.failed, 0);
  assert.equal(finished.result?.downloadFilename, 'unit_batch.zip');
  const artifact = queue.getJobArtifact(job.id);
  assert.ok(artifact);
  assert.equal(artifact.mimeType, 'application/zip');
  assert.ok(artifact.buffer.byteLength > 20);
});
