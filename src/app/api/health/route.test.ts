import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET } from './route';

test('GET /api/health returns service status, endpoint map, capabilities, and limits', async () => {
  const req = new NextRequest('http://localhost:3000/api/health');
  const res = await GET(req);

  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.status, 'ok');
  assert.equal(typeof body.version, 'string');
  assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  assert.equal(body.endpoints?.system?.health, 'http://localhost:3000/api/health');
  assert.equal(body.endpoints?.processingAndEditing?.process, 'http://localhost:3000/api/process');
  assert.equal(body.capabilities?.sharpNative, true);
  assert.ok(body.limits?.maxProcessImageBytes > 0);
  assert.ok(Array.isArray(body.supportedOutputFormats));
  assert.ok(body.supportedOutputFormats.includes('webp'));
  assert.ok(Array.isArray(body.presets) && body.presets.length > 0);
});
