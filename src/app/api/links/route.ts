import { NextRequest, NextResponse } from 'next/server';
import { extractImagesFromHtml } from '@/utils/scraper/htmlExtractor';
import { SAMPLE_PRESETS } from '@/utils/scraper/samplePages';
import {
  DEFAULT_USER_AGENT,
  explainUnsafeExternalUrl,
  isSafePublicExternalUrl,
} from '@/server/fetchHelpers';
import {
  DEFAULT_MAX_HTML_BYTES,
  NetworkSecurityError,
  readResponseTextWithLimit,
  safePublicFetch,
} from '@/server/networkSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function handleLinks(req: NextRequest) {
  try {
    const queryUrl = req.nextUrl.searchParams.get('url');
    const queryFormat = req.nextUrl.searchParams.get('format');
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

    const url = (queryUrl || (body?.url as string) || '').trim();
    const format = (queryFormat || (body?.format as string) || 'json').toLowerCase();
    let images = body?.images as any[];

    if ((!images || images.length === 0) && url) {
      if (url.startsWith('preset:') || url.startsWith('mock:')) {
        const presetId = url.replace(/^(preset|mock):/, '');
        const matchingPreset = SAMPLE_PRESETS.find((p) => p.id === presetId || p.url === url);
        if (matchingPreset) {
          images = extractImagesFromHtml(matchingPreset.html, matchingPreset.url).images;
        }
      } else if (/13643086|33802089|jessie.*rogers/i.test(url)) {
        const jessiePreset = SAMPLE_PRESETS.find((p) => p.id === 'imagefap_jessie_rogers');
        if (jessiePreset) {
          images = extractImagesFromHtml(jessiePreset.html, jessiePreset.url).images;
        }
      } else {
        if (!isSafePublicExternalUrl(url)) {
          return NextResponse.json(
            { error: explainUnsafeExternalUrl(url) },
            { status: 400 }
          );
        }
        let liveFetchUrl = url;
        if (/imagefap\.com\/pictures\//i.test(liveFetchUrl) && !liveFetchUrl.includes('view=')) {
          liveFetchUrl += (liveFetchUrl.includes('?') ? '&' : '?') + 'view=2';
        }
        const resp = await safePublicFetch(liveFetchUrl, {
          headers: { 'User-Agent': DEFAULT_USER_AGENT, Accept: 'text/html,*/*' },
          timeoutMs: 12000,
        });
        if (resp.ok) {
          const html = await readResponseTextWithLimit(resp, DEFAULT_MAX_HTML_BYTES);
          images = extractImagesFromHtml(html, resp.url || liveFetchUrl).images;
        }
      }
    }

    if (!images || !Array.isArray(images)) {
      return NextResponse.json(
        { error: 'Please provide an "images" array or a valid "url" query parameter.' },
        { status: 400 }
      );
    }

    const boundedImages = images.slice(0, 2000);

    if (format === 'txt' || format === 'text') {
      const content = boundedImages
        .map((img) => img.fullUrl || img.url)
        .filter(Boolean)
        .join('\n');
      return new Response(content, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="full_image_links.txt"',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (format === 'csv') {
      const rows = [
        'Index,Filename,DirectMasterUrl,WebpageUrl',
        ...boundedImages.map(
          (img, i) =>
            `${i + 1},${sanitizeCsvCell(img.filename || '')},${sanitizeCsvCell(img.fullUrl || img.url || '')},${sanitizeCsvCell(img.linkedPageUrl || '')}`
        ),
      ];
      return new Response(rows.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="full_image_links.csv"',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return NextResponse.json({
      total: boundedImages.length,
      directLinks: boundedImages.map((img) => img.fullUrl || img.url).filter(Boolean),
      webpageLinks: boundedImages
        .map((img) => img.linkedPageUrl || img.fullUrl || img.url)
        .filter(Boolean),
      images: boundedImages.map((img, i) => ({
        index: i + 1,
        filename: img.filename,
        directMasterUrl: img.fullUrl || img.url,
        webpageUrl: img.linkedPageUrl || null,
        width: img.width,
        height: img.height,
        resolutionTier: img.resolutionTier,
        isUnshrunk: img.isUnshrunk,
      })),
    });
  } catch (err: any) {
    if (err instanceof NetworkSecurityError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: `Failed to export links: ${err?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleLinks(req);
}

export async function POST(req: NextRequest) {
  return handleLinks(req);
}
