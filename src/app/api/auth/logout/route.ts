/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { extractBearerToken } from '@/server/authLogic';
import { getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const token = extractBearerToken(req.headers.get('authorization'));
    if (token) {
      const store = getSqliteStore();
      store.revokeSession(token);
    }
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error('[auth/logout] Failed to revoke session:', err);
    return NextResponse.json({ error: 'Unable to sign out right now.' }, { status: 500 });
  }
}
