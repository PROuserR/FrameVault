/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure validation & sanitization helpers for FrameVault's local SQLite workspace
 * storage tables (`app_kv`, `gallery_metadata`, `virtual_albums`, `album_items`).
 */

import { stripSensitiveFields } from './authLogic';

export const MAX_STORAGE_PAYLOAD_BYTES = 1024 * 1024; // 1 MB per request
export const MAX_KV_KEY_LENGTH = 96;
export const MAX_META_KEY_LENGTH = 360;
export const MAX_SCOPE_LENGTH = 160;
export const MAX_ALBUM_NAME_LENGTH = 64;
export const MAX_ALBUM_DESC_LENGTH = 240;
export const MAX_TAGS_PER_ITEM = 20;
export const MAX_TAG_LENGTH = 28;
export const MAX_META_BATCH_SIZE = 500;
export const MAX_ALBUM_ITEMS_BATCH = 500;

export const ALLOWED_KV_KEY_RE = /^[a-zA-Z0-9._:-]{1,96}$/;
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface GalleryMetaEntryInput {
  metaKey: string;
  scope: string;
  starred?: boolean;
  rating?: number;
  tags?: string[];
  updatedAt?: number;
}

export interface AlbumItemInput {
  metaKey: string;
  scope: string;
  filename: string;
  relativePath: string;
  sizeBytes?: number;
  mediaKind?: 'image' | 'video' | 'audio';
}

export interface AlbumItemRecord {
  albumId: string;
  metaKey: string;
  scope: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  mediaKind: 'image' | 'video' | 'audio';
  addedAt: number;
}

export interface VirtualAlbumRecord {
  id: string;
  name: string;
  description: string;
  color: string;
  itemCount: number;
  metaKeys: string[];
  createdAt: number;
  updatedAt: number;
}

export function isValidKvKey(raw: string): boolean {
  const key = String(raw || '').trim();
  return ALLOWED_KV_KEY_RE.test(key) && !FORBIDDEN_KEYS.has(key);
}

export function sanitizeKvValue(value: unknown): unknown {
  return stripSensitiveFields(value);
}

export function sanitizeScope(raw: unknown): string {
  const clean = String(raw || 'local')
    .trim()
    .toLowerCase()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .slice(0, MAX_SCOPE_LENGTH);
  return clean || 'local';
}

export function sanitizeMetaKey(raw: unknown): string | null {
  const clean = String(raw || '').trim();
  if (!clean || clean.length > MAX_META_KEY_LENGTH || FORBIDDEN_KEYS.has(clean)) {
    return null;
  }
  return clean;
}

export function sanitizeTagsArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .slice(0, MAX_TAG_LENGTH);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_TAGS_PER_ITEM) break;
  }
  return out;
}

export function sanitizeRatingValue(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(5, Math.round(num)));
}

export function sanitizeGalleryMetaEntry(raw: unknown): GalleryMetaEntryInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const metaKey = sanitizeMetaKey(obj.metaKey);
  if (!metaKey) return null;

  const scope = sanitizeScope(obj.scope || metaKey.split('::')[0] || 'local');
  const entry: GalleryMetaEntryInput = {
    metaKey,
    scope,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? Math.round(obj.updatedAt)
        : Date.now(),
  };

  if (typeof obj.starred === 'boolean') entry.starred = obj.starred;
  if (Object.prototype.hasOwnProperty.call(obj, 'rating')) {
    entry.rating = sanitizeRatingValue(obj.rating);
  }
  if (Array.isArray(obj.tags)) {
    entry.tags = sanitizeTagsArray(obj.tags);
  }

  return entry;
}

export function sanitizeAlbumName(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_ALBUM_NAME_LENGTH);
}

export function sanitizeAlbumDescription(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_ALBUM_DESC_LENGTH);
}

export function sanitizeAlbumColor(raw: unknown): string {
  const clean = String(raw || '').trim();
  return HEX_COLOR_RE.test(clean) ? clean.toUpperCase() : '#2563EB';
}

export function sanitizeMediaKind(raw: unknown): 'image' | 'video' | 'audio' {
  if (raw === 'video' || raw === 'audio') return raw;
  return 'image';
}

