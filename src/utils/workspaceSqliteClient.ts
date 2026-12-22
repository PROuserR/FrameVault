/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Browser client for FrameVault's local SQLite workspace database (`/api/storage/*`).
 * Keeps an in-memory cache synced with SQLite so collections, tags, presets, and settings
 * persist across reloads without relying on browser `localStorage`.
 */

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

const pendingSettingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export async function fetchWorkspaceStateFromSqlite(): Promise<SqliteWorkspaceState | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/storage/state', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      settings:
        data?.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
          ? (data.settings as Record<string, unknown>)
          : {},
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
  }
}

export function saveWorkspaceSettingToSqlite(key: string, value: unknown, delayMs = 150): void {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return;
  const existingTimer = pendingSettingTimers.get(key);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(() => {
    pendingSettingTimers.delete(key);
    void fetch('/api/storage/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    }).catch(() => {});
  }, delayMs);

  pendingSettingTimers.set(key, timer);
}

export async function fetchGalleryMetaFromSqlite(
  scope?: string
): Promise<Record<string, SqliteGalleryMetaEntry> | null> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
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
  void fetch('/api/storage/gallery-meta', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries }),
  }).catch(() => {});
}

export async function listVirtualAlbums(): Promise<VirtualAlbum[]> {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return [];
  const res = await fetch('/api/storage/albums', { cache: 'no-store' });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.albums) ? (data.albums as VirtualAlbum[]) : [];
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
}

export interface WorkspaceBackupRestoreResult {
  mode: 'merge' | 'replace';
  restoredSettings: number;
  restoredMeta: number;
  restoredAlbums: number;
  restoredAlbumItems: number;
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

