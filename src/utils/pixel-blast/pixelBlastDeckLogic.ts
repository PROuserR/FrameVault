/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface DeckItemIdentifiable {
  id: string;
}

/**
 * Reorders an array immutably by moving the element at `fromIndex` to `toIndex`.
 */
export function reorderDeckCards<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Moves a deck card identified by `targetId` by `delta` steps (-1 = left/earlier, +1 = right/later).
 */
export function moveDeckCardByDelta<T extends DeckItemIdentifiable>(
  items: readonly T[],
  targetId: string,
  delta: -1 | 1
): { items: T[]; moved: boolean } {
  const fromIndex = items.findIndex((item) => item.id === targetId);
  if (fromIndex < 0) return { items: [...items], moved: false };
  const toIndex = fromIndex + delta;
  if (toIndex < 0 || toIndex >= items.length) {
    return { items: [...items], moved: false };
  }
  return {
    items: reorderDeckCards(items, fromIndex, toIndex),
    moved: true,
  };
}

/**
 * Moves a deck card identified by `sourceId` onto the position of `targetId` (for drag-and-drop).
 */
export function moveDeckCardToTarget<T extends DeckItemIdentifiable>(
  items: readonly T[],
  sourceId: string,
  targetId: string
): { items: T[]; moved: boolean } {
  if (!sourceId || !targetId || sourceId === targetId) {
    return { items: [...items], moved: false };
  }
  const fromIndex = items.findIndex((item) => item.id === sourceId);
  const toIndex = items.findIndex((item) => item.id === targetId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
    return { items: [...items], moved: false };
  }
  return {
    items: reorderDeckCards(items, fromIndex, toIndex),
    moved: true,
  };
}

/**
 * Removes a deck card by ID and chooses the cleanest next selected ID when the active card was deleted.
 */
export function removeDeckCard<T extends DeckItemIdentifiable>(
  items: readonly T[],
  targetId: string,
  currentSelectedId: string,
  fallbackPool: readonly T[] = []
): {
  items: T[];
  removedItem: T | null;
  nextSelectedId: string;
} {
  const idx = items.findIndex((item) => item.id === targetId);
  if (idx < 0) {
    return {
      items: [...items],
      removedItem: null,
      nextSelectedId: currentSelectedId,
    };
  }

  const removedItem = items[idx];
  const nextItems = [...items.slice(0, idx), ...items.slice(idx + 1)];

  if (currentSelectedId !== targetId) {
    return {
      items: nextItems,
      removedItem,
      nextSelectedId: currentSelectedId,
    };
  }

  const neighbor = nextItems[idx] || nextItems[idx - 1] || null;
  if (neighbor) {
    return {
      items: nextItems,
      removedItem,
      nextSelectedId: neighbor.id,
    };
  }

  const fallback = fallbackPool.find((item) => item.id !== targetId) || null;
  return {
    items: nextItems,
    removedItem,
    nextSelectedId: fallback ? fallback.id : '',
  };
}

/**
 * Applies a persisted custom ID order and hidden-ID exclusion list to a dynamic list
 * (used for Capture and Tray tabs inside Pixel Blast Image Deck).
 */
export function applyCustomOrderAndExclusions<T extends DeckItemIdentifiable>(
  items: readonly T[],
  customOrderIds: readonly string[],
  hiddenIds: ReadonlySet<string> | readonly string[]
): T[] {
  const hiddenSet = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds);
  const visible = items.filter((item) => !hiddenSet.has(item.id));
  if (customOrderIds.length === 0) return visible;

  const orderRank = new Map<string, number>();
  customOrderIds.forEach((id, i) => {
    if (!orderRank.has(id)) orderRank.set(id, i);
  });

  const ordered: T[] = [];
  const unordered: T[] = [];
  for (const item of visible) {
    if (orderRank.has(item.id)) {
      ordered.push(item);
    } else {
      unordered.push(item);
    }
  }
  ordered.sort((a, b) => (orderRank.get(a.id) ?? 0) - (orderRank.get(b.id) ?? 0));
  return [...unordered, ...ordered];
}

export interface DeckIdentifiable {
  id: string;
}

export interface DeckCardScoped {
  id: string;
  deckId?: string;
}

/**
 * Resolves the active deck ID against the currently available decks list.
 */
export function resolveActiveDeckId(
  decks: readonly DeckIdentifiable[],
  preferredDeckId: string | null | undefined,
  fallbackId = 'default'
): string {
  const clean = typeof preferredDeckId === 'string' ? preferredDeckId.trim() : '';
  if (clean && decks.some((d) => d.id === clean)) {
    return clean;
  }
  return decks[0]?.id || fallbackId;
}

/**
 * Chooses the next active deck when a deck is deleted.
 */
export function pickNextDeckAfterDelete<T extends DeckIdentifiable>(
  previousDecks: readonly T[],
  deletedDeckId: string,
  remainingDecks: readonly T[]
): string {
  if (remainingDecks.length === 0) return 'default';
  const oldIdx = previousDecks.findIndex((d) => d.id === deletedDeckId);
  if (oldIdx < 0) return remainingDecks[0].id;
  return remainingDecks[Math.min(oldIdx, remainingDecks.length - 1)].id;
}

/**
 * Filters cards belonging to a given deck ID (treating missing deckId as `'default'`).
 */
export function filterCardsForDeck<T extends DeckCardScoped>(
  cards: readonly T[],
  deckId: string
): T[] {
  const target = deckId || 'default';
  return cards.filter((c) => (c.deckId || 'default') === target);
}

/**
 * Chooses a valid selected image ID after switching or editing a deck.
 */
export function pickSelectedImageForDeck<T extends DeckItemIdentifiable>(
  deckCards: readonly T[],
  currentSelectedId: string,
  fallbackPool: readonly T[] = []
): string {
  if (currentSelectedId && deckCards.some((c) => c.id === currentSelectedId)) {
    return currentSelectedId;
  }
  if (deckCards[0]) return deckCards[0].id;
  return fallbackPool[0]?.id || '';
}
