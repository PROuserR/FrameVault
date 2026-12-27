/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PIXEL_BLAST_DECK_ID,
  MAX_PIXEL_BLAST_CARDS,
  MAX_PIXEL_BLAST_CARD_BYTES,
  MAX_PIXEL_BLAST_DECKS,
  isSafePixelBlastExternalUrl,
  isValidPixelBlastCardId,
  isValidPixelBlastDeckId,
  normalizePixelBlastDeckId,
  normalizeSafePixelBlastMime,
  sanitizePixelBlastDeckName,
  type PixelBlastDeckRecord,
  type PixelBlastSavedCardMeta,
} from '../storageValidation';
import { SqliteAuthError, type SqliteStore } from './schema';

export type PixelBlastRepository = Pick<
  SqliteStore,
  | 'listPixelBlastDecks'
  | 'createPixelBlastDeck'
  | 'renamePixelBlastDeck'
  | 'reorderPixelBlastDecks'
  | 'deletePixelBlastDeck'
  | 'listPixelBlastCards'
  | 'getPixelBlastCardBinary'
  | 'upsertPixelBlastCards'
  | 'reorderPixelBlastCards'
  | 'movePixelBlastCardToDeck'
  | 'deletePixelBlastCard'
>;

export function createPixelBlastRepository(
  db: DatabaseSync,
  ensureAtLeastOneDeck: () => void
): PixelBlastRepository {
  function listPixelBlastDecks(): PixelBlastDeckRecord[] {
    ensureAtLeastOneDeck();
    const rows = db
      .prepare(`
        SELECT
          d.id,
          d.name,
          d.sort_order,
          d.created_at,
          d.updated_at,
          COUNT(c.id) AS card_count
        FROM pixel_blast_decks d
        LEFT JOIN pixel_blast_cards c ON c.deck_id = d.id
        GROUP BY d.id
        ORDER BY d.sort_order ASC, d.created_at ASC
        LIMIT ?
      `)
      .all(MAX_PIXEL_BLAST_DECKS) as Array<{
      id: string;
      name: string;
      sort_order: number;
      created_at: number;
      updated_at: number;
      card_count: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sortOrder: Number(row.sort_order) || 0,
      cardCount: Number(row.card_count) || 0,
      createdAt: Number(row.created_at) || 0,
      updatedAt: Number(row.updated_at) || 0,
    }));
  }

  function listPixelBlastCards(deckId?: string): PixelBlastSavedCardMeta[] {
    const hasDeckFilter = typeof deckId === 'string' && isValidPixelBlastDeckId(deckId);
    const cleanDeckId = hasDeckFilter ? deckId.trim() : null;
    const rows = (
      cleanDeckId
        ? db
            .prepare(`
              SELECT
                id,
                deck_id,
                title,
                source_label,
                source_kind,
                filename,
                mime_type,
                (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob,
                external_url,
                width,
                height,
                sort_order,
                created_at
              FROM pixel_blast_cards
              WHERE deck_id = ?
              ORDER BY sort_order ASC, created_at DESC
              LIMIT ?
            `)
            .all(cleanDeckId, MAX_PIXEL_BLAST_CARDS)
        : db
            .prepare(`
              SELECT
                id,
                deck_id,
                title,
                source_label,
                source_kind,
                filename,
                mime_type,
                (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob,
                external_url,
                width,
                height,
                sort_order,
                created_at
              FROM pixel_blast_cards
              ORDER BY deck_id ASC, sort_order ASC, created_at DESC
              LIMIT ?
            `)
            .all(MAX_PIXEL_BLAST_CARDS * MAX_PIXEL_BLAST_DECKS)
    ) as Array<{
      id: string;
      deck_id: string;
      title: string;
      source_label: string;
      source_kind: string;
      filename: string;
      mime_type: string;
      has_blob: number;
      external_url: string;
      width: number | null;
      height: number | null;
      sort_order: number;
      created_at: number;
    }>;

    return rows.map((row) => {
      const resolvedUrl =
        row.has_blob === 1
          ? `/api/storage/pixel-blast-cards/${encodeURIComponent(row.id)}`
          : row.external_url;
      const sourceKind: PixelBlastSavedCardMeta['sourceKind'] =
        row.source_kind === 'curated' ||
        row.source_kind === 'capture' ||
        row.source_kind === 'tray'
          ? row.source_kind
          : 'upload';
      return {
        id: row.id,
        deckId: normalizePixelBlastDeckId(row.deck_id),
        title: row.title,
        sourceLabel: row.source_label || 'Saved Card',
        sourceKind,
        filename: row.filename || 'image.jpg',
        url: resolvedUrl,
        thumbnailUrl: resolvedUrl,
        ...(typeof row.width === 'number' && row.width > 0 ? { width: row.width } : {}),
        ...(typeof row.height === 'number' && row.height > 0 ? { height: row.height } : {}),
        sortOrder: Number(row.sort_order) || 0,
        createdAt: Number(row.created_at) || 0,
      };
    });
  }

  return {
    listPixelBlastDecks,

    createPixelBlastDeck(rawName) {
      ensureAtLeastOneDeck();
      const name = sanitizePixelBlastDeckName(rawName);
      if (!name) {
        throw new SqliteAuthError('Deck name is required.', 400);
      }
      const countRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
        | { c: number }
        | undefined;
      if (Number(countRow?.c || 0) >= MAX_PIXEL_BLAST_DECKS) {
        throw new SqliteAuthError(`You can create up to ${MAX_PIXEL_BLAST_DECKS} image decks.`, 400);
      }
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM pixel_blast_decks')
        .get() as { max_order: number } | undefined;
      const sortOrder = Number(maxRow?.max_order ?? -1) + 1;
      const now = Date.now();
      const id = `pbdeck_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      db.prepare(
        'INSERT INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, name, sortOrder, now, now);
      return {
        id,
        name,
        sortOrder,
        cardCount: 0,
        createdAt: now,
        updatedAt: now,
      };
    },

    renamePixelBlastDeck(deckId, rawName) {
      if (!isValidPixelBlastDeckId(deckId)) return null;
      const name = sanitizePixelBlastDeckName(rawName);
      if (!name) {
        throw new SqliteAuthError('Deck name cannot be empty.', 400);
      }
      const now = Date.now();
      const result = db
        .prepare('UPDATE pixel_blast_decks SET name = ?, updated_at = ? WHERE id = ?')
        .run(name, now, deckId.trim());
      if (Number(result.changes || 0) === 0) return null;
      return listPixelBlastDecks().find((d) => d.id === deckId.trim()) || null;
    },

    reorderPixelBlastDecks(orderedIds) {
      if (!Array.isArray(orderedIds)) {
        return listPixelBlastDecks();
      }
      const existing = (
        db
          .prepare('SELECT id FROM pixel_blast_decks ORDER BY sort_order ASC, created_at ASC')
          .all() as Array<{ id: string }>
      ).map((r) => r.id);
      const existingSet = new Set(existing);
      const seen = new Set<string>();
      const finalOrder: string[] = [];
      for (const rawId of orderedIds) {
        if (!isValidPixelBlastDeckId(rawId)) continue;
        const clean = rawId.trim();
        if (existingSet.has(clean) && !seen.has(clean)) {
          seen.add(clean);
          finalOrder.push(clean);
        }
      }
      for (const id of existing) {
        if (!seen.has(id)) finalOrder.push(id);
      }
      const stmt = db.prepare('UPDATE pixel_blast_decks SET sort_order = ? WHERE id = ?');
      db.exec('BEGIN');
      try {
        finalOrder.forEach((id, idx) => stmt.run(idx, id));
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return listPixelBlastDecks();
    },

    deletePixelBlastDeck(deckId) {
      if (!isValidPixelBlastDeckId(deckId)) {
        throw new SqliteAuthError('Invalid deck ID.', 400);
      }
      const cleanId = deckId.trim();
      const totalRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as
        | { c: number }
        | undefined;
      if (Number(totalRow?.c || 0) <= 1) {
        throw new SqliteAuthError('At least one image deck must remain.', 400);
      }
      const exists = db.prepare('SELECT id FROM pixel_blast_decks WHERE id = ?').get(cleanId) as
        | { id: string }
        | undefined;
      if (!exists) {
        return { deleted: false, decks: listPixelBlastDecks() };
      }

      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM pixel_blast_cards WHERE deck_id = ?').run(cleanId);
        db.prepare('DELETE FROM pixel_blast_decks WHERE id = ?').run(cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { deleted: true, decks: listPixelBlastDecks() };
    },

    listPixelBlastCards,

    getPixelBlastCardBinary(id) {
      if (!isValidPixelBlastCardId(id)) return null;
      const row = db
        .prepare(
          'SELECT mime_type, image_bytes, filename FROM pixel_blast_cards WHERE id = ?'
        )
        .get(id.trim()) as
        | { mime_type: string; image_bytes: Uint8Array | null; filename: string }
        | undefined;
      if (!row || !row.image_bytes || row.image_bytes.byteLength === 0) return null;
      const safeMime = normalizeSafePixelBlastMime(row.mime_type, row.filename);
      if (!safeMime) return null;
      return {
        mimeType: safeMime,
        bytes: row.image_bytes,
        filename: row.filename || 'image.jpg',
      };
    },

    upsertPixelBlastCards(cards) {
      ensureAtLeastOneDeck();
      if (!Array.isArray(cards) || cards.length === 0) {
        return listPixelBlastCards();
      }
      const existingDecks = listPixelBlastDecks();
      const existingDeckSet = new Set(existingDecks.map((d) => d.id));
      const fallbackDeckId = existingDecks[0]?.id || DEFAULT_PIXEL_BLAST_DECK_ID;
      const now = Date.now();
      const validated: Array<{
        id: string;
        deckId: string;
        title: string;
        sourceLabel: string;
        sourceKind: string;
        filename: string;
        mimeType: string;
        imageBytes: Uint8Array | null;
        externalUrl: string;
        width: number | null;
        height: number | null;
      }> = [];

      for (const raw of cards.slice(0, MAX_PIXEL_BLAST_CARDS)) {
        if (!isValidPixelBlastCardId(raw?.id)) {
          throw new SqliteAuthError('Invalid Pixel Blast card ID.', 400);
        }
        const requestedDeckId = normalizePixelBlastDeckId(raw.deckId);
        const deckId = existingDeckSet.has(requestedDeckId) ? requestedDeckId : fallbackDeckId;
        const filename = String(raw.filename || 'image.jpg').trim().slice(0, 180) || 'image.jpg';
        const title =
          String(raw.title || filename.replace(/\.[^.]+$/, '') || 'Saved Artwork')
            .trim()
            .slice(0, 160) || 'Saved Artwork';
        const sourceLabel = String(raw.sourceLabel || 'Uploaded Image').trim().slice(0, 80) || 'Uploaded Image';
        const sourceKind =
          raw.sourceKind === 'curated' ||
          raw.sourceKind === 'capture' ||
          raw.sourceKind === 'tray'
            ? raw.sourceKind
            : 'upload';
        const width =
          typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
            ? Math.round(raw.width)
            : null;
        const height =
          typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
            ? Math.round(raw.height)
            : null;

        if (raw.imageBytes && raw.imageBytes.byteLength > 0) {
          if (raw.imageBytes.byteLength > MAX_PIXEL_BLAST_CARD_BYTES) {
            throw new SqliteAuthError('Image file exceeds the 10 MB card limit.', 413);
          }
          const safeMime = normalizeSafePixelBlastMime(raw.mimeType, filename);
          if (!safeMime) {
            throw new SqliteAuthError('Unsupported image format for card storage.', 400);
          }
          validated.push({
            id: raw.id.trim(),
            deckId,
            title,
            sourceLabel,
            sourceKind,
            filename,
            mimeType: safeMime,
            imageBytes: raw.imageBytes,
            externalUrl: '',
            width,
            height,
          });
        } else if (isSafePixelBlastExternalUrl(raw.externalUrl)) {
          validated.push({
            id: raw.id.trim(),
            deckId,
            title,
            sourceLabel,
            sourceKind,
            filename,
            mimeType: '',
            imageBytes: null,
            externalUrl: raw.externalUrl.trim(),
            width,
            height,
          });
        } else {
          throw new SqliteAuthError('Card must contain valid image bytes or a safe image URL.', 400);
        }
      }

      const upsertStmt = db.prepare(`
        INSERT INTO pixel_blast_cards (
          id, deck_id, title, source_label, source_kind, filename, mime_type,
          image_bytes, external_url, width, height, sort_order, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deck_id = excluded.deck_id,
          title = excluded.title,
          source_label = excluded.source_label,
          source_kind = excluded.source_kind,
          filename = excluded.filename,
          mime_type = CASE WHEN excluded.image_bytes IS NOT NULL THEN excluded.mime_type ELSE pixel_blast_cards.mime_type END,
          image_bytes = COALESCE(excluded.image_bytes, pixel_blast_cards.image_bytes),
          external_url = CASE WHEN excluded.image_bytes IS NOT NULL THEN '' ELSE excluded.external_url END,
          width = COALESCE(excluded.width, pixel_blast_cards.width),
          height = COALESCE(excluded.height, pixel_blast_cards.height),
          sort_order = excluded.sort_order
      `);

      const byDeck = new Map<string, typeof validated>();
      for (const c of validated) {
        const list = byDeck.get(c.deckId) || [];
        list.push(c);
        byDeck.set(c.deckId, list);
      }

      db.exec('BEGIN');
      try {
        for (const [deckId, batch] of byDeck.entries()) {
          db.prepare('UPDATE pixel_blast_cards SET sort_order = sort_order + ? WHERE deck_id = ?').run(
            batch.length,
            deckId
          );

          batch.forEach((c, idx) => {
            upsertStmt.run(
              c.id,
              c.deckId,
              c.title,
              c.sourceLabel,
              c.sourceKind,
              c.filename,
              c.mimeType,
              c.imageBytes,
              c.externalUrl,
              c.width,
              c.height,
              idx,
              now
            );
          });

          const deckCardIds = (
            db
              .prepare(
                'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
              )
              .all(deckId) as Array<{ id: string }>
          ).map((r) => r.id);

          if (deckCardIds.length > MAX_PIXEL_BLAST_CARDS) {
            const toDelete = deckCardIds.slice(MAX_PIXEL_BLAST_CARDS);
            const delStmt = db.prepare('DELETE FROM pixel_blast_cards WHERE id = ?');
            for (const dropId of toDelete) {
              delStmt.run(dropId);
            }
          }

          const keptIds = deckCardIds.slice(0, MAX_PIXEL_BLAST_CARDS);
          const renumberStmt = db.prepare(
            'UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?'
          );
          keptIds.forEach((cardId, idx) => {
            renumberStmt.run(idx, cardId);
          });

          db.prepare('UPDATE pixel_blast_decks SET updated_at = ? WHERE id = ?').run(now, deckId);
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return listPixelBlastCards();
    },

    reorderPixelBlastCards(orderedIds, deckId) {
      if (!Array.isArray(orderedIds)) {
        return listPixelBlastCards(deckId);
      }

      let resolvedDeckId =
        typeof deckId === 'string' && isValidPixelBlastDeckId(deckId) ? deckId.trim() : null;
      if (!resolvedDeckId) {
        for (const rawId of orderedIds) {
          if (!isValidPixelBlastCardId(rawId)) continue;
          const hit = db
            .prepare('SELECT deck_id FROM pixel_blast_cards WHERE id = ?')
            .get(rawId.trim()) as { deck_id: string } | undefined;
          if (hit?.deck_id) {
            resolvedDeckId = hit.deck_id;
            break;
          }
        }
      }
      if (!resolvedDeckId) {
        return listPixelBlastCards();
      }

      const existing = (
        db
          .prepare(
            'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
          )
          .all(resolvedDeckId) as Array<{ id: string }>
      ).map((r) => r.id);
      const existingSet = new Set(existing);
      const seen = new Set<string>();
      const finalOrder: string[] = [];

      for (const rawId of orderedIds) {
        if (!isValidPixelBlastCardId(rawId)) continue;
        const clean = rawId.trim();
        if (existingSet.has(clean) && !seen.has(clean)) {
          seen.add(clean);
          finalOrder.push(clean);
        }
      }
      for (const id of existing) {
        if (!seen.has(id)) {
          finalOrder.push(id);
        }
      }

      const stmt = db.prepare('UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?');
      db.exec('BEGIN');
      try {
        finalOrder.forEach((id, idx) => {
          stmt.run(idx, id);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return listPixelBlastCards();
    },

    movePixelBlastCardToDeck(cardId, targetDeckId) {
      if (!isValidPixelBlastCardId(cardId) || !isValidPixelBlastDeckId(targetDeckId)) {
        throw new SqliteAuthError('Valid card ID and target deck ID are required.', 400);
      }
      const cleanCardId = cardId.trim();
      const cleanTargetDeckId = targetDeckId.trim();
      const card = db
        .prepare('SELECT id, deck_id FROM pixel_blast_cards WHERE id = ?')
        .get(cleanCardId) as { id: string; deck_id: string } | undefined;
      if (!card) {
        throw new SqliteAuthError('Image card not found.', 404);
      }
      const targetDeck = db
        .prepare('SELECT id FROM pixel_blast_decks WHERE id = ?')
        .get(cleanTargetDeckId) as { id: string } | undefined;
      if (!targetDeck) {
        throw new SqliteAuthError('Target deck not found.', 404);
      }
      if (card.deck_id === cleanTargetDeckId) {
        return listPixelBlastCards();
      }

      const now = Date.now();
      db.exec('BEGIN');
      try {
        db.prepare('UPDATE pixel_blast_cards SET sort_order = sort_order + 1 WHERE deck_id = ?').run(
          cleanTargetDeckId
        );
        db.prepare('UPDATE pixel_blast_cards SET deck_id = ?, sort_order = 0 WHERE id = ?').run(
          cleanTargetDeckId,
          cleanCardId
        );
        db.prepare('UPDATE pixel_blast_decks SET updated_at = ? WHERE id IN (?, ?)').run(
          now,
          card.deck_id,
          cleanTargetDeckId
        );

        const renumberStmt = db.prepare('UPDATE pixel_blast_cards SET sort_order = ? WHERE id = ?');
        for (const dId of [card.deck_id, cleanTargetDeckId]) {
          const ids = (
            db
              .prepare(
                'SELECT id FROM pixel_blast_cards WHERE deck_id = ? ORDER BY sort_order ASC, created_at DESC'
              )
              .all(dId) as Array<{ id: string }>
          ).map((r) => r.id);
          ids.slice(0, MAX_PIXEL_BLAST_CARDS).forEach((id, idx) => renumberStmt.run(idx, id));
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return listPixelBlastCards();
    },

    deletePixelBlastCard(id) {
      if (!isValidPixelBlastCardId(id)) return false;
      const result = db.prepare('DELETE FROM pixel_blast_cards WHERE id = ?').run(id.trim());
      return Number(result.changes || 0) > 0;
    },
  };
}
