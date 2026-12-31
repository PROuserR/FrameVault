/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Shared pure logic for FrameVault's production logging & crash reporting pipeline:
 * - Secret/PII scrubbing across log messages, stack traces, URLs, and nested objects
 * - Deterministic crash fingerprint normalization for grouping recurring errors
 * - Strict payload sanitization & bounded length/count enforcement
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';
export type TelemetrySource = 'client' | 'server' | 'worker';
export type CrashStatus = 'open' | 'acknowledged' | 'resolved';

export const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  fatal: 50,
};

export const MAX_DIAGNOSTIC_INGEST_BYTES = 128 * 1024;
export const MAX_LOG_BATCH_SIZE = 30;
export const MAX_BREADCRUMBS_PER_CRASH = 30;
export const MAX_MESSAGE_LENGTH = 1500;
export const MAX_STACK_LENGTH = 12000;
export const MAX_COMPONENT_STACK_LENGTH = 6000;
export const MAX_CONTEXT_JSON_BYTES = 8192;

export interface TelemetryBreadcrumb {
  ts: number;
  category: string;
  message: string;
  level?: LogLevel;
  data?: Record<string, string | number | boolean | null>;
}

export interface DiagnosticLogInput {
  ts?: number;
  level: LogLevel;
  source: TelemetrySource;
  module: string;
  message: string;
  requestId?: string;
  sessionId?: string;
  route?: string;
  stack?: string;
  context?: Record<string, unknown>;
}

export interface AppLogRecord {
  id: string;
  ts: number;
  level: LogLevel;
  source: TelemetrySource;
  module: string;
  requestId: string;
  sessionId: string;
  route: string;
  message: string;
  context: Record<string, unknown> | null;
  stack: string | null;
}

export interface CrashReportInput {
  source: TelemetrySource;
  severity?: 'error' | 'fatal';
  errorName?: string;
  message: string;
  stack?: string;
  componentStack?: string;
  route?: string;
  releaseVersion?: string;
  sessionId?: string;
  userAgent?: string;
  breadcrumbs?: TelemetryBreadcrumb[];
  context?: Record<string, unknown>;
}

export interface CrashReportRecord {
  id: string;
  fingerprint: string;
  status: CrashStatus;
  source: TelemetrySource;
  severity: 'error' | 'fatal';
  errorName: string;
  message: string;
  stack: string | null;
  componentStack: string | null;
  route: string;
  releaseVersion: string;
  sessionId: string;
  userAgent: string;
  breadcrumbs: TelemetryBreadcrumb[];
  context: Record<string, unknown> | null;
  occurrenceCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  acknowledgedAt: number | null;
}

export interface DiagnosticsSummary {
  totalCrashes: number;
  openCrashes: number;
  acknowledgedCrashes: number;
  resolvedCrashes: number;
  totalLogs: number;
  errorLogs24h: number;
  warnLogs24h: number;
  lastCrashAt: number | null;
}

const VALID_LOG_LEVELS = new Set<LogLevel>(['debug', 'info', 'warn', 'error', 'fatal']);
const VALID_SOURCES = new Set<TelemetrySource>(['client', 'server', 'worker']);
const VALID_CRASH_STATUSES = new Set<CrashStatus>(['open', 'acknowledged', 'resolved']);

const SENSITIVE_KEY_PATTERN =
  /^(?:authorization|cookie|set-cookie|password|passwd|passcode|secret|token|api[-_]?key|access[-_]?token|refresh[-_]?token|session[-_]?id|sessionid|csrf|private[-_]?key|smb[-_]?pass(?:word)?|credentials?)$/i;

