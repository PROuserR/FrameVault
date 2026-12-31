'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileWarning,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  clearCrashReports,
  clearDiagnosticLogs,
  clientLogger,
  downloadDiagnosticsBundle,
  fetchCrashReports,
  fetchDiagnosticLogs,
  reportClientCrash,
  updateCrashReportStatus,
} from '@/utils/diagnostics/clientReporter';
import type {
  AppLogRecord,
  CrashReportRecord,
  CrashStatus,
  DiagnosticsSummary,
  LogLevel,
  TelemetrySource,
} from '@/utils/diagnostics/telemetryLogic';

import type { NotificationInput } from '@/utils/core/notificationLogic';

interface DiagnosticsSectionProps {
  onNotify?: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

const EMPTY_SUMMARY: DiagnosticsSummary = {
  totalCrashes: 0,
  openCrashes: 0,
  acknowledgedCrashes: 0,
  resolvedCrashes: 0,
  totalLogs: 0,
  errorLogs24h: 0,
  warnLogs24h: 0,
  lastCrashAt: null,
};

function formatCompactTimestamp(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function renderStatusLabel(status: CrashStatus) {
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Resolved</span>
      </span>
    );
  }
  if (status === 'acknowledged') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Acknowledged</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
      <span>Open</span>
    </span>
  );
}

function renderLogLevelLabel(level: LogLevel) {
  switch (level) {
    case 'fatal':
      return (
        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold uppercase tracking-wide text-[11px]">
          <ShieldAlert className="w-3 h-3 shrink-0" />
          <span>Fatal</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold uppercase tracking-wide text-[11px]">
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span>Error</span>
        </span>
      );
    case 'warn':
      return (
        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold uppercase tracking-wide text-[11px]">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>Warn</span>
        </span>
      );
    case 'debug':
      return (
        <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 font-semibold uppercase tracking-wide text-[11px]">
          <Terminal className="w-3 h-3 shrink-0" />
          <span>Debug</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold uppercase tracking-wide text-[11px]">
          <Info className="w-3 h-3 shrink-0" />
          <span>Info</span>
        </span>
      );
  }
}

