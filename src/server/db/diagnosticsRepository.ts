/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeCrashFingerprint,
  isValidCrashStatus,
  isValidLogLevel,
  isValidTelemetrySource,
  sanitizeDiagnosticLogInput,
  validateCrashReportPayload,
  type AppLogRecord,
  type CrashReportInput,
  type CrashReportRecord,
  type CrashStatus,
  type DiagnosticLogInput,
  type DiagnosticsSummary,
  type LogLevel,
  type TelemetryBreadcrumb,
  type TelemetrySource,
} from '@/utils/diagnostics/telemetryLogic';
import { escapeLikePattern } from '../storageValidation';
import type { SqliteStore } from './schema';

const MAX_RETAINED_LOGS = 5000;
const MAX_RETAINED_CRASHES = 500;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type DiagnosticsRepository = Pick<
  SqliteStore,
  | 'insertDiagnosticLogs'
  | 'queryDiagnosticLogs'
  | 'clearDiagnosticLogs'
  | 'upsertCrashReport'
  | 'listCrashReports'
  | 'updateCrashStatus'
  | 'clearCrashReports'
  | 'getDiagnosticsSummary'
>;

function safeJsonParseObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function safeJsonParseBreadcrumbs(raw: string | null | undefined): TelemetryBreadcrumb[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TelemetryBreadcrumb[]) : [];
  } catch {
    return [];
  }
}

