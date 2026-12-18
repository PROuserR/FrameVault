'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Film, ImageOff, Maximize2, Music, Play, RotateCw, Star } from 'lucide-react';
import {
  FolderGalleryItem,
  formatMediaDuration,
  getGalleryMediaKind,
} from '../utils/folderGalleryLogic';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import {
  isSameOriginOrLocalImageUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '../utils/clientImageCache';
import type { FaceScanResult } from '../utils/scraperLogic';

interface FolderGalleryCardProps {
  item: FolderGalleryItem;
  cardIndex: number;
  variant: 'grid' | 'masonry';
  gridFitMode: 'cover' | 'contain';
  isSelected: boolean;
  faceScan?: FaceScanResult;
  onOpenLightbox: (id: string) => void;
  onToggleSelect: (id: string, e?: React.MouseEvent) => void;
  onToggleStar: (id: string) => void;
  onRotateItem?: (id: string) => void;
}

export const FolderGalleryCard = React.memo<FolderGalleryCardProps>(
  ({
    item,
    cardIndex,
    variant,
    gridFitMode,
    isSelected,
    faceScan,
    onOpenLightbox,
    onToggleSelect,
    onToggleStar,
    onRotateItem,
  }) => {
    const mediaKind = getGalleryMediaKind(item);
    const isVideo = mediaKind === 'video';
    const isAudio = mediaKind === 'audio';
    const isMedia = isVideo || isAudio;
    const displaySrc = item.thumbnailUrl || (!isMedia ? item.previewUrl : '');
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
      setHasError(false);
    }, [displaySrc]);

    const isMasonry = variant === 'masonry';
    const aspectRatio =
      isMasonry && item.width > 0 && item.height > 0
        ? `${item.width} / ${item.height}`
        : '4 / 3';

    return (
      <motion.article
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.2,
          delay: Math.min(cardIndex, 11) * 0.02,
          ease: [0.16, 1, 0.3, 1],
        }}
        whileHover={{ y: -2 }}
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
                <div className="w-12 h-12 rounded-full bg-white/12 group-hover:bg-blue-600/90 border border-white/25 flex items-center justify-center backdrop-blur-xs transition-all group-hover:scale-105 shadow-lg">
                  <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                </div>
                <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide text-zinc-300/90">
                  <Film className="w-3 h-3 text-blue-400" />
                  <span>{item.format} Video</span>
                </div>
              </div>
            ) : isAudio ? (
              <div className="w-full h-full relative flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#142029] via-[#10161E] to-[#09090C] text-zinc-200">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 group-hover:bg-emerald-500/85 border border-emerald-400/35 flex items-center justify-center backdrop-blur-xs transition-all group-hover:scale-105 shadow-lg">
                  <Music className="w-5 h-5 text-emerald-300 group-hover:text-white transition-colors" />
                </div>
                <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide text-zinc-300/90">
                  <span>{item.format} Audio</span>
                </div>
              </div>
            ) : hasError || !displaySrc ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-gradient-to-br from-[#F4F4F1] to-[#E6E6E2] dark:from-[#18181D] dark:to-[#09090B] text-zinc-500 dark:text-zinc-400">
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
                className={`w-full h-full transition-transform duration-300 group-hover:scale-[1.03] ${
                  !isMasonry && gridFitMode === 'contain'
                    ? 'object-contain p-1.5'
                    : isMasonry
                      ? 'object-cover'
                      : 'object-cover object-[50%_20%]'
                }`}
              />
            )}

            {/* Video Play Overlay Badge when thumbnail poster exists */}
            {isVideo && displaySrc && !hasError && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <span className="w-11 h-11 rounded-full bg-black/60 group-hover:bg-blue-600/90 border border-white/25 text-white flex items-center justify-center backdrop-blur-xs transition-all group-hover:scale-105 shadow-lg">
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
            className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition-opacity cursor-pointer focus-visible:opacity-100 ${
              isSelected
                ? 'bg-blue-600 border-blue-600 text-white opacity-100 shadow-sm'
                : 'bg-black/50 border-white/45 text-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          {/* Top-right favorite star + quick rotate controls */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
            {onRotateItem && !isAudio && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRotateItem(item.id);
                }}
                aria-label={`Rotate ${item.filename} 90 degrees`}
                title="Rotate 90°"
                className="w-7 h-7 rounded-lg flex items-center justify-center bg-black/50 text-white/85 backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/75 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            <motion.button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStar(item.id);
              }}
              whileTap={{ scale: 0.85 }}
              aria-label={item.starred ? `Unstar ${item.filename}` : `Star ${item.filename}`}
              aria-pressed={item.starred}
              className={`w-7 h-7 rounded-lg flex items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer focus-visible:opacity-100 ${
                item.starred
                  ? 'bg-amber-500/90 text-white opacity-100 shadow-sm'
                  : 'bg-black/50 text-white/85 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/75'
              }`}
            >
              <motion.span
                animate={{ scale: item.starred ? [1, 1.25, 1] : 1 }}
                transition={{ duration: 0.2 }}
                className="inline-flex items-center justify-center"
              >
                <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-white' : ''}`} />
              </motion.span>
            </motion.button>
          </div>

          {/* Media Duration Pill */}
          {isMedia && item.durationSec && item.durationSec > 0 && (
            <span className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono tabular-nums backdrop-blur-xs">
              {formatMediaDuration(item.durationSec)}
            </span>
          )}

          {/* Subtle measured bottom hover bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/75 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between px-3 pb-2 gap-2">
            <span className="text-[11px] font-mono text-white/90 truncate">
              {item.subfolder}
            </span>
            {isMedia ? (
              <Play className="w-3.5 h-3.5 text-white/90 fill-white/90 shrink-0" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-white/90 shrink-0" />
            )}
          </div>
        </div>

        {isMasonry ? (
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {item.filename}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
              {faceScan && !faceScan.error && faceScan.hasHumanFace ? (
                <span className="text-emerald-600 dark:text-emerald-400 mr-1.5">
                  Person{faceScan.faceCount > 1 ? ` (${faceScan.faceCount})` : ''} ·
                </span>
              ) : null}
              {isMedia && item.durationSec && item.durationSec > 0
                ? formatMediaDuration(item.durationSec)
                : item.width > 0
                  ? `${item.width}×${item.height}`
                  : item.format}
            </span>
          </div>
        ) : (
          <div className="px-3 py-2.5 space-y-0.5">
            <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {item.filename}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
              {isAudio
                ? `${item.format} Audio`
                : isVideo
                  ? `${item.width > 0 ? `${item.width}×${item.height} · ` : ''}${item.format} Video`
                  : `${item.width > 0 ? `${item.width}×${item.height}` : 'Decoding'} · ${item.format}`}
              {isMedia && item.durationSec && item.durationSec > 0
                ? ` · ${formatMediaDuration(item.durationSec)}`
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
          </div>
        )}
      </motion.article>
    );
  }
);

FolderGalleryCard.displayName = 'FolderGalleryCard';
