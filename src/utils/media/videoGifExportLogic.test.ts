/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExtractedGifFilename,
  buildGifExportSequence,
  computeDefaultGifClipRange,
  computeGifOutputDimensions,
} from '@/utils/media/videoGifExportLogic';

test('computeDefaultGifClipRange prefers A-B loop when active and clamps 3s window otherwise', () => {
  assert.deepEqual(computeDefaultGifClipRange(5, 20, 2, 6), {
    startSec: 2,
    endSec: 6,
    durationSec: 4,
  });
  assert.deepEqual(computeDefaultGifClipRange(1, 10, null, null, 3), {
    startSec: 1,
    endSec: 4,
    durationSec: 3,
  });
  assert.deepEqual(computeDefaultGifClipRange(9, 10, null, null, 3), {
    startSec: 7,
    endSec: 10,
    durationSec: 3,
  });
  assert.deepEqual(computeDefaultGifClipRange(0, 0, null, null), {
    startSec: 0,
    endSec: 0,
    durationSec: 0,
  });
});

test('computeGifOutputDimensions returns even aspect-preserving sizes and caps original width', () => {
  assert.deepEqual(computeGifOutputDimensions(1920, 1080, 480), { width: 480, height: 270 });
  assert.deepEqual(computeGifOutputDimensions(3840, 2160, 0), { width: 800, height: 450 });
  assert.deepEqual(computeGifOutputDimensions(320, 240, 640), { width: 320, height: 240 });
});

test('buildGifExportSequence builds forward loop and non-repeating boomerang sequences', () => {
  assert.deepEqual(buildGifExportSequence(['a', 'b', 'c', 'd'], 'loop'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(buildGifExportSequence(['a', 'b', 'c', 'd'], 'boomerang'), [
    'a',
    'b',
    'c',
    'd',
    'c',
    'b',
  ]);
  assert.deepEqual(buildGifExportSequence(['a', 'b'], 'boomerang'), ['a', 'b']);
});

test('buildExtractedGifFilename formats clean start/end seconds and strips extension', () => {
  assert.equal(buildExtractedGifFilename('Summer Trip.mp4', 1.25, 4.5), 'Summer_Trip_1.3s-4.5s.gif');
  assert.equal(buildExtractedGifFilename('', 0, 2), 'video_clip_0.0s-2.0s.gif');
});
