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

test('createBackgroundJobQueue validates AI/GIF payloads and encodes animated GIF off-thread', async () => {
  const queue = createBackgroundJobQueue({
    maxConcurrent: 2,
    handlers: {
      'ai-image-gen': async (payload, ctx) => {
        ctx.updateProgress({ completedItems: 1, totalItems: 1, progress: 80 });
        const body = { images: [{ dataUrl: 'data:image/png;base64,AA==' }], model: payload.model || 'test-model' };
        ctx.setArtifact({
          buffer: Buffer.from(JSON.stringify(body), 'utf8'),
          mimeType: 'application/json',
          filename: 'ai_mock.json',
        });
        return { total: 1, succeeded: 1, failed: 0, resultData: body };
      },
      'ai-workflow-run': async (_payload, ctx) => {
        ctx.updateProgress({ completedItems: 1, totalItems: 1, progress: 90 });
        return { total: 1, succeeded: 1, failed: 0, resultData: { action: 'run' } };
      },
    },
  });

  assert.throws(
    () => queue.enqueue({ kind: 'ai-image-gen', payload: { prompt: '   ' } }),
    JobQueueError
  );
  assert.throws(
    () => queue.enqueue({ kind: 'ai-workflow-run', payload: {} }),
    JobQueueError
  );
  assert.throws(
    () => queue.enqueue({ kind: 'gif-encode', payload: { frames: [] } }),
    JobQueueError
  );

  const aiJob = queue.enqueue({
    kind: 'ai-image-gen',
    payload: { prompt: 'Studio portrait lighting', batchCount: 1 },
  });
  const wfJob = queue.enqueue({
    kind: 'ai-workflow-run',
    payload: { prompt: '2 stage campaign gallery' },
  });

  const frameA = await sharp({
    create: { width: 24, height: 24, channels: 4, background: { r: 220, g: 40, b: 40, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const frameB = await sharp({
    create: { width: 24, height: 24, channels: 4, background: { r: 40, g: 120, b: 230, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const gifJob = queue.enqueue({
    kind: 'gif-encode',
    title: 'Animated Swatch GIF',
    payload: {
      fps: 6,
      maxEdge: 120,
      filename: 'swatch_anim.gif',
      frames: [
        `data:image/png;base64,${frameA.toString('base64')}`,
        `data:image/png;base64,${frameB.toString('base64')}`,
      ],
    },
  });

  const [aiDone, wfDone, gifDone] = await Promise.all([
    waitForTerminal(queue, aiJob.id),
    waitForTerminal(queue, wfJob.id),
    waitForTerminal(queue, gifJob.id, 8000),
  ]);

  assert.equal(aiDone.status, 'completed');
  assert.equal(wfDone.status, 'completed');
  assert.equal(gifDone.status, 'completed');
  assert.equal(gifDone.result?.downloadFilename, 'swatch_anim.gif');

  const gifArtifact = queue.getJobArtifact(gifJob.id);
  assert.ok(gifArtifact);
  assert.equal(gifArtifact.mimeType, 'image/gif');
  assert.equal(gifArtifact.buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
});
