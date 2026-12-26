/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure, framework-agnostic game engine for FrameVault's Pixel Blast clone,
 * inspired by https://github.com/PROuserR/Pixel-Blast (Ruby + Gosu 2D).
 *
 * Cell values match the original Ruby matrix_2d convention:
 *   0  -> hidden (covered by animated ASCII code rain)
 *   1  -> occupied by a placed vivid block
 *  -1  -> revealed (exposes the hidden image beneath)
 */

import { saveWorkspaceSettingToSqlite } from '@/utils/core/workspaceSqliteClient';
import { SQLITE_KV_KEYS } from '@/utils/core/workspacePersistenceLogic';

export type PixelBlastCell = 0 | 1 | -1;
export type PixelBlastBoard = PixelBlastCell[][];
export type PixelBlastGridSize = 12 | 16 | 20;
export type PixelBlastMode = 'timed' | 'relaxed';
export type PixelBlastPhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'LEVEL_CLEAR' | 'GAME_OVER';

export const PIXEL_BLAST_STORAGE_KEY = 'fv_pixel_blast_v1';

export const GRID_SIZE_OPTIONS: ReadonlyArray<{
  size: PixelBlastGridSize;
  label: string;
  subtitle: string;
}> = [
  { size: 12, label: '12×12', subtitle: 'Quick' },
  { size: 16, label: '16×16', subtitle: 'Classic' },
  { size: 20, label: '20×20', subtitle: 'Challenge' },
];

export const INITIAL_TIMER_SECONDS = 60;
export const INITIAL_BLASTS = 3;
export const PLACEMENT_TIME_BONUS = 2;
export const SINGLE_LINE_SCORE = 100;
export const SINGLE_LINE_TIME_BONUS = 5;
export const DOUBLE_BLAST_SCORE = 500;
export const DOUBLE_BLAST_TIME_BONUS = 12;
export const FRENZY_SCORE_STEP = 1000;
export const FRENZY_TIME_BONUS = 5;
export const LEVEL_CLEAR_BLAST_BONUS = 3;
export const LEVEL_CLEAR_TIME_BONUS = 20;

/**
 * Exact 8 block shapes from PROuserR/Pixel-Blast (`lib/graphics/draw.rb` & `lib/utils/helper.rb`).
 */
export interface PixelBlastShape {
  id: number;
  name: string;
  cells: ReadonlyArray<readonly [number, number]>; // [rowOffset, colOffset]
  rows: number;
  cols: number;
}

export const PIXEL_BLAST_SHAPES: ReadonlyArray<PixelBlastShape> = [
  { id: 0, name: 'Square 2×2', cells: [[0, 0], [0, 1], [1, 0], [1, 1]], rows: 2, cols: 2 },
  { id: 1, name: 'Domino H', cells: [[0, 0], [0, 1]], rows: 1, cols: 2 },
  { id: 2, name: 'Domino V', cells: [[0, 0], [1, 0]], rows: 2, cols: 1 },
  { id: 3, name: 'Corner TL', cells: [[0, 0], [0, 1], [1, 0]], rows: 2, cols: 2 },
  { id: 4, name: 'Corner TR', cells: [[0, 0], [0, 1], [1, 1]], rows: 2, cols: 2 },
  { id: 5, name: 'Corner BL', cells: [[0, 0], [1, 0], [1, 1]], rows: 2, cols: 2 },
  { id: 6, name: 'Corner BR', cells: [[0, 1], [1, 0], [1, 1]], rows: 2, cols: 2 },
  { id: 7, name: 'Single 1×1', cells: [[0, 0]], rows: 1, cols: 1 },
];

/** Vivid block palette echoing Gosu's `RandomGenerator.random_vivid_color`. */
export const VIVID_BLOCK_PALETTE: ReadonlyArray<{
  outer: string;
  inner: string;
  glow: string;
}> = [
  { outer: '#d9ff4d', inner: '#a3e635', glow: 'rgba(163, 230, 53, 0.45)' },
  { outer: '#38bdf8', inner: '#0ea5e9', glow: 'rgba(56, 189, 248, 0.45)' },
  { outer: '#fb7185', inner: '#f43f5e', glow: 'rgba(244, 63, 94, 0.45)' },
  { outer: '#fbbf24', inner: '#f59e0b', glow: 'rgba(245, 158, 11, 0.45)' },
  { outer: '#34d399', inner: '#10b981', glow: 'rgba(16, 185, 129, 0.45)' },
  { outer: '#c084fc', inner: '#a855f7', glow: 'rgba(168, 85, 247, 0.45)' },
  { outer: '#2dd4bf', inner: '#14b8a6', glow: 'rgba(20, 184, 166, 0.45)' },
  { outer: '#fb923c', inner: '#f97316', glow: 'rgba(249, 115, 22, 0.45)' },
];

