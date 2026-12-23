import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMiniFrameRect,
  FAMOUS_ASPECT_CATEGORIES,
  FAMOUS_ASPECT_PRESETS,
  filterFamousAspectPresets,
  findMatchingFamousAspectPreset,
  getFamousPresetDimensions,
} from '@/utils/image-gen/famousAspectPresets';
import { ASPECT_RATIO_VALUES, computeAspectLockedCrop } from '@/utils/editor/imageTransformLogic';

test('FAMOUS_ASPECT_PRESETS have unique IDs, diffusion-safe AI dimensions, and matching crop ratios', () => {
  const ids = new Set<string>();
  const validCategories = new Set(FAMOUS_ASPECT_CATEGORIES.map((c) => c.id));

  for (const preset of FAMOUS_ASPECT_PRESETS) {
    assert.ok(!ids.has(preset.id), `Duplicate preset id: ${preset.id}`);
    ids.add(preset.id);
    assert.ok(validCategories.has(preset.category), `Invalid category: ${preset.category}`);

    // AI generation dimensions must be positive multiples of 8
    assert.equal(preset.genWidth % 8, 0, `${preset.id} genWidth must be divisible by 8`);
    assert.equal(preset.genHeight % 8, 0, `${preset.id} genHeight must be divisible by 8`);
    assert.ok(preset.genWidth >= 512 && preset.genWidth <= 2048);
    assert.ok(preset.genHeight >= 512 && preset.genHeight <= 2048);

    // Export dimensions must be positive integers
    assert.ok(preset.exportWidth >= 500 && preset.exportHeight >= 500);

    // Crop aspect ratio must exist and align reasonably with export dimensions
    const cropRatio = ASPECT_RATIO_VALUES[preset.cropAspectId];
    assert.ok(typeof cropRatio === 'number' && cropRatio > 0);
    const exportRatio = preset.exportWidth / preset.exportHeight;
    assert.ok(
      Math.abs(exportRatio - cropRatio) / cropRatio < 0.05,
      `${preset.id} export ratio ${exportRatio} drifted from crop ratio ${cropRatio}`
    );
  }
});

test('filterFamousAspectPresets exposes expected flagship presets in each category', () => {
  const social = filterFamousAspectPresets('social');
  assert.ok(social.some((p) => p.id === 'ig-post' && p.exportWidth === 1080 && p.exportHeight === 1080));
  assert.ok(social.some((p) => p.id === 'ig-portrait' && p.exportWidth === 1080 && p.exportHeight === 1350));
  assert.ok(social.some((p) => p.id === 'ig-story-reels' && p.ratioLabel === '9:16'));
  assert.ok(social.some((p) => p.id === 'yt-thumbnail' && p.exportWidth === 1280));

  const wallpapers = filterFamousAspectPresets('wallpaper');
  assert.ok(
    wallpapers.some(
      (p) =>
        p.id === 'iphone-wallpaper' &&
        p.genWidth === 768 &&
        p.genHeight === 1664 &&
        p.exportWidth === 1290 &&
        p.exportHeight === 2796
    )
  );
  assert.ok(wallpapers.some((p) => p.id === 'desktop-4k' && p.exportWidth === 3840));
  assert.ok(wallpapers.some((p) => p.id === 'ultrawide-monitor' && p.ratioLabel === '21:9'));

  const cinemaPrint = filterFamousAspectPresets('cinema-print');
  assert.ok(cinemaPrint.some((p) => p.id === 'cinema-anamorphic' && p.ratioLabel === '2.39:1'));
  assert.ok(cinemaPrint.some((p) => p.id === 'a4-print' && p.exportWidth === 2480));
});

test('findMatchingFamousAspectPreset and computeMiniFrameRect resolve active presets and preview geometry cleanly', () => {
  const igPortrait = findMatchingFamousAspectPreset(896, 1120, 'gen');
  assert.equal(igPortrait?.id, 'ig-portrait');

  const iphoneExport = findMatchingFamousAspectPreset(1290, 2796, 'export');
  assert.equal(iphoneExport?.id, 'iphone-wallpaper');

  const dims = getFamousPresetDimensions(iphoneExport!, 'gen');
  assert.deepEqual(dims, { width: 768, height: 1664 });

  const tallRect = computeMiniFrameRect(768, 1664, 18, 13);
  assert.ok(tallRect.height > tallRect.width);
  assert.ok(tallRect.x >= 0 && tallRect.y >= 0);

  const wideRect = computeMiniFrameRect(3440, 1440, 18, 13);
  assert.ok(wideRect.width > wideRect.height);
  assert.ok(wideRect.x >= 0 && wideRect.y >= 0);
});

test('computeAspectLockedCrop handles famous device and social aspect ratios accurately', () => {
  const iphoneCrop = computeAspectLockedCrop(2000, 2000, '9:19.5');
  assert.equal(iphoneCrop.height, 2000);
  assert.equal(iphoneCrop.width, Math.round(2000 * (9 / 19.5)));
  assert.ok(iphoneCrop.x > 0 && iphoneCrop.x + iphoneCrop.width <= 2000);

  const ultrawideCrop = computeAspectLockedCrop(1920, 1080, '21:9');
  assert.equal(ultrawideCrop.width, 1920);
  assert.equal(ultrawideCrop.height, Math.round(1920 / (21 / 9)));
  assert.ok(ultrawideCrop.y > 0 && ultrawideCrop.y + ultrawideCrop.height <= 1080);

  const xHeaderCrop = computeAspectLockedCrop(1500, 1000, '3:1');
  assert.deepEqual(xHeaderCrop, { x: 0, y: 250, width: 1500, height: 500 });
});
