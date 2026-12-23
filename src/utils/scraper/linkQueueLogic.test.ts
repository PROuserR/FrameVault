import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendLinksToQueue,
  clearCompletedLinks,
  deriveFilenameFromUrl,
  deriveTaskTitleFromUrl,
  ensureUniqueLinkFilename,
  moveLinkInQueue,
  parseLinkListInput,
  removeLinkFromQueue,
  resetAllLinks,
  resetFailedLinks,
  runSequentialLinkQueue,
  summarizeLinkQueue,
  updateLinkFilename,
  type LinkQueueItem,
} from '@/utils/scraper/linkQueueLogic.ts';

test('parseLinkListInput divides webpage links, @handles, and markdown links into deduplicated tasks', () => {
  const input = [
    '# Gallery URLs to extract',
    'https://photography-showcase.org/galleries/yosemite-wildlife',
    'https://photography-showcase.org/galleries/yosemite-wildlife', // duplicate
    'www.arch-design-review.com/exhibits/brutalism-and-glass',
    '[Nordic Craft](https://nordic-craft-supplies.com/collections/ceramics-and-tools)',
    '@natgeo',
    'not a valid link',
    'ftp://unsupported.example.com/archive.zip',
  ].join('\n');

  const result = parseLinkListInput(input, ['https://already-queued.test/album']);

  assert.equal(result.validLinks.length, 4);
  assert.equal(result.duplicateCount, 1);
  assert.equal(result.invalidLines.length, 2);
  assert.equal(result.validLinks[0].url, 'https://photography-showcase.org/galleries/yosemite-wildlife');
  assert.equal(result.validLinks[0].kind, 'webpage');
  assert.equal(result.validLinks[1].url, 'https://www.arch-design-review.com/exhibits/brutalism-and-glass');
  assert.equal(result.validLinks[2].url, 'https://nordic-craft-supplies.com/collections/ceramics-and-tools');
  assert.equal(result.validLinks[3].url, 'https://www.instagram.com/natgeo/');
});

test('deriveTaskTitleFromUrl, deriveFilenameFromUrl, and ensureUniqueLinkFilename produce clean task names', () => {
  assert.equal(
    deriveTaskTitleFromUrl('https://photography-showcase.org/galleries/yosemite-wildlife'),
    'Yosemite Wildlife (photography-showcase.org)'
  );
  assert.equal(
    deriveFilenameFromUrl('https://photography-showcase.org/galleries/yosemite-wildlife'),
    'yosemite-wildlife'
  );
  assert.equal(
    ensureUniqueLinkFilename('yosemite-wildlife', ['yosemite-wildlife']),
    'yosemite-wildlife_2'
  );
});

test('task queue mutations append, reorder, rename, summarize extracted counts, reset, and clear', () => {
  const parsed = parseLinkListInput(
    [
      'https://example.com/galleries/album-1',
      'https://example.com/galleries/album-2',
      'https://example.com/galleries/album-3',
    ].join('\n')
  );
  let queue = appendLinksToQueue([], parsed.validLinks, 1000);
  assert.equal(queue.length, 3);

  queue = moveLinkInQueue(queue, queue[1].id, 'up');
  assert.equal(queue[0].url, 'https://example.com/galleries/album-2');

  queue = updateLinkFilename(queue, queue[0].id, 'Spring Editorial Set');
  assert.equal(queue[0].title, 'Spring Editorial Set');
  assert.equal(queue[0].filename, 'Spring_Editorial_Set');

  queue[0].status = 'done';
  queue[0].extractedCount = 18;
  queue[0].unshrunkCount = 12;
  queue[0].sizeBytes = 4096;
  queue[1].status = 'error';
  queue[1].error = 'HTTP 502';

  const summary = summarizeLinkQueue(queue);
  assert.equal(summary.total, 3);
  assert.equal(summary.done, 1);
  assert.equal(summary.error, 1);
  assert.equal(summary.pending, 1);
  assert.equal(summary.totalExtractedImages, 18);
  assert.equal(summary.totalUnshrunkImages, 12);
  assert.equal(summary.totalBytes, 4096);

  const retried = resetFailedLinks(queue);
  assert.equal(retried[1].status, 'pending');
  assert.equal(retried[1].error, undefined);

  const clearedDone = clearCompletedLinks(retried);
  assert.equal(clearedDone.length, 2);

  const removed = removeLinkFromQueue(clearedDone, clearedDone[0].id);
  assert.equal(removed.length, 1);

  const resetAll = resetAllLinks(queue);
  assert.ok(resetAll.every((i) => i.status === 'pending' && i.extractedCount === undefined));
});

