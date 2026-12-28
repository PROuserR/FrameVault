/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Browser client for FrameVault's local SQLite workspace database (`/api/storage/*`).
 * Keeps an in-memory cache synced with SQLite and flushes pending changes automatically
 * on `pagehide`, `beforeunload`, and `visibilitychange` so session termination never drops edits.
 */

import { getSharedQueryClient, queryKeys } from '@/utils/core/queryClient';
import {
  SqliteWriteCoalescer,
  type CoalescedGalleryMetaEntry,
  type SqliteWriteMetricsSnapshot,
} from '@/utils/core/sqliteWriteBatcher';

export interface VirtualAlbum {
  id: string;
  name: string;
  description: string;
  color: string;
  itemCount: number;
  metaKeys: string[];
  createdAt: number;
  updatedAt: number;
}

export interface VirtualAlbumItemInput {
  metaKey: string;
  scope: string;
  filename: string;
  relativePath: string;
  sizeBytes?: number;
  mediaKind?: 'image' | 'video' | 'audio';
}

export interface SqliteGalleryMetaEntry {
  starred?: boolean;
  rating?: number;
  tags?: string[];
  updatedAt: number;
}

export interface SqliteWorkspaceState {
  settings: Record<string, unknown>;
  galleryMeta: Record<string, SqliteGalleryMetaEntry>;
  albums: VirtualAlbum[];
}

const pendingSettingsSnapshot = new Map<string, unknown>();
let cachedSettingsMap: Record<string, unknown> = {};
let workspaceStateInFlight: Promise<SqliteWorkspaceState | null> | null = null;
let hasRegisteredUnloadFlush = false;

function sendSettingsBatch(settings: Record<string, unknown>, keepalive = false): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return;
  const entries = Object.entries(settings);
  if (entries.length === 0) return;

  const jsonBody = JSON.stringify({ settings });
  // keepalive requests are limited to ~64 KB by browsers; split larger payloads cleanly
  if (keepalive && jsonBody.length > 56_000 && entries.length > 1) {
    for (const [k, v] of entries) {
      sendSettingsBatch({ [k]: v }, true);
    }
    return;
  }

  if (
    keepalive &&
    jsonBody.length <= 58_000 &&
    typeof navigator !== 'undefined' &&
    typeof navigator.sendBeacon === 'function'
  ) {
    try {
      const blob = new Blob([jsonBody], { type: 'application/json' });
      if (navigator.sendBeacon('/api/storage/state', blob)) {
        return;
      }
    } catch {
      // fall through to fetch keepalive
    }
  }

  const effectiveKeepalive = keepalive && jsonBody.length <= 58_000;

  void fetch('/api/storage/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: jsonBody,
    ...(effectiveKeepalive ? { keepalive: true } : {}),
  }).catch(() => {});
}

function sendGalleryMetaBatch(entries: CoalescedGalleryMetaEntry[], keepalive = false): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return;
  }

  const jsonBody = JSON.stringify({ entries });
  const effectiveKeepalive = keepalive && jsonBody.length <= 58_000;

  if (
    keepalive &&
    jsonBody.length <= 58_000 &&
    typeof navigator !== 'undefined' &&
    typeof navigator.sendBeacon === 'function'
  ) {
    try {
      const blob = new Blob([jsonBody], { type: 'application/json' });
      if (navigator.sendBeacon('/api/storage/gallery-meta', blob)) {
        return;
      }
    } catch {
      // fall through to fetch
    }
  }

  void fetch('/api/storage/gallery-meta', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: jsonBody,
    ...(effectiveKeepalive ? { keepalive: true } : {}),
  }).catch(() => {});
}

type SqliteMetricsListener = (metrics: SqliteWriteMetricsSnapshot) => void;
const sqliteMetricsListeners = new Set<SqliteMetricsListener>();

export function subscribeSqliteWriteMetrics(listener: SqliteMetricsListener): () => void {
  sqliteMetricsListeners.add(listener);
  return () => {
    sqliteMetricsListeners.delete(listener);
  };
}

