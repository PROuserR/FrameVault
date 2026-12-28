/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeLocalGallerySessionWithView,
  reconstructLocalGalleryFromCachedFiles,
  sanitizeAssistantSessionSnapshot,
  sanitizeCaptureDraftSnapshot,
  sanitizeCaptureSessionSnapshot,
  sanitizeFaceSortSessionSnapshot,
  sanitizeImageGenDraftSnapshot,
  sanitizeImagesForSqliteSnapshot,
  sanitizeLocalGallerySessionSnapshot,
  sanitizeLocalGalleryViewStateSnapshot,
  sanitizePixelBlastSessionSnapshot,
  sanitizeSmbGalleryCatalogSnapshot,
  sanitizeSmbGallerySessionSnapshot,
  sanitizeTabIdForSqlite,
} from './workspacePersistenceLogic';
import { createInitialGameState } from '@/utils/pixel-blast/pixelBlastLogic';

test('sanitizeTabIdForSqlite accepts valid studio tabs and rejects invalid values', () => {
  assert.equal(sanitizeTabIdForSqlite('pixelblast'), 'pixelblast');
  assert.equal(sanitizeTabIdForSqlite(' editor '), 'editor');
  assert.equal(sanitizeTabIdForSqlite('unknown-tab'), null);
  assert.equal(sanitizeTabIdForSqlite(123), null);
});

test('sanitizeImagesForSqliteSnapshot drops blob URLs and oversized data URLs while keeping valid items', () => {
  const hugeDataUrl = `data:image/png;base64,${'A'.repeat(100_000)}`;
  const validItems = sanitizeImagesForSqliteSnapshot([
    {
      id: 'blob-1',
      thumbnailUrl: 'blob:http://localhost:3000/abc',
      fullUrl: 'blob:http://localhost:3000/abc',
      altText: 'Dead blob',
      format: 'png',
      isUnshrunk: false,
      unshrinkMethod: 'Local',
      filename: 'dead.png',
    },
    {
      id: 'huge-inline',
      thumbnailUrl: hugeDataUrl,
      fullUrl: hugeDataUrl,
      altText: 'Too huge inline',
      format: 'png',
      isUnshrunk: true,
      unshrinkMethod: 'Local',
      filename: 'huge.png',
    },
    {
      id: 'valid-http',
      thumbnailUrl: hugeDataUrl,
      fullUrl: 'https://example.com/photo.jpg',
      altText: 'Remote photo',
      format: 'jpg',
      isUnshrunk: true,
      unshrinkMethod: 'Master',
      filename: 'photo.jpg',
      width: 1920,
      height: 1080,
    },
  ]);

  assert.equal(validItems.length, 1);
  assert.equal(validItems[0].id, 'valid-http');
  assert.equal(validItems[0].thumbnailUrl, 'https://example.com/photo.jpg');
  assert.equal(validItems[0].width, 1920);
});

test('sanitizeCaptureSessionSnapshot preserves triage and rating maps only for retained image IDs', () => {
  const snap = sanitizeCaptureSessionSnapshot({
    images: [
      {
        id: 'img-1',
        thumbnailUrl: 'https://example.com/1.jpg',
        fullUrl: 'https://example.com/1.jpg',
        altText: 'One',
        format: 'jpg',
        isUnshrunk: true,
        unshrinkMethod: 'Direct',
        filename: 'one.jpg',
      },
    ],
    pageTitle: 'Gallery One',
    sourceUrl: 'https://example.com/gallery',
    activeCaptureMode: 'instagram',
    triageMap: { 'img-1': 'pick', 'img-missing': 'reject' },
    ratingMap: { 'img-1': 5, 'img-missing': 4, 'img-bad': 99 },
  });

  assert.ok(snap);
  assert.equal(snap.images.length, 1);
  assert.equal(snap.activeCaptureMode, 'instagram');
  assert.deepEqual(snap.triageMap, { 'img-1': 'pick' });
  assert.deepEqual(snap.ratingMap, { 'img-1': 5 });
});

