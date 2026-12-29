'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Maximize2,
  ExternalLink,
  ImageOff,
  Check,
  X,
  Eye,
  EyeOff,
  Star,
} from 'lucide-react';
import {
  ScrapedImage,
  PreviewStateInfo,
  FaceScanResult,
  isMasterImage,
  isBlankOrPlaceholderUrl,
  getEffectiveDimensions,
} from '@/utils/scraper/scraperLogic';
import {
  estimateImageByteSizeLabel,
  type TriageFlag,
} from '@/utils/gallery/galleryTriageLogic';
import {
  downloadFileToDisk,
  buildDownloadFileUrl,
  buildViewImageUrl,
} from '@/utils/scraper/downloader';
import {
  buildProxyImageUrl,
  getOrCreateCachedBlobUrl,
  getWorkingPreviewUrl,
  registerWorkingPreviewUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '@/utils/core/clientImageCache';

export interface GalleryCardProps {
  img: ScrapedImage;
  cardIndex: number;
  sourceUrl: string;
  isSelected: boolean;
  aspectMode: 'wide' | 'contact';
  isPreviewEnabled?: boolean;
  previewInfo?: PreviewStateInfo;
  faceScan?: FaceScanResult;
  triageFlag?: TriageFlag;
  starRating?: number;
  onToggleSelect: (id: string, e: React.MouseEvent) => void;
  onCardClick: (img: ScrapedImage, e: React.MouseEvent) => void;
  onSelectImage: (img: ScrapedImage) => void;
  onPreviewUpdate: (id: string, info: PreviewStateInfo) => void;
  onRevealPreview?: (id: string) => void;
  onQuickTriage?: (id: string, flag: TriageFlag) => void;
}

export const GalleryCard: React.FC<GalleryCardProps> = React.memo(({
  img,
  cardIndex,
  sourceUrl,
  isSelected,
  aspectMode,
  isPreviewEnabled = true,
  previewInfo,
  faceScan,
  triageFlag = null,
  starRating = 0,
  onToggleSelect,
  onCardClick,
  onSelectImage,
  onPreviewUpdate,
  onRevealPreview,
  onQuickTriage,
}) => {
  const candidateUrls = useMemo(() => {
    if (!isPreviewEnabled) return [];
    const urls: string[] = [];
    const addCandidate = (u?: string) => {
      if (u && !isBlankOrPlaceholderUrl(u) && !urls.includes(u)) {
        urls.push(u);
      }
    };
    const cachedBlobUrl = img.fullUrl ? getOrCreateCachedBlobUrl(img.fullUrl) : undefined;
    if (cachedBlobUrl) {
      addCandidate(cachedBlobUrl);
    }
    const knownWorking = img.fullUrl || img.thumbnailUrl
      ? getWorkingPreviewUrl(img.fullUrl || img.thumbnailUrl)
      : undefined;
    if (knownWorking) {
      addCandidate(knownWorking);
    }
    if (img.isUnshrunk) {
      addCandidate(img.fullUrl);
      addCandidate(img.thumbnailUrl);
    } else {
      addCandidate(img.thumbnailUrl);
      addCandidate(img.fullUrl);
    }
    addCandidate(img.fallbackUrl);
    const proxyTarget = img.fullUrl || img.thumbnailUrl;
    if (proxyTarget && !isBlankOrPlaceholderUrl(proxyTarget)) {
      const proxyUrl = buildProxyImageUrl(proxyTarget, sourceUrl || '');
      if (!urls.includes(proxyUrl)) urls.push(proxyUrl);
    }
    return urls;
  }, [isPreviewEnabled, img.thumbnailUrl, img.fullUrl, img.fallbackUrl, img.isUnshrunk, sourceUrl]);

  const [candidateIdx, setCandidateIdx] = useState<number>(0);

  useEffect(() => {
    setCandidateIdx(0);
    if (!isPreviewEnabled) return;
    if (candidateUrls.length === 0) {
      onPreviewUpdate(img.id, { status: 'broken' });
    }
  }, [img.id, isPreviewEnabled, candidateUrls.length, onPreviewUpdate]);

  const activeSrc = candidateUrls[candidateIdx];
  const isBroken = candidateIdx >= candidateUrls.length || previewInfo?.status === 'broken';
  const isLoaded = previewInfo?.status === 'loaded';
  const dims = getEffectiveDimensions(img, previewInfo);
  const isMaster = isMasterImage(img, previewInfo);
  const sizeEstimate = estimateImageByteSizeLabel(img, previewInfo);

  const advanceFallback = () => {
    if (candidateIdx + 1 < candidateUrls.length) {
      setCandidateIdx((prev) => prev + 1);
    } else {
      setCandidateIdx(candidateUrls.length);
      onPreviewUpdate(img.id, { status: 'broken' });
    }
  };

  return (
    <article
      data-selectable-id={img.id}
      data-selected={isSelected ? 'true' : 'false'}
      data-triage={triageFlag || 'none'}
      onClick={(e) => onCardClick(img, e)}
      className={`fv-card-contain group fv-surface border rounded-xl overflow-hidden transition-colors duration-150 flex flex-col cursor-pointer select-none ${
        isSelected
          ? 'border-blue-600 ring-2 ring-blue-600/20 shadow-sm'
          : triageFlag === 'reject'
            ? 'border-rose-500/40 opacity-75 hover:opacity-100'
            : triageFlag === 'keep'
              ? 'border-emerald-500/50 hover:border-emerald-500'
              : 'border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-white/20'
      }`}
    >
      {/* Thumbnail Viewport */}
      <div
        className={`relative ${
          aspectMode === 'wide' ? 'aspect-video' : 'aspect-[4/3]'
        } bg-[#EEEEEC] dark:bg-[#09090B] overflow-hidden flex items-center justify-center`}
      >
        {!isPreviewEnabled ? (
          <div className="flex flex-col items-center justify-center p-4 text-center gap-2">
            <div className="w-9 h-9 rounded-full bg-zinc-200/80 dark:bg-zinc-800/80 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
              <EyeOff className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                Preview Hidden · Data Saver
              </span>
              <span className="block text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                {img.format} · {dims.width && dims.height ? `${dims.width}×${dims.height}` : dims.tier.toUpperCase()}
                {sizeEstimate ? ` · ${sizeEstimate}` : ''}
              </span>
            </div>
            {onRevealPreview && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRevealPreview(img.id);
                }}
                className="relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <Eye className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>Load Preview</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {!isBroken && !isLoaded && (
              <div className="absolute inset-0 animate-pulse bg-zinc-200/80 dark:bg-zinc-800/60" />
            )}

            {!isBroken && activeSrc ? (
              <img
                data-face-img-id={img.id}
                data-full-url={img.fullUrl}
                src={activeSrc}
                alt={img.altText}
                draggable={false}
                loading={cardIndex < 12 ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={cardIndex < 8 ? 'high' : 'auto'}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  if (target.naturalWidth <= 1 || target.naturalHeight <= 1) {
                    advanceFallback();
                    return;
                  }
                  if (activeSrc && (img.fullUrl || img.thumbnailUrl)) {
                    registerWorkingPreviewUrl(img.fullUrl || img.thumbnailUrl, activeSrc);
                    if (img.fullUrl) {
                      void warmImageBlobCacheFromLoadedPreview(img.fullUrl, activeSrc);
                    }
                  }
                  onPreviewUpdate(img.id, {
                    status: 'loaded',
                    naturalWidth: target.naturalWidth,
                    naturalHeight: target.naturalHeight,
                  });
                }}
                onError={advanceFallback}
                className={`w-full h-full object-cover ${
                  isLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-4 text-center text-zinc-400 dark:text-zinc-500">
                <ImageOff className="w-6 h-6 mb-1.5 opacity-70" />
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Preview unavailable
                </span>
              </div>
            )}
          </>
        )}

        {/* Top-left Select Checkbox */}
        <button
          type="button"
          onClick={(e) => onToggleSelect(img.id, e)}
          className={`absolute top-2.5 left-2.5 z-10 w-7 h-7 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
            isSelected
              ? 'bg-blue-600 text-white'
              : 'bg-zinc-950/60 text-white hover:bg-zinc-950/85'
          }`}
          aria-label={`Select ${img.filename}`}
          aria-pressed={isSelected}
        >
          {isSelected ? (
            <Check className="w-4 h-4 stroke-[2.75]" />
          ) : (
            <div className="w-3.5 h-3.5 rounded-[3px] border border-white/75" />
          )}
        </button>

        {/* Top-right Quick Triage Micro-Buttons (visible on hover or when tagged) */}
        {onQuickTriage && (
          <div
            className={`absolute top-2.5 right-2.5 z-10 flex items-center gap-1 transition-opacity duration-150 ${
              triageFlag ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickTriage(img.id, triageFlag === 'keep' ? null : 'keep');
              }}
              aria-label={`Mark ${img.filename} as Keeper (K)`}
              aria-pressed={triageFlag === 'keep'}
              title="Mark Keeper (K)"
              className={`w-6 h-6 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
                triageFlag === 'keep'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-950/65 text-zinc-100 hover:bg-emerald-600'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickTriage(img.id, triageFlag === 'reject' ? null : 'reject');
              }}
              aria-label={`Mark ${img.filename} as Rejected (X)`}
              aria-pressed={triageFlag === 'reject'}
              title="Mark Rejected (X)"
              className={`w-6 h-6 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
                triageFlag === 'reject'
                  ? 'bg-rose-600 text-white'
                  : 'bg-zinc-950/65 text-zinc-100 hover:bg-rose-600'
              }`}
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* Measured Hover Scrim */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-end justify-between p-2.5">
          <span className="text-[10px] font-mono tabular-nums text-white/90 truncate">
            {dims.width && dims.height ? `${dims.width}×${dims.height}` : dims.tier.toUpperCase()}
            {sizeEstimate ? ` · ${sizeEstimate}` : ''}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectImage(img);
            }}
            className="pointer-events-auto cursor-pointer px-2.5 py-1 bg-white/95 text-zinc-950 rounded-md text-[11px] font-semibold shadow-sm flex items-center gap-1.5 hover:bg-white transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Inspect</span>
          </button>
        </div>
      </div>

      {/* Card Body — Unboxed Editorial Metadata */}
      <div className="p-3.5 flex flex-col flex-1 justify-between gap-2.5">
        <div>
          <h4
            className="text-[13px] font-semibold text-zinc-950 dark:text-zinc-100 truncate"
            title={img.filename}
          >
            {img.filename}
          </h4>

          {/* Clean unboxed typographic metadata with · separators */}
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono tabular-nums truncate">
            <span className="uppercase font-semibold text-zinc-700 dark:text-zinc-300">
              {img.format}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {dims.width && dims.height
                ? `${dims.width}×${dims.height}`
                : dims.tier.toUpperCase()}
            </span>
            {sizeEstimate && !isPreviewEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <span>{sizeEstimate}</span>
              </>
            )}
            {!isPreviewEnabled ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-sans font-medium">
                  Preview Off
                </span>
              </>
            ) : isBroken ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400 font-sans font-medium">
                  Blocked
                </span>
              </>
            ) : isMaster ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-600 dark:text-blue-400 font-sans font-semibold">
                  Master
                </span>
              </>
            ) : null}
            {triageFlag && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-sans font-semibold ${
                    triageFlag === 'keep'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {triageFlag === 'keep' ? 'Keep' : 'Reject'}
                </span>
              </>
            )}
            {starRating > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-amber-500 dark:text-amber-400 font-semibold">
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <span>{starRating}</span>
                </span>
              </>
            )}
            {faceScan && !faceScan.error && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  title={faceScan.subjectSummary}
                  className={`font-sans font-semibold ${
                    faceScan.hasHumanFace
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {faceScan.hasHumanFace
                    ? faceScan.faceCount > 1
                      ? `${faceScan.faceCount} Faces`
                      : 'Face'
                    : 'No Face'}
                </span>
              </>
            )}
          </div>

          {img.galleryTitle && (
            <div
              className="mt-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate"
              title={`Child gallery: ${img.galleryTitle}`}
            >
              {img.galleryTitle}
            </div>
          )}

          {img.linkedPageUrl && (
            <div
              className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500 flex items-center gap-1 truncate"
              title={`Linked subpage: ${img.linkedPageUrl}`}
            >
              <a
                href={img.linkedPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="hover:text-blue-600 dark:hover:text-blue-400 underline truncate"
              >
                {img.linkedPageUrl}
              </a>
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectImage(img);
            }}
            className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            Inspect
          </button>

          <div className="flex items-center gap-2">
            <a
              href={buildViewImageUrl({
                fullUrl: img.fullUrl,
                title: img.filename,
                sourcePage: sourceUrl,
                linkedPage: img.linkedPageUrl,
                method: img.unshrinkMethod,
              })}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline px-2 py-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
              title="Open full-sized master in a dedicated new webpage"
            >
              <span>Full Page</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={buildDownloadFileUrl(img.fullUrl, img.filename, sourceUrl, {
                fallbackUrl: img.fallbackUrl,
                linkedPageUrl: img.linkedPageUrl,
              })}
              download={img.filename}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                downloadFileToDisk(img.fullUrl, img.filename, sourceUrl, {
                  fallbackUrl: img.fallbackUrl,
                  linkedPageUrl: img.linkedPageUrl,
                });
              }}
              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title="Direct download image file to device"
              aria-label={`Download ${img.filename}`}
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
});

GalleryCard.displayName = 'GalleryCard';