/** Encouraging announcer callouts matching the original repo's `.wav` assets. */
export const ENCOURAGING_CALLOUTS: ReadonlyArray<string> = [
  'Amazing!',
  'Perfect!',
  'Great!',
  'Way to go!',
  "Blast 'em!",
  'Awesome!',
  'Go go go!',
];

export interface PixelBlastRecords {
  topScore: number;
  bestLevel: number;
  totalImagesRevealed: number;
  soundEnabled: boolean;
}

export const DEFAULT_PIXEL_BLAST_RECORDS: PixelBlastRecords = {
  topScore: 0,
  bestLevel: 1,
  totalImagesRevealed: 0,
  soundEnabled: true,
};

export interface PixelBlastStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface PixelBlastBoardGeometry {
  rows: number;
  cols: number;
  cellPx: number;
  canvasWidth: number;
  canvasHeight: number;
  aspectRatio: number;
  clamped: boolean;
  totalCells: number;
}

export interface PixelBlastBoardDimensions {
  rows: number;
  cols: number;
}

export interface PixelBlastGameState {
  phase: PixelBlastPhase;
  mode: PixelBlastMode;
  gridSize: PixelBlastGridSize;
  gridRows: number;
  gridCols: number;
  board: PixelBlastBoard;
  activeShapeId: number;
  nextShapeId: number;
  colorIndex: number;
  score: number;
  level: number;
  blasts: number;
  frenzyProgress: number; // 0..FRENZY_SCORE_STEP
  timeRemaining: number;
  imagesRevealedThisRun: number;
  lastCallout: string | null;
  lastClearKind: 'none' | 'single' | 'double' | 'frenzy' | 'blast' | 'level';
  lastClearedRows: number[];
  lastClearedCols: number[];
  noMoveReason: 'time' | 'stuck' | null;
}

export interface PlacementResolution {
  placed: boolean;
  nextState: PixelBlastGameState;
  clearedRows: number[];
  clearedCols: number[];
  scoreDelta: number;
  timeDelta: number;
  triggeredFrenzy: boolean;
  levelCleared: boolean;
  gameOver: boolean;
  callout: string | null;
}

export function computeSmartBoardGeometry(options: {
  baseGridSize: PixelBlastGridSize;
  imageWidth?: number;
  imageHeight?: number;
  keepAspectRatio: boolean;
  maxCanvasSide?: number;
}): PixelBlastBoardGeometry {
  const {
    baseGridSize,
    imageWidth = 0,
    imageHeight = 0,
    keepAspectRatio,
    maxCanvasSide = 640,
  } = options;

  const hasDims = imageWidth > 0 && imageHeight > 0 && Number.isFinite(imageWidth) && Number.isFinite(imageHeight);
  if (!keepAspectRatio || !hasDims) {
    const cellPx = Math.max(16, Math.floor(maxCanvasSide / baseGridSize));
    return {
      rows: baseGridSize,
      cols: baseGridSize,
      cellPx,
      canvasWidth: cellPx * baseGridSize,
      canvasHeight: cellPx * baseGridSize,
      aspectRatio: 1,
      clamped: false,
      totalCells: baseGridSize * baseGridSize,
    };
  }

  const rawAspect = imageWidth / imageHeight;
  const minAspect = 0.45;
  const maxAspect = 2.25;
  const clampedAspect = Math.max(minAspect, Math.min(maxAspect, rawAspect));
  const clamped = Math.abs(clampedAspect - rawAspect) > 0.001;

  // Preserve total playable cell budget near baseGridSize^2 while keeping every block strictly square
  const targetArea = baseGridSize * baseGridSize;
  const minArea = Math.round(targetArea * 0.65);
  const maxArea = Math.round(targetArea * 1.35);
  const minDim = 8;
  const maxDim = 28;

  let bestCols: number = baseGridSize;
  let bestRows: number = baseGridSize;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let cols = minDim; cols <= maxDim; cols += 1) {
    for (let rows = minDim; rows <= maxDim; rows += 1) {
      const area = cols * rows;
      if (area < minArea || area > maxArea) continue;
      const ratio = cols / rows;
      const aspectErr = Math.abs(ratio - clampedAspect) / clampedAspect;
      const areaErr = Math.abs(area - targetArea) / targetArea;
      const score = aspectErr + areaErr * 0.08;
      if (score < bestScore) {
        bestScore = score;
        bestCols = cols;
        bestRows = rows;
      }
    }
  }

  const cellPx = Math.max(16, Math.floor(maxCanvasSide / Math.max(bestCols, bestRows)));
  return {
    rows: bestRows,
    cols: bestCols,
    cellPx,
    canvasWidth: bestCols * cellPx,
    canvasHeight: bestRows * cellPx,
    aspectRatio: bestCols / bestRows,
    clamped,
    totalCells: bestCols * bestRows,
  };
}

