/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure, deterministic-friendly AI rival engine for FrameVault's Pixel Blast.
 * Evaluates real legal placements on the rival's own board using the exact
 * same rules as the player so both race to reveal 100% of the image first.
 *
 * Strategy:
 * - Zero-allocation flat-board simulation evaluates 100% of legal placements.
 * - Preserves board mobility for hard-to-fit shapes (2×2 square & corners)
 *   and avoids creating isolated 1×1 empty pockets.
 * - Prioritizes line clears, double blasts, and Super Frenzy (+1 Blast) triggers.
 * - Uses 2-ply lookahead on Medium/Hard with the known upcoming piece (`nextShapeId`).
 * - Conserves Blast power-ups as survival lifelines until stuck or guaranteed finish.
 */

import {
  FRENZY_SCORE_STEP,
  DOUBLE_BLAST_SCORE,
  PIXEL_BLAST_SHAPES,
  SINGLE_LINE_SCORE,
  getBoardDims,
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
    mistakeChance: 0.42,
    strategicBlastThreshold: 0.97,
  },
  {
    id: 'medium',
    label: 'Medium',
    subtitle: 'Balanced race',
    moveIntervalMs: 920,
    mistakeChance: 0.12,
    strategicBlastThreshold: 0.94,
  },
  {
    id: 'hard',
    label: 'Hard',
    subtitle: 'Fast strategist',
    moveIntervalMs: 500,
    mistakeChance: 0,
    strategicBlastThreshold: 0.9,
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

// Hardest shapes to fit on a fragmented board receive stronger survival weights.
// Indices match PIXEL_BLAST_SHAPES: 0=2x2, 1=DomH, 2=DomV, 3-6=Corners, 7=1x1.
const SHAPE_SURVIVAL_WEIGHTS: ReadonlyArray<number> = [
  42, // 0: Square 2×2 (hardest)
  14, // 1: Domino H
  14, // 2: Domino V
  24, // 3: Corner TL
  24, // 4: Corner TR
  24, // 5: Corner BL
  24, // 6: Corner BR
  4,  // 7: Single 1×1
];

const SHAPE_CELL_OFFSETS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> =
  PIXEL_BLAST_SHAPES.map((s) => s.cells);

interface FlatBoard {
  rows: number;
  cols: number;
  cells: Int8Array; // 0 hidden, 1 placed, -1 revealed
}

function toFlatBoard(board: PixelBlastBoard): FlatBoard {
  const { rows, cols } = getBoardDims(board);
  const cells = new Int8Array(rows * cols);
  for (let r = 0; r < rows; r += 1) {
    const src = board[r];
    const base = r * cols;
    for (let c = 0; c < cols; c += 1) {
      cells[base + c] = src[c];
    }
  }
  return { rows, cols, cells };
}

function cloneFlatBoard(fb: FlatBoard): FlatBoard {
  return { rows: fb.rows, cols: fb.cols, cells: new Int8Array(fb.cells) };
}

function canPlaceFlat(fb: FlatBoard, shapeId: number, row: number, col: number): boolean {
  const { rows, cols, cells } = fb;
  const offsets = SHAPE_CELL_OFFSETS[shapeId] || SHAPE_CELL_OFFSETS[7];
  for (let i = 0; i < offsets.length; i += 1) {
    const r = row + offsets[i][0];
    const c = col + offsets[i][1];
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (cells[r * cols + c] !== 0) return false;
  }
  return true;
}

function findAnyValidFlat(fb: FlatBoard, shapeId: number): boolean {
  const { rows, cols } = fb;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (canPlaceFlat(fb, shapeId, r, c)) return true;
    }
  }
  return false;
}

