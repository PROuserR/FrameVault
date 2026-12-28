/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  MAX_ALBUM_ITEMS_BATCH,
  MAX_GALLERY_FOLDER_FILES,
  MAX_GALLERY_FOLDER_FILE_BYTES,
  MAX_META_BATCH_SIZE,
  MAX_STUDIO_ASSETS_PER_SCOPE,
  MAX_STUDIO_ASSET_BYTES,
  classifyGalleryFolderFileMime,
  isValidGalleryFolderFileId,
  isValidStudioAssetId,
  isValidStudioAssetScope,
  sanitizeAlbumColor,
  sanitizeAlbumDescription,
  sanitizeAlbumItemInput,
  sanitizeAlbumName,
  sanitizeGalleryMetaEntry,
  sanitizeMetaKey,
  sanitizeRatingValue,
  sanitizeScope,
  sanitizeTagsArray,
  type StudioAssetScope,
} from '../storageValidation';
import { SqliteAuthError, type SavedGalleryMetaRow, type SqliteStore } from './schema';

export type GalleryRepository = Pick<
  SqliteStore,
  | 'getGalleryMetadataMap'
  | 'upsertGalleryMetadataEntries'
  | 'deleteGalleryMetadata'
  | 'listAlbums'
  | 'getAlbumById'
  | 'createAlbum'
  | 'updateAlbum'
  | 'deleteAlbum'
  | 'getAlbumItems'
  | 'addItemsToAlbum'
  | 'removeItemsFromAlbum'
  | 'upsertGalleryFolderManifest'
  | 'replaceGalleryFolderFiles'
  | 'getGalleryFolderCacheStats'
  | 'listGalleryFolderFiles'
  | 'clearGalleryFolderFiles'
  | 'getGalleryFolderFileBinary'
  | 'saveStudioAssets'
  | 'clearStudioAssets'
  | 'getStudioAssetBinary'
>;

