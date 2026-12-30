/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_GEN_FORM_STATE_STORAGE_KEY,
  readImageGenFormStateFromStorage,
  sanitizeImageGenFormState,
  shouldApplyRemoteImageGenSnapshot,
  writeImageGenFormStateToStorage,
} from './imageGenFormPersistence';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: () => map,
  };
}

test('sanitizeImageGenFormState preserves decimal CFG steps, prompts, workflow script, and edit settings', () => {
  const clean = sanitizeImageGenFormState({
    studioWorkMode: 'workflow',
    mode: 'img2img',
    img2imgSubMode: 'outpaint',
    img2imgInputMode: 'batch',
    prompt: 'Sunlit concrete courtyard with dramatic shadows',
    negativePrompt: 'blurry, jpeg artifacts',
    selectedStyleIds: ['kodachrome-64', 'medium-format'],
    styleIntensity: 'bold',
    activeQuickEditId: 'relight',
    activeFamousPresetId: 'ig-portrait',
    width: 1344,
    height: 768,
    enforceCustomExactPixels: false,
    img2imgResolutionMode: 'custom',
    batchResolutionMode: 'custom',
    steps: 18,
    cfgScale: 4.2,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    seed: 987654,
    denoisingStrength: 0.42,
    batchCount: 3,
    wfScriptText: 'Shot one\n\nShot two',
    wfScriptPrefix: 'editorial film still, ',
    wfScriptSuffix: ', 35mm',
    wfScriptNeg: 'watermark, text',
    wfScriptRatio: '16:9',
    wfConsistencyMode: 'reference-edit',
    inpaintSettings: {
      maskBlur: 12,
      inpaintingFill: 2,
      inpaintFullRes: true,
      inpaintFullResPadding: 48,
      invertMask: true,
    },
    outpaintSettings: {
      padding: { top: 64, bottom: 32, left: 128, right: 128 },
      feather: 16,
      edgeFill: 'neutral-dark',
    },
    updatedAt: 1700001234,
  });

  assert.ok(clean);
  assert.equal(clean.studioWorkMode, 'workflow');
  assert.equal(clean.mode, 'img2img');
  assert.equal(clean.img2imgSubMode, 'outpaint');
  assert.equal(clean.img2imgInputMode, 'batch');
  assert.equal(clean.prompt, 'Sunlit concrete courtyard with dramatic shadows');
  assert.equal(clean.negativePrompt, 'blurry, jpeg artifacts');
  assert.deepEqual(clean.selectedStyleIds, ['kodachrome-64', 'medium-format']);
  assert.equal(clean.styleIntensity, 'bold');
  assert.equal(clean.width, 1344);
  assert.equal(clean.height, 768);
  assert.equal(clean.enforceCustomExactPixels, false);
  assert.equal(clean.img2imgResolutionMode, 'custom');
  assert.equal(clean.batchResolutionMode, 'custom');
  assert.equal(clean.steps, 18);
  assert.equal(clean.cfgScale, 4.2);
  assert.equal(clean.sampler, 'dpmpp_2m');
  assert.equal(clean.scheduler, 'karras');
  assert.equal(clean.seed, 987654);
  assert.equal(clean.denoisingStrength, 0.42);
  assert.equal(clean.batchCount, 3);
  assert.equal(clean.wfScriptText, 'Shot one\n\nShot two');
  assert.equal(clean.wfScriptPrefix, 'editorial film still, ');
  assert.equal(clean.wfScriptSuffix, ', 35mm');
  assert.equal(clean.wfScriptNeg, 'watermark, text');
  assert.equal(clean.wfScriptRatio, '16:9');
  assert.equal(clean.wfConsistencyMode, 'reference-edit');
  assert.equal(clean.inpaintSettings.maskBlur, 12);
  assert.equal(clean.inpaintSettings.inpaintingFill, 2);
  assert.equal(clean.inpaintSettings.inpaintFullRes, true);
  assert.equal(clean.inpaintSettings.invertMask, true);
  assert.equal(clean.outpaintSettings.padding.top, 64);
  assert.equal(clean.outpaintSettings.edgeFill, 'neutral-dark');
  assert.equal(clean.updatedAt, 1700001234);
});

test('read/writeImageGenFormStateFromStorage round-trips cleanly and handles corrupt payloads', () => {
  const storage = createMemoryStorage();
  assert.equal(readImageGenFormStateFromStorage(storage), null);

  storage.setItem(IMAGE_GEN_FORM_STATE_STORAGE_KEY, '{bad-json');
  assert.equal(readImageGenFormStateFromStorage(storage), null);

  const snap = sanitizeImageGenFormState({
    prompt: 'Saved across reload',
    negativePrompt: 'no blur',
    steps: 22,
    cfgScale: 3.7,
    width: 896,
    height: 1152,
    updatedAt: 5000,
  });
  assert.ok(snap);
  writeImageGenFormStateToStorage(storage, snap);

  const loaded = readImageGenFormStateFromStorage(storage);
  assert.ok(loaded);
  assert.equal(loaded.prompt, 'Saved across reload');
  assert.equal(loaded.cfgScale, 3.7);
  assert.equal(loaded.width, 896);
  assert.equal(loaded.height, 1152);
  assert.equal(loaded.updatedAt, 5000);
});

test('shouldApplyRemoteImageGenSnapshot keeps the freshest timestamp', () => {
  assert.equal(shouldApplyRemoteImageGenSnapshot(null, 100), true);
  assert.equal(shouldApplyRemoteImageGenSnapshot(null, null), true);
  assert.equal(shouldApplyRemoteImageGenSnapshot(500, 400), false);
  assert.equal(shouldApplyRemoteImageGenSnapshot(500, 500), false);
  assert.equal(shouldApplyRemoteImageGenSnapshot(500, 600), true);
  assert.equal(shouldApplyRemoteImageGenSnapshot(500, undefined), false);
});
