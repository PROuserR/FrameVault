'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import {
  Bot,
  Expand,
  Gamepad2,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import { formatRaceClock } from '@/utils/pixel-blast/pixelBlastRivalLogic';
import { usePixelBlastDecks } from '@/hooks/pixel-blast/usePixelBlastDecks';
import { usePixelBlastEngine } from '@/hooks/pixel-blast/usePixelBlastEngine';
import { PixelBlastStageOverlays } from '@/components/pixel-blast/PixelBlastStageOverlays';
import { PixelBlastSidebarPanels } from '@/components/pixel-blast/PixelBlastSidebarPanels';
import { PixelBlastImageDeckCard } from '@/components/pixel-blast/PixelBlastImageDeckCard';

export interface PixelBlastIncomingImage {
  item: ScrapedImage;
  nonce: number;
  sourceLabel?: string;
}

interface PixelBlastStudioProps {
  extractedImages: ScrapedImage[];
  trayImages: ScrapedImage[];
  incomingImage?: PixelBlastIncomingImage | null;
  onSendToImageEditor: (targets: ScrapedImage[]) => void;
  onSendToGifMaker: (targets: ScrapedImage[]) => void;
  onSendToImageGen: (target: ScrapedImage) => void;
  onStageInTray: (targets: ScrapedImage[], customNotice?: string) => void;
  onNotify?: (message: string) => void;
}

