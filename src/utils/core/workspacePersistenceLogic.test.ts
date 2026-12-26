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