/** Count valid placements for a shape, stopping early once `cap` is reached. */
function countPlacementsCapped(fb: FlatBoard, shapeId: number, cap: number): number {
  const { rows, cols, cells } = fb;
  const shape = PIXEL_BLAST_SHAPES[shapeId] || PIXEL_BLAST_SHAPES[7];
  const maxR = rows - shape.rows;
  const maxC = cols - shape.cols;
  if (maxR < 0 || maxC < 0) return 0;

  let count = 0;
  // Fast specialized loops avoid offset-array indirection in the hottest loop
  switch (shapeId) {
    case 0: // 2x2 square
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c] === 0 && cells[b + c + 1] === 0 && cells[b1 + c] === 0 && cells[b1 + c + 1] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 1: // Domino H
      for (let r = 0; r < rows; r += 1) {
        const b = r * cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c] === 0 && cells[b + c + 1] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 2: // Domino V
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c < cols; c += 1) {
          if (cells[b + c] === 0 && cells[b1 + c] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 3: // Corner TL (0,0),(0,1),(1,0)
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c] === 0 && cells[b + c + 1] === 0 && cells[b1 + c] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 4: // Corner TR (0,0),(0,1),(1,1)
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c] === 0 && cells[b + c + 1] === 0 && cells[b1 + c + 1] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 5: // Corner BL (0,0),(1,0),(1,1)
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c] === 0 && cells[b1 + c] === 0 && cells[b1 + c + 1] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    case 6: // Corner BR (0,1),(1,0),(1,1)
      for (let r = 0; r <= maxR; r += 1) {
        const b = r * cols;
        const b1 = b + cols;
        for (let c = 0; c <= maxC; c += 1) {
          if (cells[b + c + 1] === 0 && cells[b1 + c] === 0 && cells[b1 + c + 1] === 0) {
            if (++count >= cap) return count;
          }
        }
      }
      return count;
    default: // Single 1x1
      for (let i = 0; i < cells.length; i += 1) {
        if (cells[i] === 0) {
          if (++count >= cap) return count;
        }
      }
      return count;
  }
}

interface SimResult {
  clearedRows: number[];
  clearedCols: number[];
  scoreDelta: number;
  clearedPlaced: number;
  clearedHidden: number;
  fullyRevealed: boolean;
}

/**
 * Applies `shapeId` at `(row, col)` onto a scratch flat board (copy of `base`),
 * resolves completed rows/cols into `-1`, and returns rich delta metrics.
 */
function simulateFlatPlacement(
  base: FlatBoard,
  out: Int8Array,
  shapeId: number,
  row: number,
  col: number
): SimResult {
  const { rows, cols, cells } = base;
  out.set(cells);

  const offsets = SHAPE_CELL_OFFSETS[shapeId] || SHAPE_CELL_OFFSETS[7];
  for (let i = 0; i < offsets.length; i += 1) {
    out[(row + offsets[i][0]) * cols + (col + offsets[i][1])] = 1;
  }

  const clearedRows: number[] = [];
  const clearedCols: number[] = [];

  for (let r = 0; r < rows; r += 1) {
    let hasPlaced = false;
    let allFilled = true;
    const baseIdx = r * cols;
    for (let c = 0; c < cols; c += 1) {
      const v = out[baseIdx + c];
      if (v === 0) {
        allFilled = false;
        break;
      }
      if (v === 1) hasPlaced = true;
    }
    if (allFilled && hasPlaced) clearedRows.push(r);
  }

  for (let c = 0; c < cols; c += 1) {
    let hasPlaced = false;
    let allFilled = true;
    for (let r = 0; r < rows; r += 1) {
      const v = out[r * cols + c];
      if (v === 0) {
        allFilled = false;
        break;
      }
      if (v === 1) hasPlaced = true;
    }
    if (allFilled && hasPlaced) clearedCols.push(c);
  }

  let clearedPlaced = 0;
  let clearedHidden = 0;

  for (let i = 0; i < clearedRows.length; i += 1) {
    const baseIdx = clearedRows[i] * cols;
    for (let c = 0; c < cols; c += 1) {
      const prev = base.cells[baseIdx + c];
      if (prev === 1) clearedPlaced += 1;
      else if (prev === 0) clearedHidden += 1;
      out[baseIdx + c] = -1;
    }
  }

  for (let i = 0; i < clearedCols.length; i += 1) {
    const colIdx = clearedCols[i];
    for (let r = 0; r < rows; r += 1) {
      const idx = r * cols + colIdx;
      if (out[idx] !== -1) {
        const prev = base.cells[idx];
        if (prev === 1) clearedPlaced += 1;
        else if (prev === 0) clearedHidden += 1;
        out[idx] = -1;
      }
    }
  }

  // Note: newly placed cells that got cleared immediately also count as cleared hidden
  const totalCleared = clearedRows.length + clearedCols.length;
  let scoreDelta = 0;
  if (clearedRows.length > 0 && clearedCols.length > 0) {
    scoreDelta = DOUBLE_BLAST_SCORE + Math.max(0, totalCleared - 2) * SINGLE_LINE_SCORE;
  } else if (totalCleared > 0) {
    scoreDelta = totalCleared * SINGLE_LINE_SCORE;
  }

  let fullyRevealed = true;
  for (let i = 0; i < out.length; i += 1) {
    if (out[i] !== -1) {
      fullyRevealed = false;
      break;
    }
  }

  return {
    clearedRows,
    clearedCols,
    scoreDelta,
    clearedPlaced,
    clearedHidden,
    fullyRevealed,
  };
}

