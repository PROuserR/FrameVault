'use client';

import React, { useEffect, useRef } from 'react';
import { Bomb, Bot, Music, Play, Square, Zap } from 'lucide-react';
import { RivalBoardCanvas } from '@/components/pixel-blast/RivalBoardCanvas';
import {
  FRENZY_SCORE_STEP,
  VIVID_BLOCK_PALETTE,
  getShapeById,
  type PixelBlastGameState,
} from '@/utils/pixel-blast/pixelBlastLogic';
import {
  PIXEL_BLAST_MUSIC_TRACKS,
  type PixelBlastMusicPrefs,
  type PixelBlastMusicTrack,
  type PixelBlastMusicTrackId,
} from '@/utils/pixel-blast/pixelBlastMusicLogic';
import {
  RIVAL_DIFFICULTY_OPTIONS,
  type RivalDifficulty,
} from '@/utils/pixel-blast/pixelBlastRivalLogic';
import { drawBeveledBlock } from '@/utils/pixel-blast/pixelBlastStudioHelpers';

const ShapePreviewCanvas: React.FC<{
  shapeId: number;
  colorIndex: number;
  label: string;
}> = ({ shapeId, colorIndex, label }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const shape = getShapeById(shapeId);
  const color = VIVID_BLOCK_PALETTE[colorIndex % VIVID_BLOCK_PALETTE.length];

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cell = 24;
    const totalW = shape.cols * cell;
    const totalH = shape.rows * cell;
    const ox = Math.floor((w - totalW) / 2);
    const oy = Math.floor((h - totalH) / 2);

    for (const [dr, dc] of shape.cells) {
      drawBeveledBlock(ctx, ox + dc * cell, oy + dr * cell, cell, color.outer, color.inner);
    }
  }, [shape, color]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <div className="w-[74px] h-[66px] rounded-xl bg-[#0B0B0F] border border-[var(--fv-border)] flex items-center justify-center">
        <canvas ref={ref} width={64} height={58} className="w-[64px] h-[58px]" />
      </div>
      <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
        {shape.name}
      </span>
    </div>
  );
};

interface PixelBlastSidebarPanelsProps {
  showRivalCard: boolean;
  rivalState: PixelBlastGameState | null;
  rivalDifficulty: RivalDifficulty;
  rivalLabel: string;
  rivalRevealPercent: number;
  raceScores: { player: number; rival: number };
  currentImageUrl: string;
  keepAspectRatio: boolean;
  clampedFrame: boolean;
  gameState: PixelBlastGameState;
  frenzyPct: number;
  musicPrefs: PixelBlastMusicPrefs;
  currentTrack: PixelBlastMusicTrack;
  isMusicActive: boolean;
  onSetRivalDifficulty: (diff: RivalDifficulty) => void;
  onTriggerBlast: () => void;
  onToggleMusicPreview: () => void;
  onSelectMusicTrack: (trackId: PixelBlastMusicTrackId) => void;
  onMusicVolumeChange: (volume: number) => void;
}

