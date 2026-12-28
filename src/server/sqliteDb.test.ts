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

test('SQLite stores binary Pixel Blast image cards, persists custom order, deletes, and rejects SVG', () => {
  const store = createSqliteStore(':memory:');
  try {
    const samplePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const sampleJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8]);

    // SVG mime must be blocked for inline binary serving safety
    assert.throws(
      () =>
        store.upsertPixelBlastCards([
          {
            id: 'card_svg_blocked',
            title: 'Bad SVG',
            filename: 'bad.svg',
            mimeType: 'image/svg+xml',
            imageBytes: new Uint8Array([60, 115, 118, 103, 62]),
          },
        ]),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );

    const saved = store.upsertPixelBlastCards([
      {
        id: 'card_1',
        title: 'First Art',
        sourceLabel: 'Uploaded Image',
        sourceKind: 'upload',
        filename: 'first.png',
        mimeType: 'image/png',
        imageBytes: samplePng,
        width: 800,
        height: 600,
      },
      {
        id: 'card_2',
        title: 'Second Art',
        sourceLabel: 'Uploaded Image',
        sourceKind: 'upload',
        filename: 'second.jpg',
        mimeType: 'image/jpeg',
        imageBytes: sampleJpg,
        width: 1200,
        height: 900,
      },
    ]);
    assert.equal(saved.length, 2);
    assert.deepEqual(
      saved.map((c) => c.id),
      ['card_1', 'card_2']
    );
    assert.equal(saved[0].url, '/api/storage/pixel-blast-cards/card_1');

    // Binary retrieval matches exact bytes and MIME
    const bin = store.getPixelBlastCardBinary('card_1');
    assert.equal(bin?.mimeType, 'image/png');
    assert.deepEqual(Array.from(bin?.bytes || []), Array.from(samplePng));

    // Adding a third card places it at the front without overwriting existing cards
    const afterThird = store.upsertPixelBlastCards([
      {
        id: 'card_3',
        title: 'Remote Art',
        sourceLabel: 'Capture Studio',
        sourceKind: 'capture',
        filename: 'remote.jpg',
        externalUrl: 'https://example.com/art.jpg',
      },
    ]);
    assert.deepEqual(
      afterThird.map((c) => c.id),
      ['card_3', 'card_1', 'card_2']
    );
    assert.equal(afterThird[0].url, 'https://example.com/art.jpg');

    // Reorder persists custom order across fresh queries
    const reordered = store.reorderPixelBlastCards(['card_2', 'card_3', 'card_1']);
    assert.deepEqual(
      reordered.map((c) => c.id),
      ['card_2', 'card_3', 'card_1']
    );
    assert.deepEqual(
      store.listPixelBlastCards().map((c) => c.id),
      ['card_2', 'card_3', 'card_1']
    );

    // Delete removes target card cleanly
    assert.equal(store.deletePixelBlastCard('card_3'), true);
    assert.deepEqual(
      store.listPixelBlastCards().map((c) => c.id),
      ['card_2', 'card_1']
    );
  } finally {
    store.close();
  }
});