export function getBoardDims(board: PixelBlastBoard): PixelBlastBoardDimensions {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  return { rows, cols };
}

export function createInitialBoard(
  rowsOrSize: number,
  cols: number = rowsOrSize
): PixelBlastBoard {
  const safeRows = Math.max(1, Math.floor(rowsOrSize));
  const safeCols = Math.max(1, Math.floor(cols));
  return Array.from({ length: safeRows }, () =>
    Array.from({ length: safeCols }, () => 0 as PixelBlastCell)
  );
}

export function pickUniqueShapeId(
  excludeId: number,
  rng: () => number = Math.random
): number {
  const count = PIXEL_BLAST_SHAPES.length;
  let next = Math.floor(rng() * count) % count;
  if (next === excludeId) {
    next = (next + 1 + Math.floor(rng() * (count - 1))) % count;
  }
  return next;
}

export function createInitialGameState(
  gridSize: PixelBlastGridSize = 16,
  mode: PixelBlastMode = 'timed',
  rng: () => number = Math.random,
  dims?: PixelBlastBoardDimensions
): PixelBlastGameState {
  const gridRows = dims?.rows ? Math.max(4, Math.floor(dims.rows)) : gridSize;
  const gridCols = dims?.cols ? Math.max(4, Math.floor(dims.cols)) : gridSize;
  const first = Math.floor(rng() * PIXEL_BLAST_SHAPES.length) % PIXEL_BLAST_SHAPES.length;
  const second = pickUniqueShapeId(first, rng);
  return {
    phase: 'PLAYING',
    mode,
    gridSize,
    gridRows,
    gridCols,
    board: createInitialBoard(gridRows, gridCols),
    activeShapeId: first,
    nextShapeId: second,
    colorIndex: Math.floor(rng() * VIVID_BLOCK_PALETTE.length) % VIVID_BLOCK_PALETTE.length,
    score: 0,
    level: 1,
    blasts: INITIAL_BLASTS,
    frenzyProgress: 0,
    timeRemaining: INITIAL_TIMER_SECONDS,
    imagesRevealedThisRun: 0,
    lastCallout: null,
    lastClearKind: 'none',
    lastClearedRows: [],
    lastClearedCols: [],
    noMoveReason: null,
  };
}

export function getShapeById(shapeId: number): PixelBlastShape {
  return PIXEL_BLAST_SHAPES[shapeId] || PIXEL_BLAST_SHAPES[7];
}

export function canPlaceShape(
  board: PixelBlastBoard,
  shapeId: number,
  row: number,
  col: number
): boolean {
  const { rows, cols } = getBoardDims(board);
  const shape = getShapeById(shapeId);
  for (const [dr, dc] of shape.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (board[r][c] !== 0) return false;
  }
  return true;
}

export function findAnyValidPlacement(
  board: PixelBlastBoard,
  shapeId: number
): boolean {
  const { rows, cols } = getBoardDims(board);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (canPlaceShape(board, shapeId, r, c)) return true;
    }
  }
  return false;
}

