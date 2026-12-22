/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import { MAX_STORAGE_PAYLOAD_BYTES } from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/storage/albums — List all saved virtual albums. */
export async function GET() {
  try {
    const store = getSqliteStore();
    return NextResponse.json({ albums: store.listAlbums() }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load virtual albums.' }, { status: 500 });
  }
}

/** POST /api/storage/albums — Create a new saved virtual album. */
export async function POST(req: Request) {
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_STORAGE_PAYLOAD_BYTES) {
      return NextResponse.json({ error: 'Payload exceeds the 1 MB limit.' }, { status: 413 });
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const store = getSqliteStore();
    const album = store.createAlbum({
      name: String(obj.name || ''),
      description: obj.description !== undefined ? String(obj.description) : undefined,
      color: obj.color !== undefined ? String(obj.color) : undefined,
    });
    return NextResponse.json({ album }, { status: 201 });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/albums] POST failed:', err);
    return NextResponse.json({ error: 'Unable to create virtual album.' }, { status: 500 });
  }
}