const sqliteWriteCoalescer = new SqliteWriteCoalescer({
  commitSettings: (batch, keepalive) => {
    for (const key of Object.keys(batch)) {
      pendingSettingsSnapshot.delete(key);
    }
    sendSettingsBatch(batch, keepalive);
  },
  commitGalleryMeta: (entries, keepalive) => {
    sendGalleryMetaBatch(entries, keepalive);
  },
  onMetricsChange: (metrics) => {
    for (const listener of sqliteMetricsListeners) {
      try {
        listener(metrics);
      } catch {
        // ignore subscriber errors
      }
    }
  },
});

export function getCachedSqliteSetting<T = unknown>(key: string): T | undefined {
  if (pendingSettingsSnapshot.has(key)) {
    return pendingSettingsSnapshot.get(key) as T;
  }
  if (Object.prototype.hasOwnProperty.call(cachedSettingsMap, key)) {
    return cachedSettingsMap[key] as T;
  }
  return undefined;
}

export function flushWorkspaceSettingsToSqlite(): void {
  sqliteWriteCoalescer.flushAll(true);
}

export function getSqliteWriteMetrics() {
  return sqliteWriteCoalescer.getMetrics();
}

function ensureUnloadFlushRegistered(): void {
  if (
    hasRegisteredUnloadFlush ||
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function'
  ) {
    return;
  }
  hasRegisteredUnloadFlush = true;

  window.addEventListener('pagehide', flushWorkspaceSettingsToSqlite);
  window.addEventListener('beforeunload', flushWorkspaceSettingsToSqlite);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushWorkspaceSettingsToSqlite();
      }
    });
  }
}

function patchQueryClientWorkspaceSettings(
  updates?: Record<string, unknown>,
  deleteKeys?: string[]
): void {
  const sharedClient = getSharedQueryClient();
  if (!sharedClient) return;
  sharedClient.setQueryData<SqliteWorkspaceState | null>(queryKeys.workspaceState, (prev) => {
    const base: SqliteWorkspaceState = prev
      ? {
          settings: { ...prev.settings },
          galleryMeta: { ...prev.galleryMeta },
          albums: [...prev.albums],
        }
      : {
          settings: { ...cachedSettingsMap },
          galleryMeta: {},
          albums: [],
        };
    if (updates) {
      for (const [k, v] of Object.entries(updates)) {
        base.settings[k] = v;
      }
    }
    if (deleteKeys) {
      for (const k of deleteKeys) {
        delete base.settings[k];
      }
    }
    return base;
  });
}

export async function fetchWorkspaceStateFromSqlite(
  options?: { forceFresh?: boolean }
): Promise<SqliteWorkspaceState | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  ensureUnloadFlushRegistered();

  const run = async (): Promise<SqliteWorkspaceState | null> => {
    try {
      const res = await fetch('/api/storage/state', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      const fetchedSettings =
        data?.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
          ? { ...(data.settings as Record<string, unknown>) }
          : {};
      // Preserve any locally queued but not-yet-flushed writes so GET cannot clobber recent edits
      for (const [k, v] of pendingSettingsSnapshot.entries()) {
        fetchedSettings[k] = v;
      }
      cachedSettingsMap = { ...fetchedSettings };
      sqliteWriteCoalescer.seedCommittedSettings(
        data?.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
          ? (data.settings as Record<string, unknown>)
          : {}
      );
      return {
        settings: fetchedSettings,
        galleryMeta:
          data?.galleryMeta &&
          typeof data.galleryMeta === 'object' &&
          !Array.isArray(data.galleryMeta)
            ? (data.galleryMeta as Record<string, SqliteGalleryMetaEntry>)
            : {},
        albums: Array.isArray(data?.albums) ? (data.albums as VirtualAlbum[]) : [],
      };
    } catch {
      return null;
    } finally {
      workspaceStateInFlight = null;
    }
  };

  const sharedClient = getSharedQueryClient();
  if (sharedClient) {
    try {
      return await sharedClient.fetchQuery({
        queryKey: queryKeys.workspaceState,
        queryFn: run,
        staleTime: options?.forceFresh ? 0 : 30_000,
      });
    } catch {
      return null;
    }
  }

  if (workspaceStateInFlight && !options?.forceFresh) {
    return workspaceStateInFlight;
  }
  workspaceStateInFlight = run();
  return workspaceStateInFlight;
}

