'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Repeat,
  Maximize,
  Minimize,
  PictureInPicture2,
  Download,
  ListVideo,
  Camera,
  SlidersHorizontal,
  Subtitles,
  SkipBack,
  SkipForward,
  Scaling,
  Bookmark,
} from 'lucide-react';
import {
  formatMediaDuration,
  type FolderGalleryItem,
} from '@/utils/gallery/folderGalleryLogic';
import {
  DEFAULT_VIDEO_ADJUSTMENTS,
  VIDEO_FIT_MODE_LABELS,
  clampSeekPreviewPercent,
  formatRemainingTime,
  stepPlaybackRate,
  type BufferedSegmentPercent,
  type PlayerViewportLayout,
  type VideoAdjustments,
  type VideoFitMode,
} from '@/utils/media/videoPlayerLogic';
import {
  savePlayerPreferences,
  type MediaMarker,
} from '@/utils/media/mediaPlayerState';
import { VideoPlayerSettingsMenu } from '@/components/media-player/VideoPlayerSettingsMenu';
import { MediaMarkersPopover } from '@/components/media-player/MediaMarkersPopover';

export interface LightboxTransportBarProps {
  kind: 'video' | 'audio';
  item: FolderGalleryItem;
  downloadHref: string;
  isEffectiveFullscreen: boolean;
  effectiveChromeHidden: boolean;
  viewportLayout: PlayerViewportLayout;
  portalTarget?: HTMLElement | null;
  resumeChipSec: number | null;
  handleStartOver: () => void;
  dismissResumeChip: () => void;
  currentTime: number;
  safeDuration: number;
  seekBarRef: React.RefObject<HTMLDivElement | null>;
  handleSeekPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  setHoverSeek: React.Dispatch<React.SetStateAction<{ time: number; pct: number } | null>>;
  setHoverSeekFrame: React.Dispatch<React.SetStateAction<string | null>>;
  scrubActiveKeyRef: React.MutableRefObject<string | null>;
  scrubTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  hoverSeek: { time: number; pct: number } | null;
  hoverSeekFrame: string | null;
  bufferedSegments: BufferedSegmentPercent[];
  markerTicks: Array<{
    id: string;
    kind: 'bookmark' | 'clip';
    label: string;
    startPct: number;
    widthPct?: number;
  }>;
  loopAPct: number | null;
  loopBPct: number | null;
  progressPct: number;
  handleSeekChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showRemaining: boolean;
  setShowRemaining: React.Dispatch<React.SetStateAction<boolean>>;
  isPlaying: boolean;
  togglePlayPause: () => void;
  stepFrame: (dir: -1 | 1) => void;
  seekBy: (deltaSec: number) => void;
  isMuted: boolean;
  volume: number;
  toggleMute: () => void;
  setVolumeLevel: (val: number) => void;
  playbackRate: number;
  applyPlaybackRate: (rate: number) => void;
  isLooping: boolean;
  toggleLoop: () => void;
  hasMultipleItems: boolean;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: () => void;
  subtitleUrl: string | null;
  subtitlesEnabled: boolean;
  handleToggleSubtitles: () => void;
  markersOpen: boolean;
  setMarkersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settingsOpen: boolean;
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  markers: MediaMarker[];
  fitMode: VideoFitMode;
  setFitMode: React.Dispatch<React.SetStateAction<VideoFitMode>>;
  handleCycleFitMode: () => void;
  loopA: number | null;
  loopB: number | null;
  handleSetLoopA: () => void;
  handleSetLoopB: () => void;
  handleClearLoopAB: () => void;
  mediaRef: React.RefObject<HTMLVideoElement | HTMLAudioElement | null>;
  setGifOverrideRange: React.Dispatch<React.SetStateAction<{ start: number; end: number } | null>>;
  gifModalOpen: boolean;
  setGifModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleCaptureSnapshot: () => void;
  pipSupported: boolean;
  togglePip: () => Promise<void> | void;
  hasActiveSettingsBadge: boolean;
  toggleFullscreen: () => Promise<void> | void;
  handleAddBookmark: (label?: string) => void;
  handleSaveClipMarker: (label?: string) => void;
  seekTo: (timeSec: number, label?: string) => void;
  handleLoadClipLoop: (marker: MediaMarker) => void;
  handleOpenClipInGif: (marker: MediaMarker) => void;
  handleDeleteMarker: (id: string) => void;
  showHud: (msg: string) => void;
  adjustments: VideoAdjustments;
  setAdjustments: React.Dispatch<React.SetStateAction<VideoAdjustments>>;
  subtitleName: string | null;
  handleUploadSubtitleFile: (file: File) => Promise<void> | void;
  handleRemoveSubtitle: () => void;
}

