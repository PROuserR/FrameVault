/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Persistent SQLite-backed metadata store for Gallery items
 * (starred favorites, 5-star ratings, and custom tags) shared across Local Folder
 * and Online SMB galleries. Zero browser localStorage dependency at runtime,
 * zero passwords, zero blob URLs.
 */

import {
  fetchGalleryMetaFromSqlite,
  saveGalleryMetaEntriesToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { useGalleryMetadataStore } from '@/stores/useGalleryMetadataStore';

export const GALLERY_META_STORAGE_KEY = 'fv_gallery_meta_v1';
export const GALLERY_META_CHANGED_EVENT = 'fv:gallery-meta-changed';

const MAX_META_ENTRIES = 5000;
const MAX_TAGS_PER_ITEM = 20;
const MAX_TAG_LENGTH = 28;

// In-memory runtime cache synchronized strictly with SQLite `/api/storage/gallery-meta` and Zustand.
let inMemoryGalleryMetaMap: GalleryMetadataMap = {};
let isSqliteMetaHydrated = false;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface SavedGalleryItemMeta {
  starred?: boolean;
  rating?: number; // 0..5 integer
  tags?: string[];
  updatedAt: number;
}

export type GalleryMetadataMap = Record<string, SavedGalleryItemMeta>;

export interface GalleryMetaKeySource {
  filename: string;
  relativePath?: string;
  subfolder?: string;
  sizeBytes?: number;
}

export interface GalleryTagCount {
  tag: string;
  count: number;
}

function getDefaultStorage(): StorageLike | null {
  // Runtime defaults strictly to SQLite-backed in-memory cache (no browser localStorage).
  return null;
}

export function replaceGalleryMetadataCache(next: GalleryMetadataMap): GalleryMetadataMap {
  inMemoryGalleryMetaMap = { ...next };
  isSqliteMetaHydrated = true;
  useGalleryMetadataStore.getState().replaceAll(inMemoryGalleryMetaMap);
  return inMemoryGalleryMetaMap;
}

export function isGalleryMetadataHydrated(): boolean {
  return isSqliteMetaHydrated;
}

export async function hydrateGalleryMetadataFromSqlite(
  scope?: string
): Promise<GalleryMetadataMap> {
  const remote = await fetchGalleryMetaFromSqlite(scope);
  if (!remote) return inMemoryGalleryMetaMap;
  if (scope) {
    inMemoryGalleryMetaMap = { ...inMemoryGalleryMetaMap, ...remote };
    useGalleryMetadataStore.getState().mergeScope(remote);
  } else {
    inMemoryGalleryMetaMap = { ...remote };
    useGalleryMetadataStore.getState().replaceAll(inMemoryGalleryMetaMap);
  }
  isSqliteMetaHydrated = true;
  return inMemoryGalleryMetaMap;
}

export function normalizeGalleryScope(scope: string): string {
  const clean = (scope || 'local')
    .trim()
    .toLowerCase()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
  return clean || 'local';
}

export function buildSmbMetaScope(host: string, share: string): string {
  const cleanHost = (host || '').trim().toLowerCase().replace(/^smb:\/\//i, '').replace(/[:\\/]+.*$/, '');
  const cleanShare =
    (share || '')
      .trim()
      .toLowerCase()
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .split('/')[0] || 'share';
  if (!cleanHost) return 'smb:default';
  return normalizeGalleryScope(`smb:${cleanHost}/${cleanShare}`);
}

export function buildGalleryMetaKey(scope: string, item: GalleryMetaKeySource): string {
  const safeScope = normalizeGalleryScope(scope);
  const rawPath = (item.relativePath || '').trim() ||
    (item.subfolder && item.subfolder !== 'Root'
      ? `${item.subfolder}/${item.filename}`
      : item.filename);
  const normPath = rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .toLowerCase();
  const safeSize =
    typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes > 0
      ? Math.round(item.sizeBytes)
      : 0;
  return `${safeScope}::${normPath}::${safeSize}`;
}

export function normalizeGalleryRating(rating: number | undefined | null): number {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return 0;
  return Math.max(0, Math.min(5, Math.round(rating)));
}

export function normalizeSingleTag(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!cleaned) return '';
  return cleaned.slice(0, MAX_TAG_LENGTH);
}

export function normalizeGalleryTags(tags: string[] | undefined | null): string[] {
  if (!Array.isArray(tags) || tags.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const norm = normalizeSingleTag(String(raw ?? ''));
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= MAX_TAGS_PER_ITEM) break;
  }
  return out;
}

