/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import { buildCompressedArchive, type ArchiveEntry } from './archiveBuilder';
import { sanitizeDownloadFilename } from './fetchHelpers';
import {
  decodeInputBase64Image,
  fetchPublicImageBuffer,
  ImageProcessError,
  parseProcessRequestOptions,
  processImageBuffer,
} from './imageProcessService';
import { getSqliteStore } from './sqliteDb';
import { generateImagesWithGeminiOnline } from './geminiOnlineService';
import { executeWorkflowOnServer, type RunWorkflowRequestInput } from './aiWorkflowService';
import {
  createAnimatedGifFromBuffers,
  MAX_GIF_INPUT_FRAMES,
  parseGifRequestOptions,
  resolveGifInputFrameBuffers,
} from './gifService';
import {
  composeStyledNegativePrompt,
  composeStyledPrompt,
} from '@/utils/image-gen/imageGenStyles';
import {
  GeminiAspectRatio,
  GeminiImageSize,
  mapDimensionsToGeminiAspectRatio,
} from '@/utils/image-gen/localImageGenConfig';
import { FAMOUS_ASPECT_PRESETS } from '@/utils/image-gen/famousAspectPresets';
import {
  normalizeIntensity,
  normalizeStyleIdsList,
} from '@/utils/image-gen/promptArchitectLogic';
import type { AiWorkflowConsistencyMode } from '@/utils/image-gen/aiWorkflowPlanner';
import {
  isTerminalJobStatus,
  type BackgroundJobEvent,
  type BackgroundJobEventType,
  type BackgroundJobKind,
  type BackgroundJobProcessedItemSummary,
  type BackgroundJobResultSummary,
  type BackgroundJobSnapshot,
} from '@/utils/core/backgroundJobTypes';

export class JobQueueError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'JobQueueError';
    this.status = status;
  }
}