export const LightboxTransportBar: React.FC<LightboxTransportBarProps> = ({
  kind,
  item,
  downloadHref,
  isEffectiveFullscreen,
  effectiveChromeHidden,
  viewportLayout,
  portalTarget,
  resumeChipSec,
  handleStartOver,
  dismissResumeChip,
  currentTime,
  safeDuration,
  seekBarRef,
  handleSeekPointerMove,
  setHoverSeek,
  setHoverSeekFrame,
  scrubActiveKeyRef,
  scrubTimerRef,
  hoverSeek,
  hoverSeekFrame,
  bufferedSegments,
  markerTicks,
  loopAPct,
  loopBPct,
  progressPct,
  handleSeekChange,
  showRemaining,
  setShowRemaining,
  isPlaying,
  togglePlayPause,
  stepFrame,
  seekBy,
  isMuted,
  volume,
  toggleMute,
  setVolumeLevel,
  playbackRate,
  applyPlaybackRate,
  isLooping,
  toggleLoop,
  hasMultipleItems,
  autoPlayNext,
  onToggleAutoPlayNext,
  subtitleUrl,
  subtitlesEnabled,
  handleToggleSubtitles,
  markersOpen,
  setMarkersOpen,
  settingsOpen,
  setSettingsOpen,
  markers,
  fitMode,
  setFitMode,
  handleCycleFitMode,
  loopA,
  loopB,
  handleSetLoopA,
  handleSetLoopB,
  handleClearLoopAB,
  mediaRef,
  setGifOverrideRange,
  gifModalOpen,
  setGifModalOpen,
  handleCaptureSnapshot,
  pipSupported,
  togglePip,
  hasActiveSettingsBadge,
  toggleFullscreen,
  handleAddBookmark,
  handleSaveClipMarker,
  seekTo,
  handleLoadClipLoop,
  handleOpenClipInGif,
  handleDeleteMarker,
  showHud,
  adjustments,
  setAdjustments,
  subtitleName,
  handleUploadSubtitleFile,
  handleRemoveSubtitle,
}) => {
  const [isScrubbingTouch, setIsScrubbingTouch] = useState(false);

  const clearSeekPreview = () => {
    setIsScrubbingTouch(false);
    setHoverSeek(null);
    setHoverSeekFrame(null);
    scrubActiveKeyRef.current = null;
    if (scrubTimerRef.current) {
      clearTimeout(scrubTimerRef.current);
      scrubTimerRef.current = null;
    }
  };

  const seekContainerWidth = seekBarRef.current?.clientWidth || (viewportLayout === 'portrait' ? 250 : 600);
  const clampedTooltipPct = hoverSeek
    ? clampSeekPreviewPercent(hoverSeek.pct, seekContainerWidth, Boolean(kind === 'video' && hoverSeekFrame))
    : 0;

  return (
    <div
      data-lightbox-chrome="true"
      data-testid="media-transport-bar"
      data-viewport-layout={viewportLayout}
      aria-hidden={effectiveChromeHidden}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className={`${
        isEffectiveFullscreen
          ? 'absolute bottom-0 inset-x-0 z-40 px-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] sm:px-6 pt-6 short-landscape:pt-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] short-landscape:pb-[max(0.375rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/65 to-transparent flex justify-center'
          : 'relative shrink-0 w-full max-w-3xl z-30 short-landscape:max-w-4xl'
      } transition-all duration-200 ${
        effectiveChromeHidden
          ? 'opacity-0 translate-y-2 pointer-events-none'
          : 'opacity-100 translate-y-0 pointer-events-auto'
      }`}
    >
      <div
        className={`relative w-full ${
          isEffectiveFullscreen
            ? 'max-w-5xl rounded-2xl bg-[#0D0D12]/84 border border-white/[0.12] backdrop-blur-lg px-2.5 sm:px-4 py-2 short-landscape:py-1.5 shadow-2xl space-y-1 sm:space-y-2 short-landscape:space-y-1'
            : 'rounded-2xl bg-[#111114]/94 border border-white/[0.12] backdrop-blur-md px-2.5 sm:px-4 py-2 short-landscape:py-1.5 shadow-2xl space-y-1 sm:space-y-2 short-landscape:space-y-1'
        }`}
      >
        {/* Resumed Playback Position Chip */}
        {resumeChipSec !== null && (
          <div
            data-testid="resume-position-chip"
            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/30 text-[11px] text-sky-100"
          >
            <span className="truncate font-medium">
              Resumed from{' '}
              <span className="font-mono tabular-nums text-sky-200">
                {formatMediaDuration(resumeChipSec)}
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="resume-start-over-btn"
                onClick={handleStartOver}
                className="font-semibold text-sky-200 hover:text-white underline underline-offset-2 cursor-pointer min-h-[32px] px-1"
              >
                Start over
              </button>
              <button
                type="button"
                onClick={dismissResumeChip}
                aria-label="Dismiss resume notice"
                className="text-sky-200/75 hover:text-white cursor-pointer w-7 h-7 flex items-center justify-center rounded-lg"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Seek Bar Row — Thumb-ergonomic 44px touch target on mobile */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <span
            data-testid="media-current-time"
            className="text-[11px] font-mono tabular-nums text-zinc-200 min-w-[36px] text-right shrink-0"
          >
            {formatMediaDuration(currentTime)}
          </span>

          <div
            ref={seekBarRef}
            onPointerDown={(e) => {
              setIsScrubbingTouch(true);
              handleSeekPointerMove(e);
            }}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={() => {
              if (isScrubbingTouch) clearSeekPreview();
            }}
            onPointerCancel={clearSeekPreview}
            onPointerLeave={() => {
              if (!isScrubbingTouch) clearSeekPreview();
            }}
            className="relative flex-1 h-11 sm:h-7 short-landscape:h-8 flex items-center group touch-none"
          >
            {/* Hover / Scrub Live Frame + Timestamp Preview Tooltip */}
            {hoverSeek && safeDuration > 0 && (
              <div
                data-testid="seek-hover-tooltip"
                style={{ left: `${clampedTooltipPct}%` }}
                className={`pointer-events-none absolute -translate-x-1/2 z-40 flex flex-col items-center gap-1 ${
                  kind === 'video' && hoverSeekFrame ? 'bottom-full mb-1.5' : '-top-7'
                }`}
              >
                {kind === 'video' && hoverSeekFrame && (
                  <div
                    data-testid="seek-hover-frame"
                    className="w-32 sm:w-36 aspect-video rounded-lg overflow-hidden bg-black border border-white/20 shadow-2xl"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={hoverSeekFrame}
                      alt={`Frame preview at ${formatMediaDuration(hoverSeek.time)}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <span className="px-1.5 py-0.5 rounded bg-black/90 border border-white/15 text-[10px] font-mono tabular-nums text-white shadow-lg whitespace-nowrap">
                  {formatMediaDuration(hoverSeek.time)}
                </span>
              </div>
            )}

            {/* Track Base + Multi-Segment Buffered Spans */}
            <div
              className={`relative w-full rounded-full bg-white/15 overflow-hidden transition-all ${
                isScrubbingTouch ? 'h-2.5' : 'h-1.5 group-hover:h-2'
              }`}
            >
              {bufferedSegments.map((seg, idx) => (
                <div
                  key={idx}
                  style={{ left: `${seg.startPct}%`, width: `${seg.widthPct}%` }}
                  className="absolute top-0 bottom-0 bg-white/25"
                />
              ))}
              {/* Saved Clip Marker Ranges */}
              {markerTicks
                .filter((t) => t.kind === 'clip')
                .map((t) => (
                  <div
                    key={t.id}
                    style={{ left: `${t.startPct}%`, width: `${t.widthPct}%` }}
                    className="absolute top-0 bottom-0 bg-emerald-400/45"
                  />
                ))}
              {/* A-B Loop Highlight Span */}
              {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
                <div
                  style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
                  className="absolute top-0 bottom-0 bg-amber-400/50"
                />
              )}
              <div
                style={{ width: `${progressPct}%` }}
                className="absolute left-0 top-0 bottom-0 rounded-full bg-blue-500"
              />
            </div>

            {/* Saved Bookmark Tick Dots */}
            {markerTicks
              .filter((t) => t.kind === 'bookmark')
              .map((t) => (
                <span
                  key={t.id}
                  data-testid="seek-bookmark-tick"
                  title={t.label}
                  style={{ left: `${t.startPct}%` }}
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-sky-300 ring-1 ring-black/60 z-10"
                />
              ))}

            {/* Loop A / B Pin Markers */}
            {loopAPct !== null && (
              <span
                style={{ left: `${loopAPct}%` }}
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-3 rounded-full bg-amber-300"
              />
            )}
            {loopBPct !== null && (
              <span
                style={{ left: `${loopBPct}%` }}
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-3 rounded-full bg-amber-300"
              />
            )}

            <input
              type="range"
              aria-label="Seek media timeline"
              min={0}
              max={safeDuration || 1}
              step={0.05}
              value={Math.min(currentTime, safeDuration || 1)}
              onChange={handleSeekChange}
              onTouchEnd={clearSeekPreview}
              onTouchCancel={clearSeekPreview}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-none"
            />
            <div
              style={{ left: `calc(${progressPct}% - 7px)` }}
              className={`pointer-events-none absolute w-3.5 h-3.5 sm:w-3 sm:h-3 rounded-full bg-white shadow-md ring-2 ring-blue-500/70 transition-transform ${
                isScrubbingTouch ? 'scale-125' : 'group-hover:scale-115'
              }`}
            />
          </div>

          <button
            type="button"
            data-testid="media-duration-time"
            onClick={() =>
              setShowRemaining((prev) => {
                const next = !prev;
                savePlayerPreferences({ showRemaining: next });
                return next;
              })
            }
            title={showRemaining ? 'Show total duration' : 'Show remaining time'}
            aria-label={showRemaining ? 'Show total duration' : 'Show remaining time'}
            className="text-[11px] font-mono tabular-nums text-zinc-400 hover:text-zinc-200 min-w-[42px] min-h-[36px] sm:min-h-0 flex items-center justify-start shrink-0 cursor-pointer rounded px-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/70"
          >
            {showRemaining
              ? formatRemainingTime(currentTime, safeDuration)
              : formatMediaDuration(safeDuration)}
          </button>
        </div>

        {/* Transport Buttons Row — Adaptive Touch Hitboxes across Portrait & Landscape */}
        <div className="flex items-center justify-between gap-1 sm:gap-2">
          {/* Left: Play/Pause, Frame Step (desktop/landscape), Skip ±10s, Mute & Volume */}
          <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause media' : 'Play media'}
              title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
              className="w-11 h-11 sm:w-9 sm:h-9 short-landscape:w-10 short-landscape:h-10 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white flex items-center justify-center shrink-0 cursor-pointer transition-transform"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 fill-white" />
              )}
            </button>

            {kind === 'video' && (
              <button
                type="button"
                onClick={() => stepFrame(-1)}
                aria-label="Previous frame"
                title="Previous frame (,)"
                className="hidden sm:flex short-landscape:hidden md:short-landscape:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s (J)"
              className="relative w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg text-zinc-300 hover:text-white active:bg-white/[0.12] hover:bg-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="absolute text-[7px] font-bold font-mono leading-none mt-0.5">
                10
              </span>
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L)"
              className="relative w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg text-zinc-300 hover:text-white active:bg-white/[0.12] hover:bg-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
            >
              <RotateCw className="w-4 h-4" />
              <span className="absolute text-[7px] font-bold font-mono leading-none mt-0.5">
                10
              </span>
            </button>

            {kind === 'video' && (
              <button
                type="button"
                onClick={() => stepFrame(1)}
                aria-label="Next frame"
                title="Next frame (.)"
                className="hidden sm:flex short-landscape:hidden md:short-landscape:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
              title="Mute (M)"
              className="w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg text-zinc-300 hover:text-white active:bg-white/[0.12] hover:bg-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-amber-300" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <input
              type="range"
              aria-label="Volume level"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolumeLevel(Number(e.target.value))}
              className="hidden md:block short-landscape:hidden w-16 lg:w-20 h-1 accent-blue-500 cursor-pointer"
            />
          </div>

          {/* Right: Speed, Adaptive Secondary Controls, Bookmarks, Settings, Fullscreen */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 relative">
            <button
              type="button"
              onClick={() => applyPlaybackRate(stepPlaybackRate(playbackRate, 'up'))}
              aria-label={`Playback speed ${playbackRate}x`}
              title="Step playback speed (< / >)"
              className="px-2 sm:px-2 min-w-[40px] h-11 sm:h-8 short-landscape:h-10 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] active:bg-white/[0.16] border border-white/[0.08] text-[11px] font-mono tabular-nums font-semibold text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {playbackRate}×
            </button>

            {/* On narrow portrait video, Loop/Captions/A-B/GIF/Download live inside the Settings bottom sheet to guarantee zero overflow and 44px hitboxes */}
            <button
              type="button"
              onClick={toggleLoop}
              aria-label={isLooping ? 'Disable loop' : 'Enable loop'}
              aria-pressed={isLooping}
              title="Loop current media"
              className={`${
                kind === 'audio' ? 'flex w-10 h-11 sm:w-8 sm:h-8' : 'hidden sm:flex w-8 h-8 short-landscape:w-10 short-landscape:h-10'
              } rounded-lg items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isLooping
                  ? 'bg-blue-600/25 text-blue-300 border border-blue-500/40'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Repeat className="w-4 h-4" />
            </button>

            {hasMultipleItems && (
              <button
                type="button"
                onClick={onToggleAutoPlayNext}
                aria-label={autoPlayNext ? 'Disable auto-play next' : 'Enable auto-play next'}
                aria-pressed={autoPlayNext}
                title="Auto-play next item when finished"
                className="hidden sm:flex short-landscape:hidden md:short-landscape:flex w-8 h-8 rounded-lg items-center justify-center transition-colors cursor-pointer shrink-0 text-zinc-300 hover:text-white hover:bg-white/[0.08]"
              >
                <ListVideo className={`w-4 h-4 ${autoPlayNext ? 'text-blue-300' : ''}`} />
              </button>
            )}

            {kind === 'video' && subtitleUrl && (
              <button
                type="button"
                onClick={handleToggleSubtitles}
                aria-label={subtitlesEnabled ? 'Hide captions' : 'Show captions'}
                aria-pressed={subtitlesEnabled}
                title="Toggle captions (C)"
                className="hidden sm:flex w-8 h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg items-center justify-center transition-colors cursor-pointer shrink-0 text-zinc-300 hover:text-white hover:bg-white/[0.08]"
              >
                <Subtitles className={`w-4 h-4 ${subtitlesEnabled ? 'text-blue-300' : ''}`} />
              </button>
            )}

            {/* Bookmarks & Saved Clips Trigger (video & audio) */}
            <button
              type="button"
              data-markers-trigger="true"
              data-testid="open-markers-btn"
              onClick={() => {
                setSettingsOpen(false);
                setMarkersOpen((prev) => !prev);
              }}
              aria-label="Bookmarks and clip markers"
              aria-expanded={markersOpen}
              title="Bookmarks & saved A-B clips (B to quick-mark)"
              className={`relative w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                markersOpen
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${markers.length > 0 ? 'fill-sky-400/35 text-sky-300' : ''}`} />
              {markers.length > 0 && !markersOpen && (
                <span className="absolute top-1.5 right-1 sm:-top-0.5 sm:-right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-sky-500 text-[9px] font-mono font-bold text-white flex items-center justify-center">
                  {markers.length > 9 ? '9+' : markers.length}
                </span>
              )}
            </button>

            {kind === 'video' && (
              <>
                <button
                  type="button"
                  onClick={handleCycleFitMode}
                  aria-label={`Aspect fit: ${VIDEO_FIT_MODE_LABELS[fitMode]}`}
                  title={`Aspect fit: ${VIDEO_FIT_MODE_LABELS[fitMode]} (A)`}
                  className={`hidden sm:flex short-landscape:w-10 short-landscape:h-10 w-8 h-8 rounded-lg items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    fitMode !== 'contain'
                      ? 'bg-blue-600/25 text-blue-300 border border-blue-500/40'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <Scaling className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  data-testid="quick-ab-loop-btn"
                  onClick={() => {
                    if (loopA === null) {
                      handleSetLoopA();
                    } else if (loopB === null) {
                      handleSetLoopB();
                    } else {
                      handleClearLoopAB();
                    }
                  }}
                  aria-label={
                    loopA === null
                      ? 'Set A-B loop start point'
                      : loopB === null
                        ? 'Set A-B loop end point'
                        : 'Clear A-B loop'
                  }
                  title={
                    loopA === null
                      ? 'Mark loop start (A)'
                      : loopB === null
                        ? 'Mark loop end (B)'
                        : `Looping ${formatMediaDuration(loopA)}–${formatMediaDuration(loopB)} (click to clear)`
                  }
                  className={`hidden sm:flex px-1.5 h-8 short-landscape:h-10 rounded-lg text-[10px] font-mono font-bold tracking-wide items-center justify-center border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    loopA !== null && loopB !== null
                      ? 'bg-emerald-600/30 text-emerald-200 border-emerald-500/50'
                      : loopA !== null
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/50'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-200'
                  }`}
                >
                  {loopA === null ? 'A–B' : loopB === null ? 'Set B' : 'A×B'}
                </button>

                <button
                  type="button"
                  data-testid="open-gif-extractor-btn"
                  onClick={() => {
                    setSettingsOpen(false);
                    setMarkersOpen(false);
                    setGifOverrideRange(null);
                    mediaRef.current?.pause();
                    setGifModalOpen(true);
                  }}
                  aria-label="Create GIF from clip"
                  title="Extract animated GIF from video clip"
                  className={`hidden sm:flex px-1.5 h-8 short-landscape:h-10 rounded-lg text-[10px] font-mono font-bold tracking-wide items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                    gifModalOpen
                      ? 'bg-blue-600/30 text-blue-200 border-blue-500/45'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-200'
                  }`}
                >
                  GIF
                </button>

                <button
                  type="button"
                  onClick={handleCaptureSnapshot}
                  aria-label="Capture video frame snapshot"
                  title="Save current frame as PNG"
                  className="hidden md:flex short-landscape:hidden w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer shrink-0"
                >
                  <Camera className="w-4 h-4" />
                </button>

                {pipSupported && (
                  <button
                    type="button"
                    onClick={() => void togglePip()}
                    aria-label="Picture in picture"
                    title="Picture in Picture (P)"
                    className="hidden md:flex short-landscape:hidden w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer shrink-0"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  data-settings-trigger="true"
                  onClick={() => {
                    setMarkersOpen(false);
                    setSettingsOpen((prev) => !prev);
                  }}
                  aria-label="Video settings"
                  aria-expanded={settingsOpen}
                  title="Video settings (Speed, Fit, A-B Loop, Picture, Captions)"
                  className={`relative w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    settingsOpen
                      ? 'bg-blue-600/30 text-blue-200 border border-blue-500/45'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  {(hasActiveSettingsBadge || (viewportLayout === 'portrait' && isLooping)) && !settingsOpen && (
                    <span className="absolute top-2 right-1.5 sm:top-1.5 sm:right-1.5 w-1.5 h-1.5 rounded-full bg-blue-400" />
                  )}
                </button>
              </>
            )}

            <a
              href={downloadHref}
              download={item.filename}
              aria-label={`Download ${item.filename}`}
              title="Download media"
              className={`${
                kind === 'audio'
                  ? 'flex w-10 h-11 sm:w-8 sm:h-8'
                  : 'hidden sm:flex short-landscape:hidden md:short-landscape:flex w-8 h-8'
              } rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center shrink-0`}
            >
              <Download className="w-4 h-4" />
            </a>

            {kind === 'video' && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isEffectiveFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={isEffectiveFullscreen ? 'Exit fullscreen (Esc / F)' : 'Fullscreen (F)'}
                className={`w-10 h-11 sm:w-8 sm:h-8 short-landscape:w-10 short-landscape:h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isEffectiveFullscreen
                    ? 'bg-white/[0.15] text-white border border-white/[0.2]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {isEffectiveFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            )}

            {/* Bookmarks & Saved Clip Markers Popover / Sheet */}
            <MediaMarkersPopover
              isOpen={markersOpen}
              onClose={() => setMarkersOpen(false)}
              kind={kind}
              currentTime={currentTime}
              loopA={loopA}
              loopB={loopB}
              markers={markers}
              onAddBookmark={(lbl) => handleAddBookmark(lbl)}
              onSaveClipMarker={(lbl) => handleSaveClipMarker(lbl)}
              onJumpToMarker={(m) => {
                seekTo(m.timeSec, m.label);
                setMarkersOpen(false);
              }}
              onLoadClipLoop={handleLoadClipLoop}
              onOpenClipInGif={kind === 'video' ? handleOpenClipInGif : undefined}
              onDeleteMarker={handleDeleteMarker}
              viewportLayout={viewportLayout}
              portalTarget={portalTarget}
            />

            {/* Video Player Settings Popover / Sheet */}
            {kind === 'video' && (
              <VideoPlayerSettingsMenu
                isOpen={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                playbackRate={playbackRate}
                onChangePlaybackRate={applyPlaybackRate}
                fitMode={fitMode}
                onChangeFitMode={(mode) => {
                  setFitMode(mode);
                  savePlayerPreferences({ fitMode: mode });
                  showHud(`Fit: ${VIDEO_FIT_MODE_LABELS[mode]}`);
                }}
                hasMultipleItems={hasMultipleItems}
                autoPlayNext={autoPlayNext}
                onToggleAutoPlayNext={onToggleAutoPlayNext}
                loopA={loopA}
                loopB={loopB}
                onSetLoopA={handleSetLoopA}
                onSetLoopB={handleSetLoopB}
                onClearLoopAB={handleClearLoopAB}
                onSaveLoopAsMarker={() => handleSaveClipMarker()}
                adjustments={adjustments}
                onChangeAdjustments={setAdjustments}
                onResetAdjustments={() => {
                  setAdjustments(DEFAULT_VIDEO_ADJUSTMENTS);
                  showHud('Picture reset');
                }}
                subtitleName={subtitleName}
                subtitlesEnabled={subtitlesEnabled}
                onUploadSubtitleFile={(file) => void handleUploadSubtitleFile(file)}
                onToggleSubtitles={handleToggleSubtitles}
                onRemoveSubtitle={handleRemoveSubtitle}
                isFullscreen={isEffectiveFullscreen}
                viewportLayout={viewportLayout}
                portalTarget={portalTarget}
                isLooping={isLooping}
                onToggleLoop={toggleLoop}
                volume={volume}
                isMuted={isMuted}
                onChangeVolume={setVolumeLevel}
                onToggleMute={toggleMute}
                onStepFrame={stepFrame}
                onCaptureSnapshot={handleCaptureSnapshot}
                pipSupported={pipSupported}
                onTogglePip={togglePip}
                onOpenGifExtractor={() => {
                  setGifOverrideRange(null);
                  mediaRef.current?.pause();
                  setGifModalOpen(true);
                }}
                downloadHref={downloadHref}
                downloadFilename={item.filename}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
