import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DOUBLE_BLAST_SCORE,
  FRENZY_SCORE_STEP,
  INITIAL_BLASTS,
  LEVEL_CLEAR_BLAST_BONUS,
  PIXEL_BLAST_SHAPES,
  PIXEL_BLAST_STORAGE_KEY,
  SINGLE_LINE_SCORE,
  advanceToNextLevel,
  canPlaceShape,
  computeRevealProgress,
  computeSmartBoardGeometry,
  createInitialBoard,
  createInitialGameState,
  findAnyValidPlacement,
  getPreviewLinesOnPlacement,
  placeShapeAndResolve,
  readPixelBlastRecords,
  triggerBlastPowerUp,
  writePixelBlastRecords,
} from '@/utils/pixel-blast/pixelBlastLogic';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('pixelBlastLogic', () => {
  it('defines all 8 exact shapes from PROuserR/Pixel-Blast', () => {
    assert.equal(PIXEL_BLAST_SHAPES.length, 8);
    assert.equal(PIXEL_BLAST_SHAPES[0].cells.length, 4); // 2x2 square
    assert.equal(PIXEL_BLAST_SHAPES[7].cells.length, 1); // 1x1 single dot
  });

  it('validates bounds, occupancy, and revealed cells on placement', () => {
    const board = createInitialBoard(12);
    assert.equal(canPlaceShape(board, 0, 0, 0), true);
    assert.equal(canPlaceShape(board, 0, 11, 11), false); // out of bounds
    board[0][0] = 1;
    assert.equal(canPlaceShape(board, 0, 0, 0), false);
    assert.equal(canPlaceShape(board, 7, 0, 0), false);
    board[0][0] = -1;
    assert.equal(canPlaceShape(board, 7, 0, 0), false);
    assert.equal(canPlaceShape(board, 7, 0, 1), true);
  });

  it('clears a completed row, awards +100 score and +7s total time, and reveals image cells', () => {
    const state = createInitialGameState(12, 'timed', () => 0.1);
    state.activeShapeId = 7; // 1x1
    state.nextShapeId = 1;
    for (let c = 0; c < 11; c += 1) {
      state.board[3][c] = 1;
    }
    const preview = getPreviewLinesOnPlacement(state.board, 7, 3, 11);
    assert.deepEqual(preview.rows, [3]);
    assert.deepEqual(preview.cols, []);

    const res = placeShapeAndResolve(state, 3, 11, () => 0.2);
    assert.equal(res.placed, true);
    assert.deepEqual(res.clearedRows, [3]);
    assert.equal(res.scoreDelta, SINGLE_LINE_SCORE);
    assert.equal(res.timeDelta, 7); // +2 placement + 5 clear
    assert.ok(res.nextState.board[3].every((v) => v === -1));
    assert.equal(computeRevealProgress(res.nextState.board).revealed, 12);
  });

  it('triggers Double Blast (+500) when row and column complete simultaneously including -1 intersections', () => {
    const state = createInitialGameState(12, 'timed', () => 0.1);
    state.activeShapeId = 7;
    for (let c = 0; c < 12; c += 1) {
      if (c !== 5) state.board[5][c] = c === 0 ? -1 : 1; // mix of -1 and 1
    }
    for (let r = 0; r < 12; r += 1) {
      if (r !== 5) state.board[r][5] = r === 0 ? -1 : 1;
    }
    const res = placeShapeAndResolve(state, 5, 5, () => 0.5);
    assert.equal(res.scoreDelta, DOUBLE_BLAST_SCORE);
    assert.equal(res.callout, 'DOUBLE BLAST!');
    assert.deepEqual(res.clearedRows, [5]);
    assert.deepEqual(res.clearedCols, [5]);
  });

  it('grants +1 Blast on Super Frenzy threshold (1000 pts)', () => {
    const state = createInitialGameState(12, 'timed', () => 0.1);
    state.frenzyProgress = FRENZY_SCORE_STEP - SINGLE_LINE_SCORE;
    state.blasts = INITIAL_BLASTS;
    state.activeShapeId = 7;
    for (let c = 0; c < 11; c += 1) state.board[0][c] = 1;

    const res = placeShapeAndResolve(state, 0, 11, () => 0.3);
    assert.equal(res.triggeredFrenzy, true);
    assert.equal(res.nextState.blasts, INITIAL_BLASTS + 1);
    assert.equal(res.nextState.frenzyProgress, 0);
  });

  it('spends a Blast power-up to reveal an unrevealed row/col and detects level clear', () => {
    const state = createInitialGameState(12, 'timed', () => 0);
    for (let r = 1; r < 12; r += 1) {
      for (let c = 0; c < 12; c += 1) state.board[r][c] = -1;
    }
    const blasted = triggerBlastPowerUp(state, () => 0);
    assert.equal(blasted.used, true);
    assert.equal(blasted.blastedRow, 0);
    assert.equal(blasted.levelCleared, true);
    assert.equal(blasted.nextState.phase, 'LEVEL_CLEAR');
    assert.equal(blasted.nextState.blasts, INITIAL_BLASTS - 1);

    const next = advanceToNextLevel(blasted.nextState, () => 0.25);
    assert.equal(next.level, 2);
    assert.equal(next.blasts, INITIAL_BLASTS - 1 + LEVEL_CLEAR_BLAST_BONUS);
    assert.equal(next.phase, 'PLAYING');
    assert.equal(computeRevealProgress(next.board).revealed, 0);
  });

  it('detects stuck board when no valid placement exists and no blasts remain', () => {
    const state = createInitialGameState(12, 'timed', () => 0.2);
    state.activeShapeId = 0; // 2x2 square
    state.nextShapeId = 0;
    state.blasts = 0;
    // Fill checkerboard leaving only 1x1 holes — except we leave (0,0) and (0,1) wait use single 1x1 placed then next is 2x2
    for (let r = 0; r < 12; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        state.board[r][c] = (r + c) % 2 === 0 ? 1 : 0;
      }
    }
    assert.equal(findAnyValidPlacement(state.board, 0), false);
    state.activeShapeId = 7; // 1x1 fits
    state.board[0][1] = 0;
    const res = placeShapeAndResolve(state, 0, 1, () => 0.1);
    assert.equal(res.gameOver, true);
    assert.equal(res.nextState.phase, 'GAME_OVER');
    assert.equal(res.nextState.noMoveReason, 'stuck');
  });

  it('triggers GAME_OVER when spending the last Blast leaves no valid placements', () => {
    const state = createInitialGameState(12, 'timed', () => 0);
    state.activeShapeId = 7; // pickUniqueShapeId(7, () => 0) -> 0 (2x2 square)
    state.blasts = 1;
    // Checkerboard of occupied (1) and hidden (0) cells so revealing row 0 still leaves zero 2x2 spaces
    for (let r = 0; r < 12; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        state.board[r][c] = (r + c) % 2 === 0 ? 1 : 0;
      }
    }
    const blasted = triggerBlastPowerUp(state, () => 0);
    assert.equal(blasted.used, true);
    assert.equal(blasted.nextState.blasts, 0);
    assert.equal(blasted.nextState.activeShapeId, 0);
    assert.equal(blasted.levelCleared, false);
    assert.equal(blasted.gameOver, true);
    assert.equal(blasted.nextState.phase, 'GAME_OVER');
    assert.equal(blasted.nextState.noMoveReason, 'stuck');
  });

  it('persists and sanitizes high score records cleanly', () => {
    const store = createMemoryStorage();
    assert.equal(readPixelBlastRecords(store).topScore, 0);
    writePixelBlastRecords(
      { topScore: 2400, bestLevel: 3, totalImagesRevealed: 5, soundEnabled: false },
      store
    );
    const loaded = readPixelBlastRecords(store);
    assert.equal(loaded.topScore, 2400);
    assert.equal(loaded.bestLevel, 3);
    assert.equal(loaded.totalImagesRevealed, 5);
    assert.equal(loaded.soundEnabled, false);

    store.setItem(PIXEL_BLAST_STORAGE_KEY, 'not-json');
    assert.equal(readPixelBlastRecords(store).topScore, 0);
  });

  it('computes smart square-cell board geometry that preserves image aspect ratio', () => {
    const sq = computeSmartBoardGeometry({
      baseGridSize: 16,
      imageWidth: 1024,
      imageHeight: 1024,
      keepAspectRatio: true,
    });
    assert.equal(sq.rows, 16);
    assert.equal(sq.cols, 16);
    assert.equal(sq.canvasWidth, sq.canvasHeight);

    const wide = computeSmartBoardGeometry({
      baseGridSize: 16,
      imageWidth: 1920,
      imageHeight: 1080,
      keepAspectRatio: true,
    });
    assert.ok(wide.cols > wide.rows, `expected landscape cols > rows, got ${wide.cols}x${wide.rows}`);
    assert.ok(
      Math.abs(wide.cols / wide.rows - 1920 / 1080) < 0.08,
      `expected ratio close to 16:9, got ${wide.cols}/${wide.rows}`
    );
    assert.equal(wide.canvasWidth / wide.cols, wide.canvasHeight / wide.rows); // strictly square cells
    assert.equal(wide.clamped, false);

    const tall = computeSmartBoardGeometry({
      baseGridSize: 16,
      imageWidth: 1080,
      imageHeight: 1920,
      keepAspectRatio: true,
    });
    assert.equal(tall.rows, wide.cols);
    assert.equal(tall.cols, wide.rows);

    const off = computeSmartBoardGeometry({
      baseGridSize: 16,
      imageWidth: 1920,
      imageHeight: 1080,
      keepAspectRatio: false,
    });
    assert.equal(off.rows, 16);
    assert.equal(off.cols, 16);

    const pano = computeSmartBoardGeometry({
      baseGridSize: 16,
      imageWidth: 4000,
      imageHeight: 600,
      keepAspectRatio: true,
    });
    assert.equal(pano.clamped, true);
    assert.ok(pano.rows >= 8);
  });

  it('resolves row, column, Blast, and level advancement cleanly on rectangular boards', () => {
    const state = createInitialGameState(12, 'timed', () => 0.1, { rows: 9, cols: 16 });
    assert.equal(state.board.length, 9);
    assert.equal(state.board[0].length, 16);
    state.activeShapeId = 7;
    for (let c = 0; c < 15; c += 1) {
      state.board[4][c] = 1;
    }
    const res = placeShapeAndResolve(state, 4, 15, () => 0.2);
    assert.equal(res.placed, true);
    assert.deepEqual(res.clearedRows, [4]);
    assert.equal(computeRevealProgress(res.nextState.board).revealed, 16);
    assert.equal(computeRevealProgress(res.nextState.board).total, 144);

    // Blast a column across all 9 rows
    const blasted = triggerBlastPowerUp(res.nextState, () => 0.9);
    assert.equal(blasted.used, true);
    assert.notEqual(blasted.blastedCol, null);
    assert.equal(blasted.nextState.board.every((row) => row[blasted.blastedCol!] === -1), true);

    // Advance to next level with a portrait photo geometry
    const next = advanceToNextLevel(blasted.nextState, () => 0.25, { rows: 16, cols: 9 });
    assert.equal(next.board.length, 16);
    assert.equal(next.board[0].length, 9);
  });
});
