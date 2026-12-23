'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Camera,
  SlidersHorizontal,
  Subtitles,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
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
  buildSnapshotFilename,
  buildVideoFilterCss,
  buildVideoTransformCss,
  clampMediaTime,
  clampVolume,
  computeBufferedSegments,
  computeSeekTimeFromClientX,
  convertSrtToVtt,
  cycleVideoFitMode,
  formatRemainingTime,
  hasCustomVideoAdjustments,
  shouldLoopToA,
  stepPlaybackRate,
  type BufferedSegmentPercent,
  type VideoAdjustments,
  type VideoFitMode,
} from '@/utils/media/videoPlayerLogic';
import {
  VIDEO_SEEK_PREVIEW_MAX_WIDTH,
  computeScaledPreviewSize,
  computeSeekPreviewBucketKey,
} from '@/utils/media/videoPreviewLogic';
import {
  buildMediaStorageKey,
  clearPlaybackPosition,
  computeMarkerTickPercents,
  createBookmarkMarker,
  createClipMarker,
  deleteMediaMarker,
  loadMediaMarkers,
  loadPlaybackPosition,
  loadPlayerPreferences,
  saveMediaMarker,
  savePlaybackPosition,
  savePlayerPreferences,
  shouldResumePosition,
  type MediaMarker,
} from '@/utils/media/mediaPlayerState';
import { VideoPlayerSettingsMenu } from '@/components/media-player/VideoPlayerSettingsMenu';
import { VideoGifExtractorModal } from '@/components/media-player/VideoGifExtractorModal';
import { MediaMarkersPopover } from '@/components/media-player/MediaMarkersPopover';

const FRAME_STEP_SEC = 1 / 30;
const FULLSCREEN_IDLE_HIDE_MS = 2800;
const POSITION_SAVE_INTERVAL_MS = 2000;
const RESUME_CHIP_TIMEOUT_MS = 6000;