export const PixelBlastStudio: React.FC<PixelBlastStudioProps> = ({
  extractedImages,
  trayImages,
  incomingImage,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToImageGen,
  onStageInTray,
  onNotify,
}) => {
  const engineActionsRef = useRef<{
    resetBoardForImage: (opts?: { preservePlaying?: boolean }) => void;
    launchIncomingImageGame: (mapped: Parameters<ReturnType<typeof usePixelBlastEngine>['launchIncomingImageGame']>[0]) => void;
  }>({
    resetBoardForImage: () => undefined,
    launchIncomingImageGame: () => undefined,
  });

  const deckState = usePixelBlastDecks({
    extractedImages,
    trayImages,
    onResetBoardForImage: (opts) => engineActionsRef.current.resetBoardForImage(opts),
    onLaunchIncomingImage: (mapped) => engineActionsRef.current.launchIncomingImageGame(mapped),
    onNotify,
  });

  const engine = usePixelBlastEngine({
    currentImage: deckState.currentImage,
    activeDeckId: deckState.activeDeckId,
    activeDeckUploadedItems: deckState.activeDeckUploadedItems,
    hiddenExternalIds: deckState.hiddenExternalIds,
    captureOrderIds: deckState.captureOrderIds,
    trayOrderIds: deckState.trayOrderIds,
    selectedImageId: deckState.selectedImageId,
    lastIncomingNonceRef: deckState.lastIncomingNonceRef,
    onHydrateDecks: deckState.hydrateFromSqlite,
    onAdvanceToNextImage: deckState.advanceToNextImage,
    onNotify,
  });

  engineActionsRef.current.resetBoardForImage = engine.resetBoardForImage;
  engineActionsRef.current.launchIncomingImageGame = engine.launchIncomingImageGame;

  const { acceptIncomingImage } = deckState;
  useEffect(() => {
    if (incomingImage) {
      acceptIncomingImage(incomingImage);
    }
  }, [incomingImage, acceptIncomingImage]);

  const {
    gameState,
    rivalState,
    opponentMode,
    rivalDifficulty,
    mode,
    gridSize,
    keepAspectRatio,
    records,
    musicPrefs,
    raceElapsedSec,
    raceWinner,
    raceEndReason,
    raceScores,
    boardGeometry,
    activeRows,
    activeCols,
    activeCanvasWidth,
    activeCanvasHeight,
    displayMaxWidth,
    fullStageFit,
    isCompactLandscapeTitle,
    isMusicActive,
    reveal,
    rivalReveal,
    rivalCfg,
    frenzyPct,
    timeLow,
    isFullView,
    showRivalCard,
    currentTrack,
  } = engine;

  return (
    <div
      data-testid="pixel-blast-studio"
      data-music-playing={isMusicActive ? 'true' : 'false'}
      data-music-track={musicPrefs.trackId}
      className={
        isFullView
          ? 'fixed inset-0 z-50 bg-[#08090C] flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden'
          : 'space-y-4'
      }
    >
      {/* Standard Studio Header (hidden in immersive Full Size mode) */}
      {!isFullView && (
        <section className="fv-surface rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Pixel Blast
              </h1>
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] max-w-2xl">
              Place blocks across the code-rain grid to complete full rows or columns and unveil hidden artwork. Right-click or press{' '}
              <kbd className="font-mono px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[11px]">
                B
              </kbd>{' '}
              to spend a Blast power-up.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="pb-view-mode-toggle"
              aria-pressed={isFullView}
              onClick={() => engine.setViewMode('full')}
              title="Open immersive full-screen stage with controls on the side"
              className="min-h-[42px] sm:min-h-0 h-10 sm:h-9 px-3 rounded-xl border border-[var(--fv-border)] hover:border-blue-500/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Expand className="w-3.5 h-3.5" />
              <span>Full Size</span>
            </button>

            <button
              type="button"
              data-testid="pb-aspect-toggle"
              aria-pressed={keepAspectRatio}
              onClick={engine.handleToggleAspectRatio}
              title="Smartly adjust block grid rows & columns to preserve the image's natural aspect ratio"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                keepAspectRatio
                  ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-[var(--fv-border)] hover:border-blue-500/50'
              }`}
            >
              {keepAspectRatio ? (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Keep Aspect</span>
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" />
                  <span>Square Crop</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="pb-music-toggle"
              aria-pressed={musicPrefs.enabled}
              onClick={engine.handleToggleMusic}
              title="Toggle royalty-free arcade music during gameplay"
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                musicPrefs.enabled
                  ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-[var(--fv-border)] hover:border-blue-500/50'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{musicPrefs.enabled ? 'Music On' : 'Music Off'}</span>
            </button>

            <button
              type="button"
              onClick={engine.handleToggleSound}
              aria-label={records.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
            >
              {records.soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>SFX On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>SFX Off</span>
                </>
              )}
            </button>

            {gameState.phase !== 'TITLE' && (
              <>
                <button
                  type="button"
                  onClick={engine.handleTogglePause}
                  disabled={
                    gameState.phase === 'LEVEL_CLEAR' ||
                    gameState.phase === 'GAME_OVER' ||
                    raceWinner !== null
                  }
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  {gameState.phase === 'PAUSED' ? (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="pb-open-setup-btn"
                  onClick={engine.handleOpenSetup}
                  title="Choose grid size, Timed, Relaxed, or vs AI Rival"
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Mode & AI</span>
                </button>
                <button
                  type="button"
                  data-testid="pb-restart-btn"
                  onClick={engine.handleRestart}
                  title={
                    engine.showSetupOnRestart
                      ? 'Open mode & difficulty screen (R)'
                      : 'Restart game with current mode (R)'
                  }
                  className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-blue-500/50 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restart</span>
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Main Split: Standard Card Grid OR Immersive Full-Viewport Stage + Side Rail */}
      <div
        className={
          isFullView
            ? 'contents'
            : 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start'
        }
      >
        {/* Left / Main: Arcade Canvas Stage */}
        <section
          className={
            isFullView
              ? 'w-full shrink-0 lg:shrink lg:flex-1 min-w-0 lg:min-h-0 flex flex-col bg-[#08090C]'
              : 'fv-surface rounded-2xl p-4 flex flex-col items-center gap-3'
          }
        >
          {isFullView ? (
            <div className="w-full px-4 py-2.5 border-b border-white/10 bg-[#0D0E14] text-zinc-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                <span className="font-display font-bold text-sm text-white inline-flex items-center gap-1.5 mr-1">
                  <Gamepad2 className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Pixel Blast</span>
                </span>
                <span>
                  <span className="text-zinc-400">Score </span>
                  <strong data-testid="pb-score" className="text-white">
                    {gameState.score}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Top </span>
                  <strong className="text-white">{records.topScore}</strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Lv </span>
                  <strong className="text-white">{gameState.level}</strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">Blasts </span>
                  <strong data-testid="pb-blasts" className="text-amber-400">
                    {gameState.blasts}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-400">
                    {opponentMode === 'rival' ? 'Race ' : 'Time '}
                  </span>
                  <strong
                    data-testid="pb-time"
                    className={timeLow ? 'text-rose-400' : 'text-white'}
                  >
                    {opponentMode === 'rival'
                      ? formatRaceClock(raceElapsedSec)
                      : gameState.mode === 'relaxed'
                        ? '∞'
                        : `${Math.ceil(gameState.timeRemaining)}s`}
                  </strong>
                </span>
                <span className="text-zinc-700">·</span>
                <span data-testid="pb-grid-dims" className="text-zinc-400">
                  {activeCols}×{activeRows}
                </span>
                <span className="text-zinc-700">·</span>
                <span className="text-blue-400 font-semibold">{reveal.percent}%</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="pb-aspect-toggle"
                  aria-pressed={keepAspectRatio}
                  onClick={engine.handleToggleAspectRatio}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    keepAspectRatio
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-white/15 text-zinc-300 hover:border-blue-500/50'
                  }`}
                >
                  {keepAspectRatio ? (
                    <Maximize2 className="w-3 h-3" />
                  ) : (
                    <Square className="w-3 h-3" />
                  )}
                  <span>{keepAspectRatio ? 'Fit' : '1:1'}</span>
                </button>
                <button
                  type="button"
                  data-testid="pb-music-toggle"
                  aria-pressed={musicPrefs.enabled}
                  onClick={engine.handleToggleMusic}
                  title="Toggle royalty-free arcade music"
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    musicPrefs.enabled
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-white/15 text-zinc-400 hover:border-blue-500/50'
                  }`}
                >
                  <Music className="w-3 h-3" />
                  <span>{musicPrefs.enabled ? 'Music' : 'Muted'}</span>
                </button>
                <button
                  type="button"
                  onClick={engine.handleToggleSound}
                  aria-label={records.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                  className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-300 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {records.soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
                {gameState.phase !== 'TITLE' && (
                  <>
                    <button
                      type="button"
                      onClick={engine.handleTogglePause}
                      disabled={
                        gameState.phase === 'LEVEL_CLEAR' ||
                        gameState.phase === 'GAME_OVER' ||
                        raceWinner !== null
                      }
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 disabled:opacity-40 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {gameState.phase === 'PAUSED' ? (
                        <Play className="w-3 h-3" />
                      ) : (
                        <Pause className="w-3 h-3" />
                      )}
                      <span>{gameState.phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="pb-fullscreen-open-setup-btn"
                      onClick={engine.handleOpenSetup}
                      title="Choose grid size, Timed, Relaxed, or vs AI Rival"
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>Mode & AI</span>
                    </button>
                    <button
                      type="button"
                      data-testid="pb-fullscreen-restart-btn"
                      onClick={engine.handleRestart}
                      className="h-8 px-2.5 rounded-lg border border-white/15 text-zinc-200 hover:border-blue-500/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restart</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  data-testid="pb-view-mode-toggle"
                  aria-pressed={true}
                  onClick={() => engine.setViewMode('standard')}
                  title="Exit full-screen mode (Esc)"
                  className="h-8 px-2.5 rounded-lg border border-blue-500/50 bg-blue-600 text-white hover:bg-blue-500 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>Exit Full</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[640px] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 font-mono tabular-nums">
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Score </span>
                  <strong data-testid="pb-score" className="text-[#111113] dark:text-white text-sm">
                    {gameState.score}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Top </span>
                  <strong className="text-[#111113] dark:text-white text-sm">
                    {records.topScore}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Lv </span>
                  <strong className="text-[#111113] dark:text-white text-sm">
                    {gameState.level}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-4 font-mono tabular-nums">
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">Blasts </span>
                  <strong data-testid="pb-blasts" className="text-amber-600 dark:text-amber-400 text-sm">
                    {gameState.blasts}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {opponentMode === 'rival' ? 'Race ' : 'Time '}
                  </span>
                  <strong
                    data-testid="pb-time"
                    className={`text-sm ${
                      timeLow
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[#111113] dark:text-white'
                    }`}
                  >
                    {opponentMode === 'rival'
                      ? formatRaceClock(raceElapsedSec)
                      : gameState.mode === 'relaxed'
                        ? '∞'
                        : `${Math.ceil(gameState.timeRemaining)}s`}
                  </strong>
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span data-testid="pb-grid-dims" className="text-zinc-500 dark:text-zinc-400">
                  {activeCols}×{activeRows}
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                  {reveal.percent}% revealed
                </span>
              </div>
            </div>
          )}

          {/* Live AI Rival Race Progress Bar */}
          {opponentMode === 'rival' && gameState.phase !== 'TITLE' && (
            <div
              data-testid="pb-race-bar"
              className={
                isFullView
                  ? 'w-full px-4 py-2 bg-[#0D0E14] border-b border-white/10 flex flex-col gap-1 shrink-0'
                  : 'w-full max-w-[640px] rounded-xl border border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-white/[0.03] px-3.5 py-2.5 flex flex-col gap-1.5'
              }
            >
              <div className="flex items-center justify-between gap-3 text-[11px] font-semibold">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    isFullView ? 'text-blue-400' : 'text-blue-600 dark:text-blue-400'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>You</span>
                  <span className="font-mono tabular-nums">{reveal.percent}%</span>
                </span>
                <span
                  data-testid="pb-race-clock"
                  className={`font-mono tabular-nums text-xs ${
                    isFullView ? 'text-white' : 'text-[#111113] dark:text-white'
                  }`}
                >
                  {formatRaceClock(raceElapsedSec)} · {raceScores.player}–{raceScores.rival}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    isFullView ? 'text-violet-400' : 'text-violet-600 dark:text-violet-400'
                  }`}
                >
                  <span data-testid="pb-rival-pct" className="font-mono tabular-nums">
                    {rivalReveal.percent}%
                  </span>
                  <span>AI ({rivalCfg.label})</span>
                  <Bot className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div
                  className={`h-1.5 rounded-full overflow-hidden ${
                    isFullView ? 'bg-white/10' : 'bg-black/10 dark:bg-white/10'
                  }`}
                >
                  <div
                    className="h-full bg-blue-600 transition-[width] duration-200"
                    style={{ width: `${reveal.percent}%` }}
                  />
                </div>
                <div
                  className={`h-1.5 rounded-full overflow-hidden flex justify-end ${
                    isFullView ? 'bg-white/10' : 'bg-black/10 dark:bg-white/10'
                  }`}
                >
                  <div
                    className="h-full bg-violet-500 transition-[width] duration-200"
                    style={{ width: `${rivalReveal.percent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Natural Screen-Fitting Stage Wrapper */}
          <div
            ref={isFullView ? engine.fullStageRef : undefined}
            className={
              isFullView
                ? 'w-full flex items-center justify-center p-3 lg:flex-1 lg:min-h-0 lg:overflow-hidden'
                : 'w-full flex flex-col items-center'
            }
          >
            <div
              style={
                isFullView
                  ? fullStageFit
                    ? { width: `${fullStageFit.w}px`, height: `${fullStageFit.h}px` }
                    : {
                        aspectRatio: `${activeCanvasWidth} / ${activeCanvasHeight}`,
                        maxWidth: '100%',
                        maxHeight: '100%',
                      }
                  : {
                      aspectRatio: `${activeCanvasWidth} / ${activeCanvasHeight}`,
                      maxWidth: `${displayMaxWidth}px`,
                    }
              }
              className={`relative rounded-xl overflow-hidden border bg-[#08090c] select-none shadow-2xl ${
                isFullView
                  ? 'border-white/15 shrink-0'
                  : 'w-full border-[var(--fv-border)] shadow-lg transition-[max-width] duration-200'
              }`}
            >
              <canvas
                ref={engine.canvasRef}
                width={activeCanvasWidth}
                height={activeCanvasHeight}
                data-testid="pb-canvas"
                className={`w-full h-full block touch-none ${
                  gameState.phase === 'PLAYING' && !raceWinner
                    ? 'cursor-crosshair'
                    : 'cursor-default'
                }`}
                onMouseMove={(ev) => {
                  engine.hoverCellRef.current = engine.getCellFromPointer(ev);
                }}
                onMouseLeave={() => {
                  engine.hoverCellRef.current = null;
                }}
                onClick={(ev) => {
                  const cell = engine.getCellFromPointer(ev);
                  if (cell) engine.handlePlaceAtCell(cell.row, cell.col);
                }}
                onContextMenu={(ev) => {
                  ev.preventDefault();
                  if (gameState.phase === 'PLAYING' && !raceWinner) {
                    engine.handleTriggerBlast();
                  }
                }}
              />

              <PixelBlastStageOverlays
                gameState={gameState}
                opponentMode={opponentMode}
                mode={mode}
                gridSize={gridSize}
                keepAspectRatio={keepAspectRatio}
                boardGeometry={boardGeometry}
                isCompactLandscapeTitle={isCompactLandscapeTitle}
                rivalDifficulty={rivalDifficulty}
                rivalLabel={rivalCfg.label}
                showSetupOnRestart={engine.showSetupOnRestart}
                raceWinner={raceWinner}
                raceEndReason={raceEndReason}
                raceElapsedSec={raceElapsedSec}
                raceScores={raceScores}
                revealPercent={reveal.percent}
                rivalRevealPercent={rivalReveal.percent}
                topScore={records.topScore}
                currentImage={deckState.currentImage}
                calloutBanner={engine.calloutBanner}
                onSetGridSize={engine.setGridSize}
                onSetOpponentMode={engine.setOpponentMode}
                onSetMode={engine.setMode}
                onSetRivalDifficulty={engine.setRivalDifficulty}
                onToggleShowSetupOnRestart={engine.handleToggleShowSetupOnRestart}
                onStartGame={engine.handleStartGame}
                onTogglePause={engine.handleTogglePause}
                onRestart={engine.handleRestart}
                onOpenSetup={engine.handleOpenSetup}
                onNextLevel={engine.handleNextLevel}
                onDownloadCurrent={deckState.handleDownloadCurrent}
                onSendToImageEditor={onSendToImageEditor}
              />
            </div>
          </div>

          {engine.imageLoadFailed && (
            <p className={`text-xs text-amber-400 ${isFullView ? 'px-4 pb-2 text-center' : ''}`}>
              Could not load external image pixels for canvas preview (CORS). Uploaded or local folder images work best.
            </p>
          )}
        </section>

        {/* Right Side Rail */}
        <aside
          className={
            isFullView
              ? 'w-full lg:w-[320px] xl:w-[340px] shrink-0 lg:h-full lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--fv-border)] bg-[#F7F7F5] dark:bg-[#0D0E14] p-3.5 space-y-3.5'
              : 'space-y-5'
          }
        >
          <PixelBlastSidebarPanels
            showRivalCard={showRivalCard}
            rivalState={rivalState}
            rivalDifficulty={rivalDifficulty}
            rivalLabel={rivalCfg.label}
            rivalRevealPercent={rivalReveal.percent}
            raceScores={raceScores}
            currentImageUrl={deckState.currentImage?.url || ''}
            keepAspectRatio={keepAspectRatio}
            clampedFrame={boardGeometry.clamped}
            gameState={gameState}
            frenzyPct={frenzyPct}
            musicPrefs={musicPrefs}
            currentTrack={currentTrack}
            isMusicActive={isMusicActive}
            onSetRivalDifficulty={engine.setRivalDifficulty}
            onTriggerBlast={engine.handleTriggerBlast}
            onToggleMusicPreview={engine.handleToggleMusicPreview}
            onSelectMusicTrack={engine.handleSelectMusicTrack}
            onMusicVolumeChange={engine.handleMusicVolumeChange}
          />

          <PixelBlastImageDeckCard
            deckTab={deckState.deckTab}
            onSetDeckTab={deckState.setDeckTab}
            decks={deckState.decks}
            activeDeckId={deckState.activeDeckId}
            activeDeckObj={deckState.activeDeckObj}
            deckCardCounts={deckState.deckCardCounts}
            deckActionMode={deckState.deckActionMode}
            onSetDeckActionMode={deckState.setDeckActionMode}
            deckNameDraft={deckState.deckNameDraft}
            onSetDeckNameDraft={deckState.setDeckNameDraft}
            deckActionBusy={deckState.deckActionBusy}
            draggedCardId={deckState.draggedCardId}
            onSetDraggedCardId={deckState.setDraggedCardId}
            dragOverCardId={deckState.dragOverCardId}
            onSetDragOverCardId={deckState.setDragOverCardId}
            folderFilesCount={deckState.folderFiles.length}
            folderMeta={deckState.folderMeta}
            activeFolderItem={deckState.activeFolderItem}
            curatedPlusUploadedCount={deckState.curatedPlusUploaded.length}
            captureCount={deckState.captureItems.length}
            trayCount={deckState.trayItems.length}
            activeDeckItems={deckState.activeDeckItems}
            currentImage={deckState.currentImage}
            canMoveCurrentCardToOtherDeck={deckState.canMoveCurrentCardToOtherDeck}
            totalImagesRevealed={records.totalImagesRevealed}
            fileInputRef={deckState.fileInputRef}
            folderInputRef={deckState.folderInputRef}
            onUploadFiles={deckState.handleUploadFiles}
            onFolderSelected={deckState.handleFolderSelected}
            onClearFolder={deckState.handleClearFolder}
            onFeelingLucky={deckState.handleFeelingLucky}
            onSelectDeck={deckState.handleSelectDeck}
            onCreateDeckSubmit={deckState.handleCreateDeckSubmit}
            onRenameDeckSubmit={deckState.handleRenameDeckSubmit}
            onConfirmDeleteDeck={deckState.handleConfirmDeleteDeck}
            onMoveCardToDeck={deckState.handleMoveCardToDeck}
            onSelectCard={deckState.handleSelectCard}
            onDeleteDeckCard={deckState.handleDeleteDeckCard}
            onMoveDeckCard={deckState.handleMoveDeckCard}
            onDropDeckCard={deckState.handleDropDeckCard}
            onDownloadCurrent={deckState.handleDownloadCurrent}
            onSendToImageEditor={onSendToImageEditor}
            onSendToImageGen={onSendToImageGen}
            onSendToGifMaker={onSendToGifMaker}
            onStageInTray={onStageInTray}
          />
        </aside>
      </div>
    </div>
  );
};
