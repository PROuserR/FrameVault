import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { GET as listJobs, POST as enqueueJob } from './route';
import { GET as getJobOrArtifact, DELETE as cancelJob } from './[id]/route';
import { GET as streamJob } from './[id]/stream/route';

async function readSseText(res: Response): Promise<string> {
  assert.ok(res.body, 'SSE response should have a readable stream body');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let output = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    output += decoder.decode(value, { stream: true });
  }
  return output;
}

test('POST /api/jobs rejects invalid payloads with 400 and GET /api/jobs/[id] returns 404 for unknown jobs', async () => {
  const badReq = new NextRequest('http://localhost:3000/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'batch-image-process', payload: { images: [] } }),
  });
  const badRes = await enqueueJob(badReq);
  assert.equal(badRes.status, 400);

  const missingReq = new NextRequest('http://localhost:3000/api/jobs/job_does_not_exist');
  const missingRes = await getJobOrArtifact(missingReq, {
    params: Promise.resolve({ id: 'job_does_not_exist' }),
  });
  assert.equal(missingRes.status, 404);
});

test('POST /api/jobs -> GET /api/jobs/[id]/stream streams SSE events and downloads processed ZIP artifact', async () => {
  const pngBuffer = await sharp({
    create: {
      width: 24,
      height: 24,
      channels: 4,
      background: { r: 245, g: 158, b: 11, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const enqueueReq = new NextRequest('http://localhost:3000/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      kind: 'gallery-batch-export',
      title: 'WebP Batch Pack',
      payload: {
        format: 'webp',
        quality: 80,
        responseType: 'zip',
        archiveName: 'api_test_pack.zip',
        images: [
          {
            filename: 'sample_tile.png',
            imageBase64: `data:image/png;base64,${pngBuffer.toString('base64')}`,
          },
        ],
      },
    }),
  });

  const enqueueRes = await enqueueJob(enqueueReq);
  assert.equal(enqueueRes.status, 202);
  const { job, streamUrl } = await enqueueRes.json();
  assert.ok(job?.id);
  assert.equal(streamUrl, `/api/jobs/${encodeURIComponent(job.id)}/stream`);

  const sseReq = new NextRequest(`http://localhost:3000${streamUrl}`);
  const sseRes = await streamJob(sseReq, {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);

  const ssePayload = await readSseText(sseRes);
  assert.match(ssePayload, /event: snapshot/);
  assert.match(ssePayload, /event: completed/);
  assert.match(ssePayload, /api_test_pack\.zip/);

  const listRes = await listJobs();
  assert.equal(listRes.status, 200);
  const listed = await listRes.json();
  assert.ok(listed.jobs.some((entry: { id: string }) => entry.id === job.id));

  const downloadReq = new NextRequest(
    `http://localhost:3000/api/jobs/${encodeURIComponent(job.id)}?download=1`
  );
  const downloadRes = await getJobOrArtifact(downloadReq, {
    params: Promise.resolve({ id: job.id }),
  });
  assert.equal(downloadRes.status, 200);
  assert.equal(downloadRes.headers.get('content-type'), 'application/zip');
  const zipBytes = new Uint8Array(await downloadRes.arrayBuffer());
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
});

test('DELETE /api/jobs/[id] cancels active background job and closes SSE stream cleanly', async () => {
  const enqueueReq = new NextRequest('http://localhost:3000/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      kind: 'workspace-task',
      title: 'Long step task',
      payload: { steps: 12, stepDelayMs: 30 },
    }),
  });
  const enqueueRes = await enqueueJob(enqueueReq);
  assert.equal(enqueueRes.status, 202);
  const { job } = await enqueueRes.json();

  const sseRes = await streamJob(
    new NextRequest(`http://localhost:3000/api/jobs/${encodeURIComponent(job.id)}/stream`),
    { params: Promise.resolve({ id: job.id }) }
  );

  await new Promise((r) => setTimeout(r, 15));
  const cancelRes = await cancelJob(
    new NextRequest(`http://localhost:3000/api/jobs/${encodeURIComponent(job.id)}`, {
      method: 'DELETE',
    }),
    { params: Promise.resolve({ id: job.id }) }
  );
  assert.equal(cancelRes.status, 200);
  const cancelBody = await cancelRes.json();
  assert.equal(cancelBody.job.status, 'cancelled');

  const ssePayload = await readSseText(sseRes);
  assert.match(ssePayload, /event: cancelled/);
});
