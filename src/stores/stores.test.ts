/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { useWorkspaceStore } from './useWorkspaceStore';
import { useBackgroundJobsStore } from './useBackgroundJobsStore';
import { useGalleryMetadataStore } from './useGalleryMetadataStore';
import { useAiSettingsStore } from './useAiSettingsStore';
import { useCaptureStore } from './useCaptureStore';
import { DEFAULT_IMAGE_GEN_SETTINGS } from '@/utils/image-gen/localImageGenConfig';
import { DEFAULT_CUSTOM_LLM_SETTINGS } from '@/utils/assistant/customLlmConfig';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { BackgroundJobSnapshot } from '@/utils/core/backgroundJobTypes';

function makeImage(id: string): ScrapedImage {
  return {
    id,
    fullUrl: `https://example.com/${id}.jpg`,
    thumbnailUrl: `https://example.com/${id}-thumb.jpg`,
    isUnshrunk: true,
    unshrinkMethod: 'none',
    altText: id,
    format: 'jpg',
    width: 800,
    height: 600,
    aspectRatio: '4:3',
    resolutionTier: 'medium',
    filename: `${id}.jpg`,
  };
}

function makeJob(
  id: string,
  status: BackgroundJobSnapshot['status'] = 'running'
): BackgroundJobSnapshot {
  const now = Date.now();
  return {
    id,
    kind: 'gallery-batch-export',
    title: `Job ${id}`,
    status,
    progress: status === 'completed' ? 100 : 40,
    completedItems: status === 'completed' ? 4 : 1,
    totalItems: 4,
    currentItem: 'photo.jpg',
    message: status === 'completed' ? 'Done' : 'Processing',
    error: null,
    result: null,
    createdAt: now,
    startedAt: now,
    finishedAt: status === 'completed' ? now + 100 : null,
  };
}

test('useWorkspaceStore isolates toast and Working Tray slice subscriptions', () => {
  const store = useWorkspaceStore;
  store.setState({ trayImages: [], notifications: [], activeTab: 'scraper' });

  let trayCallbackCount = 0;
  let toastCallbackCount = 0;

  const unsubTray = store.subscribe(
    (s) => s.trayImages,
    () => {
      trayCallbackCount += 1;
    }
  );
  const unsubToasts = store.subscribe(
    (s) => s.notifications,
    () => {
      toastCallbackCount += 1;
    }
  );

  try {
    // Emitting a toast only triggers notification subscribers, never tray/tab subscribers
    store.getState().showToast('Saved preset');
    assert.equal(toastCallbackCount, 1);
    assert.equal(trayCallbackCount, 0);

    // Staging in tray updates trayImages + notifications atomically
    store.getState().stageInTray([makeImage('img-1'), makeImage('img-2')]);
    assert.equal(store.getState().trayImages.length, 2);
    assert.equal(trayCallbackCount, 1);
    assert.equal(toastCallbackCount, 2);

    store.getState().removeTrayItem('img-1');
    assert.equal(store.getState().trayImages.length, 1);

    store.getState().clearTray();
    assert.equal(store.getState().trayImages.length, 0);
  } finally {
    unsubTray();
    unsubToasts();
    store.getState().clearAllNotifications();
  }
});

test('useWorkspaceStore tracks visitedTabs and replaces error/warning notices cleanly', () => {
  const store = useWorkspaceStore;
  store.setState({
    activeTab: 'scraper',
    visitedTabs: new Set(['scraper']),
    notifications: [],
  });

  store.getState().setActiveTab('gallery');
  store.getState().setActiveTab('pixelblast');

  const { activeTab, visitedTabs } = store.getState();
  assert.equal(activeTab, 'pixelblast');
  assert.equal(visitedTabs.has('scraper'), true);
  assert.equal(visitedTabs.has('gallery'), true);
  assert.equal(visitedTabs.has('pixelblast'), true);

  store.getState().setErrorMessage('First error');
  store.getState().setErrorMessage('Second error');
  const errors = store.getState().notifications.filter((n) => n.variant === 'error');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, 'Second error');

  store.getState().setErrorMessage(null);
  assert.equal(
    store.getState().notifications.filter((n) => n.variant === 'error').length,
    0
  );
  store.getState().clearAllNotifications();
});

