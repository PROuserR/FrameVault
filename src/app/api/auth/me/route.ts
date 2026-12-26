/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { extractSessionTokenFromRequest } from '@/server/authLogic';
import { getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const reqUrl = new URL(req.url);
    const isOptionalProbe = reqUrl.searchParams.get('optional') === '1';
    const token = extractSessionTokenFromRequest(req);
    if (!token) {
      if (isOptionalProbe) {
        return NextResponse.json(
          { authenticated: false, user: null, updatedAt: 0 },
          { status: 200 }
        );
      }
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const store = getSqliteStore();
    const user = store.verifySession(token);
    if (!user) {
      if (isOptionalProbe) {
        return NextResponse.json(
          { authenticated: false, user: null, updatedAt: 0 },
          { status: 200 }
        );
      }
      return NextResponse.json({ error: 'Session expired or invalid.' }, { status: 401 });
    }
    const profile = store.getUserProfile(user.id);
    return NextResponse.json(
      { authenticated: true, user, updatedAt: profile.updatedAt },
      { status: 200 }
    );
  } catch (err) {
    console.error('[auth/me] Failed to verify session:', err);
    return NextResponse.json({ error: 'Unable to verify session.' }, { status: 500 });
  }
}