export function saveWorkspaceSettingToSqlite(
  key: string,
  value: unknown,
  delayMs = 150,
  maxWaitMs = 900
): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return;
  ensureUnloadFlushRegistered();

  cachedSettingsMap[key] = value;
  patchQueryClientWorkspaceSettings({ [key]: value });
  const result = sqliteWriteCoalescer.enqueueSetting(key, value, delayMs, maxWaitMs);
  if (result.queued) {
    pendingSettingsSnapshot.set(key, value);
  }
}

export function saveWorkspaceSettingsBatchToSqlite(
  entries: Record<string, unknown>,
  delayMs = 120
): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return;
  ensureUnloadFlushRegistered();

  patchQueryClientWorkspaceSettings(entries);
  for (const [k, v] of Object.entries(entries)) {
    cachedSettingsMap[k] = v;
    const result = sqliteWriteCoalescer.enqueueSetting(k, v, delayMs, 850);
    if (result.queued) {
      pendingSettingsSnapshot.set(k, v);
    }
  }
}

export function deleteWorkspaceSettingsFromSqlite(keys: string[]): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || keys.length === 0) return;
  ensureUnloadFlushRegistered();

  for (const key of keys) {
    pendingSettingsSnapshot.delete(key);
    delete cachedSettingsMap[key];
  }
  sqliteWriteCoalescer.clearSettingKeys(keys);
  patchQueryClientWorkspaceSettings(undefined, keys);

  const jsonBody = JSON.stringify({ keys });
  void fetch('/api/storage/state', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: jsonBody,
    ...(jsonBody.length <= 58_000 ? { keepalive: true } : {}),
  }).catch(() => {});
}

export async function fetchGalleryMetaFromSqlite(
  scope?: string
): Promise<Record<string, SqliteGalleryMetaEntry> | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;

  const run = async (): Promise<Record<string, SqliteGalleryMetaEntry> | null> => {
    try {
      const query = scope ? `?scope=${encodeURIComponent(scope)}` : '';
      const res = await fetch(`/api/storage/gallery-meta${query}`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.galleryMeta && typeof data.galleryMeta === 'object'
        ? (data.galleryMeta as Record<string, SqliteGalleryMetaEntry>)
        : {};
    } catch {
      return null;
    }
  };

  const sharedClient = getSharedQueryClient();
  if (sharedClient) {
    try {
      return await sharedClient.fetchQuery({
        queryKey: queryKeys.galleryMeta(scope),
        queryFn: run,
        staleTime: 20_000,
      });
    } catch {
      return null;
    }
  }

  return run();
}

export function saveGalleryMetaEntriesToSqlite(
  entries: Array<{
    metaKey: string;
    scope: string;
    starred?: boolean;
    rating?: number;
    tags?: string[];
    updatedAt?: number;
  }>
): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return;
  }
  ensureUnloadFlushRegistered();

  // Optimistically merge into TanStack Query cache to prevent redundant GET refetches on rapid edits
  const sharedClient = getSharedQueryClient();
  if (sharedClient) {
    const scopes = new Set<string | undefined>([undefined, ...entries.map((e) => e.scope)]);
    scopes.forEach((s) => {
      sharedClient.setQueryData<Record<string, SqliteGalleryMetaEntry>>(
        queryKeys.galleryMeta(s),
        (prev) => {
          if (!prev) return prev;
          const next = { ...prev };
          for (const entry of entries) {
            if (s && entry.scope !== s) continue;
            const cur = next[entry.metaKey] || { updatedAt: entry.updatedAt ?? Date.now() };
            next[entry.metaKey] = {
              ...cur,
              ...(Object.prototype.hasOwnProperty.call(entry, 'starred')
                ? { starred: entry.starred }
                : {}),
              ...(Object.prototype.hasOwnProperty.call(entry, 'rating')
                ? { rating: entry.rating }
                : {}),
              ...(Object.prototype.hasOwnProperty.call(entry, 'tags')
                ? { tags: entry.tags }
                : {}),
              updatedAt: entry.updatedAt ?? Date.now(),
            };
          }
          return next;
        }
      );
    });
  }

  sqliteWriteCoalescer.enqueueGalleryMeta(entries, 140, 700);
}

export async function listVirtualAlbums(): Promise<VirtualAlbum[]> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return [];

  const run = async (): Promise<VirtualAlbum[]> => {
    const res = await fetch('/api/storage/albums', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.albums) ? (data.albums as VirtualAlbum[]) : [];
  };

  const sharedClient = getSharedQueryClient();
  if (sharedClient) {
    try {
      return await sharedClient.fetchQuery({
        queryKey: queryKeys.virtualAlbums,
        queryFn: run,
        staleTime: 30_000,
      });
    } catch {
      return [];
    }
  }

  return run();
}