const SENSITIVE_QUERY_PARAM_PATTERN =
  /([?&](?:token|key|api_key|apikey|access_token|refresh_token|password|passwd|secret|session|sessionid|sig|signature)=)([^&#\s]+)/gi;

export function isValidLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && VALID_LOG_LEVELS.has(value as LogLevel);
}

export function isValidTelemetrySource(value: unknown): value is TelemetrySource {
  return typeof value === 'string' && VALID_SOURCES.has(value as TelemetrySource);
}

export function isValidCrashStatus(value: unknown): value is CrashStatus {
  return typeof value === 'string' && VALID_CRASH_STATUSES.has(value as CrashStatus);
}

export function normalizeLogLevel(value: unknown, fallback: LogLevel = 'info'): LogLevel {
  if (typeof value !== 'string') return fallback;
  const lower = value.trim().toLowerCase();
  return isValidLogLevel(lower) ? lower : fallback;
}

/**
 * Strips ANSI escape sequences and unsafe control characters while optionally preserving newlines for stack traces.
 */
export function sanitizeControlChars(input: string, allowNewlines = false): string {
  const withoutAnsi = input.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
  if (allowNewlines) {
    return withoutAnsi.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, '');
  }
  return withoutAnsi.replace(/[\u0000-\u001f\u007f]/g, ' ');
}

/**
 * Redacts common secret tokens, credentials, inline basic auth URLs, cookies, and API keys from arbitrary strings.
 */
export function redactSensitiveText(input: string, maxLen = MAX_MESSAGE_LENGTH, allowNewlines = false): string {
  let out = sanitizeControlChars(String(input ?? ''), allowNewlines);

  // Strip embedded credentials in URLs: http(s)://user:pass@host or smb://user:pass@host
  out = out.replace(/((?:https?|wss?|smb):\/\/)([^:/\s@]+):([^@/\s]+)@/gi, '$1$2:[REDACTED]@');

  // Redact Bearer / Basic authorization headers
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]');
  out = out.replace(/(Basic\s+)[A-Za-z0-9+/=]{8,}/gi, '$1[REDACTED]');

  // Redact recognizable API keys / tokens
  out = out.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_API_KEY]');
  out = out.replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]');
  out = out.replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[REDACTED_TOKEN]');
  out = out.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');

  // Redact sensitive cookie / session / token / password key=value pairs
  out = out.replace(
    /\b(sessionid|csrftoken|Authorization|Cookie|api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|passwd|secret)\s*[:=]\s*([^\s;,]+)/gi,
    '$1=[REDACTED]'
  );

  // Redact sensitive URL query params
  out = out.replace(SENSITIVE_QUERY_PARAM_PATTERN, '$1[REDACTED]');

  // Redact PEM blocks
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');

  out = out.trim();
  if (out.length > maxLen) {
    return `${out.slice(0, Math.max(0, maxLen - 3))}...`;
  }
  return out;
}

export function sanitizeRouteString(route: unknown): string {
  if (typeof route !== 'string') return '';
  const redacted = redactSensitiveText(route, 320, false);
  return redacted.replace(/\s+/g, '');
}

/**
 * Recursively clones and redacts a metadata/context object with depth and entry bounds.
 */
