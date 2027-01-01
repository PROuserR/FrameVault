/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { getBackgroundJobQueue, JobQueueError } from '@/server/jobQueue';
import { getPlaywrightBrowserPool } from '@/server/playwrightPool';
import { getPythonClassifierWorker } from '@/server/pythonClassifierWorker';
import { getServerWorkloadTelemetry } from '@/server/workloadGovernor';
import type { BackgroundJobKind } from '@/utils/core/backgroundJobTypes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const queue = getBackgroundJobQueue();
  return NextResponse.json({
    jobs: queue.listJobs(),
    stats: queue.getStats(),
    workload: getServerWorkloadTelemetry(),
    workers: {
      playwrightPool: getPlaywrightBrowserPool().getStats(),
      pythonWorker: getPythonClassifierWorker().getStats(),
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const rawKind = String((body as { kind?: unknown }).kind || '').trim() as BackgroundJobKind;
    const rawTitle = (body as { title?: unknown }).title;
    const rawPayload = (body as { payload?: unknown }).payload;

    const queue = getBackgroundJobQueue();
    const job = queue.enqueue({
      kind: rawKind,
      title: typeof rawTitle === 'string' ? rawTitle : undefined,
      payload:
        rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
          ? (rawPayload as Record<string, unknown>)
          : (body as Record<string, unknown>),
    });

    return NextResponse.json(
      {
        job,
        streamUrl: `/api/jobs/${encodeURIComponent(job.id)}/stream`,
      },
      { status: 202 }
    );
  } catch (err: unknown) {
    if (err instanceof JobQueueError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Failed to enqueue background job.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const action = (req.nextUrl.searchParams.get('action') || 'clear-terminal').trim();
  const queue = getBackgroundJobQueue();

  let affectedCount = 0;
  if (action === 'cancel-all') {
    affectedCount = queue.cancelAllJobs().length;
  } else if (action === 'clear-terminal') {
    affectedCount = queue.clearTerminalJobs();
  } else {
    return NextResponse.json(
      { error: 'Unsupported jobs batch action. Expected cancel-all or clear-terminal.' },
      { status: 400 }
    );
  }

  return NextResponse.json({
    action,
    affectedCount,
    jobs: queue.listJobs(),
    stats: queue.getStats(),
    workload: getServerWorkloadTelemetry(),
    workers: {
      playwrightPool: getPlaywrightBrowserPool().getStats(),
      pythonWorker: getPythonClassifierWorker().getStats(),
    },
  });
}