export async function createVirtualAlbum(input: {
  name: string;
  description?: string;
  color?: string;
}): Promise<VirtualAlbum> {
  const res = await fetch('/api/storage/albums', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.album) {
    throw new Error(String(data?.error || 'Could not create album.'));
  }
  return data.album as VirtualAlbum;
}

export async function updateVirtualAlbum(
  albumId: string,
  input: { name?: string; description?: string; color?: string }
): Promise<VirtualAlbum> {
  const res = await fetch(`/api/storage/albums/${encodeURIComponent(albumId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.album) {
    throw new Error(String(data?.error || 'Could not update album.'));
  }
  return data.album as VirtualAlbum;
}

export async function deleteVirtualAlbum(albumId: string): Promise<boolean> {
  const res = await fetch(`/api/storage/albums/${encodeURIComponent(albumId)}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function addItemsToVirtualAlbum(
  albumId: string,
  items: VirtualAlbumItemInput[]
): Promise<VirtualAlbum> {
  const res = await fetch(`/api/storage/albums/${encodeURIComponent(albumId)}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.album) {
    throw new Error(String(data?.error || 'Could not add items to album.'));
  }
  return data.album as VirtualAlbum;
}

export async function removeItemsFromVirtualAlbum(
  albumId: string,
  metaKeys: string[]
): Promise<VirtualAlbum> {
  const res = await fetch(`/api/storage/albums/${encodeURIComponent(albumId)}/items`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metaKeys }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.album) {
    throw new Error(String(data?.error || 'Could not remove items from album.'));
  }
  return data.album as VirtualAlbum;
}

export interface WorkspaceStorageStats {
  dbPath: string;
  dbSizeBytes: number;
  settingsCount: number;
  galleryMetaCount: number;
  albumsCount: number;
  albumItemsCount: number;
  taggedCount: number;
  starredCount: number;
  galleryCacheFiles: number;
  galleryCacheBytes: number;
  pixelBlastDecksCount: number;
  pixelBlastCardsCount: number;
  pixelBlastCacheBytes: number;
  studioAssetsCount: number;
  studioAssetsBytes: number;
}

export interface WorkspaceBackupRestoreResult {
  mode: 'merge' | 'replace';
  restoredSettings: number;
  restoredMeta: number;
  restoredAlbums: number;
  restoredAlbumItems: number;
  restoredPixelBlastDecks: number;
  restoredPixelBlastCards: number;
  skippedEntries: number;
}

export interface WorkspaceSearchResult {
  id: string;
  kind: 'album' | 'file' | 'tag';
  title: string;
  subtitle: string;
  scope: string;
  albumId?: string;
  tag?: string;
  metaKey?: string;
  queryText: string;
  itemCount?: number;
  color?: string;
}

export async function fetchSqliteStorageStats(): Promise<WorkspaceStorageStats | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/backup?format=stats', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.stats as WorkspaceStorageStats) || null;
  } catch {
    return null;
  }
}

export async function downloadSqliteBackupJson(): Promise<string> {
  const res = await fetch('/api/storage/backup', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Could not export SQLite backup.');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || `framevault-sqlite-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function restoreSqliteBackupJson(
  backup: unknown,
  mode: 'merge' | 'replace'
): Promise<{ result: WorkspaceBackupRestoreResult; stats: WorkspaceStorageStats }> {
  const res = await fetch('/api/storage/backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, backup }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.result) {
    throw new Error(String(data?.error || 'Could not restore SQLite backup.'));
  }
  // Reset write coalescer hashes & refresh cached SQLite settings after restore
  sqliteWriteCoalescer.resetAll();
  cachedSettingsMap = {};
  pendingSettingsSnapshot.clear();
  void fetchWorkspaceStateFromSqlite({ forceFresh: true });
  return {
    result: data.result as WorkspaceBackupRestoreResult,
    stats: data.stats as WorkspaceStorageStats,
  };
}

export async function searchWorkspaceSqlite(
  query: string,
  signal?: AbortSignal
): Promise<WorkspaceSearchResult[]> {
  const q = query.trim();
  if (!q || typeof fetch !== 'function' || typeof window === 'undefined') return [];
  const res = await fetch(`/api/storage/search?q=${encodeURIComponent(q)}&limit=18`, {
    cache: 'no-store',
    signal,
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.results) ? (data.results as WorkspaceSearchResult[]) : [];
}

export interface PixelBlastDeck {
  id: string;
  name: string;
  sortOrder: number;
  cardCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface SqlitePixelBlastCardMeta {
  id: string;
  deckId: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  filename: string;
  url: string;
  thumbnailUrl: string;
  width?: number;
  height?: number;
  sortOrder: number;
  createdAt: number;
}

export async function fetchPixelBlastDecksAndCardsFromSqlite(): Promise<{
  decks: PixelBlastDeck[];
  cards: SqlitePixelBlastCardMeta[];
} | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/pixel-blast-decks', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      decks: Array.isArray(data?.decks) ? (data.decks as PixelBlastDeck[]) : [],
      cards: Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : [],
    };
  } catch {
    return null;
  }
}

export async function createPixelBlastDeckInSqlite(
  name: string
): Promise<{ deck: PixelBlastDeck; decks: PixelBlastDeck[] }> {
  const res = await fetch('/api/storage/pixel-blast-decks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.deck) {
    throw new Error(String(data?.error || 'Could not create deck.'));
  }
  return {
    deck: data.deck as PixelBlastDeck,
    decks: Array.isArray(data?.decks) ? (data.decks as PixelBlastDeck[]) : [data.deck as PixelBlastDeck],
  };
}

export async function renamePixelBlastDeckInSqlite(
  id: string,
  name: string
): Promise<{ deck: PixelBlastDeck; decks: PixelBlastDeck[] }> {
  const res = await fetch('/api/storage/pixel-blast-decks', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.deck) {
    throw new Error(String(data?.error || 'Could not rename deck.'));
  }
  return {
    deck: data.deck as PixelBlastDeck,
    decks: Array.isArray(data?.decks) ? (data.decks as PixelBlastDeck[]) : [],
  };
}

export async function deletePixelBlastDeckInSqlite(id: string): Promise<{
  deleted: boolean;
  decks: PixelBlastDeck[];
  cards: SqlitePixelBlastCardMeta[];
}> {
  const res = await fetch(
    `/api/storage/pixel-blast-decks?id=${encodeURIComponent(id.trim())}`,
    { method: 'DELETE' }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(String(data?.error || 'Could not delete deck.'));
  }
  return {
    deleted: Boolean(data?.deleted),
    decks: Array.isArray(data?.decks) ? (data.decks as PixelBlastDeck[]) : [],
    cards: Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : [],
  };
}

export async function fetchPixelBlastCardsFromSqlite(
  deckId?: string
): Promise<SqlitePixelBlastCardMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const query = deckId ? `?deckId=${encodeURIComponent(deckId.trim())}` : '';
    const res = await fetch(`/api/storage/pixel-blast-cards${query}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : [];
  } catch {
    return null;
  }
}

export async function savePixelBlastCardFilesToSqlite(
  entries: Array<{
    id: string;
    deckId?: string;
    file: Blob;
    title: string;
    sourceLabel: string;
    sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
    filename: string;
    width?: number;
    height?: number;
  }>,
  deckId?: string
): Promise<SqlitePixelBlastCardMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return null;
  }
  try {
    const form = new FormData();
    if (deckId) form.append('deckId', deckId);
    const meta = entries.map((e) => ({
      id: e.id,
      ...(e.deckId || deckId ? { deckId: e.deckId || deckId } : {}),
      title: e.title,
      sourceLabel: e.sourceLabel,
      sourceKind: e.sourceKind,
      filename: e.filename,
      ...(typeof e.width === 'number' && e.width > 0 ? { width: e.width } : {}),
      ...(typeof e.height === 'number' && e.height > 0 ? { height: e.height } : {}),
    }));
    form.append('meta', JSON.stringify(meta));
    for (const e of entries) {
      form.append('files', e.file, e.filename);
    }
    const res = await fetch('/api/storage/pixel-blast-cards', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : null;
  } catch {
    return null;
  }
}

export async function savePixelBlastUrlCardToSqlite(input: {
  id: string;
  deckId?: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  filename: string;
  url: string;
  width?: number;
  height?: number;
}): Promise<SqlitePixelBlastCardMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/pixel-blast-cards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card: input }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : null;
  } catch {
    return null;
  }
}

export async function reorderPixelBlastCardsInSqlite(
  orderedIds: string[],
  deckId?: string
): Promise<SqlitePixelBlastCardMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/pixel-blast-cards', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds, ...(deckId ? { deckId } : {}) }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : null;
  } catch {
    return null;
  }
}

export async function movePixelBlastCardToDeckInSqlite(
  cardId: string,
  targetDeckId: string
): Promise<{ cards: SqlitePixelBlastCardMeta[]; decks: PixelBlastDeck[] } | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/pixel-blast-cards', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId, targetDeckId }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      cards: Array.isArray(data?.cards) ? (data.cards as SqlitePixelBlastCardMeta[]) : [],
      decks: Array.isArray(data?.decks) ? (data.decks as PixelBlastDeck[]) : [],
    };
  } catch {
    return null;
  }
}

export async function deletePixelBlastCardFromSqlite(id: string): Promise<boolean> {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || !id.trim()) return false;
  try {
    const res = await fetch(
      `/api/storage/pixel-blast-cards?id=${encodeURIComponent(id.trim())}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export interface SqliteGalleryFolderFileMeta {
  id: string;
  filename: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  lastModified?: number;
  hasBinary?: boolean;
  isThumbnail?: boolean;
  isInlineSafe: boolean;
  url: string;
}

export interface SqliteGalleryFolderFileListEntry extends SqliteGalleryFolderFileMeta {
  folderName: string;
  createdAt: number;
}

export interface SqliteGalleryFolderManifestEntry {
  id: string;
  filename: string;
  relativePath: string;
  mimeType?: string;
  width?: number;
  height?: number;
  lastModified?: number;
  originalSizeBytes?: number;
  isThumbnail?: boolean;
}

export interface GalleryFolderCacheStats {
  fileCount: number;
  totalBytes: number;
}

export interface GalleryFolderFilesRecoveryResult extends GalleryFolderCacheStats {
  folderName: string;
  files: SqliteGalleryFolderFileListEntry[];
}

export const GALLERY_CACHE_CHANGED_EVENT = 'fv:gallery-cache-changed';
export const GALLERY_CACHE_CLEARED_EVENT = 'fv:gallery-cache-cleared';

function notifyGalleryCacheChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(GALLERY_CACHE_CHANGED_EVENT));
  }
}

export async function fetchGalleryCacheStats(): Promise<GalleryFolderCacheStats | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/gallery-files', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      fileCount: Number(data?.fileCount || 0),
      totalBytes: Number(data?.totalBytes || 0),
    };
  } catch {
    return null;
  }
}

