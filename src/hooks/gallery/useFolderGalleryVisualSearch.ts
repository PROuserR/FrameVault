'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getGalleryMediaKind,
  type FolderGalleryItem,
} from '@/utils/gallery/folderGalleryLogic';
import type { FolderBrowseMode } from '@/utils/gallery/folderTreeLogic';
import {
  clearVisualSearchIndex,
  extractGalleryFileIdFromUrl,
  fetchVisualIndexStats,
  prepareGalleryItemsForVisualSearch,
  runVisualSearchRequest,
} from '@/utils/gallery/visualSearchClient';
import {
  DEFAULT_VISUAL_SEARCH_MIN_SCORE,
  matchesVisualSearchMinScore,
  type VisualSearchEngine,
  type VisualSearchIndexStats,
  type VisualSearchMatch,
  type VisualSearchMode,
} from '@/utils/gallery/visualSearchLogic';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
  type CustomLlmSettings,
} from '@/utils/assistant/customLlmConfig';
import { resolveLocalLlmVisualBackend } from '@/utils/gallery/localLlmVisualSearchLogic';
import {
  preIndexWithLocalLlm,
  runLocalLlmVisualSearch,
  type LocalLlmVisualProgress,
} from '@/utils/gallery/localLlmVisualSearch';
import type {
  VisualReferencePreview,
  VisualSearchActiveSummary,
} from '@/components/gallery/GalleryVisualSearchBar';

interface UseFolderGalleryVisualSearchParams {
  items: FolderGalleryItem[];
  itemsRef: React.MutableRefObject<FolderGalleryItem[]>;
  browseMode: FolderBrowseMode;
  setBrowseMode: React.Dispatch<React.SetStateAction<FolderBrowseMode>>;
  setIncludeNestedInFolder: React.Dispatch<React.SetStateAction<boolean>>;
  onNotify?: (msg: string) => void;
}

