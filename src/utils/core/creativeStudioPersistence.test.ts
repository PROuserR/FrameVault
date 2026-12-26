/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  sanitizeGifMakerSessionSnapshot,
  sanitizeImageGenSessionSnapshot,
  sanitizePhotoEditorSessionSnapshot,
} from './creativeStudioPersistence';
import { createSqliteStore } from '../../server/sqliteDb';

test('sanitizePhotoEditorSessionSnapshot strips blob URLs, retains studio-asset URLs, and clamps tool drafts', () => {
  const result = sanitizePhotoEditorSessionSnapshot({
    activeTool: 'filters',
    sharedImages: [
      {
        id: 'img-1',
        thumbnailUrl: '/api/storage/studio-assets/asset-1',
        fullUrl: '/api/storage/studio-assets/asset-1',
        isUnshrunk: false,
        unshrinkMethod: 'Local Upload',
        altText: 'Hero',
        format: 'png',
        resolutionTier: 'hd',
        filename: 'hero.png',
      },
      {
        id: 'img-blob',
        thumbnailUrl: 'blob:http://localhost:3000/ephemeral',
        fullUrl: 'blob:http://localhost:3000/ephemeral',
        isUnshrunk: false,
        unshrinkMethod: 'Local Upload',
        altText: 'Gone',
        format: 'png',
        resolutionTier: 'unknown',
        filename: 'gone.png',
      },
    ],
    markup: {
      activeId: 'img-1',
      documentsById: {
        'img-1': {
          transform: { rotationDeg: 90, flipH: true, flipV: false, backdrop: '#000000' },
          strokes: [
            {
              id: 's1',
              mode: 'brush',
              color: '#FF0000',
              opacity: 2,
              sizeRatio: 0.05,
              points: [{ x: 0.25, y: 0.5 }],
            },
          ],
          elements: [],
        },
        'img-stale': {
          transform: { rotationDeg: 0, flipH: false, flipV: false, backdrop: 'transparent' },
          strokes: [],
          elements: [],
        },
      },
    },
    filter: {
      activeId: 'img-1',
      selectedIds: ['img-1', 'img-stale'],
      inspectorTab: 'lenses',
      recipe: {
        presetId: 'bw_noir',
        adjustments: {
          brightness: 250,
          contrast: -200,
          blur: 99,
        },
        lens: {
          lensId: 'cool_shades',
          intensity: 150,
          faceAnchor: { centerX: 0.5, centerY: 0.4, widthRatio: 0.45, tiltDeg: 0, source: 'manual' },
        },
      },
      compareSplit: true,
      splitPercent: 200,
    },
    crop: {
      activeId: 'img-1',
      aspectPreset: '16:9',
      resizeConfig: {
        mode: 'maxEdge',
        width: 1920,
        height: 1080,
        maxEdge: 1400,
        percent: 50,
        lockAspect: true,
        fit: 'cover',
      },
      cropById: {
        'img-1': {
          selected: true,
          cropEnabled: true,
          hasCustomCrop: true,
          cropRect: { x: 10, y: 20, width: 400, height: 300 },
        },
        'img-stale': {
          selected: true,
          cropEnabled: true,
          hasCustomCrop: false,
          cropRect: { x: 0, y: 0, width: 100, height: 100 },
        },
      },
    },
    convert: {
      activeId: 'img-1',
      targetFormat: 'avif',
      quality: 140,
      lossless: true,
      icoSize: 64,
      resolutionMode: 'custom',
      customMethod: 'scale',
      scalePercent: 75,
    },
  });

  assert.ok(result);
  assert.equal(result.activeTool, 'filters');
  assert.equal(result.sharedImages.length, 1);
  assert.equal(result.sharedImages[0].id, 'img-1');

  assert.ok(result.markup?.documentsById['img-1']);
  assert.equal(result.markup?.documentsById['img-stale'], undefined);
  assert.equal(result.markup?.documentsById['img-1'].strokes[0].opacity, 1);

  assert.equal(result.filter?.recipe.presetId, 'bw_noir');
  assert.equal(result.filter?.recipe.adjustments.brightness, 100);
  assert.equal(result.filter?.recipe.adjustments.contrast, -100);
  assert.equal(result.filter?.recipe.adjustments.blur, 20);
  assert.equal(result.filter?.recipe.lens.lensId, 'cool_shades');
  assert.equal(result.filter?.recipe.lens.intensity, 100);
  assert.deepEqual(result.filter?.selectedIds, ['img-1']);
  assert.equal(result.filter?.splitPercent, 95);

  assert.equal(result.crop?.aspectPreset, '16:9');
  assert.ok(result.crop?.cropById['img-1']);
  assert.equal(result.crop?.cropById['img-stale'], undefined);

  assert.equal(result.convert?.targetFormat, 'avif');
  assert.equal(result.convert?.quality, 100);
  assert.equal(result.convert?.icoSize, 64);
});

