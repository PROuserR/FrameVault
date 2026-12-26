/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Browser client for FrameVault's optional local SQLite account & profile sync layer.
 * Uses HttpOnly session cookies (plus in-memory bearer fallback) so sessions survive
 * page reloads without storing raw tokens in localStorage or sessionStorage.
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
  replaceGalleryMetadataCache,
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
import {
  getCachedSqliteSetting,
  saveGalleryMetaEntriesToSqlite,
  saveWorkspaceSettingsBatchToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';

export const LOCAL_PROFILE_APPLIED_EVENT = 'fv:local-profile-applied';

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

export type LocalAccountSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface LocalAccountStoreSnapshot {
  user: LocalAccountUser | null;
  updatedAt: number;
  syncStatus: LocalAccountSyncStatus;
  lastError: string | null;
}

let inMemoryToken: string | null = null;
let inMemoryUser: LocalAccountUser | null = null;
let inMemoryUpdatedAt = 0;
let inMemorySyncStatus: LocalAccountSyncStatus = 'idle';
let inMemoryLastError: string | null = null;

let cachedSnapshot: LocalAccountStoreSnapshot = {
  user: null,
  updatedAt: 0,
  syncStatus: 'idle',
  lastError: null,
};

const accountListeners = new Set<(snapshot: LocalAccountStoreSnapshot) => void>();
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let autoSyncMaxTimer: ReturnType<typeof setTimeout> | null = null;
let suppressAutoSyncUntil = 0;

function emitAccountSnapshot() {
  cachedSnapshot = {
    user: inMemoryUser,
    updatedAt: inMemoryUpdatedAt,
    syncStatus: inMemorySyncStatus,
    lastError: inMemoryLastError,
  };
  for (const listener of accountListeners) {
    try {
      listener(cachedSnapshot);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getLocalAccountSnapshot(): LocalAccountStoreSnapshot {
  return cachedSnapshot;
}

export function subscribeLocalAccountState(
  listener: (snapshot: LocalAccountStoreSnapshot) => void
): () => void {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}

export function getInMemoryAccountState(): { token: string | null; user: LocalAccountUser | null } {
  return { token: inMemoryToken, user: inMemoryUser };
}

function clearPendingAutoSyncTimers() {
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (autoSyncMaxTimer) {
    clearTimeout(autoSyncMaxTimer);
    autoSyncMaxTimer = null;
  }
}

function clearInMemoryAccountState() {
  clearPendingAutoSyncTimers();
  inMemoryToken = null;
  inMemoryUser = null;
  inMemoryUpdatedAt = 0;
  inMemorySyncStatus = 'idle';
  inMemoryLastError = null;
  emitAccountSnapshot();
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
  const cachedTheme = getCachedSqliteSetting<StudioThemeConfig>(SQLITE_KV_KEYS.themeConfig);
  const cachedSidebar = getCachedSqliteSetting<boolean>(SQLITE_KV_KEYS.sidebarCollapsed);
  const cachedPreviews = getCachedSqliteSetting<boolean>(SQLITE_KV_KEYS.showCapturePreviews);
  const cachedUiMode = getCachedSqliteSetting<ImageGenUiMode>(SQLITE_KV_KEYS.imageGenUiMode);
  const cachedRelay = getCachedSqliteSetting<string>(SQLITE_KV_KEYS.relayUrl);

  const settings = {
    themeConfig: cachedTheme ? sanitizeStudioThemeConfig(cachedTheme) : readStudioThemeConfig(storage),
    sidebarCollapsed:
      typeof cachedSidebar === 'boolean' ? cachedSidebar : readSidebarCollapsedPreference(storage),
    showCapturePreviews:
      typeof cachedPreviews === 'boolean'
        ? cachedPreviews
        : readCaptureShowPreviewsPreference(storage),
    imageGenUiMode:
      cachedUiMode === 'simple' || cachedUiMode === 'pro'
        ? cachedUiMode
        : readImageGenUiMode(storage),
    relayUrl:
      typeof cachedRelay === 'string' ? cachedRelay : readCaptureRelayUrlPreference(storage),
  };
  const presets = loadBatchExportPresets();
  const activePresetId = loadActiveExportPresetId();
  const liveMeta = loadGalleryMetadataMap(null);
  const fallbackMeta = storage ? loadGalleryMetadataMap(storage) : {};
  const galleryMeta =
    Object.keys(liveMeta).length > 0 ? liveMeta : fallbackMeta;

  return {
    settings,
    presets,
    activePresetId,
    galleryMeta,
  };
}

export interface AppliedLocalProfileDetail {
  themeConfig?: StudioThemeConfig;
  sidebarCollapsed?: boolean;
  showCapturePreviews?: boolean;
  imageGenUiMode?: ImageGenUiMode;
  relayUrl?: string;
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
  suppressAutoSyncUntil = Date.now() + 650;
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  const settings = snapshot.settings || {};
  const appliedDetail: AppliedLocalProfileDetail = {};
  const sqliteBatch: Record<string, unknown> = {};

  if (settings.themeConfig) {
    const nextTheme = sanitizeStudioThemeConfig(settings.themeConfig);
    if (storage) writeStudioThemeConfig(storage, nextTheme);
    sqliteBatch[SQLITE_KV_KEYS.themeConfig] = nextTheme;
    appliedDetail.themeConfig = nextTheme;
    callbacks?.onApplyTheme?.(nextTheme);
  } else if (storage && callbacks?.onApplyTheme) {
    const fallback = readStudioThemeConfig(storage) || DEFAULT_STUDIO_THEME_CONFIG;
    appliedDetail.themeConfig = fallback;
    callbacks.onApplyTheme(fallback);
  }

  if (typeof settings.sidebarCollapsed === 'boolean') {
    if (storage) writeSidebarCollapsedPreference(storage, settings.sidebarCollapsed);
    sqliteBatch[SQLITE_KV_KEYS.sidebarCollapsed] = settings.sidebarCollapsed;
    appliedDetail.sidebarCollapsed = settings.sidebarCollapsed;
    callbacks?.onApplySidebarCollapsed?.(settings.sidebarCollapsed);
  }

  if (typeof settings.showCapturePreviews === 'boolean') {
    if (storage) writeCaptureShowPreviewsPreference(storage, settings.showCapturePreviews);
    sqliteBatch[SQLITE_KV_KEYS.showCapturePreviews] = settings.showCapturePreviews;
    appliedDetail.showCapturePreviews = settings.showCapturePreviews;
    callbacks?.onApplyCapturePreviews?.(settings.showCapturePreviews);
  }

  if (settings.imageGenUiMode === 'simple' || settings.imageGenUiMode === 'pro') {
    if (storage) writeImageGenUiMode(storage, settings.imageGenUiMode);
    sqliteBatch[SQLITE_KV_KEYS.imageGenUiMode] = settings.imageGenUiMode;
    appliedDetail.imageGenUiMode = settings.imageGenUiMode;
  }

  if (typeof settings.relayUrl === 'string') {
    if (storage) writeCaptureRelayUrlPreference(storage, settings.relayUrl);
    sqliteBatch[SQLITE_KV_KEYS.relayUrl] = settings.relayUrl;
    appliedDetail.relayUrl = settings.relayUrl;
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

  sqliteBatch[SQLITE_KV_KEYS.batchExportPresets] = nextPresets;
  sqliteBatch[SQLITE_KV_KEYS.activeExportPresetId] = nextActiveId || '';
  saveWorkspaceSettingsBatchToSqlite(sqliteBatch, 0);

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
  replaceGalleryMetadataCache(incomingMeta);

  if (galleryCount > 0) {
    const sqliteEntries = Object.entries(incomingMeta).map(([metaKey, val]) => {
      const scope = metaKey.includes('::') ? metaKey.split('::')[0] : 'local';
      return {
        metaKey,
        scope,
        ...(typeof val.starred === 'boolean' ? { starred: val.starred } : {}),
        ...(typeof val.rating === 'number' ? { rating: val.rating } : {}),
        ...(Array.isArray(val.tags) ? { tags: val.tags } : {}),
        updatedAt: val.updatedAt || Date.now(),
      };
    });
    saveGalleryMetaEntriesToSqlite(sqliteEntries);
  }

  if (storage) {
    try {
      if (galleryCount > 0) {
        storage.setItem(GALLERY_META_STORAGE_KEY, JSON.stringify(incomingMeta));
      } else {
        storage.removeItem(GALLERY_META_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent<AppliedLocalProfileDetail>(LOCAL_PROFILE_APPLIED_EVENT, {
        detail: appliedDetail,
      })
    );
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
    credentials: 'same-origin',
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
  inMemorySyncStatus = 'idle';
  inMemoryLastError = null;
  emitAccountSnapshot();
  return { user, token };
}

export async function loginLocalAccount(input: {
  username: string;
  password: string;
}): Promise<{ user: LocalAccountUser; token: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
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
  inMemorySyncStatus = 'idle';
  inMemoryLastError = null;
  emitAccountSnapshot();
  return { user, token };
}

export async function logoutLocalAccount(): Promise<void> {
  const token = inMemoryToken;
  clearInMemoryAccountState();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders(token),
    });
  } catch {
    // Best effort server revocation
  }
}

let sessionFetchInFlight: Promise<{
  user: LocalAccountUser;
  updatedAt: number;
} | null> | null = null;

export async function fetchCurrentLocalSession(): Promise<{
  user: LocalAccountUser;
  updatedAt: number;
} | null> {
  if (sessionFetchInFlight) {
    return sessionFetchInFlight;
  }

  sessionFetchInFlight = (async () => {
    try {
      const res = await fetch('/api/auth/me?optional=1', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: authHeaders(inMemoryToken),
      });
      if (!res.ok) {
        if (res.status === 401 && inMemoryUser) {
          clearInMemoryAccountState();
        }
        return null;
      }
      const data = await parseJsonSafe(res);
      const user = (data.user as LocalAccountUser | null | undefined) ?? null;
      if (!user || data.authenticated === false) {
        if (inMemoryUser) {
          clearInMemoryAccountState();
        }
        return null;
      }
      const updatedAt = Number(data.updatedAt) || 0;
      inMemoryUser = user;
      inMemoryUpdatedAt = updatedAt;
      if (inMemorySyncStatus === 'idle' && updatedAt > 0) {
        inMemorySyncStatus = 'synced';
      }
      inMemoryLastError = null;
      emitAccountSnapshot();
      return { user, updatedAt };
    } catch {
      return null;
    } finally {
      sessionFetchInFlight = null;
    }
  })();

  return sessionFetchInFlight;
}

export async function pushLocalProfileToSqlite(): Promise<{ updatedAt: number }> {
  if (!inMemoryUser && !inMemoryToken) {
    throw new Error('Sign in first to save your profile.');
  }
  clearPendingAutoSyncTimers();
  inMemorySyncStatus = 'syncing';
  inMemoryLastError = null;
  emitAccountSnapshot();

  try {
    const payload = collectLocalProfileSnapshot();
    const res = await fetch('/api/profile/sync', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: authHeaders(inMemoryToken),
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(String(data.error || 'Could not save profile.'));
    }
    const updatedAt = Number(data.updatedAt) || Date.now();
    inMemoryUpdatedAt = updatedAt;
    inMemorySyncStatus = 'synced';
    inMemoryLastError = null;
    emitAccountSnapshot();
    return { updatedAt };
  } catch (err) {
    inMemorySyncStatus = 'error';
    inMemoryLastError = err instanceof Error ? err.message : 'Could not save profile.';
    emitAccountSnapshot();
    throw err;
  }
}

export async function pullLocalProfileFromSqlite(): Promise<LocalProfileSnapshot> {
  if (!inMemoryUser && !inMemoryToken) {
    throw new Error('Sign in first to load your saved profile.');
  }
  const res = await fetch('/api/profile/sync', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: authHeaders(inMemoryToken),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(String(data.error || 'Could not load saved profile.'));
  }
  const profile = data.profile as LocalProfileSnapshot;
  inMemoryUpdatedAt = profile.updatedAt || inMemoryUpdatedAt;
  if (profile.updatedAt > 0) {
    inMemorySyncStatus = 'synced';
  }
  inMemoryLastError = null;
  emitAccountSnapshot();
  return profile;
}

export function scheduleAutoProfileSync(delayMs = 700, maxWaitMs = 2500): void {
  if (typeof window === 'undefined') return;
  if (!inMemoryUser && !inMemoryToken) return;
  if (Date.now() < suppressAutoSyncUntil) return;

  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
  }

  const runSync = () => {
    clearPendingAutoSyncTimers();
    if (!inMemoryUser && !inMemoryToken) return;
    void pushLocalProfileToSqlite().catch(() => {
      // error status reflected in store snapshot
    });
  };

  autoSyncTimer = setTimeout(runSync, delayMs);
  if (!autoSyncMaxTimer && maxWaitMs > delayMs) {
    autoSyncMaxTimer = setTimeout(runSync, maxWaitMs);
  }
}

function hasSavedProfileContent(profile: Partial<LocalProfileSnapshot>): boolean {
  const s = profile.settings || {};
  const hasSettings =
    Boolean(s.themeConfig) ||
    typeof s.sidebarCollapsed === 'boolean' ||
    typeof s.showCapturePreviews === 'boolean' ||
    typeof s.relayUrl === 'string' ||
    Boolean(s.imageGenUiMode);
  const hasPresets = Array.isArray(profile.presets) && profile.presets.length > 0;
  const hasMeta =
    profile.galleryMeta &&
    typeof profile.galleryMeta === 'object' &&
    Object.keys(profile.galleryMeta).length > 0;
  return Boolean(profile.updatedAt && profile.updatedAt > 0) || hasSettings || hasPresets || Boolean(hasMeta);
}

export async function loginAndHydrateLocalAccount(
  input: { username: string; password: string },
  callbacks?: Parameters<typeof applyProfileSnapshotToLocal>[1]
): Promise<{
  user: LocalAccountUser;
  action: 'hydrated' | 'initialized';
  presetCount: number;
  galleryCount: number;
  updatedAt: number;
}> {
  const { user } = await loginLocalAccount(input);
  const profile = await pullLocalProfileFromSqlite();
  if (hasSavedProfileContent(profile)) {
    const stats = applyProfileSnapshotToLocal(profile, callbacks);
    inMemoryUpdatedAt = profile.updatedAt || Date.now();
    inMemorySyncStatus = 'synced';
    emitAccountSnapshot();
    return {
      user,
      action: 'hydrated',
      presetCount: stats.presetCount,
      galleryCount: stats.galleryCount,
      updatedAt: inMemoryUpdatedAt,
    };
  }
  const saved = await pushLocalProfileToSqlite();
  const snapshot = collectLocalProfileSnapshot();
  return {
    user,
    action: 'initialized',
    presetCount: snapshot.presets.length,
    galleryCount: Object.keys(snapshot.galleryMeta).length,
    updatedAt: saved.updatedAt,
  };
}

export async function registerAndInitializeLocalAccount(input: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ user: LocalAccountUser; updatedAt: number }> {
  const { user } = await registerLocalAccount(input);
  const saved = await pushLocalProfileToSqlite();
  return { user, updatedAt: saved.updatedAt };
}

