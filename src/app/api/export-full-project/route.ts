import JSZip from 'jszip';
import { NextRequest, NextResponse } from 'next/server';
import { addDirectoryToZip } from '@/server/scrapeRouteHelpers';
import { streamZipObjectToWebStream } from '@/server/archiveBuilder';
import { toWorkloadOverloadResponse } from '@/server/workloadGovernor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const zip = new JSZip();
    const excluded = new Set([
      'node_modules',
      '.git',
      '.next',
      'dist',
      '.playwright-cli',
      '.venv',
      'venv',
      '__pycache__',
      'data',
      'models',
      'tmp',
      '.env',
      '.env.local',
      '.env.production',
      '.env.development',
    ]);
    const excludedRelPaths = new Set(['python/models', 'data']);
    addDirectoryToZip(process.cwd(), zip, excluded, excludedRelPaths);

    const zipStream = await streamZipObjectToWebStream(zip, {
      compression: 'DEFLATE',
      signal: req.signal,
    });
    return new Response(zipStream, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="ultimate_image_processor_codebase.zip"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    const overload = toWorkloadOverloadResponse(err);
    if (overload) return overload;
    return NextResponse.json(
      { error: `Failed to package full codebase: ${err?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