interface BoardMetrics {
  hiddenCount: number;
  placedCount: number;
  isolatedHoles: number;
  deadEndHoles: number;
  nearCompleteBonus: number;
  mobilityScore: number;
  missingHardShapes: number;
  nextShapeFits: number;
  nextShapeLegal: boolean;
}

interface EvalScratch {
  rowFilled: Uint16Array;
  rowHasZero: Uint8Array;
  colFilled: Uint16Array;
  colHasZero: Uint8Array;
}

function createEvalScratch(rows: number, cols: number): EvalScratch {
  return {
    rowFilled: new Uint16Array(rows),
    rowHasZero: new Uint8Array(rows),
    colFilled: new Uint16Array(cols),
    colHasZero: new Uint8Array(cols),
  };
}

function evaluateBoardMetrics(
  fb: FlatBoard,
  nextShapeId: number | null,
  difficulty: RivalDifficulty,
  scratch?: EvalScratch
): BoardMetrics {
  const { rows, cols, cells } = fb;
  let hiddenCount = 0;
  let placedCount = 0;
  let isolatedHoles = 0;
  let deadEndHoles = 0;

  const s = scratch || createEvalScratch(rows, cols);
  const { rowFilled, rowHasZero, colFilled, colHasZero } = s;
  rowFilled.fill(0);
  rowHasZero.fill(0);
  colFilled.fill(0);
  colHasZero.fill(0);

  for (let r = 0; r < rows; r += 1) {
    const base = r * cols;
    for (let c = 0; c < cols; c += 1) {
      const v = cells[base + c];
      if (v === 0) {
        hiddenCount += 1;
        rowHasZero[r] = 1;
        colHasZero[c] = 1;

        // Count orthogonal open (`0`) neighbors: 0 means only a 1×1 piece can fill it directly
        let openN = 0;
        if (r > 0 && cells[base - cols + c] === 0) openN += 1;
        if (r < rows - 1 && cells[base + cols + c] === 0) openN += 1;
        if (c > 0 && cells[base + c - 1] === 0) openN += 1;
        if (c < cols - 1 && cells[base + c + 1] === 0) openN += 1;

        if (openN === 0) isolatedHoles += 1;
        else if (openN === 1) deadEndHoles += 1;
      } else {
        if (v === 1) placedCount += 1;
        rowFilled[r] += 1;
        colFilled[c] += 1;
      }
    }
  }

  // Reward boards with rows/cols poised to clear (leaving only 1–3 zeros)
  let nearCompleteBonus = 0;
  for (let r = 0; r < rows; r += 1) {
    if (!rowHasZero[r]) continue;
    const missing = cols - rowFilled[r];
    if (missing === 1) nearCompleteBonus += 34;
    else if (missing === 2) nearCompleteBonus += 16;
    else if (missing === 3) nearCompleteBonus += 6;
    else {
      const ratio = rowFilled[r] / cols;
      nearCompleteBonus += ratio * ratio * 8;
    }
  }
  for (let c = 0; c < cols; c += 1) {
    if (!colHasZero[c]) continue;
    const missing = rows - colFilled[c];
    if (missing === 1) nearCompleteBonus += 34;
    else if (missing === 2) nearCompleteBonus += 16;
    else if (missing === 3) nearCompleteBonus += 6;
    else {
      const ratio = colFilled[c] / rows;
      nearCompleteBonus += ratio * ratio * 8;
    }
  }

  // Evaluate shape mobility across the 8 shapes (capped per shape for speed)
  const cap = difficulty === 'hard' ? 8 : difficulty === 'medium' ? 5 : 3;
  let mobilityScore = 0;
  let missingHardShapes = 0;
  let nextShapeFits = 0;

  for (let shapeId = 0; shapeId < PIXEL_BLAST_SHAPES.length; shapeId += 1) {
    const fits = countPlacementsCapped(fb, shapeId, cap);
    const weight = SHAPE_SURVIVAL_WEIGHTS[shapeId];
    if (shapeId === nextShapeId) {
      nextShapeFits = fits;
    }
    if (fits === 0) {
      missingHardShapes += 1;
      // Heavy survival penalty when a shape can no longer be placed at all
      mobilityScore -= weight * (shapeId === 0 ? 11 : shapeId >= 3 && shapeId <= 6 ? 6.5 : 4.5);
    } else {
      // Diminishing returns reward keeping multiple safe landing zones open
      mobilityScore += Math.sqrt(fits) * weight * 0.55;
    }
  }

  const nextShapeLegal = nextShapeId === null ? true : nextShapeFits > 0;
  return {
    hiddenCount,
    placedCount,
    isolatedHoles,
    deadEndHoles,
    nearCompleteBonus,
    mobilityScore,
    missingHardShapes,
    nextShapeFits,
    nextShapeLegal,
  };
}

