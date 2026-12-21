/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { MAX_PROFILE_PAYLOAD_BYTES, extractBearerToken } from '@/server/authLogic';
import { getSqliteStore } from '@/server/sqliteDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function requireAuthenticatedUser(req: Request) {
  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) {
    return { error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  }
  const store = getSqliteStore();
  const user = store.verifySession(token);
  if (!user) {
    return { error: NextResponse.json({ error: 'Session expired or invalid.' }, { status: 401 }) };
  }
  return { store, user };
}

export async function GET(req: Request) {
  try {
    const auth = requireAuthenticatedUser(req);
    if ('error' in auth) return auth.error;
    const profile = auth.store.getUserProfile(auth.user.id);
    return NextResponse.json({ user: auth.user, profile }, { status: 200 });
  } catch (err) {
    console.error('[profile/sync] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load saved profile.' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const auth = requireAuthenticatedUser(req);
    if ('error' in auth) return auth.error;

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_PROFILE_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Profile payload exceeds the 512 KB limit.' },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const saved = auth.store.saveUserProfile(auth.user.id, body);
    return NextResponse.json({ ok: true, updatedAt: saved.updatedAt, profile: saved }, { status: 200 });
  } catch (err) {
    console.error('[profile/sync] PUT failed:', err);
    return NextResponse.json({ error: 'Unable to save profile.' }, { status: 500 });
  }
}