test('sanitizePixelBlastSessionSnapshot converts live PLAYING boards to PAUSED on restore and strips blob uploads', () => {
  const liveBoard = createInitialGameState(16, 'timed', () => 0.25);
  liveBoard.score = 450;
  liveBoard.blasts = 4;

  const snap = sanitizePixelBlastSessionSnapshot({
    gridSize: 16,
    keepAspectRatio: true,
    opponentMode: 'rival',
    rivalDifficulty: 'hard',
    mode: 'timed',
    selectedImageId: 'pb-alpine-mirror',
    uploadedItems: [
      {
        id: 'blob-upload',
        title: 'Local Blob',
        sourceLabel: 'Folder',
        sourceKind: 'upload',
        url: 'blob:http://localhost:3000/dead',
        filename: 'dead.jpg',
      },
      {
        id: 'http-upload',
        title: 'Saved URL',
        sourceLabel: 'Capture Studio',
        sourceKind: 'capture',
        url: 'https://example.com/art.jpg',
        filename: 'art.jpg',
      },
    ],
    gameState: liveBoard,
    rivalState: { ...liveBoard, score: 200 },
    raceElapsedSec: 18.4,
    raceScores: { player: 2, rival: 1 },
  });

  assert.ok(snap);
  assert.equal(snap.gameState?.phase, 'PAUSED');
  assert.equal(snap.rivalState?.phase, 'PAUSED');
  assert.equal(snap.gameState?.score, 450);
  assert.equal(snap.uploadedItems.length, 1);
  assert.equal(snap.uploadedItems[0].id, 'http-upload');
  assert.deepEqual(snap.raceScores, { player: 2, rival: 1 });
});

test('sanitizeImageGenDraftSnapshot clamps dimensions and step ranges safely', () => {
  const draft = sanitizeImageGenDraftSnapshot({
    mode: 'img2img',
    img2imgSubMode: 'outpaint',
    prompt: 'cinematic portrait',
    negativePrompt: 'blurry',
    width: 99999,
    height: 10,
    steps: 900,
    cfgScale: 7.5,
    batchCount: 10,
  });

  assert.ok(draft);
  assert.equal(draft.mode, 'img2img');
  assert.equal(draft.img2imgSubMode, 'outpaint');
  assert.equal(draft.width, 4096);
  assert.equal(draft.height, 64);
  assert.equal(draft.steps, 150);
  assert.equal(draft.batchCount, 4);
});

test('sanitizeGalleryActiveSource and sanitizeLocalGallerySessionSnapshot strip blob URLs and compact thumbnails', async () => {
  const mod = await import('./workspacePersistenceLogic');
  assert.equal(mod.sanitizeGalleryActiveSource('local'), 'local');
  assert.equal(mod.sanitizeGalleryActiveSource('smb'), 'smb');
  assert.equal(mod.sanitizeGalleryActiveSource('invalid'), null);

  const restored = mod.sanitizeLocalGallerySessionSnapshot({
    folderName: 'Studio_Shoot',
    browseMode: 'flat',
    currentFolderPath: '2026/Portraits',
    layoutMode: 'masonry',
    gridZoom: 5,
    gridFitMode: 'contain',
    items: [
      {
        id: 'blob-item',
        filename: 'ephemeral.jpg',
        relativePath: 'Studio_Shoot/ephemeral.jpg',
        subfolder: 'Root',
        previewUrl: 'blob:http://localhost:3000/dead',
        width: 800,
        height: 600,
        sizeBytes: 1200,
        lastModified: 1700000000000,
        format: 'JPG',
        starred: false,
        rotationDeg: 0,
      },
      {
        id: 'fg_1',
        filename: 'hero.jpg',
        relativePath: 'Studio_Shoot/2026/Portraits/hero.jpg',
        subfolder: '2026/Portraits',
        previewUrl: '/api/storage/gallery-files/fg_1',
        thumbnailUrl: 'data:image/jpeg;base64,/9j/4AAQ',
        width: 1920,
        height: 1080,
        sizeBytes: 54000,
        lastModified: 1700000000000,
        format: 'JPG',
        starred: true,
        rating: 5,
        tags: ['featured'],
        rotationDeg: 90,
        mediaKind: 'image',
      },
      {
        id: 'fg_2',
        filename: 'reel.mp4',
        relativePath: 'Studio_Shoot/reel.mp4',
        subfolder: 'Root',
        previewUrl: '/api/storage/gallery-files/fg_2',
        thumbnailUrl: 'data:image/jpeg;base64,poster',
        width: 1280,
        height: 720,
        sizeBytes: 154000,
        lastModified: 1700000000000,
        format: 'MP4',
        starred: false,
        rotationDeg: 0,
        mediaKind: 'video',
      },
    ],
    otherFiles: [
      {
        id: 'other_1',
        filename: 'notes.txt',
        relativePath: 'Studio_Shoot/notes.txt',
        subfolder: '',
        sizeBytes: 42,
        lastModified: 1700000000000,
        ext: 'TXT',
        mimeType: 'text/plain',
        downloadUrl: '/api/storage/gallery-files/other_1',
      },
      {
        id: 'other_blob',
        filename: 'temp.txt',
        relativePath: 'Studio_Shoot/temp.txt',
        subfolder: '',
        sizeBytes: 10,
        lastModified: 1700000000000,
        ext: 'TXT',
        mimeType: 'text/plain',
        downloadUrl: 'blob:http://localhost:3000/dead-other',
      },
    ],
  });

  assert.ok(restored);
  assert.equal(restored.folderName, 'Studio_Shoot');
  assert.equal(restored.browseMode, 'flat');
  assert.equal(restored.layoutMode, 'masonry');
  assert.equal(restored.gridZoom, 5);
  assert.equal(restored.gridFitMode, 'contain');
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items[0].id, 'fg_1');
  // Image data URL thumbnail is compacted out because previewUrl is already durable
  assert.equal(restored.items[0].thumbnailUrl, undefined);
  // Video poster thumbnail is kept
  assert.equal(restored.items[1].thumbnailUrl, 'data:image/jpeg;base64,poster');
  assert.equal(restored.otherFiles[0].downloadUrl, '/api/storage/gallery-files/other_1');
  assert.equal(restored.otherFiles[1].downloadUrl, undefined);
});

