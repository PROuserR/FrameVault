import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { GET, POST } from './route';

async function createSamplePngBuffer(width = 24, height = 24): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 47, g: 107, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

test('GET /api/process exposes supported formats, presets, and limits', async () => {
  const res = await GET();
  assert.equal(res.status, 200);

  const body = await res.json();
  assert.equal(body.endpoint, '/api/process');
  assert.equal(body.method, 'POST');
  assert.ok(Array.isArray(body.presets) && body.presets.length > 0);
  assert.ok(Array.isArray(body.outputFormats) && body.outputFormats.includes('webp'));
  assert.ok(body.limits?.maxInputBytes > 0);
});

test('POST /api/process validates missing inputs and malformed JSON bodies', async () => {
  const emptyJsonReq = new NextRequest('http://localhost:3000/api/process', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ format: 'webp' }),
  });
  const emptyRes = await POST(emptyJsonReq);
  assert.equal(emptyRes.status, 400);
  const emptyBody = await emptyRes.json();
  assert.match(emptyBody.error, /imageUrl|imageBase64|file/i);

  const badJsonReq = new NextRequest('http://localhost:3000/api/process', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{not-valid-json',
  });
  const badRes = await POST(badJsonReq);
  assert.equal(badRes.status, 400);
});

test('POST /api/process transforms a JSON base64 image into WebP with resize + preset', async () => {
  const pngBuffer = await createSamplePngBuffer(24, 24);
  const req = new NextRequest('http://localhost:3000/api/process', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      imageBase64: `data:image/png;base64,${pngBuffer.toString('base64')}`,
      preset: 'golden_hour',
      format: 'webp',
      quality: 85,
      resize: { mode: 'maxEdge', maxEdge: 16 },
      responseType: 'json',
    }),
  });

  const res = await POST(req);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.format, 'webp');
  assert.equal(body.mimeType, 'image/webp');
  assert.equal(body.sourceWidth, 24);
  assert.equal(body.sourceHeight, 24);
  assert.equal(body.width, 16);
  assert.equal(body.height, 16);
  assert.equal(body.appliedPreset, 'golden_hour');
  assert.ok(typeof body.dataUri === 'string' && body.dataUri.startsWith('data:image/webp;base64,'));
});

test('POST /api/process accepts multipart/form-data uploads and returns hardened binary headers', async () => {
  const pngBuffer = await createSamplePngBuffer(20, 12);
  const formData = new FormData();
  formData.append(
    'file',
    new File([new Uint8Array(pngBuffer)], 'sample.png', { type: 'image/png' })
  );
  formData.append(
    'options',
    JSON.stringify({
      format: 'png',
      preset: 'none',
      transform: { rotate: 90 },
      responseType: 'binary',
    })
  );

  const req = new NextRequest('http://localhost:3000/api/process', {
    method: 'POST',
    body: formData,
  });

  const res = await POST(req);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('x-image-width'), '12');
  assert.equal(res.headers.get('x-image-height'), '20');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  const outBytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(Array.from(outBytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
});
