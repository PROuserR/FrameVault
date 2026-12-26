/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeCaptureSessionSnapshot,
  sanitizeImageGenDraftSnapshot,
  sanitizeImagesForSqliteSnapshot,
  sanitizePixelBlastSessionSnapshot,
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

