import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildPresetsCatalog } from './presetsCatalogService.ts';
import {
  parseProcessRequestOptions,
  processImageBuffer,
} from './imageProcessService.ts';
import { planWorkflowOnServer } from './aiWorkflowService.ts';

describe('presetsCatalogService & extended studio APIs', () => {
  it('returns all preset categories and supports single-category filtering', () => {
    const full = buildPresetsCatalog();
    assert.ok('catalog' in full);
    assert.ok(full.catalog.aspect.presets.some((p) => p.id === 'ig-post'));
    assert.ok(full.catalog.themes.themes.length >= 6);
    assert.ok(full.catalog.workflows.templates.length >= 4);

    const aspectOnly = buildPresetsCatalog('aspect');
    assert.ok('category' in aspectOnly && aspectOnly.category === 'aspect');
    assert.ok('presets' in aspectOnly.data && aspectOnly.data.presets.length > 10);
  });

  it('applies famous aspectPreset, transform rotation/flip, and XML-safe textOverlay in processImageBuffer', async () => {
    const src = await sharp({
      create: { width: 200, height: 100, channels: 4, background: { r: 20, g: 90, b: 200, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const opts = parseProcessRequestOptions({
      aspectPreset: 'ig-post',
      transform: { rotate: 90, flipH: true },
      textOverlay: { text: 'IG <1:1> & Test', position: 'bottom' },
      format: 'webp',
      responseType: 'json',
    });

    const out = await processImageBuffer(src, opts);
    assert.equal(out.format, 'webp');
    assert.equal(out.width, 100);
    assert.equal(out.height, 100);
  });

  it('plans AI gallery workflows deterministically when useLlm is false', async () => {
    const planned = await planWorkflowOnServer({
      prompt:
        'Generate 12 images about a blonde woman: first 4 are illustration concepts, next 4 are front view portraits, and last 4 are lifestyle scenes.',
      useLlm: false,
    });
    assert.equal(planned.summary.total, 12);
    assert.equal(planned.items.length, 12);
    assert.ok(planned.plan.stages.length >= 3);
  });
});
