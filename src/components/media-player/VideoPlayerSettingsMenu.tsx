'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkPlus,
  Camera,
  Download,
  Film,
  FlipHorizontal2,
  PictureInPicture2,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatMediaDuration } from '@/utils/gallery/folderGalleryLogic';
import {
  VIDEO_FIT_MODES,
  VIDEO_FIT_MODE_LABELS,
  VIDEO_PLAYBACK_RATES,
  hasCustomVideoAdjustments,
  type PlayerViewportLayout,
  type VideoAdjustments,
  type VideoFitMode,
} from '@/utils/media/videoPlayerLogic';

type SettingsTab = 'playback' | 'picture' | 'captions' | 'keys';

interface VideoPlayerSettingsMenuProps {
  isOpen: boolean;
  onClose: () => void;
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
  fitMode: VideoFitMode;
  onChangeFitMode: (mode: VideoFitMode) => void;
  hasMultipleItems: boolean;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: () => void;
  loopA: number | null;
  loopB: number | null;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onClearLoopAB: () => void;
  onSaveLoopAsMarker?: () => void;
  adjustments: VideoAdjustments;
  onChangeAdjustments: (next: VideoAdjustments) => void;
  onResetAdjustments: () => void;
  subtitleName: string | null;
  subtitlesEnabled: boolean;
  onUploadSubtitleFile: (file: File) => void;
  onToggleSubtitles: () => void;
  onRemoveSubtitle: () => void;
  isFullscreen?: boolean;
  viewportLayout?: PlayerViewportLayout;
  portalTarget?: HTMLElement | null;
  isLooping?: boolean;
  onToggleLoop?: () => void;
  volume?: number;
  isMuted?: boolean;
  onChangeVolume?: (val: number) => void;
  onToggleMute?: () => void;
  onStepFrame?: (dir: -1 | 1) => void;
  onCaptureSnapshot?: () => void;
  pipSupported?: boolean;
  onTogglePip?: () => void;
  onOpenGifExtractor?: () => void;
  downloadHref?: string;
  downloadFilename?: string;
}

const SHORTCUT_ROWS: Array<{ keys: string; label: string }> = [
  { keys: 'Space / K', label: 'Play or pause' },
  { keys: 'J / L', label: 'Seek -10s / +10s' },
  { keys: ', / .', label: 'Step -1 / +1 frame' },
  { keys: '↑ / ↓', label: 'Volume ±5%' },
  { keys: 'M', label: 'Mute / unmute' },
  { keys: '< / >', label: 'Speed down / up' },
  { keys: 'B', label: 'Add bookmark at time' },
  { keys: 'F', label: 'Toggle fullscreen' },
  { keys: 'A', label: 'Cycle aspect fit' },
  { keys: 'C', label: 'Toggle captions' },
  { keys: 'P', label: 'Picture-in-picture' },
  { keys: '0 – 9', label: 'Jump to 0% – 90%' },
];

