'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import {
  DEFAULT_IMAGE_GEN_SETTINGS,
  LOCAL_IMAGE_GEN_STORAGE_KEY,
  type ImageGenEndpointSettings,
  loadImageGenSettings,
  sanitizeImageGenSettings,
} from '@/utils/image-gen/localImageGenConfig';
import {
  CUSTOM_LLM_STORAGE_KEY,
  DEFAULT_CUSTOM_LLM_SETTINGS,
  type CustomLlmSettings,
  loadCustomLlmSettings,
  sanitizeCustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import {
  IMAGE_GEN_UI_MODE_STORAGE_KEY,
  type ImageGenUiMode,
  readImageGenUiMode,
} from '@/utils/image-gen/imageGenUxLogic';
import {
  type ComfyServerCapabilities,
  loadCachedComfyCapabilities,
} from '@/utils/image-gen/comfyWorkflowUtils';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import { saveWorkspaceSettingToSqlite } from '@/utils/core/workspaceSqliteClient';

export interface GalleryFocusFilterRequest {
  source?: string;
  albumId?: string | null;
  tag?: string | null;
  query?: string;
  requestedAt: number;
}

export interface PersistOption {
  /** Set to false when applying state already hydrated from storage/SQLite. */
  persist?: boolean;
}

function readInitialImageGenSettings(): ImageGenEndpointSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_IMAGE_GEN_SETTINGS };
  return loadImageGenSettings();
}

function readInitialCustomLlmSettings(): CustomLlmSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_CUSTOM_LLM_SETTINGS };
  return loadCustomLlmSettings();
}

function readInitialImageGenUiMode(): ImageGenUiMode {
  if (typeof window === 'undefined') return 'simple';
  return readImageGenUiMode(window.localStorage);
}

function readInitialComfyCapabilities(
  settings: ImageGenEndpointSettings
): ComfyServerCapabilities | null {
  if (typeof window === 'undefined' || settings.backend !== 'comfyui') return null;
  return loadCachedComfyCapabilities(settings.baseUrl);
}

function persistImageGenToStorageAndSqlite(clean: ImageGenEndpointSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(LOCAL_IMAGE_GEN_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenSettings, clean, 120);
}

function persistCustomLlmToStorageAndSqlite(clean: CustomLlmSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(CUSTOM_LLM_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.customLlmSettings, clean, 120);
}

function persistUiModeToStorageAndSqlite(mode: ImageGenUiMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(IMAGE_GEN_UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage quota errors
  }
  saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.imageGenUiMode, mode, 100);
}

export interface AiSettingsStoreState {
  imageGenSettings: ImageGenEndpointSettings;
  customLlmSettings: CustomLlmSettings;
  imageGenUiMode: ImageGenUiMode;
  comfyCapabilities: ComfyServerCapabilities | null;
  settingsRevision: number;
  pendingGalleryFocusFilter: GalleryFocusFilterRequest | null;

  setImageGenSettings: (
    next: ImageGenEndpointSettings,
    options?: PersistOption
  ) => ImageGenEndpointSettings;
  setCustomLlmSettings: (
    next: CustomLlmSettings,
    options?: PersistOption
  ) => CustomLlmSettings;
  setImageGenUiMode: (mode: ImageGenUiMode, options?: PersistOption) => void;
  setComfyCapabilities: (caps: ComfyServerCapabilities | null) => void;
  hydrateFromStorage: () => void;
  requestGalleryFocusFilter: (
    filter: Omit<GalleryFocusFilterRequest, 'requestedAt'>
  ) => void;
  consumeGalleryFocusFilter: (source?: string) => GalleryFocusFilterRequest | null;
}

const initialImageGen = readInitialImageGenSettings();

export const useAiSettingsStore = create<AiSettingsStoreState>()(
  subscribeWithSelector((set, get) => ({
    imageGenSettings: initialImageGen,
    customLlmSettings: readInitialCustomLlmSettings(),
    imageGenUiMode: readInitialImageGenUiMode(),
    comfyCapabilities: readInitialComfyCapabilities(initialImageGen),
    settingsRevision: 0,
    pendingGalleryFocusFilter: null,

    setImageGenSettings: (next, options) => {
      const clean = sanitizeImageGenSettings(next);
      if (options?.persist !== false) {
        persistImageGenToStorageAndSqlite(clean);
      }
      const cachedCaps =
        clean.backend === 'comfyui' && typeof window !== 'undefined'
          ? loadCachedComfyCapabilities(clean.baseUrl)
          : null;
      set((state) => ({
        imageGenSettings: clean,
        comfyCapabilities:
          clean.backend === 'comfyui'
            ? cachedCaps ?? (state.imageGenSettings.baseUrl === clean.baseUrl ? state.comfyCapabilities : null)
            : null,
        settingsRevision: state.settingsRevision + 1,
      }));
      return clean;
    },

    setCustomLlmSettings: (next, options) => {
      const clean = sanitizeCustomLlmSettings(next);
      if (options?.persist !== false) {
        persistCustomLlmToStorageAndSqlite(clean);
      }
      set((state) => ({
        customLlmSettings: clean,
        settingsRevision: state.settingsRevision + 1,
      }));
      return clean;
    },

    setImageGenUiMode: (mode, options) => {
      const clean: ImageGenUiMode = mode === 'pro' ? 'pro' : 'simple';
      if (options?.persist !== false) {
        persistUiModeToStorageAndSqlite(clean);
      }
      set((state) => ({
        imageGenUiMode: clean,
        settingsRevision: state.settingsRevision + 1,
      }));
    },

    setComfyCapabilities: (caps) => {
      set({ comfyCapabilities: caps });
    },

    hydrateFromStorage: () => {
      if (typeof window === 'undefined') return;
      const imageGenSettings = loadImageGenSettings();
      const customLlmSettings = loadCustomLlmSettings();
      const imageGenUiMode = readImageGenUiMode(window.localStorage);
      const comfyCapabilities =
        imageGenSettings.backend === 'comfyui'
          ? loadCachedComfyCapabilities(imageGenSettings.baseUrl)
          : null;
      set((state) => ({
        imageGenSettings,
        customLlmSettings,
        imageGenUiMode,
        comfyCapabilities,
        settingsRevision: state.settingsRevision + 1,
      }));
    },

    requestGalleryFocusFilter: (filter) => {
      set({
        pendingGalleryFocusFilter: {
          ...filter,
          requestedAt: Date.now(),
        },
      });
    },

    consumeGalleryFocusFilter: (source) => {
      const current = get().pendingGalleryFocusFilter;
      if (!current) return null;
      if (current.source && source && current.source !== source) return null;
      set({ pendingGalleryFocusFilter: null });
      return current;
    },
  }))
);
