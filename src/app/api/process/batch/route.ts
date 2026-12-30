import { NextRequest, NextResponse } from 'next/server';
import {
  decodeInputBase64Image,
  fetchPublicImageBuffer,
  ImageProcessError,
  parseProcessRequestOptions,
  processImageBuffer,
} from '@/server/imageProcessService';
import {
  createStreamingArchiveResponseStream,
  type ArchiveEntry,
} from '@/server/archiveBuilder';
import { sanitizeDownloadFilename } from '@/server/fetchHelpers';
import { SANDBOX_MEDIA_CSP } from '@/server/networkSecurity';
import {
  toWorkloadOverloadResponse,
  WorkloadOverloadError,
} from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const MAX_PROCESS_BATCH_ITEMS = 20;

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/process/batch',
    method: 'POST',
    maxItemsPerBatch: MAX_PROCESS_BATCH_ITEMS,
    responseTypes: ['json', 'zip'],
    description:
      'Applies Photo Editor presets, adjustments, crop/aspect ratio presets, transforms, resize, and format encoding across up to 20 images in one call.',
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !Array.isArray(body.images)) {
      return NextResponse.json(
        { error: 'Expected JSON body with an "images" array of up to 20 items.' },
        { status: 400 }
      );
    }

    if (body.images.length === 0 || body.images.length > MAX_PROCESS_BATCH_ITEMS) {
      return NextResponse.json(
        { error: `"images" array must contain between 1 and ${MAX_PROCESS_BATCH_ITEMS} items.` },
        { status: 400 }
      );
    }

    const baseOptions = parseProcessRequestOptions({
      ...body,
      detectFaces: false,
    });
    const wantZip = String(body.responseType || 'json').toLowerCase() === 'zip';

    const results: Array<{
      index: number;
      filename: string;
      status: 'done' | 'error';
      width?: number;
      height?: number;
      format?: string;
      sizeBytes?: number;
      dataUri?: string;
      error?: string;
    }> = [];
    const archiveEntries: ArchiveEntry[] = [];

    for (let i = 0; i < body.images.length; i++) {
      const entry = body.images[i] as Record<string, any> | null;
      const rawName =
        (entry && typeof entry.filename === 'string' && entry.filename) ||
        `image_${String(i + 1).padStart(3, '0')}`;
      const cleanStem = sanitizeDownloadFilename(rawName).replace(/\.[a-z0-9]{2,5}$/i, '');

      try {
        if (!entry || typeof entry !== 'object') {
          throw new ImageProcessError('Image entry must be an object with imageUrl or imageBase64.', 400);
        }

        let buf: Buffer;
        if (typeof entry.imageBase64 === 'string' && entry.imageBase64.trim()) {
          buf = decodeInputBase64Image(entry.imageBase64);
        } else if (typeof entry.imageUrl === 'string' && entry.imageUrl.trim()) {
          buf = await fetchPublicImageBuffer(entry.imageUrl);
        } else if (typeof entry.url === 'string' && entry.url.trim()) {
          buf = await fetchPublicImageBuffer(entry.url);
        } else {
          throw new ImageProcessError('Missing imageUrl or imageBase64.', 400);
        }

        const itemOptions =
          entry.options && typeof entry.options === 'object'
            ? parseProcessRequestOptions({ ...body, ...entry.options })
            : baseOptions;

        const out = await processImageBuffer(buf, itemOptions);
        const ext = out.format === 'jpeg' ? 'jpg' : out.format;
        const outFilename = `${String(i + 1).padStart(3, '0')}_${cleanStem}.${ext}`;

        if (wantZip) {
          archiveEntries.push({
            path: outFilename,
            data: out.buffer,
          });
        }

        results.push({
          index: i,
          filename: outFilename,
          status: 'done',
          width: out.width,
          height: out.height,
          format: out.format,
          sizeBytes: out.sizeBytes,
          ...(wantZip ? {} : { dataUri: `data:${out.mimeType};base64,${out.buffer.toString('base64')}` }),
        });
      } catch (err: unknown) {
        if (err instanceof WorkloadOverloadError) {
          throw err;
        }
        results.push({
          index: i,
          filename: cleanStem,
          status: 'error',
          error: err instanceof Error ? err.message : 'Processing failed.',
        });
      }
    }

    if (wantZip) {
      if (archiveEntries.length === 0) {
        return NextResponse.json(
          { error: 'All images failed to process.', results },
          { status: 422 }
        );
      }
      const { stream } = await createStreamingArchiveResponseStream(archiveEntries, 'zip', {
        signal: req.signal,
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="framevault_processed_batch.zip"',
          'X-Processed-Count': String(archiveEntries.length),
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': SANDBOX_MEDIA_CSP,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json({
      total: body.images.length,
      succeeded: results.filter((r) => r.status === 'done').length,
      failed: results.filter((r) => r.status === 'error').length,
      results,
    });
  } catch (err: unknown) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    if (err instanceof ImageProcessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Batch image processing failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
