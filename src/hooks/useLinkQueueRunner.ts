'use client';

import {
  useState,
  useRef,
  useCallback,
  useEffect,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  SAMPLE_GALLERY_TASK_LINKS,
  appendLinksToQueue,
  clearCompletedLinks,
  formatLinkQueueAsText,
  loadPersistedLinkQueue,
  moveLinkInQueue,
  parseLinkListInput,
  removeLinkFromQueue,
  resetAllLinks,
  resetFailedLinks,
  runSequentialLinkQueue,
  savePersistedLinkQueue,
  updateLinkFilename,
  type LinkQueueItem,
  type LinkTaskActionMode,
  type TaskProgressUpdate,
} from '@/utils/scraper/linkQueueLogic';
import {
  mergeNestedGalleryResults,
  type NestedGalleryRunInput,
  type NestedGallerySummary,
} from '@/utils/scraper/nestedGalleryLogic';
import {
  ArchiveFormat,
  triggerBlobDownload,
  triggerTextDownload,
} from '@/utils/scraper/downloader';
import {
  fetchWorkspaceStateFromSqlite,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import type { ResumableArchiveState } from '@/utils/scraper/archiveDownloader';
import type { DownloadItemInput } from '@/utils/scraper/progressiveDownloader';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import type { RatingMap, TriageMap } from '@/utils/gallery/galleryTriageLogic';
import type { NotificationInput } from '@/utils/core/notificationLogic';

interface UseLinkQueueRunnerOptions {
  relayUrl: string;
  instagramSession: string;
  instagramMaxPosts: number;
  setImages: Dispatch<SetStateAction<ScrapedImage[]>>;
  setPageTitle: Dispatch<SetStateAction<string>>;
  setSourceUrl: Dispatch<SetStateAction<string>>;
  setUnshrunkCount: Dispatch<SetStateAction<number>>;
  setNestedSummaries: Dispatch<SetStateAction<NestedGallerySummary[]>>;
  setTriageMap: Dispatch<SetStateAction<TriageMap>>;
  setRatingMap: Dispatch<SetStateAction<RatingMap>>;
  setIsGeoBlocked: Dispatch<SetStateAction<boolean>>;
  setIsInstagramLoginRequired: Dispatch<SetStateAction<boolean>>;
  handleBatchDownloadZip: (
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
  ) => Promise<void>;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function useLinkQueueRunner({
  relayUrl,
  instagramSession,
  instagramMaxPosts,
  setImages,
  setPageTitle,
  setSourceUrl,
  setUnshrunkCount,
  setNestedSummaries,
  setTriageMap,
  setRatingMap,
  setIsGeoBlocked,
  setIsInstagramLoginRequired,
  handleBatchDownloadZip,
  showToast,
}: UseLinkQueueRunnerOptions) {
  const [linkQueueItems, setLinkQueueItems] = useState<LinkQueueItem[]>([]);
  const [taskGalleriesById, setTaskGalleriesById] = useState<Record<string, ScrapedImage[]>>({});
  const [activeViewedTaskId, setActiveViewedTaskId] = useState<string | null>(null);
  const [linkQueueHydrated, setLinkQueueHydrated] = useState<boolean>(false);
  const [linkQueueActionMode, setLinkQueueActionMode] =
    useState<LinkTaskActionMode>('extract-zip');
  const [linkQueueFollowLinkedPages, setLinkQueueFollowLinkedPages] = useState<boolean>(true);
  const [linkQueueDelayMs, setLinkQueueDelayMs] = useState<number>(500);
  const [isLinkQueueRunning, setIsLinkQueueRunning] = useState<boolean>(false);
  const [isLinkQueuePaused, setIsLinkQueuePaused] = useState<boolean>(false);
  const [activeLinkQueueItemId, setActiveLinkQueueItemId] = useState<string | null>(null);
  const [linkQueueSaveDirHandle, setLinkQueueSaveDirHandle] = useState<any>(null);
  const [linkQueueSupportsFolderPicker, setLinkQueueSupportsFolderPicker] =
    useState<boolean>(false);

  const linkQueueAbortRef = useRef<AbortController | null>(null);
  const linkQueuePauseRef = useRef<boolean>(false);
  const linkQueueItemsRef = useRef<LinkQueueItem[]>([]);
  const taskGalleriesRef = useRef<Record<string, ScrapedImage[]>>({});

  const skipNextLinkQueueSaveRef = useRef(false);

  useEffect(() => {
    const localItems = loadPersistedLinkQueue();
    setLinkQueueItems(localItems);
    setLinkQueueSupportsFolderPicker(
      typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function'
    );

    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((state) => {
        if (cancelled) return;
        const rawRemote = state?.settings?.[SQLITE_KV_KEYS.linkQueue];
        if (Array.isArray(rawRemote)) {
          const normalized = rawRemote
            .filter(
              (entry): entry is LinkQueueItem =>
                Boolean(entry) &&
                typeof (entry as LinkQueueItem).id === 'string' &&
                typeof (entry as LinkQueueItem).url === 'string'
            )
            .map((entry) => ({
              ...entry,
              status:
                entry.status === 'extracting' || entry.status === 'downloading'
                  ? ('pending' as const)
                  : entry.status || ('pending' as const),
              progressDetail: undefined,
            }));
          skipNextLinkQueueSaveRef.current = true;
          setLinkQueueItems(normalized);
          savePersistedLinkQueue(normalized);
        }
        setLinkQueueHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setLinkQueueHydrated(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    linkQueueItemsRef.current = linkQueueItems;
    if (!linkQueueHydrated) return;
    if (skipNextLinkQueueSaveRef.current) {
      skipNextLinkQueueSaveRef.current = false;
      return;
    }
    savePersistedLinkQueue(linkQueueItems);
    saveWorkspaceSettingToSqlite(
      SQLITE_KV_KEYS.linkQueue,
      linkQueueItems.slice(0, 500).map((item) => ({ ...item, progressDetail: undefined }))
    );
  }, [linkQueueItems, linkQueueHydrated]);

  useEffect(() => {
    taskGalleriesRef.current = taskGalleriesById;
  }, [taskGalleriesById]);

  const handleAddLinksToQueue = useCallback((rawText: string) => {
    const current = linkQueueItemsRef.current;
    const parsed = parseLinkListInput(
      rawText,
      current.map((item) => item.url)
    );
    if (parsed.validLinks.length > 0) {
      const next = appendLinksToQueue(current, parsed.validLinks);
      linkQueueItemsRef.current = next;
      setLinkQueueItems(next);
    }
    return {
      added: parsed.validLinks.length,
      duplicateCount: parsed.duplicateCount,
      invalidCount: parsed.invalidLines.length,
    };
  }, []);

  const handleLoadSampleLinks = useCallback(() => {
    const res = handleAddLinksToQueue(SAMPLE_GALLERY_TASK_LINKS.join('\n'));
    if (res.added > 0) {
      showToast(`Added ${res.added} sample webpage galleries to the task queue.`, {
        variant: 'info',
      });
    } else {
      showToast('Sample gallery tasks are already in the queue.', { variant: 'info' });
    }
  }, [handleAddLinksToQueue, showToast]);

  const handlePickLinkQueueFolder = useCallback(async () => {
    try {
      const picker = (window as any).showDirectoryPicker;
      if (typeof picker !== 'function') return;
      const dirHandle = await picker({ mode: 'readwrite' });
      if (dirHandle) {
        setLinkQueueSaveDirHandle(dirHandle);
        showToast(`Each gallery task will save into a subfolder inside "${dirHandle.name}".`, {
          variant: 'success',
        });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast('Could not open destination folder.', { variant: 'error' });
      }
    }
  }, [showToast]);

  const handleClearLinkQueueFolder = useCallback(() => {
    setLinkQueueSaveDirHandle(null);
  }, []);

  const handleViewSingleTaskGallery = useCallback(
    (taskId: string) => {
      const task = linkQueueItemsRef.current.find((item) => item.id === taskId);
      const taskImgs = taskGalleriesRef.current[taskId];
      if (!task || !taskImgs || taskImgs.length === 0) return;

      setImages(taskImgs);
      setPageTitle(task.title);
      setSourceUrl(task.url);
      setUnshrunkCount(taskImgs.filter((img) => img.isUnshrunk).length);
      setNestedSummaries([]);
      setActiveViewedTaskId(taskId);
      setTriageMap({});
      setRatingMap({});
    },
    [setImages, setNestedSummaries, setPageTitle, setRatingMap, setSourceUrl, setTriageMap, setUnshrunkCount]
  );

  const handleViewCombinedTaskGalleries = useCallback(() => {
    const itemsSnapshot = linkQueueItemsRef.current;
    const runs: NestedGalleryRunInput[] = [];
    for (const item of itemsSnapshot) {
      const imgs = taskGalleriesRef.current[item.id];
      if (!imgs || imgs.length === 0) continue;
      runs.push({
        gallery: {
          id: item.id,
          url: item.url,
          title: item.title,
          coverThumbnailUrl: imgs[0]?.thumbnailUrl || imgs[0]?.fullUrl,
          score: 100,
        },
        result: {
          url: item.url,
          pageTitle: item.title,
          images: imgs,
          stats: {
            totalFound: imgs.length,
            unshrunkCount: imgs.filter((img) => img.isUnshrunk).length,
            formats: {},
          },
        },
      });
    }
    if (runs.length === 0) return;
    const merged = mergeNestedGalleryResults(
      itemsSnapshot[0]?.url || 'https://gallery-tasks.local',
      `Gallery Tasks (${runs.length} Galleries)`,
      runs
    );
    setImages(merged.images);
    setPageTitle(merged.pageTitle);
    setSourceUrl(merged.url);
    setUnshrunkCount(merged.stats.unshrunkCount);
    setNestedSummaries(merged.galleries);
    setActiveViewedTaskId(null);
    setTriageMap({});
    setRatingMap({});
  }, [setImages, setNestedSummaries, setPageTitle, setRatingMap, setSourceUrl, setTriageMap, setUnshrunkCount]);

  const handleDownloadSingleTaskZip = useCallback(
    (taskId: string) => {
      const task = linkQueueItemsRef.current.find((item) => item.id === taskId);
      const taskImgs = taskGalleriesRef.current[taskId];
      if (!task || !taskImgs || taskImgs.length === 0) return;
      void handleBatchDownloadZip(taskImgs, 'zip', {
        overrideContext: {
          pageTitle: task.title,
          sourceUrl: task.url,
          relayUrl,
          format: 'zip',
        },
      });
    },
    [handleBatchDownloadZip, relayUrl]
  );

  const executeSingleGalleryTask = useCallback(
    async (
      item: LinkQueueItem,
      ctx: {
        signal?: AbortSignal;
        reportProgress: (update: TaskProgressUpdate) => void;
      }
    ) => {
      const { signal, reportProgress } = ctx;
      reportProgress({
        status: 'extracting',
        progressDetail: 'Extracting full-res gallery...',
      });

      const { SAMPLE_PRESETS } = await import('@/utils/scraper/samplePages');
      const matchedPreset = SAMPLE_PRESETS.find((p) => p.url === item.url);

      const resp = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url,
          customHtml: matchedPreset?.html,
          followLinkedPages: linkQueueFollowLinkedPages,
          relayUrl: relayUrl.trim() || undefined,
          instagramSession: instagramSession.trim() || undefined,
          maxPosts: instagramMaxPosts,
        }),
        signal,
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        if (data?.geoBlocked) setIsGeoBlocked(true);
        if (data?.loginRequired) setIsInstagramLoginRequired(true);
        throw new Error(data?.error || `Gallery extraction failed (HTTP ${resp.status})`);
      }

      const extractedImages: ScrapedImage[] = Array.isArray(data.images) ? data.images : [];
      if (extractedImages.length === 0) {
        throw new Error(data?.notice || 'No full-resolution images found on this webpage.');
      }

      const resolvedTitle =
        data.pageTitle && typeof data.pageTitle === 'string' && data.pageTitle.trim()
          ? data.pageTitle.trim()
          : item.title;
      const unshrunk =
        typeof data.stats?.unshrunkCount === 'number'
          ? data.stats.unshrunkCount
          : extractedImages.filter((img) => img.isUnshrunk).length;

      setTaskGalleriesById((prev) => {
        const next = { ...prev, [item.id]: extractedImages };
        taskGalleriesRef.current = next;
        return next;
      });
      setImages(extractedImages);
      setPageTitle(resolvedTitle);
      setSourceUrl(data.url || item.url);
      setUnshrunkCount(unshrunk);
      setNestedSummaries([]);
      setActiveViewedTaskId(item.id);
      setTriageMap({});
      setRatingMap({});

      if (linkQueueActionMode === 'extract-only') {
        return {
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          downloadedAs: null as null,
        };
      }

      if (linkQueueActionMode === 'extract-zip') {
        reportProgress({
          status: 'downloading',
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          progressDetail: `Packing ${extractedImages.length} full-res into .ZIP...`,
        });

        const { downloadCompressedArchiveWithProgress } = await import(
          '@/utils/scraper/archiveDownloader'
        );
        const archiveRes = await downloadCompressedArchiveWithProgress({
          images: extractedImages,
          pageTitle: resolvedTitle,
          sourceUrl: data.url || item.url,
          relayUrl,
          format: 'zip',
          onlyFullRes: true,
          signal,
          onProgress: (snap) => {
            reportProgress({
              status: 'downloading',
              progressDetail: `Packing .ZIP (${snap.percent}%)...`,
            });
          },
        });

        if (archiveRes.cancelled || signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (!archiveRes.success) {
          throw new Error(archiveRes.error || 'Could not build gallery .ZIP archive');
        }

        return {
          title: resolvedTitle,
          extractedCount: extractedImages.length,
          unshrunkCount: unshrunk,
          downloadedCount: archiveRes.fileCount || extractedImages.length,
          downloadedAs: 'zip' as const,
          sizeBytes: archiveRes.totalBytes,
        };
      }

      reportProgress({
        status: 'downloading',
        title: resolvedTitle,
        extractedCount: extractedImages.length,
        unshrunkCount: unshrunk,
        progressDetail: `Saving 0 / ${extractedImages.length} full-res...`,
      });

      let taskSubDir: any = null;
      if (linkQueueSaveDirHandle) {
        try {
          taskSubDir = await linkQueueSaveDirHandle.getDirectoryHandle(item.filename, {
            create: true,
          });
        } catch {
          taskSubDir = linkQueueSaveDirHandle;
        }
      }

      const downloadInputs: DownloadItemInput[] = extractedImages.map((img, idx) => ({
        id: img.id || `${item.id}_img_${idx + 1}`,
        url: img.fullUrl,
        filename: img.filename || `image_${String(idx + 1).padStart(3, '0')}.jpg`,
        fallbackUrl: img.thumbnailUrl !== img.fullUrl ? img.thumbnailUrl : undefined,
        linkedPageUrl: img.linkedPageUrl,
        referer: data.url || item.url,
        relayUrl: relayUrl.trim() || undefined,
      }));

      const { runProgressiveDownloads } = await import('@/utils/scraper/progressiveDownloader');
      const dlSnapshot = await runProgressiveDownloads(downloadInputs, {
        concurrency: 2,
        staggerMs: taskSubDir ? 30 : 200,
        signal,
        saveBlobFn: taskSubDir
          ? async (blob, filename) => {
              const fh = await taskSubDir.getFileHandle(filename, { create: true });
              const writable = await fh.createWritable();
              await writable.write(blob);
              await writable.close();
            }
          : (blob, filename) => triggerBlobDownload(blob, filename),
        onProgress: (snap) => {
          reportProgress({
            status: 'downloading',
            downloadedCount: snap.saved,
            progressDetail: `Saving ${snap.completed} / ${snap.total} full-res...`,
          });
        },
      });

      if (dlSnapshot.isCancelled || signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      if (dlSnapshot.saved === 0 && dlSnapshot.failed > 0) {
        throw new Error('Could not download any images from this gallery.');
      }

      return {
        title: resolvedTitle,
        extractedCount: extractedImages.length,
        unshrunkCount: unshrunk,
        downloadedCount: dlSnapshot.saved,
        downloadedAs: taskSubDir ? ('folder' as const) : ('images' as const),
        sizeBytes: dlSnapshot.bytesSaved,
      };
    },
    [
      instagramMaxPosts,
      instagramSession,
      linkQueueActionMode,
      linkQueueFollowLinkedPages,
      linkQueueSaveDirHandle,
      relayUrl,
      setImages,
      setIsGeoBlocked,
      setIsInstagramLoginRequired,
      setNestedSummaries,
      setPageTitle,
      setRatingMap,
      setSourceUrl,
      setTriageMap,
      setUnshrunkCount,
    ]
  );

  const executeLinkQueueRun = useCallback(
    async (opts: { maxItems?: number; onlyItemId?: string; delayMsOverride?: number } = {}) => {
      if (isLinkQueueRunning) return;
      const snapshot = linkQueueItemsRef.current;
      if (snapshot.length === 0) return;

      const controller = new AbortController();
      linkQueueAbortRef.current = controller;
      linkQueuePauseRef.current = false;
      setIsLinkQueueRunning(true);
      setIsLinkQueuePaused(false);

      try {
        const runResult = await runSequentialLinkQueue({
          items: snapshot,
          delayMs: opts.delayMsOverride ?? linkQueueDelayMs,
          maxItems: opts.maxItems,
          onlyItemId: opts.onlyItemId,
          shouldPause: () => linkQueuePauseRef.current,
          signal: controller.signal,
          runTask: executeSingleGalleryTask,
          onItemStart: (item) => {
            setActiveLinkQueueItemId(item.id);
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'extracting',
                      progressDetail: 'Extracting full-res gallery...',
                      error: undefined,
                    }
                  : entry
              )
            );
          },
          onItemProgress: (item, update) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: update.status ?? entry.status,
                      title: update.title ?? entry.title,
                      extractedCount: update.extractedCount ?? entry.extractedCount,
                      unshrunkCount: update.unshrunkCount ?? entry.unshrunkCount,
                      downloadedCount: update.downloadedCount ?? entry.downloadedCount,
                      progressDetail: update.progressDetail ?? entry.progressDetail,
                    }
                  : entry
              )
            );
          },
          onItemSuccess: (item, meta) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'done',
                      title: meta.title || entry.title,
                      extractedCount: meta.extractedCount,
                      unshrunkCount: meta.unshrunkCount,
                      downloadedCount: meta.downloadedCount,
                      downloadedAs: meta.downloadedAs ?? null,
                      sizeBytes: meta.sizeBytes,
                      progressDetail: undefined,
                      error: undefined,
                      finishedAt: Date.now(),
                    }
                  : entry
              )
            );
          },
          onItemError: (item, errorMessage) => {
            setLinkQueueItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status: 'error',
                      progressDetail: undefined,
                      error: errorMessage,
                      finishedAt: Date.now(),
                    }
                  : entry
              )
            );
          },
        });

        setActiveLinkQueueItemId(null);
        setIsLinkQueueRunning(false);
        setIsLinkQueuePaused(runResult.paused);

        if (runResult.cancelled) {
          setLinkQueueItems((prev) =>
            prev.map((entry) =>
              entry.status === 'extracting' || entry.status === 'downloading'
                ? { ...entry, status: 'pending', progressDetail: undefined }
                : entry
            )
          );
          showToast('Gallery task queue stopped.', { variant: 'info' });
        } else if (runResult.paused) {
          showToast(
            `Paused gallery tasks after ${runResult.processed} ${
              runResult.processed === 1 ? 'task' : 'tasks'
            }.`,
            { variant: 'info' }
          );
        } else if (runResult.processed > 0) {
          if (runResult.failed > 0) {
            showToast(
              `Completed ${runResult.succeeded} of ${runResult.processed} gallery tasks (${runResult.failed} failed).`,
              { variant: 'warning' }
            );
          } else {
            showToast(
              `Completed ${runResult.succeeded} gallery ${
                runResult.succeeded === 1 ? 'task' : 'tasks'
              } (${runResult.totalExtractedImages} full-res photos extracted).`,
              { variant: 'success' }
            );
          }
        }
      } finally {
        setActiveLinkQueueItemId(null);
        setIsLinkQueueRunning(false);
        linkQueueAbortRef.current = null;
      }
    },
    [executeSingleGalleryTask, isLinkQueueRunning, linkQueueDelayMs, showToast]
  );

  const handleStartLinkQueueAll = useCallback(() => {
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleDownloadNextQueuedLink = useCallback(() => {
    void executeLinkQueueRun({ maxItems: 1, delayMsOverride: 0 });
  }, [executeLinkQueueRun]);

  const handleDownloadSingleQueuedLink = useCallback(
    (id: string) => {
      void executeLinkQueueRun({ onlyItemId: id, delayMsOverride: 0 });
    },
    [executeLinkQueueRun]
  );

  const handlePauseLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = true;
    setIsLinkQueuePaused(true);
  }, []);

  const handleResumeLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = false;
    setIsLinkQueuePaused(false);
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleStopLinkQueue = useCallback(() => {
    linkQueuePauseRef.current = false;
    setIsLinkQueuePaused(false);
    linkQueueAbortRef.current?.abort();
  }, []);

  const handleRetryFailedLinkQueue = useCallback(() => {
    const next = resetFailedLinks(linkQueueItemsRef.current);
    linkQueueItemsRef.current = next;
    setLinkQueueItems(next);
    setIsLinkQueuePaused(false);
    void executeLinkQueueRun();
  }, [executeLinkQueueRun]);

  const handleResetAllLinkQueue = useCallback(() => {
    const next = resetAllLinks(linkQueueItemsRef.current);
    linkQueueItemsRef.current = next;
    setLinkQueueItems(next);
    setIsLinkQueuePaused(false);
  }, []);

  const handleClearDoneLinkQueue = useCallback(() => {
    setLinkQueueItems((prev) => clearCompletedLinks(prev));
  }, []);

  const handleClearAllLinkQueue = useCallback(() => {
    setLinkQueueItems([]);
    setTaskGalleriesById({});
    taskGalleriesRef.current = {};
    setActiveViewedTaskId(null);
    setIsLinkQueuePaused(false);
  }, []);

  const handleExportLinkQueue = useCallback(() => {
    const text = formatLinkQueueAsText(linkQueueItemsRef.current);
    if (!text) return;
    triggerTextDownload(text, 'framevault-gallery-tasks.txt');
    showToast('Exported gallery task links as framevault-gallery-tasks.txt.', { variant: 'info' });
  }, [showToast]);

  const handleRemoveLinkQueueItem = useCallback((id: string) => {
    setLinkQueueItems((prev) => removeLinkFromQueue(prev, id));
    setTaskGalleriesById((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      taskGalleriesRef.current = copy;
      return copy;
    });
  }, []);

  const handleMoveLinkQueueItem = useCallback((id: string, direction: 'up' | 'down') => {
    setLinkQueueItems((prev) => moveLinkInQueue(prev, id, direction));
  }, []);

  const handleRenameLinkQueueItem = useCallback((id: string, nextTitle: string) => {
    setLinkQueueItems((prev) => updateLinkFilename(prev, id, nextTitle));
  }, []);

  return {
    linkQueueItems,
    taskGalleriesById,
    activeViewedTaskId,
    setActiveViewedTaskId,
    linkQueueActionMode,
    setLinkQueueActionMode,
    linkQueueFollowLinkedPages,
    setLinkQueueFollowLinkedPages,
    linkQueueDelayMs,
    setLinkQueueDelayMs,
    isLinkQueueRunning,
    isLinkQueuePaused,
    activeLinkQueueItemId,
    linkQueueSaveDirHandle,
    linkQueueSupportsFolderPicker,
    handleAddLinksToQueue,
    handleLoadSampleLinks,
    handlePickLinkQueueFolder,
    handleClearLinkQueueFolder,
    handleViewSingleTaskGallery,
    handleViewCombinedTaskGalleries,
    handleDownloadSingleTaskZip,
    handleStartLinkQueueAll,
    handleDownloadNextQueuedLink,
    handleDownloadSingleQueuedLink,
    handlePauseLinkQueue,
    handleResumeLinkQueue,
    handleStopLinkQueue,
    handleRetryFailedLinkQueue,
    handleResetAllLinkQueue,
    handleClearDoneLinkQueue,
    handleClearAllLinkQueue,
    handleExportLinkQueue,
    handleRemoveLinkQueueItem,
    handleMoveLinkQueueItem,
    handleRenameLinkQueueItem,
  };
}