export async function fetchGalleryFolderFilesListFromSqlite(): Promise<GalleryFolderFilesRecoveryResult | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/gallery-files?list=1', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      fileCount: Number(data?.fileCount || 0),
      totalBytes: Number(data?.totalBytes || 0),
      folderName: typeof data?.folderName === 'string' ? data.folderName : '',
      files: Array.isArray(data?.files) ? (data.files as SqliteGalleryFolderFileListEntry[]) : [],
    };
  } catch {
    return null;
  }
}

export async function saveGalleryFolderManifestToSqlite(
  entries: SqliteGalleryFolderManifestEntry[],
  folderName: string,
  replaceExisting = true
): Promise<boolean> {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return false;
  }
  const CHUNK_SIZE = 400;
  try {
    for (let start = 0; start < entries.length; start += CHUNK_SIZE) {
      const chunk = entries.slice(start, start + CHUNK_SIZE);
      const body = JSON.stringify({
        action: 'manifest',
        folderName,
        replace: replaceExisting && start === 0,
        entries: chunk,
      });
      const res = await fetch('/api/storage/gallery-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        ...(body.length <= 58_000 ? { keepalive: true } : {}),
      });
      if (!res.ok) return false;
    }
    notifyGalleryCacheChanged();
    return true;
  } catch {
    return false;
  }
}

