/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_ALBUM_ITEMS_BATCH,
  MAX_STORAGE_PAYLOAD_BYTES,
  sanitizeAlbumItemInput,
  sanitizeMetaKey,
} from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const store = getSqliteStore();
    if (!store.getAlbumById(id)) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ items: store.getAlbumItems(id) }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums/[id]/items] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load album items.' }, { status: 500 });
  }
}

export async function POST(req: Request, context: RouteContext) {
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
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const cleanItems = rawItems
      .slice(0, MAX_ALBUM_ITEMS_BATCH)
      .map((item) => sanitizeAlbumItemInput(item))
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (cleanItems.length === 0) {
      return NextResponse.json({ error: 'No valid album items supplied.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const updated = store.addItemsToAlbum(id, cleanItems);
    if (!updated) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ album: updated }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums/[id]/items] POST failed:', err);
    return NextResponse.json({ error: 'Unable to add items to album.' }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: RouteContext) {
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
    const rawKeys = Array.isArray(obj.metaKeys) ? obj.metaKeys : [];
    const cleanKeys = rawKeys
      .slice(0, MAX_ALBUM_ITEMS_BATCH)
      .map((k) => sanitizeMetaKey(k))
      .filter((k): k is string => k !== null);

    if (cleanKeys.length === 0) {
      return NextResponse.json({ error: 'No valid metaKeys supplied.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const updated = store.removeItemsFromAlbum(id, cleanKeys);
    if (!updated) {
      return NextResponse.json({ error: 'Album not found.' }, { status: 404 });
    }
    return NextResponse.json({ album: updated }, { status: 200 });
  } catch (err) {
    console.error('[storage/albums/[id]/items] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to remove items from album.' }, { status: 500 });
  }
}
