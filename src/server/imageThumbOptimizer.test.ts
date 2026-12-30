/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  buildThumbCacheKey,
  getOrCreateOptimizedThumb,
  isOptimizableRasterMime,
  negotiateThumbFormat,
  parseThumbRequest,
} from '@/server/imageThumbOptimizer';

test('parseThumbRequest clamps widths and negotiates AVIF vs WebP from Accept header', () => {
  const autoAvif = parseThumbRequest(
    new URLSearchParams('thumb=1&w=300&fmt=auto'),
    'image/avif,image/webp,*/*'
  );
  assert.deepEqual(autoAvif, { enabled: true, width: 320, format: 'avif' });

  const autoWebp = parseThumbRequest(
    new URLSearchParams('thumb=1&w=5000'),
    'image/webp,image/png,*/*'
  );
  assert.deepEqual(autoWebp, { enabled: true, width: 960, format: 'webp' });

  const explicitAvif = parseThumbRequest(
    new URLSearchParams('thumb=1&w=160&fmt=avif'),
    'image/png'
  );
  assert.equal(explicitAvif.format, 'avif');
  assert.equal(explicitAvif.width, 160);

  const disabled = parseThumbRequest(new URLSearchParams('w=320'), 'image/avif');
  assert.equal(disabled.enabled, false);
  assert.equal(negotiateThumbFormat('webp', 'image/avif'), 'webp');
});

test('isOptimizableRasterMime skips SVG, GIF, video, and audio', () => {
  assert.equal(isOptimizableRasterMime('image/jpeg'), true);
  assert.equal(isOptimizableRasterMime('image/png; charset=binary'), true);
  assert.equal(isOptimizableRasterMime('image/webp'), true);
  assert.equal(isOptimizableRasterMime('image/avif'), true);
  assert.equal(isOptimizableRasterMime('image/svg+xml'), false);
  assert.equal(isOptimizableRasterMime('image/gif'), false);
  assert.equal(isOptimizableRasterMime('video/mp4'), false);
  assert.equal(isOptimizableRasterMime('audio/mpeg'), false);
});

test('getOrCreateOptimizedThumb generates cached WebP and AVIF thumbnails and respects original fallback for SVG', async () => {
  const sourcePng = await sharp({
    create: {
      width: 1200,
      height: 800,
      channels: 4,
      background: { r: 47, g: 107, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const webpKey = buildThumbCacheKey({
    namespace: 'test',
    id: 'img-1',
    width: 320,
    format: 'webp',
    sourceByteLength: sourcePng.byteLength,
  });

  const first = await getOrCreateOptimizedThumb({
    cacheKey: webpKey,
    sourceBuffer: sourcePng,
    sourceMime: 'image/png',
    width: 320,
    format: 'webp',
  });
  assert.equal(first.optimized, true);
  assert.equal(first.cacheHit, false);
  assert.equal(first.contentType, 'image/webp');
  assert.ok(first.buffer.byteLength < sourcePng.byteLength);
  const webpMeta = await sharp(first.buffer).metadata();
  assert.equal(webpMeta.width, 320);

  const second = await getOrCreateOptimizedThumb({
    cacheKey: webpKey,
    sourceBuffer: sourcePng,
    sourceMime: 'image/png',
    width: 320,
    format: 'webp',
  });
  assert.equal(second.cacheHit, true);
  assert.equal(second.etag, first.etag);

  const avifKey = buildThumbCacheKey({
    namespace: 'test',
    id: 'img-1',
    width: 160,
    format: 'avif',
    sourceByteLength: sourcePng.byteLength,
  });
  const avif = await getOrCreateOptimizedThumb({
    cacheKey: avifKey,
    sourceBuffer: sourcePng,
    sourceMime: 'image/png',
    width: 160,
    format: 'avif',
  });
  assert.equal(avif.optimized, true);
  assert.equal(avif.contentType, 'image/avif');
  const avifMeta = await sharp(avif.buffer).metadata();
  assert.equal(avifMeta.width, 160);

  const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  const svgRes = await getOrCreateOptimizedThumb({
    cacheKey: 'test|svg|160|webp|45|',
    sourceBuffer: svgBuf,
    sourceMime: 'image/svg+xml',
    width: 160,
    format: 'webp',
  });
  assert.equal(svgRes.optimized, false);
  assert.equal(svgRes.contentType, 'image/svg+xml');
});