export function redactSensitiveObject(
  input: unknown,
  depth = 0,
  seen?: WeakSet<object>
): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const tracker = seen ?? new WeakSet<object>();
  if (tracker.has(input)) return { circular: true };
  tracker.add(input);

  const out: Record<string, unknown> = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 24);

  for (const [rawKey, rawVal] of entries) {
    const key = sanitizeControlChars(rawKey, false).trim().slice(0, 64);
    if (!key) continue;

    if (SENSITIVE_KEY_PATTERN.test(key) || /password|secret|token|cookie|apikey/i.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }

    if (rawVal === null || rawVal === undefined) {
      out[key] = null;
    } else if (typeof rawVal === 'string') {
      out[key] = redactSensitiveText(rawVal, 400, false);
    } else if (typeof rawVal === 'number' || typeof rawVal === 'boolean') {
      out[key] = Number.isNaN(rawVal as number) ? null : rawVal;
    } else if (rawVal instanceof Error) {
      out[key] = {
        name: redactSensitiveText(rawVal.name || 'Error', 80),
        message: redactSensitiveText(rawVal.message || '', 400),
      };
    } else if (Array.isArray(rawVal)) {
      if (depth >= 2) {
        out[key] = `[Array(${rawVal.length})]`;
      } else {
        out[key] = rawVal.slice(0, 12).map((item) => {
          if (typeof item === 'string') return redactSensitiveText(item, 200, false);
          if (typeof item === 'number' || typeof item === 'boolean' || item === null) return item;
          if (typeof item === 'object') return redactSensitiveObject(item, depth + 1, tracker);
          return String(item);
        });
      }
    } else if (typeof rawVal === 'object') {
      if (depth >= 2) {
        out[key] = '[Object]';
      } else {
        out[key] = redactSensitiveObject(rawVal, depth + 1, tracker);
      }
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}

export function sanitizeBreadcrumbs(raw: unknown): TelemetryBreadcrumb[] {
  if (!Array.isArray(raw)) return [];
  const slice = raw.slice(-MAX_BREADCRUMBS_PER_CRASH);
  const clean: TelemetryBreadcrumb[] = [];

  for (const item of slice) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const message = redactSensitiveText(typeof rec.message === 'string' ? rec.message : '', 280, false);
    if (!message) continue;
    const category = sanitizeControlChars(typeof rec.category === 'string' ? rec.category : 'app', false)
      .trim()
      .slice(0, 48) || 'app';
    const ts =
      typeof rec.ts === 'number' && Number.isFinite(rec.ts) && rec.ts > 0 ? Math.trunc(rec.ts) : Date.now();
    const level = isValidLogLevel(rec.level) ? rec.level : undefined;
    const rawData = redactSensitiveObject(rec.data, 1);
    let data: Record<string, string | number | boolean | null> | undefined;
    if (rawData) {
      data = {};
      for (const [k, v] of Object.entries(rawData)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
          data[k] = v as string | number | boolean | null;
        } else {
          data[k] = redactSensitiveText(JSON.stringify(v), 120, false);
        }
      }
    }
    clean.push({ ts, category, message, ...(level ? { level } : {}), ...(data ? { data } : {}) });
  }

  return clean;
}

/**
 * Strips ephemeral UUIDs, blob URLs, port numbers, and query cache-busters so recurring errors share one fingerprint.
 */
export function normalizeStackTraceForFingerprint(stack: string): string {
  const firstLines = redactSensitiveText(stack, 2500, true)
    .split('\n')
    .slice(0, 6)
    .map((line) =>
      line
        .trim()
        .replace(/blob:https?:\/\/[^\s)]+/gi, 'blob:<origin>')
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
        .replace(/\?v=[^)\s]+/gi, '')
        .replace(/:(\d+):(\d+)\)?$/, ':<line>:<col>')
    )
    .filter(Boolean);
  return firstLines.join('\n');
}

/**
 * Produces a deterministic FNV-1a hex fingerprint for crash deduplication & grouping.
 */
