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
  MAX_ALBUM_ITEMS_BATCH,
  MAX_META_BATCH_SIZE,
  MAX_SEARCH_LIMIT,
  escapeLikePattern,
  isValidKvKey,
  sanitizeAlbumColor,
  sanitizeAlbumDescription,
  sanitizeAlbumItemInput,
  sanitizeAlbumName,
  sanitizeBackupPayload,
  sanitizeGalleryMetaEntry,
  sanitizeKvValue,
  sanitizeMetaKey,
  sanitizeRatingValue,
  sanitizeScope,
  sanitizeSearchQuery,
  sanitizeTagsArray,
  type AlbumItemInput,
  type AlbumItemRecord,
  type BackupRestoreMode,
  type GalleryMetaEntryInput,
  type VirtualAlbumRecord,
  type WorkspaceBackupPayload,
  type WorkspaceBackupRestoreResult,
  type WorkspaceSearchResult,
  type WorkspaceStorageStats,
} from './storageValidation';

export type {
  AlbumItemInput,
  AlbumItemRecord,
  BackupRestoreMode,
  GalleryMetaEntryInput,
  VirtualAlbumRecord,
  WorkspaceBackupPayload,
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
`;

export function createSqliteStore(dbPath: string): SqliteStore {
  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? ':memory:' : resolve(dbPath);
  if (!isMemory) {
    mkdirSync(dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA cache_size = -16000;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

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
      return {
        dbPath: isMemory ? ':memory:' : 'data/framevault.sqlite',
        dbSizeBytes,
        settingsCount: Number(settingsRow?.c || 0),
        galleryMetaCount: Number(metaRow?.c || 0),
        albumsCount: Number(albumsRow?.c || 0),
        albumItemsCount: Number(itemsRow?.c || 0),
        taggedCount: Number(taggedRow?.c || 0),
        starredCount: Number(starredRow?.c || 0),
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

      return {
        version: 1,
        app: 'FrameVault',
        exportedAt: Date.now(),
        settings,
        galleryMeta,
        albums,
        albumItems,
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
