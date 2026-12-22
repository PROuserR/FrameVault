/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBearerToken,
  hashPassword,
  hashSessionToken,
  sanitizeProfileInput,
  verifyPassword,
} from './authLogic';
import { SqliteAuthError, createSqliteStore } from './sqliteDb';

test('scrypt password hashing verifies matching password and rejects wrong ones', () => {
  const hash = hashPassword('Str0ngPass!');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('Str0ngPass!', hash), true);
  assert.equal(verifyPassword('WrongPass!', hash), false);
  assert.equal(verifyPassword('Str0ngPass!', 'corrupted'), false);

  // Per-user salt produces distinct hashes
  const hash2 = hashPassword('Str0ngPass!');
  assert.notEqual(hash, hash2);
});

test('extractBearerToken and sanitizeProfileInput guard headers and strip secret keys', () => {
  const sampleToken = 'abcdefghijklmnopqrstuvwxyz123456';
  assert.equal(extractBearerToken(`Bearer ${sampleToken}`), sampleToken);
  assert.equal(extractBearerToken('Basic abc123'), null);
  assert.equal(extractBearerToken('Bearer short'), null);

  const sanitized = sanitizeProfileInput({
    settings: {
      themeId: 'amber-darkroom',
      instagramSession: 'should-be-stripped',
      apiKey: 'secret-123',
      nested: { password: 'nope', sidebarCollapsed: true },
    },
    presets: [{ id: 'p1', name: 'WebP 1600', quality: 86 }],
    activePresetId: 'p1',
    galleryMeta: { 'local::a.jpg::100': { starred: true, rating: 5, tags: ['hero'] } },
  });

  assert.equal(sanitized.settings.themeId, 'amber-darkroom');
  assert.equal('apiKey' in sanitized.settings, false);
  assert.equal('instagramSession' in sanitized.settings, false);
  assert.deepEqual(sanitized.settings.nested, { sidebarCollapsed: true });
  assert.equal(sanitized.presets.length, 1);
  assert.equal(sanitized.activePresetId, 'p1');
});

