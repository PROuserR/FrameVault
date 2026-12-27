import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let tempDir = '';
let prevSqlitePath: string | undefined;
let registerPost: typeof import('./register/route').POST;
let loginPost: typeof import('./login/route').POST;
let meGet: typeof import('./me/route').GET;
let logoutPost: typeof import('./logout/route').POST;
let getSqliteStore: typeof import('@/server/sqliteDb').getSqliteStore;

before(async () => {
  prevSqlitePath = process.env.FRAMEVAULT_SQLITE_PATH;
  tempDir = mkdtempSync(join(tmpdir(), 'fv-auth-route-test-'));
  process.env.FRAMEVAULT_SQLITE_PATH = join(tempDir, 'auth-test.sqlite');

  ({ POST: registerPost } = await import('./register/route'));
  ({ POST: loginPost } = await import('./login/route'));
  ({ GET: meGet } = await import('./me/route'));
  ({ POST: logoutPost } = await import('./logout/route'));
  ({ getSqliteStore } = await import('@/server/sqliteDb'));
});

after(() => {
  try {
    getSqliteStore?.().close();
  } catch {
    // ignore close errors during teardown
  }
  if (prevSqlitePath === undefined) {
    delete process.env.FRAMEVAULT_SQLITE_PATH;
  } else {
    process.env.FRAMEVAULT_SQLITE_PATH = prevSqlitePath;
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('auth routes enforce validation, register with session cookie, verify /me, logout, and login', async () => {
  // Reject invalid credentials on register
  const badRegRes = await registerPost(
    new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      body: JSON.stringify({ username: 'a', password: '123' }),
    })
  );
  assert.equal(badRegRes.status, 400);

  // Register a valid user
  const regRes = await registerPost(
    new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({
        username: 'RouteTester',
        password: 'StrongPassword!9',
        displayName: 'Route Tester',
      }),
    })
  );
  assert.equal(regRes.status, 201);
  const regBody = await regRes.json();
  assert.equal(regBody.user.username, 'RouteTester');
  assert.ok(typeof regBody.token === 'string' && regBody.token.length >= 32);
  const setCookieHeader = regRes.headers.get('set-cookie') || '';
  assert.match(setCookieHeader, /fv_session=/);

  // /api/auth/me rejects missing auth by default and supports ?optional=1
  const unauthRes = await meGet(new Request('http://localhost:3000/api/auth/me'));
  assert.equal(unauthRes.status, 401);

  const optionalRes = await meGet(new Request('http://localhost:3000/api/auth/me?optional=1'));
  assert.equal(optionalRes.status, 200);
  const optionalBody = await optionalRes.json();
  assert.equal(optionalBody.authenticated, false);

  // /api/auth/me accepts Bearer session token
  const meRes = await meGet(
    new Request('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${regBody.token}` },
    })
  );
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.authenticated, true);
  assert.equal(meBody.user.username, 'RouteTester');

  // /api/auth/logout revokes the token and clears the cookie
  const logoutRes = await logoutPost(
    new Request('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${regBody.token}` },
    })
  );
  assert.equal(logoutRes.status, 200);

  const revokedMeRes = await meGet(
    new Request('http://localhost:3000/api/auth/me', {
      headers: { authorization: `Bearer ${regBody.token}` },
    })
  );
  assert.equal(revokedMeRes.status, 401);

  // /api/auth/login rejects wrong password and succeeds with right password
  const badLoginRes = await loginPost(
    new Request('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.3' },
      body: JSON.stringify({ username: 'routetester', password: 'WrongPassword!' }),
    })
  );
  assert.equal(badLoginRes.status, 401);

  const loginRes = await loginPost(
    new Request('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.4' },
      body: JSON.stringify({ username: 'routetester', password: 'StrongPassword!9' }),
    })
  );
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  assert.equal(loginBody.user.username, 'RouteTester');
  assert.notEqual(loginBody.token, regBody.token);
});
