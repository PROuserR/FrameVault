/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import sharp from 'sharp';

export type ServerWorkloadLane =
  | 'sharp'
  | 'playwright'
  | 'zip'
  | 'python'
  | 'gif'
  | 'aiGen'
  | 'scrape';

export interface WorkloadLaneConfig {
  maxConcurrent: number;
  maxQueued: number;
  description: string;
}

export const WORKLOAD_LANE_CONFIGS: Record<ServerWorkloadLane, WorkloadLaneConfig> = {
  sharp: {
    maxConcurrent: 3,
    maxQueued: 32,
    description: 'Bounded native Sharp image decoding, transforms, and thumbnails',
  },
  playwright: {
    maxConcurrent: 2,
    maxQueued: 6,
    description: 'Pooled headless Chromium contexts for dynamic scraping fallback',
  },
  zip: {
    maxConcurrent: 2,
    maxQueued: 12,
    description: 'Streaming ZIP packaging and resumable archive builds',
  },
  python: {
    maxConcurrent: 1,
    maxQueued: 16,
    description: 'Persistent Python InsightFace / MediaPipe inference worker',
  },
  gif: {
    maxConcurrent: 2,
    maxQueued: 10,
    description: 'Off-thread Worker Threads animated GIF quantization and LZW',
  },
  aiGen: {
    maxConcurrent: 3,
    maxQueued: 16,
    description: 'Async-tracked cloud & local AI image generation and workflows',
  },
  scrape: {
    maxConcurrent: 3,
    maxQueued: 12,
    description: 'Bounded multi-page & nested gallery crawl orchestrations',
  },
};

export class WorkloadOverloadError extends Error {
  status: number;
  lane: ServerWorkloadLane;
  retryAfterSeconds: number;

  constructor(lane: ServerWorkloadLane, message?: string, retryAfterSeconds = 5) {
    super(
      message ||
        `Server ${lane} workload queue is currently full. Please retry in a few seconds.`
    );
    this.name = 'WorkloadOverloadError';
    this.status = 503;
    this.lane = lane;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface QueuedWaiter {
  resolve: (release: () => void) => void;
  reject: (err: Error) => void;
  cleanupAbort?: () => void;
}

interface LaneRuntimeState {
  config: WorkloadLaneConfig;
  active: number;
  waiters: QueuedWaiter[];
  completed: number;
  rejected: number;
}

export interface WorkloadLaneStats {
  lane: ServerWorkloadLane;
  active: number;
  queued: number;
  maxConcurrent: number;
  maxQueued: number;
  completed: number;
  rejected: number;
  description: string;
}

export interface ServerWorkloadGovernor {
  acquire: (lane: ServerWorkloadLane, options?: { signal?: AbortSignal }) => Promise<() => void>;
  run: <T>(
    lane: ServerWorkloadLane,
    task: () => Promise<T>,
    options?: { signal?: AbortSignal }
  ) => Promise<T>;
  getStats: () => Record<ServerWorkloadLane, WorkloadLaneStats>;
  configureCustomLimits: (
    overrides: Partial<Record<ServerWorkloadLane, Partial<WorkloadLaneConfig>>>
  ) => void;
}

function makeAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  const err = new Error('Workload request was aborted before execution.');
  err.name = 'AbortError';
  return err;
}

export function createServerWorkloadGovernor(
  overrides?: Partial<Record<ServerWorkloadLane, Partial<WorkloadLaneConfig>>>
): ServerWorkloadGovernor {
  const lanes = new Map<ServerWorkloadLane, LaneRuntimeState>();

  (Object.keys(WORKLOAD_LANE_CONFIGS) as ServerWorkloadLane[]).forEach((lane) => {
    const base = WORKLOAD_LANE_CONFIGS[lane];
    const custom = overrides?.[lane];
    lanes.set(lane, {
      config: {
        maxConcurrent: Math.max(1, custom?.maxConcurrent ?? base.maxConcurrent),
        maxQueued: Math.max(0, custom?.maxQueued ?? base.maxQueued),
        description: custom?.description ?? base.description,
      },
      active: 0,
      waiters: [],
      completed: 0,
      rejected: 0,
    });
  });

  const makeRelease = (lane: ServerWorkloadLane, state: LaneRuntimeState): (() => void) => {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      state.active = Math.max(0, state.active - 1);
      state.completed += 1;
      pump(lane, state);
    };
  };

  const pump = (lane: ServerWorkloadLane, state: LaneRuntimeState) => {
    while (state.active < state.config.maxConcurrent && state.waiters.length > 0) {
      const next = state.waiters.shift();
      if (!next) continue;
      next.cleanupAbort?.();
      state.active += 1;
      next.resolve(makeRelease(lane, state));
    }
  };

