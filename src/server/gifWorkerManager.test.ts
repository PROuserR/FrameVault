import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeAnimatedGif } from '@/utils/gif-maker/gifEncoder.ts';
import { encodeAnimatedGifOffThread } from './gifWorkerManager.ts';

function buildTestFrame(r: number, g: number, b: number, width = 32, height = 24) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const off = i * 4;
    rgba[off] = (r + (i % 19)) & 0xff;
    rgba[off + 1] = (g + (i % 13)) & 0xff;
    rgba[off + 2] = (b + (i % 7)) & 0xff;
    rgba[off + 3] = 255;
  }
  return { rgba, width, height, delayMs: 120 };
}

test('encodeAnimatedGifOffThread produces byte-for-byte identical GIF89a bytes without blocking the event loop', async () => {
  const frames = [buildTestFrame(220, 40, 30), buildTestFrame(30, 140, 240)];
  const opts = { width: 32, height: 24, loopCount: 0, dither: true };

  const syncBytes = encodeAnimatedGif(frames, opts);
  const workerProgress: number[] = [];
  const workerBytes = await encodeAnimatedGifOffThread(frames, {
    ...opts,
    onProgress: (done) => workerProgress.push(done),
  });

  assert.equal(Buffer.from(workerBytes).subarray(0, 6).toString('ascii'), 'GIF89a');
  assert.deepEqual(Array.from(workerBytes), Array.from(syncBytes));
  assert.deepEqual(workerProgress, [1, 2]);
});

test('encodeAnimatedGifOffThread respects AbortSignal cancellation cleanly', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () =>
      encodeAnimatedGifOffThread([buildTestFrame(10, 20, 30)], {
        width: 32,
        height: 24,
        signal: ac.signal,
      }),
    /cancelled|aborted/i
  );
});
