'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type ImageGenEndpointSettings,
  type ImageGenGenerationMode,
  isOnlineImageGenBackend,
  mapDimensionsToGeminiAspectRatio,
} from '@/utils/image-gen/localImageGenConfig';
import { computeMatchedAspectDimensions } from '@/utils/image-gen/comfyWorkflowUtils';
import { discoverImageGenModels } from '@/utils/image-gen/localImageGenClient';
import { ensureImageDataUrlInBrowser } from '@/utils/assistant/customLlmClient';
import { resolveSeededPreviewUrl } from '@/utils/gallery/folderGalleryLogic';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  appendBatchQueueItems,
  type BatchQueueItem,
  MAX_BATCH_QUEUE_ITEMS,
} from '@/utils/image-gen/batchImageGenLogic';
import type { ImageGenUiMode } from '@/utils/image-gen/imageGenUxLogic';
import { persistDataUrlAsStudioAsset } from '@/utils/core/workspaceSqliteClient';

interface UseImageGenSeededInputsOptions {
  settings: ImageGenEndpointSettings;
  setOnlineConfigured: (configured: boolean | null) => void;
  setUiMode: (mode: ImageGenUiMode) => void;
  seededInitImage: ScrapedImage | null;
  onClearSeededInit?: () => void;
  seededBatchImages: ScrapedImage[];
  onClearSeededBatch?: () => void;
  setMode: (mode: ImageGenGenerationMode) => void;
  setImg2imgInputMode: (mode: 'single' | 'batch') => void;
  setInitImageDataUrl: (url: string) => void;
  setSourceNaturalSize: (size: { width: number; height: number }) => void;
  setWidth: (w: number) => void;
  setHeight: (h: number) => void;
  setMatchedInputLabel: (label: string) => void;
  setBatchQueue: React.Dispatch<React.SetStateAction<BatchQueueItem[]>>;
  setGenError: (msg: string | null) => void;
  onNotify?: (message: string) => void;
}

