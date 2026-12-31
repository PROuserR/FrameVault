/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import {
  LOG_LEVEL_PRIORITY,
  normalizeLogLevel,
  redactSensitiveObject,
  redactSensitiveText,
  sanitizeRouteString,
  type CrashReportRecord,
  type LogLevel,
  type TelemetrySource,
} from '@/utils/diagnostics/telemetryLogic';
import { getSqliteStore } from './sqliteDb';

const LOG_DIR = resolve(/*turbopackIgnore: true*/ process.cwd(), 'data', 'logs');
const PRIMARY_LOG_FILE = resolve(LOG_DIR, 'framevault.jsonl');
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024; // 5 MB before rotation
const MAX_ROTATED_FILES = 3;

let logFileWriteDisabled = false;
let isPersistingInternal = false;

function resolveConfiguredMinLevel(): LogLevel {
  return normalizeLogLevel(process.env.LOG_LEVEL, process.env.NODE_ENV === 'production' ? 'info' : 'info');
}

function shouldPersistToDiskAndDb(level: LogLevel): boolean {
  const minPersist: LogLevel = 'info';
  return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[minPersist];
}

function ensureConfinedLogPath(targetPath: string): boolean {
  return targetPath.startsWith(LOG_DIR + sep) || targetPath === PRIMARY_LOG_FILE;
}

function rotateLogFilesIfNeeded(): void {
  if (!existsSync(PRIMARY_LOG_FILE)) return;
  try {
    const size = statSync(PRIMARY_LOG_FILE).size;
    if (size < MAX_LOG_FILE_BYTES) return;

    for (let i = MAX_ROTATED_FILES; i >= 1; i--) {
      const older = resolve(LOG_DIR, `framevault.${i}.jsonl`);
      if (!ensureConfinedLogPath(older)) return;
      if (i === MAX_ROTATED_FILES && existsSync(older)) {
        unlinkSync(older);
      }
      const prev = i === 1 ? PRIMARY_LOG_FILE : resolve(LOG_DIR, `framevault.${i - 1}.jsonl`);
      if (ensureConfinedLogPath(prev) && existsSync(prev)) {
        renameSync(prev, older);
      }
    }
  } catch {
    // Non-fatal: continue without rotation if FS rejects
  }
}

function appendJsonlLineSafe(payload: Record<string, unknown>): void {
  if (logFileWriteDisabled || process.env.NODE_ENV === 'test') return;
  if (!ensureConfinedLogPath(PRIMARY_LOG_FILE)) return;
  try {
    mkdirSync(LOG_DIR, { recursive: true });
    rotateLogFilesIfNeeded();
    appendFileSync(PRIMARY_LOG_FILE, `${JSON.stringify(payload)}\n`, 'utf8');
  } catch {
    logFileWriteDisabled = true;
  }
}

export interface LogRecordOptions {
  source?: TelemetrySource;
  module?: string;
  requestId?: string;
  route?: string;
  error?: unknown;
  context?: Record<string, unknown>;
}

function extractErrorDetails(err: unknown): {
  errorName: string;
  errorMessage: string;
  stack?: string;
} {
  if (err instanceof Error) {
    return {
      errorName: redactSensitiveText(err.name || 'Error', 80),
      errorMessage: redactSensitiveText(err.message || 'Unknown error', 1500),
      stack: err.stack ? redactSensitiveText(err.stack, 12000, true) : undefined,
    };
  }
  return {
    errorName: 'Error',
    errorMessage: redactSensitiveText(typeof err === 'string' ? err : JSON.stringify(err) || 'Unknown error', 1500),
  };
}

