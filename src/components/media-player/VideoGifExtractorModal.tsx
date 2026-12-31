'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  Loader2,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { encodeAnimatedGif, type GifFrameRgbaInput } from '@/utils/gif-maker/gifEncoder';
import { fpsToDelayMs } from '@/utils/gif-maker/gifMakerLogic';
import {
  estimateClipExtractionPlan,
  formatVideoTimestamp,
  sanitizeVideoTimeRange,
} from '@/utils/media/videoClipLogic';
import {
  buildVideoFilterCss,
  type VideoAdjustments,
} from '@/utils/media/videoPlayerLogic';
import {
  GIF_EXPORT_FPS_OPTIONS,
  GIF_EXPORT_MAX_FRAMES,
  GIF_EXPORT_WIDTH_OPTIONS,
  buildExtractedGifFilename,
  buildGifExportSequence,
  computeDefaultGifClipRange,
  computeGifOutputDimensions,
  type GifExportPlaybackMode,
} from '@/utils/media/videoGifExportLogic';
import { formatBytesCompact } from '@/utils/editor/imageTransformLogic';
import { releaseCanvasBackingStore } from '@/utils/media/mediaMemoryManager';

interface VideoGifExtractorModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string;
  filename: string;
  durationSec: number;
  videoWidth: number;
  videoHeight: number;
  currentTimeSec: number;
  loopA: number | null;
  loopB: number | null;
  adjustments: VideoAdjustments;
  rotationDeg: number;
  onSeekPreview: (timeSec: number) => void;
  onSavedNotice?: (message: string) => void;
}

interface GeneratedGifResult {
  url: string;
  filename: string;
  sizeBytes: number;
  width: number;
  height: number;
  frameCount: number;
  durationSec: number;
}

function waitForVideoSeek(video: HTMLVideoElement, targetTime: number, timeoutMs = 6000): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      if (err) reject(err);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error('Failed to decode video frame.'));
    const timer = setTimeout(() => finish(new Error('Timed out waiting for video frame.')), timeoutMs);

    if (Math.abs(video.currentTime - targetTime) < 0.01 && video.readyState >= 2) {
      finish();
      return;
    }

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    try {
      video.currentTime = targetTime;
    } catch {
      finish(new Error('Unable to seek video clip.'));
    }
  });
}

function waitForVideoMetadata(video: HTMLVideoElement, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0) {
      resolve();
      return;
    }
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
      if (err) reject(err);
      else resolve();
    };
    const onLoaded = () => finish();
    const onError = () => finish(new Error('Could not open video for GIF export.'));
    const timer = setTimeout(() => finish(new Error('Timed out loading video metadata.')), timeoutMs);
    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });
  });
}