function evaluateCandidateScore(
  base: FlatBoard,
  simBoard: FlatBoard,
  sim: SimResult,
  shapeId: number,
  row: number,
  col: number,
  nextShapeId: number | null,
  frenzyProgress: number,
  blasts: number,
  difficulty: RivalDifficulty,
  evalScratch?: EvalScratch
): { score: number; nextShapeLegal: boolean } {
  // Instant level clear wins the race immediately
  if (sim.fullyRevealed) {
    return { score: 1_000_000, nextShapeLegal: true };
  }

  const lineCount = sim.clearedRows.length + sim.clearedCols.length;
  const doubleBlast = sim.clearedRows.length > 0 && sim.clearedCols.length > 0;

  let score = 0;

  // Immediate line clears & double blast (double blast is 500 pts = half a free Blast!)
  if (doubleBlast) {
    score += 1800 + (lineCount - 2) * 500;
  } else if (lineCount > 0) {
    score += lineCount * 560;
  }

  // Reward clearing stuck placed blocks (frees 2×2 space) and hidden cells (race progress)
  score += sim.clearedPlaced * (difficulty === 'hard' ? 22 : 14);
  score += sim.clearedHidden * (difficulty === 'hard' ? 10 : 6);

  // Super Frenzy (+1 Blast!) is worth gold for survival
  const triggersFrenzy = frenzyProgress + sim.scoreDelta >= FRENZY_SCORE_STEP;
  if (triggersFrenzy) {
    score += blasts <= 1 ? 1400 : 750;
  } else if (sim.scoreDelta > 0) {
    // Incremental value toward next Blast
    score += sim.scoreDelta * (blasts <= 1 ? 0.5 : 0.25);
  }

  // Post-placement board health
  const metrics = evaluateBoardMetrics(simBoard, nextShapeId, difficulty, evalScratch);

  // Severe penalty for killing the upcoming known piece (`nextShapeId`)
  if (!metrics.nextShapeLegal) {
    score -= blasts > 0 ? 1800 : 50_000;
  } else if (nextShapeId !== null && difficulty !== 'easy') {
    score += Math.min(metrics.nextShapeFits, 6) * (difficulty === 'hard' ? 18 : 10);
  }

  // Anti-hole & anti-fragmentation penalties (keeping open zones playable for 2×2 and corners)
  const holePenalty = difficulty === 'hard' ? 38 : difficulty === 'medium' ? 22 : 8;
  const deadEndPenalty = difficulty === 'hard' ? 11 : difficulty === 'medium' ? 6 : 2;
  score -= metrics.isolatedHoles * holePenalty;
  score -= metrics.deadEndHoles * deadEndPenalty;

  // Lower placed-block clutter keeps the board open longer
  const clutterPenalty = difficulty === 'hard' ? 9 : difficulty === 'medium' ? 5 : 2;
  score -= metrics.placedCount * clutterPenalty;

  // Reward near-complete rows & columns so pieces converge instead of scattering
  const nearScale = difficulty === 'hard' ? 1.45 : difficulty === 'medium' ? 1.0 : 0.45;
  score += metrics.nearCompleteBonus * nearScale;

  // Preserve shape mobility across all 8 shapes (especially 2×2 square & corners)
  const mobilityScale = difficulty === 'hard' ? 1.25 : difficulty === 'medium' ? 0.8 : 0.3;
  score += metrics.mobilityScore * mobilityScale;

  // Mild packing bonus against existing walls/filled cells to keep unrevealed space contiguous
  if (difficulty !== 'easy') {
    const offsets = SHAPE_CELL_OFFSETS[shapeId] || SHAPE_CELL_OFFSETS[7];
    let touchScore = 0;
    const { rows, cols, cells } = base;
    for (let i = 0; i < offsets.length; i += 1) {
      const r = row + offsets[i][0];
      const c = col + offsets[i][1];
      if (r === 0 || r === rows - 1) touchScore += 0.7;
      if (c === 0 || c === cols - 1) touchScore += 0.7;
      if (r > 0) touchScore += cells[(r - 1) * cols + c] === 1 ? 1.0 : cells[(r - 1) * cols + c] === -1 ? 0.8 : 0;
      if (r < rows - 1) touchScore += cells[(r + 1) * cols + c] === 1 ? 1.0 : cells[(r + 1) * cols + c] === -1 ? 0.8 : 0;
      if (c > 0) touchScore += cells[r * cols + (c - 1)] === 1 ? 1.0 : cells[r * cols + (c - 1)] === -1 ? 0.8 : 0;
      if (c < cols - 1) touchScore += cells[r * cols + (c + 1)] === 1 ? 1.0 : cells[r * cols + (c + 1)] === -1 ? 0.8 : 0;
    }
    score += touchScore * (difficulty === 'hard' ? 3.5 : 2.0);
  }

  return { score, nextShapeLegal: metrics.nextShapeLegal };
}