test('runSequentialLinkQueue executes gallery tasks strictly one-by-one with extracting -> downloading progress and continues past errors', async () => {
  const items: LinkQueueItem[] = [
    {
      id: 't1',
      url: 'https://example.com/g1',
      title: 'Gallery 1',
      filename: 'g1',
      kind: 'webpage',
      status: 'pending',
      addedAt: 1,
    },
    {
      id: 't2',
      url: 'https://example.com/g2',
      title: 'Gallery 2',
      filename: 'g2',
      kind: 'webpage',
      status: 'pending',
      addedAt: 2,
    },
    {
      id: 't3',
      url: 'https://example.com/g3',
      title: 'Gallery 3',
      filename: 'g3',
      kind: 'webpage',
      status: 'pending',
      addedAt: 3,
    },
  ];

  const events: string[] = [];
  let inFlight = 0;
  let maxConcurrent = 0;

  const result = await runSequentialLinkQueue({
    items,
    delayMs: 300,
    runTask: async (item, { reportProgress }) => {
      inFlight++;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      events.push(`start:${item.id}`);
      reportProgress({ status: 'extracting', progressDetail: 'Scanning webpage...' });
      await new Promise((r) => setTimeout(r, 5));
      if (item.id === 't2') {
        inFlight--;
        throw new Error('Gallery unreachable');
      }
      reportProgress({ status: 'downloading', extractedCount: 10, progressDetail: 'Packing .ZIP...' });
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      events.push(`done:${item.id}`);
      return { extractedCount: 10, unshrunkCount: 7, downloadedCount: 10, downloadedAs: 'zip' };
    },
    onItemProgress: (item, update) => {
      events.push(`progress:${item.id}:${update.status}`);
    },
    onItemError: (item, err) => {
      events.push(`error:${item.id}:${err}`);
    },
    sleepFn: async (ms) => {
      events.push(`delay:${ms}`);
    },
  });

  assert.equal(maxConcurrent, 1, 'gallery tasks must run strictly one by one');
  assert.deepEqual(events, [
    'start:t1',
    'progress:t1:extracting',
    'progress:t1:downloading',
    'done:t1',
    'delay:300',
    'start:t2',
    'progress:t2:extracting',
    'error:t2:Gallery unreachable',
    'delay:300',
    'start:t3',
    'progress:t3:extracting',
    'progress:t3:downloading',
    'done:t3',
  ]);
  assert.equal(result.processed, 3);
  assert.equal(result.succeeded, 2);
  assert.equal(result.failed, 1);
  assert.equal(result.totalExtractedImages, 20);
  assert.equal(result.paused, false);
  assert.equal(result.cancelled, false);
});

test('runSequentialLinkQueue supports pause boundary, single-step maxItems, and abort cancel', async () => {
  const items: LinkQueueItem[] = [
    { id: '1', url: 'https://example.com/1', title: 'G1', filename: 'g1', kind: 'webpage', status: 'pending', addedAt: 1 },
    { id: '2', url: 'https://example.com/2', title: 'G2', filename: 'g2', kind: 'webpage', status: 'pending', addedAt: 2 },
    { id: '3', url: 'https://example.com/3', title: 'G3', filename: 'g3', kind: 'webpage', status: 'pending', addedAt: 3 },
  ];

  let pausedFlag = false;
  const pausedRun = await runSequentialLinkQueue({
    items,
    shouldPause: () => pausedFlag,
    runTask: async () => {
      pausedFlag = true;
      return { extractedCount: 5, unshrunkCount: 3 };
    },
  });
  assert.equal(pausedRun.processed, 1);
  assert.equal(pausedRun.paused, true);

  const steppedIds: string[] = [];
  const stepRun = await runSequentialLinkQueue({
    items,
    maxItems: 1,
    runTask: async (item) => {
      steppedIds.push(item.id);
      return { extractedCount: 4, unshrunkCount: 2 };
    },
  });
  assert.deepEqual(steppedIds, ['1']);
  assert.equal(stepRun.processed, 1);

  const controller = new AbortController();
  const cancelRun = await runSequentialLinkQueue({
    items,
    signal: controller.signal,
    runTask: async (item) => {
      if (item.id === '1') controller.abort();
      return { extractedCount: 2, unshrunkCount: 1 };
    },
  });
  assert.equal(cancelRun.cancelled, true);
});
