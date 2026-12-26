/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Shared SSRF-safe HTTP fetch helpers, DNS resolution IP validators, streaming byte-cap
 * readers, and active-content response header safeguards.
 */
import dns from 'node:dns/promises';
import net from 'node:net';
import { isPrivateOrLinkLocalHostname } from '@/utils/assistant/customLlmConfig.ts';

export const DEFAULT_MAX_REDIRECTS = 5;
export const DEFAULT_MAX_HTML_BYTES = 10 * 1024 * 1024; // 10 MB HTML cap
export const DEFAULT_MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB image cap

export class NetworkSecurityError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'NetworkSecurityError';
    this.status = status;
  }
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateOrReservedIpAddress(rawIp: string): boolean {
  const cleaned = String(rawIp || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase();

  if (!cleaned) return true;

  const ipVer = net.isIP(cleaned);
  if (ipVer === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }

  if (ipVer === 6) {
    if (cleaned === '::1' || cleaned === '::') return true;
    if (
      cleaned.startsWith('fc') ||
      cleaned.startsWith('fd') ||
      cleaned.startsWith('fe8') ||
      cleaned.startsWith('fe9') ||
      cleaned.startsWith('fea') ||
      cleaned.startsWith('feb') ||
      cleaned.startsWith('ff')
    ) {
      return true;
    }

    // Dotted IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:169.254.169.254
    const v4MappedDotted = cleaned.match(/^(?:::(?:ffff:)?)?(\d+\.\d+\.\d+\.\d+)$/);
    if (v4MappedDotted) {
      return isPrivateOrReservedIpv4(v4MappedDotted[1]);
    }

    // Hex IPv4-mapped IPv6 e.g. ::ffff:7f00:1 or ::ffff:a9fe:a9fe
    const v4MappedHex = cleaned.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      const lo = parseInt(v4MappedHex[2], 16);
      const reconstructed = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIpv4(reconstructed);
    }

    return false;
  }

  return true;
}

export type DnsLookupAllFn = (hostname: string) => Promise<Array<{ address: string }>>;

const defaultDnsLookupAll: DnsLookupAllFn = async (hostname: string) =>
  dns.lookup(hostname, { all: true });

/**
 * Validates that a URL is public `http:`/`https:`, carries no embedded credentials,
 * is not a local/private hostname, and resolves strictly to public IP addresses.
 */
export async function assertSafePublicUrlWithDns(
  rawUrl: string,
  options?: { dnsLookup?: DnsLookupAllFn; skipDns?: boolean }
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new NetworkSecurityError('Invalid webpage or resource URL format.', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new NetworkSecurityError('Only http:// and https:// URLs are supported.', 400);
  }

  if (parsed.username || parsed.password) {
    throw new NetworkSecurityError('Embedded URL credentials are not allowed.', 400);
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || isPrivateOrLinkLocalHostname(host)) {
    throw new NetworkSecurityError(
      'Local or private network addresses cannot be fetched by the server.',
      400
    );
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIpAddress(host)) {
      throw new NetworkSecurityError(
        'Local or private network addresses cannot be fetched by the server.',
        400
      );
    }
    return parsed;
  }

  if (!options?.skipDns) {
    const lookupFn = options?.dnsLookup || defaultDnsLookupAll;
    let addresses: Array<{ address: string }>;
    try {
      addresses = await lookupFn(host);
    } catch {
      throw new NetworkSecurityError(`Could not resolve hostname "${parsed.hostname}".`, 502);
    }

    if (!Array.isArray(addresses) || addresses.length === 0) {
      throw new NetworkSecurityError(`Could not resolve hostname "${parsed.hostname}".`, 502);
    }

    for (const addr of addresses) {
      if (isPrivateOrReservedIpAddress(addr.address)) {
        throw new NetworkSecurityError(
          'Local or private network addresses cannot be fetched by the server.',
          403
        );
      }
    }
  }

  return parsed;
}

/**
 * Performs an HTTP fetch while manually validating every redirect hop against
 * public URL & DNS private-IP restrictions (`redirect: 'manual'`).
 */
