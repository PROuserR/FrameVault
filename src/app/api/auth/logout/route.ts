/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { buildSessionCookieAttributes, extractSessionTokenFromRequest } from '@/server/authLogic';
import { getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const token = extractSessionTokenFromRequest(req);
    if (token) {
      const store = getSqliteStore();
      store.revokeSession(token);
    }
    const cookieOpts = buildSessionCookieAttributes(req, 0);
    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(cookieOpts.name, '', {
      httpOnly: cookieOpts.httpOnly,
      path: cookieOpts.path,
      maxAge: 0,
      sameSite: cookieOpts.sameSite,
      secure: cookieOpts.secure,
    });
    return response;
  } catch (err) {
    console.error('[auth/logout] Failed to revoke session:', err);
    return NextResponse.json({ error: 'Unable to sign out right now.' }, { status: 500 });
  }
}
