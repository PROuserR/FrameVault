import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let tempDir = '';
let prevSqlitePath: string | undefined;
let logsRoute: typeof import('./logs/route');
let crashesRoute: typeof import('./crashes/route');
let exportRoute: typeof import('./export/route');
let getSqliteStore: typeof import('@/server/sqliteDb').getSqliteStore;

before(async () => {
  prevSqlitePath = process.env.FRAMEVAULT_SQLITE_PATH;
  tempDir = mkdtempSync(join(tmpdir(), 'fv-diagnostics-route-test-'));
  process.env.FRAMEVAULT_SQLITE_PATH = join(tempDir, 'diag-test.sqlite');

  logsRoute = await import('./logs/route');
  crashesRoute = await import('./crashes/route');
  exportRoute = await import('./export/route');
  ({ getSqliteStore } = await import('@/server/sqliteDb'));
});

after(() => {
  try {
    getSqliteStore?.().close();
  } catch {
    // ignore close errors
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

test('diagnostics logs, crashes, and export routes ingest, deduplicate, update status, and export redacted bundles', async () => {
  // 1. Ingest log batch
  const logPost = await logsRoute.POST(
    new Request('http://localhost:3000/api/diagnostics/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [
          {
            level: 'warn',
            source: 'client',
            module: 'media-player',
            message: 'Slow seek frame decode using token=shouldBeRedacted',
            route: '/?tab=gallery',
          },
        ],
      }),
    })
  );
  assert.equal(logPost.status, 201);
  const logPostBody = await logPost.json();
  assert.equal(logPostBody.accepted, 1);

  const logGet = await logsRoute.GET(
    new Request('http://localhost:3000/api/diagnostics/logs?level=warn')
  );
  assert.equal(logGet.status, 200);
  const logGetBody = await logGet.json();
  assert.equal(logGetBody.logs.length, 1);
  assert.equal(logGetBody.logs[0].message.includes('shouldBeRedacted'), false);

  // 2. Ingest crash report and group duplicate
  const crashPayload = {
    source: 'client',
    severity: 'fatal',
    errorName: 'TypeError',
    message: 'Cannot read canvas context',
    stack: 'TypeError: Cannot read canvas context\n    at Editor.render (app.js:42:10)',
    route: '/?tab=editor',
    breadcrumbs: [{ ts: Date.now(), category: 'nav', message: 'Opened Photo Editor' }],
  };

  const c1 = await crashesRoute.POST(
    new Request('http://localhost:3000/api/diagnostics/crashes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(crashPayload),
    })
  );
  assert.equal(c1.status, 201);
  const c1Body = await c1.json();
  assert.equal(c1Body.crash.occurrenceCount, 1);

  const c2 = await crashesRoute.POST(
    new Request('http://localhost:3000/api/diagnostics/crashes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(crashPayload),
    })
  );
  assert.equal(c2.status, 201);
  const c2Body = await c2.json();
  assert.equal(c2Body.crash.id, c1Body.crash.id);
  assert.equal(c2Body.crash.occurrenceCount, 2);

  // 3. Patch crash status
  const patchRes = await crashesRoute.PATCH(
    new Request('http://localhost:3000/api/diagnostics/crashes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: c1Body.crash.id, status: 'acknowledged' }),
    })
  );
  assert.equal(patchRes.status, 200);
  const patchBody = await patchRes.json();
  assert.equal(patchBody.crash.status, 'acknowledged');

  // 4. Export redacted diagnostics bundle
  const exportRes = await exportRoute.GET();
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.headers.get('content-disposition')?.includes('framevault-diagnostics-'));
  const bundle = JSON.parse(await exportRes.text());
  assert.equal(bundle.schemaVersion, 'framevault-diagnostics/v1');
  assert.equal(bundle.crashes.length, 1);
  assert.ok(bundle.logs.length >= 1);

  // 5. Clear endpoints
  const delLogs = await logsRoute.DELETE();
  assert.equal(delLogs.status, 200);
  const delCrashes = await crashesRoute.DELETE();
  assert.equal(delCrashes.status, 200);
});