export function useImageGenSeededInputs({
  settings,
  setOnlineConfigured,
  setUiMode,
  seededInitImage,
  onClearSeededInit,
  seededBatchImages,
  onClearSeededBatch,
  setMode,
  setImg2imgInputMode,
  setInitImageDataUrl,
  setSourceNaturalSize,
  setWidth,
  setHeight,
  setMatchedInputLabel,
  setBatchQueue,
  setGenError,
  onNotify,
}: UseImageGenSeededInputsOptions) {
  const persistedAssetCacheRef = useRef<Map<string, string>>(new Map());
  const persistedAssetPendingRef = useRef<Set<string>>(new Set());
  const [sessionPersistVersion, setSessionPersistVersion] = useState(0);

  const onClearSeededInitRef = useRef(onClearSeededInit);
  useEffect(() => {
    onClearSeededInitRef.current = onClearSeededInit;
  }, [onClearSeededInit]);

  const onClearSeededBatchRef = useRef(onClearSeededBatch);
  useEffect(() => {
    onClearSeededBatchRef.current = onClearSeededBatch;
  }, [onClearSeededBatch]);

  const resolvePersistableUrl = useCallback(
    (rawUrl: string | undefined, filename: string, idHint?: string): string => {
      if (!rawUrl || typeof rawUrl !== 'string') return '';
      const trimmed = rawUrl.trim();
      if (!trimmed || trimmed.startsWith('blob:')) return '';
      if (!trimmed.startsWith('data:')) return trimmed;
      if (trimmed.length <= 28_000) return trimmed;
      const cacheKey = `${trimmed.length}:${trimmed.slice(0, 48)}:${trimmed.slice(-32)}`;
      const cached = persistedAssetCacheRef.current.get(cacheKey);
      if (cached) return cached;

      if (!persistedAssetPendingRef.current.has(cacheKey)) {
        persistedAssetPendingRef.current.add(cacheKey);
        void persistDataUrlAsStudioAsset('imagegen', trimmed, filename, idHint)
          .then((meta) => {
            persistedAssetPendingRef.current.delete(cacheKey);
            if (meta?.url) {
              persistedAssetCacheRef.current.set(cacheKey, meta.url);
              setSessionPersistVersion((v) => v + 1);
            }
          })
          .catch(() => {
            persistedAssetPendingRef.current.delete(cacheKey);
          });
      }
      return '';
    },
    []
  );

  const measureDataUrlDimensions = useCallback(
    (dataUrl: string): Promise<{ width?: number; height?: number }> => {
      if (!dataUrl || typeof window === 'undefined') {
        return Promise.resolve({});
      }
      return new Promise((resolve) => {
        const img = new window.Image();
        img.onload = () => {
          resolve({
            width: img.naturalWidth > 0 ? img.naturalWidth : undefined,
            height: img.naturalHeight > 0 ? img.naturalHeight : undefined,
          });
        };
        img.onerror = () => resolve({});
        img.src = dataUrl;
      });
    },
    []
  );

  const autoMatchImageDimensions = useCallback(
    (dataUrl: string) => {
      if (!dataUrl || typeof window === 'undefined') return;
      const img = new window.Image();
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const natW = img.naturalWidth;
          const natH = img.naturalHeight;
          setSourceNaturalSize({ width: natW, height: natH });
          const matched = computeMatchedAspectDimensions(natW, natH);
          setWidth(matched.width);
          setHeight(matched.height);
          const ratioLabel = mapDimensionsToGeminiAspectRatio(natW, natH);
          setMatchedInputLabel(`${natW}×${natH} (${ratioLabel})`);
        }
      };
      img.src = dataUrl;
    },
    [setSourceNaturalSize, setWidth, setHeight, setMatchedInputLabel]
  );

  useEffect(() => {
    if (!isOnlineImageGenBackend(settings.backend)) return;
    let cancelled = false;
    void discoverImageGenModels(settings).then((res) => {
      if (cancelled) return;
      setOnlineConfigured(res.ok);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.backend]);

  useEffect(() => {
    if (!seededInitImage) return;
    let cancelled = false;
    const rawUrl = seededInitImage.fullUrl || seededInitImage.thumbnailUrl || '';
    const resolvedUrl = resolveSeededPreviewUrl(rawUrl, seededInitImage.galleryUrl);
    if (!resolvedUrl) {
      onClearSeededInitRef.current?.();
      return;
    }

    setMode('img2img');
    setImg2imgInputMode('single');
    setGenError(null);

    void (async () => {
      try {
        const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
        if (cancelled) return;
        setInitImageDataUrl(dataUrl);
        autoMatchImageDimensions(dataUrl);
        onNotify?.(`Loaded "${seededInitImage.filename || 'reference image'}" into AI Edit.`);
      } catch {
        if (!cancelled) {
          setGenError('Could not load selected reference image for AI Edit.');
        }
      } finally {
        if (!cancelled) {
          onClearSeededInitRef.current?.();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    seededInitImage,
    onNotify,
    autoMatchImageDimensions,
    setMode,
    setImg2imgInputMode,
    setGenError,
    setInitImageDataUrl,
  ]);

  useEffect(() => {
    if (!seededBatchImages || seededBatchImages.length === 0) return;
    let cancelled = false;
    setMode('img2img');
    setImg2imgInputMode('batch');
    setUiMode('pro');
    setGenError(null);

    void (async () => {
      const candidates = seededBatchImages.slice(0, MAX_BATCH_QUEUE_ITEMS);
      const settled = await Promise.allSettled(
        candidates.map(async (item, index) => {
          const rawUrl = item.fullUrl || item.thumbnailUrl || '';
          const resolvedUrl = resolveSeededPreviewUrl(rawUrl, item.galleryUrl);
          if (!resolvedUrl) return null;
          const dataUrl = await ensureImageDataUrlInBrowser(resolvedUrl, 4096);
          const dims = await measureDataUrlDimensions(dataUrl);
          return {
            filename: item.filename || `image-${index + 1}.png`,
            sourceDataUrl: dataUrl,
            sourceWidth: dims.width ?? item.width,
            sourceHeight: dims.height ?? item.height,
          };
        })
      );

      if (cancelled) return;
      const valid = settled
        .map((r) => (r.status === 'fulfilled' ? r.value : null))
        .filter((v): v is NonNullable<typeof v> => v !== null);

      if (valid.length > 0) {
        setBatchQueue((prev) => appendBatchQueueItems(prev, valid, MAX_BATCH_QUEUE_ITEMS));
        onNotify?.(`Loaded ${valid.length} image(s) into Batch Edit Queue.`);
      } else {
        setGenError('Could not load any of the selected images into the Batch Queue.');
      }
      onClearSeededBatchRef.current?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [
    seededBatchImages,
    measureDataUrlDimensions,
    onNotify,
    setMode,
    setImg2imgInputMode,
    setUiMode,
    setGenError,
    setBatchQueue,
  ]);

  return {
    sessionPersistVersion,
    resolvePersistableUrl,
    measureDataUrlDimensions,
    autoMatchImageDimensions,
  };
}