test('mergeLocalGallerySessionWithView prefers fresher view state and prunes invalid selection or lightbox IDs', () => {
  const session = sanitizeLocalGallerySessionSnapshot({
    folderName: 'Curated_Atelier',
    currentFolderPath: '',
    layoutMode: 'grid',
    selectedIds: ['item_1'],
    lightboxItemId: null,
    items: [
      {
        id: 'item_1',
        filename: 'a.jpg',
        relativePath: 'Curated_Atelier/2026/a.jpg',
        subfolder: '2026',
        previewUrl: '/samples/atelier_1.jpg',
        width: 1200,
        height: 800,
        sizeBytes: 1000,
        lastModified: 1700000000000,
        format: 'JPG',
        starred: false,
        rotationDeg: 0,
      },
      {
        id: 'item_2',
        filename: 'b.jpg',
        relativePath: 'Curated_Atelier/2026/b.jpg',
        subfolder: '2026',
        previewUrl: '/samples/atelier_2.jpg',
        width: 1200,
        height: 800,
        sizeBytes: 1000,
        lastModified: 1700000000000,
        format: 'JPG',
        starred: true,
        rotationDeg: 0,
      },
    ],
    savedAt: 1000,
  });
  assert.ok(session);

  const newerView = sanitizeLocalGalleryViewStateSnapshot({
    folderName: 'Curated_Atelier',
    currentFolderPath: '2026',
    layoutMode: 'masonry',
    favoritesOnly: true,
    onlyHumanFaces: true,
    activeAlbumId: 'alb_fav',
    selectedIds: ['item_2', 'missing_id'],
    lightboxItemId: 'item_2',
    visibleLimit: 120,
    smartFilters: { datePreset: '7d', sizePreset: 'medium', tagFilters: ['editorial'] },
    showSmartFilters: true,
    savedAt: 2000,
  });
  assert.ok(newerView);

  const merged = mergeLocalGallerySessionWithView(session, newerView);
  assert.equal(merged.currentFolderPath, '2026');
  assert.equal(merged.layoutMode, 'masonry');
  assert.equal(merged.favoritesOnly, true);
  assert.equal(merged.onlyHumanFaces, true);
  assert.equal(merged.activeAlbumId, 'alb_fav');
  assert.deepEqual(merged.selectedIds, ['item_2']);
  assert.equal(merged.lightboxItemId, 'item_2');
  assert.equal(merged.visibleLimit, 120);
  assert.equal(merged.showSmartFilters, true);
  assert.deepEqual(merged.smartFilters.tagFilters, ['editorial']);
});