  return {
    acquire(lane, options) {
      if (options?.signal?.aborted) {
        return Promise.reject(makeAbortError(options.signal));
      }

      const state = lanes.get(lane);
      if (!state) {
        throw new Error(`Unknown workload lane: ${lane}`);
      }

      if (state.active < state.config.maxConcurrent && state.waiters.length === 0) {
        state.active += 1;
        return Promise.resolve(makeRelease(lane, state));
      }

      if (state.waiters.length >= state.config.maxQueued) {
        state.rejected += 1;
        return Promise.reject(new WorkloadOverloadError(lane));
      }

      return new Promise<() => void>((resolve, reject) => {
        const waiter: QueuedWaiter = { resolve, reject };
        const signal = options?.signal;

        if (signal) {
          const onAbort = () => {
            const idx = state.waiters.indexOf(waiter);
            if (idx >= 0) {
              state.waiters.splice(idx, 1);
            }
            reject(makeAbortError(signal));
          };
          signal.addEventListener('abort', onAbort, { once: true });
          waiter.cleanupAbort = () => {
            signal.removeEventListener('abort', onAbort);
          };
        }

        state.waiters.push(waiter);
      });
    },

    async run(lane, task, options) {
      const release = await this.acquire(lane, options);
      try {
        return await task();
      } finally {
        release();
      }
    },

    getStats() {
      const out = {} as Record<ServerWorkloadLane, WorkloadLaneStats>;
      for (const [lane, state] of lanes.entries()) {
        out[lane] = {
          lane,
          active: state.active,
          queued: state.waiters.length,
          maxConcurrent: state.config.maxConcurrent,
          maxQueued: state.config.maxQueued,
          completed: state.completed,
          rejected: state.rejected,
          description: state.config.description,
        };
      }
      return out;
    },

    configureCustomLimits(custom) {
      for (const [lane, patch] of Object.entries(custom) as Array<
        [ServerWorkloadLane, Partial<WorkloadLaneConfig> | undefined]
      >) {
        if (!patch) continue;
        const state = lanes.get(lane);
        if (!state) continue;
        if (typeof patch.maxConcurrent === 'number') {
          state.config.maxConcurrent = Math.max(1, patch.maxConcurrent);
        }
        if (typeof patch.maxQueued === 'number') {
          state.config.maxQueued = Math.max(0, patch.maxQueued);
        }
        pump(lane, state);
      }
    },
  };
}

const globalGovernorScope = globalThis as typeof globalThis & {
  __frameVaultWorkloadGovernor?: ServerWorkloadGovernor;
  __frameVaultSharpConfigured?: boolean;
};

export function configureSharpRuntimeLimits(): void {
  if (globalGovernorScope.__frameVaultSharpConfigured) return;
  globalGovernorScope.__frameVaultSharpConfigured = true;
  try {
    // Keep libvips threadpool & decoded cache modest so concurrent Sharp pipelines cannot spike RSS
    sharp.concurrency(2);
    sharp.cache({ memory: 64, files: 10, items: 64 });
  } catch {
    // Ignore if sharp global tuning is mocked or unsupported
  }
}

export function getServerWorkloadGovernor(): ServerWorkloadGovernor {
  if (!globalGovernorScope.__frameVaultWorkloadGovernor) {
    globalGovernorScope.__frameVaultWorkloadGovernor = createServerWorkloadGovernor();
  }
  return globalGovernorScope.__frameVaultWorkloadGovernor;
}

export async function acquireWorkloadPermit(
  lane: ServerWorkloadLane,
  options?: { signal?: AbortSignal }
): Promise<() => void> {
  if (lane === 'sharp') {
    configureSharpRuntimeLimits();
  }
  return getServerWorkloadGovernor().acquire(lane, options);
}

export async function withWorkloadLimit<T>(
  lane: ServerWorkloadLane,
  task: () => Promise<T>,
  options?: { signal?: AbortSignal }
): Promise<T> {
  if (lane === 'sharp') {
    configureSharpRuntimeLimits();
  }
  return getServerWorkloadGovernor().run(lane, task, options);
}

export function getServerWorkloadTelemetry(): {
  lanes: Record<ServerWorkloadLane, WorkloadLaneStats>;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
    external: number;
    arrayBuffers: number;
  };
} {
  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return {
    lanes: getServerWorkloadGovernor().getStats(),
    memoryMb: {
      rss: toMb(mem.rss),
      heapUsed: toMb(mem.heapUsed),
      heapTotal: toMb(mem.heapTotal),
      external: toMb(mem.external),
      arrayBuffers: toMb(mem.arrayBuffers),
    },
  };
}

export function toWorkloadOverloadResponse(err: unknown): Response | null {
  if (!(err instanceof WorkloadOverloadError)) {
    return null;
  }
  return Response.json(
    {
      error: err.message,
      lane: err.lane,
      retryAfterSeconds: err.retryAfterSeconds,
    },
    {
      status: err.status,
      headers: {
        'Retry-After': String(err.retryAfterSeconds),
        'Cache-Control': 'no-store',
      },
    }
  );
}
