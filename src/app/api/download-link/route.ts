import { NextRequest } from 'next/server';
import { gotScraping } from 'got-scraping';
import { extractBestImageFromDetailPage } from '@/utils/scraper/htmlExtractor';
import {
  DEFAULT_USER_AGENT,
  buildRelayTarget,
  explainUnsafeExternalUrl,
  isSafePublicExternalUrl,
  sanitizeDownloadFilename,
} from '@/server/fetchHelpers';
import {
  NetworkSecurityError,
  SANDBOX_MEDIA_CSP,
  assertSafePublicUrlWithDns,
  readResponseBytesWithLimit,
  resolveSafeServedMediaType,
  safePublicFetch,
} from '@/server/networkSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_LINK_DOWNLOAD_BYTES = 100 * 1024 * 1024; // 100 MB safety cap

const CONTENT_TYPE_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'application/json': '.json',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'text/html': '.html',
};

function extractFilenameFromContentDisposition(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = headerValue.match(/filename\s*=\s*"?([^";]+)"?/i);
  return plainMatch?.[1]?.trim() || null;
}

function appendExtensionIfMissing(filename: string, contentType: string): string {
  if (/\.[a-z0-9]{2,6}$/i.test(filename)) return filename;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const ext = CONTENT_TYPE_EXT_MAP[mime];
  return ext ? `${filename}${ext}` : filename;
}

