/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure coalescing & content-deduplication engine for SQLite workspace writes.
 *
 * Eliminates redundant SQLite `BEGIN/COMMIT` write transactions across FrameVault by:
 * 1. Content-fingerprinting committed setting values (`hashSettingValue`) so unchanged
 *    React `useEffect` replays commit zero HTTP / SQLite writes.
 * 2. Merging multiple dirty setting keys into a single coalesced `PUT /api/storage/state`
 *    batch (both across `delayMs > 0` debounces and synchronous microtask bursts).
 * 3. Merging repeated `gallery-meta` patches on the same `metaKey` before flushing a single
 *    `PUT /api/storage/gallery-meta` batch.
 */

export interface CoalescedGalleryMetaEntry {
  metaKey: string;
  scope: string;
  starred?: boolean;
  rating?: number;
  tags?: string[];
  updatedAt?: number;
}

export interface SqliteWriteMetricsSnapshot {
  pendingCount: number;
  batchesFlushed: number;
  coalescedWritesSaved: number;
  dedupedWritesSkipped: number;
  lastSyncedAt: number | null;
}

export interface SqliteWriteBatcherTransport {
  commitSettings: (batch: Record<string, unknown>, keepalive: boolean) => void;
  commitGalleryMeta: (entries: CoalescedGalleryMetaEntry[], keepalive: boolean) => void;
  onMetricsChange?: (metrics: SqliteWriteMetricsSnapshot) => void;
}

/**
 * Fast, deterministic FNV-1a JSON fingerprint for equality deduplication without holding
 * deep copies of large JSON snapshots forever.
 */
