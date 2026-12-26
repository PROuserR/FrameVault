import { NextRequest } from 'next/server';
import {
  explainUnsafeExternalUrl,
  fetchValidImageBuffer,
  isSafePublicExternalUrl,
} from '@/server/fetchHelpers';
import {
  NetworkSecurityError,
  SANDBOX_MEDIA_CSP,
  resolveSafeServedMediaType,
} from '@/server/networkSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const imageUrl = (req.nextUrl.searchParams.get('url') || '').trim();
    if (!imageUrl) {
      return new Response('Missing url query parameter', { status: 400 });
    }
    if (!isSafePublicExternalUrl(imageUrl)) {
      return new Response(explainUnsafeExternalUrl(imageUrl), { status: 400 });
    }

    const referer = req.nextUrl.searchParams.get('referer') || undefined;
    const relayUrl = (req.nextUrl.searchParams.get('relayUrl') || '').trim() || undefined;
    if (relayUrl && !isSafePublicExternalUrl(relayUrl)) {
      return new Response('Invalid or private relay URL.', { status: 400 });
    }

    const cachedOrFetched = await fetchValidImageBuffer(imageUrl, {
      explicitReferer: referer,
      relayUrl,
      timeoutMs: 8000,
    });

    if (!cachedOrFetched) {
      return new Response('Failed to fetch remote image', { status: 502 });
    }

    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch && ifNoneMatch === cachedOrFetched.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: cachedOrFetched.etag,
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
          'X-Image-Cache': cachedOrFetched.fromCache ? 'HIT' : 'MISS',
        },
      });
    }

    const safeMedia = resolveSafeServedMediaType(
      cachedOrFetched.contentType || 'image/jpeg',
      cachedOrFetched.buf
    );

    const headers: Record<string, string> = {
      'Content-Type': safeMedia.contentType,
      'Content-Length': cachedOrFetched.buf.byteLength.toString(),
      ETag: cachedOrFetched.etag,
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      'X-Image-Cache': cachedOrFetched.fromCache ? 'HIT' : 'MISS',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': SANDBOX_MEDIA_CSP,
    };
    if (safeMedia.forceAttachment) {
      headers['Content-Disposition'] = 'attachment';
    }

    return new Response(new Uint8Array(cachedOrFetched.buf), {
      status: 200,
      headers,
    });
  } catch (err: any) {
    if (err instanceof NetworkSecurityError) {
      return new Response(err.message, { status: err.status });
    }
    return new Response(`Proxy error: ${err?.message || 'Unknown error'}`, {
      status: 502,
    });
  }
}

