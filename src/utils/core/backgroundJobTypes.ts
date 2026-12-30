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
