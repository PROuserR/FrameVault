/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePosterSeekTime,
  computeScaledPreviewSize,
  computeSeekPreviewBucketKey,
  computeScrubTimeFromRatio,
  isFrameLikelyBlank,
} from '@/utils/media/videoPreviewLogic';

test('computePosterSeekTime skips t=0 intro frames and clamps safely for short/invalid clips', () => {
  assert.equal(computePosterSeekTime(0), 0);
  assert.equal(computePosterSeekTime(NaN), 0);
  assert.equal(computePosterSeekTime(0.4), 0.2);
  assert.equal(computePosterSeekTime(10), 1.5);
  assert.equal(computePosterSeekTime(10, 0.35), 3.5);
  assert.equal(computePosterSeekTime(1, 0.15), 0.15);
  assert.equal(computePosterSeekTime(1, 0.99), 0.9);
});

test('computeScaledPreviewSize preserves aspect ratio without upscaling', () => {
  assert.deepEqual(computeScaledPreviewSize(1920, 1080, 360), { width: 360, height: 203 });
  assert.deepEqual(computeScaledPreviewSize(1080, 1920, 360), { width: 360, height: 640 });
  assert.deepEqual(computeScaledPreviewSize(200, 100, 360), { width: 200, height: 100 });
  assert.deepEqual(computeScaledPreviewSize(0, 0, 160), { width: 160, height: 90 });
});

test('computeSeekPreviewBucketKey quantizes nearby timestamps to identical cache keys', () => {
  const k1 = computeSeekPreviewBucketKey('blob:clip1', 1.0, 10);
  const k2 = computeSeekPreviewBucketKey('blob:clip1', 1.1, 10);
  const k3 = computeSeekPreviewBucketKey('blob:clip1', 5.0, 10);
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('computeScrubTimeFromRatio clamps pointer ratio cleanly', () => {
  assert.equal(computeScrubTimeFromRatio(-0.5, 20), 0);
  assert.equal(computeScrubTimeFromRatio(0.5, 20), 10);
  assert.equal(computeScrubTimeFromRatio(1.4, 20), 20);
  assert.equal(computeScrubTimeFromRatio(0.5, 0), 0);
});

test('isFrameLikelyBlank detects solid black/white frames while allowing real scenes', () => {
  const solidBlack = new Uint8ClampedArray(64).fill(0);
  for (let i = 3; i < 64; i += 4) solidBlack[i] = 255;
  assert.equal(isFrameLikelyBlank(solidBlack), true);

  const solidWhite = new Uint8ClampedArray(64).fill(252);
  for (let i = 3; i < 64; i += 4) solidWhite[i] = 255;
  assert.equal(isFrameLikelyBlank(solidWhite), true);

  const varied = new Uint8ClampedArray(64);
  for (let i = 0; i < 64; i += 4) {
    varied[i] = (i * 17) % 255;
    varied[i + 1] = (i * 31) % 255;
    varied[i + 2] = (i * 47) % 255;
    varied[i + 3] = 255;
  }
  assert.equal(isFrameLikelyBlank(varied), false);
});
