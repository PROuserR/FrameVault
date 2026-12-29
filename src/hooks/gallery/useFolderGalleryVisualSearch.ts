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
  const [showVisualSearch, setShowVisualSearch] = useState<boolean>(false);
  const [visualQuery, setVisualQuery] = useState<string>('');
  const [visualMode, setVisualMode] = useState<VisualSearchMode>('semantic');
  const [visualEngine, setVisualEngine] = useState<VisualSearchEngine>('hybrid');
  const [visualMinScore, setVisualMinScore] = useState<number>(DEFAULT_VISUAL_SEARCH_MIN_SCORE);
  const [visualReference, setVisualReference] = useState<VisualReferencePreview | null>(null);
  const [visualMatches, setVisualMatches] = useState<VisualSearchMatch[] | null>(null);
  const [visualSummary, setVisualSummary] = useState<VisualSearchActiveSummary | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [visualIndexStats, setVisualIndexStats] = useState<VisualSearchIndexStats | null>(null);
  const [isVisualSearching, setIsVisualSearching] = useState<boolean>(false);
  const [isVisualIndexing, setIsVisualIndexing] = useState<boolean>(false);
  const visualSearchAbortRef = useRef<AbortController | null>(null);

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
      if (!cancelled && stats) setVisualIndexStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, [showVisualSearch]);

  useEffect(() => {
    return () => {
      visualSearchAbortRef.current?.abort();
    };
  }, []);

  const handleClearVisualSearch = useCallback(() => {
    visualSearchAbortRef.current?.abort();
    setVisualQuery('');
    setVisualReference(null);
    setVisualMatches(null);
    setVisualSummary(null);
    setVisualError(null);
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
      setShowVisualSearch(true);

      try {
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
    setIsVisualIndexing(true);
    setVisualError(null);
    try {
      const prepared = await prepareGalleryItemsForVisualSearch(photoPool, 48);
      const res = await runVisualSearchRequest({
        action: 'index',
        scope: 'local',
        mode: visualMode,
        engine: visualEngine,
        useAiRerank: false,
        items: prepared,
      });
      if (res.ok === false) {
        setVisualError(res.error);
        return;
      }
      setVisualIndexStats(res.data.indexStats);
      onNotify?.(res.data.querySummary);
    } finally {
      setIsVisualIndexing(false);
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
    setVisualEngine,
    visualMinScore,
    setVisualMinScore,
    visualReference,
    setVisualReference,
    visualMatches,
    visualMatchById,
    visualSummary,
    visualError,
    visualIndexStats,
    isVisualSearching,
    isVisualIndexing,
    totalPhotoCount,
    handleClearVisualSearch,
    handleExecuteVisualSearch,
    handleFindSimilarById,
    handlePreIndexVisualSearch,
    handleClearVisualIndex,
  };
}
