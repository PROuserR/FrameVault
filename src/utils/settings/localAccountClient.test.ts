/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_PROFILE_APPLIED_EVENT,
  applyProfileSnapshotToLocal,
  getLocalAccountSnapshot,
  subscribeLocalAccountState,
} from './localAccountClient';
import { loadGalleryMetadataMap, replaceGalleryMetadataCache } from '@/utils/gallery/galleryMetadataStore';
import { getCachedSqliteSetting } from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';

test('applyProfileSnapshotToLocal hydrates settings, presets, events, callbacks, and gallery metadata cache', () => {
  replaceGalleryMetadataCache({});
  const store = new Map<string, string>();
  const dispatchedEvents: CustomEvent[] = [];
  const prevWindow = (globalThis as { window?: unknown }).window;

  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    dispatchEvent: (ev: Event) => {
      dispatchedEvents.push(ev as CustomEvent);
      return true;
    },
  };

  try {
    let appliedThemeId = '';
    let appliedCollapsed: boolean | null = null;
    let appliedPreviews: boolean | null = null;
    let appliedRelay = '';

    const summary = applyProfileSnapshotToLocal(
      {
        settings: {
          themeConfig: {
            themeId: 'amber-darkroom',
            accentId: 'crimson',
            fontId: 'editorial-serif',
            radius: 'balanced',
            density: 'compact',
          },
          sidebarCollapsed: true,
          showCapturePreviews: false,
          imageGenUiMode: 'pro',
          relayUrl: 'https://relay.example.com',
        },
        presets: [
          {
            id: 'custom-web',
            name: 'Custom Web',
            outputFormat: 'webp',
            quality: 90,
            archiveFormat: 'zip',
            resize: {
              mode: 'maxEdge',
              width: 1920,
              height: 1080,
              maxEdge: 1600,
              percent: 100,
              lockAspect: true,
              fit: 'cover',
            },
            namingTemplate: '{index3}_{name}',
            preserveSubfolders: true,
            updatedAt: 1700000000000,
          },
        ],
        activePresetId: 'custom-web',
        galleryMeta: {
          'local::photo_01.jpg::1024': {
            starred: true,
            rating: 5,
            tags: ['portrait'],
            updatedAt: 1700000000000,
          },
        },
        updatedAt: 1700000001000,
      },
      {
        onApplyTheme: (cfg) => {
          appliedThemeId = cfg.themeId;
        },
        onApplySidebarCollapsed: (c) => {
          appliedCollapsed = c;
        },
        onApplyCapturePreviews: (s) => {
          appliedPreviews = s;
        },
        onApplyRelayUrl: (r) => {
          appliedRelay = r;
        },
      }
    );

    assert.equal(summary.presetCount, 1);
    assert.equal(summary.galleryCount, 1);
    assert.equal(appliedThemeId, 'amber-darkroom');
    assert.equal(appliedCollapsed, true);
    assert.equal(appliedPreviews, false);
    assert.equal(appliedRelay, 'https://relay.example.com');

    const cachedTheme = getCachedSqliteSetting<{ themeId: string }>(SQLITE_KV_KEYS.themeConfig);
    assert.equal(cachedTheme?.themeId, 'amber-darkroom');
    assert.equal(getCachedSqliteSetting(SQLITE_KV_KEYS.sidebarCollapsed), true);

    const appliedEv = dispatchedEvents.find((ev) => ev.type === LOCAL_PROFILE_APPLIED_EVENT);
    assert.ok(appliedEv, 'expected LOCAL_PROFILE_APPLIED_EVENT dispatch');
    assert.equal(appliedEv.detail.themeConfig.themeId, 'amber-darkroom');

    const restoredMeta = loadGalleryMetadataMap(null);
    assert.equal(restoredMeta['local::photo_01.jpg::1024']?.starred, true);
    assert.equal(restoredMeta['local::photo_01.jpg::1024']?.rating, 5);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('localAccountClient exposes reactive subscription snapshot safely', () => {
  const snapshots: ReturnType<typeof getLocalAccountSnapshot>[] = [];
  const unsub = subscribeLocalAccountState((snap) => snapshots.push(snap));
  const initial = getLocalAccountSnapshot();
  assert.equal(initial.user, null);
  assert.equal(initial.syncStatus, 'idle');
  unsub();
  assert.equal(snapshots.length, 0);
});
