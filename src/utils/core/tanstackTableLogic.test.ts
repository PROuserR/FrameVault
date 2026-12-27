/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_QUERY_DEFAULTS,
  computeVirtualTablePadding,
  createStudioQueryClient,
  queryKeys,
} from '@/utils/core/queryClient';
import {
  computePixelArea,
  resolveGallerySortField,
  toTanStackSorting,
} from '@/utils/core/tanstackTableLogic';

test('queryKeys produce stable keys and normalize search casing/whitespace', () => {
  assert.deepEqual(queryKeys.workspaceState, ['workspace', 'state']);
  assert.deepEqual(queryKeys.sqliteStorageStats, ['sqlite', 'storageStats']);
  assert.deepEqual(queryKeys.galleryCacheStats, ['gallery', 'cacheStats']);
  assert.deepEqual(queryKeys.virtualAlbums, ['gallery', 'virtualAlbums']);
  assert.deepEqual(
    queryKeys.workspaceSearch('  Sunset  '),
    queryKeys.workspaceSearch('sunset')
  );
});

test('createStudioQueryClient applies workstation query defaults', () => {
  const client = createStudioQueryClient();
  const defaults = client.getDefaultOptions();
  assert.equal(defaults.queries?.staleTime, STUDIO_QUERY_DEFAULTS.staleTime);
  assert.equal(defaults.queries?.gcTime, STUDIO_QUERY_DEFAULTS.gcTime);
  assert.equal(defaults.queries?.retry, STUDIO_QUERY_DEFAULTS.retry);
  assert.equal(defaults.queries?.refetchOnWindowFocus, false);
  assert.equal(defaults.mutations?.retry, 0);
});

test('computeVirtualTablePadding returns zero padding for empty windows', () => {
  assert.deepEqual(computeVirtualTablePadding([], 1200), {
    paddingTop: 0,
    paddingBottom: 0,
  });
});

test('computeVirtualTablePadding computes exact top and bottom spacer heights', () => {
  const padding = computeVirtualTablePadding(
    [
      { start: 240, end: 288 },
      { start: 288, end: 336 },
      { start: 336, end: 384 },
    ],
    1000
  );
  assert.deepEqual(padding, {
    paddingTop: 240,
    paddingBottom: 616,
  });
});

test('toTanStackSorting and resolveGallerySortField map sortable gallery columns cleanly', () => {
  assert.deepEqual(toTanStackSorting('size', 'desc'), [{ id: 'size', desc: true }]);
  assert.deepEqual(toTanStackSorting('name', 'asc'), [{ id: 'name', desc: false }]);
  assert.deepEqual(toTanStackSorting('rating', 'desc'), []);

  assert.equal(resolveGallerySortField('name'), 'name');
  assert.equal(resolveGallerySortField('folder'), 'folder');
  assert.equal(resolveGallerySortField('resolution'), 'resolution');
  assert.equal(resolveGallerySortField('size'), 'size');
  assert.equal(resolveGallerySortField('date'), 'date');
  assert.equal(resolveGallerySortField('actions'), null);
});

test('computePixelArea handles missing and invalid dimensions safely', () => {
  assert.equal(computePixelArea(1920, 1080), 2_073_600);
  assert.equal(computePixelArea(undefined, 1080), 0);
  assert.equal(computePixelArea(-100, 200), 0);
  assert.equal(computePixelArea(Number.NaN, 500), 0);
});
