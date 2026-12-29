'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Brush,
  Crop,
  ImagePlus,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import {
  UNIFIED_EDITOR_TOOLS,
  UnifiedEditorTool,
  isMarkupEditorTool,
  mapEditorModeToUnifiedTool,
  mapUnifiedToolToEditorMode,
} from '@/utils/editor/unifiedEditorLogic';
import type { EditorToolMode } from '@/utils/editor/imageEditorLogic';
import { ScrapedImage, classifyResolution } from '@/utils/scraper/scraperLogic';
import { ARTISTIC_SAMPLE_COLLECTION } from '@/utils/gallery/artisticGalleryAssets';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';
import {
  sanitizePhotoEditorSessionSnapshot,
  type PhotoEditorConvertDraft,
  type PhotoEditorCropDraft,
  type PhotoEditorFilterDraft,
  type PhotoEditorMarkupDraft,
  type PhotoEditorSessionSnapshot,
} from '@/utils/core/creativeStudioPersistence';
import {
  clearStudioAssetsFromSqlite,
  deleteWorkspaceSettingsFromSqlite,
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
  uploadStudioAssetsToSqlite,
} from '@/utils/core/workspaceSqliteClient';

const StudioChunkPlaceholder: React.FC = () => (
  <div className="fv-surface rounded-2xl p-6 min-h-[320px] flex items-center justify-center">
    <div className="flex items-center gap-2.5 text-xs font-mono text-[#71717A] dark:text-[#A1A1AA]">
      <span className="w-2 h-2 rounded-full bg-[#2F6BFF] animate-pulse" />
      <span>Initializing studio engine...</span>
    </div>
  </div>
);

