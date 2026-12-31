'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  computeCrashFingerprint,
  redactSensitiveObject,
  redactSensitiveText,
  sanitizeBreadcrumbs,
  type AppLogRecord,
  type CrashReportRecord,
  type CrashStatus,
  type DiagnosticLogInput,
  type DiagnosticsSummary,
  type LogLevel,
  type TelemetryBreadcrumb,
  type TelemetrySource,
} from '@/utils/diagnostics/telemetryLogic';

const MAX_BREADCRUMBS = 25;
const MAX_PENDING_LOGS = 20;
const LOG_FLUSH_INTERVAL_MS = 4000;
const CRASH_DEDUPE_WINDOW_MS = 10_000;
const CRASH_BURST_LIMIT = 15;
const CRASH_BURST_WINDOW_MS = 60_000;

let initialized = false;
let isSendingTelemetry = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const sessionId =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `sess_${crypto.randomUUID().slice(0, 12)}`
    : `sess_${Date.now().toString(36)}`;

const breadcrumbRing: TelemetryBreadcrumb[] = [];
const pendingLogs: DiagnosticLogInput[] = [];
const recentCrashTimes: number[] = [];
const recentFingerprints = new Map<string, number>();

function currentRoute(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.pathname}${window.location.search}`;
}

export function getClientSessionId(): string {
  return sessionId;
}

export function getClientBreadcrumbs(): TelemetryBreadcrumb[] {
  return [...breadcrumbRing];
}

export function addBreadcrumb(
  category: string,
  message: string,
  data?: Record<string, unknown>,
  level: LogLevel = 'info'
): void {
  const entry = sanitizeBreadcrumbs([
    {
      ts: Date.now(),
      category,
      message,
      level,
      ...(data ? { data } : {}),
    },
  ])[0];

  if (!entry) return;
  breadcrumbRing.push(entry);
  if (breadcrumbRing.length > MAX_BREADCRUMBS) {
    breadcrumbRing.splice(0, breadcrumbRing.length - MAX_BREADCRUMBS);
  }
}

export function flushClientLogs(useBeacon = false): void {
  if (typeof window === 'undefined' || pendingLogs.length === 0) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  const batch = pendingLogs.splice(0, MAX_PENDING_LOGS);
  const body = JSON.stringify({ events: batch });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/diagnostics/logs', blob);
      return;
    } catch {
      // fall back to keepalive fetch
    }
  }

  isSendingTelemetry = true;
  void fetch('/api/diagnostics/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  })
    .catch(() => {
      // drop silently to prevent recursive logging loops
    })
    .finally(() => {
      isSendingTelemetry = false;
    });
}

function scheduleLogFlush(): void {
  if (typeof window === 'undefined' || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushClientLogs(false);
  }, LOG_FLUSH_INTERVAL_MS);
}

export function logClientEvent(
  level: LogLevel,
  module: string,
  message: string,
  context?: Record<string, unknown>,
  stack?: string
): void {
  if (typeof window === 'undefined' || isSendingTelemetry) return;

  const cleanMsg = redactSensitiveText(message, 1500, false);
  if (!cleanMsg) return;

  pendingLogs.push({
    ts: Date.now(),
    level,
    source: 'client',
    module: module.slice(0, 80) || 'client',
    sessionId,
    route: currentRoute(),
    message: cleanMsg,
    ...(context ? { context: redactSensitiveObject(context) ?? undefined } : {}),
    ...(stack ? { stack: redactSensitiveText(stack, 12000, true) } : {}),
  });

  if (pendingLogs.length > MAX_PENDING_LOGS * 2) {
    pendingLogs.splice(0, pendingLogs.length - MAX_PENDING_LOGS);
  }

  if (level === 'error' || level === 'fatal' || pendingLogs.length >= 8) {
    flushClientLogs(false);
  } else {
    scheduleLogFlush();
  }
}

export const clientLogger = {
  info: (module: string, message: string, context?: Record<string, unknown>) =>
    logClientEvent('info', module, message, context),
  warn: (module: string, message: string, context?: Record<string, unknown>) =>
    logClientEvent('warn', module, message, context),
  error: (module: string, message: string, context?: Record<string, unknown>, stack?: string) =>
    logClientEvent('error', module, message, context, stack),
};

function canEmitCrashNow(fingerprint: string): boolean {
  const now = Date.now();
  while (recentCrashTimes.length > 0 && now - recentCrashTimes[0]! > CRASH_BURST_WINDOW_MS) {
    recentCrashTimes.shift();
  }
  if (recentCrashTimes.length >= CRASH_BURST_LIMIT) return false;

  const lastForFp = recentFingerprints.get(fingerprint);
  if (lastForFp && now - lastForFp < CRASH_DEDUPE_WINDOW_MS) return false;

  recentFingerprints.set(fingerprint, now);
  recentCrashTimes.push(now);
  if (recentFingerprints.size > 60) {
    const oldestKey = recentFingerprints.keys().next().value;
    if (oldestKey) recentFingerprints.delete(oldestKey);
  }
  return true;
}

export async function reportClientCrash(
  error: unknown,
  opts: {
    severity?: 'error' | 'fatal';
    componentStack?: string;
    context?: Record<string, unknown>;
    force?: boolean;
  } = {}
): Promise<CrashReportRecord | null> {
  if (typeof window === 'undefined') return null;

  const errObj =
    error instanceof Error
      ? error
      : new Error(typeof error === 'string' ? error : 'Unhandled client error');

  const errorName = redactSensitiveText(errObj.name || 'Error', 80);
  const message = redactSensitiveText(errObj.message || 'Unknown error', 1500);
  const stack = errObj.stack ? redactSensitiveText(errObj.stack, 12000, true) : undefined;
  const route = currentRoute();

  const fingerprint = computeCrashFingerprint({
    source: 'client',
    errorName,
    message,
    stack,
    route,
  });

  if (!opts.force && !canEmitCrashNow(fingerprint)) {
    return null;
  }

  addBreadcrumb('crash', `${errorName}: ${message}`, opts.context, opts.severity || 'error');

  const payload = {
    source: 'client' as const,
    severity: opts.severity || 'error',
    errorName,
    message,
    stack,
    componentStack: opts.componentStack,
    route,
    releaseVersion: '1.1.0',
    sessionId,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    breadcrumbs: getClientBreadcrumbs(),
    context: redactSensitiveObject(opts.context),
  };

  isSendingTelemetry = true;
  try {
    const res = await fetch('/api/diagnostics/crashes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { crash?: CrashReportRecord };
    return data.crash || null;
  } catch {
    return null;
  } finally {
    isSendingTelemetry = false;
  }
}

function isIgnorableBrowserNoise(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('resizeobserver loop completed') ||
    lower.includes('resizeobserver loop limit exceeded')
  );
}

export function initClientCrashReporter(): () => void {
  if (typeof window === 'undefined' || initialized) {
    return () => {};
  }
  initialized = true;

  const onWindowError = (event: ErrorEvent) => {
    const msg = event.message || event.error?.message || '';
    if (!msg || isIgnorableBrowserNoise(msg)) return;
    if (isSendingTelemetry) return;

    const err =
      event.error instanceof Error
        ? event.error
        : Object.assign(new Error(msg), {
            stack: event.filename ? `Error: ${msg}\n    at ${event.filename}:${event.lineno}:${event.colno}` : undefined,
          });

    void reportClientCrash(err, {
      severity: 'error',
      context: {
        mechanism: 'window.onerror',
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      },
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isSendingTelemetry) return;
    const reason = event.reason;
    const msg =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    if (isIgnorableBrowserNoise(msg)) return;

    void reportClientCrash(reason, {
      severity: 'error',
      context: { mechanism: 'window.unhandledrejection' },
    });
  };

  const onVisibilityOrHide = () => {
    if (document.visibilityState === 'hidden') {
      flushClientLogs(true);
    }
  };

  const onPageHide = () => {
    flushClientLogs(true);
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  document.addEventListener('visibilitychange', onVisibilityOrHide);
  window.addEventListener('pagehide', onPageHide);

  addBreadcrumb('lifecycle', 'Client crash reporter initialized');

  return () => {
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    document.removeEventListener('visibilitychange', onVisibilityOrHide);
    window.removeEventListener('pagehide', onPageHide);
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    initialized = false;
  };
}

// --- API client helpers for the Settings Diagnostics Console ---

export async function fetchDiagnosticLogs(params?: {
  level?: LogLevel | 'all';
  source?: TelemetrySource | 'all';
  search?: string;
  limit?: number;
}): Promise<{ summary: DiagnosticsSummary; logs: AppLogRecord[] }> {
  const sp = new URLSearchParams();
  if (params?.level && params.level !== 'all') sp.set('level', params.level);
  if (params?.source && params.source !== 'all') sp.set('source', params.source);
  if (params?.search?.trim()) sp.set('search', params.search.trim());
  if (params?.limit) sp.set('limit', String(params.limit));

  const res = await fetch(`/api/diagnostics/logs?${sp.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Unable to load application logs.');
  return (await res.json()) as { summary: DiagnosticsSummary; logs: AppLogRecord[] };
}