export function fingerprintJsonValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  const serialized = JSON.stringify(value) ?? 'undefined';
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i += 1) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${serialized.length}:${(hash >>> 0).toString(16)}`;
}

export function mergeGalleryMetaEntry(
  prev: CoalescedGalleryMetaEntry | undefined,
  next: CoalescedGalleryMetaEntry
): CoalescedGalleryMetaEntry {
  if (!prev) {
    return { ...next };
  }
  return {
    metaKey: next.metaKey,
    scope: next.scope || prev.scope,
    ...(Object.prototype.hasOwnProperty.call(next, 'starred')
      ? { starred: next.starred }
      : Object.prototype.hasOwnProperty.call(prev, 'starred')
        ? { starred: prev.starred }
        : {}),
    ...(Object.prototype.hasOwnProperty.call(next, 'rating')
      ? { rating: next.rating }
      : Object.prototype.hasOwnProperty.call(prev, 'rating')
        ? { rating: prev.rating }
        : {}),
    ...(Object.prototype.hasOwnProperty.call(next, 'tags')
      ? { tags: next.tags }
      : Object.prototype.hasOwnProperty.call(prev, 'tags')
        ? { tags: prev.tags }
        : {}),
    updatedAt: Math.max(prev.updatedAt ?? 0, next.updatedAt ?? 0) || Date.now(),
  };
}

export class SqliteWriteCoalescer {
  private readonly transport: SqliteWriteBatcherTransport;
  private committedSettingHashes = new Map<string, string>();
  private pendingSettings = new Map<string, { value: unknown; hash: string }>();
  private pendingMeta = new Map<string, CoalescedGalleryMetaEntry>();

  private settingsTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsMaxTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsMicrotaskQueued = false;

  private metaTimer: ReturnType<typeof setTimeout> | null = null;
  private metaMaxTimer: ReturnType<typeof setTimeout> | null = null;

  private metrics: SqliteWriteMetricsSnapshot = {
    pendingCount: 0,
    batchesFlushed: 0,
    coalescedWritesSaved: 0,
    dedupedWritesSkipped: 0,
    lastSyncedAt: null,
  };

  constructor(transport: SqliteWriteBatcherTransport) {
    this.transport = transport;
  }

  getMetrics(): SqliteWriteMetricsSnapshot {
    return { ...this.metrics };
  }

  private emitMetrics() {
    this.metrics.pendingCount = this.pendingSettings.size + this.pendingMeta.size;
    this.transport.onMetricsChange?.({ ...this.metrics });
  }

  /**
   * Seeds committed hashes from an authoritative server `/api/storage/state` hydration
   * so post-hydration `useEffect` passes don't immediately re-write unchanged settings.
   */
  seedCommittedSettings(settings: Record<string, unknown>): void {
    this.committedSettingHashes.clear();
    for (const [key, value] of Object.entries(settings)) {
      if (this.pendingSettings.has(key)) continue;
      this.committedSettingHashes.set(key, fingerprintJsonValue(value));
    }
  }

  clearSettingKeys(keys: string[]): void {
    let changed = false;
    for (const key of keys) {
      if (this.pendingSettings.delete(key)) {
        changed = true;
      }
      this.committedSettingHashes.delete(key);
    }
    if (this.pendingSettings.size === 0) {
      this.clearSettingsTimers();
    }
    if (changed) {
      this.emitMetrics();
    }
  }

  resetAll(): void {
    this.clearSettingsTimers();
    this.clearMetaTimers();
    this.pendingSettings.clear();
    this.pendingMeta.clear();
    this.committedSettingHashes.clear();
    this.emitMetrics();
  }

  private clearSettingsTimers(): void {
    if (this.settingsTimer) {
      clearTimeout(this.settingsTimer);
      this.settingsTimer = null;
    }
    if (this.settingsMaxTimer) {
      clearTimeout(this.settingsMaxTimer);
      this.settingsMaxTimer = null;
    }
  }

  private clearMetaTimers(): void {
    if (this.metaTimer) {
      clearTimeout(this.metaTimer);
      this.metaTimer = null;
    }
    if (this.metaMaxTimer) {
      clearTimeout(this.metaMaxTimer);
      this.metaMaxTimer = null;
    }
  }

  enqueueSetting(
    key: string,
    value: unknown,
    delayMs = 150,
    maxWaitMs = 900
  ): { queued: boolean; skippedDuplicate: boolean } {
    const hash = fingerprintJsonValue(value);
    const existingPending = this.pendingSettings.get(key);
    const committedHash = this.committedSettingHashes.get(key);

    if (existingPending) {
      if (existingPending.hash === hash) {
        this.metrics.dedupedWritesSkipped += 1;
        this.emitMetrics();
        return { queued: false, skippedDuplicate: true };
      }
      // Overwrite pending entry — saves a write transaction on the superseded value
      this.metrics.coalescedWritesSaved += 1;
    } else if (committedHash !== undefined && committedHash === hash) {
      this.metrics.dedupedWritesSkipped += 1;
      this.emitMetrics();
      return { queued: false, skippedDuplicate: true };
    }

    this.pendingSettings.set(key, { value, hash });
    this.emitMetrics();

    if (delayMs <= 0) {
      this.clearSettingsTimers();
      if (!this.settingsMicrotaskQueued) {
        this.settingsMicrotaskQueued = true;
        queueMicrotask(() => {
          this.settingsMicrotaskQueued = false;
          this.flushSettings(false);
        });
      }
      return { queued: true, skippedDuplicate: false };
    }

    if (this.settingsTimer) {
      clearTimeout(this.settingsTimer);
    }
    this.settingsTimer = setTimeout(() => {
      this.flushSettings(false);
    }, delayMs);

    if (maxWaitMs > delayMs && !this.settingsMaxTimer) {
      this.settingsMaxTimer = setTimeout(() => {
        this.flushSettings(false);
      }, maxWaitMs);
    }

    return { queued: true, skippedDuplicate: false };
  }

  enqueueSettingsBatch(
    entries: Record<string, unknown>,
    delayMs = 120,
    maxWaitMs = 850
  ): number {
    let queuedCount = 0;
    for (const [key, value] of Object.entries(entries)) {
      const res = this.enqueueSetting(key, value, delayMs, maxWaitMs);
      if (res.queued) queuedCount += 1;
    }
    return queuedCount;
  }

  enqueueGalleryMeta(
    entries: CoalescedGalleryMetaEntry[],
    delayMs = 140,
    maxWaitMs = 700
  ): number {
    if (!entries.length) return 0;
    let dirtyCount = 0;
    for (const entry of entries) {
      if (!entry.metaKey) continue;
      const existing = this.pendingMeta.get(entry.metaKey);
      if (existing) {
        this.metrics.coalescedWritesSaved += 1;
      }
      this.pendingMeta.set(entry.metaKey, mergeGalleryMetaEntry(existing, entry));
      dirtyCount += 1;
    }
    if (dirtyCount === 0) return 0;

    this.emitMetrics();

    if (delayMs <= 0) {
      this.flushGalleryMeta(false);
      return dirtyCount;
    }

    if (this.metaTimer) {
      clearTimeout(this.metaTimer);
    }
    this.metaTimer = setTimeout(() => {
      this.flushGalleryMeta(false);
    }, delayMs);

    if (maxWaitMs > delayMs && !this.metaMaxTimer) {
      this.metaMaxTimer = setTimeout(() => {
        this.flushGalleryMeta(false);
      }, maxWaitMs);
    }

    return dirtyCount;
  }

  flushSettings(keepalive = false): number {
    this.clearSettingsTimers();
    if (this.pendingSettings.size === 0) {
      this.emitMetrics();
      return 0;
    }

    const batch: Record<string, unknown> = {};
    let keyCount = 0;
    for (const [key, entry] of this.pendingSettings.entries()) {
      batch[key] = entry.value;
      this.committedSettingHashes.set(key, entry.hash);
      keyCount += 1;
    }
    this.pendingSettings.clear();

    if (keyCount > 1) {
      this.metrics.coalescedWritesSaved += keyCount - 1;
    }
    this.metrics.batchesFlushed += 1;
    this.metrics.lastSyncedAt = Date.now();
    this.emitMetrics();

    this.transport.commitSettings(batch, keepalive);
    return keyCount;
  }

  flushGalleryMeta(keepalive = false): number {
    this.clearMetaTimers();
    if (this.pendingMeta.size === 0) {
      this.emitMetrics();
      return 0;
    }

    const entries = Array.from(this.pendingMeta.values());
    this.pendingMeta.clear();
    if (entries.length > 1) {
      this.metrics.coalescedWritesSaved += entries.length - 1;
    }
    this.metrics.batchesFlushed += 1;
    this.metrics.lastSyncedAt = Date.now();
    this.emitMetrics();

    this.transport.commitGalleryMeta(entries, keepalive);
    return entries.length;
  }

  flushAll(keepalive = false): { settingsCount: number; metaCount: number } {
    return {
      settingsCount: this.flushSettings(keepalive),
      metaCount: this.flushGalleryMeta(keepalive),
    };
  }
}
