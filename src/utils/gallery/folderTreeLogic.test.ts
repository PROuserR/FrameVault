import test from 'node:test';
import assert from 'node:assert/strict';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import {
  buildFolderTree,
  buildLocalFolderSeeds,
  collectAllExpandableFolderPaths,
  collectVisibleOtherFiles,
  countFolderTreeNodes,
  extractLocalFileExtension,
  filterChildFoldersByQuery,
  filterItemsForFolderView,
  findFolderNode,
  formatFolderMetaSummary,
  getAncestorFolderPaths,
  getDefaultExpandedFolderPaths,
  getFolderBreadcrumbs,
  getParentFolderPath,
  indexItemsByFolder,
  normalizeFolderNodePath,
} from '@/utils/gallery/folderTreeLogic';

function makeItem(
  id: string,
  filename: string,
  subfolder: string,
  sizeBytes = 1000,
  thumb = `/thumb/${id}.webp`
): FolderGalleryItem {
  return {
    id,
    filename,
    relativePath: subfolder === 'Root' ? filename : `${subfolder}/${filename}`,
    subfolder,
    previewUrl: `/full/${id}.jpg`,
    thumbnailUrl: thumb,
    width: 1200,
    height: 900,
    sizeBytes,
    lastModified: 1730000000000,
    format: 'JPG',
    starred: false,
    rotationDeg: 0,
  };
}

test('normalizeFolderNodePath canonicalizes root and nested folder paths', () => {
  assert.equal(normalizeFolderNodePath(''), '');
  assert.equal(normalizeFolderNodePath('Root'), '');
  assert.equal(normalizeFolderNodePath('/'), '');
  assert.equal(normalizeFolderNodePath('\\2026\\Summer\\'), '2026/Summer');
  assert.equal(normalizeFolderNodePath('./Trips/Day 1/'), 'Trips/Day 1');
});

test('buildFolderTree creates intermediate parent folders, aggregates recursive counts/sizes, sorts naturally, and caps cover URLs at 4', () => {
  const items = [
    makeItem('1', 'root.jpg', 'Root', 100),
    makeItem('2', 'a.jpg', '2026/Day 10', 200),
    makeItem('3', 'b.jpg', '2026/Day 2', 300),
    makeItem('4', 'c.jpg', '2026/Day 1', 400),
    makeItem('5', 'd.jpg', '2026/Day 1', 500),
    makeItem('6', 'e.jpg', '2026/Day 1', 600),
    makeItem('7', 'f.jpg', 'Portraits', 700),
  ];

  const tree = buildFolderTree(items, 'Photos');
  assert.equal(tree.name, 'Photos');
  assert.equal(tree.directCount, 1);
  assert.equal(tree.totalCount, 7);
  assert.equal(tree.totalBytes, 2800);
  assert.equal(tree.subfolderCount, 2);
  assert.deepEqual(
    tree.children.map((c) => c.name),
    ['2026', 'Portraits']
  );

  const yearNode = findFolderNode(tree, '2026');
  assert.ok(yearNode);
  assert.equal(yearNode.directCount, 0);
  assert.equal(yearNode.totalCount, 5);
  assert.equal(yearNode.totalBytes, 2000);
  assert.equal(yearNode.subfolderCount, 3);
  assert.deepEqual(
    yearNode.children.map((c) => c.name),
    ['Day 1', 'Day 2', 'Day 10']
  );
  assert.equal(yearNode.coverUrls.length, 4);

  const day1 = findFolderNode(tree, '2026/Day 1');
  assert.ok(day1);
  assert.equal(day1.directCount, 3);
  assert.equal(day1.totalCount, 3);
  assert.equal(day1.coverUrls.length, 3);

  assert.equal(findFolderNode(tree, 'DoesNotExist'), null);
});

test('breadcrumbs, parent navigation, and ancestor expansion handle root and deep paths', () => {
  assert.deepEqual(getFolderBreadcrumbs('', 'Photos'), [{ label: 'Photos', path: '' }]);
  assert.deepEqual(getFolderBreadcrumbs('2026/Summer/Beach', 'Photos'), [
    { label: 'Photos', path: '' },
    { label: '2026', path: '2026' },
    { label: 'Summer', path: '2026/Summer' },
    { label: 'Beach', path: '2026/Summer/Beach' },
  ]);

  assert.equal(getParentFolderPath(''), null);
  assert.equal(getParentFolderPath('2026'), '');
  assert.equal(getParentFolderPath('2026/Summer/Beach'), '2026/Summer');

  assert.deepEqual(getAncestorFolderPaths(''), []);
  assert.deepEqual(getAncestorFolderPaths('2026/Summer/Beach'), ['', '2026', '2026/Summer']);

  const tree = buildFolderTree([makeItem('1', 'a.jpg', '2026/Summer/Beach')], 'Photos');
  const expanded = getDefaultExpandedFolderPaths(tree, 1);
  assert.equal(expanded.has(''), true);
  assert.equal(expanded.has('2026'), false);
});

