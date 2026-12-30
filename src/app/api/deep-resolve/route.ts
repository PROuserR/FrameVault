import { NextRequest, NextResponse } from 'next/server';
import { extractBestImageFromDetailPage } from '@/utils/scraper/htmlExtractor';
import {
  isGeoBlockedHtml,
  isSafePublicExternalUrl,
  fetchDetailPageHtmlSmart,
} from '@/server/fetchHelpers';
import { resolveVirtualPresetHtml } from '@/server/galleryScraperService';
import {
  toWorkloadOverloadResponse,
  withWorkloadLimit,
} from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { linkedPageUrl, relayUrl } = body || {};
    if (!linkedPageUrl || typeof linkedPageUrl !== 'string') {
      return NextResponse.json({ error: 'Missing linkedPageUrl parameter' }, { status: 400 });
    }
    const cleanRelayUrl = typeof relayUrl === 'string' ? relayUrl.trim() : '';
    if (cleanRelayUrl && !isSafePublicExternalUrl(cleanRelayUrl)) {
      return NextResponse.json({ error: 'Invalid or private relay URL.' }, { status: 400 });
    }

    const virtualMatch = resolveVirtualPresetHtml(linkedPageUrl);
    if (!virtualMatch && !isSafePublicExternalUrl(linkedPageUrl)) {
      return NextResponse.json({ error: 'Invalid or private detail page URL.' }, { status: 400 });
    }
    const subResp = virtualMatch
      ? { ok: true, status: 200, statusText: 'OK', url: virtualMatch.url, html: virtualMatch.html }
      : await withWorkloadLimit(
          'scrape',
          () =>
            fetchDetailPageHtmlSmart(linkedPageUrl, {
              relayUrl,
              timeoutMs: 12000,
            }),
          { signal: req.signal }
        );

    if (!subResp.ok) {
      return NextResponse.json(
        { error: `Detail page returned HTTP ${subResp.status}` },
        { status: subResp.status }
      );
    }

    if (isGeoBlockedHtml(subResp.html, subResp.url)) {
      return NextResponse.json(
        {
          geoBlocked: true,
          error:
            'Target detail page hit UK geo-block (uk_ban_ifap). Use a Relay Worker URL or Open-Tab Harvester in your browser.',
        },
        { status: 403 }
      );
    }

    const resolved = extractBestImageFromDetailPage(subResp.html, subResp.url || linkedPageUrl);
    if (!resolved) {
      return NextResponse.json(
        { error: 'Could not extract high-res image from linked detail page' },
        { status: 404 }
      );
    }

    return NextResponse.json(resolved);
  } catch (err: any) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    return NextResponse.json(
      { error: `Deep resolve failed: ${err?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
