/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type BackgroundJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type BackgroundJobKind =
  | 'batch-image-process'
  | 'gallery-batch-export'
  | 'workspace-task'
  | 'ai-image-gen'
  | 'ai-workflow-run'
  | 'gif-encode';

export interface BackgroundJobProcessedItemSummary {
  index: number;
  filename: string;
  status: 'done' | 'error';
  width?: number;
  height?: number;
  format?: string;
  sizeBytes?: number;
  error?: string;
}

export interface BackgroundJobResultSummary {
  total: number;
  succeeded: number;
  failed: number;
  downloadUrl?: string;
  downloadFilename?: string;
  downloadSizeBytes?: number;
  items?: BackgroundJobProcessedItemSummary[];
  resultData?: Record<string, unknown>;
}

export interface BackgroundJobSnapshot {
  id: string;
  kind: BackgroundJobKind;
  title: string;
  status: BackgroundJobStatus;
  progress: number;
  completedItems: number;
  totalItems: number;
  currentItem: string;
  message: string;
  error: string | null;
  result: BackgroundJobResultSummary | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export type BackgroundJobEventType =
  | 'snapshot'
  | 'progress'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'heartbeat';

export interface BackgroundJobEvent {
  type: BackgroundJobEventType;
  job: BackgroundJobSnapshot;
  timestamp: number;
}

export function isTerminalJobStatus(status: BackgroundJobStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

export type JobCenterFilter = 'all' | 'active' | 'completed' | 'issues';

export interface WorkloadLaneSnapshot {
  lane: string;
  active: number;
  queued: number;
  maxConcurrent: number;
  maxQueued: number;
  completed: number;
  rejected: number;
  description: string;
}

export interface JobsTelemetryPayload {
  jobs: BackgroundJobSnapshot[];
  stats: {
    total: number;
    running: number;
    queued: number;
  };
  workload?: {
    lanes: Record<string, WorkloadLaneSnapshot>;
    memoryMb: {
      rss: number;
      heapUsed: number;
      heapTotal: number;
      external: number;
      arrayBuffers: number;
    };
  };
  workers?: {
    playwrightPool?: {
      browsers: number;
      activeContexts: number;
      maxBrowsers: number;
      maxContextsPerBrowser: number;
    };
    pythonWorker?: {
      ready: boolean;
      busy: boolean;
      pid: number | null;
      queuedRequests?: number;
      completedRequests?: number;
      idleTimeoutMs: number;
    };
  };
}

export interface ClientPipelineStatusItem {
  id: 'capture-archive' | 'capture-direct-save' | 'capture-nested-crawl' | 'capture-link-queue';
  label: string;
  subtitle: string;
  status: 'running' | 'paused' | 'completed' | 'cancelled' | 'error';
  progress: number;
  completedItems: number;
  totalItems: number;
  canPause?: boolean;
  canResume?: boolean;
  canCancel?: boolean;
  onPause?: () => void;
  onResume?: () => void;
  onCancel?: () => void;
  onDismiss?: () => void;
}

