/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBearerToken,
  hashPassword,
  hashSessionToken,
  sanitizeProfileInput,
  verifyPassword,
} from './authLogic';
import { SqliteAuthError, createSqliteStore } from './sqliteDb';

test('scrypt password hashing verifies matching password and rejects wrong ones', () => {
  const hash = hashPassword('Str0ngPass!');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('Str0ngPass!', hash), true);
  assert.equal(verifyPassword('WrongPass!', hash), false);
  assert.equal(verifyPassword('Str0ngPass!', 'corrupted'), false);

  // Per-user salt produces distinct hashes
  const hash2 = hashPassword('Str0ngPass!');
  assert.notEqual(hash, hash2);
});

test('extractBearerToken and sanitizeProfileInput guard headers and strip secret keys', () => {
  const sampleToken = 'abcdefghijklmnopqrstuvwxyz123456';
  assert.equal(extractBearerToken(`Bearer ${sampleToken}`), sampleToken);
  assert.equal(extractBearerToken('Basic abc123'), null);
  assert.equal(extractBearerToken('Bearer short'), null);

  const sanitized = sanitizeProfileInput({
    settings: {
      themeId: 'amber-darkroom',
      instagramSession: 'should-be-stripped',
      apiKey: 'secret-123',
      nested: { password: 'nope', sidebarCollapsed: true },
    },
    presets: [{ id: 'p1', name: 'WebP 1600', quality: 86 }],
    activePresetId: 'p1',
    galleryMeta: { 'local::a.jpg::100': { starred: true, rating: 5, tags: ['hero'] } },
  });

  assert.equal(sanitized.settings.themeId, 'amber-darkroom');
  assert.equal('apiKey' in sanitized.settings, false);
  assert.equal('instagramSession' in sanitized.settings, false);
  assert.deepEqual(sanitized.settings.nested, { sidebarCollapsed: true });
  assert.equal(sanitized.presets.length, 1);
  assert.equal(sanitized.activePresetId, 'p1');
});

test('SQLite store registers, authenticates, persists profiles, revokes sessions, and cascades deletes', () => {
  const store = createSqliteStore(':memory:');
  try {
    // Reject invalid inputs
    assert.throws(
      () => store.registerUser({ username: 'a', password: 'Password123!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );
    assert.throws(
      () => store.registerUser({ username: 'valid_user', password: '123' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 400
    );

    const reg = store.registerUser({
      username: 'Alex_Dev',
      password: 'Password123!',
      displayName: 'Alex',
    });
    assert.equal(reg.user.username, 'Alex_Dev');
    assert.equal(reg.user.displayName, 'Alex');
    assert.ok(reg.token.length >= 32);

    // Duplicate case-insensitive username returns 409
    assert.throws(
      () => store.registerUser({ username: 'alex_dev', password: 'Password123!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 409
    );

    // Wrong password returns 401
    assert.throws(
      () => store.loginUser({ username: 'alex_dev', password: 'WrongPassword!' }),
      (err: unknown) => err instanceof SqliteAuthError && err.status === 401
    );

    // Session verification succeeds
    const verified = store.verifySession(reg.token);
    assert.equal(verified?.id, reg.user.id);
    assert.equal(store.verifySession('invalid-token'), null);
    assert.notEqual(hashSessionToken(reg.token), reg.token);

    // Save & reload profile
    const saved = store.saveUserProfile(reg.user.id, {
      settings: { themeConfig: { themeId: 'forest-studio' }, sidebarCollapsed: true },
      presets: [{ id: 'custom-1', name: 'Portfolio WebP', outputFormat: 'webp' }],
      activePresetId: 'custom-1',
      galleryMeta: { 'local::demo.jpg::1000': { starred: true, rating: 5, tags: ['editorial'] } },
    });
    assert.ok(saved.updatedAt > 0);

    const loaded = store.getUserProfile(reg.user.id);
    assert.deepEqual(loaded.settings, {
      themeConfig: { themeId: 'forest-studio' },
      sidebarCollapsed: true,
    });
    assert.equal(loaded.activePresetId, 'custom-1');
    assert.equal(loaded.presets.length, 1);
    assert.deepEqual(loaded.galleryMeta, {
      'local::demo.jpg::1000': { starred: true, rating: 5, tags: ['editorial'] },
    });

    // Logout revokes token
    store.revokeSession(reg.token);
    assert.equal(store.verifySession(reg.token), null);

    // Login issues new working session
    const login = store.loginUser({ username: 'alex_dev', password: 'Password123!' });
    assert.equal(store.verifySession(login.token)?.id, reg.user.id);

    // Deleting user cascades sessions & profile
    assert.equal(store.deleteUser(reg.user.id), true);
    assert.equal(store.verifySession(login.token), null);
    assert.equal(store.getUserProfile(reg.user.id).updatedAt, 0);
  } finally {
    store.close();
  }
});
