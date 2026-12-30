/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SANDBOX_MEDIA_CSP, resolveSafeServedMediaType } from '@/server/networkSecurity';
import { getSqliteStore } from '@/server/sqliteDb';
import { isValidStudioAssetId } from '@/server/storageValidation';
import {
  buildThumbCacheKey,
  getOrCreateOptimizedThumb,
  isOptimizableRasterMime,
  parseThumbRequest,
} from '@/server/imageThumbOptimizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/studio-assets/[id]
 * Serves persisted studio binary assets with strict MIME sniffing prevention,
 * sandboxed CSP, and attachment fallback for non-inline-safe payloads.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const decoded = decodeURIComponent(id || '');
    if (!isValidStudioAssetId(decoded)) {
      return NextResponse.json({ error: 'Invalid studio asset ID.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const record = store.getStudioAssetBinary(decoded);
    if (!record) {
      return NextResponse.json({ error: 'Studio asset not found.' }, { status: 404 });
    }

    const safeFilename = record.filename.replace(/["\\\r\n]/g, '_').slice(0, 140) || 'asset';
    const fullBuffer = Buffer.from(record.bytes);
    const safeMedia = resolveSafeServedMediaType(record.mimeType, fullBuffer, safeFilename);
    const allowInline = record.isInlineSafe && !safeMedia.forceAttachment;
    const disposition = allowInline ? 'inline' : 'attachment';
    const servedContentType = safeMedia.forceAttachment ? safeMedia.contentType : record.mimeType;

    // Optional cached WebP/AVIF thumbnails for server-managed studio raster assets
    const reqUrl = new URL(req.url);
    const thumbReq = parseThumbRequest(reqUrl.searchParams, req.headers.get('accept'));
    if (thumbReq.enabled && allowInline && isOptimizableRasterMime(servedContentType)) {
      const cacheKey = buildThumbCacheKey({
        namespace: 'studio-asset',
        id: decoded,
        width: thumbReq.width,
        format: thumbReq.format,
        sourceByteLength: fullBuffer.byteLength,
      });
      const thumb = await getOrCreateOptimizedThumb({
        cacheKey,
        sourceBuffer: fullBuffer,
        sourceMime: servedContentType,
        width: thumbReq.width,
        format: thumbReq.format,
      });

      const ifNoneMatch = req.headers.get('if-none-match');
      if (ifNoneMatch && ifNoneMatch === thumb.etag) {
        return new NextResponse(null, {
          status: 304,
          headers: {
            ETag: thumb.etag,
            Vary: 'Accept',
            'Cache-Control': 'private, max-age=86400',
          },
        });
      }

      return new NextResponse(new Uint8Array(thumb.buffer), {
        status: 200,
        headers: {
          'Content-Type': thumb.contentType,
          'Content-Length': String(thumb.buffer.byteLength),
          ETag: thumb.etag,
          Vary: 'Accept',
          'X-FrameVault-Thumb': thumb.optimized ? (thumb.cacheHit ? 'hit' : 'miss') : 'fallback',
          'Content-Disposition': `inline; filename="${safeFilename}"`,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': SANDBOX_MEDIA_CSP,
          'Cache-Control': 'private, max-age=86400',
        },
      });
    }

    return new NextResponse(fullBuffer, {
      status: 200,
      headers: {
        'Content-Type': servedContentType,
        'Content-Length': String(fullBuffer.byteLength),
        'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (err) {
    console.error('[storage/studio-assets/[id]] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load studio asset.' }, { status: 500 });
  }
}
