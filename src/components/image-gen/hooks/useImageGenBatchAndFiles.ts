'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Manages ImageGenStudio file reading, global clipboard paste, batch img2img queue
 * execution, retry/clear actions, and ZIP export.
 */

import { useCallback, useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import {
  buildDefaultExtraReferenceRole,
  MAX_EXTRA_REFERENCE_IMAGES,
  type GeneratedImageArtifact,
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  type ReferenceImageSlot,
} from '@/utils/image-gen/localImageGenConfig';
import {
  inspectComfyWorkflow,
  type ComfyServerCapabilities,
  type QuickEditPreset,
} from '@/utils/image-gen/comfyWorkflowUtils';
import { generateImagesWithLocalBackend } from '@/utils/image-gen/localImageGenClient';
import type { ImageGenStyleIntensity } from '@/utils/image-gen/imageGenStyles';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import {
  appendBatchQueueItems,
  buildBatchItemRequestParams,
  buildBatchOutputFilename,
  clearCompletedBatchItems,
  MAX_BATCH_QUEUE_ITEMS,
  resetAllBatchItemsToPending,
  retryFailedBatchItems,
  runBatchImageProcessing,
  summarizeBatchQueue,
  type BatchQueueItem,
  type BatchResolutionMode,
} from '@/utils/image-gen/batchImageGenLogic';

interface UseImageGenBatchAndFilesParams {
  settings: ImageGenEndpointSettings;
  comfyCapabilities: ComfyServerCapabilities | null;
  isOnlineBackend: boolean;
  mode: ImageGenGenerationMode;
  setMode: Dispatch<SetStateAction<ImageGenGenerationMode>>;
  img2imgInputMode: 'single' | 'batch';
  setImg2imgInputMode: Dispatch<SetStateAction<'single' | 'batch'>>;
  setInitImageDataUrl: Dispatch<SetStateAction<string>>;
  extraReferences: ReferenceImageSlot[];
  setExtraReferences: Dispatch<SetStateAction<ReferenceImageSlot[]>>;
  batchQueue: BatchQueueItem[];
  setBatchQueue: Dispatch<SetStateAction<BatchQueueItem[]>>;
  batchResolutionMode: BatchResolutionMode;
  batchAbortRef: RefObject<AbortController | null>;
  isGenerating: boolean;
  isRunningBatch: boolean;
  setIsRunningBatch: Dispatch<SetStateAction<boolean>>;
  setBatchProgressText: Dispatch<SetStateAction<string>>;
  isExportingBatchZip: boolean;
  setIsExportingBatchZip: Dispatch<SetStateAction<boolean>>;
  prompt: string;
  compiledPrompt: string;
  negativePrompt: string;
  compiledNegativePrompt: string;
  selectedStyleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  activeQuickEditPreset: QuickEditPreset | null;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  seed: number;
  denoisingStrength: number;
  setGenError: Dispatch<SetStateAction<string | null>>;
  setHistory: Dispatch<SetStateAction<GeneratedImageArtifact[]>>;
  setSelectedArtifactId: Dispatch<SetStateAction<string | null>>;
  setShowComfyWorkflowEditor: Dispatch<SetStateAction<boolean>>;
  measureDataUrlDimensions: (dataUrl: string) => Promise<{ width?: number; height?: number }>;
  autoMatchImageDimensions: (dataUrl: string) => void;
  updateSettings: (next: ImageGenEndpointSettings) => void;
  onNotify?: (message: string) => void;
}

export function useImageGenBatchAndFiles(params: UseImageGenBatchAndFilesParams) {
  const {
    settings,
    comfyCapabilities,
    isOnlineBackend,
    mode,
    setMode,
    img2imgInputMode,
    setImg2imgInputMode,
    setInitImageDataUrl,
    extraReferences,
    setExtraReferences,
    batchQueue,
    setBatchQueue,
    batchResolutionMode,
    batchAbortRef,
    isGenerating,
    isRunningBatch,
    setIsRunningBatch,
    setBatchProgressText,
    isExportingBatchZip,
    setIsExportingBatchZip,
    prompt,
    compiledPrompt,
    negativePrompt,
    compiledNegativePrompt,
    selectedStyleIds,
    styleIntensity,
    activeQuickEditPreset,
    width,
    height,
    steps,
    cfgScale,
    sampler,
    scheduler,
    seed,
    denoisingStrength,
    setGenError,
    setHistory,
    setSelectedArtifactId,
    setShowComfyWorkflowEditor,
    measureDataUrlDimensions,
    autoMatchImageDimensions,
    updateSettings,
    onNotify,
  } = params;

  const readInitImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setGenError('Please upload an image file (PNG, JPG, WebP) for AI Edit.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setInitImageDataUrl(reader.result);
          setMode('img2img');
          setImg2imgInputMode('single');
          setGenError(null);
          autoMatchImageDimensions(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [autoMatchImageDimensions, setGenError, setImg2imgInputMode, setInitImageDataUrl, setMode]
  );

  const readBatchImageFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select one or more image files (PNG, JPG, WebP) to add to the Batch Queue.');
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, MAX_BATCH_QUEUE_ITEMS).map(
          (file) =>
            new Promise<{
              filename: string;
              sourceDataUrl: string;
              sourceWidth?: number;
              sourceHeight?: number;
            } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = async () => {
                if (typeof reader.result !== 'string') {
                  resolve(null);
                  return;
                }
                const dims = await measureDataUrlDimensions(reader.result);
                resolve({
                  filename: file.name,
                  sourceDataUrl: reader.result,
                  sourceWidth: dims.width,
                  sourceHeight: dims.height,
                });
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) {
        setGenError('Could not read any selected image files for batch processing.');
        return;
      }

      setMode('img2img');
      setImg2imgInputMode('batch');
      setGenError(null);
      setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
      onNotify?.(`Added ${valid.length} image${valid.length === 1 ? '' : 's'} to Batch Queue.`);
    },
    [measureDataUrlDimensions, onNotify, setBatchQueue, setGenError, setImg2imgInputMode, setMode]
  );

  const readExtraReferenceFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)
      );
      if (files.length === 0) {
        setGenError('Select image files (PNG, JPG, WebP) for Additional References.');
        return;
      }

      const remainingSlots = Math.max(0, MAX_EXTRA_REFERENCE_IMAGES - extraReferences.length);
      if (remainingSlots === 0) {
        setGenError(
          `Maximum ${MAX_EXTRA_REFERENCE_IMAGES} additional references allowed (Images 2–5). Remove one to add another.`
        );
        return;
      }

      const loaded = await Promise.all(
        files.slice(0, remainingSlots).map(
          (file) =>
            new Promise<{ filename: string; dataUrl: string } | null>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  resolve({ filename: file.name, dataUrl: reader.result });
                } else {
                  resolve(null);
                }
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(file);
            })
        )
      );

      const valid = loaded.filter((item): item is NonNullable<typeof item> => item !== null);
      if (valid.length === 0) return;

      setGenError(null);
      setExtraReferences((prev) => {
        const next = [...prev];
        const existingKeys = new Set(
          prev.map((r) => `${r.dataUrl.length}::${r.dataUrl.slice(0, 96)}`)
        );
        for (const item of valid) {
          if (next.length >= MAX_EXTRA_REFERENCE_IMAGES) break;
          const sig = `${item.dataUrl.length}::${item.dataUrl.slice(0, 96)}`;
          if (existingKeys.has(sig)) continue;
          existingKeys.add(sig);
          next.push({
            id: `xref-${Date.now()}-${next.length}-${Math.random().toString(36).slice(2, 6)}`,
            label: buildDefaultExtraReferenceRole(next.length),
            dataUrl: item.dataUrl,
            filename: item.filename,
          });
        }
        return next;
      });

      onNotify?.(
        `Added ${valid.length} swap reference image${valid.length === 1 ? '' : 's'} (Image ${
          extraReferences.length + 2
        }${valid.length > 1 ? `–${Math.min(5, extraReferences.length + 1 + valid.length)}` : ''}).`
      );
    },
    [extraReferences.length, onNotify, setExtraReferences, setGenError]
  );

  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length === 0) return;

      e.preventDefault();
      if (mode === 'img2img' && img2imgInputMode === 'batch') {
        void readBatchImageFiles(imageFiles);
      } else if (imageFiles.length > 1) {
        void readBatchImageFiles(imageFiles);
      } else {
        readInitImageFile(imageFiles[0]);
        onNotify?.('Pasted image from clipboard into AI Edit');
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [readInitImageFile, readBatchImageFiles, mode, img2imgInputMode, onNotify]);

  const handlePasteFromClipboardButton = async () => {
    if (!navigator.clipboard?.read) {
      onNotify?.('Press Ctrl+V (or Cmd+V) to paste an image directly.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const pastedFiles: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          pastedFiles.push(
            new File([blob], `pasted-${Date.now()}-${pastedFiles.length + 1}.png`, {
              type: imgType,
            })
          );
        }
      }
      if (pastedFiles.length > 0) {
        if (mode === 'img2img' && img2imgInputMode === 'batch') {
          await readBatchImageFiles(pastedFiles);
        } else {
          readInitImageFile(pastedFiles[0]);
          onNotify?.('Pasted image from clipboard into AI Edit');
        }
        return;
      }
      setGenError('No image found in clipboard. Copy an image first or press Ctrl+V.');
    } catch {
      onNotify?.('Press Ctrl+V (or Cmd+V) anywhere here to paste an image.');
    }
  };

  const handleWorkflowFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const check = inspectComfyWorkflow(text);
      updateSettings({
        ...settings,
        comfyPipeline: 'custom-json',
        comfyWorkflowTemplate: text,
      });
      setShowComfyWorkflowEditor(true);
      if (check.valid) {
        onNotify?.(`Loaded "${file.name}" (${check.nodeCount} nodes auto-bound to UI)`);
      } else {
        setGenError(check.error || 'Could not parse workflow JSON.');
      }
    };
    reader.readAsText(file);
  };

  const batchSummary = summarizeBatchQueue(batchQueue);

  const handleStartBatchProcess = async () => {
    if (isGenerating || isRunningBatch) return;
    if (!prompt.trim()) {
      setGenError('Enter an edit prompt (e.g. click "Remove Watermark") before running the batch.');
      return;
    }
    if (batchQueue.length === 0) {
      setGenError('Add two or more images or choose a folder to run Batch Image Processing.');
      return;
    }

    const hasPendingOrError = batchQueue.some(
      (item) => item.status === 'pending' || item.status === 'error'
    );
    const itemsToProcess = hasPendingOrError
      ? batchQueue
      : resetAllBatchItemsToPending(batchQueue);

    if (!hasPendingOrError) {
      setBatchQueue(itemsToProcess);
    }

    setGenError(null);
    setIsRunningBatch(true);
    setBatchProgressText('Starting batch processing...');

    const controller = new AbortController();
    batchAbortRef.current = controller;

    const effectivePrompt = compiledPrompt || prompt.trim();
    const effectiveNegative = compiledNegativePrompt || negativePrompt.trim();

    try {
      const result = await runBatchImageProcessing({
        items: itemsToProcess,
        signal: controller.signal,
        onStatus: setBatchProgressText,
        onUpdateItems: (updater) => setBatchQueue((prev) => updater(prev)),
        onItemSuccess: (artifact) => {
          setHistory((prev) => [artifact, ...prev]);
          setSelectedArtifactId(artifact.id);
        },
        processItem: async (item, itemIndex, signal) => {
          const resolvedSourceDataUrl = item.sourceDataUrl.startsWith('data:')
            ? item.sourceDataUrl
            : await ensureImageDataUrlInBrowser(item.sourceDataUrl, 4096);
          const resolvedExtraRefs =
            extraReferences.length > 0
              ? await Promise.all(
                  extraReferences.map(async (ref) => ({
                    ...ref,
                    dataUrl: ref.dataUrl.startsWith('data:')
                      ? ref.dataUrl
                      : await ensureImageDataUrlInBrowser(ref.dataUrl, 4096),
                  }))
                )
              : undefined;
          const reqParams = buildBatchItemRequestParams({
            item: { ...item, sourceDataUrl: resolvedSourceDataUrl },
            prompt: effectivePrompt,
            negativePrompt: effectiveNegative,
            fallbackWidth: width,
            fallbackHeight: height,
            batchResolutionMode,
            steps,
            cfgScale,
            sampler,
            scheduler,
            baseSeed: seed,
            itemIndex,
            denoisingStrength,
            isOnlineBackend,
            geminiImageSize: settings.geminiImageSize,
            extraReferences: resolvedExtraRefs,
          });

          const outputs = await generateImagesWithLocalBackend(settings, reqParams, {
            signal,
            comfyCapabilities,
          });
          if (!outputs[0]) {
            throw new Error(`No image returned for ${item.filename}`);
          }
          return {
            ...outputs[0],
            rawPrompt: prompt.trim(),
            appliedStyleIds: selectedStyleIds.length > 0 ? [...selectedStyleIds] : undefined,
            appliedStyleIntensity: selectedStyleIds.length > 0 ? styleIntensity : undefined,
          };
        },
      });

      if (result.cancelled) {
        setGenError(
          `Batch paused after ${result.processedCount} processed image${result.processedCount === 1 ? '' : 's'}.`
        );
      } else if (result.failedCount > 0) {
        onNotify?.(
          `Batch finished: ${result.processedCount} processed, ${result.failedCount} failed (click Retry Failed)`
        );
      } else {
        onNotify?.(
          `Batch complete: ${result.processedCount} image${result.processedCount === 1 ? '' : 's'} processed`
        );
      }
    } catch (err: any) {
      setGenError(err?.message || 'Batch image processing failed.');
    } finally {
      batchAbortRef.current = null;
      setIsRunningBatch(false);
      setBatchProgressText('');
    }
  };

  const handleCancelBatch = () => {
    batchAbortRef.current?.abort();
  };

  const handleRetryFailedBatch = () => {
    setBatchQueue((prev) => retryFailedBatchItems(prev));
    setGenError(null);
  };

  const handleClearCompletedBatch = () => {
    setBatchQueue((prev) => clearCompletedBatchItems(prev));
  };

  const handleExportBatchZip = async () => {
    const doneItems = batchQueue.filter((item) => item.status === 'done' && item.outputArtifact);
    if (doneItems.length === 0 || isExportingBatchZip) return;
    setIsExportingBatchZip(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (let i = 0; i < doneItems.length; i++) {
        const entry = doneItems[i];
        const artifact = entry.outputArtifact!;
        const resp = await fetch(artifact.dataUrl);
        const blob = await resp.blob();
        const filename = buildBatchOutputFilename(
          entry.filename,
          i,
          activeQuickEditPreset?.label || 'batch'
        );
        zip.file(filename, blob);
      }
      const archiveBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(archiveBlob, `batch-processed-${doneItems.length}.zip`);
      onNotify?.(`Exported ${doneItems.length} batch-processed PNGs as ZIP`);
    } catch {
      setGenError('Failed to package batch outputs into ZIP.');
    } finally {
      setIsExportingBatchZip(false);
    }
  };

  return {
    batchSummary,
    readInitImageFile,
    readBatchImageFiles,
    readExtraReferenceFiles,
    handlePasteFromClipboardButton,
    handleWorkflowFileUpload,
    handleStartBatchProcess,
    handleCancelBatch,
    handleRetryFailedBatch,
    handleClearCompletedBatch,
    handleExportBatchZip,
  };
}