export function useFolderGalleryVisualSearch({
  items,
  itemsRef,
  browseMode,
  setBrowseMode,
  setIncludeNestedInFolder,
  onNotify,
}: UseFolderGalleryVisualSearchParams) {
  const [customLlmSettings, setCustomLlmSettings] = useState<CustomLlmSettings>(() =>
    loadCustomLlmSettings()
  );
  const [showVisualSearch, setShowVisualSearch] = useState<boolean>(false);
  const [visualQuery, setVisualQuery] = useState<string>('');
  const [visualMode, setVisualMode] = useState<VisualSearchMode>('semantic');
  const [visualEngine, setVisualEngine] = useState<VisualSearchEngine>(() =>
    usesCustomEndpointLlm(loadCustomLlmSettings().provider) ? 'local-llm' : 'hybrid'
  );
  const userPickedEngineRef = useRef<boolean>(false);
  const [visualMinScore, setVisualMinScore] = useState<number>(DEFAULT_VISUAL_SEARCH_MIN_SCORE);
  const [visualReference, setVisualReference] = useState<VisualReferencePreview | null>(null);
  const [visualMatches, setVisualMatches] = useState<VisualSearchMatch[] | null>(null);
  const [visualSummary, setVisualSummary] = useState<VisualSearchActiveSummary | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [visualIndexStats, setVisualIndexStats] = useState<VisualSearchIndexStats | null>(null);
  const [visualProgress, setVisualProgress] = useState<LocalLlmVisualProgress | null>(null);
  const [isVisualSearching, setIsVisualSearching] = useState<boolean>(false);
  const [isVisualIndexing, setIsVisualIndexing] = useState<boolean>(false);
  const visualSearchAbortRef = useRef<AbortController | null>(null);

  const localLlmBackend = useMemo(
    () => resolveLocalLlmVisualBackend(customLlmSettings),
    [customLlmSettings]
  );

  useEffect(() => {
    const onSettingsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<CustomLlmSettings>).detail;
      const next = detail || loadCustomLlmSettings();
      setCustomLlmSettings(next);
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, onSettingsChanged);
    return () => window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, onSettingsChanged);
  }, []);

  const handleChangeVisualEngine = useCallback((next: VisualSearchEngine) => {
    userPickedEngineRef.current = true;
    setVisualEngine(next);
    setVisualError(null);
  }, []);

  const visualMatchById = useMemo(() => {
    const map = new Map<string, VisualSearchMatch>();
    if (visualMatches) {
      for (const m of visualMatches) map.set(m.id, m);
    }
    return map;
  }, [visualMatches]);

  const totalPhotoCount = useMemo(
    () => items.filter((it) => getGalleryMediaKind(it) === 'image').length,
    [items]
  );

  useEffect(() => {
    if (!showVisualSearch) return;
    let cancelled = false;
    void fetchVisualIndexStats('local').then((stats) => {
      if (!cancelled && stats) {
        setVisualIndexStats(stats);
        if (
          !userPickedEngineRef.current &&
          !stats.geminiConfigured &&
          usesCustomEndpointLlm(customLlmSettings.provider)
        ) {
          setVisualEngine('local-llm');
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showVisualSearch, customLlmSettings.provider]);

  useEffect(() => {
    return () => {
      visualSearchAbortRef.current?.abort();
    };
  }, []);

  const handleCancelVisualSearch = useCallback(() => {
    visualSearchAbortRef.current?.abort();
    visualSearchAbortRef.current = null;
    setIsVisualSearching(false);
    setIsVisualIndexing(false);
    setVisualProgress(null);
  }, []);

  const handleClearVisualSearch = useCallback(() => {
    visualSearchAbortRef.current?.abort();
    setVisualQuery('');
    setVisualReference(null);
    setVisualMatches(null);
    setVisualSummary(null);
    setVisualError(null);
    setVisualProgress(null);
  }, []);

  const handleExecuteVisualSearch = useCallback(
    async (override?: {
      query?: string;
      mode?: VisualSearchMode;
      engine?: VisualSearchEngine;
      reference?: VisualReferencePreview | null;
      minScore?: number;
    }) => {
      const nextQuery = (override?.query !== undefined ? override.query : visualQuery).trim();
      const nextMode = override?.mode ?? visualMode;
      const nextEngine = override?.engine ?? visualEngine;
      if (override?.engine) {
        userPickedEngineRef.current = true;
      }
      const nextRef = override?.reference !== undefined ? override.reference : visualReference;
      const nextMinScore = Math.max(
        DEFAULT_VISUAL_SEARCH_MIN_SCORE,
        override?.minScore ?? visualMinScore
      );

      if (!nextQuery && !nextRef) {
        setVisualError('Enter a description or choose a reference image to search.');
        return;
      }

      const photoPool = itemsRef.current.filter((it) => getGalleryMediaKind(it) === 'image');
      if (photoPool.length === 0) {
        setVisualError('Load a folder with photos first to run visual search.');
        return;
      }

      visualSearchAbortRef.current?.abort();
      const controller = new AbortController();
      visualSearchAbortRef.current = controller;

      setIsVisualSearching(true);
      setVisualError(null);
      setVisualProgress(null);
      setShowVisualSearch(true);

      try {
        if (nextEngine === 'local-llm') {
          const latestSettings = loadCustomLlmSettings();
          setCustomLlmSettings(latestSettings);
          const refItem =
            nextRef?.kind === 'gallery' && nextRef.galleryItemId
              ? photoPool.find((it) => it.id === nextRef.galleryItemId) || null
              : null;

          const outcome = await runLocalLlmVisualSearch({
            settings: latestSettings,
            photoPool,
            queryText: nextQuery,
            mode: nextMode,
            minScore: nextMinScore,
            referenceItem: refItem,
            referenceImageDataUrl:
              nextRef?.kind === 'upload' ? nextRef.uploadedDataUrl : undefined,
            maxItems: 48,
            signal: controller.signal,
            onProgress: (progress, partialMatches) => {
              if (controller.signal.aborted) return;
              setVisualProgress(progress);
              setVisualMatches(partialMatches);
              if (partialMatches.length > 0 && browseMode === 'folders') {
                setBrowseMode('flat');
                setIncludeNestedInFolder(true);
              }
            },
          });

          if (controller.signal.aborted) return;
          setVisualMatches(outcome.matches);
          if (outcome.indexStats) {
            setVisualIndexStats(outcome.indexStats);
          }
          setVisualSummary({
            querySummary: outcome.querySummary,
            matchCount: outcome.matches.length,
            durationMs: outcome.durationMs,
            engineUsed: 'local-llm',
            aiReranked: true,
            newlyEmbeddedCount: outcome.inspectedCount,
            reusedFromCacheCount: 0,
          });
          setVisualProgress(null);
          if (outcome.matches.length > 0 && browseMode === 'folders') {
            setBrowseMode('flat');
            setIncludeNestedInFolder(true);
          }
          onNotify?.(
            `Found ${outcome.matches.length} visual ${
              outcome.matches.length === 1 ? 'match' : 'matches'
            } above ${nextMinScore}% via ${outcome.backendLabel}.`
          );
          return;
        }

        const prepared = await prepareGalleryItemsForVisualSearch(photoPool, 48);
        if (controller.signal.aborted) return;

        let referenceItemId: string | undefined;
        let referenceGalleryFileId: string | undefined;
        let referenceImageDataUrl: string | undefined;

        if (nextRef) {
          if (nextRef.kind === 'gallery' && nextRef.galleryItemId) {
            referenceItemId = nextRef.galleryItemId;
            const refItem = photoPool.find((it) => it.id === nextRef.galleryItemId);
            referenceGalleryFileId = extractGalleryFileIdFromUrl(refItem?.previewUrl);
          } else if (nextRef.uploadedDataUrl) {
            referenceImageDataUrl = nextRef.uploadedDataUrl;
          }
        }

        const res = await runVisualSearchRequest({
          action: nextRef && !nextQuery ? 'similar' : 'search',
          scope: 'local',
          query: nextQuery,
          mode: nextMode,
          engine: nextEngine,
          useAiRerank: nextEngine === 'hybrid' && nextMode !== 'visual',
          minScore: nextMinScore,
          referenceItemId,
          referenceGalleryFileId,
          referenceImageDataUrl,
          items: prepared,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        if (res.ok === false) {
          setVisualError(res.error);
          return;
        }

        const filteredMatches = res.data.matches.filter((m) =>
          matchesVisualSearchMinScore(m.score, nextMinScore)
        );
        setVisualMatches(filteredMatches);
        setVisualIndexStats(res.data.indexStats);
        setVisualSummary({
          querySummary: res.data.querySummary,
          matchCount: filteredMatches.length,
          durationMs: res.data.durationMs,
          engineUsed: res.data.engineUsed,
          aiReranked: res.data.aiReranked,
          newlyEmbeddedCount: res.data.newlyEmbeddedCount,
          reusedFromCacheCount: res.data.reusedFromCacheCount,
          warning: res.data.warning,
        });
        if (filteredMatches.length > 0 && browseMode === 'folders') {
          setBrowseMode('flat');
          setIncludeNestedInFolder(true);
        }
        onNotify?.(
          `Found ${filteredMatches.length} visual ${
            filteredMatches.length === 1 ? 'match' : 'matches'
          } above ${nextMinScore}%${res.data.aiReranked ? ' (AI verified)' : ''}.`
        );
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setVisualError(err instanceof Error ? err.message : 'Visual search failed. Please retry.');
      } finally {
        if (!controller.signal.aborted) {
          setIsVisualSearching(false);
          setVisualProgress(null);
        }
      }
    },
    [
      visualQuery,
      visualMode,
      visualEngine,
      visualReference,
      visualMinScore,
      itemsRef,
      browseMode,
      setBrowseMode,
      setIncludeNestedInFolder,
      onNotify,
    ]
  );

  const handleFindSimilarById = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((it) => it.id === id);
      if (!target || getGalleryMediaKind(target) !== 'image') return;
      const ref: VisualReferencePreview = {
        kind: 'gallery',
        label: target.filename,
        previewUrl: target.thumbnailUrl || target.previewUrl,
        galleryItemId: target.id,
      };
      setShowVisualSearch(true);
      setVisualReference(ref);
      setVisualQuery('');
      void handleExecuteVisualSearch({ reference: ref, query: '' });
    },
    [handleExecuteVisualSearch, itemsRef]
  );

  const handlePreIndexVisualSearch = useCallback(async () => {
    const photoPool = itemsRef.current.filter((it) => getGalleryMediaKind(it) === 'image');
    if (photoPool.length === 0) return;

    visualSearchAbortRef.current?.abort();
    const controller = new AbortController();
    visualSearchAbortRef.current = controller;

    setIsVisualIndexing(true);
    setVisualError(null);
    setVisualProgress(null);

    try {
      if (visualEngine === 'local-llm') {
        const latestSettings = loadCustomLlmSettings();
        setCustomLlmSettings(latestSettings);
        const outcome = await preIndexWithLocalLlm({
          settings: latestSettings,
          photoPool,
          mode: visualMode,
          maxItems: 48,
          signal: controller.signal,
          onProgress: (completed, total, backendLabel) => {
            if (controller.signal.aborted) return;
            setVisualProgress({
              completed,
              total,
              backendLabel,
              matchesFound: 0,
            });
          },
        });
        if (controller.signal.aborted) return;
        if (outcome.indexStats) {
          setVisualIndexStats(outcome.indexStats);
        }
        onNotify?.(
          `Pre-indexed ${outcome.indexedCount} images with captions & tags via ${outcome.backendLabel}.`
        );
        return;
      }

      const prepared = await prepareGalleryItemsForVisualSearch(photoPool, 48);
      const res = await runVisualSearchRequest({
        action: 'index',
        scope: 'local',
        mode: visualMode,
        engine: visualEngine,
        useAiRerank: false,
        items: prepared,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.ok === false) {
        setVisualError(res.error);
        return;
      }
      setVisualIndexStats(res.data.indexStats);
      onNotify?.(res.data.querySummary);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setVisualError(err instanceof Error ? err.message : 'Visual indexing failed. Please retry.');
    } finally {
      if (!controller.signal.aborted) {
        setIsVisualIndexing(false);
        setVisualProgress(null);
      }
    }
  }, [itemsRef, visualMode, visualEngine, onNotify]);

  const handleClearVisualIndex = useCallback(async () => {
    const stats = await clearVisualSearchIndex('local');
    if (stats) {
      setVisualIndexStats(stats);
      onNotify?.('Cleared cached visual search index.');
    }
  }, [onNotify]);

  return {
    showVisualSearch,
    setShowVisualSearch,
    visualQuery,
    setVisualQuery,
    visualMode,
    setVisualMode,
    visualEngine,
    setVisualEngine: handleChangeVisualEngine,
    visualMinScore,
    setVisualMinScore,
    visualReference,
    setVisualReference,
    visualMatches,
    visualSummary,
    visualError,
    visualIndexStats,
    visualProgress,
    localLlmBackend,
    isVisualSearching,
    isVisualIndexing,
    totalPhotoCount,
    handleCancelVisualSearch,
    handleClearVisualSearch,
    handleExecuteVisualSearch,
    handleFindSimilarById,
    handlePreIndexVisualSearch,
    handleClearVisualIndex,
    visualMatchById,
  };
}
