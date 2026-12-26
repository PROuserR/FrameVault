/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_PIXEL_BLAST_CARDS,
  MAX_PIXEL_BLAST_CARD_BYTES,
  isValidPixelBlastCardId,
  isValidPixelBlastDeckId,
  normalizePixelBlastDeckId,
  normalizeSafePixelBlastMime,
  parsePixelBlastDataUrl,
  type PixelBlastSavedCardInput,
} from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/pixel-blast-cards
 * Lists saved Pixel Blast deck cards (optionally filtered by `?deckId=...`) and decks from local SQLite.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const rawDeckId = url.searchParams.get('deckId');
    const deckId = rawDeckId && isValidPixelBlastDeckId(rawDeckId) ? rawDeckId.trim() : undefined;
    const store = getSqliteStore();
    return NextResponse.json(
      {
        cards: store.listPixelBlastCards(deckId),
        decks: store.listPixelBlastDecks(),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[storage/pixel-blast-cards] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load saved Pixel Blast cards.' }, { status: 500 });
  }
}

/**
 * POST /api/storage/pixel-blast-cards
 * Saves uploaded image files (multipart/form-data) or external/data URLs (application/json) into a SQLite deck.
 */
export async function POST(req: Request) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    const store = getSqliteStore();

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const rawFormDeckId = form.get('deckId');
      const formDeckId =
        typeof rawFormDeckId === 'string' && isValidPixelBlastDeckId(rawFormDeckId)
          ? rawFormDeckId.trim()
          : undefined;

      const rawMetaJson = form.get('meta');
      let metaList: Array<{
        id?: string;
        deckId?: string;
        title?: string;
        sourceLabel?: string;
        sourceKind?: 'curated' | 'capture' | 'tray' | 'upload';
        filename?: string;
        width?: number;
        height?: number;
      }> = [];
      if (typeof rawMetaJson === 'string' && rawMetaJson.trim()) {
        try {
          const parsed = JSON.parse(rawMetaJson);
          if (Array.isArray(parsed)) metaList = parsed;
        } catch {
          return NextResponse.json({ error: 'Invalid card metadata JSON.' }, { status: 400 });
        }
      }

      const fileEntries = form.getAll('files');
      const singleFile = form.get('file');
      const files = (
        fileEntries.length > 0 ? fileEntries : singleFile ? [singleFile] : []
      ).filter((entry): entry is File => typeof File !== 'undefined' && entry instanceof File);

      if (files.length === 0) {
        return NextResponse.json({ error: 'No image files provided.' }, { status: 400 });
      }

      const inputs: PixelBlastSavedCardInput[] = [];
      for (let i = 0; i < Math.min(files.length, MAX_PIXEL_BLAST_CARDS); i += 1) {
        const file = files[i];
        const meta = metaList[i] || {};
        if (file.size <= 0 || file.size > MAX_PIXEL_BLAST_CARD_BYTES) {
          return NextResponse.json(
            { error: 'Image file size must be between 1 byte and 10 MB.' },
            { status: 413 }
          );
        }
        const safeMime = normalizeSafePixelBlastMime(file.type, meta.filename || file.name);
        if (!safeMime) {
          return NextResponse.json(
            { error: `Unsupported image format for "${file.name}".` },
            { status: 400 }
          );
        }
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const cardId =
          typeof meta.id === 'string' && isValidPixelBlastCardId(meta.id)
            ? meta.id.trim()
            : `pbcard_${Date.now()}_${i}`;

        inputs.push({
          id: cardId,
          deckId: normalizePixelBlastDeckId(meta.deckId ?? formDeckId),
          title: meta.title || file.name.replace(/\.[^.]+$/, ''),
          sourceLabel: meta.sourceLabel || 'Uploaded Image',
          sourceKind: meta.sourceKind || 'upload',
          filename: meta.filename || file.name,
          mimeType: safeMime,
          imageBytes: bytes,
          width: meta.width,
          height: meta.height,
        });
      }

      const cards = store.upsertPixelBlastCards(inputs);
      return NextResponse.json(
        { ok: true, cards, decks: store.listPixelBlastDecks() },
        { status: 201 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'JSON object or multipart/form-data required.' }, { status: 400 });
    }
    const bodyDeckId =
      typeof (body as { deckId?: unknown }).deckId === 'string' &&
      isValidPixelBlastDeckId((body as { deckId: string }).deckId)
        ? (body as { deckId: string }).deckId.trim()
        : undefined;
    const rawCards = Array.isArray((body as { cards?: unknown }).cards)
      ? ((body as { cards: unknown[] }).cards)
      : [(body as { card?: unknown }).card ?? body];

    const inputs: PixelBlastSavedCardInput[] = [];
    for (const raw of rawCards.slice(0, MAX_PIXEL_BLAST_CARDS)) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const rec = raw as Record<string, unknown>;
      const id =
        typeof rec.id === 'string' && isValidPixelBlastCardId(rec.id)
          ? rec.id.trim()
          : `pbcard_${Date.now()}`;
      const deckId = normalizePixelBlastDeckId(rec.deckId ?? bodyDeckId);
      const urlCandidate = rec.externalUrl ?? rec.url;
      const parsedData = parsePixelBlastDataUrl(urlCandidate);

      if (parsedData) {
        inputs.push({
          id,
          deckId,
          title: typeof rec.title === 'string' ? rec.title : undefined,
          sourceLabel: typeof rec.sourceLabel === 'string' ? rec.sourceLabel : undefined,
          sourceKind:
            rec.sourceKind === 'curated' ||
            rec.sourceKind === 'capture' ||
            rec.sourceKind === 'tray'
              ? rec.sourceKind
              : 'upload',
          filename: typeof rec.filename === 'string' ? rec.filename : undefined,
          mimeType: parsedData.mimeType,
          imageBytes: parsedData.bytes,
          width: typeof rec.width === 'number' ? rec.width : undefined,
          height: typeof rec.height === 'number' ? rec.height : undefined,
        });
      } else {
        inputs.push({
          id,
          deckId,
          title: typeof rec.title === 'string' ? rec.title : undefined,
          sourceLabel: typeof rec.sourceLabel === 'string' ? rec.sourceLabel : undefined,
          sourceKind:
            rec.sourceKind === 'curated' ||
            rec.sourceKind === 'capture' ||
            rec.sourceKind === 'tray'
              ? rec.sourceKind
              : 'upload',
          filename: typeof rec.filename === 'string' ? rec.filename : undefined,
          externalUrl: typeof urlCandidate === 'string' ? urlCandidate : '',
          width: typeof rec.width === 'number' ? rec.width : undefined,
          height: typeof rec.height === 'number' ? rec.height : undefined,
        });
      }
    }

    if (inputs.length === 0) {
      return NextResponse.json({ error: 'No valid cards supplied.' }, { status: 400 });
    }

    const cards = store.upsertPixelBlastCards(inputs);
    return NextResponse.json(
      { ok: true, cards, decks: store.listPixelBlastDecks() },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/pixel-blast-cards] POST failed:', err);
    return NextResponse.json({ error: 'Unable to save Pixel Blast cards.' }, { status: 500 });
  }
}

