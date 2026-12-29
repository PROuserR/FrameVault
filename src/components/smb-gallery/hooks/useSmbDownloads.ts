'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback, useRef } from 'react';
import {
  buildUniqueFolderArchivePaths,
  shouldStoreArchiveEntry,
  type FolderGalleryItem,
} from '@/utils/gallery/folderGalleryLogic';
import {
  buildSmbFileDownloadUrl,
  type SmbRemoteFileRecord,
} from '@/utils/smb/smbGalleryLogic';
import { resolveFolderItemBlob } from '@/utils/gallery/folderThumbnailCache';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { normalizeFolderNodePath } from '@/utils/gallery/folderTreeLogic';
import {
  buildSmbFolderZipFilename,
  collectSmbFolderDownloadEntries,
  formatDownloadErrorMessage,
  resolveSmbMediaSharePath,
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from '@/utils/smb/smbDownloadLogic';
import type { BulkRenamePlan } from '@/utils/gallery/galleryToolsLogic';
import type { ReadyGalleryDownload } from '@/components/gallery/GalleryReadyDownloadBanner';

export interface SmbFolderDownloadProgress {
  folderPath: string;
  folderName: string;
  completed: number;
  total: number;
}

export interface UseSmbDownloadsArgs {
  actionTargets: FolderGalleryItem[];
  items: FolderGalleryItem[];
  otherFiles: SmbRemoteFileRecord[];
  isVirtualDemo: boolean;
  sessionId: string;
  share: string;
  isExportingZip: boolean;
  setIsExportingZip: React.Dispatch<React.SetStateAction<boolean>>;
  downloadingItemId: string | null;
  setDownloadingItemId: React.Dispatch<React.SetStateAction<string | null>>;
  folderDownloadProgress: SmbFolderDownloadProgress | null;
  setFolderDownloadProgress: React.Dispatch<React.SetStateAction<SmbFolderDownloadProgress | null>>;
  folderDownloadAbortRef: React.MutableRefObject<AbortController | null>;
  setDownloadError: React.Dispatch<React.SetStateAction<string | null>>;
  publishReadyDownload: (dl: ReadyGalleryDownload) => void;
  onNotify?: (msg: string) => void;
}

export function useSmbDownloads({
  actionTargets,
  items,
  otherFiles,
  isVirtualDemo,
  sessionId,
  share,
  isExportingZip,
  setIsExportingZip,
  downloadingItemId,
  setDownloadingItemId,
  folderDownloadProgress,
  setFolderDownloadProgress,
  folderDownloadAbortRef,
  setDownloadError,
  publishReadyDownload,
  onNotify,
}: UseSmbDownloadsArgs) {
  const handleExportSelectionZip = async (renamePlan?: BulkRenamePlan) => {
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
      let failedCount = 0;
      let lastError = '';

      for (let i = 0; i < actionTargets.length; i++) {
        const target = actionTargets[i];
        let blob: Blob | null = null;

        if (!isVirtualDemo && sessionId) {
          const shareRelPath = resolveSmbMediaSharePath({
            previewUrl: target.previewUrl,
            relativePath: target.relativePath,
            share,
          });
          if (shareRelPath) {
            const res = await fetch(buildSmbFileDownloadUrl(sessionId, shareRelPath));
            if (res.ok) {
              blob = await res.blob();
            } else {
              failedCount++;
              const errText = await res.text().catch(() => '');
              lastError = formatDownloadErrorMessage(
                res.status,
                errText,
                `Could not download ${target.filename}.`
              );
            }
          }
        } else {
          blob = await resolveFolderItemBlob(target.id, target.previewUrl);
          if (!blob) failedCount++;
        }

        if (!blob || blob.size === 0) continue;
        const entryPath = archivePaths[i] || archiveTargets[i].filename;
        zip.file(entryPath, blob, {
          compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
        });
        added++;
      }

      if (added === 0) {
        const msg = lastError || 'No readable file bytes could be downloaded from the SMB share.';
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const safeName = (share || 'smb_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
      const suffix = renameMap ? 'renamed' : 'smb_images';
      const zipFilename = sanitizeDownloadFilename(
        `${safeName}_${added}_${suffix}.zip`,
        'smb_export.zip'
      );
      publishReadyDownload({
        url,
        filename: zipFilename,
        isBlobUrl: true,
        detail:
          failedCount > 0
            ? `${added} file(s) ready · ${failedCount} skipped`
            : `${added} file(s) ready`,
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
  };

  const handleDownloadSingleItem = useCallback(
    async (target: FolderGalleryItem) => {
      if (!target || downloadingItemId) return;
      const safeName = sanitizeDownloadFilename(target.filename, 'media_file');
      setDownloadError(null);

      const MAX_FETCH_TO_BLOB_BYTES = 60 * 1024 * 1024;

      if (!isVirtualDemo && sessionId) {
        const shareRelPath = resolveSmbMediaSharePath({
          previewUrl: target.previewUrl,
          relativePath: target.relativePath,
          share,
        });
        if (!shareRelPath) {
          const msg = `Could not resolve a valid SMB path for ${safeName}.`;
          setDownloadError(msg);
          onNotify?.(msg);
          return;
        }
        const dlUrl = buildSmbFileDownloadUrl(sessionId, shareRelPath);

        if ((target.sizeBytes || 0) > MAX_FETCH_TO_BLOB_BYTES) {
          publishReadyDownload({
            url: dlUrl,
            filename: safeName,
            isBlobUrl: false,
            itemId: target.id,
            detail: 'Large file direct stream',
          });
          triggerBrowserFileDownload(dlUrl, safeName);
          onNotify?.(`Started downloading ${safeName}. If blocked, click Save.`);
          return;
        }

        setDownloadingItemId(target.id);
        try {
          const res = await fetch(dlUrl);
          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            const msg = formatDownloadErrorMessage(
              res.status,
              errText,
              `Failed to download ${safeName}.`
            );
            setDownloadError(msg);
            onNotify?.(msg);
            return;
          }
          const blob = await res.blob();
          if (!blob || blob.size === 0) {
            const msg = `${safeName} returned an empty file.`;
            setDownloadError(msg);
            onNotify?.(msg);
            return;
          }
          const blobUrl = URL.createObjectURL(blob);
          publishReadyDownload({
            url: blobUrl,
            filename: safeName,
            isBlobUrl: true,
            itemId: target.id,
            detail: formatBytesCompact(blob.size),
          });
          triggerBrowserFileDownload(blobUrl, safeName);
          onNotify?.(`Ready to save ${safeName}.`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : `Failed to download ${safeName}.`;
          setDownloadError(msg);
          onNotify?.(msg);
        } finally {
          setDownloadingItemId(null);
        }
        return;
      }

      if (!target.previewUrl) {
        const msg = 'No downloadable URL is available for this file.';
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      setDownloadingItemId(target.id);
      try {
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (blob && blob.size > 0) {
          const blobUrl = URL.createObjectURL(blob);
          publishReadyDownload({
            url: blobUrl,
            filename: safeName,
            isBlobUrl: true,
            itemId: target.id,
            detail: formatBytesCompact(blob.size),
          });
          triggerBrowserFileDownload(blobUrl, safeName);
          onNotify?.(`Ready to save ${safeName}.`);
        } else {
          publishReadyDownload({
            url: target.previewUrl,
            filename: safeName,
            isBlobUrl: false,
            itemId: target.id,
          });
          triggerBrowserFileDownload(target.previewUrl, safeName);
          onNotify?.(`Downloading ${safeName}. If blocked, click Save.`);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : `Failed to download ${safeName}.`;
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        setDownloadingItemId(null);
      }
    },
    [
      downloadingItemId,
      isVirtualDemo,
      sessionId,
      share,
      publishReadyDownload,
      onNotify,
      setDownloadError,
      setDownloadingItemId,
    ]
  );

  const downloadSingleItemRef = useRef(handleDownloadSingleItem);
  downloadSingleItemRef.current = handleDownloadSingleItem;
  const handleCardDownload = useCallback((it: FolderGalleryItem) => {
    void downloadSingleItemRef.current(it);
  }, []);

  const handleDownloadDemoOtherFile = useCallback(
    (file: SmbRemoteFileRecord) => {
      const safeName = sanitizeDownloadFilename(file.filename, 'file.txt');
      const note = `${file.filename}\nPath: ${file.relativePath}\nSize: ${file.sizeBytes} bytes\n`;
      const blob = new Blob([note], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      publishReadyDownload({
        url: blobUrl,
        filename: safeName,
        isBlobUrl: true,
        detail: 'Demo file metadata',
      });
      triggerBrowserFileDownload(blobUrl, safeName);
      onNotify?.(`Ready to save ${safeName}.`);
    },
    [publishReadyDownload, onNotify]
  );

  const handleCancelFolderDownload = useCallback(() => {
    folderDownloadAbortRef.current?.abort();
  }, [folderDownloadAbortRef]);

  const handleDownloadFolder = useCallback(
    async (folderPath: string, folderName: string, isTruncated = false) => {
      if (folderDownloadProgress) return;
      setDownloadError(null);
      const entries = collectSmbFolderDownloadEntries({
        folderPath,
        items,
        otherFiles,
      });

      if (entries.length === 0) {
        const msg = `No indexed files found inside "${folderName || share || 'this folder'}".`;
        setDownloadError(msg);
        onNotify?.(msg);
        return;
      }

      const abortController = new AbortController();
      folderDownloadAbortRef.current = abortController;
      const displayLabel = folderName || share || 'Share Root';
      setFolderDownloadProgress({
        folderPath: normalizeFolderNodePath(folderPath),
        folderName: displayLabel,
        completed: 0,
        total: entries.length,
      });

      try {
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();
        let added = 0;
        let failedCount = 0;
        let lastError = '';

        for (let i = 0; i < entries.length; i++) {
          if (abortController.signal.aborted) {
            onNotify?.(`Canceled downloading "${displayLabel}".`);
            return;
          }
          const entry = entries[i];
          let blob: Blob | null = null;

          if (entry.kind === 'media' && entry.mediaItem) {
            if (!isVirtualDemo && sessionId) {
              const shareRelPath = resolveSmbMediaSharePath({
                previewUrl: entry.mediaItem.previewUrl,
                relativePath: entry.relativePath,
                share,
              });
              if (shareRelPath) {
                const res = await fetch(buildSmbFileDownloadUrl(sessionId, shareRelPath), {
                  signal: abortController.signal,
                });
                if (res.ok) {
                  blob = await res.blob();
                } else {
                  failedCount++;
                  const errText = await res.text().catch(() => '');
                  lastError = formatDownloadErrorMessage(
                    res.status,
                    errText,
                    `Could not download ${entry.filename}.`
                  );
                }
              } else {
                failedCount++;
                lastError = `Missing valid SMB path for ${entry.filename}.`;
              }
            } else {
              blob = await resolveFolderItemBlob(entry.mediaItem.id, entry.mediaItem.previewUrl);
              if (!blob) failedCount++;
            }
          } else if (entry.kind === 'other' && entry.otherFile) {
            if (!isVirtualDemo && sessionId && entry.relativePath) {
              const res = await fetch(buildSmbFileDownloadUrl(sessionId, entry.relativePath), {
                signal: abortController.signal,
              });
              if (res.ok) {
                blob = await res.blob();
              } else {
                failedCount++;
                const errText = await res.text().catch(() => '');
                lastError = formatDownloadErrorMessage(
                  res.status,
                  errText,
                  `Could not download ${entry.filename}.`
                );
              }
            } else {
              const note = `${entry.otherFile.filename}\nPath: ${entry.otherFile.relativePath}\nSize: ${entry.otherFile.sizeBytes} bytes\n`;
              blob = new Blob([note], { type: 'text/plain;charset=utf-8' });
            }
          }

          if (blob && blob.size > 0) {
            zip.file(entry.archivePath, blob, {
              compression: shouldStoreArchiveEntry(entry.archivePath) ? 'STORE' : 'DEFLATE',
            });
            added++;
          }

          setFolderDownloadProgress({
            folderPath: normalizeFolderNodePath(folderPath),
            folderName: displayLabel,
            completed: i + 1,
            total: entries.length,
          });
        }

        if (abortController.signal.aborted) {
          onNotify?.(`Canceled downloading "${displayLabel}".`);
          return;
        }

        if (added === 0) {
          const msg = lastError || `No readable files could be downloaded from "${displayLabel}".`;
          setDownloadError(msg);
          onNotify?.(msg);
          return;
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const zipName = buildSmbFolderZipFilename(folderPath, share || 'smb_share', added);
        const url = URL.createObjectURL(zipBlob);
        const partialSuffix =
          isTruncated && !isVirtualDemo
            ? ' · partially indexed folder'
            : failedCount > 0
              ? ` · ${failedCount} skipped`
              : '';
        publishReadyDownload({
          url,
          filename: zipName,
          isBlobUrl: true,
          detail: `${added} file(s) from "${displayLabel}" (${formatBytesCompact(zipBlob.size)})${partialSuffix}`,
        });
        triggerBrowserFileDownload(url, zipName);

        const partialNote =
          isTruncated && !isVirtualDemo
            ? ' (folder was partially indexed—use "Load All in Folder" first for remaining files)'
            : '';
        onNotify?.(`Ready to save ${zipName} (${added} file(s)).${partialNote}`);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') {
          onNotify?.(`Canceled downloading "${displayLabel}".`);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Folder download failed.';
        setDownloadError(msg);
        onNotify?.(msg);
      } finally {
        folderDownloadAbortRef.current = null;
        setFolderDownloadProgress(null);
      }
    },
    [
      folderDownloadProgress,
      items,
      otherFiles,
      isVirtualDemo,
      sessionId,
      share,
      publishReadyDownload,
      onNotify,
      setDownloadError,
      setFolderDownloadProgress,
      folderDownloadAbortRef,
    ]
  );

  return {
    handleExportSelectionZip,
    handleDownloadSingleItem,
    handleCardDownload,
    handleDownloadDemoOtherFile,
    handleCancelFolderDownload,
    handleDownloadFolder,
  };
}
