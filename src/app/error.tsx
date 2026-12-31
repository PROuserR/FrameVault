'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { reportClientCrash } from '@/utils/diagnostics/clientReporter';

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void reportClientCrash(error, {
      severity: 'fatal',
      force: true,
      context: {
        mechanism: 'next.route.error',
        ...(error.digest ? { digest: error.digest } : {}),
      },
    });
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-lg fv-surface rounded-2xl border border-rose-500/30 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6]">
              Page Error Captured
            </h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {error.message || 'An unexpected error interrupted this view.'}
            </p>
            {error.digest && (
              <p className="text-[11px] font-mono text-zinc-500">Digest: {error.digest}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 px-4 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload App</span>
          </button>
        </div>
      </div>
    </div>
  );
}
