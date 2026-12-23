/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Browser client for FrameVault's optional local SQLite account & profile sync layer.
 * Session bearer tokens are held strictly in memory (never written to localStorage
 * or sessionStorage).
 */

import {
  ACTIVE_EXPORT_PRESET_STORAGE_KEY,
  BATCH_EXPORT_PRESETS_EVENT,
  BATCH_EXPORT_PRESETS_STORAGE_KEY,
  DEFAULT_EXPORT_PRESETS,
  type BatchExportPreset,
  type BatchExportPresetsEventDetail,
  loadActiveExportPresetId,
  loadBatchExportPresets,
  sanitizeBatchExportPreset,
} from '@/utils/editor/batchExportPresets';
import {
  GALLERY_META_STORAGE_KEY,
  loadGalleryMetadataMap,
  type GalleryMetadataMap,
} from '@/utils/gallery/galleryMetadataStore';
import {
  readImageGenUiMode,
  readSidebarCollapsedPreference,
  writeImageGenUiMode,
  writeSidebarCollapsedPreference,
  type ImageGenUiMode,
} from '@/utils/image-gen/imageGenUxLogic';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  readStudioThemeConfig,
  sanitizeStudioThemeConfig,
  writeStudioThemeConfig,
  type StudioThemeConfig,
} from '@/utils/settings/studioThemes';
import {
  readCaptureShowPreviewsPreference,
  writeCaptureShowPreviewsPreference,
} from '@/utils/core/workspaceTransferHelpers';
import {
  readCaptureRelayUrlPreference,
  writeCaptureRelayUrlPreference,
} from '@/utils/settings/settingsConfigLogic';

export interface LocalAccountUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: number;
}

export interface LocalProfileSnapshot {
  settings: {
    themeConfig?: StudioThemeConfig;
    sidebarCollapsed?: boolean;
    showCapturePreviews?: boolean;
    imageGenUiMode?: ImageGenUiMode;
    relayUrl?: string;
  };
  presets: BatchExportPreset[];
  activePresetId: string | null;
  galleryMeta: GalleryMetadataMap;
  updatedAt: number;
}

// Keep opaque session bearer token purely in JS memory.
let inMemoryToken: string | null = null;
let inMemoryUser: LocalAccountUser | null = null;

export function getInMemoryAccountState(): { token: string | null; user: LocalAccountUser | null } {
  return { token: inMemoryToken, user: inMemoryUser };
}

function clearInMemoryAccountState() {
  inMemoryToken = null;
  inMemoryUser = null;
}

function authHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = token ?? inMemoryToken;
  if (t) headers.Authorization = `Bearer ${t}`;
  return headers;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = await res.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function collectLocalProfileSnapshot(): Omit<LocalProfileSnapshot, 'updatedAt'> {
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  const settings = {
    themeConfig: readStudioThemeConfig(storage),
    sidebarCollapsed: readSidebarCollapsedPreference(storage),
    showCapturePreviews: readCaptureShowPreviewsPreference(storage),
    imageGenUiMode: readImageGenUiMode(storage),
    relayUrl: readCaptureRelayUrlPreference(storage),
  };
  const presets = loadBatchExportPresets();
  const activePresetId = loadActiveExportPresetId();
  const galleryMeta = loadGalleryMetadataMap(storage);

  return {
    settings,
    presets,
    activePresetId,
    galleryMeta,
  };
}