test('reconstructLocalGalleryFromCachedFiles restores media items, companion files, and view state', () => {
  const view = sanitizeLocalGalleryViewStateSnapshot({
    folderName: 'Exhibition_Set',
    currentFolderPath: 'Room_A',
    layoutMode: 'list',
    selectedIds: ['fg_1'],
    lightboxItemId: 'fg_1',
    savedAt: 5000,
  });

  const rebuilt = reconstructLocalGalleryFromCachedFiles(
    [
      {
        id: 'fg_1',
        folderName: 'Exhibition_Set',
        relativePath: 'Exhibition_Set/Room_A/photo.jpg',
        filename: 'photo.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 4200,
        createdAt: 4000,
        url: '/api/storage/gallery-files/fg_1',
      },
      {
        id: 'other_1',
        folderName: 'Exhibition_Set',
        relativePath: 'Exhibition_Set/notes.txt',
        filename: 'notes.txt',
        mimeType: 'text/plain',
        sizeBytes: 120,
        createdAt: 4000,
        url: '/api/storage/gallery-files/other_1',
      },
    ],
    view
  );

  assert.ok(rebuilt);
  assert.equal(rebuilt.folderName, 'Exhibition_Set');
  assert.equal(rebuilt.currentFolderPath, 'Room_A');
  assert.equal(rebuilt.layoutMode, 'list');
  assert.deepEqual(rebuilt.selectedIds, ['fg_1']);
  assert.equal(rebuilt.lightboxItemId, 'fg_1');
  assert.equal(rebuilt.items.length, 1);
  assert.equal(rebuilt.items[0].previewUrl, '/api/storage/gallery-files/fg_1');
  assert.equal(rebuilt.otherFiles.length, 1);
  assert.equal(rebuilt.otherFiles[0].downloadUrl, '/api/storage/gallery-files/other_1');
});

test('sanitizeSmbGallerySessionSnapshot omits secret password fields and restores SMB workspace state', () => {
  const snap = sanitizeSmbGallerySessionSnapshot({
    isConnected: true,
    isVirtualDemo: true,
    host: '192.168.1.42',
    port: 445,
    share: 'StudioArchive',
    password: 'super-secret-password',
    currentFolderPath: 'Lookbooks',
    layoutMode: 'masonry',
    favoritesOnly: true,
    selectedIds: ['demo_1'],
    lightboxItemId: 'demo_1',
    showConnectionWorkbench: false,
  });

  assert.ok(snap);
  assert.equal(snap.isConnected, true);
  assert.equal(snap.isVirtualDemo, true);
  assert.equal(snap.share, 'StudioArchive');
  assert.equal(snap.currentFolderPath, 'Lookbooks');
  assert.equal(snap.layoutMode, 'masonry');
  assert.equal(snap.showConnectionWorkbench, false);
  assert.equal('password' in (snap as unknown as Record<string, unknown>), false);
});

test('sanitizeCaptureDraftSnapshot and CaptureSession selectedImageId/faceScanMap sanitize safely', () => {
  const draft = sanitizeCaptureDraftSnapshot({
    mode: 'paste',
    url: 'https://studio.example.com',
    customHtml: '<img src="https://studio.example.com/a.jpg" />',
    nestedMaxGalleries: 999,
    igProfileInput: '@studio_handle',
  });
  assert.ok(draft);
  assert.equal(draft.mode, 'paste');
  assert.equal(draft.nestedMaxGalleries, 200);
  assert.equal(draft.igProfileInput, '@studio_handle');

  const session = sanitizeCaptureSessionSnapshot({
    images: [
      {
        id: 'cap-1',
        thumbnailUrl: 'https://studio.example.com/a.jpg',
        fullUrl: 'https://studio.example.com/a.jpg',
        altText: 'A',
        format: 'jpg',
        isUnshrunk: true,
        unshrinkMethod: 'Direct',
        filename: 'a.jpg',
      },
    ],
    selectedImageId: 'cap-1',
    faceScanMap: {
      'cap-1': { hasHumanFace: true, faceCount: 1, confidence: 0.96, subjectSummary: '1 portrait' },
      orphan: { hasHumanFace: false, faceCount: 0, confidence: 0.1, subjectSummary: '' },
    },
  });
  assert.ok(session);
  assert.equal(session.selectedImageId, 'cap-1');
  assert.equal(Object.keys(session.faceScanMap).length, 1);
  assert.equal(session.faceScanMap['cap-1'].faceCount, 1);
});

