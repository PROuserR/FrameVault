import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { NextRequest, NextResponse } from 'next/server';
import {
  sanitizeArchiveRelativePath,
  streamZipObjectToWebStream,
} from '@/server/archiveBuilder';
import { isNonSymlinkWithinRoot, processSingleServerImage } from '@/server/directoryImageService';
import { buildOutputFilename } from '@/utils/editor/imageTransformLogic';
import { toWorkloadOverloadResponse } from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { sourceDir, items, resize, output } = body || {};
    if (!sourceDir || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Source directory and at least one image are required.' },
        { status: 400 }
      );
    }
    if (items.length > 250) {
      return NextResponse.json(
        { error: 'Maximum 250 images per ZIP download request.' },
        { status: 400 }
      );
    }

    const resolvedSourceDir = path.resolve(String(sourceDir));
    const zip = new JSZip();
    let addedCount = 0;

    for (const item of items) {
      if (req.signal.aborted) break;
      if (!item || typeof item.relativePath !== 'string' || !item.relativePath.trim()) {
        continue;
      }
      const inputPath = path.resolve(resolvedSourceDir, item.relativePath);
      if (!isNonSymlinkWithinRoot(resolvedSourceDir, inputPath)) {
        continue;
      }
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(inputPath);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink() || !stat.isFile()) {
        continue;
      }

      const result = await processSingleServerImage(inputPath, {
        cropEnabled: item.cropEnabled,
        cropRect: item.cropRect,
        normalizedCrop: item.normalizedCrop,
        resize,
        output,
      });
      const outRel = sanitizeArchiveRelativePath(buildOutputFilename(item.relativePath, output));
      zip.file(outRel, result.buffer, { compression: 'STORE' });
      addedCount++;
    }

    if (addedCount === 0) {
      return NextResponse.json({ error: 'No valid images found to package.' }, { status: 400 });
    }

    const zipStream = await streamZipObjectToWebStream(zip, {
      compression: 'STORE',
      signal: req.signal,
    });
    return new Response(zipStream, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="cropped_resized_${Date.now()}.zip"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    return NextResponse.json(
      { error: err?.message || 'Failed to build ZIP archive.' },
      { status: 500 }
    );
  }
}
