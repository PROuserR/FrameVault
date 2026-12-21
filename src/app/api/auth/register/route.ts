/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const username = typeof obj.username === 'string' ? obj.username : '';
  const password = typeof obj.password === 'string' ? obj.password : '';
  const displayName = typeof obj.displayName === 'string' ? obj.displayName : undefined;

  try {
    const store = getSqliteStore();
    const session = store.registerUser({ username, password, displayName });
    return NextResponse.json(session, { status: 201 });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[auth/register] Failed to create user:', err);
    return NextResponse.json({ error: 'Unable to create account right now.' }, { status: 500 });
  }
}
