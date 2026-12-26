/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure auth validation, password hashing (`scrypt`), session token hashing (`sha256`),
 * and secret-stripping utilities for FrameVault's optional local SQLite account layer.
 */

import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_DISPLAY_NAME_LENGTH = 48;
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
export const MAX_PROFILE_PAYLOAD_BYTES = 512 * 1024; // 512 KB cap

const SCRYPT_KEY_LEN = 64;
const SCRYPT_SALT_BYTES = 16;

const SECRET_KEY_RE = /(password|passwd|secret|apikey|api_key|token|cookie|session|authorization|credential)/i;

export interface SafeUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: number;
}

export interface LocalProfilePayload {
  settings: Record<string, unknown>;
  presets: unknown[];
  activePresetId: string | null;
  galleryMeta: Record<string, unknown>;
  updatedAt: number;
}

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim();
}

export function validateUsername(raw: string): { ok: true; username: string } | { ok: false; error: string } {
  const username = normalizeUsername(raw);
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      error: 'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.',
    };
  }
  return { ok: true, username };
}

export function validatePassword(raw: string): { ok: true; password: string } | { ok: false; error: string } {
  const password = String(raw ?? '');
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, password };
}

export function sanitizeDisplayName(raw: string | undefined, fallbackUsername: string): string {
  const clean = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return fallbackUsername.slice(0, MAX_DISPLAY_NAME_LENGTH);
  return clean.slice(0, MAX_DISPLAY_NAME_LENGTH);
}

/** Hashes a password using per-user random salt and Node's built-in scrypt KDF. */
export function hashPassword(password: string): string {
  const salt = randomBytes(SCRYPT_SALT_BYTES).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return `${salt}:${derived}`;
}

/** Constant-time password verification against a stored `salt:hash` string. */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Generates a cryptographically strong opaque bearer token. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Stores only the SHA-256 hash of session tokens in SQLite so DB dumps cannot hijack sessions. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

export const SESSION_COOKIE_NAME = 'fv_session';
const SESSION_TOKEN_VALUE_RE = /^[A-Za-z0-9\-_~.+/=]{20,256}$/;

/** Extracts bearer token strictly from the `Authorization: Bearer <token>` header. */
export function extractBearerToken(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const match = headerValue.trim().match(/^Bearer\s+([A-Za-z0-9\-_~.+/=]{20,256})$/i);
  return match ? match[1] : null;
}

/** Extracts a validated opaque token from the `Cookie` header safely. */
export function extractSessionCookieToken(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name !== SESSION_COOKIE_NAME) continue;
    let rawVal = part.slice(eqIdx + 1).trim();
    try {
      rawVal = decodeURIComponent(rawVal);
    } catch {
      // keep raw
    }
    if (SESSION_TOKEN_VALUE_RE.test(rawVal)) {
      return rawVal;
    }
  }
  return null;
}

/** Extracts an authenticated session token from either Authorization Bearer or HttpOnly cookie. */
export function extractSessionTokenFromRequest(req: Pick<Request, 'headers'>): string | null {
  return (
    extractBearerToken(req.headers.get('authorization')) ||
    extractSessionCookieToken(req.headers.get('cookie'))
  );
}

export function buildSessionCookieAttributes(
  req: Pick<Request, 'headers' | 'url'>,
  maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)
): {
  name: string;
  httpOnly: true;
  path: '/';
  maxAge: number;
  sameSite: 'lax' | 'none';
  secure: boolean;
} {
  const forwardedProto = (req.headers.get('x-forwarded-proto') || '').toLowerCase();
  const isHttps = forwardedProto === 'https' || req.url.startsWith('https://');
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    path: '/',
    maxAge: maxAgeSeconds,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  };
}

/** Recursively strips any key that looks like a password, API key, cookie, or auth token. */
export function stripSensitiveFields(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 200).map((item) => stripSensitiveFields(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(k)) continue;
      out[k] = stripSensitiveFields(v, depth + 1);
    }
    return out;
  }
  return null;
}

export function sanitizeProfileInput(raw: unknown): {
  settings: Record<string, unknown>;
  presets: unknown[];
  activePresetId: string | null;
  galleryMeta: Record<string, unknown>;
} {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const cleanSettings = stripSensitiveFields(
    obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings) ? obj.settings : {}
  ) as Record<string, unknown>;

  const rawPresets = Array.isArray(obj.presets) ? obj.presets : [];
  const cleanPresets = rawPresets.slice(0, 100).map((p) => stripSensitiveFields(p));

  const activePresetId =
    typeof obj.activePresetId === 'string' && obj.activePresetId.trim()
      ? obj.activePresetId.trim().slice(0, 100)
      : null;

  const rawGalleryMeta =
    obj.galleryMeta && typeof obj.galleryMeta === 'object' && !Array.isArray(obj.galleryMeta)
      ? obj.galleryMeta
      : {};
  const cleanGalleryMeta = stripSensitiveFields(rawGalleryMeta) as Record<string, unknown>;

  return {
    settings: cleanSettings,
    presets: cleanPresets,
    activePresetId,
    galleryMeta: cleanGalleryMeta,
  };
}
