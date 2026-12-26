/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Local SQLite persistence layer powered by Node's built-in `node:sqlite` (`DatabaseSync`).
 * Zero cloud services, zero external native addons, parameterized prepared statements,
 * WAL journaling, and foreign-key cascades.
 */

import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  SESSION_TTL_MS,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  sanitizeDisplayName,
  sanitizeProfileInput,
  validatePassword,
  validateUsername,
  verifyPassword,
  type LocalProfilePayload,
  type SafeUser,
} from './authLogic';
import {
  deserializeVectorFromBuffer,
  sanitizeVisualFingerprint,
  serializeVectorToBuffer,
  type VisualFingerprint,
  type VisualSearchIndexStats,
} from '@/utils/gallery/visualSearchLogic';
import {
  DEFAULT_PIXEL_BLAST_DECK_ID,
  DEFAULT_PIXEL_BLAST_DECK_NAME,
  MAX_ALBUM_ITEMS_BATCH,
  MAX_GALLERY_FOLDER_FILES,
  MAX_GALLERY_FOLDER_FILE_BYTES,
  MAX_META_BATCH_SIZE,
  MAX_PIXEL_BLAST_CARDS,
  MAX_PIXEL_BLAST_CARD_BYTES,
  MAX_PIXEL_BLAST_DECKS,
  MAX_SEARCH_LIMIT,
  MAX_STUDIO_ASSETS_PER_SCOPE,
  MAX_STUDIO_ASSET_BYTES,
  classifyGalleryFolderFileMime,
  escapeLikePattern,
  isSafePixelBlastExternalUrl,
  isValidGalleryFolderFileId,
  isValidKvKey,
  isValidPixelBlastCardId,
  isValidPixelBlastDeckId,
  isValidStudioAssetId,
  isValidStudioAssetScope,
  normalizePixelBlastDeckId,
  normalizeSafePixelBlastMime,
  sanitizeAlbumColor,
  sanitizeAlbumDescription,
  sanitizeAlbumItemInput,
  sanitizeAlbumName,
  sanitizeBackupPayload,
  sanitizeGalleryMetaEntry,
  sanitizeKvValue,
  sanitizeMetaKey,
  sanitizePixelBlastDeckName,
  sanitizeRatingValue,
  sanitizeScope,
  sanitizeSearchQuery,
  sanitizeTagsArray,
  type AlbumItemInput,
  type AlbumItemRecord,
  type BackupRestoreMode,
  type GalleryFolderCacheStats,
  type GalleryFolderFileInput,
  type GalleryFolderFileSavedMeta,
  type GalleryMetaEntryInput,
  type PixelBlastDeckRecord,
  type PixelBlastSavedCardInput,
  type PixelBlastSavedCardMeta,
  type StudioAssetInput,
  type StudioAssetSavedMeta,
  type StudioAssetScope,
  type VirtualAlbumRecord,
  type WorkspaceBackupPayload,
  type WorkspaceBackupPixelBlastCard,
  type WorkspaceBackupPixelBlastDeck,
  type WorkspaceBackupRestoreResult,
  type WorkspaceSearchResult,
  type WorkspaceStorageStats,
} from './storageValidation';

export type {
  AlbumItemInput,
  AlbumItemRecord,
  BackupRestoreMode,
  GalleryFolderCacheStats,
  GalleryFolderFileInput,
  GalleryFolderFileSavedMeta,
  GalleryMetaEntryInput,
  PixelBlastDeckRecord,
  PixelBlastSavedCardInput,
  PixelBlastSavedCardMeta,
  VirtualAlbumRecord,
  WorkspaceBackupPayload,
  WorkspaceBackupPixelBlastCard,
  WorkspaceBackupPixelBlastDeck,
  WorkspaceBackupRestoreResult,
  WorkspaceSearchResult,
  WorkspaceStorageStats,
};

export interface SavedGalleryMetaRow {
  starred?: boolean;
  rating?: number;
  tags?: string[];
  updatedAt: number;
}

export interface VisualIndexEntry {
  itemKey: string;
  scope: string;
  filename: string;
  contentHash: string;
  fingerprint: VisualFingerprint;
  embeddingModel: string;
  embedding: number[] | null;
  caption: string;
  tags: string[];
  dominantColors: string[];
  updatedAt: number;
}

export interface VisualIndexUpsertInput {
  itemKey: string;
  scope?: string;
  filename?: string;
  contentHash: string;
  fingerprint: VisualFingerprint;
  embeddingModel?: string;
  embedding?: number[] | null;
  caption?: string;
  tags?: string[];
  dominantColors?: string[];
}

export class SqliteAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SqliteAuthError';
    this.status = status;
  }
}

export interface AuthSessionResult {
  user: SafeUser;
  token: string;
  expiresAt: number;
}

