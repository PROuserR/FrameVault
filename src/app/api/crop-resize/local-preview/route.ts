import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import {
  isNonSymlinkWithinRoot,
  isSupportedImageFilename,
} from '@/server/directoryImageService';
import { SANDBOX_MEDIA_CSP } from '@/server/networkSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PREVIEW_BYTES = 50 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};

export async function GET(req: NextRequest) {
  try {
    const root = String(req.nextUrl.searchParams.get('root') || '').trim();
    const file = String(req.nextUrl.searchParams.get('file') || '').trim();
    if (!root || !file) {
      return NextResponse.json(
        { error: 'Missing root or file query parameter.' },
        { status: 400 }
      );
    }

    const resolvedRoot = path.resolve(root);
    const targetPath = path.resolve(resolvedRoot, file);
    if (!isNonSymlinkWithinRoot(resolvedRoot, targetPath) || !isSupportedImageFilename(targetPath)) {
      return NextResponse.json(
        { error: 'Forbidden path or unsupported file type.' },
        { status: 403 }
      );
    }

    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(targetPath);
    } catch {
      return NextResponse.json({ error: 'Image file not found.' }, { status: 404 });
    }

    if (stat.isSymbolicLink() || !stat.isFile()) {
      return NextResponse.json({ error: 'Image file not found.' }, { status: 404 });
    }
    if (stat.size > MAX_PREVIEW_BYTES) {
      return NextResponse.json({ error: 'Image exceeds 50 MB preview limit.' }, { status: 413 });
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const fileBuffer = fs.readFileSync(targetPath);

    return new Response(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': fileBuffer.byteLength.toString(),
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'private, max-age=60',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to read image preview.' },
      { status: 500 }
    );
  }
}
