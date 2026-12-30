/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOptimizedThumbUrl,
  isServerManagedMediaUrl,
  snapThumbWidth,
} from '@/utils/gallery/mediaThumbUrl';

test('snapThumbWidth maps arbitrary widths to safe allowlisted buckets', () => {
  assert.equal(snapThumbWidth(undefined), 480);
  assert.equal(snapThumbWidth(0), 480);
  assert.equal(snapThumbWidth(-20), 480);
  assert.equal(snapThumbWidth(80), 160);
  assert.equal(snapThumbWidth(160), 160);
  assert.equal(snapThumbWidth(220), 320);
  assert.equal(snapThumbWidth(480), 480);
  assert.equal(snapThumbWidth(600), 640);
  assert.equal(snapThumbWidth(4000), 960);
});

test('isServerManagedMediaUrl matches only FrameVault server media routes', () => {
  assert.equal(isServerManagedMediaUrl('/api/storage/gallery-files/fg_1'), true);
  assert.equal(isServerManagedMediaUrl('/api/storage/studio-assets/asset_1'), true);
  assert.equal(isServerManagedMediaUrl('/api/smb/file?sessionId=s1&path=a.jpg'), true);

  assert.equal(isServerManagedMediaUrl('blob:http://localhost:3000/123'), false);
  assert.equal(isServerManagedMediaUrl('data:image/png;base64,abc'), false);
  assert.equal(isServerManagedMediaUrl('https://cdn.example.com/photo.jpg'), false);
  assert.equal(isServerManagedMediaUrl(''), false);
});

test('buildOptimizedThumbUrl appends thumb params safely and skips non-raster/blob/downloads', () => {
  assert.equal(
    buildOptimizedThumbUrl('/api/storage/gallery-files/fg_1', { width: 400 }),
    '/api/storage/gallery-files/fg_1?thumb=1&w=480&fmt=auto'
  );
  assert.equal(
    buildOptimizedThumbUrl('/api/storage/studio-assets/a_1', { width: 120, format: 'avif' }),
    '/api/storage/studio-assets/a_1?thumb=1&w=160&fmt=avif'
  );
  assert.equal(
    buildOptimizedThumbUrl('/api/smb/file?sessionId=s1&path=Trips%2Fa.jpg&thumb=1', {
      width: 640,
      format: 'webp',
    }),
    '/api/smb/file?sessionId=s1&path=Trips%2Fa.jpg&thumb=1&w=640&fmt=webp'
  );

  // Leave incompatible/non-raster/download URLs untouched
  assert.equal(buildOptimizedThumbUrl('blob:http://localhost/abc'), 'blob:http://localhost/abc');
  assert.equal(buildOptimizedThumbUrl('data:image/png;base64,xyz'), 'data:image/png;base64,xyz');
  assert.equal(
    buildOptimizedThumbUrl('/api/storage/gallery-files/fg_vid', { filenameHint: 'clip.mp4' }),
    '/api/storage/gallery-files/fg_vid'
  );
  assert.equal(
    buildOptimizedThumbUrl('/api/storage/gallery-files/fg_svg', { filenameHint: 'logo.svg' }),
    '/api/storage/gallery-files/fg_svg'
  );
  assert.equal(
    buildOptimizedThumbUrl('/api/storage/gallery-files/fg_gif', { filenameHint: 'anim.gif' }),
    '/api/storage/gallery-files/fg_gif'
  );
  assert.equal(
    buildOptimizedThumbUrl('/api/smb/file?sessionId=s1&path=a.jpg&download=1'),
    '/api/smb/file?sessionId=s1&path=a.jpg&download=1'
  );
});
