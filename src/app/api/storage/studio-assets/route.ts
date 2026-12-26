/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { SqliteAuthError, getSqliteStore } from '@/server/sqliteDb';
import {
  MAX_STUDIO_ASSETS_PER_SCOPE,
  MAX_STUDIO_ASSET_BYTES,
  isValidStudioAssetId,
  isValidStudioAssetScope,
  parseSafeStudioAssetDataUrl,
  type StudioAssetInput,
} from '@/server/storageValidation';
import { readJsonBodyWithLimit } from '@/server/rateLimiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/storage/studio-assets
 * Persists uploaded files or image data URLs for Photo Editor (`editor`),
 * GIF89a Motion (`gif`), or AI Gen & Edit (`imagegen`) into local SQLite.
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    const store = getSqliteStore();

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const rawScope = String(form.get('scope') || '').trim();
      if (!isValidStudioAssetScope(rawScope)) {
        return NextResponse.json({ error: 'Invalid studio scope.' }, { status: 400 });
      }
      const replaceScope = String(form.get('replace') ?? 'false').toLowerCase() === 'true';

      let metaList: Array<{ id?: string; filename?: string }> = [];
      const rawMetaJson = form.get('meta');
      if (typeof rawMetaJson === 'string' && rawMetaJson.trim()) {
        try {
          const parsed = JSON.parse(rawMetaJson);
          if (Array.isArray(parsed)) metaList = parsed;
        } catch {
          return NextResponse.json({ error: 'Invalid studio asset metadata JSON.' }, { status: 400 });
        }
      }

      const fileEntries = form
        .getAll('files')
        .filter((entry): entry is File => typeof File !== 'undefined' && entry instanceof File);
      if (fileEntries.length === 0) {
        return NextResponse.json({ error: 'No files supplied.' }, { status: 400 });
      }

      const inputs: StudioAssetInput[] = [];
      for (let i = 0; i < Math.min(fileEntries.length, MAX_STUDIO_ASSETS_PER_SCOPE); i += 1) {
        const file = fileEntries[i];
        const meta = metaList[i] || {};
        if (file.size <= 0) continue;
        if (file.size > MAX_STUDIO_ASSET_BYTES) {
          return NextResponse.json(
            { error: `File "${file.name}" exceeds the 25 MB limit.` },
            { status: 413 }
          );
        }

        const id =
          typeof meta.id === 'string' && isValidStudioAssetId(meta.id)
            ? meta.id.trim()
            : `sa_${rawScope}_${Date.now()}_${i}`;

        const ab = await file.arrayBuffer();
        inputs.push({
          id,
          scope: rawScope,
          filename: typeof meta.filename === 'string' ? meta.filename : file.name,
          mimeType: file.type,
          assetBytes: new Uint8Array(ab),
        });
      }

      const saved = store.saveStudioAssets(rawScope, inputs, replaceScope);
      return NextResponse.json({ ok: true, assets: saved }, { status: 201 });
    }

    if (contentType.includes('application/json')) {
      const parsed = await readJsonBodyWithLimit(req, MAX_STUDIO_ASSET_BYTES + 64 * 1024);
      if ('error' in parsed) {
        return NextResponse.json({ error: parsed.error }, { status: parsed.status });
      }
      const body = parsed.data as Record<string, unknown>;
      const rawScope = String(body?.scope || '').trim();
      if (!isValidStudioAssetScope(rawScope)) {
        return NextResponse.json({ error: 'Invalid studio scope.' }, { status: 400 });
      }

      const decoded = parseSafeStudioAssetDataUrl(body?.dataUrl);
      if (!decoded) {
        return NextResponse.json(
          { error: 'Valid base64 image data URL is required (<= 25 MB).' },
          { status: 400 }
        );
      }

      const rawId = typeof body?.id === 'string' ? body.id.trim() : '';
      const id = isValidStudioAssetId(rawId)
        ? rawId
        : `sa_${rawScope}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const filename =
        typeof body?.filename === 'string' && body.filename.trim()
          ? body.filename.trim().slice(0, 220)
          : `asset.${decoded.mimeType.split('/')[1] || 'png'}`;

      const saved = store.saveStudioAssets(
        rawScope,
        [
          {
            id,
            scope: rawScope,
            filename,
            mimeType: decoded.mimeType,
            assetBytes: decoded.bytes,
          },
        ],
        false
      );
      return NextResponse.json({ ok: true, asset: saved[0], assets: saved }, { status: 201 });
    }

    return NextResponse.json(
      { error: 'Expected multipart/form-data or application/json payload.' },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof SqliteAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[storage/studio-assets] POST failed:', err);
    return NextResponse.json({ error: 'Unable to save studio asset.' }, { status: 500 });
  }
}

/**
 * DELETE /api/storage/studio-assets?scope=editor|gif|imagegen
 * Clears all persisted binary assets for the requested creative studio scope.
 */
export async function DELETE(req: NextRequest) {
  try {
    const scope = req.nextUrl.searchParams.get('scope') || '';
    if (!isValidStudioAssetScope(scope)) {
      return NextResponse.json({ error: 'Valid studio scope is required.' }, { status: 400 });
    }
    const store = getSqliteStore();
    const cleared = store.clearStudioAssets(scope);
    return NextResponse.json({ ok: true, cleared }, { status: 200 });
  } catch (err) {
    console.error('[storage/studio-assets] DELETE failed:', err);
    return NextResponse.json({ error: 'Unable to clear studio assets.' }, { status: 500 });
  }
}