test('filterItemsForFolderView separates direct folder items, nested descendants, and flat view', () => {
  const items = [
    makeItem('1', 'root.jpg', 'Root'),
    makeItem('2', 'year.jpg', '2026'),
    makeItem('3', 'summer.jpg', '2026/Summer'),
    makeItem('4', 'portrait.jpg', 'Portraits'),
  ];

  // Explorer mode: only direct files inside root
  assert.deepEqual(
    filterItemsForFolderView(items, { currentFolderPath: '', mode: 'folders' }).map((i) => i.id),
    ['1']
  );

  // Explorer mode: only direct files inside 2026
  assert.deepEqual(
    filterItemsForFolderView(items, { currentFolderPath: '2026', mode: 'folders' }).map((i) => i.id),
    ['2']
  );

  // Explorer mode with nested enabled
  assert.deepEqual(
    filterItemsForFolderView(items, {
      currentFolderPath: '2026',
      mode: 'folders',
      includeNestedInFolder: true,
    }).map((i) => i.id),
    ['2', '3']
  );

  // Flat mode shows everything
  assert.deepEqual(
    filterItemsForFolderView(items, { currentFolderPath: '2026', mode: 'flat' }).map((i) => i.id),
    ['1', '2', '3', '4']
  );
});

test('filterChildFoldersByQuery and formatFolderMetaSummary behave predictably', () => {
  const tree = buildFolderTree(
    [
      makeItem('1', 'a.jpg', '2026'),
      makeItem('2', 'b.jpg', '2026/Summer'),
      makeItem('3', 'c.jpg', '2026/Winter'),
      makeItem('4', 'd.jpg', 'Portraits'),
    ],
    'Photos'
  );
  const year = findFolderNode(tree, '2026')!;
  assert.equal(formatFolderMetaSummary(year), '2 folders · 1 direct · 3 total');
  assert.equal(
    formatFolderMetaSummary(findFolderNode(tree, 'Portraits')!),
    '1 photo'
  );
  assert.deepEqual(
    filterChildFoldersByQuery(year, 'sum').map((c) => c.name),
    ['Summer']
  );
});

test('buildFolderTree seeds empty, non-image-only, skipped, and truncated folders with accurate counts', () => {
  const items = [makeItem('1', 'a.jpg', 'Photos', 500)];
  const tree = buildFolderTree(items, 'Share', [
    { path: 'EmptyFolder', directImageCount: 0, directOtherFileCount: 0, directBytes: 0 },
    { path: 'Docs', directImageCount: 0, directOtherFileCount: 4, directBytes: 12000 },
    { path: 'Private', directImageCount: 0, directOtherFileCount: 0, directBytes: 0, skipped: true },
    {
      path: 'HugeArchive/2025',
      directImageCount: 1500,
      directOtherFileCount: 2,
      directBytes: 9_000_000,
      truncated: true,
      coverUrls: ['/thumb/seed-1.webp', '/thumb/seed-2.webp'],
    },
  ]);

  assert.equal(countFolderTreeNodes(tree), 6); // 6 folders excluding root
  assert.equal(tree.totalCount, 1501);
  assert.equal(tree.totalOtherFileCount, 6);
  assert.equal(tree.totalBytes, 9_012_500);

  const emptyNode = findFolderNode(tree, 'EmptyFolder');
  assert.ok(emptyNode);
  assert.equal(formatFolderMetaSummary(emptyNode), 'Empty');

  const docsNode = findFolderNode(tree, 'Docs');
  assert.ok(docsNode);
  assert.equal(docsNode.totalOtherFileCount, 4);
  assert.equal(formatFolderMetaSummary(docsNode), '4 files');

  const skippedNode = findFolderNode(tree, 'Private');
  assert.ok(skippedNode);
  assert.equal(skippedNode.folderSkipped, true);
  assert.equal(formatFolderMetaSummary(skippedNode), 'Access restricted');

  const hugeNode = findFolderNode(tree, 'HugeArchive/2025');
  assert.ok(hugeNode);
  assert.equal(hugeNode.folderTruncated, true);
  assert.deepEqual(hugeNode.coverUrls, ['/thumb/seed-1.webp', '/thumb/seed-2.webp']);

  const parentHuge = findFolderNode(tree, 'HugeArchive');
  assert.ok(parentHuge);
  assert.equal(parentHuge.totalCount, 1500);
  assert.equal(parentHuge.totalOtherFileCount, 2);
  assert.deepEqual(parentHuge.coverUrls, ['/thumb/seed-1.webp', '/thumb/seed-2.webp']);
});