export function getCompletedLines(board: PixelBlastBoard): {
  rows: number[];
  cols: number[];
} {
  const { rows: rowCount, cols: colCount } = getBoardDims(board);
  const rows: number[] = [];
  const cols: number[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    let hasPlaced = false;
    let allFilled = true;
    for (let c = 0; c < colCount; c += 1) {
      const val = board[r][c];
      if (val === 0) {
        allFilled = false;
        break;
      }
      if (val === 1) hasPlaced = true;
    }
    if (allFilled && hasPlaced) rows.push(r);
  }

  for (let c = 0; c < colCount; c += 1) {
    let hasPlaced = false;
    let allFilled = true;
    for (let r = 0; r < rowCount; r += 1) {
      const val = board[r][c];
      if (val === 0) {
        allFilled = false;
        break;
      }
      if (val === 1) hasPlaced = true;
    }
    if (allFilled && hasPlaced) cols.push(c);
  }

  return { rows, cols };
}

export function getPreviewLinesOnPlacement(
  board: PixelBlastBoard,
  shapeId: number,
  row: number,
  col: number
): { rows: number[]; cols: number[] } {
  if (!canPlaceShape(board, shapeId, row, col)) {
    return { rows: [], cols: [] };
  }
  const sim = board.map((r) => [...r]) as PixelBlastBoard;
  const shape = getShapeById(shapeId);
  for (const [dr, dc] of shape.cells) {
    sim[row + dr][col + dc] = 1;
  }
  return getCompletedLines(sim);
}

export function computeRevealProgress(board: PixelBlastBoard): {
  revealed: number;
  total: number;
  percent: number;
} {
  const { rows, cols } = getBoardDims(board);
  const total = rows * cols;
  if (total === 0) return { revealed: 0, total: 0, percent: 0 };
  let revealed = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (board[r][c] === -1) revealed += 1;
    }
  }
  return {
    revealed,
    total,
    percent: Math.round((revealed / total) * 100),
  };
}

export function isBoardFullyRevealed(board: PixelBlastBoard): boolean {
  for (const row of board) {
    for (const cell of row) {
      if (cell !== -1) return false;
    }
  }
  return true;
}

export function placeShapeAndResolve(
  state: PixelBlastGameState,
  row: number,
  col: number,
  rng: () => number = Math.random
): PlacementResolution {
  if (state.phase !== 'PLAYING' || !canPlaceShape(state.board, state.activeShapeId, row, col)) {
    return {
      placed: false,
      nextState: state,
      clearedRows: [],
      clearedCols: [],
      scoreDelta: 0,
      timeDelta: 0,
      triggeredFrenzy: false,
      levelCleared: false,
      gameOver: false,
      callout: null,
    };
  }

  const nextBoard = state.board.map((r) => [...r]) as PixelBlastBoard;
  const shape = getShapeById(state.activeShapeId);
  for (const [dr, dc] of shape.cells) {
    nextBoard[row + dr][col + dc] = 1;
  }

  const { rows: rowCount, cols: colCount } = getBoardDims(nextBoard);
  const { rows: clearedRows, cols: clearedCols } = getCompletedLines(nextBoard);
  for (const r of clearedRows) {
    for (let c = 0; c < colCount; c += 1) nextBoard[r][c] = -1;
  }
  for (const c of clearedCols) {
    for (let r = 0; r < rowCount; r += 1) nextBoard[r][c] = -1;
  }

  let scoreDelta = 0;
  let timeDelta = PLACEMENT_TIME_BONUS;
  let callout: string | null = null;
  let clearKind: PixelBlastGameState['lastClearKind'] = 'none';

  const totalCleared = clearedRows.length + clearedCols.length;
  if (clearedRows.length > 0 && clearedCols.length > 0) {
    scoreDelta = DOUBLE_BLAST_SCORE + Math.max(0, totalCleared - 2) * SINGLE_LINE_SCORE;
    timeDelta += DOUBLE_BLAST_TIME_BONUS;
    callout = 'DOUBLE BLAST!';
    clearKind = 'double';
  } else if (totalCleared > 0) {
    scoreDelta = totalCleared * SINGLE_LINE_SCORE;
    timeDelta += totalCleared * SINGLE_LINE_TIME_BONUS;
    callout =
      ENCOURAGING_CALLOUTS[
        Math.floor(rng() * ENCOURAGING_CALLOUTS.length) % ENCOURAGING_CALLOUTS.length
      ];
    clearKind = 'single';
  }

  const nextFrenzyRaw = state.frenzyProgress + scoreDelta;
  const triggeredFrenzy = nextFrenzyRaw >= FRENZY_SCORE_STEP;
  const nextFrenzyProgress = nextFrenzyRaw % FRENZY_SCORE_STEP;
  let nextBlasts = state.blasts;
  if (triggeredFrenzy) {
    nextBlasts += 1;
    timeDelta += FRENZY_TIME_BONUS;
    callout = 'SUPER FRENZY! +1 Blast';
    clearKind = 'frenzy';
  }

  const nextScore = state.score + scoreDelta;
  const nextTime =
    state.mode === 'timed' ? Math.min(999, state.timeRemaining + timeDelta) : state.timeRemaining;

  const levelCleared = isBoardFullyRevealed(nextBoard);
  const nextActive = state.nextShapeId;
  const nextUpcoming = pickUniqueShapeId(nextActive, rng);

  if (levelCleared) {
    return {
      placed: true,
      nextState: {
        ...state,
        board: nextBoard,
        phase: 'LEVEL_CLEAR',
        score: nextScore,
        blasts: nextBlasts,
        frenzyProgress: nextFrenzyProgress,
        timeRemaining: nextTime,
        activeShapeId: nextActive,
        nextShapeId: nextUpcoming,
        imagesRevealedThisRun: state.imagesRevealedThisRun + 1,
        lastCallout: 'Image Revealed!',
        lastClearKind: 'level',
        lastClearedRows: clearedRows,
        lastClearedCols: clearedCols,
      },
      clearedRows,
      clearedCols,
      scoreDelta,
      timeDelta,
      triggeredFrenzy,
      levelCleared: true,
      gameOver: false,
      callout: 'Image Revealed!',
    };
  }

  const hasValidMove = findAnyValidPlacement(nextBoard, nextActive);
  const gameOver = !hasValidMove && nextBlasts <= 0;

  return {
    placed: true,
    nextState: {
      ...state,
      board: nextBoard,
      phase: gameOver ? 'GAME_OVER' : 'PLAYING',
      score: nextScore,
      blasts: nextBlasts,
      frenzyProgress: nextFrenzyProgress,
      timeRemaining: nextTime,
      activeShapeId: nextActive,
      nextShapeId: nextUpcoming,
      lastCallout: callout,
      lastClearKind: clearKind,
      lastClearedRows: clearedRows,
      lastClearedCols: clearedCols,
      noMoveReason: gameOver ? 'stuck' : null,
    },
    clearedRows,
    clearedCols,
    scoreDelta,
    timeDelta,
    triggeredFrenzy,
    levelCleared: false,
    gameOver,
    callout,
  };
}