test('SQLite store registers, authenticates, persists profiles, revokes sessions, and cascades deletes', () => {
  const store = createSqliteStore(':memory:');
  try {
    // Reject invalid inputs
    assert.throws(
      () => store.registerUser({ username: 'a', password: 'Password123!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );
    assert.throws(
      () => store.registerUser({ username: 'valid_user', password: '123' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );

    const reg = store.registerUser({
      username: 'Alex_Dev',
      password: 'Password123!',
      displayName: 'Alex',
    });
    assert.equal(reg.user.username, 'Alex_Dev');
    assert.equal(reg.user.displayName, 'Alex');
    assert.ok(reg.token.length >= 32);

    // Duplicate case-insensitive username returns 409
    assert.throws(
      () => store.registerUser({ username: 'alex_dev', password: 'Password123!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 409
    );

    // Wrong password returns 401
    assert.throws(
      () => store.loginUser({ username: 'alex_dev', password: 'WrongPassword!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 401
    );

    // Session verification succeeds
    const verified = store.verifySession(reg.token);
    assert.equal(verified?.id, reg.user.id);
    assert.equal(store.verifySession('invalid-token'), null);
    assert.notEqual(hashSessionToken(reg.token), reg.token);

    // Save & reload profile
    const saved = store.saveUserProfile(reg.user.id, {
      settings: { themeConfig: { themeId: 'forest-studio' }, sidebarCollapsed: true },
      presets: [{ id: 'custom-1', name: 'Portfolio WebP', outputFormat: 'webp' }],
      activePresetId: 'custom-1',
      galleryMeta: { 'local::demo.jpg::1000': { starred: true, rating: 5, tags: ['editorial'] } },
    });
    assert.ok(saved.updatedAt > 0);

    const loaded = store.getUserProfile(reg.user.id);
    assert.deepEqual(loaded.settings, {
      themeConfig: { themeId: 'forest-studio' },
      sidebarCollapsed: true,
    });
    assert.equal(loaded.activePresetId, 'custom-1');
    assert.equal(loaded.presets.length, 1);
    assert.deepEqual(loaded.galleryMeta, {
      'local::demo.jpg::1000': { starred: true, rating: 5, tags: ['editorial'] },
    });

    // Logout revokes token
    store.revokeSession(reg.token);
    assert.equal(store.verifySession(reg.token), null);

    // Login issues new working session
    const login = store.loginUser({ username: 'alex_dev', password: 'Password123!' });
    assert.equal(store.verifySession(login.token)?.id, reg.user.id);

    // Deleting user cascades sessions & profile
    assert.equal(store.deleteUser(reg.user.id), true);
    assert.equal(store.verifySession(login.token), null);
    assert.equal(store.getUserProfile(reg.user.id).updatedAt, 0);
  } finally {
    store.close();
  }
});

test('SQLite workspace store persists app_kv, gallery_metadata, and virtual albums with cascades', () => {
  const store = createSqliteStore(':memory:');
  try {
    // Workspace KV settings strip secrets and reject invalid keys
    store.setWorkspaceSetting('themeConfig', {
      themeId: 'atelier-light',
      apiKey: 'should-strip',
    });
    assert.deepEqual(store.getWorkspaceSetting('themeConfig'), {
      themeId: 'atelier-light',
    });
    assert.throws(
      () => store.setWorkspaceSetting('bad key with spaces', { ok: true }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );

    // Gallery metadata batch upsert & partial merge
    const applied = store.upsertGalleryMetadataEntries([
      {
        metaKey: 'local::hero.jpg::1024',
        scope: 'local',
        starred: true,
        rating: 5,
        tags: ['Featured', 'Art'],
      },
      {
        metaKey: 'smb:nas/share::clip.mp4::2048',
        scope: 'smb:nas/share',
        tags: ['motion'],
      },
    ]);
    assert.equal(applied, 2);

    // Partial update preserves starred/tags
    store.upsertGalleryMetadataEntries([
      {
        metaKey: 'local::hero.jpg::1024',
        scope: 'local',
        rating: 4,
      },
    ]);
    const localMeta = store.getGalleryMetadataMap('local');
    assert.equal(localMeta['local::hero.jpg::1024'].starred, true);
    assert.equal(localMeta['local::hero.jpg::1024'].rating, 4);
    assert.deepEqual(localMeta['local::hero.jpg::1024'].tags, ['featured', 'art']);

    // Virtual albums CRUD & cross-folder item membership
    const album = store.createAlbum({
      name: 'Client Shortlist',
      description: 'Top selects across NAS and local folders',
      color: '#2563eb',
    });
    assert.equal(album.color, '#2563EB');
    assert.equal(album.itemCount, 0);

    const afterAdd = store.addItemsToAlbum(album.id, [
      {
        metaKey: 'local::hero.jpg::1024',
        scope: 'local',
        filename: 'hero.jpg',
        relativePath: '2026/hero.jpg',
        sizeBytes: 1024,
        mediaKind: 'image',
      },
      {
        metaKey: 'smb:nas/share::clip.mp4::2048',
        scope: 'smb:nas/share',
        filename: 'clip.mp4',
        relativePath: 'Video/clip.mp4',
        sizeBytes: 2048,
        mediaKind: 'video',
      },
    ]);
    assert.equal(afterAdd?.itemCount, 2);
    assert.equal(store.getAlbumItems(album.id).length, 2);

    const renamed = store.updateAlbum(album.id, { name: 'Final Exhibition' });
    assert.equal(renamed?.name, 'Final Exhibition');

    const afterRemove = store.removeItemsFromAlbum(album.id, ['local::hero.jpg::1024']);
    assert.equal(afterRemove?.itemCount, 1);

    assert.equal(store.deleteAlbum(album.id), true);
    assert.equal(store.listAlbums().length, 0);
    assert.equal(store.getAlbumItems(album.id).length, 0);
  } finally {
    store.close();
  }
});

test('SQLite backup export, restore (merge & replace), stats, and global search escape wildcards', () => {
  const store = createSqliteStore(':memory:');
  try {
    store.setWorkspaceSetting('themeConfig', {
      themeId: 'midnight-obsidian',
      apiKey: 'strip-me',
    });
    store.upsertGalleryMetadataEntries([
      {
        metaKey: 'local::portrait_100%.jpg::4096',
        scope: 'local',
        starred: true,
        rating: 5,
        tags: ['Editorial', '100%_Match'],
      },
      {
        metaKey: 'smb:nas/archive::summer_walk.jpg::2048',
        scope: 'smb:nas/archive',
        starred: false,
        rating: 3,
        tags: ['travel'],
      },
    ]);

    const album = store.createAlbum({
      name: 'Client_100% Picks',
      description: 'Top selects from studio and NAS',
      color: '#10b981',
    });
    store.addItemsToAlbum(album.id, [
      {
        metaKey: 'local::portrait_100%.jpg::4096',
        scope: 'local',
        filename: 'portrait_100%.jpg',
        relativePath: 'Studio/portrait_100%.jpg',
        sizeBytes: 4096,
        mediaKind: 'image',
      },
    ]);

    const stats = store.getStorageStats();
    assert.equal(stats.settingsCount, 1);
    assert.equal(stats.galleryMetaCount, 2);
    assert.equal(stats.starredCount, 1);
    assert.equal(stats.albumsCount, 1);
    assert.equal(stats.albumItemsCount, 1);
    assert.equal(stats.dbSizeBytes, 0); // in-memory DB has no file size

    const backup = store.exportWorkspaceBackup();
    assert.equal(backup.version, 1);
    assert.equal(backup.albums.length, 1);
    assert.equal(backup.albumItems.length, 1);
    assert.deepEqual(backup.settings.themeConfig, { themeId: 'midnight-obsidian' });

    // Search matches albums, tags, and files
    const albumHits = store.searchWorkspaceStorage('client_100%').filter((r) => r.kind === 'album');
    assert.equal(albumHits.length, 1);
    assert.equal(albumHits[0].title, 'Client_100% Picks');

    const fileHits = store.searchWorkspaceStorage('portrait_100%').filter((r) => r.kind === 'file');
    assert.equal(fileHits.length, 1);
    assert.equal(fileHits[0].title, 'portrait_100%.jpg');
    assert.equal(fileHits[0].albumId, album.id);

    const tagHits = store.searchWorkspaceStorage('editorial').filter((r) => r.kind === 'tag');
    assert.equal(tagHits.length, 1);
    assert.equal(tagHits[0].tag, 'editorial');
    assert.equal(tagHits[0].itemCount, 1);

    // Wildcard characters must be treated literally (no false matches against summer_walk.jpg)
    assert.equal(store.searchWorkspaceStorage('%').filter((r) => r.kind === 'file').length, 1);
    assert.equal(store.searchWorkspaceStorage('summer%').filter((r) => r.kind === 'file').length, 0);
    assert.equal(store.searchWorkspaceStorage('100%_m').filter((r) => r.kind === 'tag').length, 1);
    assert.equal(store.searchWorkspaceStorage('100X_m').filter((r) => r.kind === 'tag').length, 0);

    // Restore in merge mode strips secret keys and skips invalid entries
    const mergeRes = store.importWorkspaceBackup(
      {
        version: 1,
        settings: {
          'bad key': { nope: true },
          uiPrefs: { compact: true, token: 'must-strip' },
        },
        galleryMeta: {
          'local::new_shot.jpg::512': {
            scope: 'local',
            starred: true,
            rating: 4,
            tags: ['fresh'],
          },
          '': { scope: 'local', starred: true },
        },
        albums: [
          {
            id: 'alb_merged_1',
            name: 'Merged Set',
            description: '',
            color: '#6366f1',
          },
        ],
        albumItems: [
          {
            albumId: 'alb_merged_1',
            metaKey: 'local::new_shot.jpg::512',
            scope: 'local',
            filename: 'new_shot.jpg',
            relativePath: 'new_shot.jpg',
            sizeBytes: 512,
            mediaKind: 'image',
          },
          {
            albumId: 'missing_album',
            metaKey: 'local::orphan.jpg::10',
            scope: 'local',
            filename: 'orphan.jpg',
            relativePath: 'orphan.jpg',
            sizeBytes: 10,
            mediaKind: 'image',
          },
        ],
      },
      'merge'
    );
    assert.equal(mergeRes.mode, 'merge');
    assert.equal(mergeRes.restoredSettings, 1);
    assert.equal(mergeRes.restoredMeta, 1);
    assert.equal(mergeRes.restoredAlbums, 1);
    assert.equal(mergeRes.restoredAlbumItems, 1); // orphan skipped
    assert.ok(mergeRes.skippedEntries >= 3);
    assert.equal(store.getStorageStats().albumsCount, 2);
    assert.deepEqual(store.getWorkspaceSetting('uiPrefs'), { compact: true });
    assert.deepEqual(store.getWorkspaceSetting('themeConfig'), { themeId: 'midnight-obsidian' });

    // Restore in replace mode wipes previous rows and loads only the backup
    const replaceRes = store.importWorkspaceBackup(backup, 'replace');
    assert.equal(replaceRes.mode, 'replace');
    const afterReplaceStats = store.getStorageStats();
    assert.equal(afterReplaceStats.settingsCount, 1);
    assert.equal(afterReplaceStats.galleryMetaCount, 2);
    assert.equal(afterReplaceStats.albumsCount, 1);
    assert.equal(afterReplaceStats.albumItemsCount, 1);
    assert.equal(store.getWorkspaceSetting('uiPrefs'), null);
  } finally {
    store.close();
  }
});