test('useBackgroundJobsStore updates in place, caps history at 20, and clears terminal jobs', () => {
  const store = useBackgroundJobsStore;
  store.setState({ jobs: [], workload: null, workers: null, isDrawerOpen: false });

  for (let i = 1; i <= 22; i += 1) {
    store.getState().upsertJob(makeJob(`j-${i}`, i % 2 === 0 ? 'completed' : 'running'));
  }

  assert.equal(store.getState().jobs.length, 20);
  assert.equal(store.getState().jobs[0].id, 'j-22');

  // Update existing running job j-21 -> completed
  store.getState().upsertJob(makeJob('j-21', 'completed'));
  assert.equal(
    store.getState().jobs.find((j) => j.id === 'j-21')?.status,
    'completed'
  );

  store.getState().clearTerminalJobs();
  assert.equal(
    store.getState().jobs.every((j) => j.status === 'running'),
    true
  );

  store.getState().toggleDrawer();
  assert.equal(store.getState().isDrawerOpen, true);
  store.getState().setDrawerOpen(false);
  assert.equal(store.getState().isDrawerOpen, false);

  const remainingId = store.getState().jobs[0]?.id;
  if (remainingId) {
    store.getState().dismissJob(remainingId);
    assert.equal(
      store.getState().jobs.some((j) => j.id === remainingId),
      false
    );
  }
  store.setState({ jobs: [] });
});

test('useGalleryMetadataStore supports replaceAll, mergeScope, setEntry, and patchBatch', () => {
  const store = useGalleryMetadataStore;
  store.setState({ metaMap: {}, isHydrated: false });

  store.getState().replaceAll({
    'local:a.jpg': { starred: true, rating: 4, updatedAt: 10 },
  });
  assert.equal(store.getState().isHydrated, true);
  assert.equal(store.getState().metaMap['local:a.jpg']?.rating, 4);

  store.getState().mergeScope({
    'local:b.jpg': { tags: ['studio'], updatedAt: 20 },
  });
  assert.equal(Object.keys(store.getState().metaMap).length, 2);

  store.getState().patchBatch([
    { metaKey: 'local:a.jpg', entry: null },
    { metaKey: 'local:c.jpg', entry: { starred: true, updatedAt: 30 } },
  ]);
  assert.equal(store.getState().metaMap['local:a.jpg'], undefined);
  assert.equal(store.getState().metaMap['local:c.jpg']?.starred, true);

  store.getState().setEntry('local:c.jpg', null);
  assert.equal(store.getState().metaMap['local:c.jpg'], undefined);
});