interface LightboxMediaPlayerProps {
  item: FolderGalleryItem;
  kind: 'video' | 'audio';
  isUiHidden: boolean;
  hasMultipleItems: boolean;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: () => void;
  onEndedNext: () => void;
  onPrevItem?: () => void;
  onNextItem?: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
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
  onPrevItem,
  onNextItem,
  onFullscreenChange,
  onMetadata,
  transformStyle,
  stageBounds,
  isSwiping,
}) => {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLTrackElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const onEndedNextRef = useRef(onEndedNext);
  const autoPlayNextRef = useRef(autoPlayNext);
  const hasMultipleRef = useRef(hasMultipleItems);
  const hudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subtitleUrlRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [hasError, setHasError] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(item.durationSec || 0);
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({
    width: item.width || 0,
    height: item.height || 0,
  });
  const [bufferedSegments, setBufferedSegments] = useState<BufferedSegmentPercent[]>([]);
  const [volume, setVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [showRemaining, setShowRemaining] = useState<boolean>(false);

  // Fullscreen states: native browser fullscreen + CSS cinema fallback (for iframes / iOS)
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [isCinemaFullscreen, setIsCinemaFullscreen] = useState<boolean>(false);
  const [fsControlsVisible, setFsControlsVisible] = useState<boolean>(true);
  const [pipSupported, setPipSupported] = useState<boolean>(false);

  // Pro video controls
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');
  const [adjustments, setAdjustments] = useState<VideoAdjustments>(DEFAULT_VIDEO_ADJUSTMENTS);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [markersOpen, setMarkersOpen] = useState<boolean>(false);
  const [gifModalOpen, setGifModalOpen] = useState<boolean>(false);
  const [gifOverrideRange, setGifOverrideRange] = useState<{ start: number; end: number } | null>(
    null
  );
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [subtitleName, setSubtitleName] = useState<string | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(true);
  const [activeCueText, setActiveCueText] = useState<string>('');

  // Persisted preferences, per-file resume position & bookmarks/clip markers
  const prefsHydratedRef = useRef<boolean>(false);
  const mediaKey = useMemo(() => buildMediaStorageKey(item), [item]);
  const mediaKeyRef = useRef<string>(mediaKey);
  const latestTimeRef = useRef<number>(0);
  const latestDurationRef = useRef<number>(item.durationSec || 0);
  const lastSavedPosAtRef = useRef<number>(0);
  const appliedResumeForKeyRef = useRef<string | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [resumeChipSec, setResumeChipSec] = useState<number | null>(null);
  const [markers, setMarkers] = useState<MediaMarker[]>([]);

  // Seek hover preview tooltip + live frame thumbnail cache
  const scrubVideoRef = useRef<HTMLVideoElement | null>(null);
  const scrubCacheRef = useRef<Map<string, string>>(new Map());
  const scrubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubActiveKeyRef = useRef<string | null>(null);
  const [hoverSeek, setHoverSeek] = useState<{ time: number; pct: number } | null>(null);
  const [hoverSeekFrame, setHoverSeekFrame] = useState<string | null>(null);

  // Brief center feedback HUD pill
  const [hudMessage, setHudMessage] = useState<string | null>(null);

  const isEffectiveFullscreen = isNativeFullscreen || isCinemaFullscreen;

  // Hydrate persisted player preferences once on mount (SSR-safe)
  useEffect(() => {
    const prefs = loadPlayerPreferences();
    setVolume(prefs.volume);
    setIsMuted(prefs.isMuted);
    setPlaybackRate(prefs.playbackRate);
    setIsLooping(prefs.isLooping);
    setShowRemaining(prefs.showRemaining);
    setFitMode(prefs.fitMode);
    if (mediaRef.current) {
      mediaRef.current.volume = prefs.volume;
      mediaRef.current.muted = prefs.isMuted;
      mediaRef.current.playbackRate = prefs.playbackRate;
      mediaRef.current.loop = prefs.isLooping;
    }
    prefsHydratedRef.current = true;
  }, []);

  useEffect(() => {
    mediaKeyRef.current = mediaKey;
  }, [mediaKey]);

  useEffect(() => {
    latestTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    latestDurationRef.current = duration;
  }, [duration]);

  const dismissResumeChip = useCallback(() => {
    setResumeChipSec(null);
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const persistCurrentPosition = useCallback(
    (force = false, timeOverride?: number, durOverride?: number) => {
      const now = Date.now();
      if (!force && now - lastSavedPosAtRef.current < POSITION_SAVE_INTERVAL_MS) return;
      const t = timeOverride ?? latestTimeRef.current;
      const d = durOverride ?? latestDurationRef.current;
      if (d > 0) {
        savePlaybackPosition(mediaKeyRef.current, t, d, undefined, now);
        lastSavedPosAtRef.current = now;
      }
    },
    []
  );

  const tryRestoreResumePosition = useCallback(
    (el: HTMLVideoElement | HTMLAudioElement, dur: number) => {
      const key = mediaKeyRef.current;
      if (!key || appliedResumeForKeyRef.current === key || dur <= 0) return;
      const saved = loadPlaybackPosition(key);
      appliedResumeForKeyRef.current = key;
      if (saved && shouldResumePosition(saved.timeSec, dur)) {
        const clamped = clampMediaTime(saved.timeSec, dur);
        el.currentTime = clamped;
        setCurrentTime(clamped);
        latestTimeRef.current = clamped;
        setResumeChipSec(clamped);
        if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = setTimeout(() => {
          setResumeChipSec(null);
          resumeTimerRef.current = null;
        }, RESUME_CHIP_TIMEOUT_MS);
      }
    },
    []
  );

  const showHud = useCallback((msg: string) => {
    setHudMessage(msg);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => {
      setHudMessage(null);
      hudTimerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    onEndedNextRef.current = onEndedNext;
    autoPlayNextRef.current = autoPlayNext;
    hasMultipleRef.current = hasMultipleItems;
  }, [onEndedNext, autoPlayNext, hasMultipleItems]);

  useEffect(() => {
    return () => {
      // Flush last watched position when leaving the lightbox/player
      if (latestDurationRef.current > 0) {
        savePlaybackPosition(
          mediaKeyRef.current,
          latestTimeRef.current,
          latestDurationRef.current
        );
      }
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      if (scrubVideoRef.current) {
        try {
          scrubVideoRef.current.pause();
          scrubVideoRef.current.removeAttribute('src');
          scrubVideoRef.current.load();
        } catch {
          // ignore
        }
        scrubVideoRef.current = null;
      }
      if (subtitleUrlRef.current) {
        URL.revokeObjectURL(subtitleUrlRef.current);
        subtitleUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined' && kind === 'video') {
      setPipSupported(Boolean(document.pictureInPictureEnabled));
    } else {
      setPipSupported(false);
    }
  }, [kind]);

  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      setIsNativeFullscreen(active);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange as EventListener);
    };
  }, []);

  // Notify parent lightbox when effective fullscreen changes (guards Escape from closing lightbox)
  useEffect(() => {
    onFullscreenChange?.(isEffectiveFullscreen);
  }, [isEffectiveFullscreen, onFullscreenChange]);

  // Auto-hide controls & cursor after inactivity when playing in fullscreen
  const wakeFsControls = useCallback(() => {
    setFsControlsVisible(true);
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (isEffectiveFullscreen && isPlaying && !settingsOpen && !markersOpen && !gifModalOpen) {
      idleTimerRef.current = setTimeout(() => {
        setFsControlsVisible(false);
        idleTimerRef.current = null;
      }, FULLSCREEN_IDLE_HIDE_MS);
    }
  }, [isEffectiveFullscreen, isPlaying, settingsOpen, markersOpen, gifModalOpen]);

  useEffect(() => {
    if (!isEffectiveFullscreen) {
      setFsControlsVisible(true);
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }
    wakeFsControls();
  }, [isEffectiveFullscreen, isPlaying, settingsOpen, markersOpen, gifModalOpen, wakeFsControls]);

  // Reset per-item playback state when changing items (save previous item's position & keep prefs)
  useEffect(() => {
    const prevKey = mediaKeyRef.current;
    if (prevKey && prevKey !== mediaKey && latestDurationRef.current > 0) {
      savePlaybackPosition(prevKey, latestTimeRef.current, latestDurationRef.current);
    }
    mediaKeyRef.current = mediaKey;
    appliedResumeForKeyRef.current = null;
    lastSavedPosAtRef.current = 0;
    latestTimeRef.current = 0;
    latestDurationRef.current = item.durationSec || 0;
    dismissResumeChip();
    setMarkers(loadMediaMarkers(mediaKey));

    setHasError(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setBufferedSegments([]);
    setDuration(item.durationSec || 0);
    setVideoDims({ width: item.width || 0, height: item.height || 0 });
    setLoopA(null);
    setLoopB(null);
    setHoverSeek(null);
    setHoverSeekFrame(null);
    scrubCacheRef.current.clear();
    scrubActiveKeyRef.current = null;
    if (scrubTimerRef.current) {
      clearTimeout(scrubTimerRef.current);
      scrubTimerRef.current = null;
    }
    if (scrubVideoRef.current) {
      try {
        scrubVideoRef.current.pause();
        scrubVideoRef.current.removeAttribute('src');
        scrubVideoRef.current.load();
      } catch {
        // ignore
      }
      scrubVideoRef.current = null;
    }
    setSettingsOpen(false);
    setMarkersOpen(false);
    setGifModalOpen(false);
    setGifOverrideRange(null);
    if (subtitleUrlRef.current) {
      URL.revokeObjectURL(subtitleUrlRef.current);
      subtitleUrlRef.current = null;
    }
    setSubtitleUrl(null);
    setSubtitleName(null);
    setActiveCueText('');

    const prefs = loadPlayerPreferences();
    const el = mediaRef.current;
    if (el) {
      el.volume = prefs.volume;
      el.muted = prefs.isMuted;
      el.playbackRate = prefs.playbackRate;
      el.loop = prefs.isLooping;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.previewUrl, mediaKey]);

  // Keep native HTML5 track in 'hidden' mode so browser parses cues without mirroring them on Flip H,
  // and mirror active cue text into a crisp un-flipped HTML caption overlay.
  useEffect(() => {
    const videoEl = mediaRef.current as HTMLVideoElement | null;
    if (!videoEl || kind !== 'video' || !subtitleUrl) {
      setActiveCueText('');
      return;
    }

    const syncCues = () => {
      const tracks = videoEl.textTracks;
      if (!tracks || tracks.length === 0) {
        setActiveCueText('');
        return;
      }
      const track = tracks[0];
      track.mode = 'hidden';
      if (!subtitlesEnabled || !track.activeCues || track.activeCues.length === 0) {
        setActiveCueText('');
        return;
      }
      const lines: string[] = [];
      for (let i = 0; i < track.activeCues.length; i++) {
        const cue = track.activeCues[i] as VTTCue;
        if (cue && typeof cue.text === 'string' && cue.text.trim()) {
          lines.push(cue.text.trim());
        }
      }
      setActiveCueText(lines.join('\n'));
    };

    syncCues();
    const attachTrackListener = () => {
      const track = videoEl.textTracks?.[0];
      if (!track) return;
      track.mode = 'hidden';
      track.addEventListener('cuechange', syncCues);
      syncCues();
    };
    attachTrackListener();
    videoEl.addEventListener('timeupdate', syncCues);
    videoEl.addEventListener('seeked', syncCues);
    videoEl.addEventListener('loadedmetadata', attachTrackListener);

    return () => {
      const track = videoEl.textTracks?.[0];
      if (track) track.removeEventListener('cuechange', syncCues);
      videoEl.removeEventListener('timeupdate', syncCues);
      videoEl.removeEventListener('seeked', syncCues);
      videoEl.removeEventListener('loadedmetadata', attachTrackListener);
    };
  }, [kind, subtitleUrl, subtitlesEnabled]);

  const togglePlayPause = useCallback(() => {
    const el = mediaRef.current;
    if (!el || hasError) return;
    if (el.paused || el.ended) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => setIsPlaying(false));
      }
      showHud('Play');
    } else {
      el.pause();
      showHud('Pause');
    }
    wakeFsControls();
  }, [hasError, showHud, wakeFsControls]);

  const seekTo = useCallback(
    (timeSec: number, announce?: string) => {
      const el = mediaRef.current;
      if (!el) return;
      const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const next = clampMediaTime(timeSec, total);
      el.currentTime = next;
      setCurrentTime(next);
      latestTimeRef.current = next;
      if (total > 0 && el.paused) {
        persistCurrentPosition(true, next, total);
      }
      if (announce) showHud(announce);
      wakeFsControls();
    },
    [duration, persistCurrentPosition, showHud, wakeFsControls]
  );

  const seekBy = useCallback(
    (deltaSec: number) => {
      const el = mediaRef.current;
      if (!el) return;
      const sign = deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`;
      seekTo(el.currentTime + deltaSec, sign);
    },
    [seekTo]
  );

  const stepFrame = useCallback(
    (direction: -1 | 1) => {
      const el = mediaRef.current as HTMLVideoElement | null;
      if (!el || kind !== 'video') return;
      if (!el.paused) el.pause();
      const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const next = clampMediaTime(el.currentTime + direction * FRAME_STEP_SEC, total);
      el.currentTime = next;
      setCurrentTime(next);
      showHud(direction > 0 ? 'Frame +1' : 'Frame -1');
      wakeFsControls();
    },
    [duration, kind, showHud, wakeFsControls]
  );

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    seekTo(val);
  };

  const handleSeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const bar = seekBarRef.current;
    if (!bar || safeDuration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const targetTime = computeSeekTimeFromClientX(e.clientX, rect.left, rect.width, safeDuration);
    const pct = Math.max(0, Math.min(100, (targetTime / safeDuration) * 100));
    setHoverSeek({ time: targetTime, pct });

    if (kind !== 'video') {
      setHoverSeekFrame(null);
      return;
    }

    const bucketKey = computeSeekPreviewBucketKey(item.previewUrl, targetTime, safeDuration);
    scrubActiveKeyRef.current = bucketKey;

    const cached = scrubCacheRef.current.get(bucketKey);
    if (cached) {
      setHoverSeekFrame(cached);
      return;
    }

    if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current);
    scrubTimerRef.current = setTimeout(() => {
      scrubTimerRef.current = null;
      if (scrubActiveKeyRef.current !== bucketKey) return;

      let v = scrubVideoRef.current;
      if (!v) {
        v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'metadata';
        if (!item.previewUrl.startsWith('blob:') && !item.previewUrl.startsWith('data:')) {
          v.crossOrigin = 'anonymous';
        }
        v.src = item.previewUrl;
        v.addEventListener('seeked', () => {
          const activeEl = scrubVideoRef.current;
          const activeKey = scrubActiveKeyRef.current;
          if (!activeEl || !activeKey || !activeEl.videoWidth || !activeEl.videoHeight) return;
          try {
            const size = computeScaledPreviewSize(
              activeEl.videoWidth,
              activeEl.videoHeight,
              VIDEO_SEEK_PREVIEW_MAX_WIDTH
            );
            const canvas = document.createElement('canvas');
            canvas.width = size.width;
            canvas.height = size.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(activeEl, 0, 0, size.width, size.height);
            const url = canvas.toDataURL('image/jpeg', 0.72);
            if (scrubCacheRef.current.size > 60) {
              const oldest = scrubCacheRef.current.keys().next().value;
              if (oldest) scrubCacheRef.current.delete(oldest);
            }
            scrubCacheRef.current.set(activeKey, url);
            setHoverSeekFrame(url);
          } catch {
            // Cross-origin tainted or unsupported frame capture — keep timestamp tooltip only
            setHoverSeekFrame(null);
          }
        });
        scrubVideoRef.current = v;
      }

      const seekTarget = () => {
        if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
        try {
          v.currentTime = Math.max(0, Math.min(v.duration - 0.05, targetTime));
        } catch {
          // ignore
        }
      };

      if (v.readyState >= 1) {
        seekTarget();
      } else {
        v.addEventListener('loadedmetadata', seekTarget, { once: true });
      }
    }, 70);
  };

  const toggleMute = useCallback(() => {
    const el = mediaRef.current;
    setIsMuted((prev) => {
      const next = !prev;
      if (el) el.muted = next;
      savePlayerPreferences({ isMuted: next });
      showHud(next ? 'Muted' : `Volume ${Math.round(volume * 100)}%`);
      return next;
    });
    wakeFsControls();
  }, [showHud, volume, wakeFsControls]);

  const setVolumeLevel = useCallback(
    (nextRaw: number, announce = false) => {
      const val = clampVolume(nextRaw);
      setVolume(val);
      const el = mediaRef.current;
      let nextMuted = isMuted;
      if (el) {
        el.volume = val;
        if (val > 0 && el.muted) {
          el.muted = false;
          setIsMuted(false);
          nextMuted = false;
        } else if (val === 0) {
          el.muted = true;
          setIsMuted(true);
          nextMuted = true;
        }
      } else if (val === 0) {
        setIsMuted(true);
        nextMuted = true;
      }
      savePlayerPreferences({ volume: val, isMuted: nextMuted });
      if (announce) showHud(val === 0 ? 'Muted' : `Volume ${Math.round(val * 100)}%`);
      wakeFsControls();
    },
    [isMuted, showHud, wakeFsControls]
  );

  const applyPlaybackRate = useCallback(
    (rate: number) => {
      setPlaybackRate(rate);
      if (mediaRef.current) {
        mediaRef.current.playbackRate = rate;
      }
      savePlayerPreferences({ playbackRate: rate });
      showHud(`${rate}×`);
      wakeFsControls();
    },
    [showHud, wakeFsControls]
  );

  const toggleLoop = useCallback(() => {
    setIsLooping((prev) => {
      const next = !prev;
      if (mediaRef.current) mediaRef.current.loop = next;
      savePlayerPreferences({ isLooping: next });
      showHud(next ? 'Loop On' : 'Loop Off');
      return next;
    });
    wakeFsControls();
  }, [showHud, wakeFsControls]);

  const handleSetLoopA = useCallback(() => {
    const t = mediaRef.current ? mediaRef.current.currentTime : currentTime;
    setLoopA(t);
    if (loopB !== null && loopB <= t + 0.05) {
      setLoopB(null);
    }
    showHud(`Loop A · ${formatMediaDuration(t)}`);
  }, [currentTime, loopB, showHud]);

  const handleSetLoopB = useCallback(() => {
    const t = mediaRef.current ? mediaRef.current.currentTime : currentTime;
    const baseA = loopA !== null && loopA < t - 0.05 ? loopA : 0;
    if (loopA === null || loopA >= t - 0.05) setLoopA(baseA);
    setLoopB(t);
    showHud(`Loop B · ${formatMediaDuration(t)}`);
  }, [currentTime, loopA, showHud]);

  const handleClearLoopAB = useCallback(() => {
    setLoopA(null);
    setLoopB(null);
    showHud('A-B Cleared');
  }, [showHud]);

  const handleAddBookmark = useCallback(
    (label?: string) => {
      const t = mediaRef.current ? mediaRef.current.currentTime : currentTime;
      const marker = createBookmarkMarker(t, label);
      const next = saveMediaMarker(mediaKeyRef.current, marker);
      setMarkers(next);
      showHud(`Bookmarked · ${formatMediaDuration(t)}`);
      wakeFsControls();
    },
    [currentTime, showHud, wakeFsControls]
  );

  const handleSaveClipMarker = useCallback(
    (label?: string) => {
      if (loopA === null || loopB === null) return;
      const marker = createClipMarker(loopA, loopB, label);
      if (!marker) {
        showHud('Clip range too short');
        return;
      }
      const next = saveMediaMarker(mediaKeyRef.current, marker);
      setMarkers(next);
      showHud(`Clip saved · ${formatMediaDuration(marker.timeSec)}–${formatMediaDuration(marker.endSec ?? marker.timeSec)}`);
      wakeFsControls();
    },
    [loopA, loopB, showHud, wakeFsControls]
  );

  const handleDeleteMarker = useCallback(
    (markerId: string) => {
      const next = deleteMediaMarker(mediaKeyRef.current, markerId);
      setMarkers(next);
      showHud('Marker removed');
    },
    [showHud]
  );

  const handleLoadClipLoop = useCallback(
    (marker: MediaMarker) => {
      if (marker.kind !== 'clip' || typeof marker.endSec !== 'number') return;
      setLoopA(marker.timeSec);
      setLoopB(marker.endSec);
      seekTo(marker.timeSec, `Loop · ${marker.label}`);
      setMarkersOpen(false);
    },
    [seekTo]
  );

  const handleOpenClipInGif = useCallback(
    (marker: MediaMarker) => {
      if (marker.kind !== 'clip' || typeof marker.endSec !== 'number') return;
      setMarkersOpen(false);
      setSettingsOpen(false);
      mediaRef.current?.pause();
      setGifOverrideRange({ start: marker.timeSec, end: marker.endSec });
      setGifModalOpen(true);
    },
    []
  );

  const handleStartOver = useCallback(() => {
    clearPlaybackPosition(mediaKeyRef.current);
    dismissResumeChip();
    seekTo(0, 'Started over');
  }, [dismissResumeChip, seekTo]);

  const handleCycleFitMode = useCallback(() => {
    setFitMode((prev) => {
      const next = cycleVideoFitMode(prev);
      savePlayerPreferences({ fitMode: next });
      showHud(`Fit: ${VIDEO_FIT_MODE_LABELS[next]}`);
      return next;
    });
    wakeFsControls();
  }, [showHud, wakeFsControls]);

  const handleUploadSubtitleFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const vtt = convertSrtToVtt(text);
        const blob = new Blob([vtt], { type: 'text/vtt' });
        const url = URL.createObjectURL(blob);
        if (subtitleUrlRef.current) {
          URL.revokeObjectURL(subtitleUrlRef.current);
        }
        subtitleUrlRef.current = url;
        setSubtitleUrl(url);
        setSubtitleName(file.name);
        setSubtitlesEnabled(true);
        showHud('Captions Loaded');
      } catch {
        showHud('Subtitle load failed');
      }
    },
    [showHud]
  );

  const handleRemoveSubtitle = useCallback(() => {
    if (subtitleUrlRef.current) {
      URL.revokeObjectURL(subtitleUrlRef.current);
      subtitleUrlRef.current = null;
    }
    setSubtitleUrl(null);
    setSubtitleName(null);
    showHud('Captions Removed');
  }, [showHud]);

  const handleToggleSubtitles = useCallback(() => {
    if (!subtitleUrl) return;
    setSubtitlesEnabled((prev) => {
      const next = !prev;
      showHud(next ? 'Captions On' : 'Captions Off');
      return next;
    });
  }, [showHud, subtitleUrl]);

  const handleCaptureSnapshot = useCallback(() => {
    const videoEl = mediaRef.current as HTMLVideoElement | null;
    if (!videoEl || kind !== 'video') return;
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    if (!w || !h) {
      showHud('Frame unavailable');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        showHud('Snapshot failed');
        return;
      }
      const filterCss = buildVideoFilterCss(adjustments);
      if (filterCss) ctx.filter = filterCss;
      if (adjustments.flipH) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(videoEl, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = buildSnapshotFilename(item.filename, videoEl.currentTime);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showHud('Snapshot saved');
    } catch {
      showHud('Cross-origin snapshot blocked');
    }
  }, [adjustments, item.filename, kind, showHud]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    if (doc.fullscreenElement || (doc as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        // ignore
      }
    }
    setIsCinemaFullscreen(false);
    setFsControlsVisible(true);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = playerContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!container || typeof document === 'undefined') return;

    if (isNativeFullscreen || isCinemaFullscreen) {
      await exitFullscreen();
      showHud('Exited Fullscreen');
      return;
    }

    let enteredNative = false;
    try {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (container.requestFullscreen) {
        await container.requestFullscreen();
        enteredNative = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
        if (enteredNative) setIsNativeFullscreen(true);
      } else if (container.webkitRequestFullscreen) {
        await container.webkitRequestFullscreen();
        enteredNative = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
        if (enteredNative) setIsNativeFullscreen(true);
      }
    } catch {
      enteredNative = false;
    }

    if (!enteredNative) {
      setIsCinemaFullscreen(true);
      setFsControlsVisible(true);
      showHud('Fullscreen');
    }
  }, [exitFullscreen, isCinemaFullscreen, isNativeFullscreen, showHud]);

  const togglePip = useCallback(async () => {
    const videoEl = mediaRef.current as HTMLVideoElement | null;
    if (!videoEl || kind !== 'video' || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        showHud('PiP Off');
      } else if (videoEl.requestPictureInPicture) {
        await videoEl.requestPictureInPicture();
        showHud('PiP On');
      }
    } catch {
      showHud('PiP unavailable');
    }
  }, [kind, showHud]);

  // Capture-phase media keyboard shortcuts (prevents lightbox F=favorite / Escape=close conflicts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (gifModalOpen) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const lower = e.key.toLowerCase();

      if (
        e.key === 'Escape' &&
        (isCinemaFullscreen || isNativeFullscreen || Boolean(document.fullscreenElement)) &&
        !settingsOpen &&
        !markersOpen
      ) {
        e.preventDefault();
        e.stopPropagation();
        void exitFullscreen();
        return;
      }

      if (e.key === ' ' || lower === 'k') {
        e.preventDefault();
        e.stopPropagation();
        togglePlayPause();
      } else if (lower === 'j') {
        e.preventDefault();
        e.stopPropagation();
        seekBy(-10);
      } else if (lower === 'l') {
        e.preventDefault();
        e.stopPropagation();
        seekBy(10);
      } else if (lower === 'm') {
        e.preventDefault();
        e.stopPropagation();
        toggleMute();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setVolumeLevel((isMuted ? 0 : volume) + 0.05, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setVolumeLevel((isMuted ? 0 : volume) - 0.05, true);
      } else if (e.key === '<') {
        e.preventDefault();
        e.stopPropagation();
        applyPlaybackRate(stepPlaybackRate(playbackRate, 'down'));
      } else if (e.key === '>') {
        e.preventDefault();
        e.stopPropagation();
        applyPlaybackRate(stepPlaybackRate(playbackRate, 'up'));
      } else if (kind === 'video' && lower === 'f') {
        e.preventDefault();
        e.stopPropagation();
        void toggleFullscreen();
      } else if (kind === 'video' && lower === 'p') {
        e.preventDefault();
        e.stopPropagation();
        void togglePip();
      } else if (kind === 'video' && lower === 'a') {
        e.preventDefault();
        e.stopPropagation();
        handleCycleFitMode();
      } else if (kind === 'video' && lower === 'c' && subtitleUrl) {
        e.preventDefault();
        e.stopPropagation();
        handleToggleSubtitles();
      } else if (kind === 'video' && e.key === ',') {
        e.preventDefault();
        e.stopPropagation();
        stepFrame(-1);
      } else if (kind === 'video' && e.key === '.') {
        e.preventDefault();
        e.stopPropagation();
        stepFrame(1);
      } else if (lower === 'b') {
        e.preventDefault();
        e.stopPropagation();
        handleAddBookmark();
      } else if (/^[0-9]$/.test(e.key) && duration > 0) {
        e.preventDefault();
        e.stopPropagation();
        const pct = Number(e.key) * 10;
        seekTo((pct / 100) * duration, `${pct}%`);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    applyPlaybackRate,
    duration,
    exitFullscreen,
    handleAddBookmark,
    handleCycleFitMode,
    handleToggleSubtitles,
    isCinemaFullscreen,
    isNativeFullscreen,
    isMuted,
    kind,
    markersOpen,
    playbackRate,
    seekBy,
    seekTo,
    setVolumeLevel,
    settingsOpen,
    gifModalOpen,
    stepFrame,
    subtitleUrl,
    toggleFullscreen,
    toggleMute,
    togglePip,
    togglePlayPause,
    volume,
  ]);

  const updateBuffered = useCallback(() => {
    const el = mediaRef.current;
    const total = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (!el || !el.buffered || el.buffered.length === 0 || total <= 0) return;
    const spans: Array<{ start: number; end: number }> = [];
    for (let i = 0; i < el.buffered.length; i++) {
      try {
        spans.push({ start: el.buffered.start(i), end: el.buffered.end(i) });
      } catch {
        // ignore
      }
    }
    setBufferedSegments(computeBufferedSegments(spans, total));
  }, [duration]);

  const safeDuration = duration > 0 && Number.isFinite(duration) ? duration : 0;
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const loopAPct =
    loopA !== null && safeDuration > 0 ? Math.max(0, Math.min(100, (loopA / safeDuration) * 100)) : null;
  const loopBPct =
    loopB !== null && safeDuration > 0 ? Math.max(0, Math.min(100, (loopB / safeDuration) * 100)) : null;
  const markerTicks = useMemo(
    () => computeMarkerTickPercents(markers, safeDuration),
    [markers, safeDuration]
  );

  const isQuarterTurn = Math.abs(item.rotationDeg) % 180 !== 0;
  const hasBounds = Boolean(stageBounds && stageBounds.w > 0 && stageBounds.h > 0);
  const downloadHref = item.previewUrl.includes('/api/smb/file')
    ? `${item.previewUrl}${item.previewUrl.includes('?') ? '&' : '?'}download=1`
    : item.previewUrl;

  const filterCss = useMemo(() => buildVideoFilterCss(adjustments), [adjustments]);
  const videoTransformCss = useMemo(
    () => buildVideoTransformCss(item.rotationDeg, adjustments.flipH),
    [item.rotationDeg, adjustments.flipH]
  );

  const hasActiveSettingsBadge =
    hasCustomVideoAdjustments(adjustments) ||
    loopA !== null ||
    loopB !== null ||
    Boolean(subtitleUrl) ||
    fitMode !== 'contain';

  const effectiveChromeHidden = isEffectiveFullscreen ? !fsControlsVisible : isUiHidden;
  const videoFitClass =
    fitMode === 'cover'
      ? 'object-cover w-full h-full'
      : fitMode === 'fill'
        ? 'object-fill w-full h-full'
        : isEffectiveFullscreen
          ? 'object-contain w-full h-full'
          : 'object-contain max-w-full max-h-full w-auto h-auto';

  return (
    <div
      ref={playerContainerRef}
      data-testid="lightbox-media-player"
      data-media-kind={kind}
      data-playing={isPlaying ? 'true' : 'false'}
      data-fullscreen={isEffectiveFullscreen ? 'true' : 'false'}
      data-fullscreen-mode={
        isNativeFullscreen ? 'native' : isCinemaFullscreen ? 'cinema' : 'inline'
      }
      onPointerMove={isEffectiveFullscreen ? wakeFsControls : undefined}
      onPointerDown={
        isEffectiveFullscreen ? (e) => e.stopPropagation() : undefined
      }
      onPointerUp={
        isEffectiveFullscreen ? (e) => e.stopPropagation() : undefined
      }
      className={
        isEffectiveFullscreen
          ? `fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center overflow-hidden ${
              isPlaying && !fsControlsVisible ? 'cursor-none' : 'cursor-default'
            }`
          : 'relative w-full h-full flex flex-col items-center justify-center gap-3 sm:gap-4 min-w-0 min-h-0'
      }
    >
      {/* Fullscreen Top Bar */}
      {isEffectiveFullscreen && kind === 'video' && (
        <div
          data-lightbox-chrome="true"
          data-testid="fullscreen-top-bar"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-40 flex items-center justify-between gap-3 px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
            fsControlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              {item.filename}
            </h2>
            <p className="text-[11px] font-mono tabular-nums text-zinc-300 truncate">
              {item.format}
              {videoDims.width > 0 ? ` · ${videoDims.width}×${videoDims.height}` : ''}
              {safeDuration > 0 ? ` · ${formatMediaDuration(safeDuration)}` : ''}
              {item.subfolder ? ` · ${item.subfolder}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasMultipleItems && onPrevItem && (
              <button
                type="button"
                onClick={onPrevItem}
                aria-label="Previous media"
                title="Previous (←)"
                className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            {hasMultipleItems && onNextItem && (
              <button
                type="button"
                onClick={onNextItem}
                aria-label="Next media"
                title="Next (→)"
                className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            <a
              href={downloadHref}
              download={item.filename}
              aria-label={`Download ${item.filename}`}
              title="Download"
              className="hidden sm:flex w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white items-center justify-center"
            >
              <Download className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => void exitFullscreen()}
              aria-label="Exit fullscreen"
              title="Exit fullscreen (Esc / F)"
              className="h-9 px-3 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] border border-white/[0.18] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Minimize className="w-4 h-4" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      )}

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
        <div
          className={
            isEffectiveFullscreen
              ? 'w-full h-full flex items-center justify-center'
              : 'flex-1 min-h-0 w-full flex items-center justify-center'
          }
        >
          <div
            style={isEffectiveFullscreen ? undefined : transformStyle}
            className={`relative flex items-center justify-center w-full h-full max-w-full max-h-full ${
              isSwiping || isEffectiveFullscreen ? '' : 'transition-transform duration-200 ease-out'
            }`}
          >
            <video
              ref={(el) => {
                mediaRef.current = el;
              }}
              src={item.previewUrl}
              playsInline
              preload="metadata"
              crossOrigin="anonymous"
              data-testid="lightbox-video-element"
              data-fit-mode={fitMode}
              onClick={
                isEffectiveFullscreen
                  ? () => {
                      if (settingsOpen) {
                        setSettingsOpen(false);
                      } else if (isPlaying) {
                        setFsControlsVisible((v) => !v);
                      } else {
                        wakeFsControls();
                      }
                    }
                  : undefined
              }
              onDoubleClick={(e) => {
                e.stopPropagation();
                void toggleFullscreen();
              }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                const prefs = loadPlayerPreferences();
                v.volume = prefs.volume;
                v.muted = prefs.isMuted;
                v.playbackRate = prefs.playbackRate;
                v.loop = prefs.isLooping;
                const dur = Number.isFinite(v.duration) ? v.duration : 0;
                const w = v.videoWidth || 0;
                const h = v.videoHeight || 0;
                setDuration(dur);
                latestDurationRef.current = dur;
                setVideoDims({ width: w, height: h });
                onMetadata?.({ durationSec: dur, width: w, height: h });
                if (subtitleUrl && v.textTracks.length > 0) {
                  v.textTracks[0].mode = 'hidden';
                }
                tryRestoreResumePosition(v, dur);
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                let activeTime = v.currentTime;
                if (shouldLoopToA(v.currentTime, loopA, loopB) && loopA !== null) {
                  v.currentTime = loopA;
                  activeTime = loopA;
                }
                setCurrentTime(activeTime);
                latestTimeRef.current = activeTime;
                const dur = Number.isFinite(v.duration) ? v.duration : latestDurationRef.current;
                if (dur > 0) persistCurrentPosition(false, activeTime, dur);
                updateBuffered();
              }}
              onProgress={updateBuffered}
              onPlay={() => {
                setIsPlaying(true);
                setIsBuffering(false);
              }}
              onPause={(e) => {
                const v = e.currentTarget;
                setIsPlaying(false);
                latestTimeRef.current = v.currentTime;
                const dur = Number.isFinite(v.duration) ? v.duration : latestDurationRef.current;
                if (dur > 0) persistCurrentPosition(true, v.currentTime, dur);
              }}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onError={() => {
                setHasError(true);
                setIsPlaying(false);
                setIsBuffering(false);
              }}
              onEnded={() => {
                setIsPlaying(false);
                clearPlaybackPosition(mediaKeyRef.current);
                dismissResumeChip();
                if (loopA !== null && loopB !== null && loopB > loopA + 0.05) {
                  seekTo(loopA);
                  void mediaRef.current?.play().catch(() => {});
                  return;
                }
                if (!isLooping && autoPlayNextRef.current && hasMultipleRef.current) {
                  onEndedNextRef.current();
                }
              }}
              style={{
                filter: filterCss,
                transform: videoTransformCss,
                ...(!isEffectiveFullscreen && isQuarterTurn && hasBounds && stageBounds
                  ? {
                      maxWidth: Math.max(120, stageBounds.h - 140),
                      maxHeight: stageBounds.w,
                    }
                  : {}),
              }}
              className={`${videoFitClass} ${
                isEffectiveFullscreen ? '' : 'rounded-lg shadow-2xl'
              } bg-black ${isPlaying && isEffectiveFullscreen && !fsControlsVisible ? 'cursor-none' : 'cursor-pointer'}`}
            >
              {subtitleUrl && (
                <track
                  ref={trackRef}
                  key={subtitleUrl}
                  kind="subtitles"
                  src={subtitleUrl}
                  srcLang="en"
                  label={subtitleName || 'Subtitles'}
                  default={subtitlesEnabled}
                />
              )}
            </video>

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
                className="absolute w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-full bg-black/65 hover:bg-blue-600/90 border border-white/25 text-white flex items-center justify-center backdrop-blur-md shadow-2xl transition-all hover:scale-105 cursor-pointer"
              >
                <Play className="w-7 h-7 ml-1 fill-white" />
              </button>
            )}

            {/* Un-flipped Cinema Subtitle Overlay */}
            {subtitleUrl && subtitlesEnabled && activeCueText && (
              <div
                data-testid="video-caption-overlay"
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 max-w-[90%] sm:max-w-[78%] text-center transition-all duration-200 ${
                  isEffectiveFullscreen
                    ? fsControlsVisible
                      ? 'bottom-28 sm:bottom-32'
                      : 'bottom-8 sm:bottom-10'
                    : 'bottom-3 sm:bottom-4'
                }`}
              >
                <span className="inline-block whitespace-pre-line rounded-lg bg-black/78 px-3 py-1.5 text-sm sm:text-base font-medium leading-snug text-white shadow-xl backdrop-blur-sm">
                  {activeCueText}
                </span>
              </div>
            )}

            {/* Floating Action HUD Pill */}
            {hudMessage && (
              <div
                data-testid="video-hud-pill"
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-lg bg-black/80 border border-white/15 backdrop-blur-md text-xs font-mono tabular-nums font-medium text-white shadow-xl ${
                  isEffectiveFullscreen ? 'top-20 sm:top-20' : 'top-3 sm:top-4'
                }`}
              >
                {hudMessage}
              </div>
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
                const prefs = loadPlayerPreferences();
                a.volume = prefs.volume;
                a.muted = prefs.isMuted;
                a.playbackRate = prefs.playbackRate;
                a.loop = prefs.isLooping;
                const dur = Number.isFinite(a.duration) ? a.duration : 0;
                setDuration(dur);
                latestDurationRef.current = dur;
                onMetadata?.({ durationSec: dur, width: 0, height: 0 });
                tryRestoreResumePosition(a, dur);
              }}
              onTimeUpdate={(e) => {
                const a = e.currentTarget;
                setCurrentTime(a.currentTime);
                latestTimeRef.current = a.currentTime;
                const dur = Number.isFinite(a.duration) ? a.duration : latestDurationRef.current;
                if (dur > 0) persistCurrentPosition(false, a.currentTime, dur);
                updateBuffered();
              }}
              onProgress={updateBuffered}
              onPlay={() => {
                setIsPlaying(true);
                setIsBuffering(false);
              }}
              onPause={(e) => {
                const a = e.currentTarget;
                setIsPlaying(false);
                latestTimeRef.current = a.currentTime;
                const dur = Number.isFinite(a.duration) ? a.duration : latestDurationRef.current;
                if (dur > 0) persistCurrentPosition(true, a.currentTime, dur);
              }}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onError={() => {
                setHasError(true);
                setIsPlaying(false);
                setIsBuffering(false);
              }}
              onEnded={() => {
                setIsPlaying(false);
                clearPlaybackPosition(mediaKeyRef.current);
                dismissResumeChip();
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
          data-testid="media-transport-bar"
          aria-hidden={effectiveChromeHidden}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className={`${
            isEffectiveFullscreen
              ? 'absolute bottom-0 inset-x-0 z-40 px-3 sm:px-6 pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/65 to-transparent flex justify-center'
              : 'relative shrink-0 w-full max-w-3xl z-30'
          } transition-all duration-200 ${
            effectiveChromeHidden
              ? 'opacity-0 translate-y-2 pointer-events-none'
              : 'opacity-100 translate-y-0 pointer-events-auto'
          }`}
        >
          <div
            className={`relative w-full ${
              isEffectiveFullscreen
                ? 'max-w-5xl rounded-2xl bg-[#0D0D12]/80 border border-white/[0.12] backdrop-blur-lg px-3 sm:px-4 py-2.5 shadow-2xl space-y-2'
                : 'rounded-2xl bg-[#111114]/92 border border-white/[0.12] backdrop-blur-md px-2.5 sm:px-4 py-2.5 shadow-2xl space-y-2'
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
                    className="font-semibold text-sky-200 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    Start over
                  </button>
                  <button
                    type="button"
                    onClick={dismissResumeChip}
                    aria-label="Dismiss resume notice"
                    className="text-sky-200/75 hover:text-white cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}

            {/* Seek Bar Row */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              <span
                data-testid="media-current-time"
                className="text-[11px] font-mono tabular-nums text-zinc-200 min-w-[36px] text-right shrink-0"
              >
                {formatMediaDuration(currentTime)}
              </span>

              <div
                ref={seekBarRef}
                onPointerMove={handleSeekPointerMove}
                onPointerLeave={() => {
                  setHoverSeek(null);
                  setHoverSeekFrame(null);
                  scrubActiveKeyRef.current = null;
                  if (scrubTimerRef.current) {
                    clearTimeout(scrubTimerRef.current);
                    scrubTimerRef.current = null;
                  }
                }}
                className="relative flex-1 h-6 flex items-center group"
              >
                {/* Hover Live Frame + Timestamp Preview Tooltip */}
                {hoverSeek && safeDuration > 0 && (
                  <div
                    data-testid="seek-hover-tooltip"
                    style={{
                      left: hoverSeekFrame
                        ? `clamp(76px, ${hoverSeek.pct}%, calc(100% - 76px))`
                        : `clamp(24px, ${hoverSeek.pct}%, calc(100% - 24px))`,
                    }}
                    className={`pointer-events-none absolute -translate-x-1/2 z-40 flex flex-col items-center gap-1 ${
                      hoverSeekFrame ? 'bottom-full mb-2.5' : '-top-7'
                    }`}
                  >
                    {kind === 'video' && hoverSeekFrame && (
                      <div
                        data-testid="seek-hover-frame"
                        className="w-36 aspect-video rounded-lg overflow-hidden bg-black border border-white/20 shadow-2xl"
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
                <div className="relative w-full h-1.5 rounded-full bg-white/15 overflow-hidden group-hover:h-2 transition-all">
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
                    className="pointer-events-none absolute top-0.5 -translate-x-1/2 w-1 h-3 rounded-full bg-amber-300"
                  />
                )}
                {loopBPct !== null && (
                  <span
                    style={{ left: `${loopBPct}%` }}
                    className="pointer-events-none absolute top-0.5 -translate-x-1/2 w-1 h-3 rounded-full bg-amber-300"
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
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <div
                  style={{ left: `calc(${progressPct}% - 6px)` }}
                  className="pointer-events-none absolute w-3 h-3 rounded-full bg-white shadow-md ring-2 ring-blue-500/60 transition-transform group-hover:scale-115"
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
                className="text-[11px] font-mono tabular-nums text-zinc-400 hover:text-zinc-200 min-w-[42px] text-left shrink-0 cursor-pointer rounded px-0.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400/70"
              >
                {showRemaining
                  ? formatRemainingTime(currentTime, safeDuration)
                  : formatMediaDuration(safeDuration)}
              </button>
            </div>

            {/* Transport Buttons Row */}
            <div className="flex items-center justify-between gap-1 sm:gap-2">
              {/* Left: Play/Pause, Frame Step (video desktop), Skip ±10s, Volume */}
              <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause media' : 'Play media'}
                  title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
                  className="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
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
                    className="hidden sm:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  aria-label="Rewind 10 seconds"
                  title="Rewind 10s (J)"
                  className="relative w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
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
                  className="relative w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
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
                    className="hidden sm:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                )}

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
                  onChange={(e) => setVolumeLevel(Number(e.target.value))}
                  className="hidden sm:block w-16 lg:w-20 h-1 accent-blue-500 cursor-pointer"
                />
              </div>

              {/* Right: Speed, Loop, Video Extras (Fit/Snapshot/Captions/Settings/PiP), Download, Fullscreen */}
              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => applyPlaybackRate(stepPlaybackRate(playbackRate, 'up'))}
                  aria-label={`Playback speed ${playbackRate}x`}
                  title="Step playback speed (< / >)"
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

                {kind === 'video' && subtitleUrl && (
                  <button
                    type="button"
                    onClick={handleToggleSubtitles}
                    aria-label={subtitlesEnabled ? 'Hide captions' : 'Show captions'}
                    aria-pressed={subtitlesEnabled}
                    title="Toggle captions (C)"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      subtitlesEnabled
                        ? 'bg-blue-600/25 text-blue-300 border border-blue-500/40'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    <Subtitles className="w-4 h-4" />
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
                  className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    markersOpen
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${markers.length > 0 ? 'fill-sky-400/35 text-sky-300' : ''}`} />
                  {markers.length > 0 && !markersOpen && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-sky-500 text-[9px] font-mono font-bold text-white flex items-center justify-center">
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
                      className={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition-colors cursor-pointer ${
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
                      className={`px-1.5 h-8 rounded-lg text-[10px] font-mono font-bold tracking-wide flex items-center justify-center border transition-colors cursor-pointer whitespace-nowrap ${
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
                      className={`px-1.5 h-8 rounded-lg text-[10px] font-mono font-bold tracking-wide flex items-center justify-center border transition-colors cursor-pointer ${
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
                      className="hidden sm:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>

                    {pipSupported && (
                      <button
                        type="button"
                        onClick={() => void togglePip()}
                        aria-label="Picture in picture"
                        title="Picture in Picture (P)"
                        className="hidden sm:flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center cursor-pointer"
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
                      className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        settingsOpen
                          ? 'bg-blue-600/30 text-blue-200 border border-blue-500/45'
                          : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      {hasActiveSettingsBadge && !settingsOpen && (
                        <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-blue-400" />
                      )}
                    </button>
                  </>
                )}

                <a
                  href={downloadHref}
                  download={item.filename}
                  aria-label={`Download ${item.filename}`}
                  title="Download media"
                  className="flex w-8 h-8 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] items-center justify-center"
                >
                  <Download className="w-4 h-4" />
                </a>

                {kind === 'video' && (
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isEffectiveFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    title={isEffectiveFullscreen ? 'Exit fullscreen (Esc / F)' : 'Fullscreen (F)'}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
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

                {/* Bookmarks & Saved Clip Markers Popover (video & audio) */}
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
                />

                {/* Video Player Settings Popover */}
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
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-Player Video-to-GIF Clip Extractor Modal */}
      {kind === 'video' && (
        <VideoGifExtractorModal
          isOpen={gifModalOpen}
          onClose={() => {
            setGifModalOpen(false);
            setGifOverrideRange(null);
          }}
          videoUrl={item.previewUrl}
          filename={item.filename}
          durationSec={safeDuration}
          videoWidth={videoDims.width}
          videoHeight={videoDims.height}
          currentTimeSec={currentTime}
          loopA={gifOverrideRange ? gifOverrideRange.start : loopA}
          loopB={gifOverrideRange ? gifOverrideRange.end : loopB}
          adjustments={adjustments}
          rotationDeg={item.rotationDeg}
          onSeekPreview={(ts) => seekTo(ts)}
          onSavedNotice={(msg) => showHud(msg)}
        />
      )}
    </div>
  );
};
