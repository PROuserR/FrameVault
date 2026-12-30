'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Film, ImageOff, Loader2, Maximize2, Music, Play, RotateCw, ScanSearch, Star } from 'lucide-react';
import {
  FolderGalleryItem,
  formatMediaDuration,
  getGalleryMediaKind,
} from '@/utils/gallery/folderGalleryLogic';
import { buildOptimizedThumbUrl } from '@/utils/gallery/mediaThumbUrl';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import {
  isSameOriginOrLocalImageUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '@/utils/core/clientImageCache';
import { useVideoPosterPreview } from '@/utils/media/videoPreviewCache';
import { computeScrubTimeFromRatio } from '@/utils/media/videoPreviewLogic';
import {
  getCachedThumbnailMeta,
  requestLocalFolderThumbnail,
} from '@/utils/gallery/folderThumbnailCache';
import { pauseMediaElement } from '@/utils/media/mediaMemoryManager';
import type { FaceScanResult } from '@/utils/scraper/scraperLogic';
import type { VisualSearchMatch } from '@/utils/gallery/visualSearchLogic';

interface FolderGalleryCardProps {
  item: FolderGalleryItem;
  cardIndex: number;
  variant: 'grid' | 'masonry';
  gridFitMode: 'cover' | 'contain';
  isSelected: boolean;
  faceScan?: FaceScanResult;
  visualMatch?: VisualSearchMatch;
  onFindSimilar?: (id: string) => void;
  onOpenLightbox: (id: string) => void;
  onToggleSelect: (id: string, e?: React.MouseEvent) => void;
  onToggleStar: (id: string) => void;
  onRotateItem?: (id: string) => void;
  onDownloadItem?: (item: FolderGalleryItem) => void;
  isDownloading?: boolean;
}

export const FolderGalleryCard = React.memo<FolderGalleryCardProps>(
  ({
    item,
    cardIndex,
    variant,
    gridFitMode,
    isSelected,
    faceScan,
    visualMatch,
    onFindSimilar,
    onOpenLightbox,
    onToggleSelect,
    onToggleStar,
    onRotateItem,
    onDownloadItem,
    isDownloading = false,
  }) => {
    const mediaKind = getGalleryMediaKind(item);
    const isVideo = mediaKind === 'video';
    const isAudio = mediaKind === 'audio';
    const isMedia = isVideo || isAudio;

    const cardRef = useRef<HTMLElement | null>(null);
    const previewVideoRef = useRef<HTMLVideoElement | null>(null);
    const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [isNearViewport, setIsNearViewport] = useState<boolean>(cardIndex < 12);
    const [hasError, setHasError] = useState(false);
    const [lazyThumbMeta, setLazyThumbMeta] = useState<{
      thumbnailUrl?: string;
      width: number;
      height: number;
    } | null>(null);

    // Muted hover preview & bottom scrub state (videos only)
    const [isHoverPreviewActive, setIsHoverPreviewActive] = useState<boolean>(false);
    const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
    const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
    const [previewTime, setPreviewTime] = useState<number>(0);
    const [previewDuration, setPreviewDuration] = useState<number>(item.durationSec || 0);

    const needsLazyLocalThumb =
      !isVideo &&
      !isAudio &&
      !item.thumbnailUrl &&
      !lazyThumbMeta?.thumbnailUrl &&
      Boolean(item.previewUrl && item.previewUrl.startsWith('blob:'));

    useEffect(() => {
      if ((!isVideo && !needsLazyLocalThumb) || isNearViewport) return;
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setIsNearViewport(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setIsNearViewport(true);
            observer.disconnect();
          }
        },
        { rootMargin: '250px' }
      );
      observer.observe(el);
      return () => observer.disconnect();
    }, [isVideo, needsLazyLocalThumb, isNearViewport]);

    useEffect(() => {
      if (!needsLazyLocalThumb || !isNearViewport) return;
      const signature = item.fileSignature || item.relativePath || item.id;
      const cached = getCachedThumbnailMeta(signature);
      if (cached && cached.width > 0 && cached.height > 0) {
        setLazyThumbMeta({
          thumbnailUrl: cached.thumbnailUrl,
          width: cached.width,
          height: cached.height,
        });
        return;
      }
      const controller = new AbortController();
      void requestLocalFolderThumbnail({
        itemId: item.id,
        previewUrl: item.previewUrl,
        filename: item.filename,
        signature,
        signal: controller.signal,
      }).then((meta) => {
        if (controller.signal.aborted) return;
        if (meta.width > 0 || meta.thumbnailUrl) {
          setLazyThumbMeta({
            thumbnailUrl: meta.thumbnailUrl,
            width: meta.width,
            height: meta.height,
          });
        }
      });
      return () => controller.abort();
    }, [needsLazyLocalThumb, isNearViewport, item.id, item.previewUrl, item.filename, item.fileSignature, item.relativePath]);

    const { entry: videoPoster } = useVideoPosterPreview(
      isVideo ? item.previewUrl : undefined,
      item.thumbnailUrl,
      isVideo && isNearViewport
    );

    const rawDisplaySrc =
      item.thumbnailUrl ||
      lazyThumbMeta?.thumbnailUrl ||
      (isVideo ? videoPoster?.thumbnailUrl || '' : !isAudio ? item.previewUrl : '');
    const displaySrc = isVideo
      ? rawDisplaySrc
      : buildOptimizedThumbUrl(rawDisplaySrc, {
          width: 480,
          format: 'auto',
          filenameHint: item.filename,
        });
    const effectiveDuration =
      item.durationSec && item.durationSec > 0
        ? item.durationSec
        : videoPoster?.durationSec && videoPoster.durationSec > 0
          ? videoPoster.durationSec
          : previewDuration;
    const effectiveWidth =
      item.width > 0 ? item.width : lazyThumbMeta?.width || videoPoster?.width || 0;
    const effectiveHeight =
      item.height > 0 ? item.height : lazyThumbMeta?.height || videoPoster?.height || 0;

    useEffect(() => {
      setHasError(false);
    }, [displaySrc]);

    const stopHoverPreview = useCallback(() => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      pauseMediaElement(previewVideoRef.current, true);
      setIsHoverPreviewActive(false);
      setIsPreviewPlaying(false);
      setIsScrubbing(false);
      setPreviewTime(0);
    }, []);

    useEffect(() => {
      const videoEl = previewVideoRef.current;
      return () => {
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        pauseMediaElement(videoEl, true);
      };
    }, []);

    useEffect(() => {
      if (!isHoverPreviewActive || typeof document === 'undefined') return;
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          stopHoverPreview();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [isHoverPreviewActive, stopHoverPreview]);

    const handleCardPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isVideo || e.pointerType !== 'mouse') return;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = setTimeout(() => {
        setIsHoverPreviewActive(true);
        hoverTimerRef.current = null;
      }, 160);
    };

    const handleCardPointerLeave = () => {
      if (!isVideo) return;
      stopHoverPreview();
    };

    const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isVideo) return;
      e.stopPropagation();
      if (!isHoverPreviewActive) {
        if (hoverTimerRef.current) {
          clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        setIsHoverPreviewActive(true);
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
      const targetDur = effectiveDuration > 0 ? effectiveDuration : 0;
      if (targetDur <= 0) return;
      const nextTime = computeScrubTimeFromRatio(ratio, targetDur);
      setIsScrubbing(true);
      setPreviewTime(nextTime);
      const v = previewVideoRef.current;
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        if (!v.paused) v.pause();
        v.currentTime = Math.min(v.duration, nextTime);
      }
    };

    const handleScrubLeave = () => {
      setIsScrubbing(false);
      const v = previewVideoRef.current;
      if (v && isHoverPreviewActive && v.paused) {
        void v.play().catch(() => {});
      }
    };

    const previewProgressPct =
      effectiveDuration > 0
        ? Math.max(0, Math.min(100, (previewTime / effectiveDuration) * 100))
        : 0;

    const isMasonry = variant === 'masonry';
    const aspectRatio =
      isMasonry && effectiveWidth > 0 && effectiveHeight > 0
        ? `${effectiveWidth} / ${effectiveHeight}`
        : '4 / 3';

    return (
      <article
        ref={cardRef}
        data-selectable-id={item.id}
        data-selected={isSelected ? 'true' : 'false'}
        data-media-kind={mediaKind}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            onToggleSelect(item.id, e);
          }
        }}
        className={`${isMasonry ? 'break-inside-avoid mb-4 ' : 'fv-card-contain '}group fv-surface rounded-xl overflow-hidden transition-colors duration-150 select-none ${
          isSelected
            ? 'border-blue-600 ring-2 ring-blue-600/25'
            : 'hover:border-zinc-300 dark:hover:border-white/[0.16]'
        }`}
      >
        <div
          onPointerEnter={isVideo ? handleCardPointerEnter : undefined}
          onPointerLeave={isVideo ? handleCardPointerLeave : undefined}
          className={`relative ${isMasonry ? '' : 'aspect-[4/3] '}bg-[#EEEEEC] dark:bg-[#09090B] overflow-hidden`}
          style={isMasonry ? { aspectRatio } : undefined}
        >
          <button
            type="button"
            data-marquee-surface="true"
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                onToggleSelect(item.id, e);
                return;
              }
              onOpenLightbox(item.id);
            }}
            aria-label={
              isMedia ? `Play ${item.filename}` : `Open ${item.filename} in viewer`
            }
            className="w-full h-full block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isVideo && (!displaySrc || hasError) ? (
              <div className="w-full h-full relative flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1C1C26] via-[#13131A] to-[#09090C] text-zinc-200">
                <div className="w-12 h-12 rounded-full bg-white/12 group-hover:bg-blue-600/90 border border-white/25 flex items-center justify-center backdrop-blur-xs transition-colors shadow-lg">
                  <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                </div>
                <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide text-zinc-300/90">
                  <Film className="w-3 h-3 text-blue-400" />
                  <span>{item.format} Video</span>
                </div>
              </div>
            ) : isAudio ? (
              <div className="w-full h-full relative flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#142029] via-[#10161E] to-[#09090C] text-zinc-200">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 group-hover:bg-emerald-500/85 border border-emerald-400/35 flex items-center justify-center backdrop-blur-xs transition-colors shadow-lg">
                  <Music className="w-5 h-5 text-emerald-300 group-hover:text-white transition-colors" />
                </div>
                <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide text-zinc-300/90">
                  <span>{item.format} Audio</span>
                </div>
              </div>
            ) : hasError || !displaySrc ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-4 bg-gradient-to-br from-[#F4F4F1] to-[#E6E6E2] dark:from-[#18181D] dark:to-[#09090B] text-zinc-500 dark:text-zinc-400">
                <ImageOff className="w-6 h-6 opacity-70" />
                <span className="text-[11px] font-medium truncate max-w-full px-2">
                  {item.filename}
                </span>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={displaySrc}
                alt={item.filename}
                draggable={false}
                referrerPolicy="no-referrer"
                loading={cardIndex < 12 ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={cardIndex < 8 ? 'high' : 'auto'}
                onError={() => setHasError(true)}
                onLoad={(e) => {
                  const activeSrc = e.currentTarget.currentSrc || displaySrc;
                  if (
                    activeSrc &&
                    item.previewUrl &&
                    activeSrc === item.previewUrl &&
                    isSameOriginOrLocalImageUrl(activeSrc) &&
                    !activeSrc.startsWith('blob:')
                  ) {
                    void warmImageBlobCacheFromLoadedPreview(item.previewUrl, activeSrc);
                  }
                }}
                style={
                  item.rotationDeg
                    ? { transform: `rotate(${item.rotationDeg}deg)` }
                    : undefined
                }
                className={`w-full h-full ${
                  !isMasonry && gridFitMode === 'contain'
                    ? 'object-contain p-1.5'
                    : isMasonry
                      ? 'object-cover'
                      : 'object-cover object-[50%_20%]'
                }`}
              />
            )}

            {/* Muted Animated Hover Preview Video */}
            {isVideo && isHoverPreviewActive && (
              <video
                ref={previewVideoRef}
                src={item.previewUrl}
                muted
                playsInline
                loop
                autoPlay
                preload="metadata"
                data-testid="video-card-hover-preview"
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (Number.isFinite(v.duration) && v.duration > 0) {
                    setPreviewDuration(v.duration);
                  }
                  if (!isScrubbing) {
                    void v.play().catch(() => {});
                  }
                }}
                onPlaying={() => setIsPreviewPlaying(true)}
                onTimeUpdate={(e) => {
                  if (!isScrubbing) {
                    setPreviewTime(e.currentTarget.currentTime);
                  }
                }}
                style={
                  item.rotationDeg
                    ? { transform: `rotate(${item.rotationDeg}deg)` }
                    : undefined
                }
                className={`pointer-events-none absolute inset-0 w-full h-full object-cover bg-black transition-opacity duration-200 ${
                  isPreviewPlaying || isScrubbing ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}

            {/* Video Play Overlay Badge when thumbnail poster exists (fades out during live preview) */}
            {isVideo && displaySrc && !hasError && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
                  isHoverPreviewActive && (isPreviewPlaying || isScrubbing)
                    ? 'opacity-0'
                    : 'opacity-100'
                }`}
              >
                <span className="w-11 h-11 rounded-full bg-black/60 group-hover:bg-blue-600/90 border border-white/25 text-white flex items-center justify-center backdrop-blur-xs transition-colors shadow-lg">
                  <Play className="w-5 h-5 fill-white ml-0.5" />
                </span>
              </span>
            )}
          </button>

          {/* Top-left selection toggle */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item.id, e);
            }}
            aria-label={`Select ${item.filename}`}
            aria-pressed={isSelected}
            className={`absolute top-2.5 left-2.5 w-8 h-8 sm:w-6 sm:h-6 rounded-md border flex items-center justify-center transition-opacity cursor-pointer focus-visible:opacity-100 ${
              isSelected
                ? 'bg-blue-600 border-blue-600 text-white opacity-100 shadow-sm'
                : 'bg-black/50 border-white/45 text-transparent opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:border-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          {/* Top-right find similar, download, rotate & favorite star controls */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
            {onFindSimilar && !isMedia && (
              <button
                type="button"
                data-testid={`find-similar-${item.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onFindSimilar(item.id);
                }}
                aria-label={`Find images similar to ${item.filename}`}
                title="Find visually similar images"
                className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center bg-black/55 text-white/90 backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-blue-600 focus-visible:opacity-100 transition-colors cursor-pointer"
              >
                <ScanSearch className="w-3.5 h-3.5" />
              </button>
            )}

            {onDownloadItem && (
              <button
                type="button"
                disabled={isDownloading}
                onClick={(e) => {
                  e.stopPropagation();
                  onDownloadItem(item);
                }}
                aria-label={`Download ${item.filename}`}
                title={`Download ${item.filename}`}
                className={`hidden sm:flex w-7 h-7 rounded-lg items-center justify-center bg-black/55 text-white/90 backdrop-blur-xs hover:bg-black/80 disabled:opacity-90 focus-visible:opacity-100 transition-opacity cursor-pointer ${
                  isDownloading
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                }`}
              >
                {isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-300" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {onRotateItem && !isAudio && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRotateItem(item.id);
                }}
                aria-label={`Rotate ${item.filename} 90 degrees`}
                title="Rotate 90°"
                className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center bg-black/50 text-white/85 backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/75 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStar(item.id);
              }}
              aria-label={item.starred ? `Unstar ${item.filename}` : `Star ${item.filename}`}
              aria-pressed={item.starred}
              className={`w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer focus-visible:opacity-100 ${
                item.starred
                  ? 'bg-amber-500/90 text-white opacity-100 shadow-sm'
                  : 'bg-black/50 text-white/85 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:bg-black/75'
              }`}
            >
              <span className="inline-flex items-center justify-center">
                <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-white' : ''}`} />
              </span>
            </button>
          </div>

          {/* Visual Similarity Match Score Badge */}
          {visualMatch && (
            <span
              data-testid={`visual-match-badge-${item.id}`}
              title={visualMatch.reason}
              className={`pointer-events-none absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-mono tabular-nums font-bold backdrop-blur-md border shadow-sm ${
                visualMatch.score >= 72
                  ? 'bg-emerald-600/90 border-emerald-300/40 text-white'
                  : visualMatch.score >= 50
                    ? 'bg-blue-600/90 border-blue-300/40 text-white'
                    : 'bg-black/75 border-white/20 text-zinc-100'
              }`}
            >
              <span>{visualMatch.score}%</span>
              {visualMatch.aiVerified && <span className="font-sans font-medium opacity-90">AI</span>}
            </span>
          )}

          {/* Media Duration Pill (shows live scrub time while previewing) */}
          {isMedia && effectiveDuration > 0 && (
            <span className="pointer-events-none absolute bottom-2.5 right-2 px-1.5 py-0.5 rounded bg-black/78 text-white text-[10px] font-mono tabular-nums backdrop-blur-xs z-10">
              {isVideo && isHoverPreviewActive && (isPreviewPlaying || isScrubbing)
                ? `${formatMediaDuration(previewTime)} / ${formatMediaDuration(effectiveDuration)}`
                : formatMediaDuration(effectiveDuration)}
            </span>
          )}

          {/* Subtle measured bottom hover bar (hidden on video while scrubbing) */}
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/75 via-black/30 to-transparent transition-opacity flex items-end justify-between px-3 pb-2.5 gap-2 ${
              isVideo && isHoverPreviewActive && (isPreviewPlaying || isScrubbing)
                ? 'opacity-0'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <span className="text-[11px] font-mono text-white/90 truncate">
              {item.subfolder}
            </span>
            {!isMedia && <Maximize2 className="w-3.5 h-3.5 text-white/90 shrink-0" />}
          </div>

          {/* Direct Hover Scrub Rail (videos only): glide left/right along bottom edge to peek through scenes */}
          {isVideo && isHoverPreviewActive && effectiveDuration > 0 && (
            <div
              data-testid="video-card-scrub-rail"
              onPointerMove={handleScrubMove}
              onPointerLeave={handleScrubLeave}
              onClick={(e) => {
                e.stopPropagation();
                onOpenLightbox(item.id);
              }}
              aria-label={`Scrub preview for ${item.filename}`}
              className="absolute inset-x-0 bottom-0 h-7 flex items-end cursor-ew-resize z-20"
            >
              <div className="w-full h-1 bg-white/25 overflow-hidden">
                <div
                  style={{ width: `${previewProgressPct}%` }}
                  className="h-full bg-blue-500 transition-[width] duration-75"
                />
              </div>
            </div>
          )}
        </div>

        {isMasonry ? (
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {item.filename}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0 inline-flex items-center gap-1.5">
              {(item.rating || 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-semibold">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {item.rating}
                </span>
              )}
              {faceScan && !faceScan.error && faceScan.hasHumanFace ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  Person{faceScan.faceCount > 1 ? ` (${faceScan.faceCount})` : ''} ·
                </span>
              ) : null}
              {isMedia && effectiveDuration > 0
                ? formatMediaDuration(effectiveDuration)
                : effectiveWidth > 0
                  ? `${effectiveWidth}×${effectiveHeight}`
                  : item.format}
            </span>
          </div>
        ) : (
          <div className="px-2.5 sm:px-3 py-2 sm:py-2.5 space-y-0.5 sm:space-y-1">
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              <div className="text-[11px] sm:text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                {item.filename}
              </div>
              {(item.rating || 0) > 0 && (
                <span
                  aria-label={`Rated ${item.rating} out of 5 stars`}
                  className="inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 shrink-0"
                >
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {item.rating}
                </span>
              )}
            </div>
            <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
              {isAudio
                ? `${item.format} Audio`
                : isVideo
                  ? `${effectiveWidth > 0 ? `${effectiveWidth}×${effectiveHeight} · ` : ''}${item.format} Video`
                  : `${effectiveWidth > 0 ? `${effectiveWidth}×${effectiveHeight}` : 'Decoding'} · ${item.format}`}
              {isMedia && effectiveDuration > 0
                ? ` · ${formatMediaDuration(effectiveDuration)}`
                : ''}
              {item.sizeBytes > 0 ? ` · ${formatBytesCompact(item.sizeBytes)}` : ''}
              {!isAudio && item.rotationDeg ? ` · ${item.rotationDeg}°` : ''}
              {faceScan && !faceScan.error && !isMedia && (
                <span
                  className={
                    faceScan.hasHumanFace
                      ? ' text-emerald-600 dark:text-emerald-400 font-semibold'
                      : ' text-zinc-500 dark:text-zinc-400'
                  }
                >
                  {faceScan.hasHumanFace
                    ? ` · Person${faceScan.faceCount > 1 ? ` (${faceScan.faceCount})` : ''}`
                    : ' · No Face'}
                </span>
              )}
            </div>
            {visualMatch && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[10px] text-blue-600 dark:text-blue-400 truncate font-medium">
                  {visualMatch.reason}
                </span>
                {visualMatch.dominantColors.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                    {visualMatch.dominantColors.slice(0, 3).map((hex) => (
                      <span
                        key={hex}
                        className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/25"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                )}
              </div>
            )}
            {Array.isArray(item.tags) && item.tags.length > 0 && (
              <div className="flex items-center gap-1 overflow-hidden pt-0.5">
                {item.tags.slice(0, 2).map((tag) => (
                  <span
                    key={tag}
                    className="inline-block max-w-[96px] truncate px-1.5 py-0.5 rounded bg-[#EEEEEC] dark:bg-white/[0.08] text-[10px] font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    #{tag}
                  </span>
                ))}
                {item.tags.length > 2 && (
                  <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                    +{item.tags.length - 2}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    );
  }
);

FolderGalleryCard.displayName = 'FolderGalleryCard';