const ImageEditorStudio = dynamic(
  () => import('@/components/editor/ImageEditorStudio').then((m) => m.ImageEditorStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const CropResizeStudio = dynamic(
  () => import('@/components/editor/CropResizeStudio').then((m) => m.CropResizeStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const FilterStudio = dynamic(
  () => import('@/components/editor/FilterStudio').then((m) => m.FilterStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const ImageConverterStudio = dynamic(
  () => import('@/components/editor/ImageConverterStudio').then((m) => m.ImageConverterStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const TOOL_ICONS: Record<UnifiedEditorTool, React.FC<{ className?: string }>> = {
  rotate: RotateCw,
  paint: Brush,
  text: Type,
  stickers: Sticker,
  crop: Crop,
  filters: Wand2,
  convert: RefreshCw,
};

const UNIFIED_SAMPLE_PORTRAITS: ScrapedImage[] = ARTISTIC_SAMPLE_COLLECTION.map((art, idx) => ({
  id: `unified_sample_${idx + 1}`,
  thumbnailUrl: art.previewUrl,
  fullUrl: art.previewUrl,
  filename: art.filename,
  format: 'jpg',
  width: art.width,
  height: art.height,
  isUnshrunk: false,
  unshrinkMethod: 'Studio Sample',
  resolutionTier: 'hd',
  altText: art.alt,
}));

function probeImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: Math.max(1, img.naturalWidth || img.width || 1200),
        height: Math.max(1, img.naturalHeight || img.height || 900),
      });
    img.onerror = () => resolve({ width: 1200, height: 900 });
    img.src = url;
  });
}

interface UnifiedPhotoEditorProps {
  seededScrapedImages?: ScrapedImage[];
  seededSourceUrl?: string;
  requestedTool?: UnifiedEditorTool | null;
  onClearRequestedTool?: () => void;
  onClearSeeded?: () => void;
  onNotify?: (message: string) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
}

export const UnifiedPhotoEditor: React.FC<UnifiedPhotoEditorProps> = ({
  seededScrapedImages = [],
  seededSourceUrl = '',
  requestedTool = null,
  onClearRequestedTool,
  onClearSeeded,
  onNotify,
  onStageInTray,
}) => {
  const [activeTool, setActiveTool] = useState<UnifiedEditorTool>(requestedTool ?? 'rotate');
  const [visitedEngines, setVisitedEngines] = useState<{
    markup: boolean;
    crop: boolean;
    filters: boolean;
    convert: boolean;
  }>(() => ({
    markup:
      (requestedTool ?? 'rotate') !== 'crop' &&
      (requestedTool ?? 'rotate') !== 'filters' &&
      (requestedTool ?? 'rotate') !== 'convert',
    crop: requestedTool === 'crop',
    filters: requestedTool === 'filters',
    convert: requestedTool === 'convert',
  }));

  const [sharedImages, setSharedImages] = useState<ScrapedImage[]>([]);
  const [markupSeed, setMarkupSeed] = useState<ScrapedImage[]>([]);
  const [cropSeed, setCropSeed] = useState<ScrapedImage[]>([]);
  const [filterSeed, setFilterSeed] = useState<ScrapedImage[]>([]);
  const [convertSeed, setConvertSeed] = useState<ScrapedImage[]>([]);
  const [hasLoadedEngines, setHasLoadedEngines] = useState<{
    markup: boolean;
    crop: boolean;
    filters: boolean;
    convert: boolean;
  }>({
    markup: false,
    crop: false,
    filters: false,
    convert: false,
  });
  const [markupSubMode, setMarkupSubMode] = useState<EditorToolMode>('select');
  const [resetEpoch, setResetEpoch] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const revokableUrlsRef = useRef<string[]>([]);
  const onClearSeededRef = useRef(onClearSeeded);
  const onClearRequestedToolRef = useRef(onClearRequestedTool);
  const hasHydratedRef = useRef(false);
  const userTouchedRef = useRef(false);

  const markupDraftRef = useRef<PhotoEditorMarkupDraft | undefined>(undefined);
  const filterDraftRef = useRef<PhotoEditorFilterDraft | undefined>(undefined);
  const cropDraftRef = useRef<PhotoEditorCropDraft | undefined>(undefined);
  const convertDraftRef = useRef<PhotoEditorConvertDraft | undefined>(undefined);
  const sharedImagesRef = useRef<ScrapedImage[]>([]);
  const activeToolRef = useRef<UnifiedEditorTool>(activeTool);
  const persistingBlobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    sharedImagesRef.current = sharedImages;
  }, [sharedImages]);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  useEffect(() => {
    onClearRequestedToolRef.current = onClearRequestedTool;
  }, [onClearRequestedTool]);

  const schedulePersistSession = useCallback(
    (overrideTool?: UnifiedEditorTool, overrideImages?: ScrapedImage[]) => {
      if (!hasHydratedRef.current) return;
      const imgs = overrideImages ?? sharedImagesRef.current;
      if (imgs.length === 0) return;
      const tool = overrideTool ?? activeToolRef.current;
      const snapshot = sanitizePhotoEditorSessionSnapshot({
        activeTool: tool,
        sharedImages: imgs,
        ...(markupDraftRef.current ? { markup: markupDraftRef.current } : {}),
        ...(filterDraftRef.current ? { filter: filterDraftRef.current } : {}),
        ...(cropDraftRef.current ? { crop: cropDraftRef.current } : {}),
        ...(convertDraftRef.current ? { convert: convertDraftRef.current } : {}),
        savedAt: Date.now(),
      });
      if (snapshot) {
        saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.photoEditorSession, snapshot, 350, 900);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      for (const u of revokableUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Hydrate previous Photo Editor session from SQLite on mount
  useEffect(() => {
    const applySnapshot = (raw: unknown) => {
      const snap: PhotoEditorSessionSnapshot | null = sanitizePhotoEditorSessionSnapshot(raw);
      if (!snap || snap.sharedImages.length === 0) return false;

      if (snap.markup) markupDraftRef.current = snap.markup;
      if (snap.filter) filterDraftRef.current = snap.filter;
      if (snap.crop) cropDraftRef.current = snap.crop;
      if (snap.convert) convertDraftRef.current = snap.convert;

      const effectiveTool = requestedTool ?? snap.activeTool;
      setActiveTool(effectiveTool);
      if (isMarkupEditorTool(effectiveTool)) {
        setMarkupSubMode(mapUnifiedToolToEditorMode(effectiveTool));
        setVisitedEngines({ markup: true, crop: false, filters: false, convert: false });
      } else {
        setVisitedEngines({
          markup: false,
          crop: effectiveTool === 'crop',
          filters: effectiveTool === 'filters',
          convert: effectiveTool === 'convert',
        });
      }

      setSharedImages(snap.sharedImages);
      setMarkupSeed(snap.sharedImages);
      setCropSeed(snap.sharedImages);
      setFilterSeed(snap.sharedImages);
      setConvertSeed(snap.sharedImages);
      setHasLoadedEngines({ markup: true, crop: true, filters: true, convert: true });
      setResetEpoch((n) => n + 1);
      onNotify?.(`Restored ${snap.sharedImages.length} photo(s) from your previous Photo Editor session.`);
      return true;
    };

    const cached = getCachedSqliteSetting(SQLITE_KV_KEYS.photoEditorSession);
    if (
      cached &&
      (!seededScrapedImages || seededScrapedImages.length === 0) &&
      !userTouchedRef.current
    ) {
      applySnapshot(cached);
      hasHydratedRef.current = true;
      return;
    }

    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((ws) => {
        if (cancelled) return;
        if (
          ws?.settings?.[SQLITE_KV_KEYS.photoEditorSession] &&
          (!seededScrapedImages || seededScrapedImages.length === 0) &&
          !userTouchedRef.current
        ) {
          applySnapshot(ws.settings[SQLITE_KV_KEYS.photoEditorSession]);
        }
        hasHydratedRef.current = true;
      })
      .catch(() => {
        if (!cancelled) hasHydratedRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Respond to external tool focus requests (e.g., ?tab=crop or ?tab=filters legacy links)
  useEffect(() => {
    if (!requestedTool) return;
    setActiveTool(requestedTool);
    if (isMarkupEditorTool(requestedTool)) {
      setMarkupSubMode(mapUnifiedToolToEditorMode(requestedTool));
      setVisitedEngines((prev) => ({ ...prev, markup: true }));
    } else if (requestedTool === 'crop') {
      setVisitedEngines((prev) => ({ ...prev, crop: true }));
    } else if (requestedTool === 'filters') {
      setVisitedEngines((prev) => ({ ...prev, filters: true }));
    } else if (requestedTool === 'convert') {
      setVisitedEngines((prev) => ({ ...prev, convert: true }));
    }
    onClearRequestedToolRef.current?.();
  }, [requestedTool]);

  // Seed all tools when images arrive from Gallery, Lightbox, Capture, Working Tray, or AI Gen
  useEffect(() => {
    if (!seededScrapedImages || seededScrapedImages.length === 0) return;
    userTouchedRef.current = true;
    markupDraftRef.current = undefined;
    filterDraftRef.current = undefined;
    cropDraftRef.current = undefined;
    convertDraftRef.current = undefined;
    setSharedImages(seededScrapedImages);
    setMarkupSeed(seededScrapedImages);
    setCropSeed(seededScrapedImages);
    setFilterSeed(seededScrapedImages);
    setConvertSeed(seededScrapedImages);
    setHasLoadedEngines({ markup: true, crop: true, filters: true, convert: true });
    onClearSeededRef.current?.();
    schedulePersistSession(activeToolRef.current, seededScrapedImages);
  }, [seededScrapedImages, schedulePersistSession]);

  const handleSelectTool = (tool: UnifiedEditorTool) => {
    userTouchedRef.current = true;
    setActiveTool(tool);
    if (isMarkupEditorTool(tool)) {
      setMarkupSubMode(mapUnifiedToolToEditorMode(tool));
      setVisitedEngines((prev) => ({ ...prev, markup: true }));
      if (!hasLoadedEngines.markup && sharedImages.length > 0) {
        setMarkupSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, markup: true }));
      }
    } else if (tool === 'crop') {
      setVisitedEngines((prev) => ({ ...prev, crop: true }));
      if (!hasLoadedEngines.crop && sharedImages.length > 0) {
        setCropSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, crop: true }));
      }
    } else if (tool === 'filters') {
      setVisitedEngines((prev) => ({ ...prev, filters: true }));
      if (!hasLoadedEngines.filters && sharedImages.length > 0) {
        setFilterSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, filters: true }));
      }
    } else if (tool === 'convert') {
      setVisitedEngines((prev) => ({ ...prev, convert: true }));
      if (!hasLoadedEngines.convert && sharedImages.length > 0) {
        setConvertSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, convert: true }));
      }
    }
    schedulePersistSession(tool);
  };

  const applyQueueToAllTools = useCallback((loaded: ScrapedImage[], notice: string) => {
    userTouchedRef.current = true;
    markupDraftRef.current = undefined;
    filterDraftRef.current = undefined;
    cropDraftRef.current = undefined;
    convertDraftRef.current = undefined;
    setSharedImages(loaded);
    setMarkupSeed(loaded);
    setCropSeed(loaded);
    setFilterSeed(loaded);
    setConvertSeed(loaded);
    setHasLoadedEngines({ markup: true, crop: true, filters: true, convert: true });
    schedulePersistSession(activeToolRef.current, loaded);
    onNotify?.(notice);
  }, [onNotify, schedulePersistSession]);

  const handleOpenLocalPhotos = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => {
      if (f.type && f.type.startsWith('image/')) return true;
      return /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(f.name);
    });
    if (files.length === 0) {
      onNotify?.('Select PNG, JPEG, WebP, or SVG image files.');
      return;
    }

    const stamp = Date.now();
    const loaded: ScrapedImage[] = [];
    const uploadEntries: Array<{ id: string; file: Blob; filename: string }> = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const objUrl = URL.createObjectURL(file);
      revokableUrlsRef.current.push(objUrl);
      const dims = await probeImageSize(objUrl);
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const itemId = `ue_${stamp}_${i}`;
      uploadEntries.push({ id: itemId, file, filename: file.name });
      loaded.push({
        id: itemId,
        thumbnailUrl: objUrl,
        fullUrl: objUrl,
        filename: file.name,
        format: ext === 'jpeg' ? 'jpg' : (ext as ScrapedImage['format']),
        width: dims.width,
        height: dims.height,
        isUnshrunk: false,
        unshrinkMethod: 'Photo Editor',
        resolutionTier: classifyResolution(dims.width, dims.height),
        altText: file.name,
      });
    }

    const savedAssets = await uploadStudioAssetsToSqlite('editor', uploadEntries, true);
    const urlById = new Map((savedAssets || []).map((a) => [a.id, a.url]));
    const durableLoaded = loaded.map((item) => {
      const durableUrl = urlById.get(item.id);
      return durableUrl
        ? { ...item, thumbnailUrl: durableUrl, fullUrl: durableUrl }
        : item;
    });

    applyQueueToAllTools(
      durableLoaded,
      `Loaded ${durableLoaded.length} photo${durableLoaded.length === 1 ? '' : 's'} into Photo Editor.`
    );
  };

  const handleLoadSamplePhotos = () => {
    const stamp = Date.now();
    const fresh = UNIFIED_SAMPLE_PORTRAITS.map((item, idx) => ({
      ...item,
      id: `unified_sample_${stamp}_${idx}`,
    }));
    applyQueueToAllTools(fresh, 'Loaded 6 studio portraits across all editing tools.');
  };

  const handleClearAll = () => {
    userTouchedRef.current = true;
    markupDraftRef.current = undefined;
    filterDraftRef.current = undefined;
    cropDraftRef.current = undefined;
    convertDraftRef.current = undefined;
    setSharedImages([]);
    setMarkupSeed([]);
    setCropSeed([]);
    setFilterSeed([]);
    setConvertSeed([]);
    setHasLoadedEngines({ markup: false, crop: false, filters: false, convert: false });
    setResetEpoch((n) => n + 1);
    deleteWorkspaceSettingsFromSqlite([SQLITE_KV_KEYS.photoEditorSession]);
    void clearStudioAssetsFromSqlite('editor');
    onNotify?.('Cleared Photo Editor queue.');
  };

  const handleEngineItemsReady = useCallback(
    (engine: 'markup' | 'crop' | 'filters' | 'convert', items: ScrapedImage[]) => {
      if (items.length === 0) return;
      userTouchedRef.current = true;
      setSharedImages(items);
      setHasLoadedEngines((prev) => ({ ...prev, [engine]: true }));
      schedulePersistSession(activeToolRef.current, items);

      // Persist any blob: uploads originating directly from a sub-engine dropzone/picker
      const pendingBlobs = items.filter(
        (it) => it.fullUrl.startsWith('blob:') && !persistingBlobIdsRef.current.has(it.id)
      );
      if (pendingBlobs.length > 0) {
        pendingBlobs.forEach((it) => persistingBlobIdsRef.current.add(it.id));
        void (async () => {
          const uploadEntries: Array<{ id: string; file: Blob; filename: string }> = [];
          for (const it of pendingBlobs) {
            try {
              const resp = await fetch(it.fullUrl);
              if (resp.ok) {
                const blob = await resp.blob();
                uploadEntries.push({ id: it.id, file: blob, filename: it.filename || 'photo.jpg' });
              }
            } catch {
              // ignore
            }
          }
          if (uploadEntries.length === 0) return;
          const saved = await uploadStudioAssetsToSqlite('editor', uploadEntries, false);
          if (!saved || saved.length === 0) return;
          const urlById = new Map(saved.map((a) => [a.id, a.url]));
          setSharedImages((curr) => {
            const next = curr.map((it) => {
              const durableUrl = urlById.get(it.id);
              return durableUrl
                ? { ...it, thumbnailUrl: durableUrl, fullUrl: durableUrl }
                : it;
            });
            schedulePersistSession(activeToolRef.current, next);
            return next;
          });
        })();
      }
    },
    [schedulePersistSession]
  );

  const activeEngine = isMarkupEditorTool(activeTool)
    ? 'markup'
    : activeTool === 'crop'
      ? 'crop'
      : activeTool === 'convert'
        ? 'convert'
        : 'filters';

  const activeToolMeta =
    UNIFIED_EDITOR_TOOLS.find((t) => t.id === activeTool) ?? UNIFIED_EDITOR_TOOLS[0];

  return (
    <section aria-label="Unified Photo Editor Studio" className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void handleOpenLocalPhotos(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Unified Top Studio Header + Gallery-Style Editing Tool Bar */}
      <div className="fv-surface rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#2F6BFF] dark:text-[#3B6CFF] shrink-0" />
                <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Photo Editor
                </h1>
              </div>
              {sharedImages.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                  · {sharedImages.length} photo{sharedImages.length === 1 ? '' : 's'} loaded
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA]">
              {activeToolMeta.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{sharedImages.length > 0 ? 'Open New Photos' : 'Open Photos'}</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSamplePhotos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-[#2F6BFF]/40 text-xs font-semibold text-[#111113] dark:text-[#E4E4E7] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
              <span>Load Sample Photos</span>
            </button>

            {sharedImages.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                aria-label="Clear Photo Editor Queue"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#71717A] hover:text-red-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Tactile Single-Line Tool Selector Bar */}
        <div
          role="tablist"
          aria-label="Photo Editing Tools"
          className="fv-mobile-rail pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-nowrap md:flex-wrap items-center gap-1.5"
        >
          {UNIFIED_EDITOR_TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.id];
            const isSelected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                data-testid={`editor-tool-${tool.id}`}
                aria-selected={isSelected}
                onClick={() => handleSelectTool(tool.id)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] md:min-h-0 px-3 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isSelected
                    ? 'bg-[#111113] border-[#111113] dark:bg-[#3B6CFF] dark:border-[#3B6CFF] text-white shadow-xs'
                    : 'bg-[#F6F6F4] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#52525B] dark:text-[#A1A1AA] hover:border-[#2F6BFF]/40 hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mounted Tool Workbenches — keep per-tool edits preserved while switching tools */}
      <div className={activeEngine === 'markup' ? 'block' : 'hidden'} hidden={activeEngine !== 'markup'}>
        {visitedEngines.markup && (
          <ImageEditorStudio
            key={`markup-${resetEpoch}`}
            embedded
            unifiedToolHint={
              activeTool === 'rotate' ||
              activeTool === 'paint' ||
              activeTool === 'text' ||
              activeTool === 'stickers'
                ? activeTool
                : 'rotate'
            }
            seededScrapedImages={markupSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setMarkupSeed([])}
            onNotify={onNotify}
            externalToolMode={markupSubMode}
            onExternalToolModeChange={(mode) => {
              setMarkupSubMode(mode);
              setActiveTool((curr) =>
                isMarkupEditorTool(curr) ? mapEditorModeToUnifiedTool(mode, curr) : curr
              );
            }}
            onItemsReady={(items) => handleEngineItemsReady('markup', items)}
            onSendToCropResize={(targets) => {
              setCropSeed(targets);
              setHasLoadedEngines((prev) => ({ ...prev, crop: true }));
              setVisitedEngines((prev) => ({ ...prev, crop: true }));
              setActiveTool('crop');
            }}
            onSendToFilterStudio={(targets) => {
              setFilterSeed(targets);
              setHasLoadedEngines((prev) => ({ ...prev, filters: true }));
              setVisitedEngines((prev) => ({ ...prev, filters: true }));
              setActiveTool('filters');
              schedulePersistSession('filters');
            }}
            onStageInTray={onStageInTray}
            initialDraftState={markupDraftRef.current ?? null}
            onDraftStateChange={(draft) => {
              markupDraftRef.current = draft;
              schedulePersistSession();
            }}
          />
        )}
      </div>

      <div className={activeEngine === 'crop' ? 'block' : 'hidden'} hidden={activeEngine !== 'crop'}>
        {visitedEngines.crop && (
          <CropResizeStudio
            key={`crop-${resetEpoch}`}
            embedded
            seededScrapedImages={cropSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setCropSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('crop', items)}
            initialDraftState={cropDraftRef.current ?? null}
            onDraftStateChange={(draft) => {
              cropDraftRef.current = draft;
              schedulePersistSession();
            }}
          />
        )}
      </div>

      <div className={activeEngine === 'filters' ? 'block' : 'hidden'} hidden={activeEngine !== 'filters'}>
        {visitedEngines.filters && (
          <FilterStudio
            key={`filters-${resetEpoch}`}
            embedded
            seededScrapedImages={filterSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setFilterSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('filters', items)}
            initialDraftState={filterDraftRef.current ?? null}
            onDraftStateChange={(draft) => {
              filterDraftRef.current = draft;
              schedulePersistSession();
            }}
          />
        )}
      </div>

      <div className={activeEngine === 'convert' ? 'block' : 'hidden'} hidden={activeEngine !== 'convert'}>
        {visitedEngines.convert && (
          <ImageConverterStudio
            key={`convert-${resetEpoch}`}
            seededScrapedImages={convertSeed}
            onClearSeeded={() => setConvertSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('convert', items)}
            onStageInTray={onStageInTray}
            onLoadSamplePhotos={handleLoadSamplePhotos}
            initialDraftState={convertDraftRef.current ?? null}
            onDraftStateChange={(draft) => {
              convertDraftRef.current = draft;
              schedulePersistSession();
            }}
          />
        )}
      </div>
    </section>
  );
};
