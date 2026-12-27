/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { getBackgroundJobQueue } from '@/server/jobQueue';
import { SANDBOX_MEDIA_CSP } from '@/server/networkSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const queue = getBackgroundJobQueue();
  const job = queue.getJob(id);
  if (!job) {
    return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  }

  const wantDownload = req.nextUrl.searchParams.get('download') === '1';
  if (wantDownload) {
    const artifact = queue.getJobArtifact(id);
    if (!artifact) {
      return NextResponse.json(
        { error: 'No downloadable artifact available for this job.' },
        { status: 404 }
      );
    }
    return new Response(new Uint8Array(artifact.buffer), {
      status: 200,
      headers: {
        'Content-Type': artifact.mimeType,
        'Content-Length': String(artifact.buffer.byteLength),
        'Content-Disposition': `attachment; filename="${artifact.filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': SANDBOX_MEDIA_CSP,
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.json({ job });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const queue = getBackgroundJobQueue();
  const job = queue.cancelJob(id);
  if (!job) {
    return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  }
  return NextResponse.json({ job });
}