test('SQLite manages multiple Pixel Blast image decks with independent card order, moves, and cascade deletes', () => {
  const store = createSqliteStore(':memory:');
  try {
    const initialDecks = store.listPixelBlastDecks();
    assert.equal(initialDecks.length, 1);
    assert.equal(initialDecks[0].id, 'default');
    assert.equal(initialDecks[0].name, 'Main Deck');

    // Cannot delete the sole remaining deck
    assert.throws(
      () => store.deletePixelBlastDeck('default'),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );

    const portraits = store.createPixelBlastDeck('Portraits');
    const landscapes = store.createPixelBlastDeck('Landscapes');
    assert.equal(store.listPixelBlastDecks().length, 3);

    const renamed = store.renamePixelBlastDeck(portraits.id, 'Editorial Portraits');
    assert.equal(renamed?.name, 'Editorial Portraits');

    const samplePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    store.upsertPixelBlastCards([
      {
        id: 'card_main_1',
        deckId: 'default',
        title: 'Main One',
        filename: 'm1.png',
        mimeType: 'image/png',
        imageBytes: samplePng,
      },
      {
        id: 'card_port_1',
        deckId: portraits.id,
        title: 'Portrait One',
        filename: 'p1.png',
        mimeType: 'image/png',
        imageBytes: samplePng,
      },
      {
        id: 'card_port_2',
        deckId: portraits.id,
        title: 'Portrait Two',
        filename: 'p2.png',
        mimeType: 'image/png',
        imageBytes: samplePng,
      },
    ]);

    assert.equal(store.listPixelBlastCards('default').length, 1);
    assert.equal(store.listPixelBlastCards(portraits.id).length, 2);

    // Reordering Portraits must not affect Main Deck
    store.reorderPixelBlastCards(['card_port_2', 'card_port_1'], portraits.id);
    assert.deepEqual(
      store.listPixelBlastCards(portraits.id).map((c) => c.id),
      ['card_port_2', 'card_port_1']
    );
    assert.deepEqual(
      store.listPixelBlastCards('default').map((c) => c.id),
      ['card_main_1']
    );

    // Move a card from Portraits into Landscapes
    store.movePixelBlastCardToDeck('card_port_2', landscapes.id);
    assert.deepEqual(
      store.listPixelBlastCards(portraits.id).map((c) => c.id),
      ['card_port_1']
    );
    assert.deepEqual(
      store.listPixelBlastCards(landscapes.id).map((c) => c.id),
      ['card_port_2']
    );

    // Deleting Portraits removes its remaining cards but keeps Main Deck & Landscapes intact
    const afterDelete = store.deletePixelBlastDeck(portraits.id);
    assert.equal(afterDelete.deleted, true);
    assert.deepEqual(
      afterDelete.decks.map((d) => d.id),
      ['default', landscapes.id]
    );
    assert.equal(store.listPixelBlastCards('default').length, 1);
    assert.equal(store.listPixelBlastCards(landscapes.id).length, 1);
    assert.equal(store.getPixelBlastCardBinary('card_port_1'), null);
  } finally {
    store.close();
  }
});

test('SQLite stores gallery folder binary files, marks SVG non-inline, and supports replace/clear', () => {
  const store = createSqliteStore(':memory:');
  try {
    const samplePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const sampleSvg = new Uint8Array([60, 115, 118, 103, 62]); // "<svg>"
    const sampleMp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

    const saved = store.replaceGalleryFolderFiles(
      [
        {
          id: 'fg_1',
          folderName: 'Trip',
          relativePath: 'Trip/photo.png',
          filename: 'photo.png',
          mimeType: 'image/png',
          fileBytes: samplePng,
        },
        {
          id: 'fg_2',
          folderName: 'Trip',
          relativePath: 'Trip/vector.svg',
          filename: 'vector.svg',
          mimeType: 'image/svg+xml',
          fileBytes: sampleSvg,
        },
      ],
      true
    );

    assert.equal(saved.length, 2);
    assert.equal(saved[0].isInlineSafe, true);
    assert.equal(saved[0].url, '/api/storage/gallery-files/fg_1');
    assert.equal(saved[1].isInlineSafe, false);

    const pngBin = store.getGalleryFolderFileBinary('fg_1');
    assert.equal(pngBin?.mimeType, 'image/png');
    assert.equal(pngBin?.isInlineSafe, true);
    assert.deepEqual(Array.from(pngBin?.bytes || []), Array.from(samplePng));

    const svgBin = store.getGalleryFolderFileBinary('fg_2');
    assert.equal(svgBin?.isInlineSafe, false);
    assert.equal(svgBin?.mimeType, 'application/octet-stream');

    // Append a second batch without replacing existing entries
    store.replaceGalleryFolderFiles(
      [
        {
          id: 'fg_3',
          folderName: 'Trip',
          relativePath: 'Trip/clip.mp4',
          filename: 'clip.mp4',
          mimeType: 'video/mp4',
          fileBytes: sampleMp4,
        },
      ],
      false
    );
    assert.ok(store.getGalleryFolderFileBinary('fg_1'));
    assert.equal(store.getGalleryFolderFileBinary('fg_3')?.mimeType, 'video/mp4');

    // List persisted gallery files ordered by relativePath/filename with durable URLs
    const listedFiles = store.listGalleryFolderFiles();
    assert.equal(listedFiles.length, 3);
    assert.deepEqual(
      listedFiles.map((f) => ({ id: f.id, relativePath: f.relativePath, url: f.url })),
      [
        { id: 'fg_3', relativePath: 'Trip/clip.mp4', url: '/api/storage/gallery-files/fg_3' },
        { id: 'fg_1', relativePath: 'Trip/photo.png', url: '/api/storage/gallery-files/fg_1' },
        { id: 'fg_2', relativePath: 'Trip/vector.svg', url: '/api/storage/gallery-files/fg_2' },
      ]
    );

    // Clear removes all gallery folder files cleanly
    const removed = store.clearGalleryFolderFiles();
    assert.equal(removed, 3);
    assert.equal(store.getGalleryFolderFileBinary('fg_1'), null);
    assert.equal(store.getGalleryFolderFileBinary('fg_3'), null);
    assert.equal(store.listGalleryFolderFiles().length, 0);
  } finally {
    store.close();
  }
});

