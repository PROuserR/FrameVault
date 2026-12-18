import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  createAnimatedGifFromBuffers,
  parseGifRequestOptions,
} from './gifService.ts';

async function makePngFrame(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 24,
      height: 16,
      channels: 4,
      background: { r, g, b, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe('gifService', () => {
  it('encodes valid GIF89a binary with boomerang order, crossfade, and XML-escaped caption', async () => {
    const f1 = await makePngFrame(255, 40, 40);
    const f2 = await makePngFrame(40, 120, 255);
    const opts = parseGifRequestOptions({
      fps: 5,
      playbackOrder: 'boomerang',
      aspectPreset: 'square',
      maxEdge: 120,
      crossfadeFrames: 1,
      captionText: 'A < B & "C"',
      captionPosition: 'bottom',
    });

    const result = await createAnimatedGifFromBuffers([f1, f2], opts);
    assert.equal(result.mimeType, 'image/gif');
    assert.equal(result.width, 120);
    assert.equal(result.height, 120);
    assert.equal(result.inputFrameCount, 2);
    assert.ok(result.sequenceStepCount >= 4);
    assert.ok(result.durationMs >= 200);
    assert.equal(result.buffer.subarray(0, 6).toString('ascii'), 'GIF89a');
  });

  it('rejects empty frame arrays cleanly with status 400', async () => {
    const opts = parseGifRequestOptions({});
    await assert.rejects(
      () => createAnimatedGifFromBuffers([], opts),
      (err: any) => err?.status === 400
    );
  });
});