/**
 * Scores a single legal placement `(row, col)` of `shapeId` on `board`.
 * Kept public for unit testing and backwards compatibility.
 */
export function scoreRivalPlacement(
  board: PixelBlastBoard,
  shapeId: number,
  row: number,
  col: number,
  difficulty: RivalDifficulty
): number {
  const base = toFlatBoard(board);
  const simBoard: FlatBoard = {
    rows: base.rows,
    cols: base.cols,
    cells: new Int8Array(base.cells.length),
  };
  const sim = simulateFlatPlacement(base, simBoard.cells, shapeId, row, col);
  return evaluateCandidateScore(
    base,
    simBoard,
    sim,
    shapeId,
    row,
    col,
    null,
    0,
    1,
    difficulty
  ).score;
}

function countOpenLines(fb: FlatBoard): { openRows: number; openCols: number } {
  const { rows, cols, cells } = fb;
  let openRows = 0;
  let openCols = 0;
  for (let r = 0; r < rows; r += 1) {
    const base = r * cols;
    for (let c = 0; c < cols; c += 1) {
      if (cells[base + c] !== -1) {
        openRows += 1;
        break;
      }
    }
  }
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      if (cells[r * cols + c] !== -1) {
        openCols += 1;
        break;
      }
    }
  }
  return { openRows, openCols };
}

function isTacticalAnchor(fb: FlatBoard, shapeId: number, row: number, col: number): boolean {
  const { rows, cols, cells } = fb;
  const offsets = SHAPE_CELL_OFFSETS[shapeId] || SHAPE_CELL_OFFSETS[7];
  for (let i = 0; i < offsets.length; i += 1) {
    const r = row + offsets[i][0];
    const c = col + offsets[i][1];
    if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) return true;
    if (r > 0 && cells[(r - 1) * cols + c] !== 0) return true;
    if (r < rows - 1 && cells[(r + 1) * cols + c] !== 0) return true;
    if (c > 0 && cells[r * cols + (c - 1)] !== 0) return true;
    if (c < cols - 1 && cells[r * cols + (c + 1)] !== 0) return true;
  }
  return false;
}