export function sanitizeAlbumItemInput(raw: unknown): AlbumItemInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const metaKey = sanitizeMetaKey(obj.metaKey);
  if (!metaKey) return null;

  const filename = String(obj.filename || '').trim().slice(0, 220);
  if (!filename) return null;

  const relativePath = String(obj.relativePath || filename)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .slice(0, 340);

  const sizeRaw = typeof obj.sizeBytes === 'number' ? obj.sizeBytes : Number(obj.sizeBytes || 0);
  const sizeBytes = Number.isFinite(sizeRaw) && sizeRaw > 0 ? Math.round(sizeRaw) : 0;

  return {
    metaKey,
    scope: sanitizeScope(obj.scope || metaKey.split('::')[0] || 'local'),
    filename,
    relativePath,
    sizeBytes,
    mediaKind: sanitizeMediaKind(obj.mediaKind),
  };
}

export const MAX_BACKUP_PAYLOAD_BYTES = 5 * 1024 * 1024; // 5 MB max backup restore
export const MAX_BACKUP_KV_ENTRIES = 200;
export const MAX_BACKUP_META_ENTRIES = 5000;
export const MAX_BACKUP_ALBUMS = 200;
export const MAX_BACKUP_ALBUM_ITEMS = 5000;
export const MAX_SEARCH_LIMIT = 40;

export type BackupRestoreMode = 'merge' | 'replace';

export interface GalleryFolderCacheStats {
  fileCount: number;
  totalBytes: number;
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

export interface WorkspaceBackupPixelBlastDeck {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceBackupPixelBlastCard {
  id: string;
  deckId: string;
  title: string;
  sourceLabel: string;
  sourceKind: 'curated' | 'capture' | 'tray' | 'upload';
  filename: string;
  mimeType: string;
  externalUrl: string;
  width?: number;
  height?: number;
  sortOrder: number;
  createdAt: number;
  hasImageBlob: boolean;
}

export interface WorkspaceBackupAlbumItem {
  albumId: string;
  metaKey: string;
  scope: string;
  filename: string;
  relativePath: string;
  sizeBytes: number;
  mediaKind: 'image' | 'video' | 'audio';
  addedAt: number;
}

export interface WorkspaceBackupAlbum {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceBackupPayload {
  version: 1;
  app: 'FrameVault';
  exportedAt: number;
  settings: Record<string, unknown>;
  galleryMeta: Record<
    string,
    { scope: string; starred?: boolean; rating?: number; tags?: string[]; updatedAt: number }
  >;
  albums: WorkspaceBackupAlbum[];
  albumItems: WorkspaceBackupAlbumItem[];
  pixelBlastDecks?: WorkspaceBackupPixelBlastDeck[];
  pixelBlastCards?: WorkspaceBackupPixelBlastCard[];
}

export interface WorkspaceBackupRestoreResult {
  mode: BackupRestoreMode;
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

/** Escapes SQL LIKE wildcards so user queries match literal characters safely. */
export function escapeLikePattern(raw: string): string {
  return String(raw || '').replace(/[\\%_]/g, '\\$&');
}

export function sanitizeSearchQuery(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 100);
}

export function sanitizePixelBlastSourceKind(
  raw: unknown
): 'curated' | 'capture' | 'tray' | 'upload' {
  if (raw === 'curated' || raw === 'capture' || raw === 'tray' || raw === 'upload') {
    return raw;
  }
  return 'upload';
}

export function sanitizeBackupPayload(raw: unknown): {
  settings: Array<{ key: string; value: unknown }>;
  galleryMeta: GalleryMetaEntryInput[];
  albums: WorkspaceBackupAlbum[];
  albumItems: WorkspaceBackupAlbumItem[];
  hasPixelBlastScope: boolean;
  pixelBlastDecks: WorkspaceBackupPixelBlastDeck[];
  pixelBlastCards: WorkspaceBackupPixelBlastCard[];
  skippedEntries: number;
} | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  let skippedEntries = 0;

  // Settings
  const settings: Array<{ key: string; value: unknown }> = [];
  if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
    const entries = Object.entries(obj.settings as Record<string, unknown>);
    for (const [key, val] of entries.slice(0, MAX_BACKUP_KV_ENTRIES)) {
      if (!isValidKvKey(key)) {
        skippedEntries += 1;
        continue;
      }
      settings.push({ key: key.trim(), value: sanitizeKvValue(val) });
    }
    if (entries.length > MAX_BACKUP_KV_ENTRIES) {
      skippedEntries += entries.length - MAX_BACKUP_KV_ENTRIES;
    }
  }