test('indexItemsByFolder groups gallery items by normalized folder path in O(1) lookup map', () => {
  const items = [
    makeItem('1', 'root.jpg', 'Root'),
    makeItem('2', 'a.jpg', '2026/Summer'),
    makeItem('3', 'b.jpg', '2026/Summer'),
    makeItem('4', 'c.jpg', 'Portraits'),
  ];
  const index = indexItemsByFolder(items);
  assert.deepEqual(index.get('')?.map((i) => i.id), ['1']);
  assert.deepEqual(index.get('2026/Summer')?.map((i) => i.id), ['2', '3']);
  assert.deepEqual(index.get('Portraits')?.map((i) => i.id), ['4']);
  assert.equal(index.get('Missing'), undefined);
});

test('buildFolderTree excludes video and audio items from folder coverUrls mosaic', () => {
  const items: FolderGalleryItem[] = [
    {
      ...makeItem('v1', 'clip.mp4', 'Trips', 5000, '/thumb/v1.webp'),
      mediaKind: 'video',
      format: 'MP4',
    },
    {
      ...makeItem('a1', 'song.mp3', 'Trips', 3000, '/thumb/a1.webp'),
      mediaKind: 'audio',
      format: 'MP3',
    },
    {
      ...makeItem('i1', 'sunset.jpg', 'Trips', 2000, '/thumb/i1.webp'),
      mediaKind: 'image',
      format: 'JPG',
    },
  ];

  const tree = buildFolderTree(items, 'Library');
  const trips = findFolderNode(tree, 'Trips');
  assert.ok(trips);
  assert.equal(trips.totalCount, 3);
  assert.deepEqual(trips.coverUrls, ['/thumb/i1.webp']);
  assert.deepEqual(tree.coverUrls, ['/thumb/i1.webp']);
});

test('extractLocalFileExtension handles standard, multi-dot, dotfiles, and extensionless files', () => {
  assert.equal(extractLocalFileExtension('notes.txt'), 'TXT');
  assert.equal(extractLocalFileExtension('archive/spec.v2.pdf'), 'PDF');
  assert.equal(extractLocalFileExtension('README'), 'FILE');
  assert.equal(extractLocalFileExtension('.gitignore'), 'FILE');
  assert.equal(extractLocalFileExtension('trailing.'), 'FILE');
});

test('buildLocalFolderSeeds sums non-media bytes with media bytes and reveals non-media-only nested folders', () => {
  const media = [makeItem('1', 'photo.jpg', '2026', 1000)];
  const otherFiles = [
    { filename: 'notes.txt', ext: 'TXT', subfolder: '2026', sizeBytes: 250 },
    { filename: 'spec.pdf', ext: 'PDF', subfolder: 'Docs/Specs', sizeBytes: 500 },
    { filename: 'data.json', ext: 'JSON', subfolder: 'Docs/Specs', sizeBytes: 300 },
  ];

  const tree = buildFolderTree(media, 'LocalRoot', buildLocalFolderSeeds(otherFiles));
  assert.equal(tree.totalCount, 1);
  assert.equal(tree.totalOtherFileCount, 3);
  assert.equal(tree.totalBytes, 2050);

  const year = findFolderNode(tree, '2026');
  assert.ok(year);
  assert.equal(year.directCount, 1);
  assert.equal(year.directOtherFileCount, 1);
  assert.equal(year.totalBytes, 1250);

  const specs = findFolderNode(tree, 'Docs/Specs');
  assert.ok(specs);
  assert.equal(specs.directCount, 0);
  assert.equal(specs.totalOtherFileCount, 2);
  assert.equal(specs.totalBytes, 800);
  assert.equal(formatFolderMetaSummary(specs), '2 files');

  const expandable = collectAllExpandableFolderPaths(tree);
  assert.deepEqual(Array.from(expandable).sort(), ['', 'Docs']);
});

test('collectVisibleOtherFiles filters direct, nested, flat, and search queries accurately', () => {
  const otherFiles = [
    { filename: 'readme.txt', ext: 'TXT', subfolder: '' },
    { filename: 'lighting.md', ext: 'MD', subfolder: '2026' },
    { filename: 'camera_list.csv', ext: 'CSV', subfolder: '2026/Light & Glass' },
    { filename: 'contract.pdf', ext: 'PDF', subfolder: 'Docs' },
  ];

  assert.deepEqual(
    collectVisibleOtherFiles(otherFiles, { currentFolderPath: '', mode: 'folders' }).map((f) => f.filename),
    ['readme.txt']
  );
  assert.deepEqual(
    collectVisibleOtherFiles(otherFiles, { currentFolderPath: '2026', mode: 'folders' }).map((f) => f.filename),
    ['lighting.md']
  );
  assert.deepEqual(
    collectVisibleOtherFiles(otherFiles, {
      currentFolderPath: '2026',
      mode: 'folders',
      includeNestedInFolder: true,
    }).map((f) => f.filename),
    ['lighting.md', 'camera_list.csv']
  );
  assert.deepEqual(
    collectVisibleOtherFiles(otherFiles, {
      currentFolderPath: '2026',
      mode: 'flat',
      query: 'csv',
    }).map((f) => f.filename),
    ['camera_list.csv']
  );
});
