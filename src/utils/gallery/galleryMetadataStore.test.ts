/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GALLERY_META_STORAGE_KEY,
  buildGalleryMetaKey,
  buildSmbMetaScope,
  extractAvailableTags,
  getGalleryItemMeta,
  hydrateItemsWithMetadata,
  loadGalleryMetadataMap,
  normalizeGalleryRating,
  normalizeGalleryTags,
  parseTagInput,
  setGalleryItemRating,
  setGalleryItemStarred,
  setGalleryItemTags,
  setGalleryItemsStarredBatch,
  type StorageLike,
} from '@/utils/gallery/galleryMetadataStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('buildGalleryMetaKey produces stable keys across path styles and isolates local vs SMB scopes', () => {
  const localKeyA = buildGalleryMetaKey('local', {
    filename: 'Hero.JPG',
    relativePath: 'Shoot\\Editorial\\Hero.JPG',
    sizeBytes: 245_120,
  });
  const localKeyB = buildGalleryMetaKey('local', {
    filename: 'Hero.JPG',
    relativePath: '/Shoot/Editorial/Hero.JPG',
    sizeBytes: 245_120,
  });
  assert.equal(localKeyA, localKeyB);

  const smbScope = buildSmbMetaScope('Studio-NAS.local', 'Photography/Archive');
  assert.equal(smbScope, 'smb:studio-nas.local/photography');

  const smbKey = buildGalleryMetaKey(smbScope, {
    filename: 'Hero.JPG',
    relativePath: 'Shoot/Editorial/Hero.JPG',
    sizeBytes: 245_120,
  });
  assert.notEqual(localKeyA, smbKey);
});

test('normalizeGalleryRating, normalizeGalleryTags, and parseTagInput sanitize inputs cleanly', () => {
  assert.equal(normalizeGalleryRating(-2), 0);
  assert.equal(normalizeGalleryRating(3.7), 4);
  assert.equal(normalizeGalleryRating(9), 5);
  assert.equal(normalizeGalleryRating(NaN), 0);

  assert.deepEqual(
    normalizeGalleryTags(['#Editorial', 'editorial', '  Warm Tone  ', '', '  ']),
    ['editorial', 'warm tone']
  );
  assert.deepEqual(
    parseTagInput('portrait, #Studio Light, PORTRAIT, final'),
    ['portrait', 'studio light', 'final']
  );
});

test('favorites, ratings, and tags persist accurately and hydrate back onto gallery items', () => {
  const storage = createMemoryStorage();
  const itemA: {
    id: string;
    filename: string;
    relativePath: string;
    subfolder: string;
    sizeBytes: number;
    starred: boolean;
    rating?: number;
    tags?: string[];
  } = {
    id: 'a',
    filename: 'portrait_01.jpg',
    relativePath: 'Curated_Atelier/Portraits/portrait_01.jpg',
    subfolder: 'Portraits',
    sizeBytes: 120_000,
    starred: true, // default-starred sample item
  };
  const itemB: {
    id: string;
    filename: string;
    relativePath: string;
    subfolder: string;
    sizeBytes: number;
    starred: boolean;
    rating?: number;
    tags?: string[];
  } = {
    id: 'b',
    filename: 'street_02.jpg',
    relativePath: 'Curated_Atelier/Street/street_02.jpg',
    subfolder: 'Street',
    sizeBytes: 220_000,
    starred: false,
  };

  // Explicit unstar overrides default-starred sample item across reloads
  setGalleryItemStarred('local', itemA, false, storage, 1000);
  setGalleryItemRating('local', itemA, 5, storage, 1001);
  setGalleryItemTags('local', itemA, ['Editorial', 'hero', 'editorial'], storage, 1002);

  // Batch star updates multiple items at once
  setGalleryItemsStarredBatch('local', [itemB], true, storage, 1003);
  setGalleryItemRating('local', itemB, 3, storage, 1004);
  setGalleryItemTags('local', itemB, ['editorial', 'night'], storage, 1005);

  const metaA = getGalleryItemMeta('local', itemA, storage);
  assert.equal(metaA?.starred, false);
  assert.equal(metaA?.rating, 5);
  assert.deepEqual(metaA?.tags, ['editorial', 'hero']);

  const reloadedMap = loadGalleryMetadataMap(storage);
  const hydrated = hydrateItemsWithMetadata([itemA, itemB], 'local', reloadedMap);
  assert.equal(hydrated[0].starred, false);
  assert.equal(hydrated[0].rating, 5);
  assert.deepEqual(hydrated[0].tags, ['editorial', 'hero']);
  assert.equal(hydrated[1].starred, true);
  assert.equal(hydrated[1].rating, 3);
  assert.deepEqual(hydrated[1].tags, ['editorial', 'night']);

  // Clearing rating back to 0 and tags to [] preserves explicit star state cleanly
  setGalleryItemRating('local', itemA, 0, storage, 1010);
  setGalleryItemTags('local', itemA, [], storage, 1011);
  const afterClear = getGalleryItemMeta('local', itemA, storage);
  assert.equal(afterClear?.starred, false);
  assert.equal(afterClear?.rating, undefined);
  assert.equal(afterClear?.tags, undefined);

  assert.deepEqual(extractAvailableTags(hydrated), [
    { tag: 'editorial', count: 2 },
    { tag: 'hero', count: 1 },
    { tag: 'night', count: 1 },
  ]);
});

test('corrupted localStorage payloads fail gracefully', () => {
  const storage = createMemoryStorage();
  storage.setItem(GALLERY_META_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadGalleryMetadataMap(storage), {});

  storage.setItem(GALLERY_META_STORAGE_KEY, '["unexpected"]');
  assert.deepEqual(loadGalleryMetadataMap(storage), {});
});
