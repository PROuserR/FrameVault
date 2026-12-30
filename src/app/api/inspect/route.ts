import { NextRequest, NextResponse } from 'next/server';
import sharp, { type Metadata } from 'sharp';
import {
  decodeInputBase64Image,
  fetchPublicImageBuffer,
  ImageProcessError,
  MAX_PROCESS_IMAGE_BYTES,
} from '@/server/imageProcessService';
import { FAMOUS_ASPECT_PRESETS } from '@/utils/image-gen/famousAspectPresets';
import {
  toWorkloadOverloadResponse,
  withWorkloadLimit,
  WorkloadOverloadError,
} from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let inputBuffer: Buffer;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const fileEntry = formData.get('file');
      if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json(
          { error: 'Multipart requests must include a binary "file" field.' },
          { status: 400 }
        );
      }
      if (fileEntry.size > MAX_PROCESS_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Uploaded file exceeds the 25 MB inspection limit.' },
          { status: 413 }
        );
      }
      inputBuffer = Buffer.from(await fileEntry.arrayBuffer());
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json(
          { error: 'Expected JSON with "imageUrl" or "imageBase64", or multipart/form-data "file".' },
          { status: 400 }
        );
      }
      if (typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
        inputBuffer = decodeInputBase64Image(body.imageBase64);
      } else if (typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
        inputBuffer = await fetchPublicImageBuffer(body.imageUrl);
      } else {
        return NextResponse.json(
          { error: 'Provide either "imageUrl", "imageBase64", or a multipart "file".' },
          { status: 400 }
        );
      }
    }

    let meta: Metadata;
    try {
      meta = await withWorkloadLimit(
        'sharp',
        () => sharp(inputBuffer, { animated: true, limitInputPixels: 100_000_000 }).metadata(),
        { signal: req.signal }
      );
    } catch (sharpErr) {
      if (sharpErr instanceof WorkloadOverloadError) throw sharpErr;
      return NextResponse.json(
        { error: 'Unsupported or corrupted image payload.' },
        { status: 422 }
      );
    }

    const isRotatedExif = meta.orientation && [5, 6, 7, 8].includes(meta.orientation);
    const width = (isRotatedExif ? meta.height : meta.width) || 0;
    const height = (isRotatedExif ? meta.width : meta.height) || 0;
    const ratio = height > 0 ? Number((width / height).toFixed(4)) : 1;

    const closestAspectPresets = FAMOUS_ASPECT_PRESETS.map((preset) => {
      const pRatio = preset.exportWidth / preset.exportHeight;
      return {
        id: preset.id,
        name: preset.name,
        category: preset.category,
        ratioLabel: preset.ratioLabel,
        exportWidth: preset.exportWidth,
        exportHeight: preset.exportHeight,
        diff: Math.abs(ratio - pRatio),
      };
    })
      .sort((a, b) => a.diff - b.diff)
      .slice(0, 3)
      .map(({ diff: _d, ...rest }) => rest);

    return NextResponse.json({
      format: meta.format || 'unknown',
      width,
      height,
      aspectRatioNumeric: ratio,
      space: meta.space || null,
      channels: meta.channels || null,
      depth: meta.depth || null,
      hasAlpha: Boolean(meta.hasAlpha),
      hasExif: Boolean(meta.exif),
      hasIccProfile: Boolean(meta.icc),
      orientation: meta.orientation || 1,
      pages: meta.pages || 1,
      isAnimated: Boolean(meta.pages && meta.pages > 1),
      sizeBytes: inputBuffer.byteLength,
      closestFamousAspectPresets: closestAspectPresets,
    });
  } catch (err: unknown) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    if (err instanceof ImageProcessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Image inspection failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
