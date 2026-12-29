import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areHeaderFolderNavsEqual,
  buildHeaderBreadcrumbSegments,
  getHeaderUpFolderTarget,
  type HeaderFolderNavState,
} from '@/utils/core/headerBreadcrumbLogic';

const noopNavigate = () => {};

function makeNav(overrides: Partial<HeaderFolderNavState> = {}): HeaderFolderNavState {
  return {
    source: 'local',
    rootLabel: 'Curated_Atelier',
    currentFolderPath: '',
    browseMode: 'folders',
    totalCount: 6,
    itemNoun: 'items',
    onNavigateFolder: noopNavigate,
    ...overrides,
  };
}

test('buildHeaderBreadcrumbSegments renders FrameVault > Tab when outside gallery or no folder loaded', () => {
  const editorSegments = buildHeaderBreadcrumbSegments({
    activeTab: 'editor',
    tabLabel: 'Photo Editor',
    folderNav: makeNav({ currentFolderPath: '2026/Summer' }),
  });

  assert.deepEqual(editorSegments, [
    { id: 'home', label: 'FrameVault', kind: 'home', tabTarget: 'scraper', isCurrent: false },
    { id: 'studio-editor', label: 'Photo Editor', kind: 'studio', isCurrent: true },
  ]);

  const emptyGallerySegments = buildHeaderBreadcrumbSegments({
    activeTab: 'gallery',
    tabLabel: 'Gallery',
    folderNav: null,
  });

  assert.deepEqual(emptyGallerySegments, [
    { id: 'home', label: 'FrameVault', kind: 'home', tabTarget: 'scraper', isCurrent: false },
    { id: 'studio-gallery', label: 'Gallery', kind: 'studio', isCurrent: true },
  ]);
});

test('buildHeaderBreadcrumbSegments builds clickable FrameVault > Gallery > folder > subfolder chain', () => {
  const rootOnly = buildHeaderBreadcrumbSegments({
    activeTab: 'gallery',
    tabLabel: 'Gallery',
    folderNav: makeNav(),
  });

  assert.deepEqual(rootOnly, [
    { id: 'home', label: 'FrameVault', kind: 'home', tabTarget: 'scraper', isCurrent: false },
    { id: 'studio-gallery', label: 'Gallery', kind: 'studio', folderPath: '', isCurrent: false },
    { id: 'folder-root', label: 'Curated_Atelier', kind: 'folder', folderPath: '', isCurrent: true },
  ]);

  const nested = buildHeaderBreadcrumbSegments({
    activeTab: 'gallery',
    tabLabel: 'Gallery',
    folderNav: makeNav({ currentFolderPath: '2026/Exhibitions/Portraits' }),
  });

  assert.deepEqual(
    nested.map((s) => ({ label: s.label, folderPath: s.folderPath, isCurrent: s.isCurrent })),
    [
      { label: 'FrameVault', folderPath: undefined, isCurrent: false },
      { label: 'Gallery', folderPath: '', isCurrent: false },
      { label: 'Curated_Atelier', folderPath: '', isCurrent: false },
      { label: '2026', folderPath: '2026', isCurrent: false },
      { label: 'Exhibitions', folderPath: '2026/Exhibitions', isCurrent: false },
      { label: 'Portraits', folderPath: '2026/Exhibitions/Portraits', isCurrent: true },
    ]
  );
});

test('buildHeaderBreadcrumbSegments shows clickable root + flat summary leaf in All mode', () => {
  const flatSegments = buildHeaderBreadcrumbSegments({
    activeTab: 'gallery',
    tabLabel: 'Gallery',
    folderNav: makeNav({
      source: 'smb',
      rootLabel: 'NAS_Media',
      browseMode: 'flat',
      totalCount: 42,
      itemNoun: 'photos',
    }),
  });

  assert.deepEqual(flatSegments, [
    { id: 'home', label: 'FrameVault', kind: 'home', tabTarget: 'scraper', isCurrent: false },
    { id: 'studio-gallery', label: 'Gallery', kind: 'studio', folderPath: '', isCurrent: false },
    { id: 'folder-root', label: 'NAS_Media', kind: 'folder', folderPath: '', isCurrent: false },
    { id: 'flat-summary', label: 'All 42 photos', kind: 'flat-summary', isCurrent: true },
  ]);
});

test('getHeaderUpFolderTarget resolves parent paths cleanly across folder and flat modes', () => {
  assert.equal(getHeaderUpFolderTarget(null), null);
  assert.equal(getHeaderUpFolderTarget(makeNav({ currentFolderPath: '' })), null);
  assert.equal(getHeaderUpFolderTarget(makeNav({ currentFolderPath: '2026' })), '');
  assert.equal(
    getHeaderUpFolderTarget(makeNav({ currentFolderPath: '2026/Summer/Day1' })),
    '2026/Summer'
  );
  assert.equal(
    getHeaderUpFolderTarget(makeNav({ currentFolderPath: '2026', browseMode: 'flat' })),
    ''
  );
});

test('areHeaderFolderNavsEqual detects identical and changed snapshots', () => {
  const a = makeNav();
  const b = makeNav();
  assert.equal(areHeaderFolderNavsEqual(null, null), true);
  assert.equal(areHeaderFolderNavsEqual(a, null), false);
  assert.equal(areHeaderFolderNavsEqual(a, b), true);
  assert.equal(areHeaderFolderNavsEqual(a, makeNav({ currentFolderPath: '2026' })), false);
  assert.equal(areHeaderFolderNavsEqual(a, makeNav({ source: 'smb' })), false);
});