export function emitServerLog(level: LogLevel, message: string, opts: LogRecordOptions = {}): void {
  const configuredMin = resolveConfiguredMinLevel();
  if (LOG_LEVEL_PRIORITY[level] < LOG_LEVEL_PRIORITY[configuredMin]) return;

  const ts = Date.now();
  const source: TelemetrySource = opts.source || 'server';
  const moduleName = (opts.module || 'app').slice(0, 80);
  const cleanMessage = redactSensitiveText(message, 1500, false);
  const route = opts.route ? sanitizeRouteString(opts.route) : '';
  const requestId = opts.requestId ? redactSensitiveText(opts.requestId, 64, false) : '';

  const errInfo = opts.error !== undefined ? extractErrorDetails(opts.error) : null;
  const combinedMessage =
    errInfo && !cleanMessage.includes(errInfo.errorMessage)
      ? `${cleanMessage}: ${errInfo.errorMessage}`.slice(0, 1500)
      : cleanMessage;

  const cleanContext = opts.context ? redactSensitiveObject(opts.context) : null;
  const stack = errInfo?.stack;

  const structuredLine = {
    ts: new Date(ts).toISOString(),
    level,
    source,
    module: moduleName,
    ...(requestId ? { requestId } : {}),
    ...(route ? { route } : {}),
    msg: combinedMessage,
    ...(cleanContext ? { context: cleanContext } : {}),
    ...(stack ? { stack } : {}),
  };

  // Emit NDJSON in production, readable line in development
  if (process.env.NODE_ENV === 'production') {
    const line = JSON.stringify(structuredLine);
    if (level === 'error' || level === 'fatal') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  } else if (process.env.NODE_ENV !== 'test') {
    const tag = `[${level.toUpperCase()}][${moduleName}]`;
    const sink = level === 'error' || level === 'fatal' ? console.error : level === 'warn' ? console.warn : console.info;
    sink(tag, combinedMessage);
  }

  if (shouldPersistToDiskAndDb(level) && !isPersistingInternal) {
    isPersistingInternal = true;
    try {
      appendJsonlLineSafe(structuredLine);
      if (process.env.NODE_ENV !== 'test') {
        getSqliteStore().insertDiagnosticLogs([
          {
            ts,
            level,
            source,
            module: moduleName,
            requestId,
            route,
            message: combinedMessage,
            ...(cleanContext ? { context: cleanContext } : {}),
            ...(stack ? { stack } : {}),
          },
        ]);
      }
    } catch {
      // Never allow telemetry failure to break server routes
    } finally {
      isPersistingInternal = false;
    }
  }
}

/**
 * Logs a server error AND persists a deduplicated crash report group in SQLite.
 */
export function reportServerException(
  err: unknown,
  opts: {
    module?: string;
    route?: string;
    requestId?: string;
    severity?: 'error' | 'fatal';
    source?: TelemetrySource;
    context?: Record<string, unknown>;
  } = {}
): CrashReportRecord | null {
  const errInfo = extractErrorDetails(err);
  const severity = opts.severity === 'fatal' ? 'fatal' : 'error';

  emitServerLog(severity, errInfo.errorMessage, {
    source: opts.source || 'server',
    module: opts.module || 'server',
    route: opts.route,
    requestId: opts.requestId,
    error: err,
    context: opts.context,
  });

  if (isPersistingInternal) return null;
  isPersistingInternal = true;
  try {
    return getSqliteStore().upsertCrashReport({
      source: opts.source || 'server',
      severity,
      errorName: errInfo.errorName,
      message: errInfo.errorMessage,
      stack: errInfo.stack,
      route: opts.route || '',
      releaseVersion: process.env.NEXT_PUBLIC_APP_VERSION || '1.1.0',
      context: {
        ...(opts.context || {}),
        ...(opts.requestId ? { requestId: opts.requestId } : {}),
        ...(opts.module ? { module: opts.module } : {}),
      },
    });
  } catch {
    return null;
  } finally {
    isPersistingInternal = false;
  }
}

export interface ScopedLogger {
  debug: (message: string, opts?: Omit<LogRecordOptions, 'module'>) => void;
  info: (message: string, opts?: Omit<LogRecordOptions, 'module'>) => void;
  warn: (message: string, opts?: Omit<LogRecordOptions, 'module'>) => void;
  error: (message: string, opts?: Omit<LogRecordOptions, 'module'>) => void;
  fatal: (message: string, opts?: Omit<LogRecordOptions, 'module'>) => void;
  child: (subModule: string, defaults?: Omit<LogRecordOptions, 'module'>) => ScopedLogger;
}

export function createLogger(moduleName: string, defaults: Omit<LogRecordOptions, 'module'> = {}): ScopedLogger {
  const merge = (opts?: Omit<LogRecordOptions, 'module'>): LogRecordOptions => ({
    ...defaults,
    ...(opts || {}),
    module: moduleName,
  });

  return {
    debug: (msg, opts) => emitServerLog('debug', msg, merge(opts)),
    info: (msg, opts) => emitServerLog('info', msg, merge(opts)),
    warn: (msg, opts) => emitServerLog('warn', msg, merge(opts)),
    error: (msg, opts) => emitServerLog('error', msg, merge(opts)),
    fatal: (msg, opts) => emitServerLog('fatal', msg, merge(opts)),
    child: (subModule, childDefaults = {}) =>
      createLogger(`${moduleName}:${subModule}`, { ...defaults, ...childDefaults }),
  };
}

export const serverLogger = createLogger('framevault');
