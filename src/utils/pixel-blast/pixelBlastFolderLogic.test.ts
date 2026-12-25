/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterFolderImageFiles,
  formatRelativeSubfolderLabel,
  getFolderRootLabel,
  getSubfolderCount,
  isSupportedImageFile,
  pickRandomIndex,
  stripImageExtension,
} from './pixelBlastFolderLogic';

describe('pixelBlastFolderLogic', () => {
  it('detects supported image files by MIME type or extension', () => {
    assert.equal(isSupportedImageFile({ name: 'shot.jpg', type: 'image/jpeg' }), true);
    assert.equal(isSupportedImageFile({ name: 'render.avif', type: '' }), true);
    assert.equal(isSupportedImageFile({ name: 'PHOTO.PNG' }), true);
    assert.equal(isSupportedImageFile({ name: 'notes.txt', type: 'text/plain' }), false);
    assert.equal(isSupportedImageFile({ name: 'clip.mp4', type: 'video/mp4' }), false);
  });

  it('filters folder and subfolder files, ignores macOS ._ metadata, and sorts by relative path', () => {
    const raw = [
      { name: 'z.png', type: 'image/png', webkitRelativePath: 'Photos/Trips/z.png' },
      { name: '._ghost.jpg', type: 'image/jpeg', webkitRelativePath: 'Photos/._ghost.jpg' },
      { name: 'readme.md', type: 'text/markdown', webkitRelativePath: 'Photos/readme.md' },
      { name: 'a.webp', type: '', webkitRelativePath: 'Photos/a.webp' },
      { name: 'b.jpg', type: 'image/jpeg', webkitRelativePath: 'Photos/Alps/2026/b.jpg' },
    ];
    const filtered = filterFolderImageFiles(raw);
    assert.deepEqual(
      filtered.map((f) => f.webkitRelativePath),
      ['Photos/a.webp', 'Photos/Alps/2026/b.jpg', 'Photos/Trips/z.png']
    );
    assert.equal(getFolderRootLabel(filtered), 'Photos');
    assert.equal(getSubfolderCount(filtered), 2);
    assert.equal(formatRelativeSubfolderLabel(filtered[0]), '');
    assert.equal(formatRelativeSubfolderLabel(filtered[1]), 'Alps / 2026');
    assert.equal(stripImageExtension('sunset.beach.jpg'), 'sunset.beach');
  });

  it('picks a random index avoiding immediate repeats when multiple images exist', () => {
    assert.equal(pickRandomIndex(0), -1);
    assert.equal(pickRandomIndex(1, 0), 0);
    // With length 3 and excludeIndex 1, mapping 0 -> 0 and 0.6 -> 2
    assert.equal(pickRandomIndex(3, 1, () => 0), 0);
    assert.equal(pickRandomIndex(3, 1, () => 0.6), 2);
    assert.equal(pickRandomIndex(3, -1, () => 0.4), 1);
  });
});
