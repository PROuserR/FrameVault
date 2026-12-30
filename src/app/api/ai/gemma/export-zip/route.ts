import JSZip from 'jszip';
import { NextRequest, NextResponse } from 'next/server';
import {
  sanitizeArchiveRelativePath,
  streamZipObjectToWebStream,
} from '@/server/archiveBuilder';
import {
  buildCaptionsCsv,
  buildCaptionsJson,
  buildCaptionsMarkdown,
  buildSidecarCaptionFilename,
  buildSidecarTextContent,
  CaptionedImageResult,
  CaptionStyle,
} from '@/utils/assistant/gemmaCaptionLogic';
import { toWorkloadOverloadResponse } from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawItems: CaptionedImageResult[] = Array.isArray(body?.items) ? body.items : [];
    const sourceLabel = String(body?.sourceLabel || 'Selected Images');
    const style: CaptionStyle =
      body?.style === 'concise' || body?.style === 'structured' || body?.style === 'alt_text'
        ? body.style
        : 'detailed';

    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'No captioned items to export.' }, { status: 400 });
    }
    if (rawItems.length > 500) {
      return NextResponse.json(
        { error: 'Maximum 500 captioned items per ZIP export.' },
        { status: 400 }
      );
    }

    const items = rawItems;
    const zip = new JSZip();
    const meta = { model: 'Gemma 4 E2B (Open-Source Local)', sourceLabel, style };

    zip.file('captions.json', buildCaptionsJson(items, meta));
    zip.file('captions.csv', buildCaptionsCsv(items));
    zip.file('captions.md', buildCaptionsMarkdown(items, meta));

    const sidecarsFolder = zip.folder('sidecars');
    if (sidecarsFolder) {
      for (const item of items) {
        if (!item || item.error) continue;
        const sidecarName = sanitizeArchiveRelativePath(
          buildSidecarCaptionFilename(item.relativePath || item.filename || 'caption')
        );
        sidecarsFolder.file(sidecarName, buildSidecarTextContent(item));
      }
    }

    const zipStream = await streamZipObjectToWebStream(zip, {
      compression: 'DEFLATE',
      signal: req.signal,
    });
    return new Response(zipStream, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="gemma4_captions_${Date.now()}.zip"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    return NextResponse.json(
      { error: err?.message || 'Failed to package captions ZIP archive.' },
      { status: 500 }
    );
  }
}
