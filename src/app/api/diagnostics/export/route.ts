/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextResponse } from 'next/server';
import { getSqliteStore } from '@/server/sqliteDb';
import { getServerWorkloadTelemetry } from '@/server/workloadGovernor';
import { reportServerException } from '@/server/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/diagnostics/export
 * Exports a redacted JSON diagnostics snapshot (summary, runtime telemetry, crash reports, and recent logs).
 * Never exposes environment secrets, credentials, or cookies.
 */
export async function GET() {
  try {
    const store = getSqliteStore();
    const summary = store.getDiagnosticsSummary();
    const crashes = store.listCrashReports({ limit: 200 });
    const logs = store.queryDiagnosticLogs({ limit: 500 });
    const mem = process.memoryUsage();

    const bundle = {
      schemaVersion: 'framevault-diagnostics/v1',
      generatedAt: new Date().toISOString(),
      appVersion: '1.1.0',
      runtime: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        uptimeSeconds: Math.round(process.uptime()),
        memoryMb: {
          rss: Math.round(mem.rss / (1024 * 1024)),
          heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
          heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
        },
        workload: getServerWorkloadTelemetry(),
      },
      summary,
      crashes,
      logs,
    };

    const dateTag = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="framevault-diagnostics-${dateTag}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    reportServerException(err, {
      module: 'api/diagnostics/export',
      route: '/api/diagnostics/export',
    });
    return NextResponse.json({ error: 'Unable to export diagnostics bundle.' }, { status: 500 });
  }
}