export async function saveGalleryFolderFilesToSqlite(
  entries: Array<{
    id: string;
    file: Blob;
    filename: string;
    relativePath: string;
    mimeType?: string;
    width?: number;
    height?: number;
    lastModified?: number;
    originalSizeBytes?: number;
    isThumbnail?: boolean;
  }>,
  folderName: string,
  replaceExisting = true
): Promise<SqliteGalleryFolderFileMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return null;
  }
  try {
    const form = new FormData();
    form.append('folderName', folderName);
    form.append('replace', replaceExisting ? 'true' : 'false');
    const meta = entries.map((e) => ({
      id: e.id,
      filename: e.filename,
      relativePath: e.relativePath,
      ...(e.mimeType ? { mimeType: e.mimeType } : {}),
      ...(typeof e.width === 'number' && e.width > 0 ? { width: Math.round(e.width) } : {}),
      ...(typeof e.height === 'number' && e.height > 0 ? { height: Math.round(e.height) } : {}),
      ...(typeof e.lastModified === 'number' && e.lastModified > 0
        ? { lastModified: Math.round(e.lastModified) }
        : {}),
      ...(typeof e.originalSizeBytes === 'number' && e.originalSizeBytes > 0
        ? { originalSizeBytes: Math.round(e.originalSizeBytes) }
        : {}),
      ...(e.isThumbnail ? { isThumbnail: true } : {}),
    }));
    form.append('meta', JSON.stringify(meta));
    for (const e of entries) {
      form.append('files', e.file, e.filename);
    }
    const res = await fetch('/api/storage/gallery-files', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) return null;
    const data = await res.json();
    notifyGalleryCacheChanged();
    return Array.isArray(data?.files) ? (data.files as SqliteGalleryFolderFileMeta[]) : null;
  } catch {
    return null;
  }
}