export interface SqliteStore {
  dbPath: string;
  registerUser: (input: { username: string; password: string; displayName?: string }) => AuthSessionResult;
  loginUser: (input: { username: string; password: string }) => AuthSessionResult;
  verifySession: (token: string | null | undefined) => SafeUser | null;
  revokeSession: (token: string | null | undefined) => void;
  getUserProfile: (userId: string) => LocalProfilePayload;
  saveUserProfile: (userId: string, payload: unknown) => LocalProfilePayload;
  deleteUser: (userId: string) => boolean;
  getWorkspaceSetting: (key: string) => unknown | null;
  getAllWorkspaceSettings: () => Record<string, unknown>;
  setWorkspaceSetting: (key: string, value: unknown) => { key: string; updatedAt: number };
  deleteWorkspaceSetting: (key: string) => boolean;
  getGalleryMetadataMap: (scope?: string) => Record<string, SavedGalleryMetaRow>;
  upsertGalleryMetadataEntries: (entries: GalleryMetaEntryInput[]) => number;
  deleteGalleryMetadata: (metaKey: string) => boolean;
  listAlbums: () => VirtualAlbumRecord[];
  getAlbumById: (albumId: string) => VirtualAlbumRecord | null;
  createAlbum: (input: { name: string; description?: string; color?: string }) => VirtualAlbumRecord;
  updateAlbum: (
    albumId: string,
    input: { name?: string; description?: string; color?: string }
  ) => VirtualAlbumRecord | null;
  deleteAlbum: (albumId: string) => boolean;
  getAlbumItems: (albumId: string) => AlbumItemRecord[];
  addItemsToAlbum: (albumId: string, items: AlbumItemInput[]) => VirtualAlbumRecord | null;
  removeItemsFromAlbum: (albumId: string, metaKeys: string[]) => VirtualAlbumRecord | null;
  getStorageStats: () => WorkspaceStorageStats;
  exportWorkspaceBackup: () => WorkspaceBackupPayload;
  importWorkspaceBackup: (payload: unknown, mode?: BackupRestoreMode) => WorkspaceBackupRestoreResult;
  searchWorkspaceStorage: (query: string, limit?: number) => WorkspaceSearchResult[];
  listPixelBlastDecks: () => PixelBlastDeckRecord[];
  createPixelBlastDeck: (name: string) => PixelBlastDeckRecord;
  renamePixelBlastDeck: (deckId: string, name: string) => PixelBlastDeckRecord | null;
  reorderPixelBlastDecks: (orderedIds: string[]) => PixelBlastDeckRecord[];
  deletePixelBlastDeck: (deckId: string) => { deleted: boolean; decks: PixelBlastDeckRecord[] };
  listPixelBlastCards: (deckId?: string) => PixelBlastSavedCardMeta[];
  getPixelBlastCardBinary: (id: string) => { mimeType: string; bytes: Uint8Array; filename: string } | null;
  upsertPixelBlastCards: (cards: PixelBlastSavedCardInput[]) => PixelBlastSavedCardMeta[];
  reorderPixelBlastCards: (orderedIds: string[], deckId?: string) => PixelBlastSavedCardMeta[];
  movePixelBlastCardToDeck: (cardId: string, targetDeckId: string) => PixelBlastSavedCardMeta[];
  deletePixelBlastCard: (id: string) => boolean;
  replaceGalleryFolderFiles: (
    entries: GalleryFolderFileInput[],
    replaceExisting?: boolean
  ) => GalleryFolderFileSavedMeta[];
  getGalleryFolderCacheStats: () => GalleryFolderCacheStats;
  clearGalleryFolderFiles: () => number;
  getGalleryFolderFileBinary: (
    id: string
  ) => { mimeType: string; bytes: Uint8Array; filename: string; isInlineSafe: boolean } | null;
  saveStudioAssets: (
    scope: StudioAssetScope,
    entries: StudioAssetInput[],
    replaceScope?: boolean
  ) => StudioAssetSavedMeta[];
  clearStudioAssets: (scope: StudioAssetScope) => number;
  getStudioAssetBinary: (
    id: string
  ) => { mimeType: string; bytes: Uint8Array; filename: string; isInlineSafe: boolean; scope: StudioAssetScope } | null;
  getVisualIndexEntries: (itemKeys?: string[], scope?: string) => VisualIndexEntry[];
  upsertVisualIndexEntries: (entries: VisualIndexUpsertInput[]) => number;
  getVisualIndexStats: (scope?: string) => VisualSearchIndexStats;
  clearVisualIndex: (scope?: string) => number;
  close: () => void;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  presets_json TEXT NOT NULL,
  active_preset_id TEXT,
  gallery_meta_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_kv (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gallery_metadata (
  meta_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  starred INTEGER,
  rating INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gallery_metadata_scope ON gallery_metadata(scope);

CREATE TABLE IF NOT EXISTS virtual_albums (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#2563EB',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS album_items (
  album_id TEXT NOT NULL,
  meta_key TEXT NOT NULL,
  scope TEXT NOT NULL,
  filename TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  media_kind TEXT NOT NULL DEFAULT 'image',
  added_at INTEGER NOT NULL,
  PRIMARY KEY (album_id, meta_key),
  FOREIGN KEY (album_id) REFERENCES virtual_albums(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_album_items_album_id ON album_items(album_id);
CREATE INDEX IF NOT EXISTS idx_album_items_meta_key ON album_items(meta_key);
CREATE INDEX IF NOT EXISTS idx_album_items_filename ON album_items(filename COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_album_items_scope ON album_items(scope);
CREATE INDEX IF NOT EXISTS idx_virtual_albums_name ON virtual_albums(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_gallery_metadata_updated_at ON gallery_metadata(updated_at DESC);

CREATE TABLE IF NOT EXISTS pixel_blast_decks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pixel_blast_decks_sort ON pixel_blast_decks(sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS pixel_blast_cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL DEFAULT 'default',
  title TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT 'Uploaded Image',
  source_kind TEXT NOT NULL DEFAULT 'upload',
  filename TEXT NOT NULL DEFAULT 'image.jpg',
  mime_type TEXT NOT NULL DEFAULT '',
  image_bytes BLOB,
  external_url TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pixel_blast_cards_sort ON pixel_blast_cards(sort_order ASC, created_at DESC);

CREATE TABLE IF NOT EXISTS gallery_folder_files (
  id TEXT PRIMARY KEY,
  folder_name TEXT NOT NULL DEFAULT '',
  relative_path TEXT NOT NULL DEFAULT '',
  filename TEXT NOT NULL DEFAULT 'file',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_bytes BLOB NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  is_inline_safe INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gallery_folder_files_created ON gallery_folder_files(created_at DESC);

CREATE TABLE IF NOT EXISTS studio_assets (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  filename TEXT NOT NULL DEFAULT 'asset.png',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  is_inline_safe INTEGER NOT NULL DEFAULT 0,
  asset_bytes BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_studio_assets_scope_created ON studio_assets(scope, created_at DESC);

CREATE TABLE IF NOT EXISTS visual_search_index (
  item_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'local',
  filename TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '',
  fingerprint_json TEXT NOT NULL,
  embedding_model TEXT NOT NULL DEFAULT '',
  embedding_blob BLOB,
  caption TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  dominant_colors_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visual_search_scope ON visual_search_index(scope);
CREATE INDEX IF NOT EXISTS idx_visual_search_hash ON visual_search_index(content_hash);
`;

export function createSqliteStore(dbPath: string): SqliteStore {
  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? ':memory:' : resolve(dbPath);
  if (!isMemory) {
    mkdirSync(dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA cache_size = -16000;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  // Migrate existing SQLite databases that created pixel_blast_cards before deck_id existed
  const pbCardColumns = db.prepare('PRAGMA table_info(pixel_blast_cards)').all() as Array<{
    name: string;
  }>;
  if (!pbCardColumns.some((col) => col.name === 'deck_id')) {
    db.exec(
      "ALTER TABLE pixel_blast_cards ADD COLUMN deck_id TEXT NOT NULL DEFAULT 'default';"
    );
  }
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_pixel_blast_cards_deck_sort ON pixel_blast_cards(deck_id, sort_order ASC, created_at DESC);'
  );

  const ensureAtLeastOneDeck = () => {
    const row = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
      | { c: number }
      | undefined;
    if (Number(row?.c || 0) === 0) {
      const now = Date.now();
      db.prepare(
        'INSERT OR IGNORE INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(DEFAULT_PIXEL_BLAST_DECK_ID, DEFAULT_PIXEL_BLAST_DECK_NAME, 0, now, now);
    }
  };
  ensureAtLeastOneDeck();

  const insertUserStmt = db.prepare(
    'INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const findUserByUsernameStmt = db.prepare(
    'SELECT id, username, display_name, password_hash, created_at FROM users WHERE username = ? COLLATE NOCASE'
  );
  const deleteUserStmt = db.prepare('DELETE FROM users WHERE id = ?');

  const insertSessionStmt = db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  );
  const findSessionUserStmt = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.created_at, s.expires_at
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `);
  const deleteSessionStmt = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const purgeExpiredSessionsStmt = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

  const selectProfileStmt = db.prepare(
    'SELECT settings_json, presets_json, active_preset_id, gallery_meta_json, updated_at FROM user_profiles WHERE user_id = ?'
  );
  const upsertProfileStmt = db.prepare(`
    INSERT INTO user_profiles (user_id, settings_json, presets_json, active_preset_id, gallery_meta_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      settings_json = excluded.settings_json,
      presets_json = excluded.presets_json,
      active_preset_id = excluded.active_preset_id,
      gallery_meta_json = excluded.gallery_meta_json,
      updated_at = excluded.updated_at
  `);

  const selectKvStmt = db.prepare('SELECT value_json FROM app_kv WHERE key = ?');
  const selectAllKvStmt = db.prepare('SELECT key, value_json FROM app_kv ORDER BY key ASC');
  const upsertKvStmt = db.prepare(`
    INSERT INTO app_kv (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at = excluded.updated_at
  `);
  const deleteKvStmt = db.prepare('DELETE FROM app_kv WHERE key = ?');

  const selectAllGalleryMetaStmt = db.prepare(
    'SELECT meta_key, starred, rating, tags_json, updated_at FROM gallery_metadata'
  );
  const selectScopedGalleryMetaStmt = db.prepare(
    'SELECT meta_key, starred, rating, tags_json, updated_at FROM gallery_metadata WHERE scope = ?'
  );
  const selectOneGalleryMetaStmt = db.prepare(
    'SELECT starred, rating, tags_json FROM gallery_metadata WHERE meta_key = ?'
  );
  const upsertGalleryMetaStmt = db.prepare(`
    INSERT INTO gallery_metadata (meta_key, scope, starred, rating, tags_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(meta_key) DO UPDATE SET
      scope = excluded.scope,
      starred = excluded.starred,
      rating = excluded.rating,
      tags_json = excluded.tags_json,
      updated_at = excluded.updated_at
  `);
  const deleteGalleryMetaStmt = db.prepare('DELETE FROM gallery_metadata WHERE meta_key = ?');

  const selectAlbumsStmt = db.prepare(
    'SELECT id, name, description, color, created_at, updated_at FROM virtual_albums ORDER BY updated_at DESC, name ASC'
  );
  const selectAlbumByIdStmt = db.prepare(
    'SELECT id, name, description, color, created_at, updated_at FROM virtual_albums WHERE id = ?'
  );
  const insertAlbumStmt = db.prepare(
    'INSERT INTO virtual_albums (id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const updateAlbumStmt = db.prepare(
    'UPDATE virtual_albums SET name = ?, description = ?, color = ?, updated_at = ? WHERE id = ?'
  );
  const touchAlbumStmt = db.prepare('UPDATE virtual_albums SET updated_at = ? WHERE id = ?');
  const deleteAlbumStmt = db.prepare('DELETE FROM virtual_albums WHERE id = ?');
  const selectAllAlbumMetaKeysStmt = db.prepare('SELECT album_id, meta_key FROM album_items');
  const selectAlbumMetaKeysStmt = db.prepare('SELECT meta_key FROM album_items WHERE album_id = ?');
  const selectAlbumItemsStmt = db.prepare(
    'SELECT album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at FROM album_items WHERE album_id = ? ORDER BY added_at DESC, filename ASC'
  );
  const upsertAlbumItemStmt = db.prepare(`
    INSERT INTO album_items (album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(album_id, meta_key) DO UPDATE SET
      filename = excluded.filename,
      relative_path = excluded.relative_path,
      size_bytes = excluded.size_bytes,
      media_kind = excluded.media_kind
  `);
  const deleteAlbumItemStmt = db.prepare(
    'DELETE FROM album_items WHERE album_id = ? AND meta_key = ?'
  );

  function issueSession(userId: string, nowMs = Date.now()): { token: string; expiresAt: number } {
    purgeExpiredSessionsStmt.run(nowMs);
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = nowMs + SESSION_TTL_MS;
    insertSessionStmt.run(tokenHash, userId, nowMs, expiresAt);
    return { token, expiresAt };
  }

  return {
    dbPath: resolvedPath,

    registerUser({ username, password, displayName }) {
      const uCheck = validateUsername(username);
      if (uCheck.ok === false) {
        throw new SqliteAuthError(uCheck.error, 400);
      }
      const pCheck = validatePassword(password);
      if (pCheck.ok === false) {
        throw new SqliteAuthError(pCheck.error, 400);
      }

      const existing = findUserByUsernameStmt.get(uCheck.username) as { id: string } | undefined;
      if (existing) {
        throw new SqliteAuthError('That username is already taken.', 409);
      }

      const now = Date.now();
      const id = randomUUID();
      const safeDisplay = sanitizeDisplayName(displayName, uCheck.username);
      const passwordHash = hashPassword(pCheck.password);

      db.exec('BEGIN');
      try {
        insertUserStmt.run(id, uCheck.username, safeDisplay, passwordHash, now);
        upsertProfileStmt.run(id, '{}', '[]', null, '{}', now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        const msg = err instanceof Error ? err.message : '';
        if (/UNIQUE constraint/i.test(msg)) {
          throw new SqliteAuthError('That username is already taken.', 409);
        }
        throw err;
      }

      const session = issueSession(id, now);
      return {
        user: {
          id,
          username: uCheck.username,
          displayName: safeDisplay,
          createdAt: now,
        },
        ...session,
      };
    },

    loginUser({ username, password }) {
      const cleanUser = String(username || '').trim();
      const cleanPass = String(password ?? '');
      if (!cleanUser || !cleanPass) {
        throw new SqliteAuthError('Username and password are required.', 400);
      }

      const row = findUserByUsernameStmt.get(cleanUser) as
        | { id: string; username: string; display_name: string; password_hash: string; created_at: number }
        | undefined;

      if (!row || !verifyPassword(cleanPass, row.password_hash)) {
        throw new SqliteAuthError('Invalid username or password.', 401);
      }

      const session = issueSession(row.id);
      return {
        user: {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          createdAt: row.created_at,
        },
        ...session,
      };
    },

    verifySession(token) {
      if (!token) return null;
      const now = Date.now();
      const tokenHash = hashSessionToken(token);
      const row = findSessionUserStmt.get(tokenHash) as
        | { id: string; username: string; display_name: string; created_at: number; expires_at: number }
        | undefined;
      if (!row) return null;
      if (row.expires_at <= now) {
        deleteSessionStmt.run(tokenHash);
        return null;
      }
      return {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        createdAt: row.created_at,
      };
    },

    revokeSession(token) {
      if (!token) return;
      deleteSessionStmt.run(hashSessionToken(token));
    },

    getUserProfile(userId) {
      const row = selectProfileStmt.get(userId) as
        | {
            settings_json: string;
            presets_json: string;
            active_preset_id: string | null;
            gallery_meta_json: string;
            updated_at: number;
          }
        | undefined;

      if (!row) {
        return {
          settings: {},
          presets: [],
          activePresetId: null,
          galleryMeta: {},
          updatedAt: 0,
        };
      }

      const safeParseObject = (raw: string): Record<string, unknown> => {
        try {
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
        } catch {
          return {};
        }
      };

      const safeParseArray = (raw: string): unknown[] => {
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      };

      return {
        settings: safeParseObject(row.settings_json),
        presets: safeParseArray(row.presets_json),
        activePresetId: row.active_preset_id || null,
        galleryMeta: safeParseObject(row.gallery_meta_json),
        updatedAt: row.updated_at || 0,
      };
    },

    saveUserProfile(userId, payload) {
      const clean = sanitizeProfileInput(payload);
      const now = Date.now();
      upsertProfileStmt.run(
        userId,
        JSON.stringify(clean.settings),
        JSON.stringify(clean.presets),
        clean.activePresetId,
        JSON.stringify(clean.galleryMeta),
        now
      );
      return {
        ...clean,
        updatedAt: now,
      };
    },

    deleteUser(userId) {
      const result = deleteUserStmt.run(userId);
      return Number(result.changes || 0) > 0;
    },

    getWorkspaceSetting(key) {
      if (!isValidKvKey(key)) return null;
      const row = selectKvStmt.get(key.trim()) as { value_json: string } | undefined;
      if (!row) return null;
      try {
        return JSON.parse(row.value_json);
      } catch {
        return null;
      }
    },

    getAllWorkspaceSettings() {
      const rows = selectAllKvStmt.all() as Array<{ key: string; value_json: string }>;
      const out: Record<string, unknown> = {};
      for (const row of rows) {
        if (!isValidKvKey(row.key)) continue;
        try {
          out[row.key] = JSON.parse(row.value_json);
        } catch {
          // skip corrupt value
        }
      }
      return out;
    },

    setWorkspaceSetting(key, value) {
      const cleanKey = String(key || '').trim();
      if (!isValidKvKey(cleanKey)) {
        throw new SqliteAuthError('Invalid workspace setting key.', 400);
      }
      const cleanVal = sanitizeKvValue(value);
      const now = Date.now();
      upsertKvStmt.run(cleanKey, JSON.stringify(cleanVal), now);
      return { key: cleanKey, updatedAt: now };
    },

    deleteWorkspaceSetting(key) {
      if (!isValidKvKey(key)) return false;
      const result = deleteKvStmt.run(key.trim());
      return Number(result.changes || 0) > 0;
    },

    getGalleryMetadataMap(scope) {
      const rows = scope
        ? (selectScopedGalleryMetaStmt.all(sanitizeScope(scope)) as Array<{
            meta_key: string;
            starred: number | null;
            rating: number;
            tags_json: string;
            updated_at: number;
          }>)
        : (selectAllGalleryMetaStmt.all() as Array<{
            meta_key: string;
            starred: number | null;
            rating: number;
            tags_json: string;
            updated_at: number;
          }>);
      const out: Record<string, SavedGalleryMetaRow> = {};
      for (const row of rows) {
        let tags: string[] = [];
        try {
          tags = sanitizeTagsArray(JSON.parse(row.tags_json));
        } catch {
          tags = [];
        }
        const entry: SavedGalleryMetaRow = {
          updatedAt: Number(row.updated_at) || 0,
        };
        if (row.starred === 1) entry.starred = true;
        else if (row.starred === 0) entry.starred = false;
        const rating = sanitizeRatingValue(row.rating);
        if (rating > 0) entry.rating = rating;
        if (tags.length > 0) entry.tags = tags;
        out[row.meta_key] = entry;
      }
      return out;
    },

    upsertGalleryMetadataEntries(rawEntries) {
      const slice = rawEntries.slice(0, MAX_META_BATCH_SIZE);
      let applied = 0;
      db.exec('BEGIN');
      try {
        for (const raw of slice) {
          const entry = sanitizeGalleryMetaEntry(raw);
          if (!entry) continue;
          const existing = selectOneGalleryMetaStmt.get(entry.metaKey) as
            | { starred: number | null; rating: number; tags_json: string }
            | undefined;

          const nextStarred =
            typeof entry.starred === 'boolean'
              ? entry.starred
                ? 1
                : 0
              : existing
                ? existing.starred
                : null;
          const nextRating =
            typeof entry.rating === 'number'
              ? sanitizeRatingValue(entry.rating)
              : existing
                ? sanitizeRatingValue(existing.rating)
                : 0;
          let nextTags: string[] = [];
          if (Array.isArray(entry.tags)) {
            nextTags = sanitizeTagsArray(entry.tags);
          } else if (existing) {
            try {
              nextTags = sanitizeTagsArray(JSON.parse(existing.tags_json));
            } catch {
              nextTags = [];
            }
          }

          if (nextStarred === null && nextRating === 0 && nextTags.length === 0) {
            deleteGalleryMetaStmt.run(entry.metaKey);
          } else {
            upsertGalleryMetaStmt.run(
              entry.metaKey,
              entry.scope,
              nextStarred,
              nextRating,
              JSON.stringify(nextTags),
              entry.updatedAt || Date.now()
            );
          }
          applied++;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return applied;
    },

    deleteGalleryMetadata(metaKey) {
      const cleanKey = sanitizeMetaKey(metaKey);
      if (!cleanKey) return false;
      const result = deleteGalleryMetaStmt.run(cleanKey);
      return Number(result.changes || 0) > 0;
    },

    listAlbums() {
      const rows = selectAlbumsStmt.all() as Array<{
        id: string;
        name: string;
        description: string;
        color: string;
        created_at: number;
        updated_at: number;
      }>;
      const keyRows = selectAllAlbumMetaKeysStmt.all() as Array<{
        album_id: string;
        meta_key: string;
      }>;
      const keysByAlbum = new Map<string, string[]>();
      for (const kr of keyRows) {
        const list = keysByAlbum.get(kr.album_id) || [];
        list.push(kr.meta_key);
        keysByAlbum.set(kr.album_id, list);
      }
      return rows.map((row) => {
        const metaKeys = keysByAlbum.get(row.id) || [];
        return {
          id: row.id,
          name: row.name,
          description: row.description,
          color: row.color,
          itemCount: metaKeys.length,
          metaKeys,
          createdAt: Number(row.created_at) || 0,
          updatedAt: Number(row.updated_at) || 0,
        };
      });
    },

    getAlbumById(albumId) {
      const id = String(albumId || '').trim();
      if (!id) return null;
      const row = selectAlbumByIdStmt.get(id) as
        | {
            id: string;
            name: string;
            description: string;
            color: string;
            created_at: number;
            updated_at: number;
          }
        | undefined;
      if (!row) return null;
      const metaKeys = (selectAlbumMetaKeysStmt.all(id) as Array<{ meta_key: string }>).map(
        (r) => r.meta_key
      );
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        color: row.color,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      };
    },

    createAlbum(input) {
      const name = sanitizeAlbumName(input.name);
      if (!name) {
        throw new SqliteAuthError('Album name is required.', 400);
      }
      const description = sanitizeAlbumDescription(input.description);
      const color = sanitizeAlbumColor(input.color);
      const now = Date.now();
      const id = randomUUID();
      insertAlbumStmt.run(id, name, description, color, now, now);
      return {
        id,
        name,
        description,
        color,
        itemCount: 0,
        metaKeys: [],
        createdAt: now,
        updatedAt: now,
      };
    },

    updateAlbum(albumId, input) {
      const existing = selectAlbumByIdStmt.get(String(albumId || '').trim()) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const nextName =
        input.name !== undefined ? sanitizeAlbumName(input.name) : existing.name;
      if (!nextName) {
        throw new SqliteAuthError('Album name cannot be empty.', 400);
      }
      const nextDesc =
        input.description !== undefined
          ? sanitizeAlbumDescription(input.description)
          : existing.description;
      const nextColor =
        input.color !== undefined ? sanitizeAlbumColor(input.color) : existing.color;
      const now = Date.now();
      updateAlbumStmt.run(nextName, nextDesc, nextColor, now, existing.id);
      const metaKeys = (
        selectAlbumMetaKeysStmt.all(existing.id) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: nextName,
        description: nextDesc,
        color: nextColor,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    deleteAlbum(albumId) {
      const result = deleteAlbumStmt.run(String(albumId || '').trim());
      return Number(result.changes || 0) > 0;
    },

    getAlbumItems(albumId) {
      const rows = selectAlbumItemsStmt.all(String(albumId || '').trim()) as Array<{
        album_id: string;
        meta_key: string;
        scope: string;
        filename: string;
        relative_path: string;
        size_bytes: number;
        media_kind: 'image' | 'video' | 'audio';
        added_at: number;
      }>;
      return rows.map((row) => ({
        albumId: row.album_id,
        metaKey: row.meta_key,
        scope: row.scope,
        filename: row.filename,
        relativePath: row.relative_path,
        sizeBytes: Number(row.size_bytes) || 0,
        mediaKind: row.media_kind || 'image',
        addedAt: Number(row.added_at) || 0,
      }));
    },

    addItemsToAlbum(albumId, items) {
      const cleanId = String(albumId || '').trim();
      const existing = selectAlbumByIdStmt.get(cleanId) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const now = Date.now();
      const slice = items.slice(0, MAX_ALBUM_ITEMS_BATCH);
      db.exec('BEGIN');
      try {
        for (const raw of slice) {
          const item = sanitizeAlbumItemInput(raw);
          if (!item) continue;
          upsertAlbumItemStmt.run(
            cleanId,
            item.metaKey,
            item.scope,
            item.filename,
            item.relativePath,
            item.sizeBytes || 0,
            item.mediaKind || 'image',
            now
          );
        }
        touchAlbumStmt.run(now, cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      const metaKeys = (
        selectAlbumMetaKeysStmt.all(cleanId) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        color: existing.color,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    removeItemsFromAlbum(albumId, metaKeys) {
      const cleanId = String(albumId || '').trim();
      const existing = selectAlbumByIdStmt.get(cleanId) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const now = Date.now();
      db.exec('BEGIN');
      try {
        for (const rawKey of metaKeys.slice(0, MAX_ALBUM_ITEMS_BATCH)) {
          const cleanKey = sanitizeMetaKey(rawKey);
          if (!cleanKey) continue;
          deleteAlbumItemStmt.run(cleanId, cleanKey);
        }
        touchAlbumStmt.run(now, cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      const remaining = (
        selectAlbumMetaKeysStmt.all(cleanId) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        color: existing.color,
        itemCount: remaining.length,
        metaKeys: remaining,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    getStorageStats() {
      let dbSizeBytes = 0;
      if (!isMemory) {
        try {
          dbSizeBytes = statSync(resolvedPath).size;
        } catch {
          dbSizeBytes = 0;
        }
      }
      const settingsRow = db.prepare('SELECT COUNT(*) AS c FROM app_kv').get() as { c: number } | undefined;
      const metaRow = db.prepare('SELECT COUNT(*) AS c FROM gallery_metadata').get() as { c: number } | undefined;
      const starredRow = db.prepare('SELECT COUNT(*) AS c FROM gallery_metadata WHERE starred = 1').get() as { c: number } | undefined;
      const taggedRow = db.prepare("SELECT COUNT(*) AS c FROM gallery_metadata WHERE tags_json != '[]' AND tags_json != ''").get() as { c: number } | undefined;
      const albumsRow = db.prepare('SELECT COUNT(*) AS c FROM virtual_albums').get() as { c: number } | undefined;
      const itemsRow = db.prepare('SELECT COUNT(*) AS c FROM album_items').get() as { c: number } | undefined;
      const galleryCacheRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM gallery_folder_files')
        .get() as { c: number; bytes: number } | undefined;
      const pbDecksRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as { c: number } | undefined;
      const pbCardsRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(LENGTH(image_bytes)), 0) AS bytes FROM pixel_blast_cards')
        .get() as { c: number; bytes: number } | undefined;
      const studioAssetsRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM studio_assets')
        .get() as { c: number; bytes: number } | undefined;
      return {
        dbPath: isMemory ? ':memory:' : 'data/framevault.sqlite',
        dbSizeBytes,
        settingsCount: Number(settingsRow?.c || 0),
        galleryMetaCount: Number(metaRow?.c || 0),
        albumsCount: Number(albumsRow?.c || 0),
        albumItemsCount: Number(itemsRow?.c || 0),
        taggedCount: Number(taggedRow?.c || 0),
        starredCount: Number(starredRow?.c || 0),
        galleryCacheFiles: Number(galleryCacheRow?.c || 0),
        galleryCacheBytes: Number(galleryCacheRow?.bytes || 0),
        pixelBlastDecksCount: Number(pbDecksRow?.c || 0),
        pixelBlastCardsCount: Number(pbCardsRow?.c || 0),
        pixelBlastCacheBytes: Number(pbCardsRow?.bytes || 0),
        studioAssetsCount: Number(studioAssetsRow?.c || 0),
        studioAssetsBytes: Number(studioAssetsRow?.bytes || 0),
      };
    },

    exportWorkspaceBackup() {
      const settings: Record<string, unknown> = {};
      const kvRows = selectAllKvStmt.all() as Array<{ key: string; value_json: string }>;
      for (const row of kvRows) {
        if (!isValidKvKey(row.key)) continue;
        try {
          settings[row.key] = sanitizeKvValue(JSON.parse(row.value_json));
        } catch {
          // Skip malformed entries
        }
      }

      const galleryMeta: WorkspaceBackupPayload['galleryMeta'] = {};
      const metaRows = db
        .prepare('SELECT meta_key, scope, starred, rating, tags_json, updated_at FROM gallery_metadata')
        .all() as Array<{
        meta_key: string;
        scope: string;
        starred: number | null;
        rating: number;
        tags_json: string;
        updated_at: number;
      }>;
      for (const row of metaRows) {
        let tags: string[] = [];
        try {
          const parsed = JSON.parse(row.tags_json || '[]');
          tags = sanitizeTagsArray(parsed);
        } catch {
          tags = [];
        }
        const entry: WorkspaceBackupPayload['galleryMeta'][string] = {
          scope: row.scope,
          updatedAt: Number(row.updated_at) || 0,
        };
        if (row.starred === 0 || row.starred === 1) entry.starred = row.starred === 1;
        if (row.rating > 0) entry.rating = sanitizeRatingValue(row.rating);
        if (tags.length > 0) entry.tags = tags;
        galleryMeta[row.meta_key] = entry;
      }

      const albums = (
        db
          .prepare('SELECT id, name, description, color, created_at, updated_at FROM virtual_albums ORDER BY updated_at DESC')
          .all() as Array<{
          id: string;
          name: string;
          description: string;
          color: string;
          created_at: number;
          updated_at: number;
        }>
      ).map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description || '',
        color: row.color || '#2563EB',
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));

      const albumItems = (
        db
          .prepare(
            'SELECT album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at FROM album_items ORDER BY added_at DESC'
          )
          .all() as Array<{
          album_id: string;
          meta_key: string;
          scope: string;
          filename: string;
          relative_path: string;
          size_bytes: number;
          media_kind: 'image' | 'video' | 'audio';
          added_at: number;
        }>
      ).map((row) => ({
        albumId: row.album_id,
        metaKey: row.meta_key,
        scope: row.scope,
        filename: row.filename,
        relativePath: row.relative_path,
        sizeBytes: Number(row.size_bytes) || 0,
        mediaKind: row.media_kind || 'image',
        addedAt: Number(row.added_at) || 0,
      }));

      const pixelBlastDecks: WorkspaceBackupPixelBlastDeck[] = (
        db
          .prepare(
            'SELECT id, name, sort_order, created_at, updated_at FROM pixel_blast_decks ORDER BY sort_order ASC, created_at ASC'
          )
          .all() as Array<{
          id: string;
          name: string;
          sort_order: number;
          created_at: number;
          updated_at: number;
        }>
      ).map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: Number(row.sort_order) || 0,
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));

      // Export Pixel Blast card metadata only (never binary blobs) to keep JSON backups fast and compact.
      const pixelBlastCards: WorkspaceBackupPixelBlastCard[] = (
        db
          .prepare(`
            SELECT
              id,
              deck_id,
              title,
              source_label,
              source_kind,
              filename,
              mime_type,
              external_url,
              width,
              height,
              sort_order,
              created_at,
              (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob
            FROM pixel_blast_cards
            ORDER BY deck_id ASC, sort_order ASC, created_at DESC
          `)
          .all() as Array<{
          id: string;
          deck_id: string;
          title: string;
          source_label: string;
          source_kind: string;
          filename: string;
          mime_type: string;
          external_url: string;
          width: number | null;
          height: number | null;
          sort_order: number;
          created_at: number;
          has_blob: number;
        }>
      ).map((row) => {
        const sourceKind: WorkspaceBackupPixelBlastCard['sourceKind'] =
          row.source_kind === 'curated' ||
          row.source_kind === 'capture' ||
          row.source_kind === 'tray'
            ? row.source_kind
            : 'upload';
        return {
          id: row.id,
          deckId: normalizePixelBlastDeckId(row.deck_id),
          title: row.title,
          sourceLabel: row.source_label || 'Uploaded Image',
          sourceKind,
          filename: row.filename || 'image.jpg',
          mimeType: row.mime_type || '',
          externalUrl: row.external_url || '',
          ...(typeof row.width === 'number' && row.width > 0 ? { width: row.width } : {}),
          ...(typeof row.height === 'number' && row.height > 0 ? { height: row.height } : {}),
          sortOrder: Number(row.sort_order) || 0,
          createdAt: Number(row.created_at) || 0,
          hasImageBlob: row.has_blob === 1,
        };
      });

      return {
        version: 1,
        app: 'FrameVault',
        exportedAt: Date.now(),
        settings,
        galleryMeta,
        albums,
        albumItems,
        pixelBlastDecks,
        pixelBlastCards,
      };
    },

    importWorkspaceBackup(rawPayload, mode = 'merge') {
      const clean = sanitizeBackupPayload(rawPayload);
      if (!clean) {
        throw new SqliteAuthError('Invalid SQLite backup file format.', 400);
      }
      const restoreMode: BackupRestoreMode = mode === 'replace' ? 'replace' : 'merge';
      const now = Date.now();
      const upsertFullAlbumStmt = db.prepare(`
        INSERT INTO virtual_albums (id, name, description, color, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          color = excluded.color,
          updated_at = excluded.updated_at
      `);

      const upsertPbDeckStmt = db.prepare(`
        INSERT INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          sort_order = excluded.sort_order,
          updated_at = excluded.updated_at
      `);
      const upsertPbCardMetaStmt = db.prepare(`
        INSERT INTO pixel_blast_cards (
          id, deck_id, title, source_label, source_kind, filename,
          mime_type, image_bytes, external_url, width, height, sort_order, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deck_id = excluded.deck_id,
          title = excluded.title,
          source_label = excluded.source_label,
          source_kind = excluded.source_kind,
          filename = excluded.filename,
          mime_type = CASE
            WHEN pixel_blast_cards.image_bytes IS NOT NULL AND length(pixel_blast_cards.image_bytes) > 0
              THEN pixel_blast_cards.mime_type
            ELSE excluded.mime_type
          END,
          external_url = excluded.external_url,
          width = COALESCE(excluded.width, pixel_blast_cards.width),
          height = COALESCE(excluded.height, pixel_blast_cards.height),
          sort_order = excluded.sort_order
      `);

      db.exec('BEGIN');
      try {
        if (restoreMode === 'replace') {
          db.exec('DELETE FROM album_items;');
          db.exec('DELETE FROM virtual_albums;');
          db.exec('DELETE FROM gallery_metadata;');
          db.exec('DELETE FROM app_kv;');
        }

        for (const s of clean.settings) {
          upsertKvStmt.run(s.key, JSON.stringify(s.value), now);
        }

        for (const m of clean.galleryMeta) {
          const starredInt = typeof m.starred === 'boolean' ? (m.starred ? 1 : 0) : null;
          const rating = m.rating !== undefined ? sanitizeRatingValue(m.rating) : 0;
          const tags = Array.isArray(m.tags) ? sanitizeTagsArray(m.tags) : [];
          upsertGalleryMetaStmt.run(
            m.metaKey,
            m.scope,
            starredInt,
            rating,
            JSON.stringify(tags),
            m.updatedAt || now
          );
        }

        for (const a of clean.albums) {
          upsertFullAlbumStmt.run(
            a.id,
            a.name,
            a.description,
            a.color,
            a.createdAt || now,
            a.updatedAt || now
          );
        }

        for (const item of clean.albumItems) {
          upsertAlbumItemStmt.run(
            item.albumId,
            item.metaKey,
            item.scope,
            item.filename,
            item.relativePath,
            item.sizeBytes || 0,
            item.mediaKind || 'image',
            item.addedAt || now
          );
        }

        if (clean.hasPixelBlastScope) {
          // Preserve existing local image blobs for matching card IDs so restoring metadata never silently erases cached images.
          const preservedBlobs = new Map<string, { mimeType: string; bytes: Uint8Array }>();
          if (restoreMode === 'replace') {
            const incomingIds = new Set(clean.pixelBlastCards.map((c) => c.id));
            if (incomingIds.size > 0) {
              const existingBlobRows = db
                .prepare(
                  'SELECT id, mime_type, image_bytes FROM pixel_blast_cards WHERE image_bytes IS NOT NULL AND length(image_bytes) > 0'
                )
                .all() as Array<{ id: string; mime_type: string; image_bytes: Uint8Array }>;
              for (const row of existingBlobRows) {
                if (incomingIds.has(row.id) && row.image_bytes && row.image_bytes.byteLength > 0) {
                  preservedBlobs.set(row.id, {
                    mimeType: row.mime_type || '',
                    bytes: new Uint8Array(row.image_bytes),
                  });
                }
              }
            }
            db.exec('DELETE FROM pixel_blast_cards;');
            db.exec('DELETE FROM pixel_blast_decks;');
          }

          if (clean.pixelBlastDecks.length > 0) {
            for (const deck of clean.pixelBlastDecks) {
              upsertPbDeckStmt.run(
                deck.id,
                deck.name,
                deck.sortOrder,
                deck.createdAt || now,
                deck.updatedAt || now
              );
            }
          } else {
            // Ensure at least the default deck exists when replacing or inserting cards without an explicit decks list.
            db.prepare(
              'INSERT OR IGNORE INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            ).run(
              DEFAULT_PIXEL_BLAST_DECK_ID,
              DEFAULT_PIXEL_BLAST_DECK_NAME,
              0,
              now,
              now
            );
          }

          for (const card of clean.pixelBlastCards) {
            const preserved = preservedBlobs.get(card.id) || null;
            upsertPbCardMetaStmt.run(
              card.id,
              card.deckId,
              card.title,
              card.sourceLabel,
              card.sourceKind,
              card.filename,
              preserved?.mimeType || card.mimeType,
              preserved?.bytes ?? null,
              card.externalUrl,
              card.width ?? null,
              card.height ?? null,
              card.sortOrder,
              card.createdAt || now
            );
          }
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return {
        mode: restoreMode,
        restoredSettings: clean.settings.length,
        restoredMeta: clean.galleryMeta.length,
        restoredAlbums: clean.albums.length,
        restoredAlbumItems: clean.albumItems.length,
        restoredPixelBlastDecks: clean.hasPixelBlastScope ? clean.pixelBlastDecks.length : 0,
        restoredPixelBlastCards: clean.hasPixelBlastScope ? clean.pixelBlastCards.length : 0,
        skippedEntries: clean.skippedEntries,
      };
    },

    searchWorkspaceStorage(rawQuery, rawLimit = 20) {
      const q = sanitizeSearchQuery(rawQuery);
      if (!q) return [];
      const limit = Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.round(rawLimit || 20)));
      const pattern = `%${escapeLikePattern(q)}%`;
      const results: WorkspaceSearchResult[] = [];
      const lowerQ = q.toLowerCase();

      // 1. Virtual Albums matching name or description
      const albumRows = db
        .prepare(`
          SELECT a.id, a.name, a.description, a.color, COUNT(i.meta_key) AS item_count
          FROM virtual_albums a
          LEFT JOIN album_items i ON i.album_id = a.id
          WHERE a.name LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\'
          GROUP BY a.id
          ORDER BY a.updated_at DESC
          LIMIT 8
        `)
        .all(pattern, pattern) as Array<{
        id: string;
        name: string;
        description: string;
        color: string;
        item_count: number;
      }>;
      for (const row of albumRows) {
        results.push({
          id: `album:${row.id}`,
          kind: 'album',
          title: row.name,
          subtitle: row.description
            ? `${row.description} · ${row.item_count} item(s)`
            : `Virtual album · ${row.item_count} item(s)`,
          scope: 'all',
          albumId: row.id,
          queryText: '',
          itemCount: Number(row.item_count || 0),
          color: row.color || '#2563EB',
        });
      }

      // 2. Tags from gallery_metadata
      const tagRows = db
        .prepare(`
          SELECT scope, tags_json
          FROM gallery_metadata
          WHERE tags_json LIKE ? ESCAPE '\\'
          LIMIT 120
        `)
        .all(pattern) as Array<{ scope: string; tags_json: string }>;
      const tagCounts = new Map<string, { count: number; scope: string }>();
      for (const row of tagRows) {
        try {
          const tags = sanitizeTagsArray(JSON.parse(row.tags_json || '[]'));
          for (const t of tags) {
            if (!t.includes(lowerQ)) continue;
            const prev = tagCounts.get(t);
            tagCounts.set(t, {
              count: (prev?.count || 0) + 1,
              scope: prev?.scope || row.scope || 'local',
            });
          }
        } catch {
          // ignore malformed row
        }
      }
      for (const [tag, info] of Array.from(tagCounts.entries()).slice(0, 8)) {
        results.push({
          id: `tag:${tag}`,
          kind: 'tag',
          title: `#${tag}`,
          subtitle: `Tag across ${info.count} saved item(s)`,
          scope: info.scope,
          tag,
          queryText: tag,
          itemCount: info.count,
        });
      }

      // 3. Saved files inside albums & metadata paths
      const fileRows = db
        .prepare(`
          SELECT i.meta_key, i.scope, i.filename, i.relative_path, i.album_id, a.name AS album_name
          FROM album_items i
          INNER JOIN virtual_albums a ON a.id = i.album_id
          WHERE i.filename LIKE ? ESCAPE '\\' OR i.relative_path LIKE ? ESCAPE '\\' OR i.scope LIKE ? ESCAPE '\\'
          ORDER BY i.added_at DESC
          LIMIT ?
        `)
        .all(pattern, pattern, pattern, limit) as Array<{
        meta_key: string;
        scope: string;
        filename: string;
        relative_path: string;
        album_id: string;
        album_name: string;
      }>;
      const seenFiles = new Set<string>();
      for (const row of fileRows) {
        if (seenFiles.has(row.meta_key)) continue;
        seenFiles.add(row.meta_key);
        results.push({
          id: `file:${row.meta_key}`,
          kind: 'file',
          title: row.filename,
          subtitle: `${row.album_name} · ${row.relative_path}`,
          scope: row.scope,
          albumId: row.album_id,
          metaKey: row.meta_key,
          queryText: row.filename,
        });
        if (results.length >= limit) break;
      }

      // Include matching metadata keys not already in album_items
      if (results.length < limit) {
        const metaKeyRows = db
          .prepare(`
            SELECT meta_key, scope, rating, starred
            FROM gallery_metadata
            WHERE meta_key LIKE ? ESCAPE '\\'
            ORDER BY updated_at DESC
            LIMIT ?
          `)
          .all(pattern, limit - results.length) as Array<{
          meta_key: string;
          scope: string;
          rating: number;
          starred: number | null;
        }>;
        for (const row of metaKeyRows) {
          if (seenFiles.has(row.meta_key)) continue;
          seenFiles.add(row.meta_key);
          const parts = row.meta_key.split('::');
          const relPath = parts[1] || row.meta_key;
          const filename = relPath.split('/').pop() || relPath;
          const badges: string[] = [];
          if (row.starred === 1) badges.push('Starred');
          if (row.rating > 0) badges.push(`${row.rating}★`);
          results.push({
            id: `meta:${row.meta_key}`,
            kind: 'file',
            title: filename,
            subtitle: `${badges.length > 0 ? badges.join(' · ') + ' · ' : ''}${relPath}`,
            scope: row.scope,
            metaKey: row.meta_key,
            queryText: filename,
          });
          if (results.length >= limit) break;
        }
      }

      return results.slice(0, limit);
    },

    listPixelBlastDecks() {
      ensureAtLeastOneDeck();
      const rows = db
        .prepare(`
          SELECT
            d.id,
            d.name,
            d.sort_order,
            d.created_at,
            d.updated_at,
            COUNT(c.id) AS card_count
          FROM pixel_blast_decks d
          LEFT JOIN pixel_blast_cards c ON c.deck_id = d.id
          GROUP BY d.id
          ORDER BY d.sort_order ASC, d.created_at ASC
          LIMIT ?
        `)
        .all(MAX_PIXEL_BLAST_DECKS) as Array<{
        id: string;
        name: string;
        sort_order: number;
        created_at: number;
        updated_at: number;
        card_count: number;
      }>;
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: Number(row.sort_order) || 0,
        cardCount: Number(row.card_count) || 0,
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));
    },

    createPixelBlastDeck(rawName) {
      ensureAtLeastOneDeck();
      const name = sanitizePixelBlastDeckName(rawName);
      if (!name) {
        throw new SqliteAuthError('Deck name is required.', 400);
      }
      const countRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
        | { c: number }
        | undefined;
      if (Number(countRow?.c || 0) >= MAX_PIXEL_BLAST_DECKS) {
        throw new SqliteAuthError(`You can create up to ${MAX_PIXEL_BLAST_DECKS} image decks.`, 400);
      }
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM pixel_blast_decks')
        .get() as { max_order: number } | undefined;
      const sortOrder = Number(maxRow?.max_order ?? -1) + 1;
      const now = Date.now();
      const id = `pbdeck_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      db.prepare(
        'INSERT INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, name, sortOrder, now, now);
      return {
        id,
        name,
        sortOrder,
        cardCount: 0,
        createdAt: now,
        updatedAt: now,
      };
    },

    renamePixelBlastDeck(deckId, rawName) {
      if (!isValidPixelBlastDeckId(deckId)) return null;
      const name = sanitizePixelBlastDeckName(rawName);
      if (!name) {
        throw new SqliteAuthError('Deck name cannot be empty.', 400);
      }
      const now = Date.now();
      const result = db
        .prepare('UPDATE pixel_blast_decks SET name = ?, updated_at = ? WHERE id = ?')
        .run(name, now, deckId.trim());
      if (Number(result.changes || 0) === 0) return null;
      return this.listPixelBlastDecks().find((d) => d.id === deckId.trim()) || null;
    },

    reorderPixelBlastDecks(orderedIds) {
      if (!Array.isArray(orderedIds)) {
        return this.listPixelBlastDecks();
      }
      const existing = (
        db
          .prepare('SELECT id FROM pixel_blast_decks ORDER BY sort_order ASC, created_at ASC')
          .all() as Array<{ id: string }>
      ).map((r) => r.id);
      const existingSet = new Set(existing);
      const seen = new Set<string>();
      const finalOrder: string[] = [];
      for (const rawId of orderedIds) {
        if (!isValidPixelBlastDeckId(rawId)) continue;
        const clean = rawId.trim();
        if (existingSet.has(clean) && !seen.has(clean)) {
          seen.add(clean);
          finalOrder.push(clean);
        }
      }
      for (const id of existing) {
        if (!seen.has(id)) finalOrder.push(id);
      }
      const stmt = db.prepare('UPDATE pixel_blast_decks SET sort_order = ? WHERE id = ?');
      db.exec('BEGIN');
      try {
        finalOrder.forEach((id, idx) => stmt.run(idx, id));
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this.listPixelBlastDecks();
    },

    deletePixelBlastDeck(deckId) {
      if (!isValidPixelBlastDeckId(deckId)) {
        throw new SqliteAuthError('Invalid deck ID.', 400);
      }
      const cleanId = deckId.trim();
      const totalRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
        | { c: number }
        | undefined;
      if (Number(totalRow?.c || 0) <= 1) {
        throw new SqliteAuthError('At least one image deck must remain.', 400);
      }
      const exists = db.prepare('SELECT id FROM pixel_blast_decks WHERE id = ?').get(cleanId) as
        | { id: string }
        | undefined;
      if (!exists) {
        return { deleted: false, decks: this.listPixelBlastDecks() };
      }

      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM pixel_blast_cards WHERE deck_id = ?').run(cleanId);
        db.prepare('DELETE FROM pixel_blast_decks WHERE id = ?').run(cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { deleted: true, decks: this.listPixelBlastDecks() };
    },

    listPixelBlastCards(deckId) {
      const hasDeckFilter = typeof deckId === 'string' && isValidPixelBlastDeckId(deckId);
      const cleanDeckId = hasDeckFilter ? deckId.trim() : null;
      const rows = (
        cleanDeckId
          ? db
              .prepare(`
                SELECT
                  id,
                  deck_id,
                  title,
                  source_label,
                  source_kind,
                  filename,
                  mime_type,
                  (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob,
                  external_url,
                  width,
                  height,
                  sort_order,
                  created_at
                FROM pixel_blast_cards
                WHERE deck_id = ?
                ORDER BY sort_order ASC, created_at DESC
                LIMIT ?
              `)
              .all(cleanDeckId, MAX_PIXEL_BLAST_CARDS)
          : db
              .prepare(`
                SELECT
                  id,
                  deck_id,
                  title,
                  source_label,
                  source_kind,
                  filename,
                  mime_type,
                  (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob,
                  external_url,
                  width,
                  height,
                  sort_order,
                  created_at
                FROM pixel_blast_cards
                ORDER BY deck_id ASC, sort_order ASC, created_at DESC
                LIMIT ?
              `)
              .all(MAX_PIXEL_BLAST_CARDS * MAX_PIXEL_BLAST_DECKS)
      ) as Array<{
        id: string;
        deck_id: string;
        title: string;
        source_label: string;
        source_kind: string;
        filename: string;
        mime_type: string;
        has_blob: number;
        external_url: string;
        width: number | null;
        height: number | null;
        sort_order: number;
        created_at: number;
      }>;

      return rows.map((row) => {
        const resolvedUrl =
          row.has_blob === 1
            ? `/api/storage/pixel-blast-cards/${encodeURIComponent(row.id)}`
            : row.external_url;
        const sourceKind: PixelBlastSavedCardMeta['sourceKind'] =
          row.source_kind === 'curated' ||
          row.source_kind === 'capture' ||
          row.source_kind === 'tray'
            ? row.source_kind
            : 'upload';
        return {
          id: row.id,
          deckId: normalizePixelBlastDeckId(row.deck_id),
          title: row.title,
          sourceLabel: row.source_label || 'Saved Card',
          sourceKind,
          filename: row.filename || 'image.jpg',
          url: resolvedUrl,
          thumbnailUrl: resolvedUrl,
          ...(typeof row.width === 'number' && row.width > 0 ? { width: row.width } : {}),
          ...(typeof row.height === 'number' && row.height > 0 ? { height: row.height } : {}),
          sortOrder: Number(row.sort_order) || 0,
          createdAt: Number(row.created_at) || 0,
        };
      });
    },

    getPixelBlastCardBinary(id) {
      if (!isValidPixelBlastCardId(id)) return null;
      const row = db
        .prepare(
          'SELECT mime_type, image_bytes, filename FROM pixel_blast_cards WHERE id = ?'
        )
        .get(id.trim()) as
        | { mime_type: string; image_bytes: Uint8Array | null; filename: string }
        | undefined;
      if (!row || !row.image_bytes || row.image_bytes.byteLength === 0) return null;
      const safeMime = normalizeSafePixelBlastMime(row.mime_type, row.filename);
      if (!safeMime) return null;
      return {
        mimeType: safeMime,
        bytes: row.image_bytes,
        filename: row.filename || 'image.jpg',
      };
    },

    upsertPixelBlastCards(cards) {
      ensureAtLeastOneDeck();
      if (!Array.isArray(cards) || cards.length === 0) {
        return this.listPixelBlastCards();
      }
      const existingDecks = this.listPixelBlastDecks();
      const existingDeckSet = new Set(existingDecks.map((d) => d.id));
      const fallbackDeckId = existingDecks[0]?.id || DEFAULT_PIXEL_BLAST_DECK_ID;
      const now = Date.now();
      const validated: Array<{
        id: string;
        deckId: string;
        title: string;
        sourceLabel: string;
        sourceKind: string;
        filename: string;
        mimeType: string;
        imageBytes: Uint8Array | null;
        externalUrl: string;
        width: number | null;
        height: number | null;
      }> = [];

      for (const raw of cards.slice(0, MAX_PIXEL_BLAST_CARDS)) {
        if (!isValidPixelBlastCardId(raw?.id)) {
          throw new SqliteAuthError('Invalid Pixel Blast card ID.', 400);
        }
        const requestedDeckId = normalizePixelBlastDeckId(raw.deckId);
        const deckId = existingDeckSet.has(requestedDeckId) ? requestedDeckId : fallbackDeckId;
        const filename = String(raw.filename || 'image.jpg').trim().slice(0, 180) || 'image.jpg';
        const title =
          String(raw.title || filename.replace(/\.[^.]+$/, '') || 'Saved Artwork')
            .trim()
            .slice(0, 160) || 'Saved Artwork';
        const sourceLabel = String(raw.sourceLabel || 'Uploaded Image').trim().slice(0, 80) || 'Uploaded Image';
        const sourceKind =
          raw.sourceKind === 'curated' ||
          raw.sourceKind === 'capture' ||
          raw.sourceKind === 'tray'
            ? raw.sourceKind
            : 'upload';
        const width =
          typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
            ? Math.round(raw.width)
            : null;
        const height =
          typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
            ? Math.round(raw.height)
            : null;

        if (raw.imageBytes && raw.imageBytes.byteLength > 0) {
          if (raw.imageBytes.byteLength > MAX_PIXEL_BLAST_CARD_BYTES) {
            throw new SqliteAuthError('Image file exceeds the 10 MB card limit.', 413);
          }
          const safeMime = normalizeSafePixelBlastMime(raw.mimeType, filename);
          if (!safeMime) {
            throw new SqliteAuthError('Unsupported image format for card storage.', 400);
          }
          validated.push({
            id: raw.id.trim(),
            deckId,
            title,
            sourceLabel,
            sourceKind,
            filename,
            mimeType: safeMime,
            imageBytes: raw.imageBytes,
            externalUrl: '',
            width,
            height,
          });
        } else if (isSafePixelBlastExternalUrl(raw.externalUrl)) {
          validated.push({
            id: raw.id.trim(),
            deckId,
            title,
            sourceLabel,
            sourceKind,
            filename,
            mimeType: '',
            imageBytes: null,
            externalUrl: raw.externalUrl.trim(),
            width,
            height,
          });
        } else {
          throw new SqliteAuthError('Card must contain valid image bytes or a safe image URL.', 400);
        }
      }

      const upsertStmt = db.prepare(`
        INSERT INTO pixel_blast_cards (
          id, deck_id, title, source_label, source_kind, filename, mime_type,
          image_bytes, external_url, width, height, sort_order, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deck_id = excluded.deck_id,
          title = excluded.title,
          source_label = excluded.source_label,
          source_kind = excluded.source_kind,
          filename = excluded.filename,
          mime_type = CASE WHEN excluded.image_bytes IS NOT NULL THEN excluded.mime_type ELSE pixel_blast_cards.mime_type END,
          image_bytes = COALESCE(excluded.image_bytes, pixel_blast_cards.image_bytes),
          external_url = CASE WHEN excluded.image_bytes IS NOT NULL THEN '' ELSE excluded.external_url END,
          width = COALESCE(excluded.width, pixel_blast_cards.width),
          height = COALESCE(excluded.height, pixel_blast_cards.height),
          sort_order = excluded.sort_order
      `);

      // Group inserts per deck so shifting/capping in one deck doesn't affect other decks
      const byDeck = new Map<string, typeof validated>();
      for (const c of validated) {
        const list = byDeck.get(c.deckId) || [];
        list.push(c);
        byDeck.set(c.deckId, list);
      }

      db.exec('BEGIN');
      try {
        for (const [deckId, batch] of byDeck.entries()) {
          db.prepare('UPDATE pixel_blast_cards SET sort_order = sort_order + ? WHERE deck_id = ?').run(
            batch.length,
            deckId
          );

          batch.forEach((c, idx) => {
            upsertStmt.run(
              c.id,
              c.deckId,
              c.title,
              c.sourceLabel,
              c.sourceKind,
              c.filename,
              c.mimeType,
              c.imageBytes,
              c.externalUrl,
              c.width,
              c.height,
              idx,
              now
            );
          });

          const deckCardIds = (
            db
              .prepare(
                'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
              )
              .all(deckId) as Array<{ id: string }>
          ).map((r) => r.id);

          if (deckCardIds.length > MAX_PIXEL_BLAST_CARDS) {
            const toDelete = deckCardIds.slice(MAX_PIXEL_BLAST_CARDS);
            const delStmt = db.prepare('DELETE FROM pixel_blast_cards WHERE id = ?');
            for (const dropId of toDelete) {
              delStmt.run(dropId);
            }
          }

          const keptIds = deckCardIds.slice(0, MAX_PIXEL_BLAST_CARDS);
          const renumberStmt = db.prepare(
            'UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?'
          );
          keptIds.forEach((cardId, idx) => {
            renumberStmt.run(idx, cardId);
          });

          db.prepare('UPDATE pixel_blast_decks SET updated_at = ? WHERE id = ?').run(now, deckId);
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return this.listPixelBlastCards();
    },

    reorderPixelBlastCards(orderedIds, deckId) {
      if (!Array.isArray(orderedIds)) {
        return this.listPixelBlastCards(deckId);
      }

      let resolvedDeckId =
        typeof deckId === 'string' && isValidPixelBlastDeckId(deckId) ? deckId.trim() : null;
      if (!resolvedDeckId) {
        for (const rawId of orderedIds) {
          if (!isValidPixelBlastCardId(rawId)) continue;
          const hit = db
            .prepare('SELECT deck_id FROM pixel_blast_cards WHERE id = ?')
            .get(rawId.trim()) as { deck_id: string } | undefined;
          if (hit?.deck_id) {
            resolvedDeckId = hit.deck_id;
            break;
          }
        }
      }
      if (!resolvedDeckId) {
        return this.listPixelBlastCards();
      }

      const existing = (
        db
          .prepare(
            'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
          )
          .all(resolvedDeckId) as Array<{ id: string }>
      ).map((r) => r.id);
      const existingSet = new Set(existing);
      const seen = new Set<string>();
      const finalOrder: string[] = [];

      for (const rawId of orderedIds) {
        if (!isValidPixelBlastCardId(rawId)) continue;
        const clean = rawId.trim();
        if (existingSet.has(clean) && !seen.has(clean)) {
          seen.add(clean);
          finalOrder.push(clean);
        }
      }
      for (const id of existing) {
        if (!seen.has(id)) {
          finalOrder.push(id);
        }
      }

      const stmt = db.prepare('UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?');
      db.exec('BEGIN');
      try {
        finalOrder.forEach((id, idx) => {
          stmt.run(idx, id);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return this.listPixelBlastCards();
    },

    movePixelBlastCardToDeck(cardId, targetDeckId) {
      if (!isValidPixelBlastCardId(cardId) || !isValidPixelBlastDeckId(targetDeckId)) {
        throw new SqliteAuthError('Valid card ID and target deck ID are required.', 400);
      }
      const cleanCardId = cardId.trim();
      const cleanTargetDeckId = targetDeckId.trim();
      const card = db
        .prepare('SELECT id, deck_id FROM pixel_blast_cards WHERE id = ?')
        .get(cleanCardId) as { id: string; deck_id: string } | undefined;
      if (!card) {
        throw new SqliteAuthError('Image card not found.', 404);
      }
      const targetDeck = db
        .prepare('SELECT id FROM pixel_blast_decks WHERE id = ?')
        .get(cleanTargetDeckId) as { id: string } | undefined;
      if (!targetDeck) {
        throw new SqliteAuthError('Target deck not found.', 404);
      }
      if (card.deck_id === cleanTargetDeckId) {
        return this.listPixelBlastCards();
      }

      const now = Date.now();
      db.exec('BEGIN');
      try {
        db.prepare('UPDATE pixel_blast_cards SET sort_order = sort_order + 1 WHERE deck_id = ?').run(
          cleanTargetDeckId
        );
        db.prepare('UPDATE pixel_blast_cards SET deck_id = ?, sort_order = 0 WHERE id = ?').run(
          cleanTargetDeckId,
          cleanCardId
        );
        db.prepare('UPDATE pixel_blast_decks SET updated_at = ? WHERE id IN (?, ?)').run(
          now,
          card.deck_id,
          cleanTargetDeckId
        );

        const renumberStmt = db.prepare('UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?');
        for (const dId of [card.deck_id, cleanTargetDeckId]) {
          const ids = (
            db
              .prepare(
                'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
              )
              .all(dId) as Array<{ id: string }>
          ).map((r) => r.id);
          ids.slice(0, MAX_PIXEL_BLAST_CARDS).forEach((id, idx) => renumberStmt.run(idx, id));
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return this.listPixelBlastCards();
    },

    deletePixelBlastCard(id) {
      if (!isValidPixelBlastCardId(id)) return false;
      const result = db.prepare('DELETE FROM pixel_blast_cards WHERE id = ?').run(id.trim());
      return Number(result.changes || 0) > 0;
    },

    replaceGalleryFolderFiles(entries, replaceExisting = true) {
      if (!Array.isArray(entries)) {
        return [];
      }

      const now = Date.now();
      const validated: Array<{
        id: string;
        folderName: string;
        relativePath: string;
        filename: string;
        mimeType: string;
        fileBytes: Uint8Array;
        sizeBytes: number;
        isInlineSafe: boolean;
      }> = [];

      for (const raw of entries.slice(0, MAX_GALLERY_FOLDER_FILES)) {
        if (!isValidGalleryFolderFileId(raw?.id)) {
          throw new SqliteAuthError('Invalid gallery file ID.', 400);
        }
        if (!raw.fileBytes || raw.fileBytes.byteLength === 0) {
          continue;
        }
        if (raw.fileBytes.byteLength > MAX_GALLERY_FOLDER_FILE_BYTES) {
          throw new SqliteAuthError('Gallery file exceeds the 25 MB per-file storage limit.', 413);
        }

        const filename = String(raw.filename || 'file').trim().slice(0, 220) || 'file';
        const relativePath =
          String(raw.relativePath || filename)
            .trim()
            .replace(/\\/g, '/')
            .replace(/^\/+/, '')
            .slice(0, 360) || filename;
        const folderName = String(raw.folderName || '').trim().slice(0, 160);
        const { mimeType, isInlineSafe } = classifyGalleryFolderFileMime(raw.mimeType, filename);

        validated.push({
          id: raw.id.trim(),
          folderName,
          relativePath,
          filename,
          mimeType,
          fileBytes: raw.fileBytes,
          sizeBytes: raw.fileBytes.byteLength,
          isInlineSafe,
        });
      }

      const upsertStmt = db.prepare(`
        INSERT INTO gallery_folder_files (
          id, folder_name, relative_path, filename, mime_type,
          file_bytes, size_bytes, is_inline_safe, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          folder_name = excluded.folder_name,
          relative_path = excluded.relative_path,
          filename = excluded.filename,
          mime_type = excluded.mime_type,
          file_bytes = excluded.file_bytes,
          size_bytes = excluded.size_bytes,
          is_inline_safe = excluded.is_inline_safe,
          created_at = excluded.created_at
      `);

      db.exec('BEGIN');
      try {
        if (replaceExisting) {
          db.exec('DELETE FROM gallery_folder_files;');
        } else {
          const existingCountRow = db
            .prepare('SELECT COUNT(*) AS c FROM gallery_folder_files')
            .get() as { c: number } | undefined;
          const existingCount = Number(existingCountRow?.c || 0);
          if (existingCount + validated.length > MAX_GALLERY_FOLDER_FILES) {
            const room = Math.max(0, MAX_GALLERY_FOLDER_FILES - existingCount);
            validated.splice(room);
          }
        }

        for (const item of validated) {
          upsertStmt.run(
            item.id,
            item.folderName,
            item.relativePath,
            item.filename,
            item.mimeType,
            item.fileBytes,
            item.sizeBytes,
            item.isInlineSafe ? 1 : 0,
            now
          );
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return validated.map((item) => ({
        id: item.id,
        filename: item.filename,
        relativePath: item.relativePath,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        isInlineSafe: item.isInlineSafe,
        url: `/api/storage/gallery-files/${encodeURIComponent(item.id)}`,
      }));
    },

    getGalleryFolderCacheStats() {
      const row = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM gallery_folder_files')
        .get() as { c: number; bytes: number } | undefined;
      return {
        fileCount: Number(row?.c || 0),
        totalBytes: Number(row?.bytes || 0),
      };
    },

    clearGalleryFolderFiles() {
      const result = db.prepare('DELETE FROM gallery_folder_files').run();
      return Number(result.changes || 0);
    },

    getGalleryFolderFileBinary(id) {
      if (!isValidGalleryFolderFileId(id)) return null;
      const row = db
        .prepare(
          'SELECT mime_type, file_bytes, filename, is_inline_safe FROM gallery_folder_files WHERE id = ?'
        )
        .get(id.trim()) as
        | {
            mime_type: string;
            file_bytes: Uint8Array | null;
            filename: string;
            is_inline_safe: number;
          }
        | undefined;
      if (!row || !row.file_bytes || row.file_bytes.byteLength === 0) return null;
      const classified = classifyGalleryFolderFileMime(row.mime_type, row.filename);
      const isInlineSafe = row.is_inline_safe === 1 && classified.isInlineSafe;
      return {
        mimeType: isInlineSafe ? classified.mimeType : 'application/octet-stream',
        bytes: row.file_bytes,
        filename: row.filename || 'file',
        isInlineSafe,
      };
    },

    saveStudioAssets(scope, entries, replaceScope = false) {
      if (!isValidStudioAssetScope(scope)) {
        throw new SqliteAuthError('Invalid studio asset scope.', 400);
      }
      if (!Array.isArray(entries) || entries.length === 0) {
        return [];
      }

      const now = Date.now();
      const validated: Array<{
        id: string;
        scope: StudioAssetScope;
        filename: string;
        mimeType: string;
        assetBytes: Uint8Array;
        sizeBytes: number;
        isInlineSafe: boolean;
      }> = [];

      for (const raw of entries.slice(0, MAX_STUDIO_ASSETS_PER_SCOPE)) {
        if (!isValidStudioAssetId(raw?.id)) {
          throw new SqliteAuthError('Invalid studio asset ID.', 400);
        }
        if (!raw.assetBytes || raw.assetBytes.byteLength === 0) {
          continue;
        }
        if (raw.assetBytes.byteLength > MAX_STUDIO_ASSET_BYTES) {
          throw new SqliteAuthError('Studio asset exceeds the 25 MB per-file storage limit.', 413);
        }
        const filename = String(raw.filename || 'asset.png').trim().slice(0, 220) || 'asset.png';
        const { mimeType, isInlineSafe } = classifyGalleryFolderFileMime(raw.mimeType, filename);
        validated.push({
          id: raw.id.trim(),
          scope,
          filename,
          mimeType,
          assetBytes: raw.assetBytes,
          sizeBytes: raw.assetBytes.byteLength,
          isInlineSafe,
        });
      }

      if (validated.length === 0) {
        return [];
      }

      const upsertStmt = db.prepare(`
        INSERT INTO studio_assets (
          id, scope, filename, mime_type, size_bytes, is_inline_safe, asset_bytes, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          scope = excluded.scope,
          filename = excluded.filename,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          is_inline_safe = excluded.is_inline_safe,
          asset_bytes = excluded.asset_bytes,
          created_at = excluded.created_at
      `);

      db.exec('BEGIN');
      try {
        if (replaceScope) {
          db.prepare('DELETE FROM studio_assets WHERE scope = ?').run(scope);
        }
        for (const item of validated) {
          upsertStmt.run(
            item.id,
            item.scope,
            item.filename,
            item.mimeType,
            item.sizeBytes,
            item.isInlineSafe ? 1 : 0,
            item.assetBytes,
            now
          );
        }

        // Enforce per-scope cap cleanly by evicting oldest rows beyond MAX_STUDIO_ASSETS_PER_SCOPE
        const scopeIds = (
          db
            .prepare(
              'SELECT id FROM studio_assets WHERE scope = ? ORDER BY created_at DESC'
            )
            .all(scope) as Array<{ id: string }>
        ).map((r) => r.id);
        if (scopeIds.length > MAX_STUDIO_ASSETS_PER_SCOPE) {
          const dropStmt = db.prepare('DELETE FROM studio_assets WHERE id = ?');
          for (const dropId of scopeIds.slice(MAX_STUDIO_ASSETS_PER_SCOPE)) {
            dropStmt.run(dropId);
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return validated.map((item) => ({
        id: item.id,
        scope: item.scope,
        filename: item.filename,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        isInlineSafe: item.isInlineSafe,
        url: `/api/storage/studio-assets/${encodeURIComponent(item.id)}`,
        createdAt: now,
      }));
    },

    clearStudioAssets(scope) {
      if (!isValidStudioAssetScope(scope)) return 0;
      const result = db.prepare('DELETE FROM studio_assets WHERE scope = ?').run(scope);
      return Number(result.changes || 0);
    },

    getStudioAssetBinary(id) {
      if (!isValidStudioAssetId(id)) return null;
      const row = db
        .prepare(
          'SELECT scope, mime_type, asset_bytes, filename, is_inline_safe FROM studio_assets WHERE id = ?'
        )
        .get(id.trim()) as
        | {
            scope: string;
            mime_type: string;
            asset_bytes: Uint8Array | null;
            filename: string;
            is_inline_safe: number;
          }
        | undefined;
      if (!row || !row.asset_bytes || row.asset_bytes.byteLength === 0) return null;
      if (!isValidStudioAssetScope(row.scope)) return null;
      const classified = classifyGalleryFolderFileMime(row.mime_type, row.filename);
      const isInlineSafe = row.is_inline_safe === 1 && classified.isInlineSafe;
      return {
        scope: row.scope,
        mimeType: isInlineSafe ? classified.mimeType : 'application/octet-stream',
        bytes: row.asset_bytes,
        filename: row.filename || 'asset',
        isInlineSafe,
      };
    },

    getVisualIndexEntries(itemKeys, scope) {
      const parseRow = (row: {
        item_key: string;
        scope: string;
        filename: string;
        content_hash: string;
        fingerprint_json: string;
        embedding_model: string;
        embedding_blob: Uint8Array | null;
        caption: string;
        tags_json: string;
        dominant_colors_json: string;
        updated_at: number;
      }): VisualIndexEntry | null => {
        try {
          const parsedFp = sanitizeVisualFingerprint(JSON.parse(row.fingerprint_json));
          if (!parsedFp) return null;
          const tags = sanitizeTagsArray(JSON.parse(row.tags_json || '[]'));
          const colorsRaw = JSON.parse(row.dominant_colors_json || '[]');
          const dominantColors = Array.isArray(colorsRaw)
            ? colorsRaw
                .filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
                .slice(0, 3)
            : parsedFp.dominantColors;
          return {
            itemKey: row.item_key,
            scope: row.scope,
            filename: row.filename,
            contentHash: row.content_hash,
            fingerprint: parsedFp,
            embeddingModel: row.embedding_model || '',
            embedding: deserializeVectorFromBuffer(row.embedding_blob),
            caption: row.caption || '',
            tags,
            dominantColors,
            updatedAt: Number(row.updated_at || 0),
          };
        } catch {
          return null;
        }
      };

      type RawVisualRow = Parameters<typeof parseRow>[0];
      const safeScope = scope ? sanitizeScope(scope) : '';

      if (Array.isArray(itemKeys) && itemKeys.length > 0) {
        const cleanKeys = Array.from(
          new Set(itemKeys.map((k) => sanitizeMetaKey(k)).filter((k): k is string => Boolean(k)))
        ).slice(0, 500);
        if (cleanKeys.length === 0) return [];
        const placeholders = cleanKeys.map(() => '?').join(',');
        const stmt = safeScope
          ? db.prepare(
              `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
               FROM visual_search_index WHERE scope = ? AND item_key IN (${placeholders})`
            )
          : db.prepare(
              `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
               FROM visual_search_index WHERE item_key IN (${placeholders})`
            );
        const rows = (safeScope ? stmt.all(safeScope, ...cleanKeys) : stmt.all(...cleanKeys)) as RawVisualRow[];
        return rows.map(parseRow).filter((r): r is VisualIndexEntry => Boolean(r));
      }

      const stmt = safeScope
        ? db.prepare(
            `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
             FROM visual_search_index WHERE scope = ? ORDER BY updated_at DESC LIMIT 2000`
          )
        : db.prepare(
            `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
             FROM visual_search_index ORDER BY updated_at DESC LIMIT 2000`
          );
      const rows = (safeScope ? stmt.all(safeScope) : stmt.all()) as RawVisualRow[];
      return rows.map(parseRow).filter((r): r is VisualIndexEntry => Boolean(r));
    },

    upsertVisualIndexEntries(entries) {
      if (!Array.isArray(entries) || entries.length === 0) return 0;
      const now = Date.now();
      const stmt = db.prepare(`
        INSERT INTO visual_search_index (
          item_key, scope, filename, content_hash, fingerprint_json,
          embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_key) DO UPDATE SET
          scope = excluded.scope,
          filename = excluded.filename,
          content_hash = excluded.content_hash,
          fingerprint_json = excluded.fingerprint_json,
          embedding_model = CASE
            WHEN excluded.embedding_blob IS NOT NULL THEN excluded.embedding_model
            ELSE visual_search_index.embedding_model
          END,
          embedding_blob = COALESCE(excluded.embedding_blob, visual_search_index.embedding_blob),
          caption = CASE WHEN excluded.caption != '' THEN excluded.caption ELSE visual_search_index.caption END,
          tags_json = CASE WHEN excluded.tags_json != '[]' THEN excluded.tags_json ELSE visual_search_index.tags_json END,
          dominant_colors_json = excluded.dominant_colors_json,
          updated_at = excluded.updated_at
      `);

      let written = 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const entry of entries.slice(0, 200)) {
          const itemKey = sanitizeMetaKey(entry.itemKey);
          const cleanFp = sanitizeVisualFingerprint(entry.fingerprint);
          if (!itemKey || !cleanFp) continue;
          const scope = sanitizeScope(entry.scope || 'local');
          const filename = String(entry.filename || '').slice(0, 260);
          const contentHash = String(entry.contentHash || '').replace(/[^a-f0-9]/gi, '').slice(0, 64).toLowerCase();
          const embeddingModel = String(entry.embeddingModel || '').slice(0, 80);
          const embeddingBlob =
            Array.isArray(entry.embedding) && entry.embedding.length > 0 && entry.embedding.length <= 4096
              ? serializeVectorToBuffer(entry.embedding)
              : null;
          const caption = String(entry.caption || '').slice(0, 1000);
          const tags = sanitizeTagsArray(entry.tags || []);
          const dominantColors = (entry.dominantColors || cleanFp.dominantColors)
            .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
            .slice(0, 3);

          stmt.run(
            itemKey,
            scope,
            filename,
            contentHash,
            JSON.stringify(cleanFp),
            embeddingModel,
            embeddingBlob,
            caption,
            JSON.stringify(tags),
            JSON.stringify(dominantColors),
            now
          );
          written += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return written;
    },

    getVisualIndexStats(scope) {
      const safeScope = scope ? sanitizeScope(scope) : '';
      const row = (
        safeScope
          ? db
              .prepare(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN embedding_blob IS NOT NULL AND length(embedding_blob) > 0 THEN 1 ELSE 0 END) AS embedded,
                        MAX(CASE WHEN embedding_model != '' THEN embedding_model ELSE NULL END) AS model,
                        MAX(updated_at) AS last_updated
                 FROM visual_search_index WHERE scope = ?`
              )
              .get(safeScope)
          : db
              .prepare(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN embedding_blob IS NOT NULL AND length(embedding_blob) > 0 THEN 1 ELSE 0 END) AS embedded,
                        MAX(CASE WHEN embedding_model != '' THEN embedding_model ELSE NULL END) AS model,
                        MAX(updated_at) AS last_updated
                 FROM visual_search_index`
              )
              .get()
      ) as { total: number; embedded: number | null; model: string | null; last_updated: number | null } | undefined;

      return {
        totalIndexed: Number(row?.total || 0),
        withEmbeddings: Number(row?.embedded || 0),
        embeddingModel: row?.model || 'gemini-embedding-2',
        lastUpdatedAt: row?.last_updated ? Number(row.last_updated) : null,
      };
    },

    clearVisualIndex(scope) {
      const safeScope = scope ? sanitizeScope(scope) : '';
      const result = safeScope
        ? db.prepare('DELETE FROM visual_search_index WHERE scope = ?').run(safeScope)
        : db.prepare('DELETE FROM visual_search_index').run();
      return Number(result.changes || 0);
    },

    close() {
      db.close();
    },
  };
}

let singletonStore: SqliteStore | null = null;

export function getDefaultSqlitePath(): string {
  const override = (process.env.FRAMEVAULT_SQLITE_PATH || '').trim();
  if (override) return override;
  return resolve(process.cwd(), 'data', 'framevault.sqlite');
}

/** Lazily initializes the process-wide local SQLite store on first API request. */
export function getSqliteStore(): SqliteStore {
  if (!singletonStore) {
    singletonStore = createSqliteStore(getDefaultSqlitePath());
  }
  return singletonStore;
}