  // Gallery Metadata (supports either object map or array)
  const galleryMeta: GalleryMetaEntryInput[] = [];
  if (obj.galleryMeta && typeof obj.galleryMeta === 'object' && !Array.isArray(obj.galleryMeta)) {
    const entries = Object.entries(obj.galleryMeta as Record<string, unknown>);
    for (const [k, v] of entries.slice(0, MAX_BACKUP_META_ENTRIES)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) {
        skippedEntries += 1;
        continue;
      }
      const entry = sanitizeGalleryMetaEntry({ ...(v as Record<string, unknown>), metaKey: k });
      if (!entry) {
        skippedEntries += 1;
        continue;
      }
      galleryMeta.push(entry);
    }
    if (entries.length > MAX_BACKUP_META_ENTRIES) {
      skippedEntries += entries.length - MAX_BACKUP_META_ENTRIES;
    }
  } else if (Array.isArray(obj.galleryMeta)) {
    for (const v of obj.galleryMeta.slice(0, MAX_BACKUP_META_ENTRIES)) {
      const entry = sanitizeGalleryMetaEntry(v);
      if (!entry) {
        skippedEntries += 1;
        continue;
      }
      galleryMeta.push(entry);
    }
  }

  // Albums
  const albums: WorkspaceBackupAlbum[] = [];
  const validAlbumIds = new Set<string>();
  if (Array.isArray(obj.albums)) {
    for (const a of obj.albums.slice(0, MAX_BACKUP_ALBUMS)) {
      if (!a || typeof a !== 'object' || Array.isArray(a)) {
        skippedEntries += 1;
        continue;
      }
      const rec = a as Record<string, unknown>;
      const id = String(rec.id || '').trim().slice(0, 80);
      const name = sanitizeAlbumName(rec.name);
      if (!id || !name || FORBIDDEN_KEYS.has(id)) {
        skippedEntries += 1;
        continue;
      }
      if (validAlbumIds.has(id)) continue;
      validAlbumIds.add(id);
      const createdAt =
        typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
          ? Math.round(rec.createdAt)
          : Date.now();
      const updatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0
          ? Math.round(rec.updatedAt)
          : createdAt;
      albums.push({
        id,
        name,
        description: sanitizeAlbumDescription(rec.description),
        color: sanitizeAlbumColor(rec.color),
        createdAt,
        updatedAt,
      });
    }
  }

  // Album Items (only keep items belonging to a validated album ID)
  const albumItems: WorkspaceBackupAlbumItem[] = [];
  if (Array.isArray(obj.albumItems)) {
    for (const itemRaw of obj.albumItems.slice(0, MAX_BACKUP_ALBUM_ITEMS)) {
      if (!itemRaw || typeof itemRaw !== 'object' || Array.isArray(itemRaw)) {
        skippedEntries += 1;
        continue;
      }
      const rec = itemRaw as Record<string, unknown>;
      const albumId = String(rec.albumId || '').trim().slice(0, 80);
      if (!albumId || !validAlbumIds.has(albumId)) {
        skippedEntries += 1;
        continue;
      }
      const sanitizedItem = sanitizeAlbumItemInput(rec);
      if (!sanitizedItem) {
        skippedEntries += 1;
        continue;
      }
      albumItems.push({
        albumId,
        metaKey: sanitizedItem.metaKey,
        scope: sanitizedItem.scope,
        filename: sanitizedItem.filename,
        relativePath: sanitizedItem.relativePath,
        sizeBytes: sanitizedItem.sizeBytes || 0,
        mediaKind: sanitizedItem.mediaKind || 'image',
        addedAt:
          typeof rec.addedAt === 'number' && Number.isFinite(rec.addedAt) && rec.addedAt > 0
            ? Math.round(rec.addedAt)
            : Date.now(),
      });
    }
  }