test('useAiSettingsStore centralizes AI settings, UI mode, and gallery focus filter handoff', () => {
  const store = useAiSettingsStore;
  store.setState({
    imageGenSettings: { ...DEFAULT_IMAGE_GEN_SETTINGS },
    customLlmSettings: { ...DEFAULT_CUSTOM_LLM_SETTINGS },
    imageGenUiMode: 'simple',
    comfyCapabilities: null,
    settingsRevision: 0,
    pendingGalleryFocusFilter: null,
  });

  let imgCalls = 0;
  let uiCalls = 0;
  const unsubImg = store.subscribe(
    (s) => s.imageGenSettings,
    () => {
      imgCalls += 1;
    }
  );
  const unsubUi = store.subscribe(
    (s) => s.imageGenUiMode,
    () => {
      uiCalls += 1;
    }
  );

  try {
    store.getState().setImageGenSettings(
      { ...DEFAULT_IMAGE_GEN_SETTINGS, backend: 'a1111', baseUrl: 'http://127.0.0.1:7860' },
      { persist: false }
    );
    assert.equal(store.getState().imageGenSettings.backend, 'a1111');
    assert.equal(imgCalls, 1);
    assert.equal(uiCalls, 0);
    assert.equal(store.getState().settingsRevision, 1);

    store.getState().setImageGenUiMode('pro', { persist: false });
    assert.equal(store.getState().imageGenUiMode, 'pro');
    assert.equal(uiCalls, 1);
    assert.equal(store.getState().settingsRevision, 2);

    store.getState().setCustomLlmSettings(
      { ...DEFAULT_CUSTOM_LLM_SETTINGS, model: 'test-model' },
      { persist: false }
    );
    assert.equal(store.getState().customLlmSettings.model, 'test-model');
    assert.equal(store.getState().settingsRevision, 3);

    // Gallery focus filter respects source matching and clears on consume
    store.getState().requestGalleryFocusFilter({
      source: 'smb',
      tag: 'portraits',
      query: '',
    });
    assert.equal(store.getState().consumeGalleryFocusFilter('local'), null);
    assert.notEqual(store.getState().pendingGalleryFocusFilter, null);
    const consumed = store.getState().consumeGalleryFocusFilter('smb');
    assert.equal(consumed?.tag, 'portraits');
    assert.equal(store.getState().pendingGalleryFocusFilter, null);
  } finally {
    unsubImg();
    unsubUi();
  }
});

test('useCaptureStore isolates slice updates, manages triage/ratings, and wraps lightbox navigation', () => {
  const store = useCaptureStore;
  store.getState().resetCaptureState();

  let imagesCalls = 0;
  let triageCalls = 0;
  const unsubImages = store.subscribe(
    (s) => s.images.length,
    () => {
      imagesCalls += 1;
    }
  );
  const unsubTriage = store.subscribe(
    (s) => s.triageMap,
    () => {
      triageCalls += 1;
    }
  );

  try {
    const a = makeImage('cap-a');
    const b = makeImage('cap-b');
    const c = makeImage('cap-c');

    store.getState().setImages([a, b, c]);
    assert.equal(imagesCalls, 1);
    assert.equal(triageCalls, 0);

    // Triage/rating mutations do not notify images.length subscribers
    store.getState().setTriage(['cap-a', 'cap-b'], 'keep');
    store.getState().setTriage(['cap-b'], null);
    assert.equal(store.getState().triageMap['cap-a'], 'keep');
    assert.equal(store.getState().triageMap['cap-b'], undefined);
    assert.equal(imagesCalls, 1);
    assert.equal(triageCalls, 2);

    store.getState().setRating(['cap-a'], 5);
    assert.equal(store.getState().ratingMap['cap-a'], 5);
    store.getState().setRating(['cap-a'], 0);
    assert.equal(store.getState().ratingMap['cap-a'], undefined);

    // Lightbox navigation wraps cleanly forward and backward
    store.getState().setSelectedImage(a);
    store.getState().navigateLightbox(-1);
    assert.equal(store.getState().selectedImage?.id, 'cap-c');
    store.getState().navigateLightbox(1);
    assert.equal(store.getState().selectedImage?.id, 'cap-a');
    store.getState().closeLightbox();
    assert.equal(store.getState().selectedImage, null);

    // Dispatch-style functional updater support
    store.getState().setUnshrunkCount((prev) => prev + 2);
    assert.equal(store.getState().unshrunkCount, 2);

    // Reset clears session state cleanly
    store.getState().resetCaptureState();
    assert.equal(store.getState().images.length, 0);
    assert.deepEqual(store.getState().triageMap, {});
    assert.deepEqual(store.getState().ratingMap, {});
    assert.equal(store.getState().unshrunkCount, 0);
  } finally {
    unsubImages();
    unsubTriage();
    store.getState().resetCaptureState();
  }
});