export function triggerBlastPowerUp(
  state: PixelBlastGameState,
  rng: () => number = Math.random
): {
  used: boolean;
  nextState: PixelBlastGameState;
  blastedRow: number | null;
  blastedCol: number | null;
  levelCleared: boolean;
  gameOver: boolean;
} {
  if (state.phase !== 'PLAYING' || state.blasts <= 0) {
    return {
      used: false,
      nextState: state,
      blastedRow: null,
      blastedCol: null,
      levelCleared: false,
      gameOver: false,
    };
  }

  const { rows: rowCount, cols: colCount } = getBoardDims(state.board);
  const openRows: number[] = [];
  const openCols: number[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    if (state.board[r].some((v) => v !== -1)) openRows.push(r);
  }
  for (let c = 0; c < colCount; c += 1) {
    if (state.board.some((row) => row[c] !== -1)) openCols.push(c);
  }

  if (openRows.length === 0 && openCols.length === 0) {
    return {
      used: false,
      nextState: state,
      blastedRow: null,
      blastedCol: null,
      levelCleared: false,
      gameOver: false,
    };
  }

  const nextBoard = state.board.map((r) => [...r]) as PixelBlastBoard;
  const pickRow =
    openRows.length > 0 && (openCols.length === 0 || rng() < 0.5);

  let blastedRow: number | null = null;
  let blastedCol: number | null = null;

  if (pickRow) {
    blastedRow = openRows[Math.floor(rng() * openRows.length) % openRows.length];
    for (let c = 0; c < colCount; c += 1) nextBoard[blastedRow][c] = -1;
  } else {
    blastedCol = openCols[Math.floor(rng() * openCols.length) % openCols.length];
    for (let r = 0; r < rowCount; r += 1) nextBoard[r][blastedCol] = -1;
  }

  const levelCleared = isBoardFullyRevealed(nextBoard);
  const nextActive = pickUniqueShapeId(state.activeShapeId, rng);
  const nextBlasts = state.blasts - 1;
  const hasValidMove = levelCleared || findAnyValidPlacement(nextBoard, nextActive);
  const gameOver = !levelCleared && !hasValidMove && nextBlasts <= 0;

  const nextState: PixelBlastGameState = {
    ...state,
    board: nextBoard,
    blasts: nextBlasts,
    activeShapeId: nextActive,
    phase: levelCleared ? 'LEVEL_CLEAR' : gameOver ? 'GAME_OVER' : 'PLAYING',
    imagesRevealedThisRun: levelCleared
      ? state.imagesRevealedThisRun + 1
      : state.imagesRevealedThisRun,
    lastCallout: levelCleared
      ? 'Image Revealed!'
      : gameOver
        ? 'No valid moves left'
        : 'Line Blasted!',
    lastClearKind: levelCleared ? 'level' : gameOver ? 'none' : 'blast',
    lastClearedRows: blastedRow !== null ? [blastedRow] : [],
    lastClearedCols: blastedCol !== null ? [blastedCol] : [],
    noMoveReason: gameOver ? 'stuck' : null,
  };

  return { used: true, nextState, blastedRow, blastedCol, levelCleared, gameOver };
}

