import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaywrightBrowserPool, type PooledBrowserLike } from './playwrightPool.ts';

test('playwrightPool reuses a warm browser across sequential contexts and cleans up pages/contexts', async () => {
  let launches = 0;
  let contextsCreated = 0;
  let contextsClosed = 0;
  let pagesClosed = 0;
  let browsersClosed = 0;

  const pool = createPlaywrightBrowserPool({
    maxBrowsers: 2,
    maxUsesPerBrowser: 10,
    idleTimeoutMs: 30_000,
    resolveExecutablePath: () => '/mock/chromium',
    async launchBrowser() {
      launches += 1;
      const connected = true;
      const fake: PooledBrowserLike = {
        isConnected: () => connected,
        async newContext() {
          contextsCreated += 1;
          return {
            async newPage() {
              return {
                async close() {
                  pagesClosed += 1;
                },
              } as never;
            },
            async close() {
              contextsClosed += 1;
            },
          } as never;
        },
        async close() {
          browsersClosed += 1;
        },
      };
      return fake;
    },
  });

  const r1 = await pool.withContext({ viewport: { width: 800, height: 600 } }, async () => 'first');
  const r2 = await pool.withContext({ viewport: { width: 800, height: 600 } }, async () => 'second');

  assert.equal(r1, 'first');
  assert.equal(r2, 'second');
  assert.equal(launches, 1, 'Expected sequential tasks to reuse one warm browser instance');
  assert.equal(contextsCreated, 2);
  assert.equal(contextsClosed, 2);
  assert.equal(pagesClosed, 2);

  const stats = pool.getStats();
  assert.equal(stats.activeContexts, 0);
  assert.equal(stats.liveBrowsers, 1);
  assert.equal(stats.totalContextsServed, 2);

  await pool.closeAll();
  assert.equal(browsersClosed, 1);
  assert.equal(pool.getStats().liveBrowsers, 0);
});

test('playwrightPool returns gracefully and retires browser after maxUsesPerBrowser', async () => {
  let launches = 0;
  let closed = 0;

  const pool = createPlaywrightBrowserPool({
    maxBrowsers: 1,
    maxUsesPerBrowser: 5,
    idleTimeoutMs: 30_000,
    resolveExecutablePath: () => '/mock/chromium',
    async launchBrowser() {
      launches += 1;
      return {
        isConnected: () => true,
        async newContext() {
          return {
            async newPage() {
              return { async close() {} } as never;
            },
            async close() {},
          } as never;
        },
        async close() {
          closed += 1;
        },
      };
    },
  });

  for (let i = 0; i < 6; i++) {
    await pool.withContext({}, async () => i);
  }

  assert.equal(launches, 2, 'Expected browser rotation after maxUsesPerBrowser=5');
  assert.equal(closed, 1);
  await pool.closeAll();
});
