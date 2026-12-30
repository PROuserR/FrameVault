'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildUniqueFolderArchivePaths,
  shouldStoreArchiveEntry,
  type FolderGalleryItem,
} from '@/utils/gallery/folderGalleryLogic';
import { resolveFolderItemBlob } from '@/utils/gallery/folderThumbnailCache';
import {
  setGalleryItemRating,
  setGalleryItemStarred,
  setGalleryItemTags,
  setGalleryItemsStarredBatch,
} from '@/utils/gallery/galleryMetadataStore';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
} from '@/utils/assistant/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from '@/utils/assistant/customLlmClient';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';
import type { ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';
import type { BulkRenamePlan } from '@/utils/gallery/galleryToolsLogic';
import {
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '@/utils/smb/smbDownloadLogic';

interface UseFolderGalleryMediaActionsParams {
  items: FolderGalleryItem[];
  setItems: React.Dispatch<React.SetStateAction<FolderGalleryItem[]>>;
  itemsRef: React.MutableRefObject<FolderGalleryItem[]>;
  folderName: string;
  actionTargets: FolderGalleryItem[];
  onNotify?: (msg: string) => void;
}

export function useFolderGalleryMediaActions({
  items,
  setItems,
  itemsRef,
  folderName,
  actionTargets,
  onNotify,
}: UseFolderGalleryMediaActionsParams) {
  const [downloadingItemId, setDownloadingItemId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<ReadyGalleryDownload | null>(null);
  const readyDownloadBlobUrlRef = useRef<string | null>(null);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const [onlyHumanFaces, setOnlyHumanFaces] = useState<boolean>(false);
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<{
    isScanning: boolean;
    scanned: number;
    total: number;
    error: string | null;
  }>({ isScanning: false, scanned: 0, total: 0, error: null });
  const faceScanAbortRef = useRef<AbortController | null>(null);

  const abortFaceScanAndReset = useCallback(() => {
    faceScanAbortRef.current?.abort();
    setOnlyHumanFaces(false);
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
  }, []);

  useEffect(() => {
    return () => {
      faceScanAbortRef.current?.abort();
      faceScanAbortRef.current = null;
    };
  }, []);

  const handleToggleStar = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;
      const nextStarred = !target.starred;
      setGalleryItemStarred('local', target, nextStarred);
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, starred: nextStarred } : item))
      );
    },
    [itemsRef, setItems]
  );

  const handleSetRating = useCallback(
    (id: string, rating: number) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;
      const safeRating = Math.max(0, Math.min(5, Math.round(rating)));
      setGalleryItemRating('local', target, safeRating);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, rating: safeRating > 0 ? safeRating : undefined } : item
        )
      );
    },
    [itemsRef, setItems]
  );

  const handleSetTags = useCallback(
    (id: string, tags: string[]) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;
      setGalleryItemTags('local', target, tags);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, tags: tags.length > 0 ? tags : undefined } : item
        )
      );
    },
    [itemsRef, setItems]
  );

  const handleRotateItem = useCallback(
    (id: string) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 } : item
        )
      );
    },
    [setItems]
  );

  const handleMediaMetadata = useCallback(
    (id: string, meta: { durationSec: number; width: number; height: number }) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextDur = meta.durationSec > 0 ? meta.durationSec : item.durationSec;
          const nextW = meta.width > 0 ? meta.width : item.width;
          const nextH = meta.height > 0 ? meta.height : item.height;
          if (nextDur === item.durationSec && nextW === item.width && nextH === item.height) {
            return item;
          }
          return { ...item, durationSec: nextDur, width: nextW, height: nextH };
        })
      );
    },
    [setItems]
  );

  const handleBatchRotateSelected = useCallback(() => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    setItems((prev) =>
      prev.map((it) =>
        targetSet.has(it.id) ? { ...it, rotationDeg: (it.rotationDeg + 90) % 360 } : it
      )
    );
    onNotify?.(`Rotated ${actionTargets.length} image(s) by 90°.`);
  }, [actionTargets, onNotify, setItems]);

  const handleBatchStarSelected = useCallback(() => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    const allStarred = actionTargets.every((it) => it.starred);
    const nextStarred = !allStarred;
    setGalleryItemsStarredBatch('local', actionTargets, nextStarred);
    setItems((prev) =>
      prev.map((it) => (targetSet.has(it.id) ? { ...it, starred: nextStarred } : it))
    );
    onNotify?.(
      allStarred
        ? `Removed star from ${actionTargets.length} image(s).`
        : `Starred ${actionTargets.length} image(s).`
    );
  }, [actionTargets, onNotify, setItems]);

  const publishReadyDownload = useCallback((next: ReadyGalleryDownload) => {
    if (readyDownloadBlobUrlRef.current && readyDownloadBlobUrlRef.current !== next.url) {
      try {
        URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
      } catch {
        // ignore
      }
      readyDownloadBlobUrlRef.current = null;
    }
    if (next.isBlobUrl) {
      readyDownloadBlobUrlRef.current = next.url;
    }
    setReadyDownload(next);
  }, []);

  const dismissReadyDownload = useCallback(() => {
    if (readyDownloadBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
      } catch {
        // ignore
      }
      readyDownloadBlobUrlRef.current = null;
    }
    setReadyDownload(null);
  }, []);

  useEffect(() => {
    return () => {
      faceScanAbortRef.current?.abort();
      if (readyDownloadBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(readyDownloadBlobUrlRef.current);
        } catch {
          // ignore
        }
        readyDownloadBlobUrlRef.current = null;
      }
    };
  }, []);

  const handleDownloadSingleItem = useCallback(
    async (target: FolderGalleryItem) => {
      if (!target || downloadingItemId) return;
      const safeName = sanitizeDownloadFilename(target.filename, 'media_file');
      setDownloadingItemId(target.id);
      setDownloadError(null);
      try {
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (!blob || blob.size === 0) {
          throw new Error(`Could not read bytes for ${target.filename}.`);
        }
        const url = URL.createObjectURL(blob);
        publishReadyDownload({
          url,
          filename: safeName,
          isBlobUrl: true,
          itemId: target.id,
          detail: formatBytesCompact(blob.size),
        });
        triggerBrowserFileDownload(url, safeName);
        onNotify?.(`Ready to save ${safeName}.`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : `Could not download ${target.filename}.`;
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        setDownloadingItemId(null);
      }
    },
    [downloadingItemId, publishReadyDownload, onNotify]
  );

  const downloadSingleItemRef = useRef(handleDownloadSingleItem);
  downloadSingleItemRef.current = handleDownloadSingleItem;
  const handleCardDownload = useCallback((it: FolderGalleryItem) => {
    void downloadSingleItemRef.current(it);
  }, []);

  const handleExportSelectionZip = useCallback(
    async (renamePlan?: BulkRenamePlan) => {
      if (actionTargets.length === 0 || isExportingZip) return;
      setIsExportingZip(true);
      setDownloadError(null);
      const renameMap = renamePlan
        ? new Map(renamePlan.entries.map((entry) => [entry.id, entry.nextFilename]))
        : null;
      try {
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();
        const archiveTargets = renameMap
          ? actionTargets.map((t) => ({
              ...t,
              filename: renameMap.get(t.id) || t.filename,
            }))
          : actionTargets;
        const archivePaths = buildUniqueFolderArchivePaths(archiveTargets);
        let added = 0;

        for (let i = 0; i < actionTargets.length; i++) {
          const target = actionTargets[i];
          const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
          if (!blob || blob.size === 0) continue;
          const entryPath = archivePaths[i] || archiveTargets[i].filename;
          zip.file(entryPath, blob, {
            compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
          });
          added++;
        }

        if (added === 0) {
          const msg = 'No readable image bytes found to package into a .ZIP archive.';
          setDownloadError(msg);
          onNotify?.(msg);
          return;
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const safeName = (folderName || 'folder_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
        const suffix = renameMap ? 'renamed' : 'images';
        const zipFilename = sanitizeDownloadFilename(
          `${safeName}_${added}_${suffix}.zip`,
          'folder_export.zip'
        );
        publishReadyDownload({
          url,
          filename: zipFilename,
          isBlobUrl: true,
          detail: `${added} file(s) ready`,
        });
        triggerBrowserFileDownload(url, zipFilename);
        onNotify?.(`Ready to save ${zipFilename} (${added} file(s)).`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'ZIP export failed.';
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        setIsExportingZip(false);
      }
    },
    [actionTargets, folderName, isExportingZip, onNotify, publishReadyDownload]
  );

  const handleApplyBulkRename = useCallback(
    (plan: BulkRenamePlan) => {
      const changes = new Map(
        plan.entries
          .filter((entry) => entry.changed)
          .map((entry) => [entry.id, entry.nextFilename])
      );
      if (changes.size === 0) return;
      setItems((prev) =>
        prev.map((item) => {
          const nextName = changes.get(item.id);
          if (!nextName) return item;
          const parts = item.relativePath.split('/');
          parts[parts.length - 1] = nextName;
          return {
            ...item,
            filename: nextName,
            relativePath: parts.join('/'),
          };
        })
      );
      onNotify?.(`Renamed ${changes.size} file(s) in the gallery view.`);
    },
    [onNotify, setItems]
  );

  const handleScanHumanFaces = useCallback(async () => {
    if (faceScanStatus.isScanning) {
      faceScanAbortRef.current?.abort();
      faceScanAbortRef.current = null;
      setFaceScanStatus((prev) => ({ ...prev, isScanning: false }));
      return;
    }

    const targets = items.filter((it) => !faceScanMap[it.id] || Boolean(faceScanMap[it.id].error));
    if (targets.length === 0) {
      setOnlyHumanFaces((prev) => !prev);
      return;
    }

    faceScanAbortRef.current?.abort();
    const controller = new AbortController();
    faceScanAbortRef.current = controller;

    const customLlm = loadCustomLlmSettings();
    const accumulated: Record<string, FaceScanResult> = { ...faceScanMap };
    setFaceScanStatus({ isScanning: true, scanned: 0, total: targets.length, error: null });

    let scannedSoFar = 0;
    const BATCH_SIZE = 6;

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        if (controller.signal.aborted) break;
        const chunk = targets.slice(i, i + BATCH_SIZE);

        if (usesCustomEndpointLlm(customLlm.provider)) {
          for (const item of chunk) {
            if (controller.signal.aborted) break;
            try {
              const dataUrl = await ensureImageDataUrlInBrowser(
                item.thumbnailUrl || item.previewUrl,
                512
              );
              const verdict = await scanHumanFaceWithCustomLlm(customLlm, {
                id: item.id,
                imageDataUrl: dataUrl,
                signal: controller.signal,
              });
              accumulated[item.id] = {
                hasHumanFace: verdict.hasHumanFace,
                faceCount: verdict.faceCount,
                confidence: verdict.confidence,
                subjectSummary: verdict.subjectSummary,
                error: verdict.error,
              };
            } catch (err: unknown) {
              accumulated[item.id] = {
                hasHumanFace: false,
                faceCount: 0,
                confidence: 0,
                subjectSummary: '',
                error: err instanceof Error ? err.message : 'LLM face scan failed',
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        } else {
          const payloadImages = await Promise.all(
            chunk.map(async (item) => {
              let previewDataUrl: string | undefined;
              try {
                previewDataUrl = await ensureImageDataUrlInBrowser(
                  item.thumbnailUrl || item.previewUrl,
                  512
                );
              } catch {
                previewDataUrl = undefined;
              }
              return {
                id: item.id,
                url: item.previewUrl,
                thumbnailUrl: item.thumbnailUrl,
                filename: item.filename,
                previewDataUrl,
              };
            })
          );

          const { ok, data, error } = await fetchApiJson('/api/ai/human-face-filter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ images: payloadImages }),
            signal: controller.signal,
          });

          if (controller.signal.aborted) break;
          if (!ok || !data || !Array.isArray(data.results)) {
            throw new Error(data?.error || error || 'AI face detection failed.');
          }
          for (const row of data.results as Array<FaceScanResult & { id: string }>) {
            if (row && typeof row.id === 'string') {
              accumulated[row.id] = {
                hasHumanFace: Boolean(row.hasHumanFace),
                faceCount: Number(row.faceCount || 0),
                confidence: Number(row.confidence || 0),
                subjectSummary: String(row.subjectSummary || ''),
                error: row.error,
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        }

        scannedSoFar += chunk.length;
        setFaceScanStatus({
          isScanning: true,
          scanned: Math.min(scannedSoFar, targets.length),
          total: targets.length,
          error: null,
        });
      }

      if (controller.signal.aborted) return;

      const matched = items.filter((it) => {
        const scan = accumulated[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length;
      setFaceScanStatus({
        isScanning: false,
        scanned: targets.length,
        total: targets.length,
        error: null,
      });
      if (matched > 0) {
        setOnlyHumanFaces(true);
      }
      onNotify?.(`AI person scan complete: ${matched} photo(s) with human faces.`);
    } catch (err: unknown) {
      if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'AI face detection failed.';
      setFaceScanStatus({
        isScanning: false,
        scanned: scannedSoFar,
        total: targets.length,
        error: msg,
      });
      onNotify?.(msg);
    } finally {
      if (faceScanAbortRef.current === controller) {
        faceScanAbortRef.current = null;
      }
    }
  }, [faceScanMap, faceScanStatus.isScanning, items, onNotify]);

  return {
    downloadingItemId,
    downloadError,
    setDownloadError,
    readyDownload,
    dismissReadyDownload,
    isExportingZip,
    onlyHumanFaces,
    setOnlyHumanFaces,
    faceScanMap,
    setFaceScanMap,
    faceScanStatus,
    abortFaceScanAndReset,
    handleToggleStar,
    handleSetRating,
    handleSetTags,
    handleRotateItem,
    handleMediaMetadata,
    handleBatchRotateSelected,
    handleBatchStarSelected,
    handleCardDownload,
    handleExportSelectionZip,
    handleApplyBulkRename,
    handleScanHumanFaces,
  };
}