export const VideoGifExtractorModal: React.FC<VideoGifExtractorModalProps> = ({
  isOpen,
  onClose,
  videoUrl,
  filename,
  durationSec,
  videoWidth,
  videoHeight,
  currentTimeSec,
  loopA,
  loopB,
  adjustments,
  rotationDeg,
  onSeekPreview,
  onSavedNotice,
}) => {
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(3);
  const [fps, setFps] = useState<number>(10);
  const [targetWidth, setTargetWidth] = useState<number>(480);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [playbackMode, setPlaybackMode] = useState<GifExportPlaybackMode>('loop');

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [stageLabel, setStageLabel] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedGifResult | null>(null);

  const cancelledRef = useRef<boolean>(false);
  const resultUrlRef = useRef<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;

  // Initialize default trim window whenever modal opens or source changes
  useEffect(() => {
    if (!isOpen) {
      cancelledRef.current = true;
      return;
    }
    const def = computeDefaultGifClipRange(currentTimeSec, safeDuration, loopA, loopB, 3);
    setStartSec(def.startSec);
    setEndSec(def.endSec);
    setErrorMsg(null);
    setIsExporting(false);
    setProgressPct(0);
    setStageLabel('');
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, videoUrl]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  // Capture Escape to close GIF drawer without closing the parent lightbox
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isExporting) {
          cancelledRef.current = true;
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isExporting, onClose]);

  const plan = useMemo(
    () =>
      estimateClipExtractionPlan(
        startSec,
        endSec,
        safeDuration,
        fps,
        speedMultiplier,
        GIF_EXPORT_MAX_FRAMES
      ),
    [startSec, endSec, safeDuration, fps, speedMultiplier]
  );

  const outDims = useMemo(
    () => computeGifOutputDimensions(videoWidth, videoHeight, targetWidth),
    [videoWidth, videoHeight, targetWidth]
  );

  const totalSequenceFrames = useMemo(() => {
    if (playbackMode === 'boomerang' && plan.frameCount > 2) {
      return plan.frameCount * 2 - 2;
    }
    return plan.frameCount;
  }, [playbackMode, plan.frameCount]);

  const updateStart = (val: number) => {
    const next = sanitizeVideoTimeRange(val, endSec, safeDuration, {
      minClipSec: 0.2,
      maxClipSec: 15,
      anchor: 'start',
    });
    setStartSec(next.startSec);
    setEndSec(next.endSec);
    onSeekPreview(next.startSec);
  };

  const updateEnd = (val: number) => {
    const next = sanitizeVideoTimeRange(startSec, val, safeDuration, {
      minClipSec: 0.2,
      maxClipSec: 15,
      anchor: 'end',
    });
    setStartSec(next.startSec);
    setEndSec(next.endSec);
    onSeekPreview(next.endSec);
  };

  const clearResult = useCallback(() => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    setErrorMsg(null);
    setProgressPct(0);
    setStageLabel('');
  }, []);

  const handleCancel = () => {
    cancelledRef.current = true;
    setIsExporting(false);
    setStageLabel('Cancelled');
  };

  const handleExtractGif = async () => {
    if (!videoUrl || safeDuration <= 0 || plan.timestamps.length === 0) return;

    clearResult();
    cancelledRef.current = false;
    setIsExporting(true);
    setProgressPct(2);
    setStageLabel('Preparing video decoder…');

    const decoder = document.createElement('video');
    decoder.muted = true;
    decoder.playsInline = true;
    decoder.preload = 'auto';
    if (!videoUrl.startsWith('blob:') && !videoUrl.startsWith('data:')) {
      decoder.crossOrigin = 'anonymous';
    }

    let extractCanvas: HTMLCanvasElement | null = null;
    try {
      decoder.src = videoUrl;
      await waitForVideoMetadata(decoder);
      if (cancelledRef.current) return;

      const dims = computeGifOutputDimensions(
        decoder.videoWidth || videoWidth,
        decoder.videoHeight || videoHeight,
        targetWidth
      );
      const isQuarterTurn = Math.abs(rotationDeg) % 180 !== 0;
      const canvasW = isQuarterTurn ? dims.height : dims.width;
      const canvasH = isQuarterTurn ? dims.width : dims.height;

      const canvas = document.createElement('canvas');
      extractCanvas = canvas;
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');

      const filterCss = buildVideoFilterCss(adjustments);
      const frameDelayMs = fpsToDelayMs(plan.outputGifFps);
      const extracted: GifFrameRgbaInput[] = [];
      const totalExtract = plan.timestamps.length;

      for (let i = 0; i < totalExtract; i++) {
        if (cancelledRef.current) return;
        const ts = plan.timestamps[i];
        setStageLabel(`Extracting frame ${i + 1} / ${totalExtract}…`);
        setProgressPct(Math.round(((i + 1) / totalExtract) * 65));

        await waitForVideoSeek(decoder, Math.min(decoder.duration || ts, ts));
        if (cancelledRef.current) return;

        ctx.save();
        ctx.clearRect(0, 0, canvasW, canvasH);
        if (filterCss) ctx.filter = filterCss;
        ctx.translate(canvasW / 2, canvasH / 2);
        if (rotationDeg) ctx.rotate((rotationDeg * Math.PI) / 180);
        if (adjustments.flipH) ctx.scale(-1, 1);
        ctx.drawImage(decoder, -dims.width / 2, -dims.height / 2, dims.width, dims.height);
        ctx.restore();

        let imgData: ImageData;
        try {
          imgData = ctx.getImageData(0, 0, canvasW, canvasH);
        } catch {
          throw new Error(
            'Unable to read frames from this video due to cross-origin security restrictions.'
          );
        }

        extracted.push({
          rgba: new Uint8ClampedArray(imgData.data),
          width: canvasW,
          height: canvasH,
          delayMs: frameDelayMs,
        });

        // Yield to keep progress bar & cancel button responsive
        await new Promise((r) => setTimeout(r, 0));
      }

      if (cancelledRef.current) return;
      const sequenced = buildGifExportSequence(extracted, playbackMode);
      setStageLabel(`Encoding GIF89a (${sequenced.length} frames)…`);
      setProgressPct(70);
      await new Promise((r) => setTimeout(r, 0));

      const gifBytes = encodeAnimatedGif(sequenced, {
        width: canvasW,
        height: canvasH,
        loopCount: 0,
        dither: true,
        onProgress: (done, total) => {
          setProgressPct(70 + Math.round((done / Math.max(1, total)) * 30));
        },
      });

      if (cancelledRef.current) return;

      const blob = new Blob([gifBytes.buffer.slice(gifBytes.byteOffset, gifBytes.byteOffset + gifBytes.byteLength) as ArrayBuffer], {
        type: 'image/gif',
      });
      const outUrl = URL.createObjectURL(blob);
      const outFilename = buildExtractedGifFilename(filename, plan.startSec, plan.endSec);

      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = outUrl;

      setResult({
        url: outUrl,
        filename: outFilename,
        sizeBytes: blob.size,
        width: canvasW,
        height: canvasH,
        frameCount: sequenced.length,
        durationSec: (sequenced.length * frameDelayMs) / 1000,
      });
      setProgressPct(100);
      setStageLabel('GIF ready');
      onSavedNotice?.('GIF Ready');
    } catch (err) {
      if (!cancelledRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to extract GIF from clip.');
      }
    } finally {
      releaseCanvasBackingStore(extractCanvas);
      extractCanvas = null;
      try {
        decoder.pause();
        decoder.removeAttribute('src');
        decoder.load();
      } catch {
        // ignore
      }
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  const startPct = safeDuration > 0 ? Math.max(0, Math.min(100, (plan.startSec / safeDuration) * 100)) : 0;
  const endPct = safeDuration > 0 ? Math.max(startPct, Math.min(100, (plan.endSec / safeDuration) * 100)) : 100;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Extract GIF from video clip"
      data-testid="video-gif-extractor-modal"
      data-lightbox-chrome="true"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2.5 sm:p-4 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
    >
      <div className="w-[min(460px,calc(100vw-20px))] short-landscape:w-[min(640px,calc(100vw-24px))] max-h-[92dvh] flex flex-col rounded-2xl bg-[#111116] border border-white/[0.14] shadow-2xl overflow-hidden text-zinc-200">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 sm:py-3 border-b border-white/[0.08] bg-white/[0.02] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">Extract GIF from Clip</h3>
              <p className="text-[11px] font-mono text-zinc-400 truncate">{filename}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={isExporting ? handleCancel : onClose}
            aria-label="Close GIF extractor"
            className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto overscroll-contain space-y-3.5 sm:space-y-4">
          {result ? (
            /* Result Preview State */
            <div className="space-y-3" data-testid="gif-export-result">
              <div className="rounded-xl overflow-hidden bg-black border border-white/[0.1] flex items-center justify-center max-h-[260px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={result.url}
                  alt={result.filename}
                  data-testid="gif-export-preview-img"
                  className="max-w-full max-h-[260px] object-contain"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-400">
                <span className="truncate text-zinc-200">{result.filename}</span>
                <span className="shrink-0">
                  {result.width}×{result.height} · {result.frameCount}f · {formatBytesCompact(result.sizeBytes)}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <a
                  href={result.url}
                  download={result.filename}
                  data-testid="gif-export-download-link"
                  className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download GIF</span>
                </a>
                <button
                  type="button"
                  onClick={clearResult}
                  className="h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          ) : (
            /* Trim & Settings State */
            <>
              {/* Visual Range Highlight Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-zinc-400">
                    Clip Range
                  </span>
                  <span className="font-mono tabular-nums text-blue-300">
                    {formatVideoTimestamp(plan.startSec)} → {formatVideoTimestamp(plan.endSec)} (
                    {plan.clipDurationSec.toFixed(1)}s)
                  </span>
                </div>

                <div className="relative h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ left: `${startPct}%`, width: `${Math.max(2, endPct - startPct)}%` }}
                    className="absolute top-0 bottom-0 bg-blue-500/80 rounded-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">Start</span>
                      <button
                        type="button"
                        onClick={() => updateStart(currentTimeSec)}
                        className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                      >
                        Use current
                      </button>
                    </div>
                    <input
                      type="range"
                      aria-label="GIF clip start time"
                      min={0}
                      max={safeDuration || 1}
                      step={0.1}
                      value={plan.startSec}
                      disabled={isExporting}
                      onChange={(e) => updateStart(Number(e.target.value))}
                      className="w-full h-1.5 accent-blue-500 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">End</span>
                      <button
                        type="button"
                        onClick={() => updateEnd(currentTimeSec)}
                        className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
                      >
                        Use current
                      </button>
                    </div>
                    <input
                      type="range"
                      aria-label="GIF clip end time"
                      min={0}
                      max={safeDuration || 1}
                      step={0.1}
                      value={plan.endSec}
                      disabled={isExporting}
                      onChange={(e) => updateEnd(Number(e.target.value))}
                      className="w-full h-1.5 accent-blue-500 cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* FPS */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Frame Rate
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {GIF_EXPORT_FPS_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFps(opt)}
                      aria-pressed={fps === opt}
                      className={`h-8 rounded-lg text-[11px] font-mono tabular-nums border transition-colors cursor-pointer ${
                        fps === opt
                          ? 'bg-blue-600 border-blue-400 text-white font-semibold'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                      }`}
                    >
                      {opt}fps
                    </button>
                  ))}
                </div>
              </div>

              {/* Resolution & Playback */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Width
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {GIF_EXPORT_WIDTH_OPTIONS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setTargetWidth(w)}
                        aria-pressed={targetWidth === w}
                        className={`h-7 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                          targetWidth === w
                            ? 'bg-blue-600/25 border-blue-500/45 text-blue-200 font-semibold'
                            : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                        }`}
                      >
                        {w === 0 ? 'Orig' : `${w}px`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Loop Style
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => setPlaybackMode('loop')}
                      aria-pressed={playbackMode === 'loop'}
                      className={`h-7 rounded-lg text-[11px] border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        playbackMode === 'loop'
                          ? 'bg-blue-600/25 border-blue-500/45 text-blue-200 font-semibold'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                      }`}
                    >
                      <Repeat className="w-3 h-3" />
                      <span>Loop</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => setPlaybackMode('boomerang')}
                      aria-pressed={playbackMode === 'boomerang'}
                      className={`h-7 rounded-lg text-[11px] border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        playbackMode === 'boomerang'
                          ? 'bg-blue-600/25 border-blue-500/45 text-blue-200 font-semibold'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.1]'
                      }`}
                    >
                      <span>Ping-Pong</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1 pt-0.5">
                    {[0.5, 1, 1.5, 2].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setSpeedMultiplier(sp)}
                        aria-pressed={speedMultiplier === sp}
                        className={`h-6 rounded text-[10px] font-mono border cursor-pointer ${
                          speedMultiplier === sp
                            ? 'bg-white/[0.16] border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.06] text-zinc-400 hover:bg-white/[0.08]'
                        }`}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Estimate Line */}
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400 px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <span>
                  {totalSequenceFrames} frames · {outDims.width}×{outDims.height}
                </span>
                <span>
                  {plan.outputGifFps}fps{plan.wasCapped ? ' (capped)' : ''}
                </span>
              </div>

              {/* Error Banner */}
              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl bg-red-500/10 border border-red-400/30 px-3 py-2 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Progress Bar when Exporting */}
              {isExporting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                      {stageLabel}
                    </span>
                    <span className="font-mono tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${progressPct}%` }}
                      className="h-full bg-blue-500 transition-[width] duration-150"
                    />
                  </div>
                </div>
              )}

              {/* Action Footer */}
              <div className="flex items-center gap-2 pt-1">
                {isExporting ? (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="flex-1 min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="gif-export-generate-btn"
                    onClick={() => void handleExtractGif()}
                    disabled={safeDuration <= 0}
                    className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Film className="w-4 h-4" />
                    <span>Create GIF</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
