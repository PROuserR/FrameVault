/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure, deterministic-friendly AI rival engine for FrameVault's Pixel Blast.
 * Evaluates real legal placements on the rival's own board using the exact
 * same rules as the player so both race to reveal 100% of the image first.
 */

import {
  canPlaceShape,
  getBoardDims,
  getCompletedLines,
  getShapeById,
  type PixelBlastBoard,
  type PixelBlastGameState,
} from '@/utils/pixel-blast/pixelBlastLogic';

export type RivalDifficulty = 'easy' | 'medium' | 'hard';

export interface RivalDifficultyConfig {
  id: RivalDifficulty;
  label: string;
  subtitle: string;
  moveIntervalMs: number;
  mistakeChance: number;
  strategicBlastThreshold: number; // reveal % (0..1) where AI may spend a Blast to sprint finish
}

export const RIVAL_DIFFICULTY_OPTIONS: ReadonlyArray<RivalDifficultyConfig> = [
  {
    id: 'easy',
    label: 'Easy',
    subtitle: 'Relaxed pace',
    moveIntervalMs: 1650,
    mistakeChance: 0.48,
    strategicBlastThreshold: 0.96,
  },
  {
    id: 'medium',
    label: 'Medium',
    subtitle: 'Balanced race',
    moveIntervalMs: 920,
    mistakeChance: 0.16,
    strategicBlastThreshold: 0.72,
  },
  {
    id: 'hard',
    label: 'Hard',
    subtitle: 'Fast strategist',
    moveIntervalMs: 500,
    mistakeChance: 0,
    strategicBlastThreshold: 0.35,
  },
];

export function getRivalDifficultyConfig(difficulty: RivalDifficulty): RivalDifficultyConfig {
  return (
    RIVAL_DIFFICULTY_OPTIONS.find((opt) => opt.id === difficulty) ||
    RIVAL_DIFFICULTY_OPTIONS[1]
  );
}

export type RivalMoveDecision =
  | { action: 'place'; row: number; col: number }
  | { action: 'blast' }
  | { action: 'none' };

function countFilledInLine(
  board: PixelBlastBoard,
  index: number,
  axis: 'row' | 'col',
  rows: number,
  cols: number
): number {
  let filled = 0;
  if (axis === 'row') {
    for (let c = 0; c < cols; c += 1) {
      if (board[index][c] !== 0) filled += 1;
    }
  } else {
    for (let r = 0; r < rows; r += 1) {
      if (board[r][index] !== 0) filled += 1;
    }
  }
  return filled;
}

export function scoreRivalPlacement(
  board: PixelBlastBoard,
  shapeId: number,
  row: number,
  col: number,
  difficulty: RivalDifficulty
): number {
  const { rows, cols } = getBoardDims(board);
  const shape = getShapeById(shapeId);

  // Clone and apply placement
  const sim = board.map((r) => [...r]) as PixelBlastBoard;
  for (const [dr, dc] of shape.cells) {
    sim[row + dr][col + dc] = 1;
  }

  const completed = getCompletedLines(sim);
  const doubleBlast = completed.rows.length > 0 && completed.cols.length > 0;
  const lineCount = completed.rows.length + completed.cols.length;

  let score = 0;
  if (doubleBlast) {
    score += 1200 + (lineCount - 2) * 350;
  } else if (lineCount > 0) {
    score += lineCount * 420;
  }

  // Reward advancing nearly complete rows & columns toward completion
  const touchedRows = new Set<number>();
  const touchedCols = new Set<number>();
  for (const [dr, dc] of shape.cells) {
    touchedRows.add(row + dr);
    touchedCols.add(col + dc);
  }

  const densityWeight = difficulty === 'hard' ? 28 : difficulty === 'medium' ? 16 : 6;
  for (const r of touchedRows) {
    const ratio = countFilledInLine(sim, r, 'row', rows, cols) / cols;
    score += ratio * ratio * densityWeight;
  }
  for (const c of touchedCols) {
    const ratio = countFilledInLine(sim, c, 'col', rows, cols) / rows;
    score += ratio * ratio * densityWeight;
  }

  // Mild edge-packing bonus on Medium/Hard to avoid scattering tiny holes
  if (difficulty !== 'easy') {
    let neighborHits = 0;
    for (const [dr, dc] of shape.cells) {
      const r = row + dr;
      const c = col + dc;
      if (r === 0 || r === rows - 1) neighborHits += 0.6;
      if (c === 0 || c === cols - 1) neighborHits += 0.6;
      if (r > 0 && board[r - 1][c] !== 0) neighborHits += 0.8;
      if (r < rows - 1 && board[r + 1][c] !== 0) neighborHits += 0.8;
      if (c > 0 && board[r][c - 1] !== 0) neighborHits += 0.8;
      if (c < cols - 1 && board[r][c + 1] !== 0) neighborHits += 0.8;
    }
    score += neighborHits * (difficulty === 'hard' ? 3.2 : 1.6);
  }

  return score;
}

export function chooseRivalMove(
  state: PixelBlastGameState,
  difficulty: RivalDifficulty,
  rng: () => number = Math.random
): RivalMoveDecision {
  if (state.phase !== 'PLAYING') return { action: 'none' };

  const cfg = getRivalDifficultyConfig(difficulty);
  const { rows, cols } = getBoardDims(state.board);
  const candidates: Array<{ row: number; col: number }> = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (canPlaceShape(state.board, state.activeShapeId, r, c)) {
        candidates.push({ row: r, col: c });
      }
    }
  }

  // If stuck, spend a Blast power-up if available
  if (candidates.length === 0) {
    return state.blasts > 0 ? { action: 'blast' } : { action: 'none' };
  }

  // Calculate current reveal ratio so Medium/Hard can strategically Blast to finish strong
  const totalCells = rows * cols;
  let revealedCells = 0;
  let hiddenCells = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const v = state.board[r][c];
      if (v === -1) revealedCells += 1;
      else if (v === 0) hiddenCells += 1;
    }
  }
  const revealRatio = totalCells > 0 ? revealedCells / totalCells : 0;

  if (
    state.blasts > 0 &&
    hiddenCells > 0 &&
    revealRatio >= cfg.strategicBlastThreshold &&
    rng() < (difficulty === 'hard' ? 0.55 : difficulty === 'medium' ? 0.35 : 0.15)
  ) {
    return { action: 'blast' };
  }

  // Easy/Medium occasional casual pick
  if (rng() < cfg.mistakeChance) {
    const pick = candidates[Math.floor(rng() * candidates.length) % candidates.length];
    return { action: 'place', row: pick.row, col: pick.col };
  }

  // Sample deterministically across evenly spaced indices if candidate pool is huge
  const maxEval = difficulty === 'hard' ? 180 : 110;
  let pool = candidates;
  if (candidates.length > maxEval) {
    const step = candidates.length / maxEval;
    pool = [];
    for (let i = 0; i < maxEval; i += 1) {
      pool.push(candidates[Math.floor(i * step)]);
    }
  }

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestMoves: Array<{ row: number; col: number }> = [];

  for (const move of pool) {
    const val = scoreRivalPlacement(
      state.board,
      state.activeShapeId,
      move.row,
      move.col,
      difficulty
    );
    if (val > bestScore + 0.001) {
      bestScore = val;
      bestMoves = [move];
    } else if (Math.abs(val - bestScore) <= 0.001) {
      bestMoves.push(move);
    }
  }

  const chosen = bestMoves[Math.floor(rng() * bestMoves.length) % bestMoves.length];
  return chosen ? { action: 'place', row: chosen.row, col: chosen.col } : { action: 'none' };
}

export function formatRaceClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
