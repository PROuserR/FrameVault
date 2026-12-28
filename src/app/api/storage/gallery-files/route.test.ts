/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let tempDir = '';
let GET: typeof import('./route').GET;
let POST: typeof import('./route').POST;
let DELETE: typeof import('./route').DELETE;
let getSqliteStore: typeof import('@/server/sqliteDb').getSqliteStore;

before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'fv-gallery-files-route-'));
  process.env.FRAMEVAULT_SQLITE_PATH = join(tempDir, 'gallery-files-test.sqlite');
  ({ GET, POST, DELETE } = await import('./route'));
  ({ getSqliteStore } = await import('@/server/sqliteDb'));
});

after(() => {
  try {
    getSqliteStore().close();
  } catch {
    // ignore
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('POST manifest + multipart thumbnail upload + GET ?list=1 + DELETE work end-to-end', async () => {
  const entries = Array.from({ length: 260 }, (_, i) => ({
    id: `fg_rt_${i}`,
    filename: `frame_${i}.jpg`,
    relativePath: `Trip_2026/Day_${i % 5}/frame_${i}.jpg`,
    mimeType: 'image/jpeg',
    width: 3840,
    height: 2160,
    lastModified: 1_710_000_000_000 + i * 1000,
    originalSizeBytes: 1_500_000 + i,
  }));

  const manifestReq = new Request('http://localhost:3000/api/storage/gallery-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'manifest',
      folderName: 'Trip_2026',
      replace: true,
      entries,
    }),
  });
  const manifestRes = await POST(manifestReq);
  assert.equal(manifestRes.status, 201);
  const manifestJson = await manifestRes.json();
  assert.equal(manifestJson.ok, true);
  assert.equal(manifestJson.count, 260);

  // Upload a compact thumbnail for frame_0 without replacing the other 259 manifest items
  const form = new FormData();
  form.append('folderName', 'Trip_2026');
  form.append('replace', 'false');
  form.append(
    'meta',
    JSON.stringify([
      {
        id: 'fg_rt_0',
        filename: 'frame_0.jpg',
        relativePath: 'Trip_2026/Day_0/frame_0.jpg',
        mimeType: 'image/webp',
        width: 3840,
        height: 2160,
        lastModified: 1_710_000_000_000,
        originalSizeBytes: 1_500_000,
        isThumbnail: true,
      },
    ])
  );
  form.append(
    'files',
    new File([new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 8, 7, 6])], 'frame_0.jpg', {
      type: 'image/webp',
    })
  );

  const uploadRes = await POST(
    new Request('http://localhost:3000/api/storage/gallery-files', {
      method: 'POST',
      body: form,
    })
  );
  assert.equal(uploadRes.status, 201);
  const uploadJson = await uploadRes.json();
  assert.equal(uploadJson.files.length, 1);
  assert.equal(uploadJson.files[0].hasBinary, true);
  assert.equal(uploadJson.files[0].isThumbnail, true);

  const listRes = await GET(new Request('http://localhost:3000/api/storage/gallery-files?list=1'));
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.folderName, 'Trip_2026');
  assert.equal(listJson.files.length, 260);

  const uploadedEntry = listJson.files.find((f: { id: string }) => f.id === 'fg_rt_0');
  assert.ok(uploadedEntry);
  assert.equal(uploadedEntry.hasBinary, true);
  assert.equal(uploadedEntry.isThumbnail, true);
  assert.equal(uploadedEntry.originalSizeBytes, 1_500_000);
  assert.equal(uploadedEntry.url, '/api/storage/gallery-files/fg_rt_0');

  const manifestOnlyEntry = listJson.files.find((f: { id: string }) => f.id === 'fg_rt_1');
  assert.ok(manifestOnlyEntry);
  assert.equal(manifestOnlyEntry.hasBinary, false);
  assert.equal(manifestOnlyEntry.url, '');

  const delRes = await DELETE();
  assert.equal(delRes.status, 200);
  const afterDel = await GET(new Request('http://localhost:3000/api/storage/gallery-files?list=1'));
  const afterJson = await afterDel.json();
  assert.equal(afterJson.files.length, 0);
});