export function createGalleryRepository(db: DatabaseSync): GalleryRepository {
  const selectAllGalleryMetaStmt = db.prepare(
    'SELECT meta_key, starred, rating, tags_json, updated_at FROM gallery_metadata'
  );
  const selectScopedGalleryMetaStmt = db.prepare(
    'SELECT meta_key, starred, rating, tags_json, updated_at FROM gallery_metadata WHERE scope = ?'
  );
  const selectOneGalleryMetaStmt = db.prepare(
    'SELECT starred, rating, tags_json FROM gallery_metadata WHERE meta_key = ?'
  );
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
  const deleteGalleryMetaStmt = db.prepare('DELETE FROM gallery_metadata WHERE meta_key = ?');

  const selectAlbumsStmt = db.prepare(
    'SELECT id, name, description, color, created_at, updated_at FROM virtual_albums ORDER BY updated_at DESC, name ASC'
  );
  const selectAlbumByIdStmt = db.prepare(
    'SELECT id, name, description, color, created_at, updated_at FROM virtual_albums WHERE id = ?'
  );
  const insertAlbumStmt = db.prepare(
    'INSERT INTO virtual_albums (id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const updateAlbumStmt = db.prepare(
    'UPDATE virtual_albums SET name = ?, description = ?, color = ?, updated_at = ? WHERE id = ?'
  );
  const touchAlbumStmt = db.prepare('UPDATE virtual_albums SET updated_at = ? WHERE id = ?');
  const deleteAlbumStmt = db.prepare('DELETE FROM virtual_albums WHERE id = ?');
  const selectAllAlbumMetaKeysStmt = db.prepare('SELECT album_id, meta_key FROM album_items');
  const selectAlbumMetaKeysStmt = db.prepare('SELECT meta_key FROM album_items WHERE album_id = ?');
  const selectAlbumItemsStmt = db.prepare(
    'SELECT album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at FROM album_items WHERE album_id = ? ORDER BY added_at DESC, filename ASC'
  );
  const upsertAlbumItemStmt = db.prepare(`
    INSERT INTO album_items (album_id, meta_key, scope, filename, relative_path, size_bytes, media_kind, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(album_id, meta_key) DO UPDATE SET
      filename = excluded.filename,
      relative_path = excluded.relative_path,
      size_bytes = excluded.size_bytes,
      media_kind = excluded.media_kind
  `);
  const deleteAlbumItemStmt = db.prepare(
    'DELETE FROM album_items WHERE album_id = ? AND meta_key = ?'
  );

  return {
    getGalleryMetadataMap(scope) {
      const rows = scope
        ? (selectScopedGalleryMetaStmt.all(sanitizeScope(scope)) as Array<{
            meta_key: string;
            starred: number | null;
            rating: number;
            tags_json: string;
            updated_at: number;
          }>)
        : (selectAllGalleryMetaStmt.all() as Array<{
            meta_key: string;
            starred: number | null;
            rating: number;
            tags_json: string;
            updated_at: number;
          }>);
      const out: Record<string, SavedGalleryMetaRow> = {};
      for (const row of rows) {
        let tags: string[] = [];
        try {
          tags = sanitizeTagsArray(JSON.parse(row.tags_json));
        } catch {
          tags = [];
        }
        const entry: SavedGalleryMetaRow = {
          updatedAt: Number(row.updated_at) || 0,
        };
        if (row.starred === 1) entry.starred = true;
        else if (row.starred === 0) entry.starred = false;
        const rating = sanitizeRatingValue(row.rating);
        if (rating > 0) entry.rating = rating;
        if (tags.length > 0) entry.tags = tags;
        out[row.meta_key] = entry;
      }
      return out;
    },

    upsertGalleryMetadataEntries(rawEntries) {
      const slice = rawEntries.slice(0, MAX_META_BATCH_SIZE);
      let applied = 0;
      db.exec('BEGIN');
      try {
        for (const raw of slice) {
          const entry = sanitizeGalleryMetaEntry(raw);
          if (!entry) continue;
          const existing = selectOneGalleryMetaStmt.get(entry.metaKey) as
            | { starred: number | null; rating: number; tags_json: string }
            | undefined;

          const nextStarred =
            typeof entry.starred === 'boolean'
              ? entry.starred
                ? 1
                : 0
              : existing
                ? existing.starred
                : null;
          const nextRating =
            typeof entry.rating === 'number'
              ? sanitizeRatingValue(entry.rating)
              : existing
                ? sanitizeRatingValue(existing.rating)
                : 0;
          let nextTags: string[] = [];
          if (Array.isArray(entry.tags)) {
            nextTags = sanitizeTagsArray(entry.tags);
          } else if (existing) {
            try {
              nextTags = sanitizeTagsArray(JSON.parse(existing.tags_json));
            } catch {
              nextTags = [];
            }
          }

          if (nextStarred === null && nextRating === 0 && nextTags.length === 0) {
            deleteGalleryMetaStmt.run(entry.metaKey);
          } else {
            upsertGalleryMetaStmt.run(
              entry.metaKey,
              entry.scope,
              nextStarred,
              nextRating,
              JSON.stringify(nextTags),
              entry.updatedAt || Date.now()
            );
          }
          applied++;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return applied;
    },

    deleteGalleryMetadata(metaKey) {
      const cleanKey = sanitizeMetaKey(metaKey);
      if (!cleanKey) return false;
      const result = deleteGalleryMetaStmt.run(cleanKey);
      return Number(result.changes || 0) > 0;
    },

    listAlbums() {
      const rows = selectAlbumsStmt.all() as Array<{
        id: string;
        name: string;
        description: string;
        color: string;
        created_at: number;
        updated_at: number;
      }>;
      const keyRows = selectAllAlbumMetaKeysStmt.all() as Array<{
        album_id: string;
        meta_key: string;
      }>;
      const keysByAlbum = new Map<string, string[]>();
      for (const kr of keyRows) {
        const list = keysByAlbum.get(kr.album_id) || [];
        list.push(kr.meta_key);
        keysByAlbum.set(kr.album_id, list);
      }
      return rows.map((row) => {
        const metaKeys = keysByAlbum.get(row.id) || [];
        return {
          id: row.id,
          name: row.name,
          description: row.description,
          color: row.color,
          itemCount: metaKeys.length,
          metaKeys,
          createdAt: Number(row.created_at) || 0,
          updatedAt: Number(row.updated_at) || 0,
        };
      });
    },

    getAlbumById(albumId) {
      const id = String(albumId || '').trim();
      if (!id) return null;
      const row = selectAlbumByIdStmt.get(id) as
        | {
            id: string;
            name: string;
            description: string;
            color: string;
            created_at: number;
            updated_at: number;
          }
        | undefined;
      if (!row) return null;
      const metaKeys = (selectAlbumMetaKeysStmt.all(id) as Array<{ meta_key: string }>).map(
        (r) => r.meta_key
      );
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        color: row.color,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      };
    },

    createAlbum(input) {
      const name = sanitizeAlbumName(input.name);
      if (!name) {
        throw new SqliteAuthError('Album name is required.', 400);
      }
      const description = sanitizeAlbumDescription(input.description);
      const color = sanitizeAlbumColor(input.color);
      const now = Date.now();
      const id = randomUUID();
      insertAlbumStmt.run(id, name, description, color, now, now);
      return {
        id,
        name,
        description,
        color,
        itemCount: 0,
        metaKeys: [],
        createdAt: now,
        updatedAt: now,
      };
    },

    updateAlbum(albumId, input) {
      const existing = selectAlbumByIdStmt.get(String(albumId || '').trim()) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const nextName =
        input.name !== undefined ? sanitizeAlbumName(input.name) : existing.name;
      if (!nextName) {
        throw new SqliteAuthError('Album name cannot be empty.', 400);
      }
      const nextDesc =
        input.description !== undefined
          ? sanitizeAlbumDescription(input.description)
          : existing.description;
      const nextColor =
        input.color !== undefined ? sanitizeAlbumColor(input.color) : existing.color;
      const now = Date.now();
      updateAlbumStmt.run(nextName, nextDesc, nextColor, now, existing.id);
      const metaKeys = (
        selectAlbumMetaKeysStmt.all(existing.id) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: nextName,
        description: nextDesc,
        color: nextColor,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    deleteAlbum(albumId) {
      const result = deleteAlbumStmt.run(String(albumId || '').trim());
      return Number(result.changes || 0) > 0;
    },

    getAlbumItems(albumId) {
      const rows = selectAlbumItemsStmt.all(String(albumId || '').trim()) as Array<{
        album_id: string;
        meta_key: string;
        scope: string;
        filename: string;
        relative_path: string;
        size_bytes: number;
        media_kind: 'image' | 'video' | 'audio';
        added_at: number;
      }>;
      return rows.map((row) => ({
        albumId: row.album_id,
        metaKey: row.meta_key,
        scope: row.scope,
        filename: row.filename,
        relativePath: row.relative_path,
        sizeBytes: Number(row.size_bytes) || 0,
        mediaKind: row.media_kind || 'image',
        addedAt: Number(row.added_at) || 0,
      }));
    },

    addItemsToAlbum(albumId, items) {
      const cleanId = String(albumId || '').trim();
      const existing = selectAlbumByIdStmt.get(cleanId) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const now = Date.now();
      const slice = items.slice(0, MAX_ALBUM_ITEMS_BATCH);
      db.exec('BEGIN');
      try {
        for (const raw of slice) {
          const item = sanitizeAlbumItemInput(raw);
          if (!item) continue;
          upsertAlbumItemStmt.run(
            cleanId,
            item.metaKey,
            item.scope,
            item.filename,
            item.relativePath,
            item.sizeBytes || 0,
            item.mediaKind || 'image',
            now
          );
        }
        touchAlbumStmt.run(now, cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      const metaKeys = (
        selectAlbumMetaKeysStmt.all(cleanId) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        color: existing.color,
        itemCount: metaKeys.length,
        metaKeys,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    removeItemsFromAlbum(albumId, metaKeys) {
      const cleanId = String(albumId || '').trim();
      const existing = selectAlbumByIdStmt.get(cleanId) as
        | { id: string; name: string; description: string; color: string; created_at: number }
        | undefined;
      if (!existing) return null;
      const now = Date.now();
      db.exec('BEGIN');
      try {
        for (const rawKey of metaKeys.slice(0, MAX_ALBUM_ITEMS_BATCH)) {
          const cleanKey = sanitizeMetaKey(rawKey);
          if (!cleanKey) continue;
          deleteAlbumItemStmt.run(cleanId, cleanKey);
        }
        touchAlbumStmt.run(now, cleanId);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      const remaining = (
        selectAlbumMetaKeysStmt.all(cleanId) as Array<{ meta_key: string }>
      ).map((r) => r.meta_key);
      return {
        id: existing.id,
        name: existing.name,
        description: existing.description,
        color: existing.color,
        itemCount: remaining.length,
        metaKeys: remaining,
        createdAt: Number(existing.created_at) || 0,
        updatedAt: now,
      };
    },

    upsertGalleryFolderManifest(entries, replaceExisting = true) {
      if (!Array.isArray(entries)) {
        return 0;
      }

      const now = Date.now();
      const validated: Array<{
        id: string;
        folderName: string;
        relativePath: string;
        filename: string;
        mimeType: string;
        isInlineSafe: boolean;
        width: number;
        height: number;
        lastModified: number;
        originalSizeBytes: number;
        isThumbnail: boolean;
      }> = [];

      for (const raw of entries.slice(0, MAX_GALLERY_FOLDER_FILES)) {
        if (!isValidGalleryFolderFileId(raw?.id)) {
          throw new SqliteAuthError('Invalid gallery file ID.', 400);
        }
        const filename = String(raw.filename || 'file').trim().slice(0, 220) || 'file';
        const relativePath =
          String(raw.relativePath || filename)
            .trim()
            .replace(/\\/g, '/')
            .replace(/^\/+/, '')
            .slice(0, 360) || filename;
        const folderName = String(raw.folderName || '').trim().slice(0, 160);
        const { mimeType, isInlineSafe } = classifyGalleryFolderFileMime(raw.mimeType, filename);
        const width =
          typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
            ? Math.round(raw.width)
            : 0;
        const height =
          typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
            ? Math.round(raw.height)
            : 0;
        const lastModified =
          typeof raw.lastModified === 'number' && Number.isFinite(raw.lastModified) && raw.lastModified > 0
            ? Math.round(raw.lastModified)
            : now;
        const originalSizeBytes =
          typeof raw.originalSizeBytes === 'number' &&
          Number.isFinite(raw.originalSizeBytes) &&
          raw.originalSizeBytes > 0
            ? Math.round(raw.originalSizeBytes)
            : 0;

        validated.push({
          id: raw.id.trim(),
          folderName,
          relativePath,
          filename,
          mimeType,
          isInlineSafe,
          width,
          height,
          lastModified,
          originalSizeBytes,
          isThumbnail: Boolean(raw.isThumbnail),
        });
      }

      const emptyBlob = new Uint8Array(0);
      const upsertStmt = db.prepare(`
        INSERT INTO gallery_folder_files (
          id, folder_name, relative_path, filename, mime_type,
          file_bytes, size_bytes, is_inline_safe, created_at,
          width, height, last_modified, original_size_bytes, has_binary, is_thumbnail
        )
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(id) DO UPDATE SET
          folder_name = excluded.folder_name,
          relative_path = excluded.relative_path,
          filename = excluded.filename,
          mime_type = CASE WHEN gallery_folder_files.has_binary = 1 THEN gallery_folder_files.mime_type ELSE excluded.mime_type END,
          is_inline_safe = CASE WHEN gallery_folder_files.has_binary = 1 THEN gallery_folder_files.is_inline_safe ELSE excluded.is_inline_safe END,
          width = CASE WHEN excluded.width > 0 THEN excluded.width ELSE gallery_folder_files.width END,
          height = CASE WHEN excluded.height > 0 THEN excluded.height ELSE gallery_folder_files.height END,
          last_modified = CASE WHEN excluded.last_modified > 0 THEN excluded.last_modified ELSE gallery_folder_files.last_modified END,
          original_size_bytes = CASE WHEN excluded.original_size_bytes > 0 THEN excluded.original_size_bytes ELSE gallery_folder_files.original_size_bytes END,
          is_thumbnail = CASE WHEN gallery_folder_files.has_binary = 1 THEN gallery_folder_files.is_thumbnail ELSE excluded.is_thumbnail END
      `);
      const existingCheckStmt = db.prepare('SELECT 1 FROM gallery_folder_files WHERE id = ?');

      let applied = 0;
      db.exec('BEGIN');
      try {
        let currentCount = 0;
        if (replaceExisting) {
          db.exec('DELETE FROM gallery_folder_files;');
        } else {
          const existingCountRow = db
            .prepare('SELECT COUNT(*) AS c FROM gallery_folder_files')
            .get() as { c: number } | undefined;
          currentCount = Number(existingCountRow?.c || 0);
        }

        for (const item of validated) {
          if (!replaceExisting) {
            const exists = existingCheckStmt.get(item.id);
            if (!exists) {
              if (currentCount >= MAX_GALLERY_FOLDER_FILES) continue;
              currentCount += 1;
            }
          }
          upsertStmt.run(
            item.id,
            item.folderName,
            item.relativePath,
            item.filename,
            item.mimeType,
            emptyBlob,
            item.isInlineSafe ? 1 : 0,
            now,
            item.width,
            item.height,
            item.lastModified,
            item.originalSizeBytes,
            item.isThumbnail ? 1 : 0
          );
          applied += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return applied;
    },

    replaceGalleryFolderFiles(entries, replaceExisting = true) {
      if (!Array.isArray(entries)) {
        return [];
      }

      const now = Date.now();
      const validated: Array<{
        id: string;
        folderName: string;
        relativePath: string;
        filename: string;
        mimeType: string;
        fileBytes: Uint8Array;
        sizeBytes: number;
        originalSizeBytes: number;
        width: number;
        height: number;
        lastModified: number;
        isThumbnail: boolean;
        isInlineSafe: boolean;
      }> = [];

      for (const raw of entries.slice(0, MAX_GALLERY_FOLDER_FILES)) {
        if (!isValidGalleryFolderFileId(raw?.id)) {
          throw new SqliteAuthError('Invalid gallery file ID.', 400);
        }
        if (!raw.fileBytes || raw.fileBytes.byteLength === 0) {
          continue;
        }
        if (raw.fileBytes.byteLength > MAX_GALLERY_FOLDER_FILE_BYTES) {
          throw new SqliteAuthError('Gallery file exceeds the 25 MB per-file storage limit.', 413);
        }

        const filename = String(raw.filename || 'file').trim().slice(0, 220) || 'file';
        const relativePath =
          String(raw.relativePath || filename)
            .trim()
            .replace(/\\/g, '/')
            .replace(/^\/+/, '')
            .slice(0, 360) || filename;
        const folderName = String(raw.folderName || '').trim().slice(0, 160);
        const { mimeType, isInlineSafe } = classifyGalleryFolderFileMime(raw.mimeType, filename);
        const width =
          typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
            ? Math.round(raw.width)
            : 0;
        const height =
          typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
            ? Math.round(raw.height)
            : 0;
        const lastModified =
          typeof raw.lastModified === 'number' && Number.isFinite(raw.lastModified) && raw.lastModified > 0
            ? Math.round(raw.lastModified)
            : now;
        const originalSizeBytes =
          typeof raw.originalSizeBytes === 'number' &&
          Number.isFinite(raw.originalSizeBytes) &&
          raw.originalSizeBytes > 0
            ? Math.round(raw.originalSizeBytes)
            : raw.fileBytes.byteLength;

        validated.push({
          id: raw.id.trim(),
          folderName,
          relativePath,
          filename,
          mimeType,
          fileBytes: raw.fileBytes,
          sizeBytes: raw.fileBytes.byteLength,
          originalSizeBytes,
          width,
          height,
          lastModified,
          isThumbnail: Boolean(raw.isThumbnail),
          isInlineSafe,
        });
      }

      const upsertStmt = db.prepare(`
        INSERT INTO gallery_folder_files (
          id, folder_name, relative_path, filename, mime_type,
          file_bytes, size_bytes, is_inline_safe, created_at,
          width, height, last_modified, original_size_bytes, has_binary, is_thumbnail
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET
          folder_name = excluded.folder_name,
          relative_path = excluded.relative_path,
          filename = excluded.filename,
          mime_type = excluded.mime_type,
          file_bytes = excluded.file_bytes,
          size_bytes = excluded.size_bytes,
          is_inline_safe = excluded.is_inline_safe,
          created_at = excluded.created_at,
          width = CASE WHEN excluded.width > 0 THEN excluded.width ELSE gallery_folder_files.width END,
          height = CASE WHEN excluded.height > 0 THEN excluded.height ELSE gallery_folder_files.height END,
          last_modified = CASE WHEN excluded.last_modified > 0 THEN excluded.last_modified ELSE gallery_folder_files.last_modified END,
          original_size_bytes = CASE WHEN excluded.original_size_bytes > 0 THEN excluded.original_size_bytes ELSE gallery_folder_files.original_size_bytes END,
          has_binary = 1,
          is_thumbnail = excluded.is_thumbnail
      `);
      const existingCheckStmt = db.prepare('SELECT 1 FROM gallery_folder_files WHERE id = ?');
      const saved: typeof validated = [];

      db.exec('BEGIN');
      try {
        let currentCount = 0;
        if (replaceExisting) {
          db.exec('DELETE FROM gallery_folder_files;');
        } else {
          const existingCountRow = db
            .prepare('SELECT COUNT(*) AS c FROM gallery_folder_files')
            .get() as { c: number } | undefined;
          currentCount = Number(existingCountRow?.c || 0);
        }

        for (const item of validated) {
          if (!replaceExisting) {
            const exists = existingCheckStmt.get(item.id);
            if (!exists) {
              if (currentCount >= MAX_GALLERY_FOLDER_FILES) continue;
              currentCount += 1;
            }
          }
          upsertStmt.run(
            item.id,
            item.folderName,
            item.relativePath,
            item.filename,
            item.mimeType,
            item.fileBytes,
            item.sizeBytes,
            item.isInlineSafe ? 1 : 0,
            now,
            item.width,
            item.height,
            item.lastModified,
            item.originalSizeBytes,
            item.isThumbnail ? 1 : 0
          );
          saved.push(item);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return saved.map((item) => ({
        id: item.id,
        filename: item.filename,
        relativePath: item.relativePath,
        mimeType: item.mimeType,
        sizeBytes: item.originalSizeBytes > 0 ? item.originalSizeBytes : item.sizeBytes,
        originalSizeBytes: item.originalSizeBytes,
        width: item.width,
        height: item.height,
        lastModified: item.lastModified,
        hasBinary: true,
        isThumbnail: item.isThumbnail,
        isInlineSafe: item.isInlineSafe,
        url: `/api/storage/gallery-files/${encodeURIComponent(item.id)}`,
      }));
    },

    getGalleryFolderCacheStats() {
      const row = db
        .prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size_bytes), 0) AS bytes FROM gallery_folder_files')
        .get() as { c: number; bytes: number } | undefined;
      return {
        fileCount: Number(row?.c || 0),
        totalBytes: Number(row?.bytes || 0),
      };
    },

    listGalleryFolderFiles() {
      const rows = db
        .prepare(
          `SELECT id, folder_name, relative_path, filename, mime_type, size_bytes, is_inline_safe,
                  created_at, width, height, last_modified, original_size_bytes, has_binary, is_thumbnail
           FROM gallery_folder_files
           ORDER BY relative_path ASC, filename ASC`
        )
        .all() as Array<{
        id: string;
        folder_name: string;
        relative_path: string;
        filename: string;
        mime_type: string;
        size_bytes: number;
        is_inline_safe: number;
        created_at: number;
        width: number;
        height: number;
        last_modified: number;
        original_size_bytes: number;
        has_binary: number;
        is_thumbnail: number;
      }>;
      return rows.map((row) => {
        const classified = classifyGalleryFolderFileMime(row.mime_type, row.filename);
        const hasBinary = row.has_binary === 1 && Number(row.size_bytes) > 0;
        const isInlineSafe = row.is_inline_safe === 1 && classified.isInlineSafe;
        const originalSizeBytes = Number(row.original_size_bytes) || Number(row.size_bytes) || 0;
        return {
          id: row.id,
          folderName: row.folder_name || '',
          filename: row.filename || 'file',
          relativePath: row.relative_path || row.filename || 'file',
          mimeType: classified.mimeType,
          sizeBytes: originalSizeBytes,
          originalSizeBytes,
          width: Number(row.width) || 0,
          height: Number(row.height) || 0,
          lastModified: Number(row.last_modified) || Number(row.created_at) || Date.now(),
          hasBinary,
          isThumbnail: row.is_thumbnail === 1,
          isInlineSafe,
          url: hasBinary ? `/api/storage/gallery-files/${encodeURIComponent(row.id)}` : '',
          createdAt: Number(row.created_at) || Date.now(),
        };
      });
    },

    clearGalleryFolderFiles() {
      const result = db.prepare('DELETE FROM gallery_folder_files').run();
      return Number(result.changes || 0);
    },

    getGalleryFolderFileBinary(id) {
      if (!isValidGalleryFolderFileId(id)) return null;
      const row = db
        .prepare(
          'SELECT mime_type, file_bytes, filename, is_inline_safe, has_binary FROM gallery_folder_files WHERE id = ?'
        )
        .get(id.trim()) as
        | {
            mime_type: string;
            file_bytes: Uint8Array | null;
            filename: string;
            is_inline_safe: number;
            has_binary: number;
          }
        | undefined;
      if (!row || row.has_binary === 0 || !row.file_bytes || row.file_bytes.byteLength === 0) {
        return null;
      }
      const classified = classifyGalleryFolderFileMime(row.mime_type, row.filename);
      const isInlineSafe = row.is_inline_safe === 1 && classified.isInlineSafe;
      return {
        mimeType: isInlineSafe ? classified.mimeType : 'application/octet-stream',
        bytes: row.file_bytes,
        filename: row.filename || 'file',
        isInlineSafe,
      };
    },

    saveStudioAssets(scope, entries, replaceScope = false) {
      if (!isValidStudioAssetScope(scope)) {
        throw new SqliteAuthError('Invalid studio asset scope.', 400);
      }
      if (!Array.isArray(entries) || entries.length === 0) {
        return [];
      }

      const now = Date.now();
      const validated: Array<{
        id: string;
        scope: StudioAssetScope;
        filename: string;
        mimeType: string;
        assetBytes: Uint8Array;
        sizeBytes: number;
        isInlineSafe: boolean;
      }> = [];

      for (const raw of entries.slice(0, MAX_STUDIO_ASSETS_PER_SCOPE)) {
        if (!isValidStudioAssetId(raw?.id)) {
          throw new SqliteAuthError('Invalid studio asset ID.', 400);
        }
        if (!raw.assetBytes || raw.assetBytes.byteLength === 0) {
          continue;
        }
        if (raw.assetBytes.byteLength > MAX_STUDIO_ASSET_BYTES) {
          throw new SqliteAuthError('Studio asset exceeds the 25 MB per-file storage limit.', 413);
        }
        const filename = String(raw.filename || 'asset.png').trim().slice(0, 220) || 'asset.png';
        const { mimeType, isInlineSafe } = classifyGalleryFolderFileMime(raw.mimeType, filename);
        validated.push({
          id: raw.id.trim(),
          scope,
          filename,
          mimeType,
          assetBytes: raw.assetBytes,
          sizeBytes: raw.assetBytes.byteLength,
          isInlineSafe,
        });
      }

      if (validated.length === 0) {
        return [];
      }

      const upsertStmt = db.prepare(`
        INSERT INTO studio_assets (
          id, scope, filename, mime_type, size_bytes, is_inline_safe, asset_bytes, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          scope = excluded.scope,
          filename = excluded.filename,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          is_inline_safe = excluded.is_inline_safe,
          asset_bytes = excluded.asset_bytes,
          created_at = excluded.created_at
      `);

      db.exec('BEGIN');
      try {
        if (replaceScope) {
          db.prepare('DELETE FROM studio_assets WHERE scope = ?').run(scope);
        }
        for (const item of validated) {
          upsertStmt.run(
            item.id,
            item.scope,
            item.filename,
            item.mimeType,
            item.sizeBytes,
            item.isInlineSafe ? 1 : 0,
            item.assetBytes,
            now
          );
        }

        const scopeIds = (
          db
            .prepare(
              'SELECT id FROM studio_assets WHERE scope = ? ORDER BY created_at DESC'
            )
            .all(scope) as Array<{ id: string }>
        ).map((r) => r.id);
        if (scopeIds.length > MAX_STUDIO_ASSETS_PER_SCOPE) {
          const dropStmt = db.prepare('DELETE FROM studio_assets WHERE id = ?');
          for (const dropId of scopeIds.slice(MAX_STUDIO_ASSETS_PER_SCOPE)) {
            dropStmt.run(dropId);
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return validated.map((item) => ({
        id: item.id,
        scope: item.scope,
        filename: item.filename,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        isInlineSafe: item.isInlineSafe,
        url: `/api/storage/studio-assets/${encodeURIComponent(item.id)}`,
        createdAt: now,
      }));
    },

    clearStudioAssets(scope) {
      if (!isValidStudioAssetScope(scope)) return 0;
      const result = db.prepare('DELETE FROM studio_assets WHERE scope = ?').run(scope);
      return Number(result.changes || 0);
    },

    getStudioAssetBinary(id) {
      if (!isValidStudioAssetId(id)) return null;
      const row = db
        .prepare(
          'SELECT scope, mime_type, asset_bytes, filename, is_inline_safe FROM studio_assets WHERE id = ?'
        )
        .get(id.trim()) as
        | {
            scope: string;
            mime_type: string;
            asset_bytes: Uint8Array | null;
            filename: string;
            is_inline_safe: number;
          }
        | undefined;
      if (!row || !row.asset_bytes || row.asset_bytes.byteLength === 0) return null;
      if (!isValidStudioAssetScope(row.scope)) return null;
      const classified = classifyGalleryFolderFileMime(row.mime_type, row.filename);
      const isInlineSafe = row.is_inline_safe === 1 && classified.isInlineSafe;
      return {
        scope: row.scope,
        mimeType: isInlineSafe ? classified.mimeType : 'application/octet-stream',
        bytes: row.asset_bytes,
        filename: row.filename || 'asset',
        isInlineSafe,
      };
    },
  };
}
