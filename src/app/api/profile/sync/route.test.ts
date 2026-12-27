import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let tempDir = '';
let prevSqlitePath: string | undefined;
let registerPost: typeof import('@/app/api/auth/register/route').POST;
let syncGet: typeof import('./route').GET;
let syncPut: typeof import('./route').PUT;
let getSqliteStore: typeof import('@/server/sqliteDb').getSqliteStore;

before(async () => {
  prevSqlitePath = process.env.FRAMEVAULT_SQLITE_PATH;
  tempDir = mkdtempSync(join(tmpdir(), 'fv-profile-sync-test-'));
  process.env.FRAMEVAULT_SQLITE_PATH = join(tempDir, 'profile-sync-test.sqlite');

  ({ POST: registerPost } = await import('@/app/api/auth/register/route'));
  ({ GET: syncGet, PUT: syncPut } = await import('./route'));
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

test('GET and PUT /api/profile/sync require auth, sanitize secret keys, and persist user profiles', async () => {
  const unauthGet = await syncGet(new Request('http://localhost:3000/api/profile/sync'));
  assert.equal(unauthGet.status, 401);

  const regRes = await registerPost(
    new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.1.1' },
      body: JSON.stringify({
        username: 'SyncTester',
        password: 'StrongPassword!9',
      }),
    })
  );
  assert.equal(regRes.status, 201);
  const { token } = await regRes.json();

  const badPutRes = await syncPut(
    new Request('http://localhost:3000/api/profile/sync', {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: '{bad-json',
    })
  );
  assert.equal(badPutRes.status, 400);

  const putRes = await syncPut(
    new Request('http://localhost:3000/api/profile/sync', {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        settings: {
          themeConfig: { themeId: 'amber-darkroom' },
          apiKey: 'should-be-removed',
        },
        presets: [{ id: 'web-hero', name: 'Web Hero', outputFormat: 'webp' }],
        activePresetId: 'web-hero',
      }),
    })
  );
  assert.equal(putRes.status, 200);
  const putBody = await putRes.json();
  assert.equal(putBody.ok, true);
  assert.equal('apiKey' in putBody.profile.settings, false);

  const getRes = await syncGet(
    new Request('http://localhost:3000/api/profile/sync', {
      headers: { authorization: `Bearer ${token}` },
    })
  );
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.user.username, 'SyncTester');
  assert.deepEqual(getBody.profile.settings, {
    themeConfig: { themeId: 'amber-darkroom' },
  });
  assert.equal(getBody.profile.activePresetId, 'web-hero');
});
