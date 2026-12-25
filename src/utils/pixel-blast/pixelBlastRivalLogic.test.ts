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

  it('formats race stopwatch clocks cleanly as MM:SS', () => {
    assert.equal(formatRaceClock(0), '00:00');
    assert.equal(formatRaceClock(9.8), '00:09');
    assert.equal(formatRaceClock(75.2), '01:15');
  });
});
