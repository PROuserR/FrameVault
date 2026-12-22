/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_META_BATCH_SIZE,
  MAX_STORAGE_PAYLOAD_BYTES,
  sanitizeGalleryMetaEntry,
} from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/gallery-meta?scope=...
 * Returns saved starred flags, ratings, and tags from SQLite.
 */
export async function GET(req: NextRequest) {
  try {
    const scope = req.nextUrl.searchParams.get('scope') || undefined;
    const store = getSqliteStore();
    return NextResponse.json(
      { galleryMeta: store.getGalleryMetadataMap(scope) },
      { status: 200 }
    );
  } catch (err) {
    console.error('[storage/gallery-meta] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load gallery metadata.' }, { status: 500 });
  }
}

/**
 * PUT /api/storage/gallery-meta
 * Batch-upserts gallery metadata entries (`{ entries: [...] }`).
 */
export async function PUT(req: Request) {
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
    const rawEntries = Array.isArray(obj.entries) ? obj.entries : [];
    const cleanEntries = rawEntries
      .slice(0, MAX_META_BATCH_SIZE)
      .map((entry) => sanitizeGalleryMetaEntry(entry))
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    if (cleanEntries.length === 0) {
      return NextResponse.json({ error: 'No valid metadata entries supplied.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const applied = store.upsertGalleryMetadataEntries(cleanEntries);
    return NextResponse.json({ ok: true, applied }, { status: 200 });
  } catch (err) {
    console.error('[storage/gallery-meta] PUT failed:', err);
    return NextResponse.json({ error: 'Unable to save gallery metadata.' }, { status: 500 });
  }
}

/**
 * DELETE /api/storage/gallery-meta?metaKey=...
 */
export async function DELETE(req: NextRequest) {
  try {
    const metaKey = req.nextUrl.searchParams.get('metaKey') || '';
    if (!metaKey.trim()) {
      return NextResponse.json({ error: 'metaKey query parameter required.' }, { status: 400 });
    }
    const store = getSqliteStore();
    const deleted = store.deleteGalleryMetadata(metaKey);
    return NextResponse.json({ ok: true, deleted }, { status: 200 });
  } catch (err) {
    console.error('[storage/gallery-meta] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to delete gallery metadata.' }, { status: 500 });
  }
}
