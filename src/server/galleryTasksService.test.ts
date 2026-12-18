import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParsedGalleryTasks,
  runGalleryTasksSequentially,
} from './galleryTasksService.ts';

describe('galleryTasksService', () => {
  it('parses mixed link lists into deduplicated gallery tasks', () => {
    const tasks = buildParsedGalleryTasks({
      linksText: [
        'https://example.com/gallery-1',
        'https://example.com/gallery-1',
        '  @nasa ',
        'preset:imagefap_jessie_rogers',
      ].join('\n'),
    });

    assert.equal(tasks.length, 3);
    assert.equal(tasks[0].url, 'https://example.com/gallery-1');
    assert.equal(tasks[1].isInstagram, true);
    assert.match(tasks[1].url, /instagram\.com\/nasa\/?/i);
  });

  it('executes built-in sample preset gallery tasks sequentially', async () => {
    const tasks = buildParsedGalleryTasks({
      urls: ['preset:nested_galleries_hub'],
    });
    const out = await runGalleryTasksSequentially({ tasks });
    assert.equal(out.totalTasks, 1);
    assert.equal(out.completedTasks, 1);
    assert.equal(out.failedTasks, 0);
    assert.ok(out.totalExtractedImages > 0);
  });
});
