/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { SANDBOX_MEDIA_CSP, resolveSafeServedMediaType } from '@/server/networkSecurity';
import { getSqliteStore } from '@/server/sqliteDb';
import { isValidGalleryFolderFileId } from '@/server/storageValidation';
import {
  buildThumbCacheKey,
  getOrCreateOptimizedThumb,
  isOptimizableRasterMime,
  parseThumbRequest,
} from '@/server/imageThumbOptimizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/storage/gallery-files/[id]
 * Serves persisted local gallery file bytes with HTTP Range support for audio/video
 * and forced attachment download for non-inline-safe file types.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const decoded = decodeURIComponent(id || '');
    if (!isValidGalleryFolderFileId(decoded)) {
      return NextResponse.json({ error: 'Invalid gallery file ID.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const record = store.getGalleryFolderFileBinary(decoded);
    if (!record) {
      return NextResponse.json({ error: 'Gallery file not found.' }, { status: 404 });
    }

    const safeFilename = record.filename.replace(/["\\\r\n]/g, '_').slice(0, 140) || 'file';
    const fullBuffer = Buffer.from(record.bytes);
    const totalLength = fullBuffer.byteLength;
    const safeMedia = resolveSafeServedMediaType(record.mimeType, fullBuffer, safeFilename);
    const allowInline = record.isInlineSafe && !safeMedia.forceAttachment;
    const disposition = allowInline ? 'inline' : 'attachment';
    const servedContentType = safeMedia.forceAttachment ? safeMedia.contentType : record.mimeType;

    // Optional cached WebP/AVIF thumbnails for server-managed raster gallery images
    const reqUrl = new URL(req.url);
    const thumbReq = parseThumbRequest(reqUrl.searchParams, req.headers.get('accept'));
    if (thumbReq.enabled && allowInline && isOptimizableRasterMime(servedContentType)) {
      const cacheKey = buildThumbCacheKey({
        namespace: 'gallery-file',
        id: decoded,
        width: thumbReq.width,
        format: thumbReq.format,
        sourceByteLength: totalLength,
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

    const rangeHeader = req.headers.get('range');
    if (rangeHeader && allowInline) {
      const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
      if (match) {
        const startRaw = match[1];
        const endRaw = match[2];
        let start = startRaw ? Number.parseInt(startRaw, 10) : 0;
        let end = endRaw ? Number.parseInt(endRaw, 10) : totalLength - 1;
        if (!startRaw && endRaw) {
          const suffix = Number.parseInt(endRaw, 10);
          start = Math.max(0, totalLength - suffix);
          end = totalLength - 1;
        }
        if (
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          start >= 0 &&
          end >= start &&
          start < totalLength
        ) {
          end = Math.min(end, totalLength - 1);
          const slice = fullBuffer.subarray(start, end + 1);
          return new NextResponse(slice, {
            status: 206,
            headers: {
              'Content-Type': servedContentType,
              'Content-Length': String(slice.byteLength),
              'Content-Range': `bytes ${start}-${end}/${totalLength}`,
              'Accept-Ranges': 'bytes',
              'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
              'X-Content-Type-Options': 'nosniff',
              'Content-Security-Policy': SANDBOX_MEDIA_CSP,
              'Cache-Control': 'private, max-age=86400',
            },
          });
        }
      }
      return new NextResponse(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${totalLength}`,
        },
      });
    }

    return new NextResponse(fullBuffer, {
      status: 200,
      headers: {
        'Content-Type': servedContentType,
        'Content-Length': String(totalLength),
        'Accept-Ranges': 'bytes',
        'Content-Disposition': `${disposition}; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (err) {
    console.error('[storage/gallery-files/[id]] GET failed:', err);
    return NextResponse.json({ error: 'Unable to load gallery file.' }, { status: 500 });
  }
}