test('SQLite storage stats and Gallery cache stats accurately report media cache usage', () => {
  const store = createSqliteStore(':memory:');
  try {
    const emptyStats = store.getStorageStats();
    assert.equal(emptyStats.galleryCacheFiles, 0);
    assert.equal(emptyStats.galleryCacheBytes, 0);
    assert.equal(emptyStats.pixelBlastDecksCount, 1); // default Main Deck
    assert.equal(emptyStats.pixelBlastCardsCount, 0);
    assert.equal(emptyStats.pixelBlastCacheBytes, 0);
    assert.equal(emptyStats.studioAssetsCount, 0);
    assert.equal(emptyStats.studioAssetsBytes, 0);
    assert.deepEqual(store.getGalleryFolderCacheStats(), { fileCount: 0, totalBytes: 0 });

    const png1 = new Uint8Array(120).fill(7);
    const png2 = new Uint8Array(80).fill(9);
    const pbBytes = new Uint8Array(64).fill(5);
    const studioBytes = new Uint8Array(200).fill(3);

    store.replaceGalleryFolderFiles(
      [
        { id: 'gc_1', folderName: 'Set', relativePath: 'Set/a.png', filename: 'a.png', mimeType: 'image/png', fileBytes: png1 },
        { id: 'gc_2', folderName: 'Set', relativePath: 'Set/b.png', filename: 'b.png', mimeType: 'image/png', fileBytes: png2 },
      ],
      true
    );
    store.upsertPixelBlastCards([
      {
        id: 'pb_stat_1',
        deckId: 'default',
        title: 'Stat Card',
        filename: 'stat.png',
        mimeType: 'image/png',
        imageBytes: pbBytes,
      },
    ]);
    store.saveStudioAssets(
      'editor',
      [{ id: 'sa_1', scope: 'editor', filename: 'edit.png', mimeType: 'image/png', assetBytes: studioBytes }],
      true
    );

    assert.deepEqual(store.getGalleryFolderCacheStats(), { fileCount: 2, totalBytes: 200 });
    const populated = store.getStorageStats();
    assert.equal(populated.galleryCacheFiles, 2);
    assert.equal(populated.galleryCacheBytes, 200);
    assert.equal(populated.pixelBlastDecksCount, 1);
    assert.equal(populated.pixelBlastCardsCount, 1);
    assert.equal(populated.pixelBlastCacheBytes, 64);
    assert.equal(populated.studioAssetsCount, 1);
    assert.equal(populated.studioAssetsBytes, 200);

    store.clearGalleryFolderFiles();
    assert.deepEqual(store.getGalleryFolderCacheStats(), { fileCount: 0, totalBytes: 0 });
  } finally {
    store.close();
  }
});

