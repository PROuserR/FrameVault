'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, Check, Copy, Download, RefreshCw, RotateCcw } from 'lucide-react';
import {
  downloadDiagnosticsBundle,
  reportClientCrash,
} from '@/utils/diagnostics/clientReporter';
import { redactSensitiveText } from '@/utils/diagnostics/telemetryLogic';

interface StudioErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  onRecover?: () => void;
  fullViewport?: boolean;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  errorName: string;
  errorMessage: string;
  stackTrace: string;
  componentStack: string;
  crashId: string | null;
  fingerprint: string | null;
  copied: boolean;
}

const INITIAL_STATE: StudioErrorBoundaryState = {
  hasError: false,
  errorName: '',
  errorMessage: '',
  stackTrace: '',
  componentStack: '',
  crashId: null,
  fingerprint: null,
  copied: false,
};

/**
 * Fault-isolation React Error Boundary for FrameVault workspace & individual studio panels.
 * Automatically captures, redacts, and persists crash reports to `/api/diagnostics/crashes`.
 */
export class StudioErrorBoundary extends React.Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  constructor(props: StudioErrorBoundaryProps) {
    super(props);
    this.state = INITIAL_STATE;
  }

  static getDerivedStateFromError(error: Error): Partial<StudioErrorBoundaryState> {
    return {
      hasError: true,
      errorName: redactSensitiveText(error?.name || 'Error', 80),
      errorMessage: redactSensitiveText(error?.message || 'An unexpected rendering error occurred.', 800),
      stackTrace: error?.stack ? redactSensitiveText(error.stack, 8000, true) : '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const cleanComponentStack = info.componentStack
      ? redactSensitiveText(info.componentStack, 4000, true)
      : '';

    this.setState({ componentStack: cleanComponentStack });

    void reportClientCrash(error, {
      severity: 'fatal',
      componentStack: cleanComponentStack,
      force: true,
      context: {
        boundary: this.props.scopeLabel || 'Workspace',
      },
    }).then((saved) => {
      if (saved) {
        this.setState({
          crashId: saved.id,
          fingerprint: saved.fingerprint,
        });
      }
    });
  }

  private handleResetBoundary = () => {
    this.setState(INITIAL_STATE);
    this.props.onRecover?.();
  };

  private handleCopyDetails = async () => {
    const lines = [
      `Incident: ${this.state.crashId || 'pending'} (${this.state.fingerprint || 'unassigned'})`,
      `Scope: ${this.props.scopeLabel || 'FrameVault'}`,
      `${this.state.errorName}: ${this.state.errorMessage}`,
      this.state.stackTrace ? `\nStack:\n${this.state.stackTrace}` : '',
      this.state.componentStack ? `\nComponent Stack:\n${this.state.componentStack}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scopeLabel = this.props.scopeLabel || 'Workspace';

    return (
      <div
        role="alert"
        data-testid="studio-error-boundary-fallback"
        className={`w-full flex items-center justify-center p-4 sm:p-6 ${
          this.props.fullViewport ? 'min-h-screen' : 'min-h-[420px]'
        }`}
      >
        <div className="w-full max-w-2xl fv-surface rounded-2xl border border-rose-500/30 p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6]">
                {scopeLabel} encountered an unexpected error
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 break-words">
                {this.state.errorName}: {this.state.errorMessage}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 pt-0.5">
                <span>Ref: {this.state.crashId || 'recording…'}</span>
                {this.state.fingerprint && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Group: {this.state.fingerprint}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={this.handleResetBoundary}
              className="min-h-[44px] sm:min-h-0 h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recover {scopeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] sm:min-h-0 h-10 px-4 rounded-xl border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs font-semibold text-[#111113] dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload Page</span>
            </button>

            <button
              type="button"
              onClick={() => void this.handleCopyDetails()}
              className="min-h-[44px] sm:min-h-0 h-10 px-3.5 rounded-xl border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {this.state.copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{this.state.copied ? 'Copied' : 'Copy Details'}</span>
            </button>

            <button
              type="button"
              onClick={() => void downloadDiagnosticsBundle()}
              className="min-h-[44px] sm:min-h-0 h-10 px-3.5 rounded-xl border border-[var(--fv-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Bundle</span>
            </button>
          </div>

          {(this.state.stackTrace || this.state.componentStack) && (
            <details className="rounded-xl border border-[var(--fv-border)] bg-black/[0.03] dark:bg-black/30 p-3 text-xs">
              <summary className="font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
                Technical Stack Trace (Redacted)
              </summary>
              <pre className="mt-2.5 max-h-56 overflow-auto font-mono text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words">
                {this.state.stackTrace || this.state.componentStack}
              </pre>
            </details>
          )}
        </div>
      </div>
    );
  }
}
