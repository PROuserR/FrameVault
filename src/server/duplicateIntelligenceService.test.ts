import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { createSqliteStore } from './sqliteDb';
import { executeDuplicateIntelligenceScan } from './duplicateIntelligenceService';

function toDataUrl(buf: Buffer, mime: string): string {
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function createPatternImage(width: number, height: number, variant: 'warm' | 'cool'): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const bandX = Math.floor((x / width) * 6);
      const bandY = Math.floor((y / height) * 4);
      if (variant === 'warm') {
        raw[idx] = Math.min(255, 190 + bandX * 10);
        raw[idx + 1] = Math.min(255, 80 + bandY * 35);
        raw[idx + 2] = Math.max(0, 50 - bandX * 6);
      } else {
        raw[idx] = Math.max(0, 20 + bandY * 12);
        raw[idx + 1] = Math.min(255, 95 + bandX * 22);
        raw[idx + 2] = Math.min(255, 175 + bandX * 12);
      }
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

test('executeDuplicateIntelligenceScan detects exact renamed PNG copy and resized JPEG near-duplicate', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-dup-test-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const store = createSqliteStore(dbPath);

  try {
    const warmPng = await createPatternImage(320, 240, 'warm');
    // Same visual image resized & re-encoded as JPEG
    const warmResizedJpg = await sharp(warmPng).resize(160, 120).jpeg({ quality: 78 }).toBuffer();
    const coolPng = await createPatternImage(320, 240, 'cool');

    const res = await executeDuplicateIntelligenceScan({
      store,
      scope: 'test-dup',
      mode: 'smart',
      sensitivity: 'balanced',
      keepStrategy: 'best-quality',
      items: [
        {
          id: 'orig',
          filename: 'sunset_master.png',
          sizeBytes: warmPng.byteLength,
          width: 320,
          height: 240,
          lastModified: 1_700_000_000_000,
          dataUrl: toDataUrl(warmPng, 'image/png'),
        },
        {
          id: 'exact-copy',
          filename: 'sunset_renamed_copy.png',
          sizeBytes: warmPng.byteLength,
          width: 320,
          height: 240,
          lastModified: 1_700_050_000_000,
          dataUrl: toDataUrl(warmPng, 'image/png'),
        },
        {
          id: 'resized-jpg',
          filename: 'sunset_web.jpg',
          sizeBytes: warmResizedJpg.byteLength,
          width: 160,
          height: 120,
          lastModified: 1_710_000_000_000,
          dataUrl: toDataUrl(warmResizedJpg, 'image/jpeg'),
        },
        {
          id: 'distinct',
          filename: 'ocean_blue.png',
          sizeBytes: coolPng.byteLength,
          width: 320,
          height: 240,
          lastModified: 1_705_000_000_000,
          dataUrl: toDataUrl(coolPng, 'image/png'),
        },
      ],
    });

    assert.equal(res.scannedCount, 4);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0].members.length, 3);
    assert.equal(res.groups[0].hasExact, true);
    assert.equal(res.groups[0].hasPerceptual, true);
    assert.equal(res.groups[0].recommendedKeepId, 'exact-copy');

    // Distinct cool image must NOT be clustered with the warm sunset group
    const memberIds = res.groups[0].members.map((m) => m.id);
    assert.ok(!memberIds.includes('distinct'));
    assert.equal(res.reclaimableBytes, warmPng.byteLength + warmResizedJpg.byteLength);
  } finally {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
