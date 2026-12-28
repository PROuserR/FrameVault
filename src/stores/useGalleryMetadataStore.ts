'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { GalleryMetadataMap, SavedGalleryItemMeta } from '@/utils/gallery/galleryMetadataStore';

export interface GalleryMetadataStoreState {
  metaMap: GalleryMetadataMap;
  isHydrated: boolean;
  replaceAll: (nextMap: GalleryMetadataMap) => void;
  mergeScope: (entries: GalleryMetadataMap) => void;
  setEntry: (metaKey: string, entry: SavedGalleryItemMeta | null) => void;
  patchBatch: (updates: Array<{ metaKey: string; entry: SavedGalleryItemMeta | null }>) => void;
}

export const useGalleryMetadataStore = create<GalleryMetadataStoreState>()(
  subscribeWithSelector((set) => ({
    metaMap: {},
    isHydrated: false,

    replaceAll: (nextMap) =>
      set({
        metaMap: { ...nextMap },
        isHydrated: true,
      }),

    mergeScope: (entries) =>
      set((state) => ({
        metaMap: { ...state.metaMap, ...entries },
        isHydrated: true,
      })),

    setEntry: (metaKey, entry) =>
      set((state) => {
        const next = { ...state.metaMap };
        if (entry === null) {
          delete next[metaKey];
        } else {
          next[metaKey] = entry;
        }
        return { metaMap: next, isHydrated: true };
      }),

    patchBatch: (updates) =>
      set((state) => {
        if (!updates.length) return state;
        const next = { ...state.metaMap };
        for (const { metaKey, entry } of updates) {
          if (entry === null) {
            delete next[metaKey];
          } else {
            next[metaKey] = entry;
          }
        }
        return { metaMap: next, isHydrated: true };
      }),
  }))
);
