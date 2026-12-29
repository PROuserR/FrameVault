import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countHiddenGalleryFilters,
  formatGallerySummaryLine,
  shouldShowAlbumsRow,
  shouldShowSelectionBar,
  shouldShowVisualSearchBar,
} from './galleryToolbarLogic';

describe('galleryToolbarLogic', () => {
  it('counts zero hidden filters for default gallery state', () => {
    assert.equal(
      countHiddenGalleryFilters({
        mediaKindFilter: 'all',
        formatFilter: 'all',
        orientationFilter: 'all',
        ratingFilter: 0,
        tagFilter: 'all',
        activeSmartFilterCount: 0,
        onlyHumanFaces: false,
        activeAlbumId: null,
        hasActiveVisualSearch: false,
      }),
      0
    );
  });

  it('accurately sums all active hidden filters including smart filters, album, and visual search', () => {
    assert.equal(
      countHiddenGalleryFilters({
        mediaKindFilter: 'image',
        formatFilter: 'PNG',
        orientationFilter: 'portrait',
        ratingFilter: 4,
        tagFilter: 'travel',
        activeSmartFilterCount: 2,
        onlyHumanFaces: true,
        activeAlbumId: 'album-1',
        hasActiveVisualSearch: true,
      }),
      10
    );
  });

  it('shows selection bar only when items are selected or More controls are open', () => {
    assert.equal(shouldShowSelectionBar(0, false), false);
    assert.equal(shouldShowSelectionBar(1, false), true);
    assert.equal(shouldShowSelectionBar(0, true), true);
    assert.equal(shouldShowSelectionBar(3, true), true);
  });

  it('shows albums row when expanded or when an album is active', () => {
    assert.equal(shouldShowAlbumsRow(false, null), false);
    assert.equal(shouldShowAlbumsRow(true, null), true);
    assert.equal(shouldShowAlbumsRow(false, 'fav-trip'), true);
  });

  it('keeps visual search bar visible when opened or matches are active', () => {
    assert.equal(shouldShowVisualSearchBar(false, false), false);
    assert.equal(shouldShowVisualSearchBar(true, false), true);
    assert.equal(shouldShowVisualSearchBar(false, true), true);
  });

  it('formats a clean summary line for unfiltered and filtered states', () => {
    assert.equal(
      formatGallerySummaryLine({
        visibleCount: 24,
        totalCount: 24,
        itemNoun: 'photos',
        folderCount: 1,
        totalBytes: 2 * 1024 * 1024,
        starredCount: 3,
      }),
      '24 photos · 1 folder · 2.0 MB · 3 starred'
    );

    assert.equal(
      formatGallerySummaryLine({
        visibleCount: 5,
        totalCount: 24,
        itemNoun: 'items',
        folderCount: 3,
        otherFilesCount: 2,
        isPartialIndex: true,
      }),
      '5 of 24 items · 3 folders · 2 other files · Partial index'
    );
  });
});
