'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { ExtractorMode } from '@/components/scraper/ScraperControls';
import type { ScrapedImage, FaceScanResult } from '@/utils/scraper/scraperLogic';
import type { RatingMap, TriageFlag, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import type { ChecksumModalState } from '@/hooks/useDownloadPipelines';
import type {
  FaceScanStatusState,
  InstagramContinuationState,
} from '@/hooks/useCaptureActions';
import type { SetStateUpdater } from './useWorkspaceStore';

function resolveUpdater<T>(updater: SetStateUpdater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
}

export const INITIAL_FACE_SCAN_STATUS: FaceScanStatusState = {
  isScanning: false,
  scanned: 0,
  total: 0,
  error: null,
};

export interface CaptureStoreState {
  // --- Extracted Capture Session ---
  images: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  unshrunkCount: number;
  selectedImage: ScrapedImage | null;
  activeCaptureMode: ExtractorMode;
  requestedMode: ExtractorMode | null;

  // --- Site / Instagram State ---
  isGeoBlocked: boolean;
  instagramSession: string;
  isInstagramLoginRequired: boolean;
  instagramContinuation: InstagramContinuationState | null;

  // --- Face Scan, Triage & Ratings ---
  faceScanMap: Record<string, FaceScanResult>;
  faceScanStatus: FaceScanStatusState;
  triageMap: TriageMap;
  ratingMap: RatingMap;

  // --- Checksum Modal ---
  checksumModalState: ChecksumModalState | null;

  // --- Dispatch-Compatible Setters ---
  setImages: (updater: SetStateUpdater<ScrapedImage[]>) => void;
  setPageTitle: (updater: SetStateUpdater<string>) => void;
  setSourceUrl: (updater: SetStateUpdater<string>) => void;
  setUnshrunkCount: (updater: SetStateUpdater<number>) => void;
  setSelectedImage: (updater: SetStateUpdater<ScrapedImage | null>) => void;
  setActiveCaptureMode: (updater: SetStateUpdater<ExtractorMode>) => void;
  setRequestedMode: (updater: SetStateUpdater<ExtractorMode | null>) => void;
  setIsGeoBlocked: (updater: SetStateUpdater<boolean>) => void;
  setInstagramSession: (updater: SetStateUpdater<string>) => void;
  setIsInstagramLoginRequired: (updater: SetStateUpdater<boolean>) => void;
  setInstagramContinuation: (updater: SetStateUpdater<InstagramContinuationState | null>) => void;
  setFaceScanMap: (updater: SetStateUpdater<Record<string, FaceScanResult>>) => void;
  setFaceScanStatus: (updater: SetStateUpdater<FaceScanStatusState>) => void;
  setTriageMap: (updater: SetStateUpdater<TriageMap>) => void;
  setRatingMap: (updater: SetStateUpdater<RatingMap>) => void;
  setChecksumModalState: (updater: SetStateUpdater<ChecksumModalState | null>) => void;

  // --- Domain Actions ---
  setTriage: (ids: string[], flag: TriageFlag) => void;
  setRating: (ids: string[], rating: number) => void;
  navigateLightbox: (direction: number) => void;
  closeLightbox: () => void;
  closeChecksumModal: () => void;
  clearRequestedMode: () => void;
  resetCaptureState: () => void;
}

export const useCaptureStore = create<CaptureStoreState>()(
  subscribeWithSelector((set) => ({
    images: [],
    pageTitle: '',
    sourceUrl: '',
    unshrunkCount: 0,
    selectedImage: null,
    activeCaptureMode: 'url',
    requestedMode: null,

    isGeoBlocked: false,
    instagramSession: '',
    isInstagramLoginRequired: false,
    instagramContinuation: null,

    faceScanMap: {},
    faceScanStatus: { ...INITIAL_FACE_SCAN_STATUS },
    triageMap: {},
    ratingMap: {},

    checksumModalState: null,

    setImages: (updater) =>
      set((state) => ({ images: resolveUpdater(updater, state.images) })),

    setPageTitle: (updater) =>
      set((state) => ({ pageTitle: resolveUpdater(updater, state.pageTitle) })),

    setSourceUrl: (updater) =>
      set((state) => ({ sourceUrl: resolveUpdater(updater, state.sourceUrl) })),

    setUnshrunkCount: (updater) =>
      set((state) => ({ unshrunkCount: resolveUpdater(updater, state.unshrunkCount) })),

    setSelectedImage: (updater) =>
      set((state) => ({ selectedImage: resolveUpdater(updater, state.selectedImage) })),

    setActiveCaptureMode: (updater) =>
      set((state) => ({ activeCaptureMode: resolveUpdater(updater, state.activeCaptureMode) })),

    setRequestedMode: (updater) =>
      set((state) => ({ requestedMode: resolveUpdater(updater, state.requestedMode) })),

    setIsGeoBlocked: (updater) =>
      set((state) => ({ isGeoBlocked: resolveUpdater(updater, state.isGeoBlocked) })),

    setInstagramSession: (updater) =>
      set((state) => ({ instagramSession: resolveUpdater(updater, state.instagramSession) })),

    setIsInstagramLoginRequired: (updater) =>
      set((state) => ({
        isInstagramLoginRequired: resolveUpdater(updater, state.isInstagramLoginRequired),
      })),

    setInstagramContinuation: (updater) =>
      set((state) => ({
        instagramContinuation: resolveUpdater(updater, state.instagramContinuation),
      })),

    setFaceScanMap: (updater) =>
      set((state) => ({ faceScanMap: resolveUpdater(updater, state.faceScanMap) })),

    setFaceScanStatus: (updater) =>
      set((state) => ({ faceScanStatus: resolveUpdater(updater, state.faceScanStatus) })),

    setTriageMap: (updater) =>
      set((state) => ({ triageMap: resolveUpdater(updater, state.triageMap) })),

    setRatingMap: (updater) =>
      set((state) => ({ ratingMap: resolveUpdater(updater, state.ratingMap) })),

    setChecksumModalState: (updater) =>
      set((state) => ({
        checksumModalState: resolveUpdater(updater, state.checksumModalState),
      })),

    setTriage: (ids, flag) =>
      set((state) => {
        if (!ids.length) return state;
        const next = { ...state.triageMap };
        for (const id of ids) {
          if (!flag) delete next[id];
          else next[id] = flag;
        }
        return { triageMap: next };
      }),

    setRating: (ids, rating) =>
      set((state) => {
        if (!ids.length) return state;
        const next = { ...state.ratingMap };
        for (const id of ids) {
          if (rating <= 0) delete next[id];
          else next[id] = rating;
        }
        return { ratingMap: next };
      }),

    navigateLightbox: (direction) =>
      set((state) => {
        if (!state.selectedImage || state.images.length === 0) return state;
        const currentIndex = state.images.findIndex((img) => img.id === state.selectedImage!.id);
        if (currentIndex === -1) return state;
        const nextIndex = (currentIndex + direction + state.images.length) % state.images.length;
        return { selectedImage: state.images[nextIndex] };
      }),

    closeLightbox: () => set({ selectedImage: null }),

    closeChecksumModal: () => set({ checksumModalState: null }),

    clearRequestedMode: () => set({ requestedMode: null }),

    resetCaptureState: () =>
      set({
        images: [],
        pageTitle: '',
        sourceUrl: '',
        unshrunkCount: 0,
        selectedImage: null,
        isGeoBlocked: false,
        isInstagramLoginRequired: false,
        instagramContinuation: null,
        faceScanMap: {},
        faceScanStatus: { ...INITIAL_FACE_SCAN_STATUS },
        triageMap: {},
        ratingMap: {},
        checksumModalState: null,
      }),
  }))
);
