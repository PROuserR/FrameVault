'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Music,
  AlertCircle,
  ListVideo,
  Loader2,
} from 'lucide-react';
import {
  formatMediaDuration,
  type FolderGalleryItem,
} from '../utils/folderGalleryLogic';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

interface LightboxMediaPlayerProps {
  item: FolderGalleryItem;
  kind: 'video' | 'audio';
  isUiHidden: boolean;
  hasMultipleItems: boolean;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: () => void;
  onEndedNext: () => void;
  onToggleUiHidden: () => void;
  onMetadata?: (meta: { durationSec: number; width: number; height: number }) => void;
  transformStyle?: React.CSSProperties;
  stageBounds?: { w: number; h: number };
  isSwiping?: boolean;
}

export const LightboxMediaPlayer: React.FC<LightboxMediaPlayerProps> = ({
  item,
  kind,
  isUiHidden,
  hasMultipleItems,
  autoPlayNext,
  onToggleAutoPlayNext,
  onEndedNext,
  onToggleUiHidden,
  onMetadata,
  transformStyle,
  stageBounds,
  isSwiping,
}) => {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const onEndedNextRef = useRef(onEndedNext);
  const autoPlayNextRef = useRef(autoPlayNext);
  const hasMultipleRef = useRef(hasMultipleItems);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [hasError, setHasError] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(item.durationSec || 0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [pipSupported, setPipSupported] = useState<boolean>(false);

  useEffect(() => {
    onEndedNextRef.current = onEndedNext;
    autoPlayNextRef.current = autoPlayNext;
    hasMultipleRef.current = hasMultipleItems;
  }, [onEndedNext, autoPlayNext, hasMultipleItems]);

  useEffect(() => {
    if (typeof document !== 'undefined' && kind === 'video') {
      setPipSupported(Boolean(document.pictureInPictureEnabled));
    } else {
      setPipSupported(false);
    }
  }, [kind]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Reset transient playback state when item changes
  useEffect(() => {
    setHasError(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setBufferedEnd(0);
    setDuration(item.durationSec || 0);

    const el = mediaRef.current;
    if (el) {
      el.volume = volume;
      el.muted = isMuted;
      el.playbackRate = playbackRate;
      el.loop = isLooping;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay may be blocked by browser policy until user interaction
          setIsPlaying(false);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.previewUrl]);

  const togglePlayPause = useCallback(() => {
    const el = mediaRef.current;
    if (!el || hasError) return;
    if (el.paused || el.ended) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => setIsPlaying(false));
      }
    } else {
      el.pause();
    }
  }, [hasError]);

  const seekBy = useCallback((deltaSec: number) => {
    const el = mediaRef.current;
    if (!el) return;
    const total = Number.isFinite(el.duration) ? el.duration : duration;
    const next = Math.max(0, Math.min(total > 0 ? total : Infinity, el.currentTime + deltaSec));
    el.currentTime = next;
    setCurrentTime(next);
  }, [duration]);

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    const el = mediaRef.current;
    if (!el || !Number.isFinite(val)) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const toggleMute = useCallback(() => {
    const el = mediaRef.current;
    setIsMuted((prev) => {
      const next = !prev;
      if (el) el.muted = next;
      return next;
    });
  }, []);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Math.max(0, Math.min(1, Number(e.target.value)));
    setVolume(val);
    const el = mediaRef.current;
    if (el) {
      el.volume = val;
      if (val > 0 && el.muted) {
        el.muted = false;
        setIsMuted(false);
      } else if (val === 0) {
        el.muted = true;
        setIsMuted(true);
      }
    }
  };

  const cyclePlaybackRate = () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
    if (mediaRef.current) {
      mediaRef.current.playbackRate = next;
    }
  };

  const toggleLoop = () => {
    setIsLooping((prev) => {
      const next = !prev;
      if (mediaRef.current) mediaRef.current.loop = next;
      return next;
    });
  };

  const toggleFullscreen = async () => {
    const container = playerContainerRef.current;
    if (!container || typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      } else {
        const videoEl = mediaRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        videoEl?.webkitEnterFullscreen?.();
      }
    } catch {
      // ignore fullscreen rejection
    }
  };

  const togglePip = async () => {
    const videoEl = mediaRef.current as HTMLVideoElement | null;
    if (!videoEl || kind !== 'video' || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (videoEl.requestPictureInPicture) {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // ignore PiP rejection
    }
  };

  // Media-specific keyboard shortcuts (Space/K play-pause, J/L seek ±10s, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const lower = e.key.toLowerCase();
      if (e.key === ' ' || lower === 'k') {
        e.preventDefault();
        e.stopPropagation();
        togglePlayPause();
      } else if (lower === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (lower === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (lower === 'm') {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [seekBy, toggleMute, togglePlayPause]);

  const updateBuffered = () => {
    const el = mediaRef.current;
    if (!el || !el.buffered || el.buffered.length === 0) return;
    try {
      setBufferedEnd(el.buffered.end(el.buffered.length - 1));
    } catch {
      // ignore
    }
  };

  const safeDuration = duration > 0 && Number.isFinite(duration) ? duration : 0;
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const bufferedPct = safeDuration > 0 ? Math.min(100, (bufferedEnd / safeDuration) * 100) : 0;

  const isQuarterTurn = Math.abs(item.rotationDeg) % 180 !== 0;
  const hasBounds = Boolean(stageBounds && stageBounds.w > 0 && stageBounds.h > 0);
  const downloadHref = item.previewUrl.includes('/api/smb/file')
    ? `${item.previewUrl}${item.previewUrl.includes('?') ? '&' : '?'}download=1`
    : item.previewUrl;

  return (
    <div
      ref={playerContainerRef}
      data-testid="lightbox-media-player"
      data-media-kind={kind}
      data-playing={isPlaying ? 'true' : 'false'}
      className={`relative w-full h-full flex flex-col items-center justify-center gap-3 sm:gap-4 min-w-0 min-h-0 ${
        isFullscreen ? 'bg-black p-4' : ''
      }`}
    >
      {/* Visual Stage */}
      {hasError ? (
        <div
          data-lightbox-chrome="true"
          className="max-w-sm mx-4 rounded-2xl bg-[#141418]/95 border border-white/[0.12] p-6 text-center space-y-3 shadow-2xl"
        >
          <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">
              Unable to play {item.format} in this browser
            </p>
            <p className="text-xs text-zinc-400">
              This codec or container may not be supported natively. Download the file to play it locally.
            </p>
          </div>
          <a
            href={downloadHref}
            download={item.filename}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download {item.filename}</span>
          </a>
        </div>
      ) : kind === 'video' ? (
        <div className="flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          style={transformStyle}
          className={`relative flex items-center justify-center w-full h-full max-w-full max-h-full ${
            isSwiping ? '' : 'transition-transform duration-200 ease-out'
          }`}
        >
          <video
            ref={(el) => {
              mediaRef.current = el;
            }}
            src={item.previewUrl}
            playsInline
            preload="metadata"
            data-testid="lightbox-video-element"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              const dur = Number.isFinite(v.duration) ? v.duration : 0;
              setDuration(dur);
              onMetadata?.({
                durationSec: dur,
                width: v.videoWidth || 0,
                height: v.videoHeight || 0,
              });
            }}
            onTimeUpdate={(e) => {
              setCurrentTime(e.currentTarget.currentTime);
              updateBuffered();
            }}
            onProgress={updateBuffered}
            onPlay={() => {
              setIsPlaying(true);
              setIsBuffering(false);
            }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onError={() => {
              setHasError(true);
              setIsPlaying(false);
              setIsBuffering(false);
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (!isLooping && autoPlayNextRef.current && hasMultipleRef.current) {
                onEndedNextRef.current();
              }
            }}
            style={{
              transform: item.rotationDeg ? `rotate(${item.rotationDeg}deg)` : undefined,
              ...(isQuarterTurn && hasBounds && stageBounds
                ? {
                    maxWidth: Math.max(120, stageBounds.h - 140),
                    maxHeight: stageBounds.w,
                  }
                : {}),
            }}
            className="max-w-full max-h-full w-auto h-auto rounded-lg shadow-2xl bg-black cursor-pointer object-contain"
          />

          {/* Buffering Spinner */}
          {isBuffering && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            </div>
          )}

          {/* Center Play Overlay when Paused */}
          {!isPlaying && !isBuffering && (
            <button
              type="button"
              data-lightbox-chrome="true"
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              aria-label={`Play ${item.filename}`}
              className="absolute w-16 h-16 rounded-full bg-black/65 hover:bg-blue-600/90 border border-white/25 text-white flex items-center justify-center backdrop-blur-md shadow-2xl transition-all hover:scale-105 cursor-pointer"
            >
              <Play className="w-7 h-7 ml-1 fill-white" />
            </button>
          )}
        </div>
        </div>
      ) : (
        /* Audio Studio Stage */
        <div className="flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          style={transformStyle}
          className={`flex flex-col items-center justify-center gap-4 sm:gap-5 px-4 sm:px-6 py-2 max-w-md w-full ${
            isSwiping ? '' : 'transition-transform duration-200 ease-out'
          }`}
        >
          <audio
            ref={(el) => {
              mediaRef.current = el;
            }}
            src={item.previewUrl}
            preload="metadata"
            data-testid="lightbox-audio-element"
            onLoadedMetadata={(e) => {
              const a = e.currentTarget;
              const dur = Number.isFinite(a.duration) ? a.duration : 0;
              setDuration(dur);
              onMetadata?.({ durationSec: dur, width: 0, height: 0 });
            }}
            onTimeUpdate={(e) => {
              setCurrentTime(e.currentTarget.currentTime);
              updateBuffered();
            }}
            onProgress={updateBuffered}
            onPlay={() => {
              setIsPlaying(true);
              setIsBuffering(false);
            }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onError={() => {
              setHasError(true);
              setIsPlaying(false);
              setIsBuffering(false);
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (!isLooping && autoPlayNextRef.current && hasMultipleRef.current) {
                onEndedNextRef.current();
              }
            }}
          />

          <div
            data-lightbox-chrome="true"
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause();
            }}
            role="button"
            tabIndex={0}
            aria-label={isPlaying ? `Pause ${item.filename}` : `Play ${item.filename}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                togglePlayPause();
              }
            }}
            className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full bg-gradient-to-br from-[#1C1C24] via-[#101015] to-[#09090B] border border-white/[0.14] shadow-2xl flex items-center justify-center cursor-pointer group"
          >
            <div
              className={`absolute inset-3 rounded-full border border-white/[0.08] ${
                isPlaying ? 'animate-[spin_9s_linear_infinite]' : ''
              }`}
            >
              <div className="w-2 h-2 rounded-full bg-blue-500/80 mx-auto mt-1.5" />
            </div>
            <div className="w-16 h-16 rounded-full bg-blue-600/20 border border-blue-400/35 text-blue-300 flex items-center justify-center group-hover:bg-blue-600/35 transition-colors">
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Music className="w-7 h-7" />
              )}
            </div>
          </div>

          <div className="text-center space-y-1.5 min-w-0 max-w-full">
            <h3 className="font-display text-base sm:text-lg font-bold text-white truncate px-2">
              {item.filename}
            </h3>
            <p className="text-xs font-mono text-zinc-400">
              {item.format} · {item.subfolder}
              {safeDuration > 0 ? ` · ${formatMediaDuration(safeDuration)}` : ''}
            </p>
          </div>

          {/* Minimal Animated Level Bars */}
          <div className="flex items-end justify-center gap-1 h-7" aria-hidden="true">
            {[0.45, 0.85, 0.6, 1, 0.55, 0.9, 0.4, 0.75, 0.5, 0.8].map((peak, i) => (
              <span
                key={i}
                style={{
                  height: isPlaying ? `${Math.round(peak * 100)}%` : '22%',
                  animationDelay: `${i * 90}ms`,
                }}
                className={`w-1 rounded-full transition-all duration-300 ${
                  isPlaying ? 'bg-blue-400 animate-pulse' : 'bg-white/20'
                }`}
              />
            ))}
          </div>
        </div>
        </div>
      )}

      {/* Custom Player Transport Control Bar */}
      {!hasError && (
        <div
          data-lightbox-chrome="true"
          aria-hidden={isUiHidden}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className={`relative shrink-0 w-full max-w-2xl z-30 rounded-2xl bg-[#111114]/92 border border-white/[0.12] backdrop-blur-md px-3 sm:px-4 py-2.5 shadow-2xl space-y-2 transition-all duration-200 ${
            isUiHidden
              ? 'opacity-0 translate-y-2 pointer-events-none'
              : 'opacity-100 translate-y-0 pointer-events-auto'
          }`}
        >
          {/* Seek Bar Row */}
          <div className="flex items-center gap-2.5">
            <span
              data-testid="media-current-time"
              className="text-[11px] font-mono tabular-nums text-zinc-200 min-w-[36px] text-right"
            >
              {formatMediaDuration(currentTime)}
            </span>

            <div className="relative flex-1 h-6 flex items-center group">
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  style={{ width: `${bufferedPct}%` }}
                  className="h-full bg-white/25 transition-all duration-150"
                />
              </div>
              <div
                style={{ width: `${progressPct}%` }}
                className="pointer-events-none absolute left-0 h-1.5 rounded-full bg-blue-500"
              />
              <input
                type="range"
                aria-label="Seek media timeline"
                min={0}
                max={safeDuration || 1}
                step={0.1}
                value={Math.min(currentTime, safeDuration || 1)}
                onChange={handleSeekChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div
                style={{ left: `calc(${progressPct}% - 6px)` }}
                className="pointer-events-none absolute w-3 h-3 rounded-full bg-white shadow-md ring-2 ring-blue-500/50 transition-transform group-hover:scale-110"
              />
            </div>

            <span
              data-testid="media-duration-time"
              className="text-[11px] font-mono tabular-nums text-zinc-400 min-w-[36px]"
            >
              {formatMediaDuration(safeDuration)}
            </span>
          </div>

          {/* Transport Buttons Row */}
          <div className="flex items-center justify-between gap-1 sm:gap-2">
            {/* Left: Play/Pause, Skip ±10s, Volume */}
            <div className="flex items-center gap-0.5 sm:gap-1.5">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause media' : 'Play media'}
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                className="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5 fill-white" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Rewind 10 seconds"
                title="Rewind 10s (J)"
                className="relative w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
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
                className="relative w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                <span className="absolute text-[7px] font-bold font-mono leading-none mt-0.5">
                  10
                </span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
                title="Mute (M)"
                className="w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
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
                onChange={handleVolumeChange}
                className="hidden sm:block w-16 h-1 accent-blue-500 cursor-pointer"
              />
            </div>

            {/* Right: Speed, Loop, Auto-Next, PiP, Fullscreen, Download */}
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={cyclePlaybackRate}
                aria-label={`Playback speed ${playbackRate}x`}
                title="Cycle playback speed"
                className="px-2 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-mono tabular-nums font-semibold text-zinc-200 cursor-pointer"
              >
                {playbackRate}×
              </button>

              <button
                type="button"
                onClick={toggleLoop}
                aria-label={isLooping ? 'Disable loop' : 'Enable loop'}
                aria-pressed={isLooping}
                title="Loop current media"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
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
                  className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition-colors cursor-pointer ${
                    autoPlayNext
                      ? 'bg-blue-600/25 text-blue-300 border border-blue-500/40'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <ListVideo className="w-4 h-4" />
                </button>
              )}

              {kind === 'video' && pipSupported && (
                <button
                  type="button"
                  onClick={() => void togglePip()}
                  aria-label="Picture in picture"
                  title="Picture in Picture"
                  className="hidden sm:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
              )}

              <a
                href={downloadHref}
                download={item.filename}
                aria-label={`Download ${item.filename}`}
                title="Download media"
                className="w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center"
              >
                <Download className="w-4 h-4" />
              </a>

              {kind === 'video' && (
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title="Fullscreen"
                  className="w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize className="w-4 h-4" />
                  ) : (
                    <Maximize className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