export function createDiagnosticsRepository(db: DatabaseSync): DiagnosticsRepository {
  const insertLogStmt = db.prepare(`
    INSERT INTO app_logs (id, ts, level, source, module, request_id, session_id, route, message, context_json, stack)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const selectLogCountStmt = db.prepare('SELECT COUNT(*) AS c FROM app_logs');
  const pruneOldLogsStmt = db.prepare(`
    DELETE FROM app_logs
    WHERE id IN (
      SELECT id FROM app_logs ORDER BY ts DESC LIMIT -1 OFFSET ?
    )
  `);

  const selectCrashByFingerprintStmt = db.prepare(
    'SELECT * FROM crash_reports WHERE fingerprint = ? LIMIT 1'
  );
  const selectCrashByIdStmt = db.prepare('SELECT * FROM crash_reports WHERE id = ? LIMIT 1');

  const insertCrashStmt = db.prepare(`
    INSERT INTO crash_reports (
      id, fingerprint, status, source, severity, error_name, message, stack, component_stack,
      route, release_version, session_id, user_agent, breadcrumbs_json, context_json,
      occurrence_count, first_seen_at, last_seen_at, acknowledged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateRecurringCrashStmt = db.prepare(`
    UPDATE crash_reports
    SET status = ?,
        severity = ?,
        error_name = ?,
        message = ?,
        stack = COALESCE(?, stack),
        component_stack = COALESCE(?, component_stack),
        route = CASE WHEN ? != '' THEN ? ELSE route END,
        release_version = ?,
        session_id = CASE WHEN ? != '' THEN ? ELSE session_id END,
        user_agent = CASE WHEN ? != '' THEN ? ELSE user_agent END,
        breadcrumbs_json = ?,
        context_json = COALESCE(?, context_json),
        occurrence_count = occurrence_count + 1,
        last_seen_at = ?
    WHERE id = ?
  `);

  const pruneOldCrashesStmt = db.prepare(`
    DELETE FROM crash_reports
    WHERE id IN (
      SELECT id FROM crash_reports ORDER BY last_seen_at DESC LIMIT -1 OFFSET ?
    )
  `);

  const updateCrashStatusStmt = db.prepare(`
    UPDATE crash_reports
    SET status = ?,
        acknowledged_at = CASE WHEN ? = 'acknowledged' THEN COALESCE(acknowledged_at, ?) ELSE acknowledged_at END
    WHERE id = ?
  `);

  const mapCrashRow = (row: Record<string, unknown>): CrashReportRecord => ({
    id: String(row.id),
    fingerprint: String(row.fingerprint),
    status: isValidCrashStatus(row.status) ? row.status : 'open',
    source: isValidTelemetrySource(row.source) ? row.source : 'client',
    severity: row.severity === 'fatal' ? 'fatal' : 'error',
    errorName: String(row.error_name || 'Error'),
    message: String(row.message || ''),
    stack: typeof row.stack === 'string' && row.stack ? row.stack : null,
    componentStack:
      typeof row.component_stack === 'string' && row.component_stack ? row.component_stack : null,
    route: String(row.route || ''),
    releaseVersion: String(row.release_version || '1.1.0'),
    sessionId: String(row.session_id || ''),
    userAgent: String(row.user_agent || ''),
    breadcrumbs: safeJsonParseBreadcrumbs(row.breadcrumbs_json as string),
    context: safeJsonParseObject(row.context_json as string),
    occurrenceCount: Number(row.occurrence_count || 1),
    firstSeenAt: Number(row.first_seen_at || 0),
    lastSeenAt: Number(row.last_seen_at || 0),
    acknowledgedAt:
      row.acknowledged_at !== null && row.acknowledged_at !== undefined
        ? Number(row.acknowledged_at)
        : null,
  });

  return {
    insertDiagnosticLogs(entries: DiagnosticLogInput[]): number {
      if (!Array.isArray(entries) || entries.length === 0) return 0;

      let inserted = 0;
      db.exec('BEGIN IMMEDIATE;');
      try {
        for (const raw of entries) {
          const clean = sanitizeDiagnosticLogInput(raw);
          if (!clean) continue;
          const id = `log_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
          insertLogStmt.run(
            id,
            clean.ts ?? Date.now(),
            clean.level,
            clean.source,
            clean.module,
            clean.requestId || '',
            clean.sessionId || '',
            clean.route || '',
            clean.message,
            clean.context ? JSON.stringify(clean.context) : null,
            clean.stack || null
          );
          inserted += 1;
        }
        const totalRow = selectLogCountStmt.get() as { c: number } | undefined;
        if (Number(totalRow?.c || 0) > MAX_RETAINED_LOGS) {
          pruneOldLogsStmt.run(MAX_RETAINED_LOGS);
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      return inserted;
    },

    queryDiagnosticLogs(filter = {}): AppLogRecord[] {
      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (filter.level && filter.level !== 'all' && isValidLogLevel(filter.level)) {
        clauses.push('level = ?');
        params.push(filter.level);
      }
      if (filter.source && filter.source !== 'all' && isValidTelemetrySource(filter.source)) {
        clauses.push('source = ?');
        params.push(filter.source);
      }
      if (typeof filter.search === 'string' && filter.search.trim()) {
        const pattern = `%${escapeLikePattern(filter.search.trim().slice(0, 120))}%`;
        clauses.push(
          "(message LIKE ? ESCAPE '\\' OR module LIKE ? ESCAPE '\\' OR route LIKE ? ESCAPE '\\' OR request_id LIKE ? ESCAPE '\\')"
        );
        params.push(pattern, pattern, pattern, pattern);
      }

      const limit = Math.max(1, Math.min(250, Math.trunc(Number(filter.limit) || 100)));
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT id, ts, level, source, module, request_id, session_id, route, message, context_json, stack
           FROM app_logs ${whereSql}
           ORDER BY ts DESC, rowid DESC
           LIMIT ?`
        )
        .all(...params, limit) as Array<Record<string, unknown>>;

      return rows.map((row) => ({
        id: String(row.id),
        ts: Number(row.ts || 0),
        level: isValidLogLevel(row.level) ? row.level : 'info',
        source: isValidTelemetrySource(row.source) ? row.source : 'client',
        module: String(row.module || 'app'),
        requestId: String(row.request_id || ''),
        sessionId: String(row.session_id || ''),
        route: String(row.route || ''),
        message: String(row.message || ''),
        context: safeJsonParseObject(row.context_json as string),
        stack: typeof row.stack === 'string' && row.stack ? row.stack : null,
      }));
    },

    clearDiagnosticLogs(): number {
      const result = db.prepare('DELETE FROM app_logs').run();
      return Number(result.changes || 0);
    },

    upsertCrashReport(rawInput: CrashReportInput): CrashReportRecord {
      const clean = validateCrashReportPayload(rawInput);
      if (!clean) {
        throw new Error('Invalid crash report payload.');
      }

      const now = Date.now();
      const fingerprint = computeCrashFingerprint({
        source: clean.source,
        errorName: clean.errorName || 'Error',
        message: clean.message,
        stack: clean.stack,
        route: clean.route,
      });

      let savedId = '';
      db.exec('BEGIN IMMEDIATE;');
      try {
        const existing = selectCrashByFingerprintStmt.get(fingerprint) as
          | Record<string, unknown>
          | undefined;

        if (existing) {
          savedId = String(existing.id);
          const currentStatus = isValidCrashStatus(existing.status) ? existing.status : 'open';
          // Reopen resolved incidents when they recur; keep acknowledged incidents acknowledged
          const nextStatus: CrashStatus = currentStatus === 'resolved' ? 'open' : currentStatus;
          const nextSeverity: 'error' | 'fatal' =
            existing.severity === 'fatal' || clean.severity === 'fatal' ? 'fatal' : 'error';

          updateRecurringCrashStmt.run(
            nextStatus,
            nextSeverity,
            clean.errorName || 'Error',
            clean.message,
            clean.stack || null,
            clean.componentStack || null,
            clean.route || '',
            clean.route || '',
            clean.releaseVersion || '1.1.0',
            clean.sessionId || '',
            clean.sessionId || '',
            clean.userAgent || '',
            clean.userAgent || '',
            JSON.stringify(clean.breadcrumbs || []),
            clean.context ? JSON.stringify(clean.context) : null,
            now,
            savedId
          );
        } else {
          savedId = `cr_${now.toString(36)}_${randomUUID().slice(0, 8)}`;
          insertCrashStmt.run(
            savedId,
            fingerprint,
            'open',
            clean.source,
            clean.severity || 'error',
            clean.errorName || 'Error',
            clean.message,
            clean.stack || null,
            clean.componentStack || null,
            clean.route || '',
            clean.releaseVersion || '1.1.0',
            clean.sessionId || '',
            clean.userAgent || '',
            JSON.stringify(clean.breadcrumbs || []),
            clean.context ? JSON.stringify(clean.context) : null,
            1,
            now,
            now,
            null
          );

          const countRow = db.prepare('SELECT COUNT(*) AS c FROM crash_reports').get() as
            | { c: number }
            | undefined;
          if (Number(countRow?.c || 0) > MAX_RETAINED_CRASHES) {
            pruneOldCrashesStmt.run(MAX_RETAINED_CRASHES);
          }
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const row = selectCrashByIdStmt.get(savedId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new Error('Failed to load persisted crash report.');
      }
      return mapCrashRow(row);
    },

    listCrashReports(filter = {}): CrashReportRecord[] {
      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (filter.status && filter.status !== 'all' && isValidCrashStatus(filter.status)) {
        clauses.push('status = ?');
        params.push(filter.status);
      }
      if (filter.source && filter.source !== 'all' && isValidTelemetrySource(filter.source)) {
        clauses.push('source = ?');
        params.push(filter.source);
      }
      if (typeof filter.search === 'string' && filter.search.trim()) {
        const pattern = `%${escapeLikePattern(filter.search.trim().slice(0, 120))}%`;
        clauses.push(
          "(error_name LIKE ? ESCAPE '\\' OR message LIKE ? ESCAPE '\\' OR route LIKE ? ESCAPE '\\' OR fingerprint LIKE ? ESCAPE '\\')"
        );
        params.push(pattern, pattern, pattern, pattern);
      }

      const limit = Math.max(1, Math.min(200, Math.trunc(Number(filter.limit) || 50)));
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT * FROM crash_reports ${whereSql} ORDER BY last_seen_at DESC, rowid DESC LIMIT ?`
        )
        .all(...params, limit) as Array<Record<string, unknown>>;

      return rows.map(mapCrashRow);
    },

    updateCrashStatus(id: string, status: CrashStatus): CrashReportRecord | null {
      const cleanId = String(id || '').trim().slice(0, 80);
      if (!cleanId || !isValidCrashStatus(status)) return null;
      const now = Date.now();
      const result = updateCrashStatusStmt.run(status, status, now, cleanId);
      if (Number(result.changes || 0) === 0) return null;
      const row = selectCrashByIdStmt.get(cleanId) as Record<string, unknown> | undefined;
      return row ? mapCrashRow(row) : null;
    },

    clearCrashReports(): number {
      const result = db.prepare('DELETE FROM crash_reports').run();
      return Number(result.changes || 0);
    },

    getDiagnosticsSummary(): DiagnosticsSummary {
      const cutoff = Date.now() - ONE_DAY_MS;
      const crashRow = db
        .prepare(
          `SELECT
            COUNT(*) AS totalCrashes,
            SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS openCrashes,
            SUM(CASE WHEN status = 'acknowledged' THEN 1 ELSE 0 END) AS acknowledgedCrashes,
            SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolvedCrashes,
            MAX(last_seen_at) AS lastCrashAt
          FROM crash_reports`
        )
        .get() as Record<string, unknown> | undefined;

      const logRow = db
        .prepare(
          `SELECT
            COUNT(*) AS totalLogs,
            SUM(CASE WHEN ts >= ? AND level IN ('error', 'fatal') THEN 1 ELSE 0 END) AS errorLogs24h,
            SUM(CASE WHEN ts >= ? AND level = 'warn' THEN 1 ELSE 0 END) AS warnLogs24h
          FROM app_logs`
        )
        .get(cutoff, cutoff) as Record<string, unknown> | undefined;

      return {
        totalCrashes: Number(crashRow?.totalCrashes || 0),
        openCrashes: Number(crashRow?.openCrashes || 0),
        acknowledgedCrashes: Number(crashRow?.acknowledgedCrashes || 0),
        resolvedCrashes: Number(crashRow?.resolvedCrashes || 0),
        totalLogs: Number(logRow?.totalLogs || 0),
        errorLogs24h: Number(logRow?.errorLogs24h || 0),
        warnLogs24h: Number(logRow?.warnLogs24h || 0),
        lastCrashAt:
          crashRow?.lastCrashAt !== null && crashRow?.lastCrashAt !== undefined
            ? Number(crashRow.lastCrashAt)
            : null,
      };
    },
  };
}
