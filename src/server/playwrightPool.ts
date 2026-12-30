/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright-core';
import { withWorkloadLimit } from './workloadGovernor.ts';

export interface PooledBrowserLike {
  isConnected?: () => boolean;
  newContext: (options?: BrowserContextOptions) => Promise<BrowserContext>;
  close: () => Promise<void>;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export interface PlaywrightPoolOptions {
  maxBrowsers?: number;
  maxUsesPerBrowser?: number;
  idleTimeoutMs?: number;
  launchBrowser?: (executablePath: string) => Promise<PooledBrowserLike>;
  resolveExecutablePath?: () => string | null;
}

export interface PlaywrightPoolStats {
  activeContexts: number;
  liveBrowsers: number;
  maxBrowsers: number;
  totalLaunches: number;
  totalContextsServed: number;
}

export interface PlaywrightBrowserPool {
  withContext: <T>(
    contextOptions: BrowserContextOptions,
    task: (context: BrowserContext, page: Page) => Promise<T>,
    options?: { signal?: AbortSignal; executablePath?: string | null }
  ) => Promise<T>;
  closeAll: () => Promise<void>;
  getStats: () => PlaywrightPoolStats;
}

interface PooledBrowserSlot {
  browser: PooledBrowserLike;
  activeContexts: number;
  uses: number;
  retiring: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

async function defaultLaunchChromium(executablePath: string): Promise<PooledBrowserLike> {
  const { chromium } = await import('playwright-core');
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
    ],
  });
}

export function createPlaywrightBrowserPool(
  options: PlaywrightPoolOptions = {}
): PlaywrightBrowserPool {
  const maxBrowsers = Math.max(1, Math.min(3, options.maxBrowsers ?? 2));
  const maxUsesPerBrowser = Math.max(5, options.maxUsesPerBrowser ?? 40);
  const idleTimeoutMs = Math.max(5_000, options.idleTimeoutMs ?? 60_000);
  const launchFn = options.launchBrowser ?? defaultLaunchChromium;

  const slots = new Set<PooledBrowserSlot>();
  let launchingPromise: Promise<PooledBrowserSlot> | null = null;
  let totalLaunches = 0;
  let totalContextsServed = 0;

  const closeSlot = async (slot: PooledBrowserSlot): Promise<void> => {
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
    slots.delete(slot);
    try {
      await slot.browser.close();
    } catch {
      // Ignore close errors on already-exited Chromium processes
    }
  };

  const scheduleIdleClose = (slot: PooledBrowserSlot) => {
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
    if (slot.activeContexts > 0) return;

    if (slot.retiring || slot.uses >= maxUsesPerBrowser) {
      void closeSlot(slot);
      return;
    }

    slot.idleTimer = setTimeout(() => {
      slot.idleTimer = null;
      if (slot.activeContexts === 0) {
        void closeSlot(slot);
      }
    }, idleTimeoutMs);
    slot.idleTimer.unref?.();
  };

  const isSlotUsable = (slot: PooledBrowserSlot): boolean => {
    if (slot.retiring) return false;
    if (typeof slot.browser.isConnected === 'function') {
      return slot.browser.isConnected();
    }
    return true;
  };

  const acquireSlot = async (executablePath: string): Promise<PooledBrowserSlot> => {
    // Prefer an idle or lightly loaded connected browser already in pool
    let best: PooledBrowserSlot | null = null;
    for (const slot of slots) {
      if (!isSlotUsable(slot)) {
        void closeSlot(slot);
        continue;
      }
      if (!best || slot.activeContexts < best.activeContexts) {
        best = slot;
      }
    }

    if (best && (best.activeContexts === 0 || slots.size >= maxBrowsers)) {
      if (best.idleTimer) {
        clearTimeout(best.idleTimer);
        best.idleTimer = null;
      }
      return best;
    }

    if (launchingPromise) {
      return launchingPromise;
    }

    launchingPromise = (async () => {
      const browser = await launchFn(executablePath);
      totalLaunches += 1;
      const slot: PooledBrowserSlot = {
        browser,
        activeContexts: 0,
        uses: 0,
        retiring: false,
        idleTimer: null,
      };
      browser.on?.('disconnected', () => {
        if (slot.idleTimer) {
          clearTimeout(slot.idleTimer);
          slot.idleTimer = null;
        }
        slots.delete(slot);
      });
      slots.add(slot);
      return slot;
    })();

    try {
      return await launchingPromise;
    } finally {
      launchingPromise = null;
    }
  };

  return {
    async withContext(contextOptions, task, runOpts) {
      const executablePath =
        runOpts?.executablePath ?? options.resolveExecutablePath?.() ?? null;
      if (!executablePath) {
        throw new Error('Headless Chromium executable is not available on this machine.');
      }

      return withWorkloadLimit(
        'playwright',
        async () => {
          const slot = await acquireSlot(executablePath);
          slot.activeContexts += 1;
          slot.uses += 1;
          totalContextsServed += 1;
          if (slot.uses >= maxUsesPerBrowser) {
            slot.retiring = true;
          }

          let context: BrowserContext | null = null;
          let page: Page | null = null;
          try {
            context = await slot.browser.newContext(contextOptions);
            page = await context.newPage();
            return await task(context, page);
          } finally {
            if (page) {
              await page.close().catch(() => undefined);
            }
            if (context) {
              await context.close().catch(() => undefined);
            }
            slot.activeContexts = Math.max(0, slot.activeContexts - 1);
            scheduleIdleClose(slot);
          }
        },
        { signal: runOpts?.signal }
      );
    },

    async closeAll() {
      const activeSlots = Array.from(slots);
      await Promise.all(activeSlots.map((slot) => closeSlot(slot)));
    },

    getStats() {
      let activeContexts = 0;
      for (const slot of slots) {
        activeContexts += slot.activeContexts;
      }
      return {
        activeContexts,
        liveBrowsers: slots.size,
        maxBrowsers,
        totalLaunches,
        totalContextsServed,
      };
    },
  };
}

const globalPlaywrightPoolKey = '__frameVaultPlaywrightPool__';
const globalPoolScope = globalThis as typeof globalThis & {
  [globalPlaywrightPoolKey]?: PlaywrightBrowserPool;
  __frameVaultPlaywrightCleanupRegistered?: boolean;
};

export function getPlaywrightBrowserPool(): PlaywrightBrowserPool {
  if (!globalPoolScope[globalPlaywrightPoolKey]) {
    globalPoolScope[globalPlaywrightPoolKey] = createPlaywrightBrowserPool({
      maxBrowsers: 2,
      maxUsesPerBrowser: 40,
      idleTimeoutMs: 60_000,
    });
  }
  if (!globalPoolScope.__frameVaultPlaywrightCleanupRegistered) {
    globalPoolScope.__frameVaultPlaywrightCleanupRegistered = true;
    const shutdownPool = () => {
      void globalPoolScope[globalPlaywrightPoolKey]?.closeAll();
    };
    process.once('SIGTERM', shutdownPool);
    process.once('SIGINT', shutdownPool);
  }
  return globalPoolScope[globalPlaywrightPoolKey];
}
