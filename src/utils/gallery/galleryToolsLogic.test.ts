/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import {
  buildBulkRenamePlan,
  buildBulkRenameShellScript,
  countActiveSmartFilters,
  detectGalleryDuplicates,
  matchesGalleryDateFilter,
  matchesGallerySizeFilter,
  normalizeDuplicateFilename,
  selectDuplicateCopyIds,
} from '@/utils/gallery/galleryToolsLogic';
import { filterFolderGalleryItems, hasActiveGalleryFilters } from '@/utils/gallery/folderGalleryLogic';

function makeItem(overrides: Partial<FolderGalleryItem> & { id: string; filename: string }): FolderGalleryItem {
  return {
    relativePath: overrides.relativePath || `Gallery/${overrides.filename}`,
    subfolder: overrides.subfolder || 'Root',
    previewUrl: `/samples/${overrides.filename}`,
    width: 1200,
    height: 800,
    sizeBytes: 500_000,
    lastModified: new Date('2026-12-20T12:00:00Z').getTime(),
    format: 'JPG',
    starred: false,
    rotationDeg: 0,
    ...overrides,
  };
}

test('matchesGalleryDateFilter supports presets and custom inclusive ranges', () => {
  const nowMs = new Date('2026-12-22T15:00:00').getTime();
  const todayMs = new Date('2026-12-22T09:00:00').getTime();
  const fiveDaysAgo = nowMs - 5 * 86_400_000;
  const fortyDaysAgo = nowMs - 40 * 86_400_000;

  assert.equal(matchesGalleryDateFilter(todayMs, { datePreset: 'today', nowMs }), true);
  assert.equal(matchesGalleryDateFilter(fiveDaysAgo, { datePreset: 'today', nowMs }), false);
  assert.equal(matchesGalleryDateFilter(fiveDaysAgo, { datePreset: '7d', nowMs }), true);
  assert.equal(matchesGalleryDateFilter(fortyDaysAgo, { datePreset: '30d', nowMs }), false);
  assert.equal(matchesGalleryDateFilter(fortyDaysAgo, { datePreset: 'year', nowMs }), true);
  assert.equal(
    matchesGalleryDateFilter(new Date('2026-12-15T12:00:00').getTime(), {
      datePreset: 'custom',
      dateFrom: '2026-12-10',
      dateTo: '2026-12-16',
    }),
    true
  );
  assert.equal(
    matchesGalleryDateFilter(new Date('2026-12-18T12:00:00').getTime(), {
      datePreset: 'custom',
      dateFrom: '2026-12-10',
      dateTo: '2026-12-16',
    }),
    false
  );
});

test('matchesGallerySizeFilter buckets byte sizes cleanly', () => {
  assert.equal(matchesGallerySizeFilter(100_000, 'tiny'), true);
  assert.equal(matchesGallerySizeFilter(500_000, 'tiny'), false);
  assert.equal(matchesGallerySizeFilter(500_000, 'small'), true);
  assert.equal(matchesGallerySizeFilter(4 * 1024 * 1024, 'medium'), true);
  assert.equal(matchesGallerySizeFilter(15 * 1024 * 1024, 'large'), true);
  assert.equal(matchesGallerySizeFilter(100, 'all'), true);
});

