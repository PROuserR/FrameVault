/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import { isValidPixelBlastDeckId } from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/pixel-blast-decks
 * Lists all Pixel Blast image decks and their saved cards from local SQLite.
 */
export async function GET() {
  try {
    const store = getSqliteStore();
    return NextResponse.json(
      {
        decks: store.listPixelBlastDecks(),
        cards: store.listPixelBlastCards(),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[storage/pixel-blast-decks] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load Pixel Blast decks.' }, { status: 500 });
  }
}

/**
 * POST /api/storage/pixel-blast-decks
 * Creates a new named Pixel Blast image deck in SQLite.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'JSON object with `name` is required.' }, { status: 400 });
    }
    const name = typeof (body as { name?: unknown }).name === 'string'
      ? (body as { name: string }).name
      : '';
    const store = getSqliteStore();
    const deck = store.createPixelBlastDeck(name);
    return NextResponse.json(
      { ok: true, deck, decks: store.listPixelBlastDecks() },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/pixel-blast-decks] POST failed:', err);
    return NextResponse.json({ error: 'Unable to create Pixel Blast deck.' }, { status: 500 });
  }
}

/**
 * PATCH /api/storage/pixel-blast-decks
 * Renames a deck (`{ id, name }`) or reorders decks (`{ orderedIds }`).
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Valid JSON payload is required.' }, { status: 400 });
    }
    const rec = body as Record<string, unknown>;
    const store = getSqliteStore();

    if (Array.isArray(rec.orderedIds)) {
      const decks = store.reorderPixelBlastDecks(rec.orderedIds as string[]);
      return NextResponse.json({ ok: true, decks }, { status: 200 });
    }

    const deckId = typeof rec.id === 'string' ? rec.id : typeof rec.deckId === 'string' ? rec.deckId : '';
    const name = typeof rec.name === 'string' ? rec.name : '';
    if (!isValidPixelBlastDeckId(deckId)) {
      return NextResponse.json({ error: 'Valid deck ID is required.' }, { status: 400 });
    }

    const deck = store.renamePixelBlastDeck(deckId, name);
    if (!deck) {
      return NextResponse.json({ error: 'Deck not found.' }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true, deck, decks: store.listPixelBlastDecks() },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/pixel-blast-decks] PATCH failed:', err);
    return NextResponse.json({ error: 'Unable to update Pixel Blast deck.' }, { status: 500 });
  }
}

/**
 * DELETE /api/storage/pixel-blast-decks?id=<deckId>
 * Removes a deck and its cards from SQLite (as long as at least one deck remains).
 */
export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    let id = url.searchParams.get('id');
    if (!id) {
      const body = await req.json().catch(() => null);
      if (body && typeof body === 'object' && typeof (body as { id?: unknown }).id === 'string') {
        id = (body as { id: string }).id;
      }
    }
    if (!isValidPixelBlastDeckId(id)) {
      return NextResponse.json({ error: 'Valid deck `id` is required.' }, { status: 400 });
    }
    const store = getSqliteStore();
    const res = store.deletePixelBlastDeck(id);
    return NextResponse.json(
      { ok: true, deleted: res.deleted, decks: res.decks, cards: store.listPixelBlastCards() },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/pixel-blast-decks] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to delete Pixel Blast deck.' }, { status: 500 });
  }
}
