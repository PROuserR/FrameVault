'use client';

import React from 'react';
import { Bot, Play, RotateCcw, SlidersHorizontal, Trophy, User } from 'lucide-react';
import type { PixelBlastImageItem } from '@/utils/pixel-blast/pixelBlastAssets';
import type { ScrapedImage } from '@/utils/scraper/scraperLogic';
import {
  GRID_SIZE_OPTIONS,
  type PixelBlastGameState,
  type PixelBlastGridSize,
  type PixelBlastMode,
} from '@/utils/pixel-blast/pixelBlastLogic';
import {
  RIVAL_DIFFICULTY_OPTIONS,
  formatRaceClock,
  type RivalDifficulty,
} from '@/utils/pixel-blast/pixelBlastRivalLogic';
import {
  toScrapedImage,
  type PixelBlastOpponentMode,
  type RaceEndReason,
} from '@/utils/pixel-blast/pixelBlastStudioHelpers';

interface PixelBlastStageOverlaysProps {
  gameState: PixelBlastGameState;
  opponentMode: PixelBlastOpponentMode;
  mode: PixelBlastMode;
  gridSize: PixelBlastGridSize;
  keepAspectRatio: boolean;
  boardGeometry: { rows: number; cols: number; clamped: boolean };
  isCompactLandscapeTitle: boolean;
  rivalDifficulty: RivalDifficulty;
  rivalLabel: string;
  showSetupOnRestart: boolean;
  raceWinner: 'player' | 'rival' | null;
  raceEndReason: RaceEndReason | null;
  raceElapsedSec: number;
  raceScores: { player: number; rival: number };
  revealPercent: number;
  rivalRevealPercent: number;
  topScore: number;
  currentImage: PixelBlastImageItem | null;
  calloutBanner: {
    text: string;
    kind: PixelBlastGameState['lastClearKind'];
    id: number;
  } | null;
  onSetGridSize: (size: PixelBlastGridSize) => void;
  onSetOpponentMode: (mode: PixelBlastOpponentMode) => void;
  onSetMode: (mode: PixelBlastMode) => void;
  onSetRivalDifficulty: (diff: RivalDifficulty) => void;
  onToggleShowSetupOnRestart: (checked: boolean) => void;
  onStartGame: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onOpenSetup: () => void;
  onNextLevel: () => void;
  onDownloadCurrent: () => void;
  onSendToImageEditor: (targets: ScrapedImage[]) => void;
}