test('filterFolderGalleryItems supports multi-tag AND filtering plus size/date smart filters', () => {
  const items = [
    makeItem({ id: '1', filename: 'a.jpg', sizeBytes: 100_000, tags: ['portrait', 'studio'] }),
    makeItem({ id: '2', filename: 'b.jpg', sizeBytes: 4 * 1024 * 1024, tags: ['portrait', 'outdoor'] }),
    makeItem({ id: '3', filename: 'c.jpg', sizeBytes: 4 * 1024 * 1024, tags: ['studio'] }),
  ];

  const byTags = filterFolderGalleryItems(items, {
    query: '',
    subfolder: 'all',
    orientation: 'all',
    favoritesOnly: false,
    tagFilters: ['portrait', 'studio'],
  });
  assert.deepEqual(byTags.map((i) => i.id), ['1']);

  const bySize = filterFolderGalleryItems(items, {
    query: '',
    subfolder: 'all',
    orientation: 'all',
    favoritesOnly: false,
    sizePreset: 'medium',
  });
  assert.deepEqual(bySize.map((i) => i.id), ['2', '3']);

  assert.equal(countActiveSmartFilters({ datePreset: '7d', sizePreset: 'small', tagFilters: ['a', 'b'] }), 4);
  assert.equal(
    hasActiveGalleryFilters({
      query: '',
      subfolder: 'all',
      orientation: 'all',
      favoritesOnly: false,
      sizePreset: 'large',
    }),
    true
  );
});

test('detectGalleryDuplicates groups exact, size, and normalized filename duplicates', () => {
  assert.equal(normalizeDuplicateFilename('Portrait (1).JPG'), 'portrait.jpg');
  assert.equal(normalizeDuplicateFilename('studio_shot_copy.png'), 'studio_shot.png');

  const items = [
    makeItem({ id: 'a1', filename: 'sunset.jpg', sizeBytes: 2_000_000, lastModified: 100 }),
    makeItem({ id: 'a2', filename: 'sunset (1).jpg', sizeBytes: 2_000_000, lastModified: 300 }),
    makeItem({ id: 'b1', filename: 'other.jpg', sizeBytes: 2_000_000, lastModified: 200 }),
    makeItem({ id: 'c1', filename: 'sunset_copy.jpg', sizeBytes: 1_500_000, lastModified: 400 }),
  ];

  const exact = detectGalleryDuplicates(items, 'exact');
  assert.equal(exact.groups.length, 1);
  assert.equal(exact.duplicateItemCount, 1);
  assert.equal(exact.reclaimableBytes, 2_000_000);

  const bySize = detectGalleryDuplicates(items, 'size');
  assert.equal(bySize.groups.length, 1);
  assert.equal(bySize.groups[0].items.length, 3);

  const byName = detectGalleryDuplicates(items, 'name');
  assert.equal(byName.groups.length, 1);
  assert.equal(byName.groups[0].items.length, 3);

  const removeOlder = selectDuplicateCopyIds(exact.groups, 'newest');
  assert.deepEqual(Array.from(removeOlder), ['a1']);
  const removeNewer = selectDuplicateCopyIds(exact.groups, 'oldest');
  assert.deepEqual(Array.from(removeNewer), ['a2']);
});

test('buildBulkRenamePlan expands tokens, preserves extensions, resolves collisions, and emits safe script', () => {
  const items = [
    makeItem({
      id: '1',
      filename: 'My Photo.JPG',
      relativePath: '2026/Trip/My Photo.JPG',
      subfolder: '2026/Trip',
      lastModified: new Date('2026-05-02T12:00:00').getTime(),
      width: 4000,
      height: 3000,
    }),
    makeItem({
      id: '2',
      filename: 'My Photo.JPG',
      relativePath: '2026/Trip/My Photo.JPG',
      subfolder: '2026/Trip',
      lastModified: new Date('2026-05-02T12:00:00').getTime(),
      width: 4000,
      height: 3000,
    }),
  ];

  const plan = buildBulkRenamePlan(items, {
    template: '{date}_{folder}_{name}',
    startNumber: 1,
    findText: 'My Photo',
    replaceText: 'Shot',
    caseSensitiveFind: false,
    caseMode: 'snake',
  });

  assert.equal(plan.changedCount, 2);
  assert.equal(plan.collisionCount, 1);
  assert.equal(plan.entries[0].nextFilename, '2026_05_02_trip_shot.jpg');
  assert.equal(plan.entries[1].nextFilename, '2026_05_02_trip_shot_2.jpg');

  const script = buildBulkRenameShellScript(plan);
  assert.match(script, /mv -n --/);
  assert.match(script, /2026_05_02_trip_shot\.jpg/);
});
