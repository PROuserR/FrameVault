/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { getSqliteStore } from '@/server/sqliteDb';
import {
  consumeRateLimit,
  extractClientRateLimitKey,
  readJsonBodyWithLimit,
} from '@/server/rateLimiter';
import { emitServerLog, reportServerException } from '@/server/logger';
import {
  MAX_DIAGNOSTIC_INGEST_BYTES,
  isValidCrashStatus,
  isValidTelemetrySource,
  validateCrashReportPayload,
} from '@/utils/diagnostics/telemetryLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const rawStatus = url.searchParams.get('status') || 'all';
    const rawSource = url.searchParams.get('source') || 'all';
    const search = url.searchParams.get('search') || '';
    const limit = Number(url.searchParams.get('limit') || '50');

    const status = rawStatus === 'all' || isValidCrashStatus(rawStatus) ? rawStatus : 'all';
    const source = rawSource === 'all' || isValidTelemetrySource(rawSource) ? rawSource : 'all';

    const store = getSqliteStore();
    return NextResponse.json(
      {
        summary: store.getDiagnosticsSummary(),
        crashes: store.listCrashReports({ status, source, search, limit }),
      },
      { status: 200 }
    );
  } catch (err) {
    reportServerException(err, {
      module: 'api/diagnostics/crashes',
      route: '/api/diagnostics/crashes',
    });
    return NextResponse.json({ error: 'Unable to load crash reports.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = consumeRateLimit(extractClientRateLimitKey(req, 'diag-crashes-write'), {
    windowMs: 60_000,
    maxRequests: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Crash report rate limit exceeded.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const parsed = await readJsonBodyWithLimit(req, MAX_DIAGNOSTIC_INGEST_BYTES);
  if (parsed.ok === false) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const rawObj = parsed.data as Record<string, unknown>;
    const uaFromHeader = req.headers.get('user-agent') || '';
    const payload = validateCrashReportPayload({
      ...rawObj,
      userAgent: typeof rawObj.userAgent === 'string' && rawObj.userAgent ? rawObj.userAgent : uaFromHeader,
    });

    if (!payload) {
      return NextResponse.json({ error: 'Invalid crash report payload.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const crash = store.upsertCrashReport(payload);

    // Correlate a structured error entry in logs when crash is received
    emitServerLog(crash.severity, `[${crash.errorName}] ${crash.message}`, {
      source: crash.source,
      module: 'crash-reporter',
      route: crash.route,
      context: {
        crashId: crash.id,
        fingerprint: crash.fingerprint,
        occurrenceCount: crash.occurrenceCount,
      },
    });

    return NextResponse.json({ ok: true, crash }, { status: 201 });
  } catch (err) {
    reportServerException(err, {
      module: 'api/diagnostics/crashes',
      route: '/api/diagnostics/crashes',
    });
    return NextResponse.json({ error: 'Unable to store crash report.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const parsed = await readJsonBodyWithLimit<{ id?: unknown; status?: unknown }>(req, 16 * 1024);
  if (parsed.ok === false) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const { id, status } = parsed.data;
  if (typeof id !== 'string' || !id.trim() || !isValidCrashStatus(status)) {
    return NextResponse.json(
      { error: 'Expected `{ id: string, status: "open" | "acknowledged" | "resolved" }`.' },
      { status: 400 }
    );
  }

  try {
    const updated = getSqliteStore().updateCrashStatus(id, status);
    if (!updated) {
      return NextResponse.json({ error: 'Crash report not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, crash: updated }, { status: 200 });
  } catch (err) {
    reportServerException(err, {
      module: 'api/diagnostics/crashes',
      route: '/api/diagnostics/crashes',
    });
    return NextResponse.json({ error: 'Unable to update crash report.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const deleted = getSqliteStore().clearCrashReports();
    return NextResponse.json({ ok: true, deleted }, { status: 200 });
  } catch (err) {
    reportServerException(err, {
      module: 'api/diagnostics/crashes',
      route: '/api/diagnostics/crashes',
    });
    return NextResponse.json({ error: 'Unable to clear crash reports.' }, { status: 500 });
  }
}
