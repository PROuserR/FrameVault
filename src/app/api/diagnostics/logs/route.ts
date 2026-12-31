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
import { reportServerException } from '@/server/logger';
import {
  MAX_DIAGNOSTIC_INGEST_BYTES,
  isValidLogLevel,
  isValidTelemetrySource,
  validateLogBatchPayload,
} from '@/utils/diagnostics/telemetryLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const rawLevel = url.searchParams.get('level') || 'all';
    const rawSource = url.searchParams.get('source') || 'all';
    const search = url.searchParams.get('search') || '';
    const limit = Number(url.searchParams.get('limit') || '100');

    const level = rawLevel === 'all' || isValidLogLevel(rawLevel) ? rawLevel : 'all';
    const source = rawSource === 'all' || isValidTelemetrySource(rawSource) ? rawSource : 'all';

    const store = getSqliteStore();
    return NextResponse.json(
      {
        summary: store.getDiagnosticsSummary(),
        logs: store.queryDiagnosticLogs({ level, source, search, limit }),
      },
      { status: 200 }
    );
  } catch (err) {
    reportServerException(err, { module: 'api/diagnostics/logs', route: '/api/diagnostics/logs' });
    return NextResponse.json({ error: 'Unable to load diagnostic logs.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = consumeRateLimit(extractClientRateLimitKey(req, 'diag-logs-write'), {
    windowMs: 60_000,
    maxRequests: 90,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Log ingestion rate limit exceeded.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const parsed = await readJsonBodyWithLimit(req, MAX_DIAGNOSTIC_INGEST_BYTES);
  if (parsed.ok === false) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const events = validateLogBatchPayload(parsed.data);
    if (events.length === 0) {
      return NextResponse.json({ error: 'No valid log events provided.' }, { status: 400 });
    }

    const store = getSqliteStore();
    const accepted = store.insertDiagnosticLogs(events);
    return NextResponse.json({ ok: true, accepted }, { status: 201 });
  } catch (err) {
    reportServerException(err, { module: 'api/diagnostics/logs', route: '/api/diagnostics/logs' });
    return NextResponse.json({ error: 'Unable to persist diagnostic logs.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const deleted = getSqliteStore().clearDiagnosticLogs();
    return NextResponse.json({ ok: true, deleted }, { status: 200 });
  } catch (err) {
    reportServerException(err, { module: 'api/diagnostics/logs', route: '/api/diagnostics/logs' });
    return NextResponse.json({ error: 'Unable to clear diagnostic logs.' }, { status: 500 });
  }
}
