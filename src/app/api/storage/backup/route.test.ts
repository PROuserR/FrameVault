import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

let tempDir = '';
let prevSqlitePath: string | undefined;
let backupGet: typeof import('./route').GET;
let backupPost: typeof import('./route').POST;
let stateGet: typeof import('../state/route').GET;
let statePut: typeof import('../state/route').PUT;
let getSqliteStore: typeof import('@/server/sqliteDb').getSqliteStore;

before(async () => {
  prevSqlitePath = process.env.FRAMEVAULT_SQLITE_PATH;
  tempDir = mkdtempSync(join(tmpdir(), 'fv-backup-route-test-'));
  process.env.FRAMEVAULT_SQLITE_PATH = join(tempDir, 'backup-test.sqlite');

  ({ GET: backupGet, POST: backupPost } = await import('./route'));
  ({ GET: stateGet, PUT: statePut } = await import('../state/route'));
  ({ getSqliteStore } = await import('@/server/sqliteDb'));
});

after(() => {
  try {
    getSqliteStore?.().close();
  } catch {
    // ignore close errors during teardown
  }
  if (prevSqlitePath === undefined) {
    delete process.env.FRAMEVAULT_SQLITE_PATH;
  } else {
    process.env.FRAMEVAULT_SQLITE_PATH = prevSqlitePath;
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('storage state + backup routes export stats/snapshots and restore backups transactionally', async () => {
  // Seed workspace setting via PUT /api/storage/state and an album via SQLite store
  const putRes = await statePut(
    new Request('http://localhost:3000/api/storage/state', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key: 'relayUrl',
        value: 'https://relay.example.internal',
      }),
    })
  );
  assert.equal(putRes.status, 200);

  const store = getSqliteStore();
  store.createAlbum({ name: 'Interview Portfolio', description: 'Refactored full-stack showcase' });

  // Check ?format=stats summary
  const statsRes = await backupGet(
    new NextRequest('http://localhost:3000/api/storage/backup?format=stats')
  );
  assert.equal(statsRes.status, 200);
  const statsBody = await statsRes.json();
  assert.ok(statsBody.stats.settingsCount >= 1);
  assert.equal(statsBody.stats.albumsCount, 1);

  // Export JSON backup snapshot
  const exportRes = await backupGet(new NextRequest('http://localhost:3000/api/storage/backup'));
  assert.equal(exportRes.status, 200);
  assert.match(exportRes.headers.get('content-disposition') || '', /^attachment; filename="framevault-sqlite-backup-/);
  const backupJson = await exportRes.json();
  assert.equal(backupJson.settings.relayUrl, 'https://relay.example.internal');
  assert.equal(backupJson.albums.length, 1);

  // Mutate state in DB before restoring
  await statePut(
    new Request('http://localhost:3000/api/storage/state', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'relayUrl', value: 'https://mutated.example' }),
    })
  );

  // Reject malformed JSON on POST /api/storage/backup
  const invalidRestoreRes = await backupPost(
    new NextRequest('http://localhost:3000/api/storage/backup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{invalid-json',
    })
  );
  assert.equal(invalidRestoreRes.status, 400);

  // Restore snapshot in replace mode
  const restoreRes = await backupPost(
    new NextRequest('http://localhost:3000/api/storage/backup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'replace', backup: backupJson }),
    })
  );
  assert.equal(restoreRes.status, 200);
  const restoreBody = await restoreRes.json();
  assert.equal(restoreBody.stats.albumsCount, 1);

  // Verify GET /api/storage/state reflects restored state
  const stateRes = await stateGet();
  assert.equal(stateRes.status, 200);
  const stateBody = await stateRes.json();
  assert.equal(stateBody.settings.relayUrl, 'https://relay.example.internal');
  assert.equal(stateBody.albums[0].name, 'Interview Portfolio');
});

test('gallery-files route returns cache stats by default and ordered file list with ?list=1', async () => {
  const { GET: galleryGet, DELETE: galleryDelete } = await import('../gallery-files/route');
  const store = getSqliteStore();
  store.replaceGalleryFolderFiles(
    [
      {
        id: 'route_fg_2',
        folderName: 'Spring_Set',
        relativePath: 'Spring_Set/b.jpg',
        filename: 'b.jpg',
        mimeType: 'image/jpeg',
        fileBytes: new Uint8Array([1, 2, 3, 4]),
      },
      {
        id: 'route_fg_1',
        folderName: 'Spring_Set',
        relativePath: 'Spring_Set/a.jpg',
        filename: 'a.jpg',
        mimeType: 'image/jpeg',
        fileBytes: new Uint8Array([5, 6, 7]),
      },
    ],
    true
  );

  const statsRes = await galleryGet(new Request('http://localhost:3000/api/storage/gallery-files'));
  assert.equal(statsRes.status, 200);
  const statsJson = await statsRes.json();
  assert.deepEqual(statsJson, { fileCount: 2, totalBytes: 7 });

  const listRes = await galleryGet(
    new Request('http://localhost:3000/api/storage/gallery-files?list=1')
  );
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.folderName, 'Spring_Set');
  assert.equal(listJson.fileCount, 2);
  assert.equal(listJson.files.length, 2);
  assert.deepEqual(
    listJson.files.map((f: { id: string; url: string }) => ({ id: f.id, url: f.url })),
    [
      { id: 'route_fg_1', url: '/api/storage/gallery-files/route_fg_1' },
      { id: 'route_fg_2', url: '/api/storage/gallery-files/route_fg_2' },
    ]
  );

  const delRes = await galleryDelete();
  assert.equal(delRes.status, 200);
  const afterDelList = await galleryGet(
    new Request('http://localhost:3000/api/storage/gallery-files?list=1')
  );
  const afterDelJson = await afterDelList.json();
  assert.equal(afterDelJson.fileCount, 0);
  assert.equal(afterDelJson.files.length, 0);
});