  // Pixel Blast decks & card metadata (optional for backward compatibility with legacy v1 backups)
  const hasPixelBlastScope =
    Array.isArray(obj.pixelBlastDecks) || Array.isArray(obj.pixelBlastCards);
  const pixelBlastDecks: WorkspaceBackupPixelBlastDeck[] = [];
  const validDeckIds = new Set<string>();
  if (Array.isArray(obj.pixelBlastDecks)) {
    const deckSlice = obj.pixelBlastDecks.slice(0, MAX_PIXEL_BLAST_DECKS);
    if (obj.pixelBlastDecks.length > MAX_PIXEL_BLAST_DECKS) {
      skippedEntries += obj.pixelBlastDecks.length - MAX_PIXEL_BLAST_DECKS;
    }
    for (let i = 0; i < deckSlice.length; i += 1) {
      const dRaw = deckSlice[i];
      if (!dRaw || typeof dRaw !== 'object' || Array.isArray(dRaw)) {
        skippedEntries += 1;
        continue;
      }
      const rec = dRaw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
      const name = sanitizePixelBlastDeckName(rec.name);
      if (!isValidPixelBlastDeckId(rawId) || !name) {
        skippedEntries += 1;
        continue;
      }
      if (validDeckIds.has(rawId)) continue;
      validDeckIds.add(rawId);
      const createdAt =
        typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
          ? Math.round(rec.createdAt)
          : Date.now();
      const updatedAt =
        typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0
          ? Math.round(rec.updatedAt)
          : createdAt;
      const sortOrder =
        typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder) && rec.sortOrder >= 0
          ? Math.round(rec.sortOrder)
          : i;
      pixelBlastDecks.push({
        id: rawId,
        name,
        sortOrder,
        createdAt,
        updatedAt,
      });
    }
  }

  // If cards were supplied without an explicit decks list, allow the default deck ID.
  if (pixelBlastDecks.length === 0 && Array.isArray(obj.pixelBlastCards)) {
    validDeckIds.add(DEFAULT_PIXEL_BLAST_DECK_ID);
  }

  const maxBackupPbCards = MAX_PIXEL_BLAST_DECKS * MAX_PIXEL_BLAST_CARDS;
  const pixelBlastCards: WorkspaceBackupPixelBlastCard[] = [];
  const seenCardIds = new Set<string>();
  if (Array.isArray(obj.pixelBlastCards)) {
    const cardSlice = obj.pixelBlastCards.slice(0, maxBackupPbCards);
    if (obj.pixelBlastCards.length > maxBackupPbCards) {
      skippedEntries += obj.pixelBlastCards.length - maxBackupPbCards;
    }
    for (let i = 0; i < cardSlice.length; i += 1) {
      const cRaw = cardSlice[i];
      if (!cRaw || typeof cRaw !== 'object' || Array.isArray(cRaw)) {
        skippedEntries += 1;
        continue;
      }
      const rec = cRaw as Record<string, unknown>;
      const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
      if (!isValidPixelBlastCardId(rawId) || seenCardIds.has(rawId)) {
        skippedEntries += 1;
        continue;
      }
      const deckId = normalizePixelBlastDeckId(rec.deckId);
      if (!validDeckIds.has(deckId)) {
        skippedEntries += 1;
        continue;
      }
      seenCardIds.add(rawId);
      const title = String(rec.title || 'Untitled Image').trim().slice(0, 120) || 'Untitled Image';
      const sourceLabel = String(rec.sourceLabel || 'Uploaded Image').trim().slice(0, 80) || 'Uploaded Image';
      const filename = String(rec.filename || 'image.jpg').trim().slice(0, 180) || 'image.jpg';
      const mimeType = normalizeSafePixelBlastMime(rec.mimeType, filename) || '';
      const externalUrl = isSafePixelBlastExternalUrl(rec.externalUrl) ? rec.externalUrl.trim() : '';
      const width =
        typeof rec.width === 'number' && Number.isFinite(rec.width) && rec.width > 0
          ? Math.round(rec.width)
          : undefined;
      const height =
        typeof rec.height === 'number' && Number.isFinite(rec.height) && rec.height > 0
          ? Math.round(rec.height)
          : undefined;
      const sortOrder =
        typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder) && rec.sortOrder >= 0
          ? Math.round(rec.sortOrder)
          : i;
      const createdAt =
        typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt) && rec.createdAt > 0
          ? Math.round(rec.createdAt)
          : Date.now();
      pixelBlastCards.push({
        id: rawId,
        deckId,
        title,
        sourceLabel,
        sourceKind: sanitizePixelBlastSourceKind(rec.sourceKind),
        filename,
        mimeType,
        externalUrl,
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
        sortOrder,
        createdAt,
        hasImageBlob: Boolean(rec.hasImageBlob),
      });
    }
  }

  return {
    settings,
    galleryMeta,
    albums,
    albumItems,
    hasPixelBlastScope,
    pixelBlastDecks,
    pixelBlastCards,
    skippedEntries,
  };
}