test('sanitizeGifMakerSessionSnapshot retains persisted frame URLs and clamps motion config', () => {
  const result = sanitizeGifMakerSessionSnapshot({
    sourceMode: 'video',
    items: [
      {
        id: 'frame-1',
        filename: 'frame-01.png',
        previewUrl: '/api/storage/studio-assets/gif-frame-1',
        width: 640,
        height: 480,
        sizeBytes: 12000,
        included: true,
      },
      {
        id: 'frame-blob',
        filename: 'gone.png',
        previewUrl: 'blob:http://localhost:3000/1234',
        width: 640,
        height: 480,
        sizeBytes: 9000,
        included: true,
      },
    ],
    config: {
      fps: 99,
      playbackOrder: 'boomerang',
      loopCount: -5,
      aspectPreset: 'story',
      maxEdge: 1200,
      crossfadeFrames: 8,
      dither: false,
      captionText: 'Session persisted GIF caption',
      captionPosition: 'top',
    },
  });

  assert.ok(result);
  assert.equal(result.sourceMode, 'video');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, 'frame-1');
  assert.equal(result.config.fps, 24);
  assert.equal(result.config.playbackOrder, 'boomerang');
  assert.equal(result.config.loopCount, 0);
  assert.equal(result.config.aspectPreset, 'story');
  assert.equal(result.config.maxEdge, 960);
  assert.equal(result.config.crossfadeFrames, 3);
  assert.equal(result.config.captionText, 'Session persisted GIF caption');
  assert.equal(result.config.captionPosition, 'top');
});

test('sanitizeImageGenSessionSnapshot validates prompts, refs, batch queue, and history artifacts', () => {
  const result = sanitizeImageGenSessionSnapshot({
    studioWorkMode: 'workflow',
    mode: 'img2img',
    img2imgSubMode: 'inpaint',
    img2imgInputMode: 'batch',
    prompt: 'Neon rainy Tokyo streetcar',
    negativePrompt: 'blurry, lowres',
    selectedStyleIds: ['cinematic-photo', 'film-noir'],
    styleIntensity: 'bold',
    width: 1280,
    height: 720,
    steps: 32,
    cfgScale: 6.5,
    seed: 424242,
    initImageDataUrl: '/api/storage/studio-assets/init-ref',
    extraReferences: [
      { id: 'ref-1', dataUrl: '/api/storage/studio-assets/ref-1', label: 'Outfit', role: 'Outfit' },
      { id: 'ref-blob', dataUrl: 'blob:http://localhost:3000/bad', label: 'Style', role: 'Style' },
    ],
    batchQueue: [
      {
        id: 'b-1',
        filename: 'shot1.png',
        sourceDataUrl: '/api/storage/studio-assets/b-1',
        width: 800,
        height: 600,
      },
    ],
    wfBriefPrompt: 'Four editorial streetcar variants',
    wfConsistencyMode: 'reference-edit',
    wfReferenceDataUrl: '/api/storage/studio-assets/wf-ref',
    history: [
      {
        id: 'gen-1',
        dataUrl: '/api/storage/studio-assets/gen-1',
        prompt: 'Neon rainy Tokyo streetcar',
        negativePrompt: 'blurry',
        backend: 'gemini',
        model: 'gemini-3.1-flash-lite-image',
        width: 1280,
        height: 720,
        seed: 424242,
        steps: 32,
        cfgScale: 6.5,
        sampler: 'DPM++ 2M',
        createdAt: 1700000000,
        filename: 'gen-1.png',
      },
    ],
    selectedArtifactId: 'gen-1',
  });

  assert.ok(result);
  assert.equal(result.studioWorkMode, 'workflow');
  assert.equal(result.mode, 'img2img');
  assert.equal(result.img2imgSubMode, 'inpaint');
  assert.equal(result.prompt, 'Neon rainy Tokyo streetcar');
  assert.equal(result.seed, 424242);
  assert.equal(result.extraReferences.length, 1);
  assert.equal(result.extraReferences[0].id, 'ref-1');
  assert.equal(result.batchQueue.length, 1);
  assert.equal(result.history.length, 1);
  assert.equal(result.selectedArtifactId, 'gen-1');
});

test('sqliteDb studio_assets table stores, enforces inline safety on SVG, isolates scopes, and clears cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-studio-assets-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const store = createSqliteStore(dbPath);

  try {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const svgBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

    const savedEditor = store.saveStudioAssets('editor', [
      { id: 'ed_1', scope: 'editor', filename: 'photo.png', mimeType: 'image/png', assetBytes: pngBytes },
      { id: 'ed_svg', scope: 'editor', filename: 'icon.svg', mimeType: 'image/svg+xml', assetBytes: svgBytes },
    ]);
    assert.equal(savedEditor.length, 2);
    assert.equal(savedEditor[0].url, '/api/storage/studio-assets/ed_1');
    assert.equal(savedEditor[0].isInlineSafe, true);
    assert.equal(savedEditor[1].isInlineSafe, false);

    store.saveStudioAssets('gif', [
      { id: 'gif_1', scope: 'gif', filename: 'frame.png', mimeType: 'image/png', assetBytes: pngBytes },
    ]);

    const gotPng = store.getStudioAssetBinary('ed_1');
    assert.ok(gotPng);
    assert.equal(gotPng.mimeType, 'image/png');
    assert.equal(gotPng.isInlineSafe, true);

    const gotSvg = store.getStudioAssetBinary('ed_svg');
    assert.ok(gotSvg);
    assert.equal(gotSvg.mimeType, 'application/octet-stream');
    assert.equal(gotSvg.isInlineSafe, false);

    const clearedCount = store.clearStudioAssets('editor');
    assert.equal(clearedCount, 2);
    assert.equal(store.getStudioAssetBinary('ed_1'), null);
    assert.ok(store.getStudioAssetBinary('gif_1'));
  } finally {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
