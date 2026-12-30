import { NextRequest, NextResponse } from 'next/server';
import {
  deleteSmbSession,
  formatFriendlySmbError,
  openSmbFileStream,
  readSmbShareImage,
} from '@/server/smbService';
import { sanitizeContentDispositionFallback } from '@/utils/smb/smbDownloadLogic';
import { SANDBOX_MEDIA_CSP, resolveSafeServedMediaType } from '@/server/networkSecurity';
import { parseThumbRequest } from '@/server/imageThumbOptimizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sessionId = req.nextUrl.searchParams.get('sessionId') || '';
    const relPath = req.nextUrl.searchParams.get('path') || '';
    const thumb = req.nextUrl.searchParams.get('thumb') === '1';
    const download = req.nextUrl.searchParams.get('download') === '1';

    if (!sessionId || !relPath) {
      return new Response('Missing sessionId or path parameter', { status: 400 });
    }

    const ifNoneMatch = req.headers.get('if-none-match');

    // Fast cached WebP/AVIF thumbnails (allowlisted buckets <=960px)
    const thumbReq = parseThumbRequest(req.nextUrl.searchParams, req.headers.get('accept'));
    if (thumb && !download) {
      const result = await readSmbShareImage({
        sessionId,
        relativePath: relPath,
        thumbnail: true,
        thumbWidth: thumbReq.width,
        thumbFormat: thumbReq.format,
      });

      if (ifNoneMatch && ifNoneMatch === result.etag) {
        return new Response(null, {
          status: 304,
          headers: {
            ETag: result.etag,
            Vary: 'Accept',
            'Cache-Control': 'private, max-age=300',
          },
        });
      }

      return new Response(new Uint8Array(result.buffer), {
        status: 200,
        headers: {
          'Content-Type': result.contentType,
          'Content-Length': result.buffer.byteLength.toString(),
          ETag: result.etag,
          Vary: 'Accept',
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        },
      });
    }

    // Zero-RAM pipelined streaming for images, videos, audio (with Range seeking), & safe downloads
    const rangeHeader = download ? null : req.headers.get('range');
    const streamed = await openSmbFileStream({
      sessionId,
      relativePath: relPath,
      allowNonImageDownload: download,
      ifNoneMatch,
      rangeHeader,
    });

    if ('rangeInvalid' in streamed && streamed.rangeInvalid) {
      return new Response('Requested range not satisfiable', {
        status: 416,
        headers: {
          'Content-Range': `bytes */${streamed.totalSize}`,
          'Accept-Ranges': 'bytes',
          ETag: streamed.etag,
        },
      });
    }

    if (('notModified' in streamed && streamed.notModified) || !('stream' in streamed)) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: streamed.etag,
          'Cache-Control': 'private, max-age=120',
        },
      });
    }

    const safeMedia = resolveSafeServedMediaType(
      streamed.contentType,
      undefined,
      streamed.filename
    );
    const forceAttachment = download || !streamed.isMedia || safeMedia.forceAttachment;
    const servedContentType = safeMedia.forceAttachment
      ? safeMedia.contentType
      : streamed.contentType;

    const headers: Record<string, string> = {
      'Content-Type': servedContentType,
      'Content-Length': streamed.contentLength.toString(),
      ETag: streamed.etag,
      'Cache-Control': 'private, max-age=120',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': SANDBOX_MEDIA_CSP,
    };
    if (!forceAttachment && streamed.isMedia) {
      headers['Accept-Ranges'] = 'bytes';
    }
    if (streamed.isPartial) {
      headers['Content-Range'] = `bytes ${streamed.rangeStart}-${streamed.rangeEnd}/${streamed.totalSize}`;
    }
    if (forceAttachment) {
      const safeFallback = sanitizeContentDispositionFallback(streamed.filename);
      const encodedName = encodeURIComponent(streamed.filename);
      headers['Content-Disposition'] = `attachment; filename="${safeFallback}"; filename*=UTF-8''${encodedName}`;
    }

    return new Response(streamed.stream, {
      status: streamed.isPartial ? 206 : 200,
      headers,
    });
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number })?.statusCode || 502;
    return new Response(formatFriendlySmbError(err), { status: statusCode });
  }
}

export async function DELETE(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId') || '';
  const deleted = deleteSmbSession(sessionId);
  return NextResponse.json({ closed: deleted });
}
