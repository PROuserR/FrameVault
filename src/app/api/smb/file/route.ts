import { NextRequest, NextResponse } from 'next/server';
import {
  deleteSmbSession,
  formatFriendlySmbError,
  openSmbFileStream,
  readSmbShareImage,
} from '@/server/smbService';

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

    // Fast cached WebP thumbnails (<=640px)
    if (thumb && !download) {
      const result = await readSmbShareImage({
        sessionId,
        relativePath: relPath,
        thumbnail: true,
      });

      if (ifNoneMatch && ifNoneMatch === result.etag) {
        return new Response(null, {
          status: 304,
          headers: {
            ETag: result.etag,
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
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Zero-RAM pipelined streaming for full-resolution images & safe attachment downloads
    const streamed = await openSmbFileStream({
      sessionId,
      relativePath: relPath,
      allowNonImageDownload: download,
      ifNoneMatch,
    });

    if (streamed.notModified || !('stream' in streamed)) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: streamed.etag,
          'Cache-Control': 'private, max-age=120',
        },
      });
    }

    const headers: Record<string, string> = {
      'Content-Type': streamed.contentType,
      'Content-Length': streamed.contentLength.toString(),
      ETag: streamed.etag,
      'Cache-Control': 'private, max-age=120',
      'X-Content-Type-Options': 'nosniff',
    };
    if (download || !streamed.isImage) {
      const encodedName = encodeURIComponent(streamed.filename);
      headers['Content-Disposition'] = `attachment; filename="${streamed.filename}"; filename*=UTF-8''${encodedName}`;
    }

    return new Response(streamed.stream, {
      status: 200,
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