export const DiagnosticsSection: React.FC<DiagnosticsSectionProps> = ({ onNotify }) => {
  const [activeView, setActiveView] = useState<'crashes' | 'logs'>('crashes');
  const [summary, setSummary] = useState<DiagnosticsSummary>(EMPTY_SUMMARY);
  const [crashes, setCrashes] = useState<CrashReportRecord[]>([]);
  const [logs, setLogs] = useState<AppLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [crashStatusFilter, setCrashStatusFilter] = useState<CrashStatus | 'all'>('all');
  const [logLevelFilter, setLogLevelFilter] = useState<LogLevel | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<TelemetrySource | 'all'>('all');

  const [selectedCrashId, setSelectedCrashId] = useState<string | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [crashData, logData] = await Promise.all([
        fetchCrashReports({
          status: crashStatusFilter,
          source: sourceFilter,
          search: searchQuery,
          limit: 60,
        }),
        fetchDiagnosticLogs({
          level: logLevelFilter,
          source: sourceFilter,
          search: searchQuery,
          limit: 120,
        }),
      ]);
      setSummary(crashData.summary || logData.summary || EMPTY_SUMMARY);
      setCrashes(crashData.crashes || []);
      setLogs(logData.logs || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch diagnostics data.');
    } finally {
      setLoading(false);
    }
  }, [crashStatusFilter, logLevelFilter, searchQuery, sourceFilter]);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const selectedCrash = useMemo(
    () => crashes.find((c) => c.id === selectedCrashId) || crashes[0] || null,
    [crashes, selectedCrashId]
  );

  const handleStatusChange = async (id: string, status: CrashStatus) => {
    try {
      const updated = await updateCrashReportStatus(id, status);
      setCrashes((prev) => prev.map((item) => (item.id === id ? updated : item)));
      await loadDiagnostics();
      onNotify?.(`Crash report marked ${status}.`, {
        variant: 'success',
        title: 'Status Updated',
      });
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not update crash status.', {
        variant: 'error',
      });
    }
  };

  const handleClearCurrentView = async () => {
    try {
      if (activeView === 'crashes') {
        const count = await clearCrashReports();
        setSelectedCrashId(null);
        onNotify?.(`Cleared ${count} crash report${count === 1 ? '' : 's'}.`, {
          variant: 'success',
          title: 'Cleared',
        });
      } else {
        const count = await clearDiagnosticLogs();
        setExpandedLogId(null);
        onNotify?.(`Cleared ${count} log record${count === 1 ? '' : 's'}.`, {
          variant: 'success',
          title: 'Cleared',
        });
      }
      await loadDiagnostics();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Clear operation failed.', {
        variant: 'error',
      });
    }
  };

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const filename = await downloadDiagnosticsBundle();
      onNotify?.(`Exported diagnostics bundle: ${filename}`, {
        variant: 'success',
        title: 'Exported',
      });
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not export diagnostics bundle.', {
        variant: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSendVerificationProbe = async () => {
    if (isTesting) return;
    setIsTesting(true);
    try {
      clientLogger.info('diagnostics', 'Manual verification log event triggered');
      await reportClientCrash(
        new Error('Diagnostic verification probe event (safe self-test)'),
        {
          severity: 'error',
          force: true,
          context: { verificationProbe: true },
        }
      );
      await loadDiagnostics();
      onNotify?.('Recorded diagnostic verification crash and log event.', {
        variant: 'success',
        title: 'Probe Verified',
      });
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Verification probe failed.', {
        variant: 'error',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyCrash = async (crash: CrashReportRecord) => {
    const text = [
      `ID: ${crash.id} (${crash.fingerprint})`,
      `Status: ${crash.status} · Severity: ${crash.severity} · Source: ${crash.source}`,
      `Occurrences: ${crash.occurrenceCount} · Route: ${crash.route || '/'}`,
      `Error: ${crash.errorName}: ${crash.message}`,
      crash.stack ? `\nStack:\n${crash.stack}` : '',
      crash.componentStack ? `\nComponent Stack:\n${crash.componentStack}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(crash.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard denial
    }
  };

  return (
    <section
      id="settings-section-diagnostics"
      aria-labelledby="settings-heading-diagnostics"
      data-testid="settings-diagnostics-section"
      className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
    >
      {/* Header & Top Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--fv-border)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2
              id="settings-heading-diagnostics"
              className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
            >
              Crash Reports &amp; System Logs
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
            Production client error boundaries, server exception hooks, rotating structured logs, and automatic credential redaction persisted in SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            data-testid="diagnostics-test-probe-btn"
            onClick={() => void handleSendVerificationProbe()}
            disabled={isTesting}
            className="h-10 sm:h-8 px-2.5 sm:px-3 rounded-lg border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileWarning className="w-3.5 h-3.5" />}
            <span>Test Pipeline</span>
          </button>

          <button
            type="button"
            data-testid="diagnostics-export-btn"
            onClick={() => void handleExport()}
            disabled={isExporting}
            className="h-10 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>
              Export <span className="hidden sm:inline">Bundle </span>(.JSON)
            </span>
          </button>

          <button
            type="button"
            aria-label="Refresh diagnostics"
            onClick={() => void loadDiagnostics()}
            disabled={loading}
            className="ml-auto sm:ml-0 h-10 sm:h-8 w-10 sm:w-8 rounded-lg border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-center text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--fv-border)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Open Incidents</div>
          <div
            data-testid="diag-kpi-open"
            className="font-mono tabular-nums text-xl font-bold text-[#111113] dark:text-[#F4F4F6]"
          >
            {summary.openCrashes}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {summary.acknowledgedCrashes} acknowledged
          </div>
        </div>

        <div className="rounded-xl border border-[var(--fv-border)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Crash Groups</div>
          <div
            data-testid="diag-kpi-total-crashes"
            className="font-mono tabular-nums text-xl font-bold text-[#111113] dark:text-[#F4F4F6]"
          >
            {summary.totalCrashes}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {summary.resolvedCrashes} resolved
          </div>
        </div>

        <div className="rounded-xl border border-[var(--fv-border)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Errors (24h)</div>
          <div className="font-mono tabular-nums text-xl font-bold text-[#111113] dark:text-[#F4F4F6]">
            {summary.errorLogs24h}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {summary.warnLogs24h} warnings
          </div>
        </div>

        <div className="rounded-xl border border-[var(--fv-border)] p-3.5 space-y-1">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Stored Log Events</div>
          <div
            data-testid="diag-kpi-total-logs"
            className="font-mono tabular-nums text-xl font-bold text-[#111113] dark:text-[#F4F4F6]"
          >
            {summary.totalLogs}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            Rolling 5,000 event cap
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Diagnostics view"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]"
          >
            <button
              type="button"
              role="tab"
              data-testid="diag-tab-crashes"
              aria-selected={activeView === 'crashes'}
              onClick={() => setActiveView('crashes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'crashes'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Crash Reports ({crashes.length})
            </button>
            <button
              type="button"
              role="tab"
              data-testid="diag-tab-logs"
              aria-selected={activeView === 'logs'}
              onClick={() => setActiveView('logs')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'logs'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Event Logs ({logs.length})
            </button>
          </div>

          {/* Source Filter */}
          <select
            aria-label="Filter diagnostics source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as TelemetrySource | 'all')}
            className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-zinc-200 cursor-pointer"
          >
            <option value="all">All Sources</option>
            <option value="client">Client Browser</option>
            <option value="server">Server API / SSR</option>
            <option value="worker">Background Worker</option>
          </select>

          {activeView === 'crashes' ? (
            <select
              aria-label="Filter crash status"
              value={crashStatusFilter}
              onChange={(e) => setCrashStatusFilter(e.target.value as CrashStatus | 'all')}
              className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-zinc-200 cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open Only</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
          ) : (
            <select
              aria-label="Filter log severity level"
              value={logLevelFilter}
              onChange={(e) => setLogLevelFilter(e.target.value as LogLevel | 'all')}
              className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-zinc-200 cursor-pointer"
            >
              <option value="all">All Levels</option>
              <option value="fatal">Fatal</option>
              <option value="error">Error</option>
              <option value="warn">Warn</option>
              <option value="info">Info</option>
              <option value="debug">Debug</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search message, module, route..."
              aria-label="Search diagnostics records"
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            data-testid="diag-clear-btn"
            onClick={() => void handleClearCurrentView()}
            className="min-h-[36px] h-9 px-3 rounded-xl border border-[var(--fv-border)] hover:text-rose-600 dark:hover:text-rose-400 text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* CRASH REPORTS PANEL */}
      {activeView === 'crashes' ? (
        crashes.length === 0 ? (
          <div
            data-testid="diag-crashes-empty"
            className="rounded-xl border border-dashed border-[var(--fv-border)] p-8 text-center space-y-2"
          >
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
            <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
              No crash reports recorded
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Unhandled browser exceptions, React boundary faults, and server request failures will automatically appear here grouped by fingerprint.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Grouped List */}
            <div className="lg:col-span-5 divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl overflow-hidden max-h-[460px] overflow-y-auto">
              {crashes.map((crash) => {
                const isSelected = selectedCrash?.id === crash.id;
                return (
                  <button
                    key={crash.id}
                    type="button"
                    data-testid="diag-crash-row"
                    onClick={() => setSelectedCrashId(crash.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-blue-600/8 dark:bg-blue-500/12'
                        : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      {renderStatusLabel(crash.status)}
                      <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {crash.occurrenceCount}x · {formatCompactTimestamp(crash.lastSeenAt)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {crash.errorName}: {crash.message}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                      <span className="inline-flex items-center gap-1">
                        {crash.source === 'server' ? (
                          <Server className="w-3 h-3" />
                        ) : (
                          <Smartphone className="w-3 h-3" />
                        )}
                        {crash.source}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{crash.route || '/'}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Crash Detail Inspector */}
            {selectedCrash && (
              <div
                data-testid="diag-crash-detail"
                className="lg:col-span-7 rounded-xl border border-[var(--fv-border)] p-4 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[var(--fv-border)]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {renderStatusLabel(selectedCrash.status)}
                      <span aria-hidden="true" className="text-zinc-400">·</span>
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {selectedCrash.fingerprint}
                      </span>
                      <span aria-hidden="true" className="text-zinc-400">·</span>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                        {selectedCrash.occurrenceCount} event{selectedCrash.occurrenceCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#111113] dark:text-[#F4F4F6] break-words">
                      {selectedCrash.errorName}: {selectedCrash.message}
                    </h3>
                    <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 break-all">
                      Route: {selectedCrash.route || '/'} · First seen {formatCompactTimestamp(selectedCrash.firstSeenAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {selectedCrash.status !== 'acknowledged' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(selectedCrash.id, 'acknowledged')}
                        className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer whitespace-nowrap"
                      >
                        Acknowledge
                      </button>
                    )}
                    {selectedCrash.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(selectedCrash.id, 'resolved')}
                        className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer whitespace-nowrap"
                      >
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(selectedCrash.id, 'open')}
                        className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-black/5 cursor-pointer whitespace-nowrap"
                      >
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyCrash(selectedCrash)}
                      className="h-8 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedId === selectedCrash.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedId === selectedCrash.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {selectedCrash.stack && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      Stack Trace
                    </div>
                    <pre className="max-h-44 overflow-auto rounded-lg border border-[var(--fv-border)] bg-black/[0.03] dark:bg-black/35 p-3 font-mono text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-words">
                      {selectedCrash.stack}
                    </pre>
                  </div>
                )}

                {selectedCrash.componentStack && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      React Component Stack
                    </div>
                    <pre className="max-h-32 overflow-auto rounded-lg border border-[var(--fv-border)] bg-black/[0.03] dark:bg-black/35 p-3 font-mono text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words">
                      {selectedCrash.componentStack}
                    </pre>
                  </div>
                )}

                {selectedCrash.breadcrumbs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      Recent Breadcrumbs ({selectedCrash.breadcrumbs.length})
                    </div>
                    <div className="max-h-36 overflow-auto divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-lg">
                      {selectedCrash.breadcrumbs.slice(-10).map((b, idx) => (
                        <div key={`${b.ts}-${idx}`} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <div className="min-w-0 truncate text-zinc-700 dark:text-zinc-300">
                            <span className="font-mono text-zinc-500 dark:text-zinc-400 mr-2">[{b.category}]</span>
                            <span>{b.message}</span>
                          </div>
                          <span className="font-mono tabular-nums text-[10px] text-zinc-400 shrink-0">
                            {new Date(b.ts).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      ) : logs.length === 0 ? (
        <div
          data-testid="diag-logs-empty"
          className="rounded-xl border border-dashed border-[var(--fv-border)] p-8 text-center space-y-2"
        >
          <Terminal className="w-6 h-6 text-zinc-400 mx-auto" />
          <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
            No matching log events
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Adjust severity/source filters or click Test Pipeline to emit a live diagnostic event.
          </p>
        </div>
      ) : (
        <div className="border border-[var(--fv-border)] rounded-xl overflow-hidden max-h-[460px] overflow-y-auto divide-y divide-[var(--fv-border)]">
          {logs.map((entry) => {
            const expanded = expandedLogId === entry.id;
            const hasDetails = Boolean(entry.stack || entry.context || entry.route);
            return (
              <div key={entry.id} data-testid="diag-log-row" className="text-xs">
                <button
                  type="button"
                  disabled={!hasDetails}
                  onClick={() => hasDetails && setExpandedLogId(expanded ? null : entry.id)}
                  className={`w-full text-left px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 transition-colors ${
                    hasDetails ? 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center gap-2.5 shrink-0">
                    {hasDetails ? (
                      expanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                      {formatCompactTimestamp(entry.ts)}
                    </span>
                    {renderLogLevelLabel(entry.level)}
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {entry.source}/{entry.module}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 text-[#111113] dark:text-zinc-200 truncate">
                    {entry.message}
                  </div>
                </button>

                {expanded && hasDetails && (
                  <div className="px-4 pb-3 pt-1 bg-black/[0.02] dark:bg-black/25 space-y-2 border-t border-[var(--fv-border)]">
                    {entry.route && (
                      <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        Route: {entry.route}
                        {entry.requestId ? ` · Req: ${entry.requestId}` : ''}
                      </div>
                    )}
                    {entry.context && (
                      <pre className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap break-words">
                        {JSON.stringify(entry.context, null, 2)}
                      </pre>
                    )}
                    {entry.stack && (
                      <pre className="max-h-36 overflow-auto font-mono text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words">
                        {entry.stack}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
