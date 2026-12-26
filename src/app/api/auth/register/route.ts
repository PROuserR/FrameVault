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
  const rate = consumeRateLimit(extractClientRateLimitKey(req, 'auth-register'), {
    windowMs: 60 * 60 * 1000,
    maxRequests: 15,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many registration attempts. Please try again later.' },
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
  const displayName = typeof obj.displayName === 'string' ? obj.displayName : undefined;

  try {
    const store = getSqliteStore();
    const session = store.registerUser({ username, password, displayName });
    const cookieOpts = buildSessionCookieAttributes(req);
    const response = NextResponse.json(session, {
      status: 201,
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
    console.error('[auth/register] Failed to create user:', err);
    return NextResponse.json({ error: 'Unable to create account right now.' }, { status: 500 });
  }
}