test('sanitizeFaceSortSessionSnapshot and sanitizeAssistantSessionSnapshot preserve valid items and drop stale blobs', () => {
  const faceSnap = sanitizeFaceSortSessionSnapshot({
    intakeMode: 'browser',
    sourceLabel: 'Sample Portrait Batch',
    folderNamingMode: 'descriptive',
    items: [
      {
        id: 'sample_1',
        sourceKind: 'browser',
        filename: 'random_001.jpg',
        relativePath: 'random_001.jpg',
        previewUrl: '/samples/humans/random_001.jpg',
        sizeBytes: 12000,
      },
      {
        id: 'dead_blob',
        sourceKind: 'browser',
        filename: 'dead.jpg',
        relativePath: 'dead.jpg',
        previewUrl: 'blob:http://localhost:3000/expired',
        sizeBytes: 12000,
      },
    ],
    clusters: [
      {
        clusterId: 'person_1',
        folderName: 'Person 1',
        displayName: 'Person 1',
        summary: 'Studio portrait',
        dominantFaceShape: 'oval',
        dominantSomatotype: 'mesomorph',
        matchRationale: 'High confidence',
        confidence: 0.92,
        isNonHuman: false,
        imageIds: ['sample_1', 'dead_blob'],
      },
    ],
    activeClusterId: 'person_1',
  });
  assert.ok(faceSnap);
  assert.equal(faceSnap.items.length, 1);
  assert.equal(faceSnap.folderNamingMode, 'descriptive');
  assert.deepEqual(faceSnap.clusters[0].imageIds, ['sample_1']);

  const assistantSnap = sanitizeAssistantSessionSnapshot({
    subMode: 'chat',
    chatInput: 'Compare lighting setup',
    chatMessages: [
      { role: 'user', text: 'Analyze this frame' },
      { role: 'assistant', text: 'Warm rim light from 45 degrees.' },
    ],
    captionStyle: 'alt_text',
  });
  assert.ok(assistantSnap);
  assert.equal(assistantSnap.chatInput, 'Compare lighting setup');
  assert.equal(assistantSnap.chatMessages.length, 2);
  assert.equal(assistantSnap.captionStyle, 'alt_text');
});

test('reconstructLocalGalleryFromCachedFiles restores 600 items across nested subfolders including manifest-only entries', () => {
  const files = Array.from({ length: 600 }, (_, i) => {
    const folderIdx = i % 8;
    const isManifestOnly = i % 5 === 0;
    const isThumb = !isManifestOnly && i % 2 === 0;
    return {
      id: `fg_big_${i}`,
      folderName: 'MegaShoot',
      relativePath: `MegaShoot/Set_${folderIdx}/photo_${String(i).padStart(4, '0')}.jpg`,
      filename: `photo_${String(i).padStart(4, '0')}.jpg`,
      mimeType: isThumb ? 'image/webp' : 'image/jpeg',
      sizeBytes: isManifestOnly ? 0 : isThumb ? 12_000 : 180_000,
      originalSizeBytes: 2_400_000 + i * 100,
      width: 4000,
      height: 3000,
      lastModified: 1_700_000_000_000 + i * 1000,
      hasBinary: !isManifestOnly,
      isThumbnail: isThumb,
      url: isManifestOnly ? '' : `/api/storage/gallery-files/fg_big_${i}`,
      createdAt: 1_700_000_000_000,
    };
  });

  const view = sanitizeLocalGalleryViewStateSnapshot({
    folderName: 'MegaShoot',
    currentFolderPath: 'Set_3',
    layoutMode: 'masonry',
    sortField: 'size',
    sortDirection: 'desc',
    expandedFolderPaths: ['', 'Set_3'],
    selectedIds: ['fg_big_3', 'fg_big_0'],
    lightboxItemId: 'fg_big_3',
    visibleLimit: 180,
    savedAt: 1_700_000_999_000,
  });

  const reconstructed = reconstructLocalGalleryFromCachedFiles(files, view);
  assert.ok(reconstructed);
  assert.equal(reconstructed.folderName, 'MegaShoot');
  assert.equal(reconstructed.backedByGalleryFiles, true);
  assert.equal(reconstructed.expectedItemCount, 600);
  assert.equal(reconstructed.items.length, 600);
  assert.equal(reconstructed.currentFolderPath, 'Set_3');
  assert.equal(reconstructed.layoutMode, 'masonry');
  assert.equal(reconstructed.sortField, 'size');
  assert.equal(reconstructed.sortDirection, 'desc');
  assert.deepEqual(reconstructed.selectedIds, ['fg_big_3', 'fg_big_0']);
  assert.equal(reconstructed.lightboxItemId, 'fg_big_3');

  const manifestOnlyItem = reconstructed.items.find((it) => it.id === 'fg_big_0');
  assert.ok(manifestOnlyItem);
  assert.equal(manifestOnlyItem.hasBinary, false);
  assert.equal(manifestOnlyItem.previewUrl, '');
  assert.equal(manifestOnlyItem.sizeBytes, 2_400_000);
  assert.equal(manifestOnlyItem.width, 4000);
  assert.equal(manifestOnlyItem.height, 3000);

  const thumbItem = reconstructed.items.find((it) => it.id === 'fg_big_2');
  assert.ok(thumbItem);
  assert.equal(thumbItem.hasBinary, true);
  assert.equal(thumbItem.isThumbnail, true);
  assert.equal(thumbItem.thumbnailUrl, '/api/storage/gallery-files/fg_big_2');
  assert.equal(thumbItem.sizeBytes, 2_400_200);
});

