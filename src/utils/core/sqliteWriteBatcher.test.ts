/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SqliteWriteCoalescer,
  fingerprintJsonValue,
  mergeGalleryMetaEntry,
  type CoalescedGalleryMetaEntry,
} from './sqliteWriteBatcher';

test('fingerprintJsonValue produces identical hashes for equivalent JSON structures', () => {
  const a = fingerprintJsonValue({ mode: 'dark', themeId: 'studio', count: 3 });
  const b = fingerprintJsonValue({ mode: 'dark', themeId: 'studio', count: 3 });
  const c = fingerprintJsonValue({ mode: 'light', themeId: 'studio', count: 3 });

  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(fingerprintJsonValue(undefined), 'undefined');
  assert.equal(fingerprintJsonValue(null), 'null');
});

test('SqliteWriteCoalescer skips duplicate writes seeded from hydration', () => {
  const committed: Array<{ batch: Record<string, unknown>; keepalive: boolean }> = [];
  const coalescer = new SqliteWriteCoalescer({
    commitSettings: (batch, keepalive) => committed.push({ batch, keepalive }),
    commitGalleryMeta: () => {},
  });

  coalescer.seedCommittedSettings({
    themeConfig: { themeId: 'obsidian', mode: 'dark' },
    instagramMaxPosts: 200,
  });

  const replay1 = coalescer.enqueueSetting(
    'themeConfig',
    { themeId: 'obsidian', mode: 'dark' },
    0
  );
  const replay2 = coalescer.enqueueSetting('instagramMaxPosts', 200, 100);

  assert.deepEqual(replay1, { queued: false, skippedDuplicate: true });
  assert.deepEqual(replay2, { queued: false, skippedDuplicate: true });
  assert.equal(coalescer.flushSettings(), 0);
  assert.equal(committed.length, 0);
  assert.equal(coalescer.getMetrics().dedupedWritesSkipped, 2);
});

test('SqliteWriteCoalescer merges multiple dirty setting keys and synchronous bursts into one batch', async () => {
  const committed: Array<{ batch: Record<string, unknown>; keepalive: boolean }> = [];
  const coalescer = new SqliteWriteCoalescer({
    commitSettings: (batch, keepalive) => committed.push({ batch, keepalive }),
    commitGalleryMeta: () => {},
  });

  // Simulate synchronous reset loop calling save(..., 0) four times in a row
  coalescer.enqueueSetting('relayUrl', 'http://localhost:8787', 0);
  coalescer.enqueueSetting('relayUrl', 'http://localhost:9000', 0); // supersedes pending
  coalescer.enqueueSetting('showCapturePreviews', false, 0);
  coalescer.enqueueSetting('instagramMaxPosts', 120, 0);

  // Wait one microtask tick
  await Promise.resolve();

  assert.equal(committed.length, 1);
  assert.deepEqual(committed[0].batch, {
    relayUrl: 'http://localhost:9000',
    showCapturePreviews: false,
    instagramMaxPosts: 120,
  });
  const metrics = coalescer.getMetrics();
  assert.equal(metrics.batchesFlushed, 1);
  assert.equal(metrics.pendingCount, 0);
  // 1 overwrite saved + (3 - 1) batch merge = 3 writes saved
  assert.equal(metrics.coalescedWritesSaved, 3);
});

test('SqliteWriteCoalescer merges rapid gallery-meta mutations per metaKey without losing fields', () => {
  const committedMeta: Array<{ entries: CoalescedGalleryMetaEntry[]; keepalive: boolean }> = [];
  const coalescer = new SqliteWriteCoalescer({
    commitSettings: () => {},
    commitGalleryMeta: (entries, keepalive) => committedMeta.push({ entries, keepalive }),
  });

  coalescer.enqueueGalleryMeta(
    [{ metaKey: 'local:a.jpg', scope: 'local', starred: true, updatedAt: 100 }],
    500
  );
  coalescer.enqueueGalleryMeta(
    [{ metaKey: 'local:a.jpg', scope: 'local', rating: 5, updatedAt: 200 }],
    500
  );
  coalescer.enqueueGalleryMeta(
    [{ metaKey: 'local:b.jpg', scope: 'local', tags: ['hero'], updatedAt: 250 }],
    500
  );

  const flushed = coalescer.flushAll(true);
  assert.deepEqual(flushed, { settingsCount: 0, metaCount: 2 });
  assert.equal(committedMeta.length, 1);
  assert.equal(committedMeta[0].keepalive, true);

  const byKey = Object.fromEntries(committedMeta[0].entries.map((e) => [e.metaKey, e]));
  assert.equal(byKey['local:a.jpg'].starred, true);
  assert.equal(byKey['local:a.jpg'].rating, 5);
  assert.equal(byKey['local:a.jpg'].updatedAt, 200);
  assert.deepEqual(byKey['local:b.jpg'].tags, ['hero']);
});

test('mergeGalleryMetaEntry preserves existing fields when partial updates omit them', () => {
  const merged = mergeGalleryMetaEntry(
    { metaKey: 'k1', scope: 'local', starred: true, rating: 4, updatedAt: 10 },
    { metaKey: 'k1', scope: 'local', tags: ['landscape'], updatedAt: 20 }
  );
  assert.deepEqual(merged, {
    metaKey: 'k1',
    scope: 'local',
    starred: true,
    rating: 4,
    tags: ['landscape'],
    updatedAt: 20,
  });
});

test('clearSettingKeys cancels queued writes and allows re-committing cleared keys', () => {
  const committed: Record<string, unknown>[] = [];
  const coalescer = new SqliteWriteCoalescer({
    commitSettings: (batch) => committed.push(batch),
    commitGalleryMeta: () => {},
  });

  coalescer.seedCommittedSettings({ a: 1, b: 2 });
  coalescer.enqueueSetting('c', 3, 500);
  coalescer.clearSettingKeys(['a', 'c']);

  assert.equal(coalescer.flushSettings(), 0);
  assert.equal(committed.length, 0);

  // 'a' hash was cleared so setting 'a' to 1 again is no longer deduplicated
  const res = coalescer.enqueueSetting('a', 1, 500);
  assert.deepEqual(res, { queued: true, skippedDuplicate: false });
  coalescer.flushSettings();
  assert.deepEqual(committed, [{ a: 1 }]);
});
