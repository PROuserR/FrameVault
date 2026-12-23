'use client';

import {
  useState,
  useRef,
  useCallback,
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { NestedDiscoverOptions } from '@/components/scraper/ScraperControls';
import type { NestedCrawlProgressState } from '@/components/scraper/NestedGalleryQueue';
import {
  mergeNestedGalleryResults,
  type DiscoveredGallery,
  type NestedGalleryRunInput,
  type NestedGallerySummary,
} from '@/utils/scraper/nestedGalleryLogic';
import type { FaceScanResult, ScrapedImage } from '@/utils/scraper/scraperLogic';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import type { NotificationInput } from '@/utils/core/notificationLogic';

interface UseNestedCrawlerOptions {
  relayUrl: string;
  nestedAbortRef: MutableRefObject<AbortController | null>;
  faceScanAbortRef: MutableRefObject<AbortController | null>;
  faceScanMapRef: MutableRefObject<Record<string, FaceScanResult>>;
  setFaceScanMap: Dispatch<SetStateAction<Record<string, FaceScanResult>>>;
  setFaceScanStatus: Dispatch<
    SetStateAction<{
      isScanning: boolean;
      scanned: number;
      total: number;
      error: string | null;
    }>
  >;
  setImages: Dispatch<SetStateAction<ScrapedImage[]>>;
  setPageTitle: Dispatch<SetStateAction<string>>;
  setSourceUrl: Dispatch<SetStateAction<string>>;
  setUnshrunkCount: Dispatch<SetStateAction<number>>;
  setIsGeoBlocked: Dispatch<SetStateAction<boolean>>;
  setGeoNotice: (message: string | null) => void;
  setIsInstagramLoginRequired: Dispatch<SetStateAction<boolean>>;
  setInstagramContinuation: Dispatch<
    SetStateAction<{
      profileUrl: string;
      userId?: string;
      nextCursor?: string;
      nextMaxId?: string;
      hasMore: boolean;
      totalProfilePosts?: number;
    } | null>
  >;
  setErrorMessage: (message: string | null) => void;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
}

export function useNestedCrawler({
  relayUrl,
  nestedAbortRef,
  faceScanAbortRef,
  faceScanMapRef,
  setFaceScanMap,
  setFaceScanStatus,
  setImages,
  setPageTitle,
  setSourceUrl,
  setUnshrunkCount,
  setIsGeoBlocked,
  setGeoNotice,
  setIsInstagramLoginRequired,
  setInstagramContinuation,
  setErrorMessage,
  showToast,
}: UseNestedCrawlerOptions) {
  const [nestedDiscovery, setNestedDiscovery] = useState<{
    parentUrl: string;
    parentTitle: string;
    galleries: DiscoveredGallery[];
    followLinkedPages: boolean;
  } | null>(null);
  const [selectedNestedIds, setSelectedNestedIds] = useState<Set<string>>(new Set());
  const [isDiscoveringNested, setIsDiscoveringNested] = useState<boolean>(false);
  const [nestedCrawlProgress, setNestedCrawlProgress] = useState<NestedCrawlProgressState>({
    isCrawling: false,
    completedCount: 0,
    totalCount: 0,
    extractedImagesCount: 0,
    statusById: {},
  });
  const [nestedSummaries, setNestedSummaries] = useState<NestedGallerySummary[]>([]);
  const discoverNestedRef = useRef<
    ((url: string, options: NestedDiscoverOptions) => Promise<void>) | null
  >(null);

  const crawlNestedGalleries = useCallback(
    async (
      galleriesToCrawl: DiscoveredGallery[],
      parentUrl: string,
      parentTitle: string,
      followLinkedPages: boolean
    ) => {
      if (galleriesToCrawl.length === 0) return;

      nestedAbortRef.current?.abort();
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      const abortController = new AbortController();
      nestedAbortRef.current = abortController;

      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);
      setInstagramContinuation(null);
      setImages([]);
      setNestedSummaries([]);
      setPageTitle(parentTitle || parentUrl);
      setSourceUrl(parentUrl);
      setUnshrunkCount(0);

      const initialStatuses: NestedCrawlProgressState['statusById'] = {};
      for (const g of galleriesToCrawl) {
        initialStatuses[g.id] = { status: 'queued' };
      }

      setNestedCrawlProgress({
        isCrawling: true,
        completedCount: 0,
        totalCount: galleriesToCrawl.length,
        activeTitle: galleriesToCrawl[0]?.title,
        extractedImagesCount: 0,
        statusById: initialStatuses,
      });

      const runByIndex: (NestedGalleryRunInput | null)[] = new Array(
        galleriesToCrawl.length
      ).fill(null);
      let completedCount = 0;
      let anyGeoBlocked = false;
      let cursor = 0;

      const worker = async () => {
        while (!abortController.signal.aborted) {
          const idx = cursor++;
          if (idx >= galleriesToCrawl.length) break;

          const gal = galleriesToCrawl[idx];
          setNestedCrawlProgress((prev) => ({
            ...prev,
            activeTitle: gal.title,
            statusById: {
              ...prev.statusById,
              [gal.id]: { status: 'crawling' },
            },
          }));

          try {
            const resp = await fetch('/api/scrape', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: gal.url,
                followLinkedPages,
                relayUrl: relayUrl.trim() || undefined,
              }),
              signal: abortController.signal,
            });

            const data = await resp.json().catch(() => null);

            if (resp.ok && data && Array.isArray(data.images)) {
              if (data.geoBlocked) anyGeoBlocked = true;
              runByIndex[idx] = {
                gallery: gal,
                result: {
                  url: data.url || gal.url,
                  pageTitle: data.pageTitle || gal.title,
                  images: data.images,
                  stats: data.stats || {
                    totalFound: data.images.length,
                    unshrunkCount: 0,
                    formats: {},
                  },
                },
                geoBlocked: Boolean(data.geoBlocked),
              };
            } else {
              if (data?.geoBlocked) anyGeoBlocked = true;
              runByIndex[idx] = {
                gallery: gal,
                result: null,
                error: data?.error || `HTTP ${resp.status}`,
                geoBlocked: Boolean(data?.geoBlocked),
              };
            }
          } catch (err: any) {
            if (abortController.signal.aborted || err?.name === 'AbortError') {
              break;
            }
            runByIndex[idx] = {
              gallery: gal,
              result: null,
              error: err?.message || 'Network failure',
            };
          }

          if (abortController.signal.aborted) break;

          completedCount++;
          const completedRuns = runByIndex.filter(
            (r): r is NestedGalleryRunInput => r !== null
          );
          const merged = mergeNestedGalleryResults(parentUrl, parentTitle, completedRuns);

          setImages(merged.images);
          setPageTitle(merged.pageTitle);
          setSourceUrl(merged.url);
          setUnshrunkCount(merged.stats.unshrunkCount);
          setNestedSummaries(merged.galleries);

          const finishedRun = runByIndex[idx];
          const finishedCount = finishedRun?.result?.images?.length ?? 0;
          setNestedCrawlProgress((prev) => ({
            ...prev,
            completedCount,
            extractedImagesCount: merged.images.length,
            statusById: {
              ...prev.statusById,
              [gal.id]:
                finishedRun && finishedRun.result && !finishedRun.error
                  ? { status: 'completed', count: finishedCount }
                  : {
                      status: 'failed',
                      error: finishedRun?.error || 'Extraction failed',
                    },
            },
          }));
        }
      };

      const concurrency = Math.min(4, galleriesToCrawl.length);
      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      if (nestedAbortRef.current === abortController) {
        nestedAbortRef.current = null;
      }

      const finalRuns = runByIndex.filter((r): r is NestedGalleryRunInput => r !== null);
      const finalMerged = mergeNestedGalleryResults(parentUrl, parentTitle, finalRuns);

      setImages(finalMerged.images);
      setPageTitle(finalMerged.pageTitle);
      setSourceUrl(finalMerged.url);
      setUnshrunkCount(finalMerged.stats.unshrunkCount);
      setNestedSummaries(finalMerged.galleries);
      if (anyGeoBlocked) {
        setIsGeoBlocked(true);
      }

      setNestedCrawlProgress((prev) => ({
        ...prev,
        isCrawling: false,
        activeTitle: undefined,
        completedCount,
        extractedImagesCount: finalMerged.images.length,
      }));

      if (abortController.signal.aborted) {
        showToast(
          `Stopped nested crawl (${finalMerged.images.length} images kept from ${finalMerged.stats.completedGalleries} galleries).`
        );
      } else if (finalMerged.images.length > 0) {
        showToast(
          `Extracted ${finalMerged.images.length} full-res images across ${finalMerged.stats.completedGalleries} nested galleries (${finalMerged.stats.unshrunkCount} upgraded to master full-res)!`
        );
      } else {
        setErrorMessage(
          'Could not extract images from the selected child galleries. Try toggling "Follow Linked Detail Webpages" or configuring a Relay URL.'
        );
      }
    },
    [
      faceScanAbortRef,
      faceScanMapRef,
      nestedAbortRef,
      relayUrl,
      setErrorMessage,
      setFaceScanMap,
      setFaceScanStatus,
      setGeoNotice,
      setImages,
      setInstagramContinuation,
      setIsGeoBlocked,
      setIsInstagramLoginRequired,
      setPageTitle,
      setSourceUrl,
      setUnshrunkCount,
      showToast,
    ]
  );

  const handleDiscoverNestedGalleries = useCallback(
    async (url: string, options: NestedDiscoverOptions) => {
      nestedAbortRef.current?.abort();
      setIsDiscoveringNested(true);
      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);
      setInstagramContinuation(null);

      try {
        const { ok, data, error } = await fetchApiJson('/api/scrape/discover-galleries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            relayUrl: relayUrl.trim() || undefined,
            urlPatternFilter: options.urlPatternFilter || '',
            sameOriginOnly: options.sameOriginOnly,
            maxGalleries: options.maxGalleries,
          }),
        });

        if (!ok || !data) {
          if (data?.geoBlocked) setIsGeoBlocked(true);
          throw new Error(
            data?.error || error || 'Failed to discover child galleries from webpage.'
          );
        }

        const discovered: DiscoveredGallery[] = data.galleries || [];
        const resolvedParentUrl = data.parentUrl || url;
        const resolvedParentTitle = data.parentTitle || url;

        setNestedDiscovery({
          parentUrl: resolvedParentUrl,
          parentTitle: resolvedParentTitle,
          galleries: discovered,
          followLinkedPages: options.followLinkedPages,
        });
        setSelectedNestedIds(new Set(discovered.map((g) => g.id)));
        setNestedSummaries([]);
        setNestedCrawlProgress({
          isCrawling: false,
          completedCount: 0,
          totalCount: discovered.length,
          extractedImagesCount: 0,
          statusById: {},
        });

        if (discovered.length === 0) {
          setGeoNotice(
            data.notice ||
              'No child gallery URLs were detected on this webpage. Try unchecking "Same domain only" or adding a custom URL filter.'
          );
          return;
        }

        if (options.autoScrape) {
          setIsDiscoveringNested(false);
          await crawlNestedGalleries(
            discovered,
            resolvedParentUrl,
            resolvedParentTitle,
            options.followLinkedPages
          );
          return;
        }

        showToast(
          `Discovered ${discovered.length} child galleries on ${resolvedParentTitle}. Select galleries to scrape.`
        );
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to discover nested galleries.');
      } finally {
        setIsDiscoveringNested(false);
      }
    },
    [
      crawlNestedGalleries,
      nestedAbortRef,
      relayUrl,
      setErrorMessage,
      setGeoNotice,
      setInstagramContinuation,
      setIsGeoBlocked,
      setIsInstagramLoginRequired,
      showToast,
    ]
  );

  useEffect(() => {
    discoverNestedRef.current = handleDiscoverNestedGalleries;
  }, [handleDiscoverNestedGalleries]);

  const handleToggleNestedSelect = useCallback((id: string) => {
    setSelectedNestedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectAllNested = useCallback(() => {
    if (!nestedDiscovery) return;
    setSelectedNestedIds((prev) =>
      prev.size === nestedDiscovery.galleries.length
        ? new Set()
        : new Set(nestedDiscovery.galleries.map((g) => g.id))
    );
  }, [nestedDiscovery]);

  const handleScrapeSelectedNested = useCallback(() => {
    if (!nestedDiscovery) return;
    const targets = nestedDiscovery.galleries.filter((g) => selectedNestedIds.has(g.id));
    if (targets.length === 0) return;
    void crawlNestedGalleries(
      targets,
      nestedDiscovery.parentUrl,
      nestedDiscovery.parentTitle,
      nestedDiscovery.followLinkedPages
    );
  }, [crawlNestedGalleries, nestedDiscovery, selectedNestedIds]);

  const handleCancelNestedCrawl = useCallback(() => {
    nestedAbortRef.current?.abort();
  }, [nestedAbortRef]);

  const handleClearNestedQueue = useCallback(() => {
    nestedAbortRef.current?.abort();
    setNestedDiscovery(null);
    setSelectedNestedIds(new Set());
    setNestedCrawlProgress({
      isCrawling: false,
      completedCount: 0,
      totalCount: 0,
      extractedImagesCount: 0,
      statusById: {},
    });
  }, [nestedAbortRef]);

  const resetNestedState = useCallback(() => {
    nestedAbortRef.current?.abort();
    setNestedDiscovery(null);
    setSelectedNestedIds(new Set());
    setNestedSummaries([]);
    setNestedCrawlProgress({
      isCrawling: false,
      completedCount: 0,
      totalCount: 0,
      extractedImagesCount: 0,
      statusById: {},
    });
  }, [nestedAbortRef]);

  return {
    nestedDiscovery,
    setNestedDiscovery,
    selectedNestedIds,
    isDiscoveringNested,
    nestedCrawlProgress,
    nestedSummaries,
    setNestedSummaries,
    discoverNestedRef,
    crawlNestedGalleries,
    handleDiscoverNestedGalleries,
    handleToggleNestedSelect,
    handleSelectAllNested,
    handleScrapeSelectedNested,
    handleCancelNestedCrawl,
    handleClearNestedQueue,
    resetNestedState,
  };
}