export function parseTagInput(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  return normalizeGalleryTags(raw.split(','));
}

function isMetaEntryEmpty(entry: SavedGalleryItemMeta): boolean {
  const hasStarChoice = typeof entry.starred === 'boolean';
  const hasRating = normalizeGalleryRating(entry.rating) > 0;
  const hasTags = Array.isArray(entry.tags) && entry.tags.length > 0;
  return !hasStarChoice && !hasRating && !hasTags;
}

export function loadGalleryMetadataMap(
  storage: StorageLike | null = getDefaultStorage()
): GalleryMetadataMap {
  if (!storage) {
    return { ...inMemoryGalleryMetaMap };
  }
  try {
    const raw = storage.getItem(GALLERY_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: GalleryMetadataMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const obj = v as Record<string, unknown>;
      const entry: SavedGalleryItemMeta = {
        updatedAt:
          typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0,
      };
      if (typeof obj.starred === 'boolean') entry.starred = obj.starred;
      const rating = normalizeGalleryRating(typeof obj.rating === 'number' ? obj.rating : 0);
      if (rating > 0) entry.rating = rating;
      const tags = normalizeGalleryTags(Array.isArray(obj.tags) ? (obj.tags as string[]) : []);
      if (tags.length > 0) entry.tags = tags;
      if (!isMetaEntryEmpty(entry)) {
        clean[k] = entry;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function persistGalleryMetadataMap(
  map: GalleryMetadataMap,
  storage: StorageLike | null = getDefaultStorage()
): GalleryMetadataMap {
  const entries = Object.entries(map).filter(([, entry]) => !isMetaEntryEmpty(entry));
  if (entries.length > MAX_META_ENTRIES) {
    entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    entries.length = MAX_META_ENTRIES;
  }
  const next: GalleryMetadataMap = {};
  for (const [k, v] of entries) {
    next[k] = v;
  }
  if (storage) {
    try {
      storage.setItem(GALLERY_META_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors cleanly
    }
  } else {
    inMemoryGalleryMetaMap = next;
    useGalleryMetadataStore.getState().replaceAll(next);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(GALLERY_META_CHANGED_EVENT));
    }
  }
  return next;
}

function updateGalleryItemMeta(
  scope: string,
  item: GalleryMetaKeySource,
  patch: Partial<Pick<SavedGalleryItemMeta, 'starred' | 'rating' | 'tags'>>,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): GalleryMetadataMap {
  const key = buildGalleryMetaKey(scope, item);
  const currentMap = loadGalleryMetadataMap(storage);
  const prev = currentMap[key] || { updatedAt: nowMs };
  const nextEntry: SavedGalleryItemMeta = { ...prev, updatedAt: nowMs };

  if (Object.prototype.hasOwnProperty.call(patch, 'starred')) {
    nextEntry.starred = Boolean(patch.starred);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'rating')) {
    const r = normalizeGalleryRating(patch.rating);
    if (r > 0) {
      nextEntry.rating = r;
    } else {
      delete nextEntry.rating;
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'tags')) {
    const tags = normalizeGalleryTags(patch.tags);
    if (tags.length > 0) {
      nextEntry.tags = tags;
    } else {
      delete nextEntry.tags;
    }
  }

  if (isMetaEntryEmpty(nextEntry)) {
    delete currentMap[key];
  } else {
    currentMap[key] = nextEntry;
  }
  const saved = persistGalleryMetadataMap(currentMap, storage);
  if (!storage) {
    saveGalleryMetaEntriesToSqlite([
      {
        metaKey: key,
        scope: normalizeGalleryScope(scope),
        ...(Object.prototype.hasOwnProperty.call(patch, 'starred')
          ? { starred: Boolean(patch.starred) }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, 'rating')
          ? { rating: normalizeGalleryRating(patch.rating) }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, 'tags')
          ? { tags: normalizeGalleryTags(patch.tags) }
          : {}),
        updatedAt: nowMs,
      },
    ]);
  }
  return saved;
}