export function computeCrashFingerprint(input: {
  source: TelemetrySource;
  errorName: string;
  message: string;
  stack?: string | null;
  route?: string;
}): string {
  const normalizedMsg = redactSensitiveText(input.message, 240, false)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\b\d{4,}\b/g, '<num>');
  const normalizedStack = input.stack ? normalizeStackTraceForFingerprint(input.stack) : '';
  const basis = [
    input.source,
    input.errorName.slice(0, 64),
    normalizedMsg,
    normalizedStack || sanitizeRouteString(input.route || ''),
  ].join('|');

  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < basis.length; i++) {
    const code = basis.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `fp_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function sanitizeDiagnosticLogInput(raw: unknown): DiagnosticLogInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const message = redactSensitiveText(typeof obj.message === 'string' ? obj.message : '', MAX_MESSAGE_LENGTH, false);
  if (!message) return null;

  const level = normalizeLogLevel(obj.level, 'info');
  const source: TelemetrySource = isValidTelemetrySource(obj.source) ? obj.source : 'client';
  const module =
    sanitizeControlChars(typeof obj.module === 'string' ? obj.module : 'app', false)
      .trim()
      .slice(0, 80) || 'app';

  const now = Date.now();
  const rawTs = typeof obj.ts === 'number' && Number.isFinite(obj.ts) ? Math.trunc(obj.ts) : now;
  const ts = rawTs > 0 && rawTs <= now + 300_000 ? rawTs : now;

  const requestId =
    typeof obj.requestId === 'string'
      ? sanitizeControlChars(obj.requestId, false).trim().slice(0, 64)
      : undefined;
  const sessionId =
    typeof obj.sessionId === 'string'
      ? sanitizeControlChars(obj.sessionId, false).trim().slice(0, 64)
      : undefined;
  const route = sanitizeRouteString(obj.route);
  const stack =
    typeof obj.stack === 'string' && obj.stack.trim()
      ? redactSensitiveText(obj.stack, MAX_STACK_LENGTH, true)
      : undefined;
  let context = redactSensitiveObject(obj.context);
  if (context && JSON.stringify(context).length > MAX_CONTEXT_JSON_BYTES) {
    context = { truncated: true };
  }

  return {
    ts,
    level,
    source,
    module,
    message,
    ...(requestId ? { requestId } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(route ? { route } : {}),
    ...(stack ? { stack } : {}),
    ...(context ? { context } : {}),
  };
}

export function validateLogBatchPayload(raw: unknown): DiagnosticLogInput[] {
  if (!raw || typeof raw !== 'object') return [];
  const rawEvents = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { events?: unknown }).events)
      ? (raw as { events: unknown[] }).events
      : [raw];

  const valid: DiagnosticLogInput[] = [];
  for (const item of rawEvents) {
    if (valid.length >= MAX_LOG_BATCH_SIZE) break;
    const clean = sanitizeDiagnosticLogInput(item);
    if (clean) valid.push(clean);
  }
  return valid;
}

export function validateCrashReportPayload(raw: unknown): CrashReportInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const message = redactSensitiveText(typeof obj.message === 'string' ? obj.message : '', MAX_MESSAGE_LENGTH, false);
  if (!message) return null;

  const source: TelemetrySource = isValidTelemetrySource(obj.source) ? obj.source : 'client';
  const severity: 'error' | 'fatal' = obj.severity === 'fatal' ? 'fatal' : 'error';
  const errorName =
    sanitizeControlChars(typeof obj.errorName === 'string' ? obj.errorName : 'Error', false)
      .trim()
      .slice(0, 80) || 'Error';

  const stack =
    typeof obj.stack === 'string' && obj.stack.trim()
      ? redactSensitiveText(obj.stack, MAX_STACK_LENGTH, true)
      : undefined;
  const componentStack =
    typeof obj.componentStack === 'string' && obj.componentStack.trim()
      ? redactSensitiveText(obj.componentStack, MAX_COMPONENT_STACK_LENGTH, true)
      : undefined;

  const route = sanitizeRouteString(obj.route);
  const releaseVersion =
    sanitizeControlChars(typeof obj.releaseVersion === 'string' ? obj.releaseVersion : '1.1.0', false)
      .trim()
      .slice(0, 40) || '1.1.0';
  const sessionId =
    typeof obj.sessionId === 'string'
      ? sanitizeControlChars(obj.sessionId, false).trim().slice(0, 64)
      : '';
  const userAgent =
    typeof obj.userAgent === 'string'
      ? sanitizeControlChars(obj.userAgent, false).trim().slice(0, 240)
      : '';

  const breadcrumbs = sanitizeBreadcrumbs(obj.breadcrumbs);
  let context = redactSensitiveObject(obj.context);
  if (context && JSON.stringify(context).length > MAX_CONTEXT_JSON_BYTES) {
    context = { truncated: true };
  }

  return {
    source,
    severity,
    errorName,
    message,
    ...(stack ? { stack } : {}),
    ...(componentStack ? { componentStack } : {}),
    route,
    releaseVersion,
    sessionId,
    userAgent,
    breadcrumbs,
    ...(context ? { context } : {}),
  };
}