/**
 * PATCH /api/storage/pixel-blast-cards
 * Reorders cards within a deck (`{ orderedIds, deckId? }`) OR moves a card (`{ cardId, targetDeckId }`).
 */
export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Valid JSON payload is required.' }, { status: 400 });
    }
    const rec = body as Record<string, unknown>;
    const store = getSqliteStore();

    if (typeof rec.cardId === 'string' && typeof rec.targetDeckId === 'string') {
      const cards = store.movePixelBlastCardToDeck(rec.cardId, rec.targetDeckId);
      return NextResponse.json(
        { ok: true, cards, decks: store.listPixelBlastDecks() },
        { status: 200 }
      );
    }

    const orderedIds = Array.isArray(rec.orderedIds) ? (rec.orderedIds as string[]) : null;
    if (!orderedIds) {
      return NextResponse.json(
        { error: 'Expected `{ orderedIds: string[], deckId?: string }` or `{ cardId, targetDeckId }`.' },
        { status: 400 }
      );
    }
    const deckId =
      typeof rec.deckId === 'string' && isValidPixelBlastDeckId(rec.deckId)
        ? rec.deckId.trim()
        : undefined;
    const cards = store.reorderPixelBlastCards(orderedIds, deckId);
    return NextResponse.json({ ok: true, cards }, { status: 200 });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/pixel-blast-cards] PATCH failed:', err);
    return NextResponse.json({ error: 'Unable to update Pixel Blast cards.' }, { status: 500 });
  }
}

/**
 * DELETE /api/storage/pixel-blast-cards?id=<cardId>
 * Removes a saved Pixel Blast card from local SQLite.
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
    if (!isValidPixelBlastCardId(id)) {
      return NextResponse.json({ error: 'Valid card `id` is required.' }, { status: 400 });
    }
    const store = getSqliteStore();
    const deleted = store.deletePixelBlastCard(id);
    return NextResponse.json(
      { ok: true, deleted, decks: store.listPixelBlastDecks() },
      { status: 200 }
    );
  } catch (err) {
    console.error('[storage/pixel-blast-cards] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to delete Pixel Blast card.' }, { status: 500 });
  }
}