function bestSecondPlyScore(
  afterFirst: FlatBoard,
  nextShapeId: number,
  frenzyAfterFirst: number,
  blastsAfterFirst: number,
  difficulty: RivalDifficulty,
  scratchCells: Int8Array,
  evalScratch: EvalScratch
): number {
  const { rows, cols } = afterFirst;
  const simBoard: FlatBoard = { rows, cols, cells: scratchCells };

  const shape = PIXEL_BLAST_SHAPES[nextShapeId] || PIXEL_BLAST_SHAPES[7];
  const maxR = rows - shape.rows;
  const maxC = cols - shape.cols;

  const tactical: Array<{ row: number; col: number }> = [];
  const interior: Array<{ row: number; col: number }> = [];
  for (let r = 0; r <= maxR; r += 1) {
    for (let c = 0; c <= maxC; c += 1) {
      if (!canPlaceFlat(afterFirst, nextShapeId, r, c)) continue;
      if (isTacticalAnchor(afterFirst, nextShapeId, r, c)) {
        tactical.push({ row: r, col: c });
      } else {
        interior.push({ row: r, col: c });
      }
    }
  }

  const legalCount = tactical.length + interior.length;
  if (legalCount === 0) {
    return blastsAfterFirst > 0 ? -1800 : -50_000;
  }

  // On wide-open boards, keep all edge/adjacent placements plus a small interior sample
  const maxPly2 = difficulty === 'hard' ? 72 : 40;
  let evalPool = tactical;
  if (tactical.length === 0) {
    evalPool = interior.slice(0, maxPly2);
  } else if (tactical.length > maxPly2) {
    // Evenly sample tactical anchors while checking tight boards completely
    const step = tactical.length / maxPly2;
    evalPool = [];
    for (let i = 0; i < maxPly2; i += 1) {
      evalPool.push(tactical[Math.floor(i * step)]);
    }
  }

  let best = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < evalPool.length; i += 1) {
    const move = evalPool[i];
    const sim = simulateFlatPlacement(afterFirst, scratchCells, nextShapeId, move.row, move.col);
    if (sim.fullyRevealed) {
      return 1_000_000;
    }
    const { score } = evaluateCandidateScore(
      afterFirst,
      simBoard,
      sim,
      nextShapeId,
      move.row,
      move.col,
      null,
      frenzyAfterFirst,
      blastsAfterFirst,
      difficulty,
      evalScratch
    );
    if (score > best) best = score;
  }

  return best;
}

