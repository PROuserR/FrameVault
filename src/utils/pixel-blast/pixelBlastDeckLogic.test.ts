/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCustomOrderAndExclusions,
  filterCardsForDeck,
  moveDeckCardByDelta,
  moveDeckCardToTarget,
  pickNextDeckAfterDelete,
  pickSelectedImageForDeck,
  removeDeckCard,
  reorderDeckCards,
  resolveActiveDeckId,
} from './pixelBlastDeckLogic';

const mk = (ids: string[]) => ids.map((id) => ({ id, title: `Card ${id}` }));

describe('pixelBlastDeckLogic', () => {
  test('reorders cards immutably by index', () => {
    const items = mk(['a', 'b', 'c', 'd']);
    const moved = reorderDeckCards(items, 0, 2);
    assert.deepEqual(
      moved.map((x) => x.id),
      ['b', 'c', 'a', 'd']
    );
    assert.deepEqual(
      items.map((x) => x.id),
      ['a', 'b', 'c', 'd']
    );
  });

  test('moves card left and right by delta while clamping boundaries', () => {
    const items = mk(['a', 'b', 'c']);
    const atStart = moveDeckCardByDelta(items, 'a', -1);
    assert.equal(atStart.moved, false);
    assert.deepEqual(
      atStart.items.map((x) => x.id),
      ['a', 'b', 'c']
    );

    const movedRight = moveDeckCardByDelta(items, 'a', 1);
    assert.equal(movedRight.moved, true);
    assert.deepEqual(
      movedRight.items.map((x) => x.id),
      ['b', 'a', 'c']
    );

    const movedLeft = moveDeckCardByDelta(items, 'c', -1);
    assert.equal(movedLeft.moved, true);
    assert.deepEqual(
      movedLeft.items.map((x) => x.id),
      ['a', 'c', 'b']
    );

    const atEnd = moveDeckCardByDelta(items, 'c', 1);
    assert.equal(atEnd.moved, false);
  });

  test('moves card onto target card ID for drag-and-drop', () => {
    const items = mk(['a', 'b', 'c', 'd']);
    const res = moveDeckCardToTarget(items, 'd', 'b');
    assert.equal(res.moved, true);
    assert.deepEqual(
      res.items.map((x) => x.id),
      ['a', 'd', 'b', 'c']
    );

    const noop = moveDeckCardToTarget(items, 'b', 'b');
    assert.equal(noop.moved, false);
  });

  test('removes card and updates selection cleanly to neighbor or fallback', () => {
    const items = mk(['a', 'b', 'c']);
    // Delete unselected card: preserve current selection
    const resUnselected = removeDeckCard(items, 'c', 'a');
    assert.equal(resUnselected.removedItem?.id, 'c');
    assert.equal(resUnselected.nextSelectedId, 'a');
    assert.deepEqual(
      resUnselected.items.map((x) => x.id),
      ['a', 'b']
    );

    // Delete active middle card: select next neighbor at same index
    const resActiveMiddle = removeDeckCard(items, 'b', 'b');
    assert.equal(resActiveMiddle.nextSelectedId, 'c');

    // Delete active last card: select previous neighbor
    const resActiveLast = removeDeckCard(items, 'c', 'c');
    assert.equal(resActiveLast.nextSelectedId, 'b');

    // Delete only remaining card: fall back to external pool or empty
    const onlyOne = mk(['solo']);
    const resFallback = removeDeckCard(onlyOne, 'solo', 'solo', mk(['tray-1']));
    assert.equal(resFallback.nextSelectedId, 'tray-1');

    const resEmpty = removeDeckCard(onlyOne, 'solo', 'solo', []);
    assert.equal(resEmpty.nextSelectedId, '');
    assert.equal(resEmpty.items.length, 0);
  });

  test('applies custom order and exclusions while keeping newly arrived items visible', () => {
    const dynamicPool = mk(['new1', 'a', 'b', 'c']);
    const result = applyCustomOrderAndExclusions(
      dynamicPool,
      ['c', 'a', 'b'],
      ['b']
    );
    assert.deepEqual(
      result.map((x) => x.id),
      ['new1', 'c', 'a']
    );
  });

  test('resolves active deck ID, filters cards per deck, and picks neighbor deck on delete', () => {
    const decks = [{ id: 'default' }, { id: 'scifi' }, { id: 'portraits' }];
    assert.equal(resolveActiveDeckId(decks, 'scifi'), 'scifi');
    assert.equal(resolveActiveDeckId(decks, 'missing'), 'default');

    assert.equal(
      pickNextDeckAfterDelete(decks, 'scifi', [{ id: 'default' }, { id: 'portraits' }]),
      'portraits'
    );
    assert.equal(
      pickNextDeckAfterDelete(decks, 'portraits', [{ id: 'default' }, { id: 'scifi' }]),
      'scifi'
    );

    const cards = [
      { id: 'c1', deckId: 'default' },
      { id: 'c2', deckId: 'scifi' },
      { id: 'c3' },
    ];
    assert.deepEqual(
      filterCardsForDeck(cards, 'default').map((c) => c.id),
      ['c1', 'c3']
    );
    assert.deepEqual(
      filterCardsForDeck(cards, 'scifi').map((c) => c.id),
      ['c2']
    );

    assert.equal(pickSelectedImageForDeck([{ id: 'c2' }, { id: 'c9' }], 'c9'), 'c9');
    assert.equal(pickSelectedImageForDeck([{ id: 'c2' }], 'other', [{ id: 'cap1' }]), 'c2');
    assert.equal(pickSelectedImageForDeck([], 'other', [{ id: 'cap1' }]), 'cap1');
  });
});