export const MAX_PIXEL_BLAST_CARD_BYTES = 10 * 1024 * 1024; // 10 MB per image card
export const MAX_PIXEL_BLAST_CARDS = 48; // per deck
export const MAX_PIXEL_BLAST_DECKS = 24;
export const MAX_PIXEL_BLAST_DECK_NAME_LENGTH = 48;
export const DEFAULT_PIXEL_BLAST_DECK_ID = 'default';
export const DEFAULT_PIXEL_BLAST_DECK_NAME = 'Main Deck';
export const ALLOWED_PIXEL_BLAST_CARD_ID_RE = /^[a-zA-Z0-9_:-]{1,120}$/;
export const ALLOWED_PIXEL_BLAST_DECK_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export const SAFE_PIXEL_BLAST_IMAGE_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export interface PixelBlastDeckRecord {
  id: string;
  name: string;
  sortOrder: number;
  cardCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface PixelBlastSavedCardMeta {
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

export interface PixelBlastSavedCardInput {
  id: string;
  deckId?: string;
  title?: string;
  sourceLabel?: string;
  sourceKind?: 'curated' | 'capture' | 'tray' | 'upload';
  filename?: string;
  mimeType?: string;
  imageBytes?: Uint8Array | null;
  externalUrl?: string;
  width?: number;
  height?: number;
}

export function isValidPixelBlastCardId(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return ALLOWED_PIXEL_BLAST_CARD_ID_RE.test(trimmed) && !FORBIDDEN_KEYS.has(trimmed);
}

export function isValidPixelBlastDeckId(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return ALLOWED_PIXEL_BLAST_DECK_ID_RE.test(trimmed) && !FORBIDDEN_KEYS.has(trimmed);
}

export function normalizePixelBlastDeckId(raw: unknown): string {
  return isValidPixelBlastDeckId(raw) ? raw.trim() : DEFAULT_PIXEL_BLAST_DECK_ID;
}

export function sanitizePixelBlastDeckName(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_PIXEL_BLAST_DECK_NAME_LENGTH);
}

export function normalizeSafePixelBlastMime(rawMime: unknown, filename?: string): string | null {
  const clean = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  if (SAFE_PIXEL_BLAST_IMAGE_MIMES.has(clean)) return clean;

  if (!clean && filename) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.avif')) return 'image/avif';
  }
  return null;
}

export function isSafePixelBlastExternalUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return true;
  }
  // Safe relative path (block protocol-relative //evil.com)
  return trimmed.startsWith('/') && !trimmed.startsWith('//');
}

export function parsePixelBlastDataUrl(
  rawUrl: unknown
): { mimeType: string; bytes: Uint8Array } | null {
  if (typeof rawUrl !== 'string') return null;
  const match = rawUrl
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mimeType = normalizeSafePixelBlastMime(match[1]);
  if (!mimeType) return null;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength === 0 || buf.byteLength > MAX_PIXEL_BLAST_CARD_BYTES) {
    return null;
  }
  return { mimeType, bytes: new Uint8Array(buf) };
}

export const MAX_GALLERY_FOLDER_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per persisted gallery file
export const MAX_GALLERY_FOLDER_FILES = 3000; // max files persisted for the active local gallery folder
export const ALLOWED_GALLERY_FILE_ID_RE = /^[a-zA-Z0-9._:-]{1,140}$/;

/**
 * Strict inline-safe MIME allowlist for gallery folder media preview routes.
 * Active/scriptable formats (e.g. `image/svg+xml`, `text/html`, JS) are NEVER marked inline-safe
 * and must be served with `application/octet-stream` + `Content-Disposition: attachment`.
 */
export const SAFE_GALLERY_INLINE_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
  'audio/mp4',
  'audio/webm',
]);

export interface GalleryFolderFileInput {
  id: string;
  folderName?: string;
  relativePath?: string;
  filename?: string;
  mimeType?: string;
  fileBytes: Uint8Array;
  width?: number;
  height?: number;
  lastModified?: number;
  originalSizeBytes?: number;
  isThumbnail?: boolean;
}

export interface GalleryFolderManifestEntryInput {
  id: string;
  folderName?: string;
  relativePath?: string;
  filename?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  lastModified?: number;
  originalSizeBytes?: number;
  isThumbnail?: boolean;
}

export interface GalleryFolderFileSavedMeta {
  id: string;
  filename: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number;
  height: number;
  lastModified: number;
  hasBinary: boolean;
  isThumbnail: boolean;
  isInlineSafe: boolean;
  url: string;
}

export interface GalleryFolderFileListEntry extends GalleryFolderFileSavedMeta {
  folderName: string;
  createdAt: number;
}

