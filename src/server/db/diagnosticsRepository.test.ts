import test from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteStore } from '../sqliteDb';

test('diagnosticsRepository persists, deduplicates, reopens, filters, and clears logs & crash reports', () => {
  const store = createSqliteStore(':memory:');

  try {
    const inserted = store.insertDiagnosticLogs([
      {
        level: 'info',
        source: 'server',
        module: 'api/scrape',
        message: 'Crawl started for https://user:secret@site.com',
        requestId: 'req_1',
        route: '/api/scrape',
      },
      {
        level: 'error',
        source: 'client',
        module: 'editor',
        message: 'WebGL shader compile warning',
        route: '/?tab=editor',
      },
    ]);

    assert.equal(inserted, 2);

    const errorLogs = store.queryDiagnosticLogs({ level: 'error' });
    assert.equal(errorLogs.length, 1);
    assert.equal(errorLogs[0]?.module, 'editor');

    const redactedServerLogs = store.queryDiagnosticLogs({ source: 'server' });
    assert.equal(redactedServerLogs.length, 1);
    assert.equal(redactedServerLogs[0]?.message.includes('secret'), false);

    // Crash deduplication & occurrence counter
    const first = store.upsertCrashReport({
      source: 'client',
      severity: 'error',
      errorName: 'TypeError',
      message: 'Cannot read property width of null',
      stack: 'TypeError: fail\n at render (blob:http://localhost:3000/11111111-1111-1111-1111-111111111111:10:5)',
      route: '/?tab=editor',
      breadcrumbs: [{ ts: Date.now(), category: 'ui', message: 'Clicked Crop' }],
    });

    assert.equal(first.occurrenceCount, 1);
    assert.equal(first.status, 'open');

    const updated = store.updateCrashStatus(first.id, 'resolved');
    assert.equal(updated?.status, 'resolved');

    // Recurrence should increment count and reopen resolved crash
    const second = store.upsertCrashReport({
      source: 'client',
      severity: 'fatal',
      errorName: 'TypeError',
      message: 'Cannot read property width of null',
      stack: 'TypeError: fail\n at render (blob:http://localhost:3000/22222222-2222-2222-2222-222222222222:18:9)',
      route: '/?tab=editor',
    });

    assert.equal(second.id, first.id);
    assert.equal(second.occurrenceCount, 2);
    assert.equal(second.status, 'open');
    assert.equal(second.severity, 'fatal');

    const summary = store.getDiagnosticsSummary();
    assert.equal(summary.totalCrashes, 1);
    assert.equal(summary.openCrashes, 1);
    assert.equal(summary.totalLogs, 2);
    assert.equal(summary.errorLogs24h, 1);

    assert.equal(store.clearDiagnosticLogs(), 2);
    assert.equal(store.clearCrashReports(), 1);
  } finally {
    store.close();
  }
});