export const VideoPlayerSettingsMenu: React.FC<VideoPlayerSettingsMenuProps> = ({
  isOpen,
  onClose,
  playbackRate,
  onChangePlaybackRate,
  fitMode,
  onChangeFitMode,
  hasMultipleItems,
  autoPlayNext,
  onToggleAutoPlayNext,
  loopA,
  loopB,
  onSetLoopA,
  onSetLoopB,
  onClearLoopAB,
  onSaveLoopAsMarker,
  adjustments,
  onChangeAdjustments,
  onResetAdjustments,
  subtitleName,
  subtitlesEnabled,
  onUploadSubtitleFile,
  onToggleSubtitles,
  onRemoveSubtitle,
  isFullscreen,
  viewportLayout = 'desktop',
  portalTarget,
  isLooping,
  onToggleLoop,
  volume,
  isMuted,
  onChangeVolume,
  onToggleMute,
  onStepFrame,
  onCaptureSnapshot,
  pipSupported,
  onTogglePip,
  onOpenGifExtractor,
  downloadHref,
  downloadFilename,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('playback');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isSheetMode = viewportLayout !== 'desktop';
  const isShortLandscape = viewportLayout === 'short-landscape';

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-settings-trigger="true"]')) return;
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAdjusted = hasCustomVideoAdjustments(adjustments);

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'playback', label: 'Playback' },
    { id: 'picture', label: 'Picture' },
    { id: 'captions', label: 'Captions' },
    { id: 'keys', label: 'Keys' },
  ];

  const rowHeightClass = isSheetMode ? 'min-h-[44px]' : 'h-8';

  const panelBody = (
    <div
      ref={menuRef}
      role={isSheetMode ? 'dialog' : 'region'}
      aria-modal={isSheetMode || undefined}
      aria-label="Video player settings"
      data-testid="video-settings-menu"
      data-sheet-mode={isSheetMode ? viewportLayout : 'popover'}
      data-lightbox-chrome="true"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className={
        isShortLandscape
          ? 'fixed top-2 bottom-2 right-[max(0.5rem,env(safe-area-inset-right))] w-[min(390px,calc(100vw-24px))] max-h-[calc(100dvh-16px)] flex flex-col rounded-2xl bg-[#111116]/96 border border-white/[0.14] backdrop-blur-xl shadow-2xl overflow-hidden z-[10002] text-zinc-200 animate-fadeIn'
          : isSheetMode
            ? 'fixed inset-x-0 bottom-0 max-h-[82dvh] flex flex-col rounded-t-3xl bg-[#111116]/98 border-t border-white/[0.15] backdrop-blur-xl shadow-2xl overflow-hidden z-[10002] text-zinc-200 pb-[max(0.5rem,env(safe-area-inset-bottom))] animate-fadeIn'
            : `absolute right-0 bottom-full mb-2.5 w-[min(356px,calc(100vw-24px))] max-h-[min(420px,64vh)] flex flex-col rounded-2xl bg-[#111116]/95 border border-white/[0.14] backdrop-blur-xl shadow-2xl overflow-hidden z-50 text-zinc-200 ${
                isFullscreen ? 'mr-0' : ''
              }`
      }
    >
      {/* Mobile Portrait Grab Handle */}
      {isSheetMode && !isShortLandscape && (
        <div className="pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-white/25" />
        </div>
      )}

      {/* Header Tabs */}
      <div className="flex items-center justify-between gap-1.5 border-b border-white/[0.08] px-2.5 py-2 bg-white/[0.02] shrink-0">
        <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center px-2 ${
                  isSheetMode ? 'min-h-[40px]' : 'py-1.5'
                } rounded-lg text-xs sm:text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                  active
                    ? 'bg-blue-600/25 text-blue-200 border border-blue-500/35'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06] border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video settings"
          className={`${
            isSheetMode ? 'w-11 h-11' : 'w-7 h-7'
          } rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer`}
        >
          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="p-3.5 sm:p-3 overflow-y-auto overscroll-contain space-y-4">
        {activeTab === 'playback' && (
          <>
            {/* Mobile Quick Tools Grid (surfaces controls hidden on narrow portrait/landscape bars) */}
            {isSheetMode && (
              <div className="space-y-2.5 pb-3 border-b border-white/[0.08]">
                <span className="block text-xs font-semibold text-zinc-300">
                  Quick Tools
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {onStepFrame && (
                    <>
                      <button
                        type="button"
                        onClick={() => onStepFrame(-1)}
                        className="min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <SkipBack className="w-3.5 h-3.5 shrink-0" />
                        <span>-1 Frame</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStepFrame(1)}
                        className="min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <SkipForward className="w-3.5 h-3.5 shrink-0" />
                        <span>+1 Frame</span>
                      </button>
                    </>
                  )}

                  {onCaptureSnapshot && (
                    <button
                      type="button"
                      onClick={() => {
                        onCaptureSnapshot();
                        onClose();
                      }}
                      className="min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span>Snapshot</span>
                    </button>
                  )}

                  {onOpenGifExtractor && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenGifExtractor();
                      }}
                      className="min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Film className="w-3.5 h-3.5 shrink-0" />
                      <span>Make GIF</span>
                    </button>
                  )}

                  {pipSupported && onTogglePip && (
                    <button
                      type="button"
                      onClick={() => {
                        void onTogglePip();
                        onClose();
                      }}
                      className="min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
                      <span>PiP</span>
                    </button>
                  )}

                  {downloadHref && (
                    <a
                      href={downloadHref}
                      download={downloadFilename}
                      className={`${
                        pipSupported ? '' : 'col-span-2'
                      } min-h-[44px] px-2 rounded-xl text-xs font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-200 flex items-center justify-center gap-1.5 whitespace-nowrap`}
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Save File</span>
                    </a>
                  )}
                </div>

                {typeof volume === 'number' && onChangeVolume && onToggleMute && (
                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onToggleMute}
                      aria-label={isMuted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
                      className="w-11 h-11 rounded-xl bg-white/[0.05] border border-white/[0.08] text-zinc-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      aria-label="Volume slider"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => onChangeVolume(Number(e.target.value))}
                      className="flex-1 h-2 accent-blue-500 cursor-pointer"
                    />
                    <span className="text-xs font-mono tabular-nums text-zinc-400 min-w-[36px] text-right">
                      {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Speed Grid */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300">
                  Speed
                </span>
                <span className="text-xs font-mono tabular-nums text-blue-300">
                  {playbackRate}×
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {VIDEO_PLAYBACK_RATES.map((rate) => {
                  const selected = Math.abs(playbackRate - rate) < 0.01;
                  return (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onChangePlaybackRate(rate)}
                      aria-pressed={selected}
                      className={`${
                        isSheetMode ? 'min-h-[44px]' : 'h-7'
                      } rounded-lg text-xs sm:text-[11px] font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                      }`}
                    >
                      {rate}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Fit Mode */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-zinc-300">
                Frame Fit
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {VIDEO_FIT_MODES.map((mode) => {
                  const selected = fitMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeFitMode(mode)}
                      aria-pressed={selected}
                      className={`${rowHeightClass} rounded-lg text-xs sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-600/25 border-blue-500/45 text-blue-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                      }`}
                    >
                      {VIDEO_FIT_MODE_LABELS[mode]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* A-B Loop */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <Repeat className="w-3.5 h-3.5" />
                  A-B Loop
                </span>
                {(loopA !== null || loopB !== null) && (
                  <span className="text-[11px] font-mono tabular-nums text-amber-300">
                    {loopA !== null ? formatMediaDuration(loopA) : '--:--'} →{' '}
                    {loopB !== null ? formatMediaDuration(loopB) : '--:--'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={onSetLoopA}
                  className={`${rowHeightClass} rounded-lg text-xs sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                    loopA !== null
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                  }`}
                >
                  Set A
                </button>
                <button
                  type="button"
                  onClick={onSetLoopB}
                  className={`${rowHeightClass} rounded-lg text-xs sm:text-[11px] font-medium border transition-colors cursor-pointer ${
                    loopB !== null
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                  }`}
                >
                  Set B
                </button>
                <button
                  type="button"
                  onClick={onClearLoopAB}
                  disabled={loopA === null && loopB === null}
                  className={`${rowHeightClass} rounded-lg text-xs sm:text-[11px] font-medium border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                >
                  Clear
                </button>
              </div>
              {onSaveLoopAsMarker && loopA !== null && loopB !== null && loopB > loopA + 0.1 && (
                <button
                  type="button"
                  onClick={onSaveLoopAsMarker}
                  className={`w-full ${
                    isSheetMode ? 'min-h-[44px]' : 'h-7'
                  } rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs sm:text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save A-B Range as Clip Marker</span>
                </button>
              )}
            </div>

            {/* Playback Toggles (Loop + Auto-play Next) */}
            {(onToggleLoop || hasMultipleItems) && (
              <div className="pt-2 border-t border-white/[0.08] space-y-1">
                {onToggleLoop && isSheetMode && (
                  <div className="flex items-center justify-between min-h-[44px]">
                    <span className="text-xs text-zinc-300">Loop current video</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(isLooping)}
                      onClick={onToggleLoop}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                        isLooping ? 'bg-blue-600' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          isLooping ? 'left-[24px]' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                )}
                {hasMultipleItems && (
                  <div className="flex items-center justify-between min-h-[44px]">
                    <span className="text-xs text-zinc-300">Auto-play next item</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoPlayNext}
                      onClick={onToggleAutoPlayNext}
                      className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                        autoPlayNext ? 'bg-blue-600' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          autoPlayNext ? 'left-[24px]' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'picture' && (
          <div className="space-y-3">
            {/* Brightness */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-[11px]">
                <span className="text-zinc-300 font-medium">Brightness</span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {Math.round(adjustments.brightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Video brightness"
                min={0.5}
                max={1.8}
                step={0.05}
                value={adjustments.brightness}
                onChange={(e) =>
                  onChangeAdjustments({ ...adjustments, brightness: Number(e.target.value) })
                }
                className="w-full h-2 accent-blue-500 cursor-pointer"
              />
            </label>

            {/* Contrast */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-[11px]">
                <span className="text-zinc-300 font-medium">Contrast</span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {Math.round(adjustments.contrast * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Video contrast"
                min={0.5}
                max={1.8}
                step={0.05}
                value={adjustments.contrast}
                onChange={(e) =>
                  onChangeAdjustments({ ...adjustments, contrast: Number(e.target.value) })
                }
                className="w-full h-2 accent-blue-500 cursor-pointer"
              />
            </label>

            {/* Saturation */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs sm:text-[11px]">
                <span className="text-zinc-300 font-medium">Saturation</span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {Math.round(adjustments.saturation * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Video saturation"
                min={0}
                max={2}
                step={0.05}
                value={adjustments.saturation}
                onChange={(e) =>
                  onChangeAdjustments({ ...adjustments, saturation: Number(e.target.value) })
                }
                className="w-full h-2 accent-blue-500 cursor-pointer"
              />
            </label>

            <div className="flex items-center gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() =>
                  onChangeAdjustments({ ...adjustments, flipH: !adjustments.flipH })
                }
                aria-pressed={adjustments.flipH}
                className={`flex-1 ${rowHeightClass} rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  adjustments.flipH
                    ? 'bg-blue-600/25 border-blue-500/45 text-blue-200'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Flip H</span>
              </button>
              <button
                type="button"
                onClick={onResetAdjustments}
                disabled={!isAdjusted}
                className={`flex-1 ${rowHeightClass} rounded-lg text-xs font-medium border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'captions' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".vtt,.srt,text/vtt,application/x-subrip"
              className="hidden"
              data-testid="subtitle-file-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadSubtitleFile(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`w-full ${
                isSheetMode ? 'min-h-[44px]' : 'h-9'
              } rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-blue-200 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{subtitleName ? 'Replace Subtitle (.vtt / .srt)' : 'Load Subtitle (.vtt / .srt)'}</span>
            </button>

            {subtitleName ? (
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-200 truncate" title={subtitleName}>
                    {subtitleName}
                  </span>
                  <button
                    type="button"
                    onClick={onRemoveSubtitle}
                    aria-label="Remove subtitle track"
                    className={`${
                      isSheetMode ? 'w-10 h-10' : 'w-7 h-7'
                    } rounded-lg text-zinc-400 hover:text-red-300 hover:bg-red-500/10 flex items-center justify-center shrink-0 cursor-pointer`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Display captions</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={subtitlesEnabled}
                    onClick={onToggleSubtitles}
                    className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                      subtitlesEnabled ? 'bg-blue-600' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        subtitlesEnabled ? 'left-[24px]' : 'left-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs sm:text-[11px] text-zinc-400 leading-relaxed">
                Load any local <span className="font-mono text-zinc-300">.vtt</span> or{' '}
                <span className="font-mono text-zinc-300">.srt</span> subtitle file. SRT files are
                converted automatically in your browser.
              </p>
            )}
          </div>
        )}

        {activeTab === 'keys' && (
          <div className="space-y-1.5">
            {isSheetMode && (
              <div className="mb-2 pb-2 border-b border-white/[0.08] space-y-1 text-xs text-zinc-300">
                <div className="flex items-center justify-between py-0.5">
                  <span>Seek -10s / +10s</span>
                  <span className="font-mono text-[11px] text-zinc-400">Double-tap L / R</span>
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span>Show / Hide UI</span>
                  <span className="font-mono text-[11px] text-zinc-400">Single tap stage</span>
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span>Play / Pause</span>
                  <span className="font-mono text-[11px] text-zinc-400">Double-tap center</span>
                </div>
              </div>
            )}
            {SHORTCUT_ROWS.map((row) => (
              <div
                key={row.keys}
                className="flex items-center justify-between py-1 border-b border-white/[0.05] last:border-b-0"
              >
                <span className="text-[11px] text-zinc-300">{row.label}</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.07] border border-white/[0.1] text-[10px] font-mono text-zinc-200">
                  {row.keys}
                </kbd>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (isSheetMode && typeof document !== 'undefined') {
    const target = portalTarget || document.body;
    return createPortal(
      <>
        <div
          aria-hidden="true"
          data-lightbox-chrome="true"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[10001] bg-black/55 backdrop-blur-[2px]"
        />
        {panelBody}
      </>,
      target
    );
  }

  return panelBody;
};