export function applyProfileSnapshotToLocal(
  snapshot: Partial<LocalProfileSnapshot>,
  callbacks?: {
    onApplyTheme?: (config: StudioThemeConfig) => void;
    onApplySidebarCollapsed?: (collapsed: boolean) => void;
    onApplyCapturePreviews?: (show: boolean) => void;
    onApplyRelayUrl?: (url: string) => void;
  }
): { presetCount: number; galleryCount: number } {
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  const settings = snapshot.settings || {};

  if (settings.themeConfig) {
    const nextTheme = sanitizeStudioThemeConfig(settings.themeConfig);
    if (storage) writeStudioThemeConfig(storage, nextTheme);
    callbacks?.onApplyTheme?.(nextTheme);
  } else if (storage && callbacks?.onApplyTheme) {
    const fallback = readStudioThemeConfig(storage) || DEFAULT_STUDIO_THEME_CONFIG;
    callbacks.onApplyTheme(fallback);
  }

  if (typeof settings.sidebarCollapsed === 'boolean') {
    if (storage) writeSidebarCollapsedPreference(storage, settings.sidebarCollapsed);
    callbacks?.onApplySidebarCollapsed?.(settings.sidebarCollapsed);
  }

  if (typeof settings.showCapturePreviews === 'boolean') {
    if (storage) writeCaptureShowPreviewsPreference(storage, settings.showCapturePreviews);
    callbacks?.onApplyCapturePreviews?.(settings.showCapturePreviews);
  }

  if (settings.imageGenUiMode === 'simple' || settings.imageGenUiMode === 'pro') {
    if (storage) writeImageGenUiMode(storage, settings.imageGenUiMode);
  }

  if (typeof settings.relayUrl === 'string') {
    if (storage) writeCaptureRelayUrlPreference(storage, settings.relayUrl);
    callbacks?.onApplyRelayUrl?.(settings.relayUrl);
  }

  const incomingPresets = Array.isArray(snapshot.presets) ? snapshot.presets : [];
  const nextPresets =
    incomingPresets.length > 0
      ? incomingPresets.map((p, idx) => sanitizeBatchExportPreset(p, `preset-sync-${idx + 1}`))
      : DEFAULT_EXPORT_PRESETS.map((p) => ({ ...p, resize: { ...p.resize } }));

  const nextActiveId =
    snapshot.activePresetId && nextPresets.some((p) => p.id === snapshot.activePresetId)
      ? snapshot.activePresetId
      : null;

  if (storage) {
    try {
      storage.setItem(BATCH_EXPORT_PRESETS_STORAGE_KEY, JSON.stringify(nextPresets));
      if (nextActiveId) {
        storage.setItem(ACTIVE_EXPORT_PRESET_STORAGE_KEY, nextActiveId);
      } else {
        storage.removeItem(ACTIVE_EXPORT_PRESET_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    const activePreset = nextActiveId
      ? nextPresets.find((p) => p.id === nextActiveId) || null
      : null;
    window.dispatchEvent(
      new CustomEvent<BatchExportPresetsEventDetail>(BATCH_EXPORT_PRESETS_EVENT, {
        detail: { presets: nextPresets, activePreset },
      })
    );
  }

  const incomingMeta =
    snapshot.galleryMeta && typeof snapshot.galleryMeta === 'object' && !Array.isArray(snapshot.galleryMeta)
      ? (snapshot.galleryMeta as GalleryMetadataMap)
      : {};
  const galleryCount = Object.keys(incomingMeta).length;

  if (storage && galleryCount > 0) {
    try {
      storage.setItem(GALLERY_META_STORAGE_KEY, JSON.stringify(incomingMeta));
    } catch {
      // ignore storage errors
    }
  }

  return {
    presetCount: nextPresets.length,
    galleryCount,
  };
}

export async function registerLocalAccount(input: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ user: LocalAccountUser; token: string }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Could not create account.'));
  }
  const user = data.user as LocalAccountUser;
  const token = String(data.token || '');
  inMemoryUser = user;
  inMemoryToken = token;
  return { user, token };
}

export async function loginLocalAccount(input: {
  username: string;
  password: string;
}): Promise<{ user: LocalAccountUser; token: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Invalid username or password.'));
  }
  const user = data.user as LocalAccountUser;
  const token = String(data.token || '');
  inMemoryUser = user;
  inMemoryToken = token;
  return { user, token };
}

export async function logoutLocalAccount(): Promise<void> {
  const token = inMemoryToken;
  clearInMemoryAccountState();
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(token),
    });
  } catch {
    // Best effort server revocation
  }
}

export async function fetchCurrentLocalSession(): Promise<{
  user: LocalAccountUser;
  updatedAt: number;
} | null> {
  if (!inMemoryToken) return null;
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers: authHeaders(inMemoryToken),
    });
    if (!res.ok) {
      clearInMemoryAccountState();
      return null;
    }
    const data = await parseJsonSafe(res);
    const user = data.user as LocalAccountUser;
    inMemoryUser = user;
    return { user, updatedAt: Number(data.updatedAt) || 0 };
  } catch {
    return null;
  }
}

export async function pushLocalProfileToSqlite(): Promise<{ updatedAt: number }> {
  if (!inMemoryToken) {
    throw new Error('Sign in first to save your profile.');
  }
  const payload = collectLocalProfileSnapshot();
  const res = await fetch('/api/profile/sync', {
    method: 'PUT',
    headers: authHeaders(inMemoryToken),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Could not save profile.'));
  }
  return { updatedAt: Number(data.updatedAt) || Date.now() };
}

export async function pullLocalProfileFromSqlite(): Promise<LocalProfileSnapshot> {
  if (!inMemoryToken) {
    throw new Error('Sign in first to load your saved profile.');
  }
  const res = await fetch('/api/profile/sync', {
    method: 'GET',
    headers: authHeaders(inMemoryToken),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Could not load saved profile.'));
  }
  return data.profile as LocalProfileSnapshot;
}
