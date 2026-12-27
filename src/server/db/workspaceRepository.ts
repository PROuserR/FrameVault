/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { statSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_PIXEL_BLAST_DECK_ID,
  DEFAULT_PIXEL_BLAST_DECK_NAME,
  MAX_SEARCH_LIMIT,
  escapeLikePattern,
  isValidKvKey,
  normalizePixelBlastDeckId,
  sanitizeBackupPayload,
  sanitizeKvValue,
  sanitizeRatingValue,
  sanitizeSearchQuery,
  sanitizeTagsArray,
  type BackupRestoreMode,
  type WorkspaceBackupPayload,
  type WorkspaceBackupPixelBlastCard,
  type WorkspaceBackupPixelBlastDeck,
  type WorkspaceSearchResult,
} from '../storageValidation';
import { SqliteAuthError, type SqliteStore } from './schema';

export type WorkspaceRepository = Pick<
  SqliteStore,
  | 'getWorkspaceSetting'
  | 'getAllWorkspaceSettings'
  | 'setWorkspaceSetting'
  | 'deleteWorkspaceSetting'
  | 'getStorageStats'
  | 'exportWorkspaceBackup'
  | 'importWorkspaceBackup'
  | 'searchWorkspaceStorage'
>;

export function createWorkspaceRepository(ctx: {
  db: DatabaseSync;
  isMemory: boolean;
  resolvedPath: string;
}): WorkspaceRepository {
  const { db, isMemory, resolvedPath } = ctx;

  const selectKvStmt = db.prepare('SELECT value_json FROM app_kv WHERE key = ?');
  const selectAllKvStmt = db.prepare('SELECT key, value_json FROM app_kv ORDER BY key ASC');
  const upsertKvStmt = db.prepare(`
    INSERT INTO app_kv (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at = excluded.updated_at
  `);
  const deleteKvStmt = db.prepare('DELETE FROM app_kv WHERE key = ?');

  const upsertGalleryMetaStmt = db.prepare(`
    INSERT INTO gallery_metadata (meta_key, scope, starred, rating, tags_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(meta_key) DO UPDATE SET
      scope = excluded.scope,
      starred = excluded.starred,
      rating = excluded.rating,
      tags_json = excluded.tags_json,
      updated_at = excluded.updated_at
  `);

  const upsertAlbumItemStmt = db.prepare(`
    INSERT INTO album_items (album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(album_id, meta_key) DO UPDATE SET
      filename = excluded.filename,
      relative_path = excluded.relative_path,
      size_bytes = excluded.size_bytes,
      media_kind = excluded.media_kind
  `);

  return {
    getWorkspaceSetting(key) {
      if (!isValidKvKey(key)) return null;
      const row = selectKvStmt.get(key.trim()) as { value_json: string } | undefined;
      if (!row) return null;
      try {
        return JSON.parse(row.value_json);
      } catch {
        return null;
      }
    },

    getAllWorkspaceSettings() {
      const rows = selectAllKvStmt.all() as Array<{ key: string; value_json: string }>;
      const out: Record<string, unknown> = {};
      for (const row of rows) {
        if (!isValidKvKey(row.key)) continue;
        try {
          out[row.key] = JSON.parse(row.value_json);
        } catch {
          // skip corrupt value
        }
      }
      return out;
    },

    setWorkspaceSetting(key, value) {
      const cleanKey = String(key || '').trim();
      if (!isValidKvKey(cleanKey)) {
        throw new SqliteAuthError('Invalid workspace setting key.', 400);
      }
      const cleanVal = sanitizeKvValue(value);
      const now = Date.now();
      upsertKvStmt.run(cleanKey, JSON.stringify(cleanVal), now);
      return { key: cleanKey, updatedAt: now };
    },

    deleteWorkspaceSetting(key) {
      if (!isValidKvKey(key)) return false;
      const result = deleteKvStmt.run(key.trim());
      return Number(result.changes || 0) > 0;
    },

    getStorageStats() {
      let dbSizeBytes = 0;
      if (!isMemory) {
        try {
          dbSizeBytes = statSync(resolvedPath).size;
        } catch {
          dbSizeBytes = 0;
        }
      }
      const settingsRow = db.prepare('SELECT COUNT(*) AS c FROM app_kv').get() as { c: number } | undefined;
      const metaRow = db.prepare('SELECT COUNT(*) AS c FROM gallery_metadata').get() as { c: number } | undefined;
      const starredRow = db.prepare('SELECT COUNT(*) AS c FROM gallery_metadata WHERE starred = 1').get() as { c: number } | undefined;
      const taggedRow = db.prepare("SELECT COUNT(*) AS c FROM gallery_metadata WHERE tags_json != '[]' AND tags_json != ''").get() as { c: number } | undefined;
      const albumsRow = db.prepare('SELECT COUNT(*) AS c FROM virtual_albums').get() as { c: number } | undefined;
      const itemsRow = db.prepare('SELECT COUNT(*) AS c FROM album_items').get() as { c: number } | undefined;
      const galleryCacheRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM gallery_folder_files')
        .get() as { c: number; bytes: number } | undefined;
      const pbDecksRow = db.prepare('SELECT COUNT(*) AS c FROM pixel_blast_decks').get() as { c: number } | undefined;
      const pbCardsRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(LENGTH(image_bytes)), 0) AS bytes FROM pixel_blast_cards')
        .get() as { c: number; bytes: number } | undefined;
      const studioAssetsRow = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM studio_assets')
        .get() as { c: number; bytes: number } | undefined;
      return {
        dbPath: isMemory ? ':memory:' : 'data/framevault.sqlite',
        dbSizeBytes,
        settingsCount: Number(settingsRow?.c || 0),
        galleryMetaCount: Number(metaRow?.c || 0),
        albumsCount: Number(albumsRow?.c || 0),
        albumItemsCount: Number(itemsRow?.c || 0),
        taggedCount: Number(taggedRow?.c || 0),
        starredCount: Number(starredRow?.c || 0),
        galleryCacheFiles: Number(galleryCacheRow?.c || 0),
        galleryCacheBytes: Number(galleryCacheRow?.bytes || 0),
        pixelBlastDecksCount: Number(pbDecksRow?.c || 0),
        pixelBlastCardsCount: Number(pbCardsRow?.c || 0),
        pixelBlastCacheBytes: Number(pbCardsRow?.bytes || 0),
        studioAssetsCount: Number(studioAssetsRow?.c || 0),
        studioAssetsBytes: Number(studioAssetsRow?.bytes || 0),
      };
    },

    exportWorkspaceBackup() {
      const settings: Record<string, unknown> = {};
      const kvRows = selectAllKvStmt.all() as Array<{ key: string; value_json: string }>;
      for (const row of kvRows) {
        if (!isValidKvKey(row.key)) continue;
        try {
          settings[row.key] = sanitizeKvValue(JSON.parse(row.value_json));
        } catch {
          // Skip malformed entries
        }
      }

      const galleryMeta: WorkspaceBackupPayload['galleryMeta'] = {};
      const metaRows = db
        .prepare('SELECT meta_key, scope, starred, rating, tags_json, updated_at FROM gallery_metadata')
        .all() as Array<{
        meta_key: string;
        scope: string;
        starred: number | null;
        rating: number;
        tags_json: string;
        updated_at: number;
      }>;
      for (const row of metaRows) {
        let tags: string[] = [];
        try {
          const parsed = JSON.parse(row.tags_json || '[]');
          tags = sanitizeTagsArray(parsed);
        } catch {
          tags = [];
        }
        const entry: WorkspaceBackupPayload['galleryMeta'][string] = {
          scope: row.scope,
          updatedAt: Number(row.updated_at) || 0,
        };
        if (row.starred === 0 || row.starred === 1) entry.starred = row.starred === 1;
        if (row.rating > 0) entry.rating = sanitizeRatingValue(row.rating);
        if (tags.length > 0) entry.tags = tags;
        galleryMeta[row.meta_key] = entry;
      }

      const albums = (
        db
          .prepare('SELECT id, name, description, color, created_at, updated_at FROM virtual_albums ORDER BY updated_at DESC')
          .all() as Array<{
          id: string;
          name: string;
          description: string;
          color: string;
          created_at: number;
          updated_at: number;
        }>
      ).map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description || '',
        color: row.color || '#2563EB',
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));

      const albumItems = (
        db
          .prepare(
            'SELECT album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at FROM album_items ORDER BY added_at DESC'
          )
          .all() as Array<{
          album_id: string;
          meta_key: string;
          scope: string;
          filename: string;
          relative_path: string;
          size_bytes: number;
          media_kind: 'image' | 'video' | 'audio';
          added_at: number;
        }>
      ).map((row) => ({
        albumId: row.album_id,
        metaKey: row.meta_key,
        scope: row.scope,
        filename: row.filename,
        relativePath: row.relative_path,
        sizeBytes: Number(row.size_bytes) || 0,
        mediaKind: row.media_kind || 'image',
        addedAt: Number(row.added_at) || 0,
      }));

      const pixelBlastDecks: WorkspaceBackupPixelBlastDeck[] = (
        db
          .prepare(
            'SELECT id, name, sort_order, created_at, updated_at FROM pixel_blast_decks ORDER BY sort_order ASC, created_at ASC'
          )
          .all() as Array<{
          id: string;
          name: string;
          sort_order: number;
          created_at: number;
          updated_at: number;
        }>
      ).map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: Number(row.sort_order) || 0,
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));

      // Export Pixel Blast card metadata only (never binary blobs) to keep JSON backups fast and compact.
      const pixelBlastCards: WorkspaceBackupPixelBlastCard[] = (
        db
          .prepare(`
            SELECT
              id,
              deck_id,
              title,
              source_label,
              source_kind,
              filename,
              mime_type,
              external_url,
              width,
              height,
              sort_order,
              created_at,
              (image_bytes IS NOT NULL AND length(image_bytes) > 0) AS has_blob
            FROM pixel_blast_cards
            ORDER BY deck_id ASC, sort_order ASC, created_at DESC
          `)
          .all() as Array<{
          id: string;
          deck_id: string;
          title: string;
          source_label: string;
          source_kind: string;
          filename: string;
          mime_type: string;
          external_url: string;
          width: number | null;
          height: number | null;
          sort_order: number;
          created_at: number;
          has_blob: number;
        }>
      ).map((row) => {
        const sourceKind: WorkspaceBackupPixelBlastCard['sourceKind'] =
          row.source_kind === 'curated' ||
          row.source_kind === 'capture' ||
          row.source_kind === 'tray'
            ? row.source_kind
            : 'upload';
        return {
          id: row.id,
          deckId: normalizePixelBlastDeckId(row.deck_id),
          title: row.title,
          sourceLabel: row.source_label || 'Uploaded Image',
          sourceKind,
          filename: row.filename || 'image.jpg',
          mimeType: row.mime_type || '',
          externalUrl: row.external_url || '',
          ...(typeof row.width === 'number' && row.width > 0 ? { width: row.width } : {}),
          ...(typeof row.height === 'number' && row.height > 0 ? { height: row.height } : {}),
          sortOrder: Number(row.sort_order) || 0,
          createdAt: Number(row.created_at) || 0,
          hasImageBlob: row.has_blob === 1,
        };
      });

      return {
        version: 1,
        app: 'FrameVault',
        exportedAt: Date.now(),
        settings,
        galleryMeta,
        albums,
        albumItems,
        pixelBlastDecks,
        pixelBlastCards,
      };
    },

    importWorkspaceBackup(rawPayload, mode = 'merge') {
      const clean = sanitizeBackupPayload(rawPayload);
      if (!clean) {
        throw new SqliteAuthError('Invalid SQLite backup file format.', 400);
      }
      const restoreMode: BackupRestoreMode = mode === 'replace' ? 'replace' : 'merge';
      const now = Date.now();
      const upsertFullAlbumStmt = db.prepare(`
        INSERT INTO virtual_albums (id, name, description, color, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          color = excluded.color,
          updated_at = excluded.updated_at
      `);

      const upsertPbDeckStmt = db.prepare(`
        INSERT INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          sort_order = excluded.sort_order,
          updated_at = excluded.updated_at
      `);
      const upsertPbCardMetaStmt = db.prepare(`
        INSERT INTO pixel_blast_cards (
          id, deck_id, title, source_label, source_kind, filename,
          mime_type, image_bytes, external_url, width, height, sort_order, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          deck_id = excluded.deck_id,
          title = excluded.title,
          source_label = excluded.source_label,
          source_kind = excluded.source_kind,
          filename = excluded.filename,
          mime_type = CASE
            WHEN pixel_blast_cards.image_bytes IS NOT NULL AND length(pixel_blast_cards.image_bytes) > 0
              THEN pixel_blast_cards.mime_type
            ELSE excluded.mime_type
          END,
          external_url = excluded.external_url,
          width = COALESCE(excluded.width, pixel_blast_cards.width),
          height = COALESCE(excluded.height, pixel_blast_cards.height),
          sort_order = excluded.sort_order
      `);

      db.exec('BEGIN');
      try {
        if (restoreMode === 'replace') {
          db.exec('DELETE FROM album_items;');
          db.exec('DELETE FROM virtual_albums;');
          db.exec('DELETE FROM gallery_metadata;');
          db.exec('DELETE FROM app_kv;');
        }

        for (const s of clean.settings) {
          upsertKvStmt.run(s.key, JSON.stringify(s.value), now);
        }

        for (const m of clean.galleryMeta) {
          const starredInt = typeof m.starred === 'boolean' ? (m.starred ? 1 : 0) : null;
          const rating = m.rating !== undefined ? sanitizeRatingValue(m.rating) : 0;
          const tags = Array.isArray(m.tags) ? sanitizeTagsArray(m.tags) : [];
          upsertGalleryMetaStmt.run(
            m.metaKey,
            m.scope,
            starredInt,
            rating,
            JSON.stringify(tags),
            m.updatedAt || now
          );
        }

        for (const a of clean.albums) {
          upsertFullAlbumStmt.run(
            a.id,
            a.name,
            a.description,
            a.color,
            a.createdAt || now,
            a.updatedAt || now
          );
        }

        for (const item of clean.albumItems) {
          upsertAlbumItemStmt.run(
            item.albumId,
            item.metaKey,
            item.scope,
            item.filename,
            item.relativePath,
            item.sizeBytes || 0,
            item.mediaKind || 'image',
            item.addedAt || now
          );
        }

        if (clean.hasPixelBlastScope) {
          const preservedBlobs = new Map<string, { mimeType: string; bytes: Uint8Array }>();
          if (restoreMode === 'replace') {
            const incomingIds = new Set(clean.pixelBlastCards.map((c) => c.id));
            if (incomingIds.size > 0) {
              const existingBlobRows = db
                .prepare(
                  'SELECT id, mime_type, image_bytes FROM pixel_blast_cards WHERE image_bytes IS NOT NULL AND length(image_bytes) > 0'
                )
                .all() as Array<{ id: string; mime_type: string; image_bytes: Uint8Array }>;
              for (const row of existingBlobRows) {
                if (incomingIds.has(row.id) && row.image_bytes && row.image_bytes.byteLength > 0) {
                  preservedBlobs.set(row.id, {
                    mimeType: row.mime_type || '',
                    bytes: new Uint8Array(row.image_bytes),
                  });
                }
              }
            }
            db.exec('DELETE FROM pixel_blast_cards;');
            db.exec('DELETE FROM pixel_blast_decks;');
          }

          if (clean.pixelBlastDecks.length > 0) {
            for (const deck of clean.pixelBlastDecks) {
              upsertPbDeckStmt.run(
                deck.id,
                deck.name,
                deck.sortOrder,
                deck.createdAt || now,
                deck.updatedAt || now
              );
            }
          } else {
            db.prepare(
              'INSERT OR IGNORE INTO pixel_blast_decks (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
            ).run(
              DEFAULT_PIXEL_BLAST_DECK_ID,
              DEFAULT_PIXEL_BLAST_DECK_NAME,
              0,
              now,
              now
            );
          }

          for (const card of clean.pixelBlastCards) {
            const preserved = preservedBlobs.get(card.id) || null;
            upsertPbCardMetaStmt.run(
              card.id,
              card.deckId,
              card.title,
              card.sourceLabel,
              card.sourceKind,
              card.filename,
              preserved?.mimeType || card.mimeType,
              preserved?.bytes ?? null,
              card.externalUrl,
              card.width ?? null,
              card.height ?? null,
              card.sortOrder,
              card.createdAt || now
            );
          }
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return {
        mode: restoreMode,
        restoredSettings: clean.settings.length,
        restoredMeta: clean.galleryMeta.length,
        restoredAlbums: clean.albums.length,
        restoredAlbumItems: clean.albumItems.length,
        restoredPixelBlastDecks: clean.hasPixelBlastScope ? clean.pixelBlastDecks.length : 0,
        restoredPixelBlastCards: clean.hasPixelBlastScope ? clean.pixelBlastCards.length : 0,
        skippedEntries: clean.skippedEntries,
      };
    },

    searchWorkspaceStorage(rawQuery, rawLimit = 20) {
      const q = sanitizeSearchQuery(rawQuery);
      if (!q) return [];
      const limit = Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.round(rawLimit || 20)));
      const pattern = `%${escapeLikePattern(q)}%`;
      const results: WorkspaceSearchResult[] = [];
      const lowerQ = q.toLowerCase();

      const albumRows = db
        .prepare(`
          SELECT a.id, a.name, a.description, a.color, COUNT(i.meta_key) AS item_count
          FROM virtual_albums a
          LEFT JOIN album_items i ON i.album_id = a.id
          WHERE a.name LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\'
          GROUP BY a.id
          ORDER BY a.updated_at DESC
          LIMIT 8
        `)
        .all(pattern, pattern) as Array<{
        id: string;
        name: string;
        description: string;
        color: string;
        item_count: number;
      }>;
      for (const row of albumRows) {
        results.push({
          id: `album:${row.id}`,
          kind: 'album',
          title: row.name,
          subtitle: row.description
            ? `${row.description} · ${row.item_count} item(s)`
            : `Virtual album · ${row.item_count} item(s)`,
          scope: 'all',
          albumId: row.id,
          queryText: '',
          itemCount: Number(row.item_count || 0),
          color: row.color || '#2563EB',
        });
      }

      const tagRows = db
        .prepare(`
          SELECT scope, tags_json
          FROM gallery_metadata
          WHERE tags_json LIKE ? ESCAPE '\\'
          LIMIT 120
        `)
        .all(pattern) as Array<{ scope: string; tags_json: string }>;
      const tagCounts = new Map<string, { count: number; scope: string }>();
      for (const row of tagRows) {
        try {
          const tags = sanitizeTagsArray(JSON.parse(row.tags_json || '[]'));
          for (const t of tags) {
            if (!t.includes(lowerQ)) continue;
            const prev = tagCounts.get(t);
            tagCounts.set(t, {
              count: (prev?.count || 0) + 1,
              scope: prev?.scope || row.scope || 'local',
            });
          }
        } catch {
          // ignore malformed row
        }
      }
      for (const [tag, info] of Array.from(tagCounts.entries()).slice(0, 8)) {
        results.push({
          id: `tag:${tag}`,
          kind: 'tag',
          title: `#${tag}`,
          subtitle: `Tag across ${info.count} saved item(s)`,
          scope: info.scope,
          tag,
          queryText: tag,
          itemCount: info.count,
        });
      }

      const fileRows = db
        .prepare(`
          SELECT i.meta_key, i.scope, i.filename, i.relative_path, i.album_id, a.name AS album_name
          FROM album_items i
          INNER JOIN virtual_albums a ON a.id = i.album_id
          WHERE i.filename LIKE ? ESCAPE '\\' OR i.relative_path LIKE ? ESCAPE '\\' OR i.scope LIKE ? ESCAPE '\\'
          ORDER BY i.added_at DESC
          LIMIT ?
        `)
        .all(pattern, pattern, pattern, limit) as Array<{
        meta_key: string;
        scope: string;
        filename: string;
        relative_path: string;
        album_id: string;
        album_name: string;
      }>;
      const seenFiles = new Set<string>();
      for (const row of fileRows) {
        if (seenFiles.has(row.meta_key)) continue;
        seenFiles.add(row.meta_key);
        results.push({
          id: `file:${row.meta_key}`,
          kind: 'file',
          title: row.filename,
          subtitle: `${row.album_name} · ${row.relative_path}`,
          scope: row.scope,
          albumId: row.album_id,
          metaKey: row.meta_key,
          queryText: row.filename,
        });
        if (results.length >= limit) break;
      }

      if (results.length < limit) {
        const metaKeyRows = db
          .prepare(`
            SELECT meta_key, scope, rating, starred
            FROM gallery_metadata
            WHERE meta_key LIKE ? ESCAPE '\\'
            ORDER BY updated_at DESC
            LIMIT ?
          `)
          .all(pattern, limit - results.length) as Array<{
          meta_key: string;
          scope: string;
          rating: number;
          starred: number | null;
        }>;
        for (const row of metaKeyRows) {
          if (seenFiles.has(row.meta_key)) continue;
          seenFiles.add(row.meta_key);
          const parts = row.meta_key.split('::');
          const relPath = parts[1] || row.meta_key;
          const filename = relPath.split('/').pop() || relPath;
          const badges: string[] = [];
          if (row.starred === 1) badges.push('Starred');
          if (row.rating > 0) badges.push(`${row.rating}★`);
          results.push({
            id: `meta:${row.meta_key}`,
            kind: 'file',
            title: filename,
            subtitle: `${badges.length > 0 ? badges.join(' · ') + ' · ' : ''}${relPath}`,
            scope: row.scope,
            metaKey: row.meta_key,
            queryText: filename,
          });
          if (results.length >= limit) break;
        }
      }

      return results.slice(0, limit);
    },
  };
}
