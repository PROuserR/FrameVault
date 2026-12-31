/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Instrumentation } from 'next';

const HOOKS_INSTALLED_SYMBOL = Symbol.for('framevault.processCrashHooksInstalled');

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const g = globalThis as Record<symbol, boolean | undefined>;
    if (g[HOOKS_INSTALLED_SYMBOL]) return;
    g[HOOKS_INSTALLED_SYMBOL] = true;

    const { reportServerException, serverLogger } = await import('@/server/logger');

    process.on('uncaughtExceptionMonitor', (error, origin) => {
      reportServerException(error, {
        module: 'process',
        severity: 'fatal',
        context: { origin },
      });
    });

    process.on('unhandledRejection', (reason) => {
      reportServerException(reason, {
        module: 'process',
        severity: 'error',
        context: { origin: 'unhandledRejection' },
      });
    });

    serverLogger.child('instrumentation').info('Diagnostics server instrumentation active');
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { reportServerException } = await import('@/server/logger');
    reportServerException(err, {
      module: `next:${context.routerKind || 'AppRouter'}`,
      route: request.path,
      severity: 'error',
      context: {
        method: request.method,
        routePath: context.routePath,
        routeType: context.routeType,
        renderSource: context.renderSource,
      },
    });
  } catch {
    // Non-fatal fallback
  }
};