export interface JobDownloadArtifact {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

export interface JobExecutionContext {
  jobId: string;
  signal: AbortSignal;
  updateProgress: (patch: {
    progress?: number;
    completedItems?: number;
    totalItems?: number;
    currentItem?: string;
    message?: string;
  }) => void;
  setArtifact: (artifact: JobDownloadArtifact) => void;
}

export type JobHandler = (
  payload: Record<string, unknown>,
  ctx: JobExecutionContext
) => Promise<BackgroundJobResultSummary>;

interface InternalJobRecord {
  snapshot: BackgroundJobSnapshot;
  payload: Record<string, unknown>;
  artifact: JobDownloadArtifact | null;
  controller: AbortController;
  listeners: Set<(event: BackgroundJobEvent) => void>;
}

const VALID_JOB_KINDS = new Set<BackgroundJobKind>([
  'batch-image-process',
  'gallery-batch-export',
  'workspace-task',
  'ai-image-gen',
  'ai-workflow-run',
  'gif-encode',
]);

async function executeBatchImageJob(
  payload: Record<string, unknown>,
  ctx: JobExecutionContext
): Promise<BackgroundJobResultSummary> {
  const rawImages = Array.isArray(payload.images) ? payload.images : [];
  if (rawImages.length === 0 || rawImages.length > 20) {
    throw new JobQueueError('Expected "images" array with 1 to 20 items.', 400);
  }

  const baseOptions = parseProcessRequestOptions({
    ...payload,
    detectFaces: false,
  });
  const wantZip = String(payload.responseType || 'zip').toLowerCase() === 'zip';
  const total = rawImages.length;

  ctx.updateProgress({
    totalItems: total,
    completedItems: 0,
    progress: 0,
    message: `Starting batch processing for ${total} image${total === 1 ? '' : 's'}…`,
  });

  const items: BackgroundJobProcessedItemSummary[] = [];
  const archiveEntries: ArchiveEntry[] = [];

  for (let i = 0; i < total; i++) {
    if (ctx.signal.aborted) {
      throw new JobQueueError('Job was cancelled.', 499);
    }

    const raw = rawImages[i];
    const entry = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const rawName =
      (entry && typeof entry.filename === 'string' && entry.filename) ||
      `image_${String(i + 1).padStart(3, '0')}`;
    const cleanStem = sanitizeDownloadFilename(rawName).replace(/\.[a-z0-9]{2,5}$/i, '') || `image_${i + 1}`;

    ctx.updateProgress({
      currentItem: rawName,
      message: `Processing ${rawName} (${i + 1}/${total})…`,
    });

    try {
      if (!entry) {
        throw new ImageProcessError('Image entry must be an object.', 400);
      }

      let buf: Buffer;
      if (typeof entry.imageBase64 === 'string' && entry.imageBase64.trim()) {
        buf = decodeInputBase64Image(entry.imageBase64);
      } else if (typeof entry.galleryFileId === 'string' && entry.galleryFileId.trim()) {
        const stored = getSqliteStore().getGalleryFolderFileBinary(entry.galleryFileId.trim());
        if (!stored) {
          throw new ImageProcessError('Cached gallery image binary was not found.', 404);
        }
        buf = Buffer.from(stored.bytes);
      } else if (typeof entry.imageUrl === 'string' && entry.imageUrl.trim()) {
        buf = await fetchPublicImageBuffer(entry.imageUrl);
      } else if (typeof entry.url === 'string' && entry.url.trim()) {
        buf = await fetchPublicImageBuffer(entry.url);
      } else {
        throw new ImageProcessError('Missing imageBase64, galleryFileId, or imageUrl.', 400);
      }

      const itemOptions =
        entry.options && typeof entry.options === 'object'
          ? parseProcessRequestOptions({ ...payload, ...(entry.options as Record<string, unknown>) })
          : baseOptions;

      const out = await processImageBuffer(buf, itemOptions);
      const ext = out.format === 'jpeg' ? 'jpg' : out.format;
      const outFilename = `${String(i + 1).padStart(3, '0')}_${cleanStem}.${ext}`;

      if (wantZip) {
        archiveEntries.push({
          path: outFilename,
          data: out.buffer,
        });
      }

      items.push({
        index: i,
        filename: outFilename,
        status: 'done',
        width: out.width,
        height: out.height,
        format: out.format,
        sizeBytes: out.sizeBytes,
      });
    } catch (err: unknown) {
      items.push({
        index: i,
        filename: cleanStem,
        status: 'error',
        error: err instanceof Error ? err.message : 'Processing failed.',
      });
    }

    const completed = i + 1;
    const progress = wantZip
      ? Math.min(92, Math.round((completed / total) * 90))
      : Math.round((completed / total) * 100);
    ctx.updateProgress({
      completedItems: completed,
      totalItems: total,
      progress,
      currentItem: rawName,
      message: `Processed ${completed}/${total} image${total === 1 ? '' : 's'}…`,
    });
  }

  if (ctx.signal.aborted) {
    throw new JobQueueError('Job was cancelled.', 499);
  }

  const succeeded = items.filter((item) => item.status === 'done').length;
  const failed = items.length - succeeded;

  if (wantZip && archiveEntries.length > 0) {
    ctx.updateProgress({
      progress: 96,
      currentItem: 'framevault_processed_batch.zip',
      message: `Packaging ${archiveEntries.length} file${archiveEntries.length === 1 ? '' : 's'} into ZIP archive…`,
    });
    const built = await buildCompressedArchive(archiveEntries, 'zip');
    const filename =
      typeof payload.archiveName === 'string' && payload.archiveName.trim()
        ? sanitizeDownloadFilename(payload.archiveName.trim()).replace(/\.zip$/i, '') + '.zip'
        : 'framevault_batch_export.zip';
    ctx.setArtifact({
      buffer: built.buffer,
      mimeType: 'application/zip',
      filename,
    });
    return {
      total,
      succeeded,
      failed,
      downloadUrl: `/api/jobs/${encodeURIComponent(ctx.jobId)}?download=1`,
      downloadFilename: filename,
      downloadSizeBytes: built.buffer.byteLength,
      items,
    };
  }

  if (succeeded === 0) {
    throw new JobQueueError('All batch items failed to process.', 422);
  }

  return {
    total,
    succeeded,
    failed,
    items,
  };
}

async function executeAiImageGenJob(
  payload: Record<string, unknown>,
  ctx: JobExecutionContext
): Promise<BackgroundJobResultSummary> {
  const rawPrompt = typeof payload.prompt === 'string' ? payload.prompt : '';
  if (!rawPrompt.trim()) {
    throw new JobQueueError('Expected non-empty "prompt" for ai-image-gen job.', 400);
  }

  const model = typeof payload.model === 'string' ? payload.model : undefined;
  const mode = payload.mode === 'img2img' ? 'img2img' : 'txt2img';
  const rawNegativePrompt = typeof payload.negativePrompt === 'string' ? payload.negativePrompt : '';
  const styleIds = normalizeStyleIdsList(payload.styleIds);
  const styleIntensity = normalizeIntensity(payload.styleIntensity, 'balanced');
  const prompt =
    styleIds.length > 0 && rawPrompt.trim()
      ? composeStyledPrompt(rawPrompt, styleIds, styleIntensity)
      : rawPrompt;
  const negativePrompt =
    styleIds.length > 0
      ? composeStyledNegativePrompt(rawNegativePrompt, styleIds)
      : rawNegativePrompt;

  const famousPreset =
    typeof payload.famousAspectPresetId === 'string'
      ? FAMOUS_ASPECT_PRESETS.find((p) => p.id === (payload.famousAspectPresetId as string).trim())
      : undefined;
  const width = Number(payload.width || famousPreset?.genWidth || 1024);
  const height = Number(payload.height || famousPreset?.genHeight || 1024);
  const aspectRatio = (
    typeof payload.aspectRatio === 'string' &&
    ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(payload.aspectRatio)
      ? payload.aspectRatio
      : mapDimensionsToGeminiAspectRatio(width, height)
  ) as GeminiAspectRatio;
  const imageSize = (
    payload.imageSize === '2K' || payload.imageSize === '4K' ? payload.imageSize : '1K'
  ) as GeminiImageSize;
  const batchCount = Math.max(1, Math.min(4, Math.round(Number(payload.batchCount || 1) || 1)));

  const img2imgSubMode =
    payload.img2imgSubMode === 'inpaint' || payload.img2imgSubMode === 'outpaint'
      ? payload.img2imgSubMode
      : undefined;
  const initImageDataUrl =
    typeof payload.initImageDataUrl === 'string' ? payload.initImageDataUrl : undefined;
  const maskDataUrl =
    typeof payload.maskDataUrl === 'string' ? payload.maskDataUrl : undefined;
  const inpaintInvertMask = Boolean(payload.inpaintInvertMask);
  const rawPad = payload.outpaintPadding;
  const outpaintPadding =
    rawPad && typeof rawPad === 'object'
      ? {
          top: Number((rawPad as Record<string, unknown>).top) || 0,
          bottom: Number((rawPad as Record<string, unknown>).bottom) || 0,
          left: Number((rawPad as Record<string, unknown>).left) || 0,
          right: Number((rawPad as Record<string, unknown>).right) || 0,
        }
      : undefined;
  const extraReferences = Array.isArray(payload.extraReferences)
    ? payload.extraReferences
        .filter(
          (ref): ref is { label?: unknown; dataUrl: string } =>
            Boolean(ref) &&
            typeof ref === 'object' &&
            typeof (ref as { dataUrl?: unknown }).dataUrl === 'string' &&
            Boolean((ref as { dataUrl: string }).dataUrl.trim())
        )
        .slice(0, 4)
        .map((ref) => ({
          label: typeof ref.label === 'string' ? ref.label.trim().slice(0, 48) : undefined,
          dataUrl: String(ref.dataUrl),
        }))
    : undefined;

  ctx.updateProgress({
    totalItems: batchCount,
    completedItems: 0,
    progress: 12,
    currentItem: model || 'gemini-image',
    message: `Generating ${batchCount} image${batchCount === 1 ? '' : 's'}…`,
  });

  const generated = await generateImagesWithGeminiOnline({
    model,
    mode,
    img2imgSubMode,
    prompt,
    negativePrompt,
    aspectRatio,
    imageSize,
    batchCount,
    initImageDataUrl,
    maskDataUrl,
    inpaintInvertMask,
    outpaintPadding,
    extraReferences,
    signal: ctx.signal,
  });

  if (ctx.signal.aborted) {
    throw new JobQueueError('Job was cancelled.', 499);
  }

  const jsonBuffer = Buffer.from(JSON.stringify(generated), 'utf8');
  const filename = 'framevault_ai_generation.json';
  ctx.setArtifact({
    buffer: jsonBuffer,
    mimeType: 'application/json',
    filename,
  });

  const count = generated.images.length;
  return {
    total: batchCount,
    succeeded: count,
    failed: Math.max(0, batchCount - count),
    downloadUrl: `/api/jobs/${encodeURIComponent(ctx.jobId)}?download=1`,
    downloadFilename: filename,
    downloadSizeBytes: jsonBuffer.byteLength,
    resultData: generated as unknown as Record<string, unknown>,
  };
}

async function executeAiWorkflowJob(
  payload: Record<string, unknown>,
  ctx: JobExecutionContext
): Promise<BackgroundJobResultSummary> {
  const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
  if (!prompt) {
    throw new JobQueueError('Expected non-empty "prompt" for ai-workflow-run job.', 400);
  }

  const consistencyMode: AiWorkflowConsistencyMode | undefined =
    payload.consistencyMode === 'prompt-only' ||
    payload.consistencyMode === 'reference-edit' ||
    payload.consistencyMode === 'chain-first-output'
      ? payload.consistencyMode
      : undefined;

  const responseType: 'json' | 'zip' = payload.responseType === 'zip' ? 'zip' : 'json';
  const input: RunWorkflowRequestInput = {
    prompt,
    consistencyMode,
    referenceImageDataUrl:
      typeof payload.referenceImageDataUrl === 'string' ? payload.referenceImageDataUrl : undefined,
    useLlm: payload.useLlm !== false,
    llmModel: typeof payload.llmModel === 'string' ? payload.llmModel : undefined,
    model: typeof payload.model === 'string' ? payload.model : undefined,
    imageSize: payload.imageSize === '2K' || payload.imageSize === '4K' ? payload.imageSize : '1K',
    maxRunImages: typeof payload.maxRunImages === 'number' ? payload.maxRunImages : undefined,
    responseType,
    signal: ctx.signal,
    onItemProgress({ completed, total, currentItem }) {
      const pct = total > 0 ? Math.min(94, Math.round((completed / total) * 90)) : 50;
      ctx.updateProgress({
        totalItems: total,
        completedItems: completed,
        progress: pct,
        currentItem,
        message: `Workflow stage ${Math.min(completed + 1, total)}/${total}: ${currentItem}`,
      });
    },
  };

  ctx.updateProgress({
    totalItems: 1,
    completedItems: 0,
    progress: 5,
    currentItem: 'Planning workflow stages',
    message: 'Planning AI workflow stages…',
  });

  const executed = await executeWorkflowOnServer(input);
  if (ctx.signal.aborted) {
    throw new JobQueueError('Job was cancelled.', 499);
  }

  const succeeded = executed.summary.done;
  const total = executed.summary.total;
  const failed = executed.summary.error;

  if (responseType === 'zip' && executed.zipBuffer) {
    const filename = 'framevault_workflow_gallery.zip';
    ctx.setArtifact({
      buffer: executed.zipBuffer,
      mimeType: 'application/zip',
      filename,
    });
    return {
      total,
      succeeded,
      failed,
      downloadUrl: `/api/jobs/${encodeURIComponent(ctx.jobId)}?download=1`,
      downloadFilename: filename,
      downloadSizeBytes: executed.zipBuffer.byteLength,
      resultData: {
        action: 'run',
        plan: executed.plan,
        items: executed.items,
        summary: executed.summary,
      },
    };
  }

  const jsonBuffer = Buffer.from(
    JSON.stringify({
      action: 'run',
      plan: executed.plan,
      items: executed.items,
      summary: executed.summary,
    }),
    'utf8'
  );
  const filename = 'framevault_workflow_result.json';
  ctx.setArtifact({
    buffer: jsonBuffer,
    mimeType: 'application/json',
    filename,
  });

  return {
    total,
    succeeded,
    failed,
    downloadUrl: `/api/jobs/${encodeURIComponent(ctx.jobId)}?download=1`,
    downloadFilename: filename,
    downloadSizeBytes: jsonBuffer.byteLength,
    resultData: {
      action: 'run',
      plan: executed.plan,
      items: executed.items,
      summary: executed.summary,
    },
  };
}

async function executeGifEncodeJob(
  payload: Record<string, unknown>,
  ctx: JobExecutionContext
): Promise<BackgroundJobResultSummary> {
  const frames = Array.isArray(payload.frames) ? payload.frames : [];
  if (frames.length === 0 || frames.length > MAX_GIF_INPUT_FRAMES) {
    throw new JobQueueError(
      `GIF job requires a "frames" array with 1 to ${MAX_GIF_INPUT_FRAMES} items.`,
      400
    );
  }

  ctx.updateProgress({
    totalItems: frames.length,
    completedItems: 0,
    progress: 5,
    currentItem: 'Decoding frames',
    message: `Preparing ${frames.length} GIF frame${frames.length === 1 ? '' : 's'}…`,
  });

  const frameBuffers = await resolveGifInputFrameBuffers(frames);
  const options = parseGifRequestOptions(payload);
  const gifResult = await createAnimatedGifFromBuffers(frameBuffers, options, {
    signal: ctx.signal,
    onEncodeProgress(completedFrames, totalFrames) {
      const pct = totalFrames > 0 ? Math.min(98, Math.round((completedFrames / totalFrames) * 95)) : 50;
      ctx.updateProgress({
        totalItems: totalFrames,
        completedItems: completedFrames,
        progress: pct,
        currentItem: `Frame ${completedFrames}/${totalFrames}`,
        message: `Encoding animated GIF (${completedFrames}/${totalFrames})…`,
      });
    },
  });

  const filename =
    typeof payload.filename === 'string' && payload.filename.trim()
      ? sanitizeDownloadFilename(payload.filename.trim()).replace(/\.gif$/i, '') + '.gif'
      : 'framevault_animated.gif';

  ctx.setArtifact({
    buffer: gifResult.buffer,
    mimeType: 'image/gif',
    filename,
  });

  return {
    total: gifResult.sequenceStepCount,
    succeeded: gifResult.sequenceStepCount,
    failed: 0,
    downloadUrl: `/api/jobs/${encodeURIComponent(ctx.jobId)}?download=1`,
    downloadFilename: filename,
    downloadSizeBytes: gifResult.sizeBytes,
    resultData: {
      width: gifResult.width,
      height: gifResult.height,
      inputFrameCount: gifResult.inputFrameCount,
      sequenceStepCount: gifResult.sequenceStepCount,
      durationMs: gifResult.durationMs,
      sizeBytes: gifResult.sizeBytes,
      mimeType: gifResult.mimeType,
    },
  };
}

export interface BackgroundJobQueue {
  enqueue: (input: {
    kind: BackgroundJobKind;
    title?: string;
    payload?: Record<string, unknown>;
  }) => BackgroundJobSnapshot;
  getJob: (id: string) => BackgroundJobSnapshot | null;
  getJobArtifact: (id: string) => JobDownloadArtifact | null;
  listJobs: () => BackgroundJobSnapshot[];
  cancelJob: (id: string) => BackgroundJobSnapshot | null;
  cancelAllJobs: () => BackgroundJobSnapshot[];
  clearTerminalJobs: () => number;
  subscribe: (id: string, listener: (event: BackgroundJobEvent) => void) => (() => void) | null;
  getStats: () => { total: number; running: number; queued: number };
}

export function createBackgroundJobQueue(options?: {
  maxConcurrent?: number;
  maxHistory?: number;
  handlers?: Partial<Record<BackgroundJobKind, JobHandler>>;
}): BackgroundJobQueue {
  const maxConcurrent = Math.max(1, options?.maxConcurrent ?? 2);
  const maxHistory = Math.max(5, options?.maxHistory ?? 40);

  const handlers: Record<BackgroundJobKind, JobHandler> = {
    'batch-image-process': executeBatchImageJob,
    'gallery-batch-export': executeBatchImageJob,
    'ai-image-gen': executeAiImageGenJob,
    'ai-workflow-run': executeAiWorkflowJob,
    'gif-encode': executeGifEncodeJob,
    'workspace-task': async (payload, ctx) => {
      const steps = Math.max(1, Math.min(20, Number(payload.steps || 3) || 3));
      const delayMs = Math.max(0, Math.min(2000, Number(payload.stepDelayMs ?? 10) || 0));
      ctx.updateProgress({
        totalItems: steps,
        completedItems: 0,
        progress: 0,
        message: 'Starting workspace task…',
      });
      for (let i = 0; i < steps; i++) {
        if (ctx.signal.aborted) {
          throw new JobQueueError('Job was cancelled.', 499);
        }
        if (delayMs > 0) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, delayMs);
            ctx.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }
        if (ctx.signal.aborted) {
          throw new JobQueueError('Job was cancelled.', 499);
        }
        const completed = i + 1;
        ctx.updateProgress({
          completedItems: completed,
          totalItems: steps,
          progress: Math.round((completed / steps) * 100),
          currentItem: `Step ${completed}/${steps}`,
          message: `Completed step ${completed} of ${steps}`,
        });
      }
      return {
        total: steps,
        succeeded: steps,
        failed: 0,
      };
    },
    ...(options?.handlers || {}),
  };

  const jobs = new Map<string, InternalJobRecord>();
  const pendingQueue: string[] = [];
  let activeCount = 0;

  function cloneSnapshot(snapshot: BackgroundJobSnapshot): BackgroundJobSnapshot {
    return {
      ...snapshot,
      result: snapshot.result
        ? {
            ...snapshot.result,
            ...(snapshot.result.items ? { items: [...snapshot.result.items] } : {}),
            ...(snapshot.result.resultData ? { resultData: { ...snapshot.result.resultData } } : {}),
          }
        : null,
    };
  }

  function emit(record: InternalJobRecord, type: BackgroundJobEventType) {
    const event: BackgroundJobEvent = {
      type,
      job: cloneSnapshot(record.snapshot),
      timestamp: Date.now(),
    };
    for (const listener of record.listeners) {
      try {
        listener(event);
      } catch {
        // Listener failure must never crash queue dispatch
      }
    }
  }

  function pruneOldHistory() {
    if (jobs.size <= maxHistory) return;
    const removable = Array.from(jobs.values())
      .filter((r) => isTerminalJobStatus(r.snapshot.status) && r.listeners.size === 0)
      .sort((a, b) => a.snapshot.createdAt - b.snapshot.createdAt);
    while (jobs.size > maxHistory && removable.length > 0) {
      const oldest = removable.shift();
      if (oldest) jobs.delete(oldest.snapshot.id);
    }
  }

  async function runRecord(record: InternalJobRecord) {
    if (record.controller.signal.aborted || record.snapshot.status === 'cancelled') {
      return;
    }

    activeCount += 1;
    record.snapshot.status = 'running';
    record.snapshot.startedAt = Date.now();
    record.snapshot.message = 'Running background task…';
    emit(record, 'progress');

    const ctx: JobExecutionContext = {
      jobId: record.snapshot.id,
      signal: record.controller.signal,
      updateProgress(patch) {
        if (record.snapshot.status === 'cancelled') return;
        if (typeof patch.totalItems === 'number') {
          record.snapshot.totalItems = Math.max(0, Math.round(patch.totalItems));
        }
        if (typeof patch.completedItems === 'number') {
          record.snapshot.completedItems = Math.max(0, Math.round(patch.completedItems));
        }
        if (typeof patch.progress === 'number' && Number.isFinite(patch.progress)) {
          record.snapshot.progress = Math.max(0, Math.min(100, Math.round(patch.progress)));
        }
        if (typeof patch.currentItem === 'string') {
          record.snapshot.currentItem = patch.currentItem.slice(0, 180);
        }
        if (typeof patch.message === 'string') {
          record.snapshot.message = patch.message.slice(0, 260);
        }
        emit(record, 'progress');
      },
      setArtifact(artifact) {
        record.artifact = artifact;
      },
    };

    const getStatus = () => record.snapshot.status as string;
    const isCancelledNow = () =>
      record.controller.signal.aborted || getStatus() === 'cancelled';

    try {
      const handler = handlers[record.snapshot.kind];
      const result = await handler(record.payload, ctx);

      if (isCancelledNow()) {
        if (getStatus() !== 'cancelled') {
          record.snapshot.status = 'cancelled';
          record.snapshot.finishedAt = Date.now();
          record.snapshot.message = 'Job cancelled.';
          emit(record, 'cancelled');
        }
      } else {
        record.snapshot.status = 'completed';
        record.snapshot.progress = 100;
        record.snapshot.completedItems = Math.max(
          record.snapshot.completedItems,
          record.snapshot.totalItems
        );
        record.snapshot.finishedAt = Date.now();
        record.snapshot.result = result;
        record.snapshot.message = `Completed (${result.succeeded}/${result.total} succeeded).`;
        emit(record, 'completed');
      }
    } catch (err: unknown) {
      if (isCancelledNow()) {
        if (getStatus() !== 'cancelled') {
          record.snapshot.status = 'cancelled';
          record.snapshot.finishedAt = Date.now();
          record.snapshot.message = 'Job cancelled.';
          emit(record, 'cancelled');
        }
      } else {
        const message = err instanceof Error ? err.message : 'Background job failed.';
        record.snapshot.status = 'failed';
        record.snapshot.error = message;
        record.snapshot.message = message;
        record.snapshot.finishedAt = Date.now();
        emit(record, 'failed');
      }
    } finally {
      activeCount = Math.max(0, activeCount - 1);
      pruneOldHistory();
      pumpQueue();
    }
  }

  function pumpQueue() {
    while (activeCount < maxConcurrent && pendingQueue.length > 0) {
      const nextId = pendingQueue.shift();
      if (!nextId) continue;
      const rec = jobs.get(nextId);
      if (!rec || rec.snapshot.status !== 'queued') continue;
      void runRecord(rec);
    }
  }

  return {
    enqueue({ kind, title, payload = {} }) {
      if (!VALID_JOB_KINDS.has(kind)) {
        throw new JobQueueError('Unsupported background job kind.', 400);
      }

      if (kind === 'batch-image-process' || kind === 'gallery-batch-export') {
        const imgs = (payload as { images?: unknown }).images;
        if (!Array.isArray(imgs) || imgs.length === 0 || imgs.length > 20) {
          throw new JobQueueError(
            'Batch image jobs require an "images" array of 1 to 20 items.',
            400
          );
        }
      } else if (kind === 'ai-image-gen' || kind === 'ai-workflow-run') {
        const p = (payload as { prompt?: unknown }).prompt;
        if (typeof p !== 'string' || !p.trim()) {
          throw new JobQueueError('AI generation jobs require a non-empty "prompt".', 400);
        }
      } else if (kind === 'gif-encode') {
        const frames = (payload as { frames?: unknown }).frames;
        if (!Array.isArray(frames) || frames.length === 0 || frames.length > MAX_GIF_INPUT_FRAMES) {
          throw new JobQueueError(
            `GIF encoding jobs require a "frames" array of 1 to ${MAX_GIF_INPUT_FRAMES} items.`,
            400
          );
        }
      }

      const id = `job_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
      const totalItems =
        kind === 'workspace-task'
          ? Math.max(1, Math.min(20, Number(payload.steps || 3) || 3))
          : kind === 'gif-encode'
            ? Array.isArray(payload.frames)
              ? payload.frames.length
              : 1
            : kind === 'ai-image-gen'
              ? Math.max(1, Math.min(4, Number(payload.batchCount || 1) || 1))
              : kind === 'ai-workflow-run'
                ? Math.max(1, Math.min(24, Number(payload.maxRunImages || 8) || 8))
                : Array.isArray(payload.images)
                  ? payload.images.length
                  : 1;

      const defaultTitle =
        kind === 'gallery-batch-export'
          ? `Gallery Batch Export (${totalItems})`
          : kind === 'batch-image-process'
            ? `Batch Image Process (${totalItems})`
            : kind === 'ai-image-gen'
              ? `AI Image Generation (${totalItems})`
              : kind === 'ai-workflow-run'
                ? 'AI Gallery Workflow'
                : kind === 'gif-encode'
                  ? `Animated GIF Encode (${totalItems} frames)`
                  : 'Workspace Task';

      const cleanTitle =
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 120)
          : defaultTitle;

      const record: InternalJobRecord = {
        snapshot: {
          id,
          kind,
          title: cleanTitle,
          status: 'queued',
          progress: 0,
          completedItems: 0,
          totalItems,
          currentItem: '',
          message: 'Queued for background execution…',
          error: null,
          result: null,
          createdAt: Date.now(),
          startedAt: null,
          finishedAt: null,
        },
        payload,
        artifact: null,
        controller: new AbortController(),
        listeners: new Set(),
      };

      jobs.set(id, record);
      pendingQueue.push(id);
      pruneOldHistory();
      pumpQueue();
      return cloneSnapshot(record.snapshot);
    },

    getJob(id) {
      const rec = jobs.get(String(id || '').trim());
      return rec ? cloneSnapshot(rec.snapshot) : null;
    },

    getJobArtifact(id) {
      const rec = jobs.get(String(id || '').trim());
      if (!rec || !rec.artifact) return null;
      return rec.artifact;
    },

    listJobs() {
      return Array.from(jobs.values())
        .map((r) => cloneSnapshot(r.snapshot))
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    cancelJob(id) {
      const rec = jobs.get(String(id || '').trim());
      if (!rec) return null;
      if (isTerminalJobStatus(rec.snapshot.status)) {
        return cloneSnapshot(rec.snapshot);
      }
      rec.snapshot.status = 'cancelled';
      rec.snapshot.finishedAt = Date.now();
      rec.snapshot.message = 'Job cancelled by user.';
      rec.controller.abort();
      emit(rec, 'cancelled');
      return cloneSnapshot(rec.snapshot);
    },

    cancelAllJobs() {
      const cancelled: BackgroundJobSnapshot[] = [];
      pendingQueue.length = 0;
      for (const rec of jobs.values()) {
        if (!isTerminalJobStatus(rec.snapshot.status)) {
          rec.snapshot.status = 'cancelled';
          rec.snapshot.finishedAt = Date.now();
          rec.snapshot.message = 'Job cancelled by user.';
          rec.controller.abort();
          emit(rec, 'cancelled');
          cancelled.push(cloneSnapshot(rec.snapshot));
        }
      }
      return cancelled;
    },

    clearTerminalJobs() {
      let removed = 0;
      for (const [id, rec] of jobs.entries()) {
        if (isTerminalJobStatus(rec.snapshot.status)) {
          jobs.delete(id);
          removed += 1;
        }
      }
      return removed;
    },

    subscribe(id, listener) {
      const rec = jobs.get(String(id || '').trim());
      if (!rec) return null;
      rec.listeners.add(listener);
      return () => {
        rec.listeners.delete(listener);
      };
    },

    getStats() {
      let running = 0;
      let queued = 0;
      for (const rec of jobs.values()) {
        if (rec.snapshot.status === 'running') running += 1;
        else if (rec.snapshot.status === 'queued') queued += 1;
      }
      return {
        total: jobs.size,
        running,
        queued,
      };
    },
  };
}

const globalForJobQueue = globalThis as typeof globalThis & {
  __frameVaultJobQueue?: BackgroundJobQueue;
};

export function getBackgroundJobQueue(): BackgroundJobQueue {
  if (!globalForJobQueue.__frameVaultJobQueue) {
    globalForJobQueue.__frameVaultJobQueue = createBackgroundJobQueue({
      maxConcurrent: 2,
      maxHistory: 40,
    });
  }
  return globalForJobQueue.__frameVaultJobQueue;
}
