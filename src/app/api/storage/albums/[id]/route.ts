/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import { MAX_STORAGE_PAYLOAD_BYTES } from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const store = getSqliteStore();
    const album = store.getAlbumById(id);
    if (!album) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ album, items: store.getAlbumItems(id) }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums/[id]] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load album.' }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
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
    const updated = store.updateAlbum(id, {
      name: obj.name !== undefined ? String(obj.name) : undefined,
      description: obj.description !== undefined ? String(obj.description) : undefined,
      color: obj.color !== undefined ? String(obj.color) : undefined,
    });
    if (!updated) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ album: updated }, { status: 200 });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/albums/[id]] PATCH failed:', err);
    return NextResponse.json({ error: 'Unable to update album.' }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const store = getSqliteStore();
    const deleted = store.deleteAlbum(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deleted: true }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums/[id]] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to delete album.' }, { status: 500 });
  }
}
