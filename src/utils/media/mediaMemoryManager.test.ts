import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBoundedAsyncQueue,
  disposeImageBitmap,
  isAbortError,
  pauseMediaElement,
  releaseCanvasBackingStore,
  revokeObjectUrlBatch,
  revokeObjectUrlSafely,
  withDecodedImageBitmap,
} from './mediaMemoryManager';

test('revokeObjectUrlSafely only revokes valid blob: URLs', () => {
  const revoked: string[] = [];
  const originalRevoke = URL.revokeObjectURL;
  (URL as unknown as { revokeObjectURL: (url: string) => void }).revokeObjectURL = (url: string) => {
    revoked.push(url);
  };

  try {
    assert.equal(revokeObjectUrlSafely(null), false);
    assert.equal(revokeObjectUrlSafely('https://example.com/a.jpg'), false);
    assert.equal(revokeObjectUrlSafely('data:image/png;base64,AAA'), false);
    assert.equal(revokeObjectUrlSafely('blob:https://framevault.local/123'), true);
    assert.deepEqual(revoked, ['blob:https://framevault.local/123']);
  } finally {
    (URL as unknown as { revokeObjectURL: typeof originalRevoke }).revokeObjectURL = originalRevoke;
  }
});

test('revokeObjectUrlBatch deduplicates and respects exclusions', () => {
  const revoked: string[] = [];
  const originalRevoke = URL.revokeObjectURL;
  (URL as unknown as { revokeObjectURL: (url: string) => void }).revokeObjectURL = (url: string) => {
    revoked.push(url);
  };

  try {
    const count = revokeObjectUrlBatch(
      [
        'blob:https://local/1',
        'blob:https://local/1',
        'blob:https://local/2',
        'blob:https://local/3',
        '/samples/static.jpg',
      ],
      { exclude: ['blob:https://local/2'] }
    );
    assert.equal(count, 2);
    assert.deepEqual(revoked.sort(), ['blob:https://local/1', 'blob:https://local/3']);
  } finally {
    (URL as unknown as { revokeObjectURL: typeof originalRevoke }).revokeObjectURL = originalRevoke;
  }
});

test('releaseCanvasBackingStore clears 2D context and shrinks dimensions to 0x0', () => {
  const clearCalls: Array<[number, number, number, number]> = [];
  const fakeCanvas = {
    width: 1200,
    height: 800,
    getContext: (id: '2d') =>
      id === '2d'
        ? {
            clearRect: (x: number, y: number, w: number, h: number) => {
              clearCalls.push([x, y, w, h]);
            },
          }
        : null,
  };

  assert.equal(releaseCanvasBackingStore(fakeCanvas), true);
  assert.deepEqual(clearCalls, [[0, 0, 1200, 800]]);
  assert.equal(fakeCanvas.width, 0);
  assert.equal(fakeCanvas.height, 0);
});

test('disposeImageBitmap invokes close() safely and withDecodedImageBitmap closes even on error', async () => {
  let closeCount = 0;
  const bitmap = {
    width: 64,
    close: () => {
      closeCount += 1;
    },
  };

  assert.equal(disposeImageBitmap(bitmap), true);
  assert.equal(closeCount, 1);

  await assert.rejects(
    withDecodedImageBitmap(
      async () => bitmap,
      async () => {
        throw new Error('boom');
      }
    ),
    /boom/
  );
  assert.equal(closeCount, 2);
});

test('pauseMediaElement pauses active playback and detaches src when releaseSource is true', () => {
  let paused = 0;
  let removedAttr = '';
  let loaded = 0;
  const video = {
    pause: () => {
      paused += 1;
    },
    removeAttribute: (name: string) => {
      removedAttr = name;
    },
    load: () => {
      loaded += 1;
    },
  };

  assert.equal(pauseMediaElement(video, false), true);
  assert.equal(paused, 1);
  assert.equal(removedAttr, '');
  assert.equal(loaded, 0);

  assert.equal(pauseMediaElement(video, true), true);
  assert.equal(paused, 2);
  assert.equal(removedAttr, 'src');
  assert.equal(loaded, 1);
});

test('createBoundedAsyncQueue limits concurrency and cancels aborted queued tasks', async () => {
  const queue = createBoundedAsyncQueue(2);
  let active = 0;
  let maxObserved = 0;
  const started: string[] = [];

  const delayedTask = (id: string, ms: number, signal?: AbortSignal) =>
    queue.run(async () => {
      started.push(id);
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((r) => setTimeout(r, ms));
      active -= 1;
      return id;
    }, signal);

  const ac = new AbortController();
  const p1 = delayedTask('a', 35);
  const p2 = delayedTask('b', 35);
  const p3 = delayedTask('c', 15, ac.signal);
  const p4 = delayedTask('d', 15);

  ac.abort();

  const [r1, r2, r3, r4] = await Promise.allSettled([p1, p2, p3, p4]);
  assert.equal(r1.status, 'fulfilled');
  assert.equal(r2.status, 'fulfilled');
  assert.equal(r3.status, 'rejected');
  if (r3.status === 'rejected') {
    assert.equal(isAbortError(r3.reason), true);
  }
  assert.equal(r4.status, 'fulfilled');
  assert.equal(maxObserved, 2);
  assert.deepEqual(started, ['a', 'b', 'd']);
  assert.equal(queue.activeCount(), 0);
  assert.equal(queue.pendingCount(), 0);
});