test('sanitizeLocalGallerySessionSnapshot preserves header metadata when backedByGalleryFiles is true', () => {
  const header = sanitizeLocalGallerySessionSnapshot({
    folderName: 'Archive_2026',
    backedByGalleryFiles: true,
    expectedItemCount: 420,
    items: [],
    otherFiles: [],
    currentFolderPath: 'Day_2/RAW',
    selectedIds: ['fg_123', 'fg_456'],
    lightboxItemId: 'fg_123',
    faceScanMap: {
      fg_123: { hasHumanFace: true, faceCount: 1, confidence: 0.91, subjectSummary: 'Portrait' },
    },
    savedAt: 1_700_000_500_000,
  });

  assert.ok(header);
  assert.equal(header.backedByGalleryFiles, true);
  assert.equal(header.expectedItemCount, 420);
  assert.equal(header.items.length, 0);
  assert.equal(header.currentFolderPath, 'Day_2/RAW');
  assert.deepEqual(header.selectedIds, ['fg_123', 'fg_456']);
  assert.equal(header.lightboxItemId, 'fg_123');
  assert.equal(header.faceScanMap['fg_123'].faceCount, 1);
});

test('sanitizeSmbGalleryCatalogSnapshot preserves non-secret catalog and strips ephemeral SMB URLs and secrets', () => {
  const catalog = sanitizeSmbGalleryCatalogSnapshot({
    host: '192.168.1.50',
    port: 445,
    share: 'Photos',
    subPath: '2026',
    password: 'SHOULD_NEVER_BE_STORED',
    token: 'SECRET_TOKEN',
    connectedUnc: '\\\\192.168.1.50\\Photos\\2026',
    connectedDialect: 'SMB3.1.1',
    items: [
      {
        id: 'smb_1',
        filename: 'ridge.jpg',
        relativePath: 'Trips/ridge.jpg',
        subfolder: 'Trips',
        previewUrl: '/api/smb/file?sessionId=temp123&path=Trips/ridge.jpg',
        thumbnailUrl: '/api/smb/file?sessionId=temp123&path=Trips/ridge.jpg&thumb=1',
        width: 3200,
        height: 2400,
        sizeBytes: 1_200_000,
        format: 'JPG',
        starred: true,
        tags: ['alpine'],
      },
    ],
    otherFiles: [
      {
        relativePath: 'Trips/notes.txt',
        filename: 'notes.txt',
        subfolder: 'Trips',
        sizeBytes: 256,
        lastModified: 1_700_000_000_000,
        ext: 'TXT',
      },
    ],
    remoteFolders: [
      {
        path: 'Trips',
        name: 'Trips',
        parentPath: '',
        directImageCount: 1,
        directOtherFileCount: 1,
        directSubfolderCount: 0,
        directBytes: 1_200_256,
      },
    ],
  });

  assert.ok(catalog);
  assert.equal('password' in catalog, false);
  assert.equal('token' in catalog, false);
  assert.equal(catalog.items.length, 1);
  assert.equal(catalog.items[0].previewUrl, '');
  assert.equal(catalog.items[0].thumbnailUrl, undefined);
  assert.equal(catalog.items[0].hasBinary, false);
  assert.equal(catalog.items[0].starred, true);
  assert.equal(catalog.otherFiles.length, 1);
  assert.equal(catalog.remoteFolders.length, 1);
});



