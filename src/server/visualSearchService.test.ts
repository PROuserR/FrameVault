import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createSqliteStore } from './sqliteDb.ts';
import {
  decodeSafeImageDataUrl,
  executeVisualSearch,
  extractVisualFingerprintFromBuffer,
} from './visualSearchService.ts';

async function makeSolidJpeg(r: number, g: number, b: number, width = 128, height = 96): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe('visualSearchService', () => {
  it('validates safe base64 image data URLs and rejects invalid schemes', () => {
    assert.equal(decodeSafeImageDataUrl('javascript:alert(1)'), null);
    assert.equal(decodeSafeImageDataUrl('data:text/html;base64,PGh0bWw+'), null);
    const valid = decodeSafeImageDataUrl('data:image/png;base64,iVBORw0KGgo=');
    assert.ok(valid);
    assert.equal(valid.mimeType, 'image/png');
  });

  it('extracts deterministic perceptual fingerprints and dominant hex colors', async () => {
    const redBuf = await makeSolidJpeg(220, 32, 32);
    const fpData = await extractVisualFingerprintFromBuffer(redBuf);
    assert.equal(fpData.fingerprint.dHashHex.length, 16);
    assert.equal(fpData.fingerprint.colorHist.length, 24);
    assert.ok(fpData.fingerprint.stats.warmth > 0.4);
    assert.ok(fpData.fingerprint.dominantColors.length >= 1);
    assert.match(fpData.fingerprint.dominantColors[0], /^#[0-9A-F]{6}$/);
    assert.equal(fpData.contentHash.length, 64);
  });

  it('indexes and ranks visually similar images in SQLite using local mode', async () => {
    const store = createSqliteStore(':memory:');
    try {
      const red1 = await makeSolidJpeg(218, 28, 30);
      const red2 = await makeSolidJpeg(205, 45, 25);
      const blue1 = await makeSolidJpeg(22, 68, 210);

      const items = [
        { id: 'r1', itemKey: 'local:r1', filename: 'red_car_1.jpg', dataUrl: `data:image/jpeg;base64,${red1.toString('base64')}` },
        { id: 'r2', itemKey: 'local:r2', filename: 'red_car_2.jpg', dataUrl: `data:image/jpeg;base64,${red2.toString('base64')}` },
        { id: 'b1', itemKey: 'local:b1', filename: 'blue_ocean.jpg', dataUrl: `data:image/jpeg;base64,${blue1.toString('base64')}` },
      ];

      const simResult = await executeVisualSearch({
        action: 'similar',
        scope: 'local',
        referenceItemId: 'r1',
        items,
        mode: 'visual',
        engine: 'local',
        store,
      });

      assert.equal(simResult.engineUsed, 'local');
      assert.equal(simResult.matches.length, 2);
      assert.equal(simResult.matches[0]?.id, 'r2');
      assert.ok(simResult.matches[0].score > simResult.matches[1].score);
      assert.equal(simResult.indexStats.totalIndexed, 3);

      // Text color intent search works offline too
      const textResult = await executeVisualSearch({
        action: 'search',
        scope: 'local',
        query: 'blue ocean',
        items: items.map(({ id, itemKey, filename }) => ({ id, itemKey, filename })),
        mode: 'visual',
        engine: 'local',
        store,
      });
      assert.equal(textResult.matches[0]?.id, 'b1');

      // Clearing index empties SQLite table cleanly
      assert.equal(store.clearVisualIndex('local'), 3);
      assert.equal(store.getVisualIndexStats('local').totalIndexed, 0);
    } finally {
      store.close();
    }
  });
});
