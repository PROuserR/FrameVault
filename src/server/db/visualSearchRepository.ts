/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DatabaseSync } from 'node:sqlite';
import {
  deserializeVectorFromBuffer,
  sanitizeVisualFingerprint,
  serializeVectorToBuffer,
} from '@/utils/gallery/visualSearchLogic';
import {
  sanitizeMetaKey,
  sanitizeScope,
  sanitizeTagsArray,
} from '../storageValidation';
import type { SqliteStore, VisualIndexEntry } from './schema';

export type VisualSearchRepository = Pick<
  SqliteStore,
  | 'getVisualIndexEntries'
  | 'upsertVisualIndexEntries'
  | 'getVisualIndexStats'
  | 'clearVisualIndex'
>;

export function createVisualSearchRepository(db: DatabaseSync): VisualSearchRepository {
  return {
    getVisualIndexEntries(itemKeys, scope) {
      const parseRow = (row: {
        item_key: string;
        scope: string;
        filename: string;
        content_hash: string;
        fingerprint_json: string;
        embedding_model: string;
        embedding_blob: Uint8Array | null;
        caption: string;
        tags_json: string;
        dominant_colors_json: string;
        updated_at: number;
      }): VisualIndexEntry | null => {
        try {
          const parsedFp = sanitizeVisualFingerprint(JSON.parse(row.fingerprint_json));
          if (!parsedFp) return null;
          const tags = sanitizeTagsArray(JSON.parse(row.tags_json || '[]'));
          const colorsRaw = JSON.parse(row.dominant_colors_json || '[]');
          const dominantColors = Array.isArray(colorsRaw)
            ? colorsRaw
                .filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
                .slice(0, 3)
            : parsedFp.dominantColors;
          return {
            itemKey: row.item_key,
            scope: row.scope,
            filename: row.filename,
            contentHash: row.content_hash,
            fingerprint: parsedFp,
            embeddingModel: row.embedding_model || '',
            embedding: deserializeVectorFromBuffer(row.embedding_blob),
            caption: row.caption || '',
            tags,
            dominantColors,
            updatedAt: Number(row.updated_at || 0),
          };
        } catch {
          return null;
        }
      };

      type RawVisualRow = Parameters<typeof parseRow>[0];
      const safeScope = scope ? sanitizeScope(scope) : '';

      if (Array.isArray(itemKeys) && itemKeys.length > 0) {
        const cleanKeys = Array.from(
          new Set(itemKeys.map((k) => sanitizeMetaKey(k)).filter((k): k is string => Boolean(k)))
        ).slice(0, 500);
        if (cleanKeys.length === 0) return [];
        const placeholders = cleanKeys.map(() => '?').join(',');
        const stmt = safeScope
          ? db.prepare(
              `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
               FROM visual_search_index WHERE scope = ? AND item_key IN (${placeholders})`
            )
          : db.prepare(
              `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
               FROM visual_search_index WHERE item_key IN (${placeholders})`
            );
        const rows = (safeScope ? stmt.all(safeScope, ...cleanKeys) : stmt.all(...cleanKeys)) as RawVisualRow[];
        return rows.map(parseRow).filter((r): r is VisualIndexEntry => Boolean(r));
      }

      const stmt = safeScope
        ? db.prepare(
            `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
             FROM visual_search_index WHERE scope = ? ORDER BY updated_at DESC LIMIT 2000`
          )
        : db.prepare(
            `SELECT item_key, scope, filename, content_hash, fingerprint_json, embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
             FROM visual_search_index ORDER BY updated_at DESC LIMIT 2000`
          );
      const rows = (safeScope ? stmt.all(safeScope) : stmt.all()) as RawVisualRow[];
      return rows.map(parseRow).filter((r): r is VisualIndexEntry => Boolean(r));
    },

    upsertVisualIndexEntries(entries) {
      if (!Array.isArray(entries) || entries.length === 0) return 0;
      const now = Date.now();
      const stmt = db.prepare(`
        INSERT INTO visual_search_index (
          item_key, scope, filename, content_hash, fingerprint_json,
          embedding_model, embedding_blob, caption, tags_json, dominant_colors_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_key) DO UPDATE SET
          scope = excluded.scope,
          filename = excluded.filename,
          content_hash = excluded.content_hash,
          fingerprint_json = excluded.fingerprint_json,
          embedding_model = CASE
            WHEN excluded.embedding_blob IS NOT NULL THEN excluded.embedding_model
            ELSE visual_search_index.embedding_model
          END,
          embedding_blob = COALESCE(excluded.embedding_blob, visual_search_index.embedding_blob),
          caption = CASE WHEN excluded.caption != '' THEN excluded.caption ELSE visual_search_index.caption END,
          tags_json = CASE WHEN excluded.tags_json != '[]' THEN excluded.tags_json ELSE visual_search_index.tags_json END,
          dominant_colors_json = excluded.dominant_colors_json,
          updated_at = excluded.updated_at
      `);

      let written = 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const entry of entries.slice(0, 200)) {
          const itemKey = sanitizeMetaKey(entry.itemKey);
          const cleanFp = sanitizeVisualFingerprint(entry.fingerprint);
          if (!itemKey || !cleanFp) continue;
          const scope = sanitizeScope(entry.scope || 'local');
          const filename = String(entry.filename || '').slice(0, 260);
          const contentHash = String(entry.contentHash || '').replace(/[^a-f0-9]/gi, '').slice(0, 64).toLowerCase();
          const embeddingModel = String(entry.embeddingModel || '').slice(0, 80);
          const embeddingBlob =
            Array.isArray(entry.embedding) && entry.embedding.length > 0 && entry.embedding.length <= 4096
              ? serializeVectorToBuffer(entry.embedding)
              : null;
          const caption = String(entry.caption || '').slice(0, 1000);
          const tags = sanitizeTagsArray(entry.tags || []);
          const dominantColors = (entry.dominantColors || cleanFp.dominantColors)
            .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
            .slice(0, 3);

          stmt.run(
            itemKey,
            scope,
            filename,
            contentHash,
            JSON.stringify(cleanFp),
            embeddingModel,
            embeddingBlob,
            caption,
            JSON.stringify(tags),
            JSON.stringify(dominantColors),
            now
          );
          written += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return written;
    },

    getVisualIndexStats(scope) {
      const safeScope = scope ? sanitizeScope(scope) : '';
      const row = (
        safeScope
          ? db
              .prepare(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN embedding_blob IS NOT NULL AND length(embedding_blob) > 0 THEN 1 ELSE 0 END) AS embedded,
                        MAX(CASE WHEN embedding_model != '' THEN embedding_model ELSE NULL END) AS model,
                        MAX(updated_at) AS last_updated
                 FROM visual_search_index WHERE scope = ?`
              )
              .get(safeScope)
          : db
              .prepare(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN embedding_blob IS NOT NULL AND length(embedding_blob) > 0 THEN 1 ELSE 0 END) AS embedded,
                        MAX(CASE WHEN embedding_model != '' THEN embedding_model ELSE NULL END) AS model,
                        MAX(updated_at) AS last_updated
                 FROM visual_search_index`
              )
              .get()
      ) as { total: number; embedded: number | null; model: string | null; last_updated: number | null } | undefined;

      return {
        totalIndexed: Number(row?.total || 0),
        withEmbeddings: Number(row?.embedded || 0),
        embeddingModel: row?.model || 'gemini-embedding-2',
        lastUpdatedAt: row?.last_updated ? Number(row.last_updated) : null,
      };
    },

    clearVisualIndex(scope) {
      const safeScope = scope ? sanitizeScope(scope) : '';
      const result = safeScope
        ? db.prepare('DELETE FROM visual_search_index WHERE scope = ?').run(safeScope)
        : db.prepare('DELETE FROM visual_search_index').run();
      return Number(result.changes || 0);
    },
  };
}
