'use client';

import {
  useState,
  useRef,
  useCallback,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  ArchiveFormat,
  triggerTextDownload,
} from '@/utils/scraper/downloader';
import type {
  ArchiveDownloadProgress,
  ResumableArchiveState,
} from '@/utils/scraper/archiveDownloader';
import type {
  DownloadItemInput,
  ProgressiveDownloadProgress,
} from '@/utils/scraper/progressiveDownloader';
import {
  buildChecksumManifestFilename,
  computeSha256Hex,
  formatArchiveSidecarSha256Text,
  formatSha256SumsText,
  type ChecksumEntry,
} from '@/utils/core/checksumUtils';
import type { ArchiveChecksumMeta } from '@/components/scraper/ChecksumVerifierModal';
import type { BatchExportPreset } from '@/utils/editor/batchExportPresets';
import { buildOutputFilename } from '@/utils/editor/imageTransformLogic';
import {
  clearPausedArchiveStorage,
  clearPausedDirectSaveStorage,
  PAUSED_ARCHIVE_STORAGE_KEY,
  PAUSED_DIRECT_STORAGE_KEY,
  readPausedArchiveFromStorage,
  readPausedDirectSaveFromStorage,
  writePausedArchiveToStorage,
  writePausedDirectSaveToStorage,
} from '@/utils/core/workspaceTransferHelpers';
import {
  deleteWorkspaceSettingsFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { useCaptureStore } from '@/stores/useCaptureStore';

export interface ChecksumModalState {
  isOpen: boolean;
  images: ScrapedImage[];
  initialEntries?: ChecksumEntry[];
  archiveMeta?: ArchiveChecksumMeta | null;
  initialTab: 'manifest' | 'verify';
}

interface UseDownloadPipelinesOptions {
  images?: ScrapedImage[];
  pageTitle?: string;
  sourceUrl?: string;
  relayUrl?: string;
  activeExportPreset?: BatchExportPreset | null;
  setChecksumModalState?: Dispatch<SetStateAction<ChecksumModalState | null>>;
  setErrorMessage?: (message: string | null) => void;
  showToast?: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function useDownloadPipelines({
  images: imagesProp,
  pageTitle: pageTitleProp,
  sourceUrl: sourceUrlProp,
  relayUrl: relayUrlProp,
  activeExportPreset: activeExportPresetProp,
  setChecksumModalState: setChecksumModalStateProp,
  setErrorMessage: setErrorMessageProp,
  showToast: showToastProp,
}: UseDownloadPipelinesOptions = {}) {
  const [isDownloadingZip, setIsDownloadingZip] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);
  const [archiveProgress, setArchiveProgress] = useState<ArchiveDownloadProgress | null>(null);
  const [progressiveState, setProgressiveState] = useState<ProgressiveDownloadProgress | null>(
    null
  );
  const [progressiveModeLabel, setProgressiveModeLabel] = useState<string>(
    'Progressive Direct Save'
  );

  const directSaveAbortRef = useRef<AbortController | null>(null);
  const archiveAbortRef = useRef<AbortController | null>(null);
  const lastDirectSaveImagesRef = useRef<ScrapedImage[]>([]);
  const lastArchiveImagesRef = useRef<ScrapedImage[]>([]);
  const pausedDirectContextRef = useRef<{
    images: ScrapedImage[];
    sourceUrl: string;
    relayUrl: string;
    directoryHandle?: any;
    modeLabel: string;
  } | null>(null);
  const pausedArchiveResumeRef = useRef<ResumableArchiveState | null>(null);
  const pausedArchiveContextRef = useRef<{
    images: ScrapedImage[];
    pageTitle: string;
    sourceUrl: string;
    relayUrl: string;
    format: ArchiveFormat;
  } | null>(null);

  const clearPersistedDirectPause = useCallback(() => {
    clearPausedDirectSaveStorage(typeof window !== 'undefined' ? window.localStorage : null);
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.pausedDirectSave]);
  }, []);

  const persistDirectPause = useCallback(
    (
      progress: ProgressiveDownloadProgress,
      targetImages: ScrapedImage[],
      srcUrl: string,
      rUrl: string,
      modeLabel: string
    ) => {
      if (typeof window === 'undefined' || !window.localStorage) return;
      writePausedDirectSaveToStorage(window.localStorage, progress, {
        images: targetImages,
        sourceUrl: srcUrl,
        relayUrl: rUrl,
        modeLabel,
      });
      try {
        const raw = window.localStorage.getItem(PAUSED_DIRECT_STORAGE_KEY);
        if (raw) {
          saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.pausedDirectSave, JSON.parse(raw), 150);
        }
      } catch {
        // ignore JSON/storage errors
      }
    },
    []
  );

  const clearPersistedArchivePause = useCallback(() => {
    clearPausedArchiveStorage(typeof window !== 'undefined' ? window.localStorage : null);
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.pausedArchive]);
  }, []);

  const persistArchivePause = useCallback(
    (
      snapshot: ResumableArchiveState,
      ctx: {
        images: ScrapedImage[];
        pageTitle: string;
        sourceUrl: string;
        relayUrl: string;
        format: ArchiveFormat;
      }
    ) => {
      if (typeof window === 'undefined' || !window.localStorage) return;
      writePausedArchiveToStorage(window.localStorage, snapshot, ctx);
      try {
        const raw = window.localStorage.getItem(PAUSED_ARCHIVE_STORAGE_KEY);
        if (raw) {
          saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.pausedArchive, JSON.parse(raw), 150);
        }
      } catch {
        // ignore JSON/storage errors
      }
    },
    []
  );

  const restorePausedDownloads = useCallback(() => {
    if (typeof window === 'undefined') return;
    const restoredDirect = readPausedDirectSaveFromStorage(window.localStorage);
    if (restoredDirect) {
      lastDirectSaveImagesRef.current = restoredDirect.context.images;
      pausedDirectContextRef.current = restoredDirect.context;
      setProgressiveModeLabel(restoredDirect.context.modeLabel);
      setProgressiveState(restoredDirect.progress);
    }

    const restoredArchive = readPausedArchiveFromStorage(window.localStorage);
    if (restoredArchive) {
      const snap = restoredArchive.resumeState;
      pausedArchiveResumeRef.current = snap;
      pausedArchiveContextRef.current = restoredArchive.context;
      setArchiveProgress({
        format: 'zip',
        filename: snap.filename,
        stage: 'paused',
        percent: snap.percent || 0,
        fetchedImages: snap.fetchedImages || 0,
        validImages: snap.validImages || 0,
        totalImages: snap.totalImages,
        bytesLoaded: 0,
        bytesTotal: snap.totalBytes,
        isRunning: false,
        isPaused: true,
        message: `Paused .ZIP download (${snap.percent || 0}%) · Ready to resume`,
      });
    }
  }, []);

  const handleBatchDownloadZip = useCallback(
    async (
      selectedImages: ScrapedImage[],
      requestedFormat?: ArchiveFormat,
      resumeOptions?: {
        resumeState?: ResumableArchiveState | null;
        overrideContext?: {
          pageTitle: string;
          sourceUrl: string;
          relayUrl: string;
          format: ArchiveFormat;
        };
      }
    ) => {
      if (selectedImages.length === 0 || isDownloadingZip) return;
      const ws = useWorkspaceStore.getState();
      const cap = useCaptureStore.getState();
      const notify = showToastProp ?? ws.showToast;
      const reportError = setErrorMessageProp ?? ws.setErrorMessage;
      const ctxPageTitle = resumeOptions?.overrideContext?.pageTitle ?? pageTitleProp ?? cap.pageTitle;
      const ctxSourceUrl = resumeOptions?.overrideContext?.sourceUrl ?? sourceUrlProp ?? cap.sourceUrl;
      const ctxRelayUrl = resumeOptions?.overrideContext?.relayUrl ?? relayUrlProp ?? ws.relayUrl;
      const format: ArchiveFormat =
        resumeOptions?.overrideContext?.format || requestedFormat || 'zip';
      const formatUpper = format.toUpperCase();

      const {
        cleanupStagedArchiveToken,
        downloadCompressedArchiveWithProgress,
        formatArchiveStatusLine,
      } = await import('@/utils/scraper/archiveDownloader');

      if (!resumeOptions?.resumeState && pausedArchiveResumeRef.current?.token) {
        cleanupStagedArchiveToken(pausedArchiveResumeRef.current.token);
        pausedArchiveResumeRef.current = null;
        clearPersistedArchivePause();
      }

      archiveAbortRef.current?.abort('CANCELLED');
      const abortController = new AbortController();
      archiveAbortRef.current = abortController;

      const activeContext = {
        images: selectedImages,
        pageTitle: ctxPageTitle,
        sourceUrl: ctxSourceUrl,
        relayUrl: ctxRelayUrl,
        format,
      };
      lastArchiveImagesRef.current = selectedImages;
      pausedArchiveContextRef.current = activeContext;

      setIsDownloadingZip(true);
      setDownloadProgress(
        resumeOptions?.resumeState
          ? `${resumeOptions.resumeState.percent}% · Resuming .${formatUpper}...`
          : `0% · Connecting to server .${formatUpper}...`
      );
      reportError(null);

      const result = await downloadCompressedArchiveWithProgress({
        images: selectedImages,
        pageTitle: ctxPageTitle,
        sourceUrl: ctxSourceUrl,
        relayUrl: ctxRelayUrl,
        format,
        onlyFullRes: true,
        signal: abortController.signal,
        resumeState: resumeOptions?.resumeState || null,
        onPauseSnapshot: (snapshot) => {
          pausedArchiveResumeRef.current = snapshot;
          persistArchivePause(snapshot, activeContext);
        },
        onProgress: (snapshot) => {
          setArchiveProgress(snapshot);
          setDownloadProgress(snapshot.isRunning ? formatArchiveStatusLine(snapshot) : null);
        },
      });

      if (archiveAbortRef.current === abortController) {
        archiveAbortRef.current = null;
      }

      setIsDownloadingZip(false);
      setDownloadProgress(null);

      if (result.paused) {
        notify(
          `${formatUpper} download paused at ${pausedArchiveResumeRef.current?.percent ?? 0}%. Click Resume anytime.`
        );
      } else if (result.cancelled) {
        pausedArchiveResumeRef.current = null;
        pausedArchiveContextRef.current = null;
        clearPersistedArchivePause();
        notify(`${formatUpper} archive download cancelled.`);
      } else if (result.success) {
        pausedArchiveResumeRef.current = null;
        pausedArchiveContextRef.current = null;
        clearPersistedArchivePause();
        const verifiedTotal = result.verifiedImages ?? result.fileCount;
        const missingCount = result.skippedCount ?? 0;
        if (missingCount > 0) {
          notify(
            `ZIP "${result.filename}" verified ${verifiedTotal} lossless image(s), while ${missingCount} failed to download. Use Retry Missing in the download bar.`,
            {
              variant: 'warning',
              title: 'Archive Completed With Missing Files',
            }
          );
        } else {
          const label = result.usedBrowserCache
            ? `ZIP "${result.filename}" verified (${verifiedTotal}/${result.fileCount} lossless images packaged from cache)!`
            : result.usedFallback
              ? `Browser ZIP "${result.filename}" verified with all ${verifiedTotal} lossless images!`
              : `${result.format.toUpperCase()} "${result.filename}" verified with all ${verifiedTotal} lossless images!`;
          notify(label);
        }
      } else if (result.error) {
        pausedArchiveResumeRef.current = null;
        clearPersistedArchivePause();
        reportError(`Batch download failed: ${result.error}`);
      }
    },
    [
      clearPersistedArchivePause,
      isDownloadingZip,
      pageTitleProp,
      persistArchivePause,
      relayUrlProp,
      setErrorMessageProp,
      showToastProp,
      sourceUrlProp,
    ]
  );

  const handlePauseArchiveDownload = useCallback(() => {
    archiveAbortRef.current?.abort('PAUSED');
  }, []);

  const handleResumeArchiveDownload = useCallback(() => {
    const resumeState = pausedArchiveResumeRef.current;
    const ctx = pausedArchiveContextRef.current;
    if (!ctx || ctx.images.length === 0) return;
    void handleBatchDownloadZip(ctx.images, ctx.format, {
      resumeState,
      overrideContext: {
        pageTitle: ctx.pageTitle,
        sourceUrl: ctx.sourceUrl,
        relayUrl: ctx.relayUrl,
        format: ctx.format,
      },
    });
  }, [handleBatchDownloadZip]);

  const handleCancelArchiveDownload = useCallback(() => {
    if (archiveAbortRef.current) {
      archiveAbortRef.current.abort('CANCELLED');
    } else if (archiveProgress?.stage === 'paused') {
      const token = pausedArchiveResumeRef.current?.token;
      if (token) {
        void import('@/utils/scraper/archiveDownloader').then((m) =>
          m.cleanupStagedArchiveToken(token)
        );
      }
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      setArchiveProgress(null);
    }
  }, [archiveProgress?.stage, clearPersistedArchivePause]);

  const handleDismissArchiveDownload = useCallback(() => {
    if (!archiveProgress?.isRunning) {
      const token = pausedArchiveResumeRef.current?.token;
      if (token) {
        void import('@/utils/scraper/archiveDownloader').then((m) =>
          m.cleanupStagedArchiveToken(token)
        );
      }
      pausedArchiveResumeRef.current = null;
      pausedArchiveContextRef.current = null;
      clearPersistedArchivePause();
      setArchiveProgress(null);
    }
  }, [archiveProgress?.isRunning, clearPersistedArchivePause]);

  const handleDownloadIndividually = useCallback(
    async (
      targetImages: ScrapedImage[],
      options?: {
        saveToFolder?: boolean;
        resumeFrom?: ProgressiveDownloadProgress;
        overrideContext?: {
          sourceUrl?: string;
          relayUrl?: string;
          directoryHandle?: any;
          modeLabel?: string;
        };
      }
    ) => {
      if (targetImages.length === 0 || progressiveState?.isRunning) return;
      const ws = useWorkspaceStore.getState();
      const cap = useCaptureStore.getState();
      const notify = showToastProp ?? ws.showToast;
      const reportError = setErrorMessageProp ?? ws.setErrorMessage;
      const effectivePageTitle = pageTitleProp ?? cap.pageTitle;
      const effectivePreset =
        activeExportPresetProp !== undefined ? activeExportPresetProp : ws.activeExportPreset;

      let directoryHandle: any = options?.overrideContext?.directoryHandle ?? null;
      if (
        !directoryHandle &&
        !options?.resumeFrom &&
        options?.saveToFolder &&
        typeof (window as any).showDirectoryPicker === 'function'
      ) {
        try {
          directoryHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
          reportError(
            `Could not open folder picker: ${err?.message || 'Permission denied'}. Falling back to browser downloads.`
          );
        }
      }

      const effectiveSourceUrl = options?.overrideContext?.sourceUrl ?? sourceUrlProp ?? cap.sourceUrl;
      const effectiveRelayUrl = options?.overrideContext?.relayUrl ?? relayUrlProp ?? ws.relayUrl;
      const effectiveModeLabel =
        options?.overrideContext?.modeLabel ??
        (directoryHandle ? 'Saving to Folder' : 'Progressive Direct Save');

      if (!options?.resumeFrom) {
        clearPersistedDirectPause();
      }

      const abortController = new AbortController();
      directSaveAbortRef.current = abortController;
      lastDirectSaveImagesRef.current = targetImages;
      pausedDirectContextRef.current = {
        images: targetImages,
        sourceUrl: effectiveSourceUrl,
        relayUrl: effectiveRelayUrl,
        directoryHandle,
        modeLabel: effectiveModeLabel,
      };
      reportError(null);
      setProgressiveModeLabel(effectiveModeLabel);

      const downloadItems: DownloadItemInput[] = targetImages.map((img, idx) => {
        const rawFilename = img.filename || `image_${idx + 1}.jpg`;
        const resolvedFilename = effectivePreset?.namingTemplate
          ? buildOutputFilename(
              rawFilename,
              {
                format: 'keep',
                quality: effectivePreset.quality,
                suffix: '',
                namingTemplate: effectivePreset.namingTemplate,
                preserveSubfolders: false,
              },
              {
                index: idx + 1,
                width: img.width,
                height: img.height,
              }
            )
          : rawFilename;
        return {
          id: img.id || `img-${idx}`,
          url: img.fullUrl,
          filename: resolvedFilename,
          fallbackUrl: img.fallbackUrl,
          linkedPageUrl: img.linkedPageUrl,
          referer: effectiveSourceUrl,
          relayUrl: effectiveRelayUrl.trim() || undefined,
        };
      });

      const saveBlobFn = directoryHandle
        ? async (blob: Blob, filename: string) => {
            const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
          }
        : undefined;

      const verifySavedBlobFn = directoryHandle
        ? async (blob: Blob, filename: string, expectedSha256: string) => {
            const fileHandle = await directoryHandle.getFileHandle(filename, { create: false });
            const writtenFile = await fileHandle.getFile();
            if (writtenFile.size !== blob.size) {
              return false;
            }
            const actualSha256 = await computeSha256Hex(writtenFile);
            return actualSha256 === expectedSha256;
          }
        : undefined;

      const { runProgressiveDownloads } = await import('@/utils/scraper/progressiveDownloader');
      const finalResult = await runProgressiveDownloads(downloadItems, {
        concurrency: directoryHandle ? 6 : 4,
        staggerMs: directoryHandle ? 0 : 180,
        timeoutMs: 12000,
        signal: abortController.signal,
        initialProgress: options?.resumeFrom
          ? {
              savedItemIds: options.resumeFrom.savedItemIds,
              bytesSaved: options.resumeFrom.bytesSaved,
              itemStatuses: options.resumeFrom.itemStatuses,
            }
          : undefined,
        saveBlobFn,
        verifySavedBlobFn,
        onProgress: (snapshot) => {
          setProgressiveState(snapshot);
        },
      });

      if (directSaveAbortRef.current === abortController) {
        directSaveAbortRef.current = null;
      }

      if (
        directoryHandle &&
        !finalResult.isPaused &&
        !finalResult.isCancelled &&
        finalResult.checksumEntries.length > 0
      ) {
        try {
          const sumsText = formatSha256SumsText(finalResult.checksumEntries, [
            `Ultimate Image Processor Folder Download Checksums`,
            `Title: ${effectivePageTitle || effectiveSourceUrl || 'Gallery'}`,
            `Saved: ${finalResult.saved} of ${finalResult.total} images`,
            `Verify locally with: sha256sum -c SHA256SUMS.txt`,
          ]);
          const sumsHandle = await directoryHandle.getFileHandle('SHA256SUMS.txt', {
            create: true,
          });
          const writable = await sumsHandle.createWritable();
          await writable.write(new Blob([sumsText], { type: 'text/plain;charset=utf-8' }));
          await writable.close();
        } catch {
          // ignore manifest write failure if folder permission was revoked
        }
      }

      if (finalResult.isPaused) {
        persistDirectPause(
          finalResult,
          targetImages,
          effectiveSourceUrl,
          effectiveRelayUrl,
          effectiveModeLabel
        );
        notify(
          `Direct save paused (${finalResult.saved} of ${finalResult.total} saved). Click Resume anytime.`
        );
      } else if (finalResult.isCancelled) {
        pausedDirectContextRef.current = null;
        clearPersistedDirectPause();
        notify(`Direct save cancelled (${finalResult.saved} of ${finalResult.total} saved).`);
      } else if (finalResult.saved > 0 && finalResult.failed === 0) {
        pausedDirectContextRef.current = null;
        clearPersistedDirectPause();
        const verifiedTotal = finalResult.verifiedCount || finalResult.saved;
        const cacheNote =
          finalResult.cacheReusedCount > 0
            ? ` (${finalResult.cacheReusedCount} reused from webpage cache)`
            : '';
        notify(
          directoryHandle
            ? `Verified all ${verifiedTotal} lossless images + SHA256SUMS.txt written to folder${cacheNote}!`
            : `Verified all ${verifiedTotal} lossless image(s) for direct save${cacheNote}!`
        );
      } else if (finalResult.saved > 0) {
        clearPersistedDirectPause();
        notify(
          `Verified ${finalResult.verifiedCount || finalResult.saved} of ${finalResult.total} images (${finalResult.failed} missed — click Retry Failed to re-attempt).`,
          {
            variant: 'warning',
            title: 'Direct Save Incomplete',
          }
        );
      } else {
        clearPersistedDirectPause();
        reportError(
          'Direct download could not fetch image files. Try opening failed links or enabling a relay URL.'
        );
      }
    },
    [
      activeExportPresetProp,
      clearPersistedDirectPause,
      pageTitleProp,
      persistDirectPause,
      progressiveState?.isRunning,
      relayUrlProp,
      setErrorMessageProp,
      showToastProp,
      sourceUrlProp,
    ]
  );

  const handlePauseDirectSave = useCallback(() => {
    directSaveAbortRef.current?.abort('PAUSED');
  }, []);

  const handleResumeDirectSave = useCallback(() => {
    if (!progressiveState?.isPaused) return;
    const ctx = pausedDirectContextRef.current;
    const targetImages = ctx?.images?.length ? ctx.images : lastDirectSaveImagesRef.current;
    if (targetImages.length === 0) return;
    void handleDownloadIndividually(targetImages, {
      resumeFrom: progressiveState,
      overrideContext: ctx
        ? {
            sourceUrl: ctx.sourceUrl,
            relayUrl: ctx.relayUrl,
            directoryHandle: ctx.directoryHandle,
            modeLabel: ctx.directoryHandle ? ctx.modeLabel : 'Progressive Direct Save',
          }
        : undefined,
    });
  }, [handleDownloadIndividually, progressiveState]);

  const handleCancelDirectSave = useCallback(() => {
    if (directSaveAbortRef.current) {
      directSaveAbortRef.current.abort('CANCELLED');
    } else {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      setProgressiveState(null);
    }
  }, [clearPersistedDirectPause]);

  const handleRetryFailedDirectSave = useCallback(() => {
    if (!progressiveState || progressiveState.failedItems.length === 0) return;
    const failedIds = new Set(progressiveState.failedItems.map((f) => f.id));
    const retryTargets = lastDirectSaveImagesRef.current.filter((img, idx) =>
      failedIds.has(img.id || `img-${idx}`)
    );
    if (retryTargets.length > 0) {
      void handleDownloadIndividually(retryTargets);
    }
  }, [handleDownloadIndividually, progressiveState]);

  const handleRetryMissingArchive = useCallback(() => {
    if (!archiveProgress?.failedItems?.length || progressiveState?.isRunning) return;
    const pool =
      lastArchiveImagesRef.current.length > 0
        ? lastArchiveImagesRef.current
        : (imagesProp ?? useCaptureStore.getState().images);
    const failedIds = new Set(archiveProgress.failedItems.map((f) => f.id));
    const failedUrls = new Set(archiveProgress.failedItems.map((f) => f.url));
    const missingTargets = pool.filter(
      (img, idx) => failedIds.has(img.id || `img-${idx}`) || failedUrls.has(img.fullUrl)
    );
    const targetsToDownload: ScrapedImage[] =
      missingTargets.length > 0
        ? missingTargets
        : archiveProgress.failedItems.map((f, idx) => ({
            id: f.id || `missing-${idx}`,
            fullUrl: f.url,
            fallbackUrl: f.fallbackUrl,
            linkedPageUrl: f.linkedPageUrl,
            thumbnailUrl: f.url,
            filename: f.filename,
            altText: f.filename,
            format: 'jpg',
            resolutionTier: 'unknown',
            isUnshrunk: false,
            unshrinkMethod: 'Recovery retry',
          }));
    if (targetsToDownload.length > 0) {
      void handleDownloadIndividually(targetsToDownload);
    }
  }, [archiveProgress?.failedItems, handleDownloadIndividually, imagesProp, progressiveState?.isRunning]);

  const handleDismissDirectSave = useCallback(() => {
    if (!progressiveState?.isRunning) {
      pausedDirectContextRef.current = null;
      clearPersistedDirectPause();
      setProgressiveState(null);
    }
  }, [clearPersistedDirectPause, progressiveState?.isRunning]);

  const handleDownloadArchiveChecksum = useCallback(() => {
    if (!archiveProgress) return;
    const cap = useCaptureStore.getState();
    const notify = showToastProp ?? useWorkspaceStore.getState().showToast;
    const effectivePageTitle = pageTitleProp ?? cap.pageTitle;
    const effectiveSourceUrl = sourceUrlProp ?? cap.sourceUrl;
    const entries = archiveProgress.checksumEntries || [];
    if (archiveProgress.archiveSha256) {
      const sidecarText = formatArchiveSidecarSha256Text({
        archiveFilename: archiveProgress.filename,
        archiveSha256: archiveProgress.archiveSha256,
        totalBytes: archiveProgress.bytesTotal ?? archiveProgress.bytesLoaded,
        expectedImageCount: archiveProgress.totalImages,
        entries,
      });
      const sidecarName = `${archiveProgress.filename}.sha256`;
      triggerTextDownload(sidecarText, sidecarName, 'text/plain');
      notify(`Downloaded checksum file ${sidecarName}`);
      return;
    }
    if (entries.length > 0) {
      const manifestName = buildChecksumManifestFilename(
        effectivePageTitle,
        effectiveSourceUrl,
        '_SHA256SUMS.sha256'
      );
      triggerTextDownload(formatSha256SumsText(entries), manifestName, 'text/plain');
      notify(`Downloaded checksum manifest ${manifestName}`);
    }
  }, [archiveProgress, pageTitleProp, showToastProp, sourceUrlProp]);

  const handleDownloadDirectChecksum = useCallback(() => {
    if (!progressiveState || progressiveState.checksumEntries.length === 0) return;
    const cap = useCaptureStore.getState();
    const notify = showToastProp ?? useWorkspaceStore.getState().showToast;
    const effectivePageTitle = pageTitleProp ?? cap.pageTitle;
    const effectiveSourceUrl = sourceUrlProp ?? cap.sourceUrl;
    const manifestName = buildChecksumManifestFilename(
      effectivePageTitle,
      effectiveSourceUrl,
      '_SHA256SUMS.sha256'
    );
    const text = formatSha256SumsText(progressiveState.checksumEntries, [
      `Ultimate Image Processor Direct Save Checksums`,
      `Title: ${effectivePageTitle || effectiveSourceUrl || 'Gallery'}`,
      `Saved: ${progressiveState.saved} of ${progressiveState.total} images`,
      `Verify locally with: sha256sum -c ${manifestName}`,
    ]);
    triggerTextDownload(text, manifestName, 'text/plain');
    notify(`Downloaded checksum manifest ${manifestName}`);
  }, [pageTitleProp, progressiveState, showToastProp, sourceUrlProp]);

  const handleOpenArchiveChecksumVerifier = useCallback(() => {
    if (!archiveProgress) return;
    const targetImages =
      lastArchiveImagesRef.current.length > 0
        ? lastArchiveImagesRef.current
        : (imagesProp ?? useCaptureStore.getState().images);
    const setModal = setChecksumModalStateProp ?? useCaptureStore.getState().setChecksumModalState;
    setModal({
      isOpen: true,
      images: targetImages,
      initialEntries: archiveProgress.checksumEntries,
      archiveMeta: {
        filename: archiveProgress.filename,
        format: archiveProgress.format,
        archiveSha256: archiveProgress.archiveSha256,
        totalBytes: archiveProgress.bytesTotal ?? archiveProgress.bytesLoaded,
        validImages: archiveProgress.validImages,
        totalImages: archiveProgress.totalImages,
      },
      initialTab: 'verify',
    });
  }, [archiveProgress, imagesProp, setChecksumModalStateProp]);

  const handleOpenDirectChecksumVerifier = useCallback(() => {
    if (!progressiveState) return;
    const targetImages =
      lastDirectSaveImagesRef.current.length > 0
        ? lastDirectSaveImagesRef.current
        : (imagesProp ?? useCaptureStore.getState().images);
    const setModal = setChecksumModalStateProp ?? useCaptureStore.getState().setChecksumModalState;
    setModal({
      isOpen: true,
      images: targetImages,
      initialEntries: progressiveState.checksumEntries,
      archiveMeta: null,
      initialTab: 'verify',
    });
  }, [imagesProp, progressiveState, setChecksumModalStateProp]);

  const handleOpenGalleryChecksumVerifier = useCallback(
    (
      targetImages: ScrapedImage[],
      initialEntries?: ChecksumEntry[],
      initialTab: 'manifest' | 'verify' = 'manifest'
    ) => {
      const setModal = setChecksumModalStateProp ?? useCaptureStore.getState().setChecksumModalState;
      setModal({
        isOpen: true,
        images: targetImages,
        initialEntries,
        archiveMeta: null,
        initialTab,
      });
    },
    [setChecksumModalStateProp]
  );

  const handleDownloadMissingFromChecksum = useCallback(
    (missingTargets: ScrapedImage[]) => {
      if (missingTargets.length > 0) {
        void handleDownloadIndividually(missingTargets);
      }
    },
    [handleDownloadIndividually]
  );

  const abortActiveDownloads = useCallback(() => {
    archiveAbortRef.current?.abort();
    directSaveAbortRef.current?.abort();
  }, []);

  return {
    isDownloadingZip,
    downloadProgress,
    archiveProgress,
    progressiveState,
    progressiveModeLabel,
    restorePausedDownloads,
    abortActiveDownloads,
    handleBatchDownloadZip,
    handlePauseArchiveDownload,
    handleResumeArchiveDownload,
    handleCancelArchiveDownload,
    handleDismissArchiveDownload,
    handleDownloadIndividually,
    handlePauseDirectSave,
    handleResumeDirectSave,
    handleCancelDirectSave,
    handleRetryFailedDirectSave,
    handleRetryMissingArchive,
    handleDismissDirectSave,
    handleDownloadArchiveChecksum,
    handleDownloadDirectChecksum,
    handleOpenArchiveChecksumVerifier,
    handleOpenDirectChecksumVerifier,
    handleOpenGalleryChecksumVerifier,
    handleDownloadMissingFromChecksum,
  };
}