export function advanceToNextLevel(
  state: PixelBlastGameState,
  rng: () => number = Math.random,
  dims?: PixelBlastBoardDimensions
): PixelBlastGameState {
  const nextRows = dims?.rows ? Math.max(4, Math.floor(dims.rows)) : state.gridRows;
  const nextCols = dims?.cols ? Math.max(4, Math.floor(dims.cols)) : state.gridCols;
  const nextColor =
    (state.colorIndex + 1 + Math.floor(rng() * (VIVID_BLOCK_PALETTE.length - 1))) %
    VIVID_BLOCK_PALETTE.length;
  const nextActive = pickUniqueShapeId(state.activeShapeId, rng);
  const nextUpcoming = pickUniqueShapeId(nextActive, rng);
  return {
    ...state,
    phase: 'PLAYING',
    gridRows: nextRows,
    gridCols: nextCols,
    board: createInitialBoard(nextRows, nextCols),
    level: state.level + 1,
    blasts: state.blasts + LEVEL_CLEAR_BLAST_BONUS,
    timeRemaining:
      state.mode === 'timed'
        ? Math.min(999, state.timeRemaining + LEVEL_CLEAR_TIME_BONUS)
        : state.timeRemaining,
    colorIndex: nextColor,
    activeShapeId: nextActive,
    nextShapeId: nextUpcoming,
    lastCallout: `Level ${state.level + 1}`,
    lastClearKind: 'none',
    lastClearedRows: [],
    lastClearedCols: [],
    noMoveReason: null,
  };
}

export function readPixelBlastRecords(
  storage?: Pick<PixelBlastStorageLike, 'getItem'> | null
): PixelBlastRecords {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return { ...DEFAULT_PIXEL_BLAST_RECORDS };
  try {
    const raw = target.getItem(PIXEL_BLAST_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PIXEL_BLAST_RECORDS };
    const parsed = JSON.parse(raw) as Partial<PixelBlastRecords>;
    return {
      topScore: Math.max(0, Math.round(Number(parsed.topScore) || 0)),
      bestLevel: Math.max(1, Math.round(Number(parsed.bestLevel) || 1)),
      totalImagesRevealed: Math.max(
        0,
        Math.round(Number(parsed.totalImagesRevealed) || 0)
      ),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
    };
  } catch {
    return { ...DEFAULT_PIXEL_BLAST_RECORDS };
  }
}

export function writePixelBlastRecords(
  records: PixelBlastRecords,
  storage?: Pick<PixelBlastStorageLike, 'setItem'> | null
): PixelBlastRecords {
  const clean: PixelBlastRecords = {
    topScore: Math.max(0, Math.round(Number(records.topScore) || 0)),
    bestLevel: Math.max(1, Math.round(Number(records.bestLevel) || 1)),
    totalImagesRevealed: Math.max(
      0,
      Math.round(Number(records.totalImagesRevealed) || 0)
    ),
    soundEnabled: Boolean(records.soundEnabled),
  };
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (target) {
    try {
      target.setItem(PIXEL_BLAST_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
    if (
      typeof window !== 'undefined' &&
      (!storage || storage === (window.localStorage as unknown))
    ) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.pixelBlastRecords, clean, 120);
    }
  }
  return clean;
}