export const PixelBlastSidebarPanels: React.FC<PixelBlastSidebarPanelsProps> = ({
  showRivalCard,
  rivalState,
  rivalDifficulty,
  rivalLabel,
  rivalRevealPercent,
  raceScores,
  currentImageUrl,
  keepAspectRatio,
  clampedFrame,
  gameState,
  frenzyPct,
  musicPrefs,
  currentTrack,
  isMusicActive,
  onSetRivalDifficulty,
  onTriggerBlast,
  onToggleMusicPreview,
  onSelectMusicTrack,
  onMusicVolumeChange,
}) => {
  return (
    <>
      {showRivalCard && rivalState && (
        <section
          data-testid="pb-rival-panel"
          className="fv-surface rounded-2xl p-4 space-y-3 border border-violet-500/25"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap">
              <Bot className="w-4 h-4 text-violet-500 shrink-0" />
              <span>AI Rival · {rivalLabel}</span>
            </h2>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-violet-600 dark:text-violet-400">
              {rivalState.phase === 'GAME_OVER' ? 'Game Over' : `${rivalRevealPercent}%`}
            </span>
          </div>

          <RivalBoardCanvas
            rivalState={rivalState}
            imageUrl={currentImageUrl}
            keepAspectRatio={keepAspectRatio}
            clampedFrame={clampedFrame}
          />

          <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums text-[11px]">
            <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Score</div>
              <div className="font-bold text-[#111113] dark:text-white">
                {rivalState.score}
              </div>
            </div>
            <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Blasts</div>
              <div className="font-bold text-amber-600 dark:text-amber-400">
                {rivalState.blasts}
              </div>
            </div>
            <div className="rounded-lg bg-[#F7F7F5] dark:bg-white/[0.04] py-1.5">
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Series</div>
              <div className="font-bold text-[#111113] dark:text-white">
                {raceScores.player}–{raceScores.rival}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {RIVAL_DIFFICULTY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSetRivalDifficulty(opt.id)}
                className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  rivalDifficulty === opt.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-[#EEEEEC] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:bg-violet-500/15'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Active & Next Pieces + Blast Button */}
      <section className="fv-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-around gap-3">
          <ShapePreviewCanvas
            shapeId={gameState.activeShapeId}
            colorIndex={gameState.colorIndex}
            label="Active Block"
          />
          <ShapePreviewCanvas
            shapeId={gameState.nextShapeId}
            colorIndex={gameState.colorIndex}
            label="Next Up"
          />
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[var(--fv-border)]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6]">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              Super Frenzy
            </span>
            <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
              {gameState.frenzyProgress} / {FRENZY_SCORE_STEP}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#EEEEEC] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-[width] duration-200"
              style={{ width: `${frenzyPct}%` }}
            />
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Every 1,000 pts grants +1 Blast and +5s.
          </p>
        </div>

        <button
          type="button"
          data-testid="pb-blast-btn"
          disabled={gameState.phase !== 'PLAYING' || gameState.blasts <= 0}
          onClick={onTriggerBlast}
          className="w-full h-10 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#111113] font-semibold text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Bomb className="w-4 h-4" />
          <span>Blast Random Row / Col ({gameState.blasts})</span>
        </button>
      </section>

      {/* Royalty-Free Arcade Soundtrack */}
      <section data-testid="pb-music-card" className="fv-surface rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6]">
              <Music className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Arcade Soundtrack</span>
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {currentTrack.licenseLabel} · {currentTrack.bpm} BPM
            </p>
          </div>
          {gameState.phase !== 'PLAYING' ? (
            <button
              type="button"
              data-testid="pb-music-preview-btn"
              onClick={onToggleMusicPreview}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                isMusicActive
                  ? 'border-blue-500/50 bg-blue-600 text-white'
                  : 'border-[var(--fv-border)] hover:border-blue-500/50 text-[#111113] dark:text-zinc-200'
              }`}
            >
              {isMusicActive ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span>Preview</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 font-semibold">
              {isMusicActive ? 'Playing' : 'Paused'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {PIXEL_BLAST_MUSIC_TRACKS.map((track) => {
            const selected = track.id === musicPrefs.trackId;
            return (
              <button
                key={track.id}
                type="button"
                data-testid={`pb-track-${track.id}`}
                onClick={() => onSelectMusicTrack(track.id)}
                className={`px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer border ${
                  selected
                    ? 'border-blue-500 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                    : 'border-[var(--fv-border)] bg-transparent text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                }`}
              >
                <span className="block text-[11px] font-semibold truncate">{track.title}</span>
                <span className="block text-[10px] font-mono opacity-75">{track.bpm} BPM</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 pt-0.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
            Vol
          </span>
          <input
            type="range"
            aria-label="Music volume"
            min={0}
            max={100}
            value={Math.round(musicPrefs.volume * 100)}
            onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
            className="flex-1 accent-blue-600 cursor-pointer h-1.5"
          />
          <span className="w-8 text-right font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
            {Math.round(musicPrefs.volume * 100)}%
          </span>
        </div>
      </section>
    </>
  );
};
