/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  SESSION_TTL_MS,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  sanitizeDisplayName,
  sanitizeProfileInput,
  validatePassword,
  validateUsername,
} from '../authLogic';
import { verifyPassword } from '../authLogic';
import { SqliteAuthError, type SqliteStore } from './schema';

export type AuthRepository = Pick<
  SqliteStore,
  | 'registerUser'
  | 'loginUser'
  | 'verifySession'
  | 'revokeSession'
  | 'getUserProfile'
  | 'saveUserProfile'
  | 'deleteUser'
>;

export function createAuthRepository(db: DatabaseSync): AuthRepository {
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
  };
}