export async function clearGalleryFolderFilesFromSqlite(): Promise<boolean> {
  const result = await clearGalleryFolderFilesDetailed();
  return result.ok;
}

export async function clearGalleryFolderFilesDetailed(): Promise<{
  ok: boolean;
  cleared: number;
}> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return { ok: false, cleared: 0 };
  }
  try {
    const res = await fetch('/api/storage/gallery-files', { method: 'DELETE' });
    if (!res.ok) return { ok: false, cleared: 0 };
    const data = await res.json().catch(() => ({}));
    notifyGalleryCacheChanged();
    return { ok: true, cleared: Number(data?.cleared || 0) };
  } catch {
    return { ok: false, cleared: 0 };
  }
}

export type ClientStudioAssetScope = 'editor' | 'gif' | 'imagegen' | 'classifier';

export interface SqliteStudioAssetMeta {
  id: string;
  scope: ClientStudioAssetScope;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isInlineSafe: boolean;
  url: string;
  createdAt: number;
}

export async function uploadStudioAssetsToSqlite(
  scope: ClientStudioAssetScope,
  entries: Array<{ id: string; file: Blob; filename: string }>,
  replaceScope = false
): Promise<SqliteStudioAssetMeta[] | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || entries.length === 0) {
    return null;
  }
  try {
    const form = new FormData();
    form.append('scope', scope);
    form.append('replace', replaceScope ? 'true' : 'false');
    form.append(
      'meta',
      JSON.stringify(entries.map((e) => ({ id: e.id, filename: e.filename })))
    );
    for (const e of entries) {
      form.append('files', e.file, e.filename);
    }
    const res = await fetch('/api/storage/studio-assets', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.assets) ? (data.assets as SqliteStudioAssetMeta[]) : null;
  } catch {
    return null;
  }
}

export async function persistDataUrlAsStudioAsset(
  scope: ClientStudioAssetScope,
  dataUrl: string,
  filename: string,
  id?: string
): Promise<SqliteStudioAssetMeta | null> {
  if (
    typeof fetch !== 'function' ||
    typeof window === 'undefined' ||
    !dataUrl.startsWith('data:')
  ) {
    return null;
  }
  try {
    const res = await fetch('/api/storage/studio-assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, dataUrl, filename, ...(id ? { id } : {}) }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.asset as SqliteStudioAssetMeta) || null;
  } catch {
    return null;
  }
}

export async function clearStudioAssetsFromSqlite(
  scope: ClientStudioAssetScope
): Promise<boolean> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return false;
  try {
    const res = await fetch(
      `/api/storage/studio-assets?scope=${encodeURIComponent(scope)}`,
      { method: 'DELETE' }
    );
    return res.ok;
  } catch {
    return false;
  }
}
