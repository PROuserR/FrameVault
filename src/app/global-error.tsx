'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { reportClientCrash } from '@/utils/diagnostics/clientReporter';

export default function GlobalError({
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
        mechanism: 'next.global.error',
        ...(error.digest ? { digest: error.digest } : {}),
      },
    });
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090B] text-[#F4F4F6] flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl bg-[#111114] border border-white/10 p-6 space-y-4">
          <h1 className="text-lg font-bold">Application Crash Captured</h1>
          <p className="text-xs text-zinc-400">
            {error.message || 'FrameVault ran into an unrecoverable error and logged a crash report.'}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Recover
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-xl border border-white/15 text-xs font-semibold cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
