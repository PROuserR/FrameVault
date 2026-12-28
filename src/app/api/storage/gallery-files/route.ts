/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_GALLERY_FOLDER_FILES,
  MAX_GALLERY_FOLDER_FILE_BYTES,
  isValidGalleryFolderFileId,
  type GalleryFolderFileInput,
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
 * Persists uploaded local gallery folder files (images, video, audio, companion files) into local SQLite.
 */
export async function POST(req: Request) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { error: 'Expected multipart/form-data payload.' },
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
        mimeType: file.type,
        fileBytes: new Uint8Array(ab),
      });
    }

    const store = getSqliteStore();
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
