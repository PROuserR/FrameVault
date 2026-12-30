import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createServerWorkloadGovernor,
  getServerWorkloadTelemetry,
  WorkloadOverloadError,
} from './workloadGovernor';

test('workloadGovernor caps concurrent execution per lane and drains waiters FIFO', async () => {
  const gov = createServerWorkloadGovernor({
    sharp: { maxConcurrent: 2, maxQueued: 4 },
  });

  let currentActive = 0;
  let maxObserved = 0;
  const order: number[] = [];

  await Promise.all(
    [1, 2, 3, 4, 5].map((id) =>
      gov.run('sharp', async () => {
        currentActive += 1;
        maxObserved = Math.max(maxObserved, currentActive);
        order.push(id);
        await new Promise((r) => setTimeout(r, 12));
        currentActive -= 1;
      })
    )
  );

  assert.equal(maxObserved, 2);
  assert.deepEqual(order, [1, 2, 3, 4, 5]);
  const stats = gov.getStats().sharp;
  assert.equal(stats.completed, 5);
  assert.equal(stats.active, 0);
  assert.equal(stats.queued, 0);
});

test('workloadGovernor enforces queue depth limit with 503 WorkloadOverloadError and releases cleanly on abort', async () => {
  const gov = createServerWorkloadGovernor({
    zip: { maxConcurrent: 1, maxQueued: 1 },
  });

  const release1 = await gov.acquire('zip');
  const controller = new AbortController();

  // Occupy the single queue slot
  const waiterPromise = gov.acquire('zip', { signal: controller.signal });

  // Next queued request exceeds maxQueued and fails immediately with 503
  await assert.rejects(
    () => gov.acquire('zip'),
    (err: unknown) => err instanceof WorkloadOverloadError && err.status === 503 && err.lane === 'zip'
  );

  // Abort queued waiter before slot frees
  controller.abort();
  await assert.rejects(() => waiterPromise, { name: 'AbortError' });

  release1();
  const releaseNext = await gov.acquire('zip');
  releaseNext();
});

test('getServerWorkloadTelemetry reports all workload lanes and memory metrics', () => {
  const telemetry = getServerWorkloadTelemetry();
  assert.ok(telemetry.lanes.sharp);
  assert.ok(telemetry.lanes.playwright);
  assert.ok(telemetry.lanes.zip);
  assert.ok(telemetry.lanes.python);
  assert.ok(telemetry.lanes.gif);
  assert.ok(telemetry.lanes.aiGen);
  assert.ok(telemetry.lanes.scrape);
  assert.ok(telemetry.memoryMb.rss > 0);
});