test('SQLite backup exports Pixel Blast deck/card metadata without blobs and restores cleanly in merge/replace modes', () => {
  const store = createSqliteStore(':memory:');
  try {
    const editorial = store.createPixelBlastDeck('Editorial');
    const sampleBlob = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 10, 20, 30, 40]);

    store.upsertPixelBlastCards([
      {
        id: 'pb_keep_blob',
        deckId: editorial.id,
        title: 'Blob Card',
        sourceLabel: 'Upload',
        sourceKind: 'upload',
        filename: 'blob.png',
        mimeType: 'image/png',
        imageBytes: sampleBlob,
        width: 800,
        height: 600,
      },
      {
        id: 'pb_ext_url',
        deckId: 'default',
        title: 'External Card',
        sourceLabel: 'Curated',
        sourceKind: 'curated',
        filename: 'ext.jpg',
        externalUrl: 'https://example.com/photo.jpg',
      },
    ]);

    const backup = store.exportWorkspaceBackup();
    assert.ok(Array.isArray(backup.pixelBlastDecks));
    assert.ok(Array.isArray(backup.pixelBlastCards));
    assert.equal(backup.pixelBlastDecks.length, 2);
    assert.equal(backup.pixelBlastCards.length, 2);

    const exportedBlobCard = backup.pixelBlastCards.find((c) => c.id === 'pb_keep_blob');
    assert.ok(exportedBlobCard);
    assert.equal(exportedBlobCard.hasImageBlob, true);
    assert.equal(exportedBlobCard.width, 800);
    assert.equal(exportedBlobCard.height, 600);
    assert.equal('imageBytes' in exportedBlobCard, false);

    // Replace restore with updated title + unsafe/orphan card skipped must preserve existing blob bytes
    const replaceRes = store.importWorkspaceBackup(
      {
        version: 1,
        app: 'FrameVault',
        settings: {},
        galleryMeta: {},
        albums: [],
        albumItems: [],
        pixelBlastDecks: [
          { id: 'default', name: 'Main Deck', sortOrder: 0, createdAt: 1000, updatedAt: 1000 },
          { id: editorial.id, name: 'Editorial Renamed', sortOrder: 1, createdAt: 1000, updatedAt: 2000 },
        ],
        pixelBlastCards: [
          {
            ...exportedBlobCard,
            title: 'Blob Card Updated',
            externalUrl: 'javascript:alert(1)', // stripped by sanitizer
          },
          {
            id: 'pb_orphan',
            deckId: 'missing_deck_id',
            title: 'Orphan',
            sourceKind: 'upload',
            filename: 'o.png',
          },
        ],
      },
      'replace'
    );

    assert.equal(replaceRes.restoredPixelBlastDecks, 2);
    assert.equal(replaceRes.restoredPixelBlastCards, 1);
    assert.equal(replaceRes.skippedEntries, 1);

    const decksAfterReplace = store.listPixelBlastDecks();
    assert.equal(decksAfterReplace.find((d) => d.id === editorial.id)?.name, 'Editorial Renamed');
    const cardsAfterReplace = store.listPixelBlastCards();
    assert.equal(cardsAfterReplace.length, 1);
    assert.equal(cardsAfterReplace[0].title, 'Blob Card Updated');
    // Existing image blob survived metadata replace
    const preserved = store.getPixelBlastCardBinary('pb_keep_blob');
    assert.ok(preserved);
    assert.deepEqual(Array.from(preserved.bytes), Array.from(sampleBlob));

    // Merge restore adds a new deck and card while preserving existing decks, cards, and blob bytes
    const mergeRes = store.importWorkspaceBackup(
      {
        version: 1,
        app: 'FrameVault',
        settings: {},
        galleryMeta: {},
        albums: [],
        albumItems: [],
        pixelBlastDecks: [
          { id: 'merged_deck', name: 'Merged Deck', sortOrder: 2, createdAt: 3000, updatedAt: 3000 },
        ],
        pixelBlastCards: [
          {
            id: 'pb_merged_ext',
            deckId: 'merged_deck',
            title: 'Merged External',
            sourceLabel: 'Curated',
            sourceKind: 'curated',
            filename: 'merged.jpg',
            externalUrl: 'https://example.com/merged.jpg',
          },
        ],
      },
      'merge'
    );
    assert.equal(mergeRes.restoredPixelBlastDecks, 1);
    assert.equal(mergeRes.restoredPixelBlastCards, 1);
    assert.equal(store.listPixelBlastDecks().length, 3);
    assert.equal(store.listPixelBlastCards().length, 2);
    assert.ok(store.getPixelBlastCardBinary('pb_keep_blob'));

    // Legacy backup without pixelBlastDecks/pixelBlastCards leaves Pixel Blast untouched even in replace mode
    const legacyRes = store.importWorkspaceBackup(
      {
        version: 1,
        app: 'FrameVault',
        settings: { theme: { mode: 'dark' } },
        galleryMeta: {},
        albums: [],
        albumItems: [],
      },
      'replace'
    );
    assert.equal(legacyRes.restoredPixelBlastDecks, 0);
    assert.equal(legacyRes.restoredPixelBlastCards, 0);
    assert.equal(store.listPixelBlastDecks().length, 3);
    assert.equal(store.listPixelBlastCards().length, 2);
  } finally {
    store.close();
  }
});

