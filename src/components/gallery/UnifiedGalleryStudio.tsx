'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import { FolderOpen, Network } from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  SQLITE_KV_KEYS,
  sanitizeGalleryActiveSource,
} from '@/utils/core/workspacePersistenceLogic';
import {
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';
import { GalleryCacheBadge } from '@/components/gallery/GalleryCacheBadge';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

export type GallerySourceId = 'local' | 'smb';

const PanelFallback = () => (
  <div className="fv-surface rounded-2xl p-6 min-h-[260px] space-y-5">
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-5 w-36 rounded-lg fv-shimmer" />
        <div className="h-3 w-64 max-w-[70vw] rounded fv-shimmer" />
      </div>
      <div className="h-9 w-28 rounded-xl fv-shimmer shrink-0" />
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="aspect-[4/3] rounded-xl fv-shimmer" />
      ))}
    </div>
  </div>
);

const FolderGalleryStudio = dynamic(
  () => import('@/components/gallery/FolderGalleryStudio').then((m) => m.FolderGalleryStudio),
  { ssr: false, loading: PanelFallback }
);

const SmbGalleryStudio = dynamic(
  () => import('@/components/smb-gallery/SmbGalleryStudio').then((m) => m.SmbGalleryStudio),
  { ssr: false, loading: PanelFallback }
);

interface UnifiedGalleryStudioProps {
  requestedSource?: GallerySourceId | null;
  onClearRequestedSource?: () => void;
  onNotify?: (msg: string) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onSendToPixelBlast?: (target: ScrapedImage | ScrapedImage[], sourceLabel?: string) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

const SOURCE_OPTIONS: Array<{
  id: GallerySourceId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'local', label: 'Local Folder', shortLabel: 'Local', icon: FolderOpen },
  { id: 'smb', label: 'Online SMB', shortLabel: 'SMB', icon: Network },
];

export const UnifiedGalleryStudio: React.FC<UnifiedGalleryStudioProps> = ({
  requestedSource,
  onClearRequestedSource,
  onNotify,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onSendToPixelBlast,
  onStageInTray,
}) => {
  const initialSource: GallerySourceId =
    requestedSource === 'smb'
      ? 'smb'
      : requestedSource === 'local'
        ? 'local'
        : sanitizeGalleryActiveSource(getCachedSqliteSetting(SQLITE_KV_KEYS.galleryActiveSource)) ||
          'local';
  const [activeSource, setActiveSource] = useState<GallerySourceId>(initialSource);
  const [visitedSources, setVisitedSources] = useState<Set<GallerySourceId>>(
    () => new Set<GallerySourceId>([initialSource])
  );
  const userChangedSourceRef = useRef(Boolean(requestedSource));
  const setGalleryActiveSource = useWorkspaceStore((s) => s.setGalleryActiveSource);

  useEffect(() => {
    setGalleryActiveSource(activeSource);
  }, [activeSource, setGalleryActiveSource]);

  const selectSource = useCallback((source: GallerySourceId, persist = true) => {
    setActiveSource(source);
    setVisitedSources((prev) => {
      if (prev.has(source)) return prev;
      const next = new Set(prev);
      next.add(source);
      return next;
    });
    if (persist) {
      userChangedSourceRef.current = true;
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.galleryActiveSource, source, 60);
    }
  }, []);

  useEffect(() => {
    if (requestedSource) return;
    let cancelled = false;
    void fetchWorkspaceStateFromSqlite().then((ws) => {
      if (cancelled || userChangedSourceRef.current) return;
      const saved = sanitizeGalleryActiveSource(ws?.settings?.[SQLITE_KV_KEYS.galleryActiveSource]);
      if (saved && saved !== initialSource) {
        selectSource(saved, false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialSource, requestedSource, selectSource]);

  useEffect(() => {
    if (!requestedSource) return;
    selectSource(requestedSource, true);
    onClearRequestedSource?.();
  }, [requestedSource, selectSource, onClearRequestedSource]);

  return (
    <section aria-label="Unified Gallery Studio" className="space-y-4">
      {/* Unified Gallery Source Switcher Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight leading-tight">
            Gallery
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Browse local folders and network shares
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 w-full sm:w-auto">
          <GalleryCacheBadge onNotify={onNotify} />
          <div
            role="tablist"
            aria-label="Gallery Source"
            className="inline-flex items-center p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
          >
            {SOURCE_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isActive = activeSource === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  id={`gallery-source-tab-${option.id}`}
                  data-testid={`gallery-source-${option.id}`}
                  aria-selected={isActive}
                  aria-controls={`gallery-source-panel-${option.id}`}
                  onClick={() => selectSource(option.id)}
                  className={`relative inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'text-[#111113] dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="unified-gallery-source-indicator"
                      transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.85 }}
                      className="absolute inset-0 rounded-lg bg-white dark:bg-[#1F1F26] border border-[#E2E2DF] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.04)] pointer-events-none"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-blue-600 dark:text-blue-400' : 'opacity-75'
                    }`}
                  />
                  <span className="relative z-10 hidden sm:inline">{option.label}</span>
                  <span className="relative z-10 sm:hidden">{option.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Local Folder Source Panel */}
      <div
        id="gallery-source-panel-local"
        role="tabpanel"
        aria-labelledby="gallery-source-tab-local"
        hidden={activeSource !== 'local'}
        className={activeSource === 'local' ? 'block animate-panel-enter' : 'hidden'}
      >
        {visitedSources.has('local') && (
          <FolderGalleryStudio
            embedded
            onNotify={onNotify}
            onOpenSmbGallery={() => selectSource('smb')}
            onSendToImageEditor={onSendToImageEditor}
            onSendToGifMaker={onSendToGifMaker}
            onSendToHumanClassifier={onSendToHumanClassifier}
            onSendToGemmaCaptioner={onSendToGemmaCaptioner}
            onSendToImageGen={onSendToImageGen}
            onSendToPixelBlast={onSendToPixelBlast}
            onStageInTray={onStageInTray}
          />
        )}
      </div>

      {/* Online SMB Source Panel */}
      <div
        id="gallery-source-panel-smb"
        role="tabpanel"
        aria-labelledby="gallery-source-tab-smb"
        hidden={activeSource !== 'smb'}
        className={activeSource === 'smb' ? 'block animate-panel-enter' : 'hidden'}
      >
        {visitedSources.has('smb') && (
          <SmbGalleryStudio
            embedded
            onNotify={onNotify}
            onOpenLocalGallery={() => selectSource('local')}
            onSendToImageEditor={onSendToImageEditor}
            onSendToGifMaker={onSendToGifMaker}
            onSendToHumanClassifier={onSendToHumanClassifier}
            onSendToGemmaCaptioner={onSendToGemmaCaptioner}
            onSendToImageGen={onSendToImageGen}
            onSendToPixelBlast={onSendToPixelBlast}
            onStageInTray={onStageInTray}
          />
        )}
      </div>
    </section>
  );
};