export async function fetchCrashReports(params?: {
  status?: CrashStatus | 'all';
  source?: TelemetrySource | 'all';
  search?: string;
  limit?: number;
}): Promise<{ summary: DiagnosticsSummary; crashes: CrashReportRecord[] }> {
  const sp = new URLSearchParams();
  if (params?.status && params.status !== 'all') sp.set('status', params.status);
  if (params?.source && params.source !== 'all') sp.set('source', params.source);
  if (params?.search?.trim()) sp.set('search', params.search.trim());
  if (params?.limit) sp.set('limit', String(params.limit));

  const res = await fetch(`/api/diagnostics/crashes?${sp.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Unable to load crash reports.');
  return (await res.json()) as { summary: DiagnosticsSummary; crashes: CrashReportRecord[] };
}

export async function updateCrashReportStatus(
  id: string,
  status: CrashStatus
): Promise<CrashReportRecord> {
  const res = await fetch('/api/diagnostics/crashes', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, status }),
  });
  if (!res.ok) throw new Error('Unable to update crash report status.');
  const data = (await res.json()) as { crash: CrashReportRecord };
  return data.crash;
}

export async function clearDiagnosticLogs(): Promise<number> {
  const res = await fetch('/api/diagnostics/logs', { method: 'DELETE' });
  if (!res.ok) throw new Error('Unable to clear diagnostic logs.');
  const data = (await res.json()) as { deleted: number };
  return data.deleted ?? 0;
}

export async function clearCrashReports(): Promise<number> {
  const res = await fetch('/api/diagnostics/crashes', { method: 'DELETE' });
  if (!res.ok) throw new Error('Unable to clear crash reports.');
  const data = (await res.json()) as { deleted: number };
  return data.deleted ?? 0;
}

export async function downloadDiagnosticsBundle(): Promise<string> {
  const res = await fetch('/api/diagnostics/export', { cache: 'no-store' });
  if (!res.ok) throw new Error('Unable to export diagnostics bundle.');
  const blob = await res.blob();
  const filename = `framevault-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