async function fetchExternalBytes(
  targetUrl: string,
  relayUrl: string,
  timeoutMs = 20000
): Promise<{
  ok: boolean;
  status: number;
  buf?: Buffer;
  contentType: string;
  contentDisposition: string | null;
  finalUrl: string;
  error?: string;
}> {
  const fetchTarget = relayUrl ? buildRelayTarget(targetUrl, relayUrl) : targetUrl;
  let originReferer = '';
  try {
    originReferer = `${new URL(targetUrl).origin}/`;
  } catch {
    originReferer = '';
  }

  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_USER_AGENT,
    Accept: '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  if (originReferer) {
    headers.Referer = originReferer;
  }

  try {
    const resp = await safePublicFetch(fetchTarget, {
      headers,
      timeoutMs,
    });

    if (resp.ok) {
      const buf = await readResponseBytesWithLimit(resp, MAX_LINK_DOWNLOAD_BYTES);
      return {
        ok: true,
        status: resp.status,
        buf,
        contentType: resp.headers.get('content-type') || 'application/octet-stream',
        contentDisposition: resp.headers.get('content-disposition'),
        finalUrl: resp.url || targetUrl,
      };
    }

    if (resp.status !== 403 && resp.status !== 401 && resp.status !== 429) {
      return {
        ok: false,
        status: resp.status,
        contentType: resp.headers.get('content-type') || 'application/octet-stream',
        contentDisposition: null,
        finalUrl: resp.url || targetUrl,
        error: `Remote server returned HTTP ${resp.status}`,
      };
    }
  } catch (err: unknown) {
    if (err instanceof NetworkSecurityError) {
      return {
        ok: false,
        status: err.status,
        contentType: 'application/octet-stream',
        contentDisposition: null,
        finalUrl: targetUrl,
        error: err.message,
      };
    }
    // Fall through to gotScraping for transport/bot-challenge cases
  }

  try {
    await assertSafePublicUrlWithDns(fetchTarget);
    const gotResp = await gotScraping({
      url: fetchTarget,
      responseType: 'buffer',
      followRedirect: false,
      headers: originReferer ? { Referer: originReferer } : undefined,
      timeout: { request: timeoutMs },
      throwHttpErrors: false,
    });

    if (gotResp.statusCode >= 200 && gotResp.statusCode < 300 && gotResp.rawBody) {
      if (gotResp.rawBody.byteLength > MAX_LINK_DOWNLOAD_BYTES) {
        return {
          ok: false,
          status: 413,
          contentType: 'application/octet-stream',
          contentDisposition: null,
          finalUrl: gotResp.url || targetUrl,
          error: 'File exceeds the 100 MB proxy limit.',
        };
      }
      return {
        ok: true,
        status: gotResp.statusCode,
        buf: Buffer.from(gotResp.rawBody),
        contentType: String(gotResp.headers['content-type'] || 'application/octet-stream'),
        contentDisposition: gotResp.headers['content-disposition']
          ? String(gotResp.headers['content-disposition'])
          : null,
        finalUrl: gotResp.url || targetUrl,
      };
    }

    return {
      ok: false,
      status: gotResp.statusCode || 502,
      contentType: 'application/octet-stream',
      contentDisposition: null,
      finalUrl: gotResp.url || targetUrl,
      error: `Remote server returned HTTP ${gotResp.statusCode || 502}`,
    };
  } catch (err: unknown) {
    if (err instanceof NetworkSecurityError) {
      return {
        ok: false,
        status: err.status,
        contentType: 'application/octet-stream',
        contentDisposition: null,
        finalUrl: targetUrl,
        error: err.message,
      };
    }
    return {
      ok: false,
      status: 502,
      contentType: 'application/octet-stream',
      contentDisposition: null,
      finalUrl: targetUrl,
      error: err instanceof Error ? err.message : 'Failed to reach remote server',
    };
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawUrl = (sp.get('url') || '').trim();
    if (!rawUrl) {
      return new Response('Missing url query parameter', { status: 400 });
    }

    if (!isSafePublicExternalUrl(rawUrl)) {
      return new Response(explainUnsafeExternalUrl(rawUrl), { status: 400 });
    }

    const relayUrl = (sp.get('relayUrl') || sp.get('relay') || '').trim();
    if (relayUrl && !isSafePublicExternalUrl(relayUrl)) {
      return new Response('Invalid or private relay URL.', { status: 400 });
    }

    const requestedFilename = sp.get('filename') || '';
    const smartImageResolve = sp.get('smartImageResolve') !== '0';

    let fetched = await fetchExternalBytes(rawUrl, relayUrl);
    if (!fetched.ok || !fetched.buf) {
      return new Response(fetched.error || 'Failed to download remote link', {
        status: fetched.status >= 400 ? fetched.status : 502,
      });
    }

    let resolvedVia = 'direct-proxy';

    // If a pasted link points to a photo detail HTML page and smartImageResolve is enabled,
    // try resolving and downloading the primary full-res image inside that page.
    if (
      smartImageResolve &&
      fetched.contentType.toLowerCase().includes('text/html') &&
      fetched.buf.byteLength < 2_500_000
    ) {
      const html = fetched.buf.toString('utf8');
      const bestImage = extractBestImageFromDetailPage(html, fetched.finalUrl || rawUrl);
      if (bestImage?.url && bestImage.url !== rawUrl && isSafePublicExternalUrl(bestImage.url)) {
        const imageAttempt = await fetchExternalBytes(bestImage.url, relayUrl, 15000);
        if (
          imageAttempt.ok &&
          imageAttempt.buf &&
          imageAttempt.buf.byteLength > 0 &&
          !imageAttempt.contentType.toLowerCase().includes('text/html')
        ) {
          fetched = imageAttempt;
          resolvedVia = 'smart-image-extract';
        }
      }
    }

    const dispositionFilename = extractFilenameFromContentDisposition(fetched.contentDisposition);
    const baseFilename = sanitizeDownloadFilename(
      requestedFilename || dispositionFilename || undefined,
      fetched.finalUrl || rawUrl
    );
    const finalFilename = appendExtensionIfMissing(baseFilename, fetched.contentType);
    const safeMedia = resolveSafeServedMediaType(fetched.contentType, fetched.buf, finalFilename);

    return new Response(new Uint8Array(fetched.buf), {
      status: 200,
      headers: {
        'Content-Type': safeMedia.contentType,
        'Content-Disposition': `attachment; filename="${finalFilename}"`,
        'Content-Length': fetched.buf.byteLength.toString(),
        'X-Resolved-Filename': encodeURIComponent(finalFilename),
        'X-Resolved-Via': resolvedVia,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    if (err instanceof NetworkSecurityError) {
      return new Response(err.message, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Unknown download error';
    return new Response(`Link download error: ${message}`, { status: 502 });
  }
}
