/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONTACT_SHEET_CONFIG,
  computeContactSheetLayout,
  computeContainDrawRect,
  summarizeComparePair,
  truncateCanvasLabel,
} from '@/utils/gallery/galleryCompareLogic';

test('computeContactSheetLayout calculates exact rows, dimensions, and cell coordinates', () => {
  const layout = computeContactSheetLayout(6, {
    ...DEFAULT_CONTACT_SHEET_CONFIG,
    columns: 4,
    cellWidth: 300,
    cellHeight: 240,
    gap: 20,
    padding: 40,
    title: 'Exhibition Proof',
    subtitle: '2026 Select',
    showFilenames: true,
    showMetadata: true,
  });

  assert.equal(layout.columns, 4);
  assert.equal(layout.rows, 2);
  assert.equal(layout.canvasWidth, 40 * 2 + 4 * 300 + 3 * 20);
  assert.equal(layout.headerHeight, 68);
  assert.equal(layout.cells.length, 6);
  assert.equal(layout.cells[0].x, 40);
  assert.equal(layout.cells[0].y, 40 + 68);
  assert.equal(layout.cells[4].x, 40);
  assert.equal(layout.cells[4].y, 40 + 68 + 240 + 20);
  assert.equal(layout.cells[0].imageBoxHeight, 240 - 48);
});

test('computeContainDrawRect fits landscape and portrait images centered inside tile', () => {
  const wide = computeContainDrawRect(2000, 1000, 10, 20, 200, 200);
  assert.deepEqual(wide, { x: 10, y: 70, width: 200, height: 100 });

  const tall = computeContainDrawRect(1000, 2000, 10, 20, 200, 200);
  assert.deepEqual(tall, { x: 60, y: 20, width: 100, height: 200 });
});

test('summarizeComparePair reports resolution winner, size delta, and aspect match', () => {
  const delta = summarizeComparePair(
    { width: 2400, height: 1600, sizeBytes: 4_000_000 },
    { width: 1200, height: 800, sizeBytes: 1_000_000 }
  );
  assert.equal(delta.resolutionWinner, 'A');
  assert.match(delta.resolutionLabel, /\+300%/);
  assert.equal(delta.sizeWinner, 'A');
  assert.equal(delta.sameAspect, true);

  assert.equal(truncateCanvasLabel('very_long_gallery_filename_export.jpg', 12).length, 12);
});