export const PixelBlastStageOverlays: React.FC<PixelBlastStageOverlaysProps> = ({
  gameState,
  opponentMode,
  mode,
  gridSize,
  keepAspectRatio,
  boardGeometry,
  isCompactLandscapeTitle,
  rivalDifficulty,
  rivalLabel,
  showSetupOnRestart,
  raceWinner,
  raceEndReason,
  raceElapsedSec,
  raceScores,
  revealPercent,
  rivalRevealPercent,
  topScore,
  currentImage,
  calloutBanner,
  onSetGridSize,
  onSetOpponentMode,
  onSetMode,
  onSetRivalDifficulty,
  onToggleShowSetupOnRestart,
  onStartGame,
  onTogglePause,
  onRestart,
  onOpenSetup,
  onNextLevel,
  onDownloadCurrent,
  onSendToImageEditor,
}) => {
  return (
    <>
      {/* Floating Callout Toast */}
      {calloutBanner && gameState.phase === 'PLAYING' && !raceWinner && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-[#09090b]/85 border border-white/20 text-white font-display font-bold text-sm tracking-tight shadow-lg">
          {calloutBanner.text}
        </div>
      )}

      {/* TITLE Overlay */}
      {gameState.phase === 'TITLE' && (
        <div
          data-testid="pb-title-overlay"
          className={`absolute inset-0 flex flex-col items-center justify-center text-center overflow-y-auto ${
            isCompactLandscapeTitle ? 'p-2.5 sm:p-3 gap-2 sm:gap-2.5' : 'p-3 sm:p-6 gap-2.5 sm:gap-4'
          }`}
        >
          <div className="space-y-1 shrink-0">
            <div
              className={`font-display font-bold tracking-tight select-none ${
                isCompactLandscapeTitle ? 'text-2xl sm:text-4xl' : 'text-3xl sm:text-5xl'
              }`}
            >
              <span className="text-rose-400">P</span>
              <span className="text-amber-300">i</span>
              <span className="text-fuchsia-400">x</span>
              <span className="text-emerald-400">e</span>
              <span className="text-sky-400">l</span>
              <span className="text-white ml-2">Blast</span>
            </div>
            {!isCompactLandscapeTitle && (
              <p className="hidden sm:block text-xs sm:text-sm text-zinc-300 max-w-md mx-auto">
                Complete rows and columns under the animated code rain to unveil your hidden FrameVault image.
              </p>
            )}
          </div>

          <div
            className={`w-full max-w-sm bg-black/78 border border-white/15 rounded-xl shrink-0 ${
              isCompactLandscapeTitle ? 'p-2 sm:p-2.5 space-y-1.5' : 'p-2.5 sm:p-4 space-y-2 sm:space-y-3'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-zinc-400">Grid Size</span>
                <span
                  data-testid="pb-title-grid-summary"
                  className="font-mono text-zinc-300"
                >
                  {boardGeometry.cols}×{boardGeometry.rows} blocks
                  {keepAspectRatio ? ' · fit' : ' · 1:1'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {GRID_SIZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.size}
                    type="button"
                    onClick={() => onSetGridSize(opt.size)}
                    className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      gridSize === opt.size
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {opt.label}
                    <span className="block text-[10px] font-normal opacity-80">
                      {opt.subtitle}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="pb-opponent-solo"
                onClick={() => onSetOpponentMode('solo')}
                className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  opponentMode === 'solo'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Solo</span>
              </button>
              <button
                type="button"
                data-testid="pb-opponent-rival"
                onClick={() => onSetOpponentMode('rival')}
                className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  opponentMode === 'rival'
                    ? 'bg-violet-600 text-white'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                <span>vs AI Rival</span>
              </button>
            </div>

            {opponentMode === 'solo' ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetMode('timed')}
                  className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    mode === 'timed'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                  }`}
                >
                  Timed (60s)
                </button>
                <button
                  type="button"
                  onClick={() => onSetMode('relaxed')}
                  className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    mode === 'relaxed'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                  }`}
                >
                  Relaxed
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {RIVAL_DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`pb-rival-diff-${opt.id}`}
                    onClick={() => onSetRivalDifficulty(opt.id)}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      rivalDifficulty === opt.id
                        ? 'bg-violet-600 text-white'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <label className="flex items-center justify-center gap-2 pt-0.5 text-[11px] text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="pb-setup-on-restart-toggle"
                checked={showSetupOnRestart}
                onChange={(e) => onToggleShowSetupOnRestart(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-500 cursor-pointer"
              />
              <span>Show this screen on Restart</span>
            </label>
          </div>

          <button
            type="button"
            data-testid="pb-start-btn"
            onClick={onStartGame}
            className={`px-8 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display font-bold text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg transition-colors ${
              isCompactLandscapeTitle ? 'h-9' : 'h-11'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{opponentMode === 'rival' ? 'Start Race' : 'Start Game'}</span>
          </button>
        </div>
      )}

      {/* PAUSED Overlay */}
      {gameState.phase === 'PAUSED' && !raceWinner && (
        <div className="absolute inset-0 bg-black/78 flex flex-col items-center justify-center p-6 gap-4 text-center">
          <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePause}
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Resume Game
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Mode & AI</span>
            </button>
          </div>
        </div>
      )}

      {/* AI RIVAL RACE RESULT Overlay */}
      {opponentMode === 'rival' && raceWinner !== null && (
        <div
          data-testid="pb-race-result-overlay"
          className="absolute inset-0 bg-black/82 flex flex-col items-center justify-center p-6 text-center gap-4"
        >
          <div className="flex flex-col items-center gap-1.5">
            {raceWinner === 'player' ? (
              <Trophy className="w-9 h-9 text-amber-400" />
            ) : (
              <Bot className="w-9 h-9 text-violet-400" />
            )}
            <p
              className={`text-xs font-semibold ${
                raceEndReason === 'player_stuck'
                  ? 'text-rose-400'
                  : raceWinner === 'player'
                    ? 'text-emerald-300'
                    : 'text-violet-300'
              }`}
            >
              {raceEndReason === 'player_stuck'
                ? `Game Over · No Valid Moves Left · ${formatRaceClock(raceElapsedSec)}`
                : raceEndReason === 'rival_stuck'
                  ? `AI Ran Out of Moves · ${formatRaceClock(raceElapsedSec)}`
                  : `Race Finished · ${formatRaceClock(raceElapsedSec)}`}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {raceEndReason === 'player_stuck'
                ? `You Lost · AI Won (${rivalLabel})`
                : raceEndReason === 'rival_stuck'
                  ? 'You Won!'
                  : raceWinner === 'player'
                    ? 'You Beat the AI!'
                    : `AI Won (${rivalLabel})`}
            </h2>
          </div>
          <div className="grid grid-cols-3 gap-4 px-5 py-3 rounded-xl bg-white/10 border border-white/15 font-mono tabular-nums text-white">
            <div>
              <div className="text-[11px] text-blue-300">You</div>
              <div className="text-lg font-bold">{revealPercent}%</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-400">Series</div>
              <div className="text-lg font-bold">
                {raceScores.player}–{raceScores.rival}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-violet-300">AI</div>
              <div className="text-lg font-bold">{rivalRevealPercent}%</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onStartGame}
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Rematch</span>
            </button>
            <button
              type="button"
              onClick={onNextLevel}
              className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
            >
              Next Image
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Mode & AI</span>
            </button>
            {raceWinner === 'player' && currentImage && (
              <button
                type="button"
                onClick={() => onSendToImageEditor([toScrapedImage(currentImage)])}
                className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
              >
                Send to Editor
              </button>
            )}
          </div>
        </div>
      )}

      {/* SOLO LEVEL_CLEAR Overlay */}
      {opponentMode === 'solo' && gameState.phase === 'LEVEL_CLEAR' && (
        <div
          data-testid="pb-level-clear-overlay"
          className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col items-center justify-end p-6 text-center gap-3"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-emerald-300">
              Level {gameState.level} Complete · 100% Revealed
            </p>
            <h2 className="font-display text-2xl font-bold text-white">
              {currentImage?.title || 'Mystery Grid'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onNextLevel}
              className="h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Next Level (+3 Blasts)
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Mode & AI</span>
            </button>
            {currentImage && (
              <>
                <button
                  type="button"
                  onClick={() => onSendToImageEditor([toScrapedImage(currentImage)])}
                  className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                >
                  Send to Editor
                </button>
                <button
                  type="button"
                  onClick={onDownloadCurrent}
                  className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                >
                  Download
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* GAME_OVER Overlay */}
      {gameState.phase === 'GAME_OVER' && !raceWinner && (
        <div
          data-testid="pb-game-over-overlay"
          className="absolute inset-0 bg-black/84 flex flex-col items-center justify-center p-6 text-center gap-4"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-rose-400">
              {gameState.noMoveReason === 'time' ? 'Time Expired' : 'No Valid Moves Left'}
            </p>
            <h2 className="font-display text-3xl font-bold text-white">Game Over</h2>
          </div>
          <div className="grid grid-cols-3 gap-4 px-5 py-3 rounded-xl bg-white/10 border border-white/15 font-mono tabular-nums text-white">
            <div>
              <div className="text-[11px] text-zinc-400">Score</div>
              <div className="text-lg font-bold">{gameState.score}</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-400">Top</div>
              <div className="text-lg font-bold">{topScore}</div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-400">Level</div>
              <div className="text-lg font-bold">{gameState.level}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onStartGame}
              className="h-10 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Play Again</span>
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Mode & AI</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
