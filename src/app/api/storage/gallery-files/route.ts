/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_GALLERY_FOLDER_FILES,
  MAX_GALLERY_FOLDER_FILE_BYTES,
  MAX_STORAGE_PAYLOAD_BYTES,
  isValidGalleryFolderFileId,
  type GalleryFolderFileInput,
  type GalleryFolderManifestEntryInput,
} from '@/server/storageValidation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/gallery-files
 * Returns lightweight SQLite media cache usage (file count and total bytes) for Local Gallery,
 * or full persisted file metadata + durable URLs when `?list=1` is supplied for session recovery.
 */
export async function GET(req?: Request) {
  try {
    const store = getSqliteStore();
    const stats = store.getGalleryFolderCacheStats();
    let wantsList = false;
    if (req?.url) {
      try {
        const parsed = new URL(req.url);
        wantsList = parsed.searchParams.get('list') === '1';
      } catch {
        wantsList = false;
      }
    }
    if (wantsList) {
      const files = store.listGalleryFolderFiles();
      const folderName = files.find((f) => f.folderName.trim())?.folderName || '';
      return NextResponse.json(
        { ...stats, folderName, files },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }
    return NextResponse.json(stats, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[storage/gallery-files] GET failed:', err);
    return NextResponse.json({ error: 'Unable to read gallery cache stats.' }, { status: 500 });
  }
}

/**
 * POST /api/storage/gallery-files
 * Persists uploaded local gallery folder files (multipart/form-data) or folder manifest entries (application/json)
 * into local SQLite.
 */
export async function POST(req: Request) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    const store = getSqliteStore();

    if (contentType.includes('application/json')) {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_STORAGE_PAYLOAD_BYTES * 2) {
        return NextResponse.json({ error: 'Manifest payload too large.' }, { status: 413 });
      }
      let body: unknown;
      try {
        body = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON manifest payload.' }, { status: 400 });
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return NextResponse.json({ error: 'Expected JSON object manifest body.' }, { status: 400 });
      }
      const obj = body as {
        action?: string;
        folderName?: unknown;
        replace?: unknown;
        entries?: unknown;
      };
      if (obj.action !== 'manifest' || !Array.isArray(obj.entries)) {
        return NextResponse.json(
          { error: 'Expected `{ action: "manifest", entries: [...] }`.' },
          { status: 400 }
        );
      }
      const folderName =
        typeof obj.folderName === 'string' ? obj.folderName.trim().slice(0, 160) : '';
      const replaceExisting = obj.replace === true;
      const manifestInputs: GalleryFolderManifestEntryInput[] = [];
      for (let i = 0; i < Math.min(obj.entries.length, MAX_GALLERY_FOLDER_FILES); i += 1) {
        const raw = obj.entries[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const rec = raw as Record<string, unknown>;
        const id =
          typeof rec.id === 'string' && isValidGalleryFolderFileId(rec.id)
            ? rec.id.trim()
            : `fg_${Date.now()}_${i}`;
        manifestInputs.push({
          id,
          folderName:
            typeof rec.folderName === 'string' && rec.folderName.trim()
              ? rec.folderName.trim()
              : folderName,
          relativePath: typeof rec.relativePath === 'string' ? rec.relativePath : undefined,
          filename: typeof rec.filename === 'string' ? rec.filename : undefined,
          mimeType: typeof rec.mimeType === 'string' ? rec.mimeType : undefined,
          width: typeof rec.width === 'number' ? rec.width : undefined,
          height: typeof rec.height === 'number' ? rec.height : undefined,
          lastModified: typeof rec.lastModified === 'number' ? rec.lastModified : undefined,
          originalSizeBytes:
            typeof rec.originalSizeBytes === 'number' ? rec.originalSizeBytes : undefined,
          isThumbnail: typeof rec.isThumbnail === 'boolean' ? rec.isThumbnail : false,
        });
      }

      const count = store.upsertGalleryFolderManifest(manifestInputs, replaceExisting);
      return NextResponse.json({ ok: true, count }, { status: 201 });
    }

    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { error: 'Expected multipart/form-data or application/json payload.' },
        { status: 400 }
      );
    }

    const form = await req.formData();
    const replaceExisting = String(form.get('replace') ?? 'true').toLowerCase() !== 'false';
    const rawFolderName = form.get('folderName');
    const folderName = typeof rawFolderName === 'string' ? rawFolderName.trim().slice(0, 160) : '';

    const rawMetaJson = form.get('meta');
    let metaList: Array<{
      id?: string;
      relativePath?: string;
      filename?: string;
      mimeType?: string;
      width?: number;
      height?: number;
      lastModified?: number;
      originalSizeBytes?: number;
      isThumbnail?: boolean;
    }> = [];
    if (typeof rawMetaJson === 'string' && rawMetaJson.trim()) {
      try {
        const parsed = JSON.parse(rawMetaJson);
        if (Array.isArray(parsed)) metaList = parsed;
      } catch {
        return NextResponse.json({ error: 'Invalid gallery file metadata JSON.' }, { status: 400 });
      }
    }

    const fileEntries = form.getAll('files').filter(
      (entry): entry is File => typeof File !== 'undefined' && entry instanceof File
    );
    if (fileEntries.length === 0) {
      return NextResponse.json({ error: 'No files supplied.' }, { status: 400 });
    }

    const inputs: GalleryFolderFileInput[] = [];
    for (let i = 0; i < Math.min(fileEntries.length, MAX_GALLERY_FOLDER_FILES); i += 1) {
      const file = fileEntries[i];
      const meta = metaList[i] || {};
      if (file.size <= 0) continue;
      if (file.size > MAX_GALLERY_FOLDER_FILE_BYTES) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds the 25 MB limit.` },
          { status: 413 }
        );
      }

      const id =
        typeof meta.id === 'string' && isValidGalleryFolderFileId(meta.id)
          ? meta.id.trim()
          : `fg_${Date.now()}_${i}`;

      const ab = await file.arrayBuffer();
      inputs.push({
        id,
        folderName,
        relativePath: typeof meta.relativePath === 'string' ? meta.relativePath : file.name,
        filename: typeof meta.filename === 'string' ? meta.filename : file.name,
        mimeType:
          typeof meta.mimeType === 'string' && meta.mimeType.trim()
            ? meta.mimeType
            : file.type,
        fileBytes: new Uint8Array(ab),
        width: typeof meta.width === 'number' ? meta.width : undefined,
        height: typeof meta.height === 'number' ? meta.height : undefined,
        lastModified: typeof meta.lastModified === 'number' ? meta.lastModified : undefined,
        originalSizeBytes:
          typeof meta.originalSizeBytes === 'number' ? meta.originalSizeBytes : undefined,
        isThumbnail: typeof meta.isThumbnail === 'boolean' ? meta.isThumbnail : false,
      });
    }

    const saved = store.replaceGalleryFolderFiles(inputs, replaceExisting);
    return NextResponse.json({ ok: true, files: saved }, { status: 201 });
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/gallery-files] POST failed:', err);
    return NextResponse.json({ error: 'Unable to save gallery folder files.' }, { status: 500 });
  }
}

/**
 * DELETE /api/storage/gallery-files
 * Clears persisted binary files for the active local gallery folder.
 */
export async function DELETE() {
  try {
    const store = getSqliteStore();
    const cleared = store.clearGalleryFolderFiles();
    return NextResponse.json({ ok: true, cleared }, { status: 200 });
  } catch (err) {
    console.error('[storage/gallery-files] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to clear gallery folder files.' }, { status: 500 });
  }
}
