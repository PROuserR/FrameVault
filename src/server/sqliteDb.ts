/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Local SQLite persistence layer powered by Node's built-in `node:sqlite` (`DatabaseSync`).
 * Zero cloud services, zero external native addons, parameterized prepared statements,
 * WAL journaling, and foreign-key cascades.
 */

import { mkdirSync } from 'node:fs';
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
  }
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
