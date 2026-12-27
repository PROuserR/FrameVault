'use client';

import { useState, useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { ExtractorMode } from '@/components/scraper/ScraperControls';
import {
  isBlankOrPlaceholderUrl,
  type FaceScanResult,
  type ScrapedImage,
} from '@/utils/scraper/scraperLogic';
import { triggerBlobDownload } from '@/utils/scraper/downloader';
import type { NotificationInput } from '@/utils/core/notificationLogic';
import { fetchApiJson } from '@/utils/core/safeFetchJson';
import { tryCaptureBrowserPreviewDataUrl } from '@/utils/core/clientImageCache';
import { loadCustomLlmSettings, usesCustomEndpointLlm } from '@/utils/assistant/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from '@/utils/assistant/customLlmClient';
import type { RatingMap, TriageMap } from '@/utils/gallery/galleryTriageLogic';

export interface InstagramContinuationState {
  profileUrl: string;
  userId?: string;
  nextCursor?: string;
  nextMaxId?: string;
  hasMore: boolean;
  totalProfilePosts?: number;
}

export interface FaceScanStatusState {
  isScanning: boolean;
  scanned: number;
  total: number;
  error: string | null;
}

export interface QuickHandoffRefValue {
  toEditor: (items: ScrapedImage[]) => void;
  toGif: (items: ScrapedImage[]) => void;
  toImageGen: (items: ScrapedImage[]) => void;
}

export interface UseCaptureActionsOptions {
  relayUrl: string;
  instagramSession: string;
  instagramMaxPosts: number;
  sourceUrl: string;
  discoverNestedRef: MutableRefObject<
    ((
      parentUrl: string,
      options?: {
        sameOriginOnly?: boolean;
        maxGalleries?: number;
        followLinkedPages?: boolean;
        autoScrape?: boolean;
      }
    ) => Promise<void>) | null
  >;
  resetNestedState: () => void;
  faceScanAbortRef: MutableRefObject<AbortController | null>;
  faceScanMapRef: MutableRefObject<Record<string, FaceScanResult>>;
  setFaceScanMap: Dispatch<SetStateAction<Record<string, FaceScanResult>>>;
  setFaceScanStatus: Dispatch<SetStateAction<FaceScanStatusState>>;
  setImages: Dispatch<SetStateAction<ScrapedImage[]>>;
  setPageTitle: Dispatch<SetStateAction<string>>;
  setSourceUrl: Dispatch<SetStateAction<string>>;
  setUnshrunkCount: Dispatch<SetStateAction<number>>;
  setIsGeoBlocked: Dispatch<SetStateAction<boolean>>;
  setGeoNotice: (message: string | null) => void;
  setIsInstagramLoginRequired: Dispatch<SetStateAction<boolean>>;
  instagramContinuation: InstagramContinuationState | null;
  setInstagramContinuation: Dispatch<SetStateAction<InstagramContinuationState | null>>;
  setRequestedMode: Dispatch<SetStateAction<ExtractorMode | null>>;
  setTriageMap: Dispatch<SetStateAction<TriageMap>>;
  setRatingMap: Dispatch<SetStateAction<RatingMap>>;
  setSelectedImage: Dispatch<SetStateAction<ScrapedImage | null>>;
  setErrorMessage: (message: string | null) => void;
  showToast: (message: string, options?: Omit<NotificationInput, 'message'>) => void;
  quickHandoffRef: MutableRefObject<QuickHandoffRefValue>;
}

export function useCaptureActions({
  relayUrl,
  instagramSession,
  instagramMaxPosts,
  sourceUrl,
  discoverNestedRef,
  resetNestedState,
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
  instagramContinuation,
  setInstagramContinuation,
  setRequestedMode,
  setTriageMap,
  setRatingMap,
  setSelectedImage,
  setErrorMessage,
  showToast,
  quickHandoffRef,
}: UseCaptureActionsOptions) {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMorePosts, setIsLoadingMorePosts] = useState<boolean>(false);
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

  const applyScrapeResponse = useCallback(
    (data: any, fallbackUrl: string, successLabel?: string) => {
      const nextImages: ScrapedImage[] = data.images || [];
      setImages(nextImages);
      setPageTitle(data.pageTitle || fallbackUrl);
      setSourceUrl(data.url || fallbackUrl);
      setUnshrunkCount(data.stats?.unshrunkCount || 0);
      setIsGeoBlocked(Boolean(data.geoBlocked));
      setGeoNotice(data.notice || null);
      setTriageMap({});
      setRatingMap({});
      if (data.sessionExpired || data.loginRequired) {
        setIsInstagramLoginRequired(true);
      }

      if (data.hasMore && (data.nextCursor || data.nextMaxId)) {
        setInstagramContinuation({
          profileUrl: data.url || fallbackUrl,
          userId: data.userId,
          nextCursor: data.nextCursor,
          nextMaxId: data.nextMaxId,
          hasMore: true,
          totalProfilePosts: data.totalProfilePosts,
        });
      } else {
        setInstagramContinuation(null);
      }

      if (nextImages.length > 0 && !data.sessionExpired) {
        const handoffSlice = nextImages.slice(0, 12);
        showToast(
          successLabel ||
            `Successfully extracted ${nextImages.length} images (${data.stats?.unshrunkCount || 0} upgraded to master full-res)!`,
          {
            actions: [
              {
                id: 'handoff-editor',
                label: 'Photo Editor',
                variant: 'primary',
                onClick: () => quickHandoffRef.current.toEditor(handoffSlice),
              },
              {
                id: 'handoff-gif',
                label: 'GIF89a',
                onClick: () => quickHandoffRef.current.toGif(handoffSlice),
              },
              {
                id: 'handoff-ai-edit',
                label: 'AI Edit',
                onClick: () => quickHandoffRef.current.toImageGen(handoffSlice),
              },
            ],
          }
        );
      }
    },
    [
      quickHandoffRef,
      setGeoNotice,
      setImages,
      setInstagramContinuation,
      setIsGeoBlocked,
      setIsInstagramLoginRequired,
      setPageTitle,
      setRatingMap,
      setSourceUrl,
      setTriageMap,
      setUnshrunkCount,
      showToast,
    ]
  );

  const handleScrape = useCallback(
    async (
      url: string,
      customHtml?: string,
      followLinkedPages?: boolean,
      relayOverride?: string,
      igOptions?: { sessionCookie?: string; maxPosts?: number }
    ) => {
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      resetNestedState();
      setIsLoading(true);
      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);

      const effectiveRelay = relayOverride !== undefined ? relayOverride : relayUrl;
      const effectiveSession =
        igOptions?.sessionCookie !== undefined ? igOptions.sessionCookie : instagramSession;
      const effectiveMaxPosts =
        igOptions?.maxPosts !== undefined ? igOptions.maxPosts : instagramMaxPosts;

      try {
        const { ok, data, error } = await fetchApiJson('/api/scrape', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            customHtml,
            followLinkedPages: followLinkedPages ?? true,
            relayUrl: effectiveRelay?.trim() || undefined,
            instagramSession: effectiveSession?.trim() || undefined,
            maxPosts: effectiveMaxPosts,
          }),
        });

        if (!ok || !data) {
          if (data?.geoBlocked) setIsGeoBlocked(true);
          if (data?.loginRequired || data?.instagramProfile || /instagram\.com|^@/i.test(url)) {
            setIsInstagramLoginRequired(true);
          }
          throw new Error(data?.error || error || 'Failed to extract images from target webpage.');
        }

        if (
          data.suggestedNestedHub &&
          (data.suggestedNestedCount ?? 0) >= 2 &&
          !customHtml &&
          (followLinkedPages ?? true) &&
          discoverNestedRef.current
        ) {
          setRequestedMode('nested');
          void discoverNestedRef.current(url, {
            sameOriginOnly: true,
            maxGalleries: 30,
            followLinkedPages: true,
            autoScrape: true,
          });
          return;
        }

        applyScrapeResponse(data, url);
      } catch (err: any) {
        setErrorMessage(err.message || 'An unexpected error occurred while scraping.');
      } finally {
        setIsLoading(false);
      }
    },
    [
      applyScrapeResponse,
      discoverNestedRef,
      faceScanAbortRef,
      faceScanMapRef,
      instagramMaxPosts,
      instagramSession,
      relayUrl,
      resetNestedState,
      setErrorMessage,
      setFaceScanMap,
      setFaceScanStatus,
      setGeoNotice,
      setIsGeoBlocked,
      setIsInstagramLoginRequired,
      setRequestedMode,
    ]
  );

  const handleFetchInstagramProfile = useCallback(
    async (profileUrl: string, sessionCookie?: string, maxPosts?: number) => {
      faceScanAbortRef.current?.abort();
      faceScanMapRef.current = {};
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      resetNestedState();
      setIsLoading(true);
      setErrorMessage(null);
      setGeoNotice(null);
      setIsInstagramLoginRequired(false);
      setInstagramContinuation(null);

      try {
        const { ok, data, error } = await fetchApiJson('/api/instagram/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profileUrl,
            sessionCookie: (sessionCookie ?? instagramSession).trim() || undefined,
            maxPosts: maxPosts ?? instagramMaxPosts,
            relayUrl: relayUrl.trim() || undefined,
          }),
        });

        if (!ok || !data) {
          setIsInstagramLoginRequired(true);
          throw new Error(data?.error || error || 'Failed to fetch Instagram profile photos.');
        }

        const count = (data.images || []).length;
        applyScrapeResponse(data, profileUrl, `Fetched ${count} full-resolution Instagram photos!`);
      } catch (err: any) {
        setErrorMessage(err.message || 'Instagram profile fetch failed.');
      } finally {
        setIsLoading(false);
      }
    },
    [
      applyScrapeResponse,
      faceScanAbortRef,
      faceScanMapRef,
      instagramMaxPosts,
      instagramSession,
      relayUrl,
      resetNestedState,
      setErrorMessage,
      setFaceScanMap,
      setFaceScanStatus,
      setGeoNotice,
      setInstagramContinuation,
      setIsInstagramLoginRequired,
    ]
  );

  const handleLoadMoreInstagramPosts = useCallback(async () => {
    if (!instagramContinuation || isLoadingMorePosts || isLoading) return;
    setIsLoadingMorePosts(true);
    setErrorMessage(null);

    try {
      const { ok, data, error } = await fetchApiJson('/api/instagram/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileUrl: instagramContinuation.profileUrl,
          sessionCookie: instagramSession.trim() || undefined,
          maxPosts: instagramMaxPosts,
          relayUrl: relayUrl.trim() || undefined,
          resumeUserId: instagramContinuation.userId,
          resumeCursor: instagramContinuation.nextCursor,
          resumeMaxId: instagramContinuation.nextMaxId,
        }),
      });

      if (!ok || !data) {
        throw new Error(data?.error || error || 'Could not load next batch of Instagram posts.');
      }

      const incoming: ScrapedImage[] = data.images || [];
      let addedCount = 0;

      setImages((prev) => {
        const seen = new Set(prev.map((img) => img.fullUrl));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.fullUrl)) {
            seen.add(item.fullUrl);
            merged.push({ ...item, id: `ig_${merged.length + 1}` });
            addedCount++;
          }
        }
        setUnshrunkCount(merged.filter((i) => i.isUnshrunk).length);
        return merged;
      });

      if (data.notice) setGeoNotice(data.notice);
      if (data.sessionExpired || data.loginRequired) {
        setIsInstagramLoginRequired(true);
      }

      if (data.hasMore && (data.nextCursor || data.nextMaxId) && addedCount > 0) {
        setInstagramContinuation({
          profileUrl: instagramContinuation.profileUrl,
          userId: data.userId || instagramContinuation.userId,
          nextCursor: data.nextCursor,
          nextMaxId: data.nextMaxId,
          hasMore: true,
          totalProfilePosts: data.totalProfilePosts || instagramContinuation.totalProfilePosts,
        });
      } else {
        setInstagramContinuation(null);
      }

      if (addedCount > 0) {
        showToast(`Loaded ${addedCount} more full-res Instagram photos!`);
      } else {
        showToast('No additional new photos returned for this cursor.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load next Instagram posts.');
    } finally {
      setIsLoadingMorePosts(false);
    }
  }, [
    instagramContinuation,
    instagramMaxPosts,
    instagramSession,
    isLoading,
    isLoadingMorePosts,
    relayUrl,
    setErrorMessage,
    setGeoNotice,
    setImages,
    setInstagramContinuation,
    setIsInstagramLoginRequired,
    setUnshrunkCount,
    showToast,
  ]);

  const handleDeepResolve = useCallback(
    async (image: ScrapedImage) => {
      if (!image.linkedPageUrl) return;
      try {
        const { ok, data, error } = await fetchApiJson('/api/deep-resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            linkedPageUrl: image.linkedPageUrl,
            relayUrl: relayUrl.trim() || undefined,
          }),
        });
        if (ok && data?.url) {
          setImages((prev) =>
            prev.map((img) =>
              img.id === image.id
                ? {
                    ...img,
                    fullUrl: data.url,
                    isUnshrunk: true,
                    unshrinkMethod: data.method,
                    deepScraped: true,
                    width: data.width || img.width,
                    height: data.height || img.height,
                  }
                : img
            )
          );
          setSelectedImage((current) =>
            current && current.id === image.id
              ? {
                  ...current,
                  fullUrl: data.url,
                  isUnshrunk: true,
                  unshrinkMethod: data.method,
                  deepScraped: true,
                  width: data.width || current.width,
                  height: data.height || current.height,
                }
              : current
          );
          showToast('Successfully resolved master image from linked webpage!');
        } else {
          throw new Error(data?.error || error || 'Failed to extract full resolution');
        }
      } catch (err: any) {
        setErrorMessage(`Deep resolve error: ${err.message}`);
      }
    },
    [relayUrl, setErrorMessage, setImages, setSelectedImage, showToast]
  );

  const handleScanHumanFaces = useCallback(
    async (targetImages: ScrapedImage[]): Promise<boolean> => {
      const currentMap = faceScanMapRef.current;
      const toScan = targetImages.filter(
        (img) =>
          !isBlankOrPlaceholderUrl(img.thumbnailUrl || img.fullUrl) &&
          (!currentMap[img.id] || Boolean(currentMap[img.id]?.error))
      );

      if (toScan.length === 0) {
        const usableCount = targetImages.filter((img) => {
          const entry = currentMap[img.id];
          return entry && !entry.error;
        }).length;
        if (targetImages.length > 0 && usableCount === 0) {
          const msg =
            'No scraped images could be inspected (blank placeholders or unavailable URLs).';
          setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: msg });
          return false;
        }
        return true;
      }

      faceScanAbortRef.current?.abort();
      const abortController = new AbortController();
      faceScanAbortRef.current = abortController;

      setErrorMessage(null);
      setFaceScanStatus({
        isScanning: true,
        scanned: 0,
        total: toScan.length,
        error: null,
      });

      const BATCH_SIZE = 10;
      let scannedSoFar = 0;
      const accumulatedResults: Record<string, FaceScanResult> = { ...currentMap };

      const activeCustomLlm = loadCustomLlmSettings();

      const sendFaceScanChunk = async (
        chunkItems: Array<{ img: ScrapedImage; previewDataUrl?: string }>
      ) => {
        if (usesCustomEndpointLlm(activeCustomLlm.provider)) {
          for (const { img, previewDataUrl } of chunkItems) {
            if (abortController.signal.aborted) return false;
            try {
              const targetUrl =
                previewDataUrl ||
                img.thumbnailUrl ||
                img.fullUrl ||
                img.fallbackUrl ||
                '';
              const dataUrl = await ensureImageDataUrlInBrowser(targetUrl, 512);
              const verdict = await scanHumanFaceWithCustomLlm(activeCustomLlm, {
                id: img.id,
                imageDataUrl: dataUrl,
                signal: abortController.signal,
              });
              accumulatedResults[img.id] = {
                hasHumanFace: verdict.hasHumanFace,
                faceCount: verdict.faceCount,
                confidence: verdict.confidence,
                subjectSummary: verdict.subjectSummary,
                error: verdict.error,
              };
            } catch (scanErr: any) {
              accumulatedResults[img.id] = {
                hasHumanFace: false,
                faceCount: 0,
                confidence: 0,
                subjectSummary: '',
                error: scanErr?.message || 'Failed to inspect image with custom LLM',
              };
            }
          }
          const snapshot = { ...accumulatedResults };
          faceScanMapRef.current = snapshot;
          setFaceScanMap(snapshot);
          return true;
        }

        const { ok, data, error } = await fetchApiJson('/api/ai/human-face-filter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: chunkItems.map(({ img, previewDataUrl }) => ({
              id: img.id,
              url: img.fullUrl || img.thumbnailUrl || img.fallbackUrl || '',
              thumbnailUrl: img.thumbnailUrl,
              fallbackUrl: img.fallbackUrl,
              linkedPageUrl: img.linkedPageUrl,
              filename: img.filename,
              referer: img.galleryUrl || sourceUrl || undefined,
              previewDataUrl,
            })),
            referer: sourceUrl || undefined,
            relayUrl: relayUrl.trim() || undefined,
          }),
          signal: abortController.signal,
        });

        if (abortController.signal.aborted) return false;

        if (!ok || !data || !Array.isArray(data.results)) {
          throw new Error(data?.error || error || 'AI face detection failed.');
        }

        for (const row of data.results as Array<FaceScanResult & { id: string }>) {
          if (row && typeof row.id === 'string') {
            accumulatedResults[row.id] = {
              hasHumanFace: Boolean(row.hasHumanFace),
              faceCount: Number(row.faceCount || 0),
              confidence: Number(row.confidence || 0),
              subjectSummary: String(row.subjectSummary || ''),
              error: row.error,
            };
          }
        }
        const snapshot = { ...accumulatedResults };
        faceScanMapRef.current = snapshot;
        setFaceScanMap(snapshot);

        return true;
      };

      try {
        for (let i = 0; i < toScan.length; i += BATCH_SIZE) {
          if (abortController.signal.aborted) return false;
          const chunk = toScan.slice(i, i + BATCH_SIZE);
          const preloadedChunk = await Promise.all(
            chunk.map(async (img) => ({
              img,
              previewDataUrl: await tryCaptureBrowserPreviewDataUrl(img),
            }))
          );
          const continued = await sendFaceScanChunk(preloadedChunk);
          if (!continued || abortController.signal.aborted) return false;

          scannedSoFar += chunk.length;
          setFaceScanStatus({
            isScanning: true,
            scanned: Math.min(scannedSoFar, toScan.length),
            total: toScan.length,
            error: null,
          });
        }

        const failedFetchItems = toScan.filter((img) => Boolean(accumulatedResults[img.id]?.error));
        if (failedFetchItems.length > 0 && !abortController.signal.aborted) {
          const browserFallbackEntries = await Promise.all(
            failedFetchItems.map(async (img) => ({
              img,
              previewDataUrl: await tryCaptureBrowserPreviewDataUrl(img),
            }))
          );
          const recoverable = browserFallbackEntries.filter(
            (entry): entry is { img: ScrapedImage; previewDataUrl: string } =>
              Boolean(entry.previewDataUrl)
          );
          for (let i = 0; i < recoverable.length; i += BATCH_SIZE) {
            if (abortController.signal.aborted) return false;
            const retryChunk = recoverable.slice(i, i + BATCH_SIZE);
            await sendFaceScanChunk(retryChunk);
          }
        }

        if (faceScanAbortRef.current === abortController) {
          faceScanAbortRef.current = null;
        }

        const inspectedOkCount = targetImages.filter(
          (img) => accumulatedResults[img.id] && !accumulatedResults[img.id].error
        ).length;
        const fetchErrorCount = targetImages.filter((img) =>
          Boolean(accumulatedResults[img.id]?.error)
        ).length;

        if (inspectedOkCount === 0 && fetchErrorCount > 0) {
          const blockMsg =
            'Could not download the scraped images on the server to run AI face filtering (remote host blocked access or images failed to decode). Try using a Relay URL or Open-Tab Harvester.';
          setFaceScanStatus({
            isScanning: false,
            scanned: toScan.length,
            total: toScan.length,
            error: blockMsg,
          });
          setErrorMessage(blockMsg);
          return false;
        }

        const partialWarning =
          fetchErrorCount > 0
            ? `${fetchErrorCount} scraped image${fetchErrorCount === 1 ? '' : 's'} could not be fetched for AI inspection and ${fetchErrorCount === 1 ? 'was' : 'were'} excluded.`
            : null;

        setFaceScanStatus({
          isScanning: false,
          scanned: toScan.length,
          total: toScan.length,
          error: partialWarning,
        });

        const matchedFaces = targetImages.filter(
          (img) =>
            accumulatedResults[img.id] &&
            !accumulatedResults[img.id].error &&
            accumulatedResults[img.id].hasHumanFace
        ).length;
        const excludedCount = targetImages.filter(
          (img) =>
            accumulatedResults[img.id] &&
            (!accumulatedResults[img.id].hasHumanFace || Boolean(accumulatedResults[img.id].error))
        ).length;
        showToast(
          `AI face filter complete: kept ${matchedFaces} with human faces, excluded ${excludedCount} without faces.`
        );
        return true;
      } catch (err: any) {
        if (abortController.signal.aborted || err?.name === 'AbortError') {
          return false;
        }
        const msg = err?.message || 'AI human-face scan failed.';
        setFaceScanStatus({
          isScanning: false,
          scanned: scannedSoFar,
          total: toScan.length,
          error: msg,
        });
        setErrorMessage(msg);
        return false;
      }
    },
    [
      faceScanAbortRef,
      faceScanMapRef,
      relayUrl,
      setErrorMessage,
      setFaceScanMap,
      setFaceScanStatus,
      showToast,
      sourceUrl,
    ]
  );

  const handleExportProjectZip = useCallback(async () => {
    setIsExportingZip(true);
    try {
      const response = await fetch('/api/export-full-project');
      if (!response.ok) throw new Error('Failed to create project archive.');

      const blob = await response.blob();
      triggerBlobDownload(blob, 'ultimate_image_processor_codebase.zip');
      showToast('Full codebase exported successfully as ready-to-run ZIP!');
    } catch (err: any) {
      setErrorMessage(`Export failed: ${err.message}`);
    } finally {
      setIsExportingZip(false);
    }
  }, [setErrorMessage, showToast]);

  return {
    isLoading,
    isLoadingMorePosts,
    isExportingZip,
    applyScrapeResponse,
    handleScrape,
    handleFetchInstagramProfile,
    handleLoadMoreInstagramPosts,
    handleDeepResolve,
    handleScanHumanFaces,
    handleExportProjectZip,
  };
}
