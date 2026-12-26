/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { buildSessionCookieAttributes } from '@/server/authLogic';
import {
  consumeRateLimit,
  extractClientRateLimitKey,
  readJsonBodyWithLimit,
} from '@/server/rateLimiter';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rate = consumeRateLimit(extractClientRateLimitKey(req, 'auth-login'), {
    windowMs: 15 * 60 * 1000,
    maxRequests: 25,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many sign-in attempts. Please wait and try again.' },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      }
    );
  }

  const parsed = await readJsonBodyWithLimit(req, 32 * 1024);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const obj = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
  const username = typeof obj.username === 'string' ? obj.username : '';
  const password = typeof obj.password === 'string' ? obj.password : '';

  try {
    const store = getSqliteStore();
    const session = store.loginUser({ username, password });
    const cookieOpts = buildSessionCookieAttributes(req);
    const response = NextResponse.json(session, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
    response.cookies.set(cookieOpts.name, session.token, {
      httpOnly: cookieOpts.httpOnly,
      path: cookieOpts.path,
      maxAge: cookieOpts.maxAge,
      sameSite: cookieOpts.sameSite,
      secure: cookieOpts.secure,
    });
    return response;
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[auth/login] Failed to sign in:', err);
    return NextResponse.json({ error: 'Unable to sign in right now.' }, { status: 500 });
  }
}