export function chooseRivalMove(
  state: PixelBlastGameState,
  difficulty: RivalDifficulty,
  rng: () => number = Math.random
): RivalMoveDecision {
  if (state.phase !== 'PLAYING') return { action: 'none' };

  const cfg = getRivalDifficultyConfig(difficulty);
  const base = toFlatBoard(state.board);
  const { rows, cols, cells } = base;

  const candidates: Array<{ row: number; col: number }> = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (canPlaceFlat(base, state.activeShapeId, r, c)) {
        candidates.push({ row: r, col: c });
      }
    }
  }

  // If stuck, spend a Blast power-up if available (otherwise GAME_OVER)
  if (candidates.length === 0) {
    return state.blasts > 0 ? { action: 'blast' } : { action: 'none' };
  }

  // Compute reveal ratio & open lines so AI only spends Blasts strategically near the end
  // (conserving them as survival lifelines instead of wasting them at 35% reveal!).
  const totalCells = rows * cols;
  let revealedCells = 0;
  let hiddenCells = 0;
  for (let i = 0; i < totalCells; i += 1) {
    if (cells[i] === -1) revealedCells += 1;
    else if (cells[i] === 0) hiddenCells += 1;
  }
  const revealRatio = totalCells > 0 ? revealedCells / totalCells : 0;

  if (state.blasts > 0 && hiddenCells > 0 && difficulty !== 'easy') {
    const { openRows, openCols } = countOpenLines(base);
    // Guaranteed single-blast finish: only 1 open row & 1 open col left
    if (openRows === 1 && openCols === 1) {
      return { action: 'blast' };
    }
    // Near-finish sprint when we have surplus Blasts AND almost the whole image is revealed
    if (
      state.blasts >= 2 &&
      revealRatio >= cfg.strategicBlastThreshold &&
      Math.min(openRows, openCols) <= state.blasts &&
      !findAnyValidFlat(base, state.nextShapeId)
    ) {
      return { action: 'blast' };
    }
  }

  // Evaluate EVERY legal placement (no candidate dropping that misses line clears!)
  const scratch1 = new Int8Array(totalCells);
  const scratch2 = new Int8Array(totalCells);
  const evalScratch = createEvalScratch(rows, cols);
  const simBoard1: FlatBoard = { rows, cols, cells: scratch1 };

  interface ScoredCandidate {
    row: number;
    col: number;
    score1: number;
    nextShapeLegal: boolean;
    frenzyAfter: number;
    blastsAfter: number;
    fullyRevealed: boolean;
  }

  const scored: ScoredCandidate[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const move = candidates[i];
    const sim = simulateFlatPlacement(base, scratch1, state.activeShapeId, move.row, move.col);
    if (sim.fullyRevealed) {
      // Immediate win — no need to search further
      return { action: 'place', row: move.row, col: move.col };
    }
    const triggersFrenzy = state.frenzyProgress + sim.scoreDelta >= FRENZY_SCORE_STEP;
    const frenzyAfter = (state.frenzyProgress + sim.scoreDelta) % FRENZY_SCORE_STEP;
    const blastsAfter = state.blasts + (triggersFrenzy ? 1 : 0);

    const { score: score1, nextShapeLegal } = evaluateCandidateScore(
      base,
      simBoard1,
      sim,
      state.activeShapeId,
      move.row,
      move.col,
      state.nextShapeId,
      state.frenzyProgress,
      state.blasts,
      difficulty,
      evalScratch
    );
    scored.push({
      row: move.row,
      col: move.col,
      score1,
      nextShapeLegal,
      frenzyAfter,
      blastsAfter,
      fullyRevealed: false,
    });
  }

  scored.sort((a, b) => b.score1 - a.score1);

  // Easy & Medium occasional imperfect picks — avoid instant suicidal moves when safe moves exist
  if (cfg.mistakeChance > 0 && rng() < cfg.mistakeChance) {
    const safePool = scored.filter((m) => m.nextShapeLegal);
    const pool = safePool.length > 0 ? safePool : scored;
    const limit =
      difficulty === 'medium'
        ? Math.min(pool.length, 4)
        : Math.max(1, Math.min(pool.length, Math.ceil(pool.length * 0.45)));
    const pick = pool[Math.floor(rng() * limit) % limit];
    return { action: 'place', row: pick.row, col: pick.col };
  }

  // Easy uses fast 1-ply scoring; Medium checks top 4 with 2-ply; Hard checks top 8 with 2-ply
  const lookaheadWidth = difficulty === 'hard' ? 8 : difficulty === 'medium' ? 4 : 0;
  if (lookaheadWidth === 0 || scored.length === 1) {
    const topScore = scored[0].score1;
    const ties = scored.filter((s) => Math.abs(s.score1 - topScore) <= 0.001);
    const chosen = ties[Math.floor(rng() * ties.length) % ties.length];
    return { action: 'place', row: chosen.row, col: chosen.col };
  }

  // Include top-K candidates in 2-ply lookahead
  const k = Math.min(lookaheadWidth, scored.length);
  const afterFirst = cloneFlatBoard(base);
  let bestTotal = Number.NEGATIVE_INFINITY;
  let bestMoves: Array<{ row: number; col: number }> = [];
  const ply2Weight = difficulty === 'hard' ? 0.85 : 0.65;

  for (let i = 0; i < k; i += 1) {
    const cand = scored[i];
    simulateFlatPlacement(base, afterFirst.cells, state.activeShapeId, cand.row, cand.col);

    const ply2 = bestSecondPlyScore(
      afterFirst,
      state.nextShapeId,
      cand.frenzyAfter,
      cand.blastsAfter,
      difficulty,
      scratch2,
      evalScratch
    );

    const total = cand.score1 + ply2 * ply2Weight;
    if (total > bestTotal + 0.001) {
      bestTotal = total;
      bestMoves = [{ row: cand.row, col: cand.col }];
    } else if (Math.abs(total - bestTotal) <= 0.001) {
      bestMoves.push({ row: cand.row, col: cand.col });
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
