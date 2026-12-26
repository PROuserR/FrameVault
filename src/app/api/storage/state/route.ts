/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_STORAGE_PAYLOAD_BYTES,
  isValidKvKey,
} from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/state
 * Returns all persisted workspace settings, gallery metadata, and virtual albums from SQLite.
 */
export async function GET() {
  try {
    const store = getSqliteStore();
    return NextResponse.json(
      {
        settings: store.getAllWorkspaceSettings(),
        galleryMeta: store.getGalleryMetadataMap(),
        albums: store.listAlbums(),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('[storage/state] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load workspace state.' }, { status: 500 });
  }
}

async function handleUpsertState(req: Request) {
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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'JSON object body required.' }, { status: 400 });
    }

    const obj = body as Record<string, unknown>;
    const store = getSqliteStore();
    const updatedKeys: string[] = [];
    const deletedKeys: string[] = [];

    if (typeof obj.key === 'string') {
      if (!isValidKvKey(obj.key)) {
        return NextResponse.json({ error: 'Invalid setting key.' }, { status: 400 });
      }
      store.setWorkspaceSetting(obj.key, obj.value);
      updatedKeys.push(obj.key.trim());
    } else if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
      for (const [k, v] of Object.entries(obj.settings as Record<string, unknown>)) {
        if (!isValidKvKey(k)) continue;
        store.setWorkspaceSetting(k, v);
        updatedKeys.push(k);
      }
    } else if (!Array.isArray(obj.deleteKeys)) {
      return NextResponse.json(
        { error: 'Expected `{ key, value }`, `{ settings: { ... } }`, or `{ deleteKeys: [...] }`.' },
        { status: 400 }
      );
    }

    if (Array.isArray(obj.deleteKeys)) {
      for (const rawKey of obj.deleteKeys) {
        if (typeof rawKey === 'string' && isValidKvKey(rawKey)) {
          if (store.deleteWorkspaceSetting(rawKey)) {
            deletedKeys.push(rawKey.trim());
          }
        }
      }
    }

    return NextResponse.json(
      { ok: true, updatedKeys, deletedKeys, updatedAt: Date.now() },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/state] write failed:', err);
    return NextResponse.json({ error: 'Unable to save workspace setting.' }, { status: 500 });
  }
}

/**
 * PUT /api/storage/state
 * Updates one or more workspace key-value entries in SQLite (`{ key, value }` or `{ settings: { ... } }`).
 */
export async function PUT(req: Request) {
  return handleUpsertState(req);
}

/**
 * POST /api/storage/state
 * Alias for PUT supporting `navigator.sendBeacon` flush when closing or terminating a session.
 */
export async function POST(req: Request) {
  return handleUpsertState(req);
}

/**
 * DELETE /api/storage/state?key=<kvKey> or body `{ keys: string[] }`
 * Removes one or more workspace settings from SQLite.
 */
export async function DELETE(req: Request) {
  try {
    const store = getSqliteStore();
    const url = new URL(req.url);
    const singleKey = url.searchParams.get('key');
    const deletedKeys: string[] = [];

    if (singleKey) {
      if (!isValidKvKey(singleKey)) {
        return NextResponse.json({ error: 'Invalid setting key.' }, { status: 400 });
      }
      if (store.deleteWorkspaceSetting(singleKey)) {
        deletedKeys.push(singleKey.trim());
      }
      return NextResponse.json({ ok: true, deletedKeys }, { status: 200 });
    }

    const rawText = await req.text().catch(() => '');
    if (rawText.trim()) {
      let body: unknown;
      try {
        body = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
      }
      const keys = (body as { keys?: unknown })?.keys;
      if (!Array.isArray(keys)) {
        return NextResponse.json({ error: 'Expected `key` query param or `{ keys: [...] }`.' }, { status: 400 });
      }
      for (const k of keys) {
        if (typeof k === 'string' && isValidKvKey(k) && store.deleteWorkspaceSetting(k)) {
          deletedKeys.push(k.trim());
        }
      }
    }

    return NextResponse.json({ ok: true, deletedKeys }, { status: 200 });
  } catch (err) {
    console.error('[storage/state] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to delete workspace setting.' }, { status: 500 });
  }
}