export async function safePublicFetch(
  rawUrl: string,
  init: RequestInit & {
    timeoutMs?: number;
    maxRedirects?: number;
    dnsLookup?: DnsLookupAllFn;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<Response> {
  const {
    timeoutMs = 15000,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    dnsLookup,
    fetchImpl = fetch,
    ...restInit
  } = init;

  let currentUrl = (await assertSafePublicUrlWithDns(rawUrl, { dnsLookup })).href;
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingMs = Math.max(500, deadline - Date.now());
    const signal = restInit.signal
      ? typeof AbortSignal.any === 'function'
        ? AbortSignal.any([restInit.signal, AbortSignal.timeout(remainingMs)])
        : AbortSignal.timeout(remainingMs)
      : AbortSignal.timeout(remainingMs);

    const resp = await fetchImpl(currentUrl, {
      ...restInit,
      redirect: 'manual',
      signal,
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {
        // ignore stream cancel errors
      }
      if (!location) {
        return resp;
      }
      if (hop >= maxRedirects) {
        throw new NetworkSecurityError('Too many HTTP redirects from remote server.', 502);
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new NetworkSecurityError('Invalid HTTP redirect target.', 502);
      }
      const validatedNext = await assertSafePublicUrlWithDns(nextUrl.href, { dnsLookup });
      currentUrl = validatedNext.href;
      continue;
    }

    return resp;
  }

  throw new NetworkSecurityError('Too many HTTP redirects from remote server.', 502);
}

/**
 * Reads an HTTP `Response` body with a strict byte ceiling, aborting stream reads
 * immediately if the limit is exceeded.
 */
export async function readResponseBytesWithLimit(
  resp: Response,
  maxBytes: number
): Promise<Buffer> {
  const lenHeader = Number(resp.headers.get('content-length') || '0');
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    try {
      await resp.body?.cancel();
    } catch {}
    throw new NetworkSecurityError(
      `Remote payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.`,
      413
    );
  }

  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new NetworkSecurityError(
        `Remote payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.`,
        413
      );
    }
    return Buffer.from(ab);
  }

  const reader = resp.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        throw new NetworkSecurityError(
          `Remote payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.`,
          413
        );
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  return Buffer.concat(chunks, total);
}

export async function readResponseTextWithLimit(
  resp: Response,
  maxBytes = DEFAULT_MAX_HTML_BYTES
): Promise<string> {
  const buf = await readResponseBytesWithLimit(resp, maxBytes);
  return buf.toString('utf8');
}

const SCRIPTABLE_MIME_RE =
  /^(?:image\/svg\+xml|text\/html|application\/xhtml\+xml|text\/xml|application\/xml|application\/javascript|text\/javascript|application\/ecmascript|text\/ecmascript)/i;

const SCRIPTABLE_BODY_HEAD_RE = /^(?:\uFEFF)?\s*(?:<svg[\s>]|<!doctype\s+html|<html[\s>]|<\?xml[\s?])/i;

export const SANDBOX_MEDIA_CSP = "default-src 'none'; sandbox";

/**
 * Neutralizes active/scriptable MIME types (`image/svg+xml`, `text/html`, `xml`, JS)
 * on media proxy/download routes so scripts cannot execute on the app origin.
 */
export function resolveSafeServedMediaType(
  rawContentType: string | null | undefined,
  buf?: Buffer | null,
  filename?: string
): { contentType: string; forceAttachment: boolean } {
  const cleanMime = String(rawContentType || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const lowerName = String(filename || '').trim().toLowerCase();
  const hasActiveExt =
    lowerName.endsWith('.svg') ||
    lowerName.endsWith('.svgz') ||
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.htm') ||
    lowerName.endsWith('.xhtml') ||
    lowerName.endsWith('.xml') ||
    lowerName.endsWith('.js') ||
    lowerName.endsWith('.mjs');

  let hasActiveBody = false;
  if (buf && buf.byteLength > 0) {
    const head = buf.subarray(0, 256).toString('utf8');
    hasActiveBody = SCRIPTABLE_BODY_HEAD_RE.test(head);
  }

  if (SCRIPTABLE_MIME_RE.test(cleanMime) || hasActiveExt || hasActiveBody) {
    return {
      contentType: 'application/octet-stream',
      forceAttachment: true,
    };
  }

  return {
    contentType: cleanMime || 'application/octet-stream',
    forceAttachment: false,
  };
}