test('gallery_folder_files supports >200 manifest entries, metadata columns, and preserves binaries across manifest upserts', () => {
  const store = createSqliteStore(':memory:');
  try {
    const manifest = Array.from({ length: 350 }, (_, i) => ({
      id: `fg_manifest_${i}`,
      folderName: 'BigFolder',
      relativePath: `BigFolder/sub_${i % 7}/img_${i}.jpg`,
      filename: `img_${i}.jpg`,
      mimeType: 'image/jpeg',
      width: 1920,
      height: 1080,
      lastModified: 1_700_000_000_000 + i * 100,
      originalSizeBytes: 500_000 + i,
    }));

    const inserted = store.upsertGalleryFolderManifest(manifest, true);
    assert.equal(inserted, 350);

    const listedInitial = store.listGalleryFolderFiles();
    assert.equal(listedInitial.length, 350);
    assert.equal(listedInitial[0].hasBinary, false);
    assert.equal(listedInitial[0].url, '');
    assert.equal(listedInitial[0].originalSizeBytes, 500_000);
    assert.equal(listedInitial[0].width, 1920);
    assert.equal(listedInitial[0].height, 1080);
    assert.equal(store.getGalleryFolderFileBinary('fg_manifest_0'), null);

    // Upload compact thumbnail binary for item 0 without wiping the other 349 manifest entries
    const thumbBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
    const saved = store.replaceGalleryFolderFiles(
      [
        {
          id: 'fg_manifest_0',
          folderName: 'BigFolder',
          relativePath: 'BigFolder/sub_0/img_0.jpg',
          filename: 'img_0.jpg',
          mimeType: 'image/webp',
          fileBytes: thumbBytes,
          width: 4000,
          height: 3000,
          lastModified: 1_700_000_000_000,
          originalSizeBytes: 2_500_000,
          isThumbnail: true,
        },
      ],
      false
    );
    assert.equal(saved.length, 1);
    assert.equal(saved[0].hasBinary, true);
    assert.equal(saved[0].isThumbnail, true);
    assert.equal(saved[0].originalSizeBytes, 2_500_000);
    assert.equal(saved[0].width, 4000);

    const bin = store.getGalleryFolderFileBinary('fg_manifest_0');
    assert.ok(bin);
    assert.deepEqual(Array.from(bin.bytes), Array.from(thumbBytes));

    // Re-upserting manifest with replaceExisting = false must preserve existing binary bytes
    store.upsertGalleryFolderManifest([manifest[0]], false);
    const binAfterManifest = store.getGalleryFolderFileBinary('fg_manifest_0');
    assert.ok(binAfterManifest);
    assert.deepEqual(Array.from(binAfterManifest.bytes), Array.from(thumbBytes));

    assert.equal(store.listGalleryFolderFiles().length, 350);
  } finally {
    store.close();
  }
});