export function isValidGalleryFolderFileId(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return ALLOWED_GALLERY_FILE_ID_RE.test(trimmed) && !FORBIDDEN_KEYS.has(trimmed);
}

export function classifyGalleryFolderFileMime(
  rawMime: unknown,
  filename?: string
): { mimeType: string; isInlineSafe: boolean } {
  const cleanRaw = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  let candidate = cleanRaw === 'image/jpg' ? 'image/jpeg' : cleanRaw;
  const lowerName = String(filename || '').trim().toLowerCase();

  if (!candidate || candidate === 'application/octet-stream') {
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) candidate = 'image/jpeg';
    else if (lowerName.endsWith('.png')) candidate = 'image/png';
    else if (lowerName.endsWith('.webp')) candidate = 'image/webp';
    else if (lowerName.endsWith('.gif')) candidate = 'image/gif';
    else if (lowerName.endsWith('.avif')) candidate = 'image/avif';
    else if (lowerName.endsWith('.bmp')) candidate = 'image/bmp';
    else if (lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v')) candidate = 'video/mp4';
    else if (lowerName.endsWith('.webm')) candidate = 'video/webm';
    else if (lowerName.endsWith('.ogv')) candidate = 'video/ogg';
    else if (lowerName.endsWith('.mov')) candidate = 'video/quicktime';
    else if (lowerName.endsWith('.mp3')) candidate = 'audio/mpeg';
    else if (lowerName.endsWith('.wav')) candidate = 'audio/wav';
    else if (lowerName.endsWith('.ogg') || lowerName.endsWith('.opus')) candidate = 'audio/ogg';
    else if (lowerName.endsWith('.flac')) candidate = 'audio/flac';
    else if (lowerName.endsWith('.aac')) candidate = 'audio/aac';
    else if (lowerName.endsWith('.m4a')) candidate = 'audio/mp4';
    else if (lowerName.endsWith('.txt')) candidate = 'text/plain';
    else if (lowerName.endsWith('.md')) candidate = 'text/markdown';
    else if (lowerName.endsWith('.json')) candidate = 'application/json';
    else if (lowerName.endsWith('.pdf')) candidate = 'application/pdf';
    else if (lowerName.endsWith('.svg')) candidate = 'image/svg+xml';
  }

  // Never allow active/scriptable SVG/HTML extensions to bypass via spoofed MIME
  if (
    lowerName.endsWith('.svg') ||
    lowerName.endsWith('.svgz') ||
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.htm') ||
    lowerName.endsWith('.xhtml') ||
    lowerName.endsWith('.js') ||
    lowerName.endsWith('.mjs')
  ) {
    return {
      mimeType: candidate || 'application/octet-stream',
      isInlineSafe: false,
    };
  }

  const isInlineSafe = SAFE_GALLERY_INLINE_MIMES.has(candidate);
  return {
    mimeType: candidate || 'application/octet-stream',
    isInlineSafe,
  };
}

export const MAX_STUDIO_ASSET_BYTES = 25 * 1024 * 1024; // 25 MB per studio binary asset
export const MAX_STUDIO_ASSETS_PER_SCOPE = 120;
export type StudioAssetScope = 'editor' | 'gif' | 'imagegen' | 'classifier';

export const VALID_STUDIO_ASSET_SCOPES = new Set<string>([
  'editor',
  'gif',
  'imagegen',
  'classifier',
]);

export interface StudioAssetInput {
  id: string;
  scope: StudioAssetScope;
  filename?: string;
  mimeType?: string;
  assetBytes: Uint8Array;
}

export interface StudioAssetSavedMeta {
  id: string;
  scope: StudioAssetScope;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isInlineSafe: boolean;
  url: string;
  createdAt: number;
}

export function isValidStudioAssetScope(raw: unknown): raw is StudioAssetScope {
  return typeof raw === 'string' && VALID_STUDIO_ASSET_SCOPES.has(raw.trim());
}

export function isValidStudioAssetId(raw: unknown): raw is string {
  return isValidGalleryFolderFileId(raw);
}

export function parseSafeStudioAssetDataUrl(
  rawUrl: unknown
): { mimeType: string; bytes: Uint8Array } | null {
  if (typeof rawUrl !== 'string') return null;
  const match = rawUrl
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength === 0 || buf.byteLength > MAX_STUDIO_ASSET_BYTES) {
    return null;
  }
  return { mimeType: rawMime, bytes: new Uint8Array(buf) };
}