export function getGalleryItemMeta(
  scope: string,
  item: GalleryMetaKeySource,
  storage: StorageLike | null = getDefaultStorage()
): SavedGalleryItemMeta | null {
  const key = buildGalleryMetaKey(scope, item);
  const map = loadGalleryMetadataMap(storage);
  return map[key] || null;
}

export function setGalleryItemStarred(
  scope: string,
  item: GalleryMetaKeySource,
  starred: boolean,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): GalleryMetadataMap {
  return updateGalleryItemMeta(scope, item, { starred }, storage, nowMs);
}

export function setGalleryItemsStarredBatch(
  scope: string,
  items: GalleryMetaKeySource[],
  starred: boolean,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): GalleryMetadataMap {
  const currentMap = loadGalleryMetadataMap(storage);
  for (const item of items) {
    const key = buildGalleryMetaKey(scope, item);
    const prev = currentMap[key] || { updatedAt: nowMs };
    currentMap[key] = { ...prev, starred: Boolean(starred), updatedAt: nowMs };
  }
  const saved = persistGalleryMetadataMap(currentMap, storage);
  if (!storage && items.length > 0) {
    const safeScope = normalizeGalleryScope(scope);
    saveGalleryMetaEntriesToSqlite(
      items.map((item) => ({
        metaKey: buildGalleryMetaKey(scope, item),
        scope: safeScope,
        starred: Boolean(starred),
        updatedAt: nowMs,
      }))
    );
  }
  return saved;
}

export function setGalleryItemRating(
  scope: string,
  item: GalleryMetaKeySource,
  rating: number,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): GalleryMetadataMap {
  return updateGalleryItemMeta(scope, item, { rating }, storage, nowMs);
}

export function setGalleryItemTags(
  scope: string,
  item: GalleryMetaKeySource,
  tags: string[],
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): GalleryMetadataMap {
  return updateGalleryItemMeta(scope, item, { tags }, storage, nowMs);
}

export function hydrateItemsWithMetadata<
  T extends GalleryMetaKeySource & { starred: boolean; rating?: number; tags?: string[] },
>(items: T[], scope: string, map?: GalleryMetadataMap): T[] {
  const resolvedMap = map ?? loadGalleryMetadataMap();
  if (Object.keys(resolvedMap).length === 0) return items;
  return items.map((item) => {
    const meta = resolvedMap[buildGalleryMetaKey(scope, item)];
    if (!meta) return item;
    const nextStarred = typeof meta.starred === 'boolean' ? meta.starred : item.starred;
    const nextRating = typeof meta.rating === 'number' ? normalizeGalleryRating(meta.rating) : item.rating;
    const nextTags = Array.isArray(meta.tags) ? normalizeGalleryTags(meta.tags) : item.tags;
    return {
      ...item,
      starred: nextStarred,
      rating: nextRating,
      tags: nextTags,
    };
  });
}

export function extractAvailableTags(
  items: Array<{ tags?: string[] }>
): GalleryTagCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!Array.isArray(item.tags)) continue;
    const seen = new Set<string>();
    for (const raw of item.tags) {
      const norm = normalizeSingleTag(raw);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      counts.set(norm, (counts.get(norm) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' });
    });
}
