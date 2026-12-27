/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialGameState } from '@/utils/pixel-blast/pixelBlastLogic';
import {
  RIVAL_DIFFICULTY_OPTIONS,
  chooseRivalMove,
  formatRaceClock,
  getRivalDifficultyConfig,
} from '@/utils/pixel-blast/pixelBlastRivalLogic';

describe('pixelBlastRivalLogic', () => {
  it('orders Easy, Medium, and Hard rival pacing strictly faster with fewer mistakes', () => {
    assert.equal(RIVAL_DIFFICULTY_OPTIONS.length, 3);
    const easy = getRivalDifficultyConfig('easy');
    const medium = getRivalDifficultyConfig('medium');
    const hard = getRivalDifficultyConfig('hard');
    assert.ok(easy.moveIntervalMs > medium.moveIntervalMs);
    assert.ok(medium.moveIntervalMs > hard.moveIntervalMs);
    assert.ok(easy.mistakeChance > medium.mistakeChance);
    assert.equal(hard.mistakeChance, 0);
  });

  it('Hard AI picks the exact move that completes a row over non-clearing moves', () => {
    const state = createInitialGameState(12, 'relaxed', () => 0.1);
    state.activeShapeId = 7; // 1x1
    state.blasts = 0;
    for (let c = 0; c < 11; c += 1) {
      state.board[5][c] = 1;
    }
    const move = chooseRivalMove(state, 'hard', () => 0.99);
    assert.deepEqual(move, { action: 'place', row: 5, col: 11 });
  });

  it('AI spends a Blast power-up when no valid placements remain', () => {
    const state = createInitialGameState(12, 'relaxed', () => 0.2);
    state.activeShapeId = 0; // 2x2 square
    state.blasts = 2;
    for (let r = 0; r < 12; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        state.board[r][c] = (r + c) % 2 === 0 ? 1 : 0;
      }
    }
    const move = chooseRivalMove(state, 'medium', () => 0.5);
    assert.deepEqual(move, { action: 'blast' });

    state.blasts = 0;
    assert.deepEqual(chooseRivalMove(state, 'medium', () => 0.5), { action: 'none' });
  });

  it('Hard AI conserves Blasts mid-game when safe placements exist', () => {
    const state = createInitialGameState(12, 'relaxed', () => 0.1);
    state.activeShapeId = 7; // 1x1
    state.nextShapeId = 1; // Domino H
    state.blasts = 3;
    // Mark ~45% of board revealed so the old AI would have wasted a Blast
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        state.board[r][c] = -1;
      }
    }
    const move = chooseRivalMove(state, 'hard', () => 0.01);
    assert.equal(move.action, 'place');
  });

  it('Hard AI avoids moves that trap the known nextShapeId when a safe move exists', () => {
    const state = createInitialGameState(12, 'relaxed', () => 0.1, { rows: 8, cols: 8 });
    state.blasts = 0;
    state.activeShapeId = 7; // 1x1
    state.nextShapeId = 0; // 2x2 square
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        state.board[r][c] = 1;
      }
    }
    // Single 2x2 pocket for nextShapeId at (0,0)-(1,1)
    state.board[0][0] = 0;
    state.board[0][1] = 0;
    state.board[1][0] = 0;
    state.board[1][1] = 0;
    // Two non-clearing empty cells in row 5 so placing at (5,5) leaves row 5 & col 5 incomplete
    // yet keeps the 2x2 pocket alive for nextShapeId.
    state.board[5][5] = 0;
    state.board[5][6] = 0;
    state.board[6][5] = 0;

    const move = chooseRivalMove(state, 'hard', () => 0.5);
    assert.equal(move.action, 'place');
    if (move.action === 'place') {
      assert.ok(move.row >= 5 && move.col >= 5, `Expected safe placement outside 2x2 pocket, got (${move.row},${move.col})`);
    }
  });

  it('formats race stopwatch clocks cleanly as MM:SS', () => {
    assert.equal(formatRaceClock(0), '00:00');
    assert.equal(formatRaceClock(9.8), '00:09');
    assert.equal(formatRaceClock(75.2), '01:15');
  });
});
