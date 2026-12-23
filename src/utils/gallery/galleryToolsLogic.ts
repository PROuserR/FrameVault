/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript smart filters, duplicate detection, and bulk rename helpers
 * shared by Local Folder Gallery and Online SMB Gallery.
 * Zero DOM dependencies so all logic runs directly under `tsx --test`.
 */

import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import { formatGalleryDate } from '@/utils/gallery/folderGalleryLogic';
import { sanitizeDownloadFilename } from '@/utils/smb/smbDownloadLogic';

export type GalleryDatePreset = 'all' | 'today' | '7d' | '30d' | 'year' | 'custom';
export type GallerySizePreset = 'all' | 'tiny' | 'small' | 'medium' | 'large';

export const DATE_FILTER_PRESETS: Array<{ value: GalleryDatePreset; label: string }> = [
  { value: 'all', label: 'Any Date' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'year', label: 'Last Year' },
  { value: 'custom', label: 'Custom Range' },
];

export const SIZE_FILTER_PRESETS: Array<{ value: GallerySizePreset; label: string }> = [
  { value: 'all', label: 'Any Size' },
  { value: 'tiny', label: 'Under 250 KB' },
  { value: 'small', label: '250 KB – 2 MB' },
  { value: 'medium', label: '2 MB – 10 MB' },
  { value: 'large', label: 'Over 10 MB' },
];

export interface SmartGalleryFilterState {
  datePreset: GalleryDatePreset;
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string; // YYYY-MM-DD or ''
  sizePreset: GallerySizePreset;
  tagFilters: string[];
}

export const DEFAULT_SMART_FILTER_STATE: SmartGalleryFilterState = {
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  sizePreset: 'all',
  tagFilters: [],
};

const DAY_MS = 86_400_000;
const KB = 1024;
const MB = 1024 * 1024;

function parseDateBoundaryMs(dateStr: string, endOfDay: boolean): number | null {
  const trimmed = (dateStr || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Checks whether a file modification timestamp matches a preset or custom date range.
 */
export function matchesGalleryDateFilter(
  timestampMs: number,
  options: {
    datePreset?: GalleryDatePreset;
    dateFrom?: string;
    dateTo?: string;
    nowMs?: number;
  }
): boolean {
  const preset = options.datePreset || 'all';
  if (preset === 'all') return true;
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return false;

  const nowMs = options.nowMs ?? Date.now();
  if (preset === 'today') {
    const now = new Date(nowMs);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return timestampMs >= startOfToday && timestampMs <= nowMs + DAY_MS;
  }
  if (preset === '7d') {
    return timestampMs >= nowMs - 7 * DAY_MS;
  }
  if (preset === '30d') {
    return timestampMs >= nowMs - 30 * DAY_MS;
  }
  if (preset === 'year') {
    return timestampMs >= nowMs - 365 * DAY_MS;
  }

  // Custom date range
  const fromMs = options.dateFrom ? parseDateBoundaryMs(options.dateFrom, false) : null;
  const toMs = options.dateTo ? parseDateBoundaryMs(options.dateTo, true) : null;
  if (fromMs === null && toMs === null) return true;
  if (fromMs !== null && timestampMs < fromMs) return false;
  if (toMs !== null && timestampMs > toMs) return false;
  return true;
}

/**
 * Checks whether a byte size matches a human-friendly size bucket preset.
 */
export function matchesGallerySizeFilter(
  sizeBytes: number,
  sizePreset: GallerySizePreset = 'all'
): boolean {
  if (!sizePreset || sizePreset === 'all') return true;
  const size = Math.max(0, Number(sizeBytes) || 0);
  switch (sizePreset) {
    case 'tiny':
      return size < 250 * KB;
    case 'small':
      return size >= 250 * KB && size < 2 * MB;
    case 'medium':
      return size >= 2 * MB && size < 10 * MB;
    case 'large':
      return size >= 10 * MB;
    default:
      return true;
  }
}

export function countActiveSmartFilters(state: Partial<SmartGalleryFilterState>): number {
  let count = 0;
  if (state.datePreset && state.datePreset !== 'all') {
    if (state.datePreset !== 'custom' || state.dateFrom || state.dateTo) {
      count += 1;
    }
  }
  if (state.sizePreset && state.sizePreset !== 'all') count += 1;
  if (Array.isArray(state.tagFilters) && state.tagFilters.length > 0) count += state.tagFilters.length;
  return count;
}

// ============================================================================
// Duplicate Detection
// ============================================================================

export type DuplicateMatchMode = 'exact' | 'size' | 'name';
export type DuplicateKeepStrategy = 'newest' | 'oldest' | 'largest' | 'smallest';

export interface DuplicateGroup {
  key: string;
  label: string;
  items: FolderGalleryItem[];
  reclaimableBytes: number;
}

export interface DuplicateReport {
  mode: DuplicateMatchMode;
  groups: DuplicateGroup[];
  duplicateItemCount: number; // Extra copies beyond 1 per group
  totalGroupedItems: number;
  reclaimableBytes: number;
}

/**
 * Normalizes a filename for duplicate detection by stripping extensions' copy suffixes
 * like ` (1)`, `_copy`, `-copy`, or ` copy 2` while preserving the extension.
 */
export function normalizeDuplicateFilename(filename: string): string {
  const clean = String(filename || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  const stem = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const ext = dotIdx > 0 ? clean.slice(dotIdx) : '';
  const strippedStem = stem
    .replace(/\s*\(\d+\)\s*$/g, '')
    .replace(/(?:[\s_-]+copy(?:\s*\d+)?)+$/g, '')
    .trim();
  return `${strippedStem || stem}${ext}`;
}

/**
 * Groups potential duplicate media items inside the loaded gallery without uploading files.
 */
export function detectGalleryDuplicates(
  items: FolderGalleryItem[],
  mode: DuplicateMatchMode = 'exact'
): DuplicateReport {
  const buckets = new Map<string, { label: string; items: FolderGalleryItem[] }>();

  for (const item of items) {
    const size = Math.max(0, Number(item.sizeBytes) || 0);
    const normName = normalizeDuplicateFilename(item.filename);

    let key = '';
    let label = '';
    if (mode === 'size') {
      if (size <= 0) continue;
      key = `size:${size}`;
      label = `${size.toLocaleString()} bytes`;
    } else if (mode === 'name') {
      if (!normName) continue;
      key = `name:${normName}`;
      label = normName;
    } else {
      // 'exact': same non-zero byte size + normalized filename
      if (size > 0) {
        key = `exact:${size}::${normName}`;
        label = `${normName} · ${size.toLocaleString()} B`;
      } else {
        key = `exact-name:${normName}`;
        label = normName;
      }
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(key, { label, items: [item] });
    }
  }

  const groups: DuplicateGroup[] = [];
  let duplicateItemCount = 0;
  let totalGroupedItems = 0;
  let totalReclaimable = 0;

  for (const [key, bucket] of buckets.entries()) {
    if (bucket.items.length < 2) continue;
    const sorted = [...bucket.items].sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
    const maxBytes = sorted.reduce((acc, it) => Math.max(acc, Math.max(0, it.sizeBytes || 0)), 0);
    const sumBytes = sorted.reduce((acc, it) => acc + Math.max(0, it.sizeBytes || 0), 0);
    const reclaimableBytes = Math.max(0, sumBytes - maxBytes);

    groups.push({
      key,
      label: bucket.label,
      items: sorted,
      reclaimableBytes,
    });
    duplicateItemCount += sorted.length - 1;
    totalGroupedItems += sorted.length;
    totalReclaimable += reclaimableBytes;
  }

  groups.sort((a, b) => {
    if (b.reclaimableBytes !== a.reclaimableBytes) return b.reclaimableBytes - a.reclaimableBytes;
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return a.label.localeCompare(b.label);
  });

  return {
    mode,
    groups,
    duplicateItemCount,
    totalGroupedItems,
    reclaimableBytes: totalReclaimable,
  };
}

/**
 * Returns the IDs of duplicate copies to select while preserving one keeper per group.
 */
export function selectDuplicateCopyIds(
  groups: DuplicateGroup[],
  keepStrategy: DuplicateKeepStrategy = 'newest'
): Set<string> {
  const removeIds = new Set<string>();
  for (const group of groups) {
    if (group.items.length < 2) continue;
    const sorted = [...group.items].sort((a, b) => {
      switch (keepStrategy) {
        case 'oldest':
          return (a.lastModified || 0) - (b.lastModified || 0);
        case 'largest':
          return (b.sizeBytes || 0) - (a.sizeBytes || 0);
        case 'smallest':
          return (a.sizeBytes || 0) - (b.sizeBytes || 0);
        case 'newest':
        default:
          return (b.lastModified || 0) - (a.lastModified || 0);
      }
    });
    for (let i = 1; i < sorted.length; i++) {
      removeIds.add(sorted[i].id);
    }
  }
  return removeIds;
}

// ============================================================================
// Bulk Rename Planner
// ============================================================================

export type BulkRenameCaseMode = 'keep' | 'lower' | 'upper' | 'kebab' | 'snake';

export interface BulkRenameConfig {
  template: string; // e.g. '{name}_{index3}' or '{date}_{folder}_{index2}'
  startNumber: number;
  findText: string;
  replaceText: string;
  caseSensitiveFind: boolean;
  caseMode: BulkRenameCaseMode;
}

export const DEFAULT_BULK_RENAME_CONFIG: BulkRenameConfig = {
  template: '{name}',
  startNumber: 1,
  findText: '',
  replaceText: '',
  caseSensitiveFind: false,
  caseMode: 'keep',
};

export interface BulkRenameEntry {
  id: string;
  originalFilename: string;
  nextFilename: string;
  originalRelativePath: string;
  nextRelativePath: string;
  changed: boolean;
  collisionResolved: boolean;
}

export interface BulkRenamePlan {
  entries: BulkRenameEntry[];
  changedCount: number;
  collisionCount: number;
}

function splitFilename(filename: string): { stem: string; ext: string } {
  const clean = String(filename || '').trim();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0) return { stem: clean || 'file', ext: '' };
  return {
    stem: clean.slice(0, dotIdx),
    ext: clean.slice(dotIdx),
  };
}

function applyCaseTransform(stem: string, mode: BulkRenameCaseMode): string {
  switch (mode) {
    case 'lower':
      return stem.toLowerCase();
    case 'upper':
      return stem.toUpperCase();
    case 'kebab':
      return stem
        .toLowerCase()
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    case 'snake':
      return stem
        .toLowerCase()
        .replace(/[\s-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    case 'keep':
    default:
      return stem;
  }
}

function replaceAllLiteral(
  source: string,
  findText: string,
  replaceText: string,
  caseSensitive: boolean
): string {
  if (!findText) return source;
  if (caseSensitive) {
    return source.split(findText).join(replaceText);
  }
  const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return source.replace(new RegExp(escaped, 'gi'), () => replaceText);
}

/**
 * Computes a collision-free, filesystem-safe bulk rename preview plan for selected items.
 */
export function buildBulkRenamePlan(
  items: FolderGalleryItem[],
  config: BulkRenameConfig
): BulkRenamePlan {
  const rawTemplate = (config.template || '{name}').trim() || '{name}';
  const startNum = Number.isFinite(config.startNumber) ? Math.max(0, Math.floor(config.startNumber)) : 1;
  const usedLowerByDir = new Map<string, Set<string>>();

  const entries: BulkRenameEntry[] = [];
  let changedCount = 0;
  let collisionCount = 0;

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const { stem: origStem, ext } = splitFilename(item.filename);
    const num = startNum + idx;
    const folderLeaf =
      item.subfolder && item.subfolder !== 'Root'
        ? item.subfolder.split('/').pop() || 'folder'
        : 'root';
    const dateStr = formatGalleryDate(item.lastModified);
    const safeDate = dateStr === '—' ? 'undated' : dateStr;

    const expanded = rawTemplate
      .replace(/\{index3\}/gi, String(num).padStart(3, '0'))
      .replace(/\{index2\}/gi, String(num).padStart(2, '0'))
      .replace(/\{index\}/gi, String(num))
      .replace(/\{name\}/gi, origStem)
      .replace(/\{date\}/gi, safeDate)
      .replace(/\{folder\}/gi, folderLeaf)
      .replace(/\{w\}/gi, String(item.width || 0))
      .replace(/\{h\}/gi, String(item.height || 0))
      .replace(/\{ext\}/gi, ext.replace(/^\./, ''));

    const replaced = replaceAllLiteral(
      expanded,
      config.findText,
      config.replaceText,
      Boolean(config.caseSensitiveFind)
    );
    const casedStem = applyCaseTransform(replaced, config.caseMode || 'keep');
    const safeStem = sanitizeDownloadFilename(casedStem, `file_${num}`).replace(/\.+$/, '') || `file_${num}`;
    const extFormatted = config.caseMode === 'upper' ? ext.toUpperCase() : config.caseMode === 'lower' || config.caseMode === 'kebab' || config.caseMode === 'snake' ? ext.toLowerCase() : ext;

    const rel = String(item.relativePath || item.filename).replace(/\\/g, '/');
    const slashIdx = rel.lastIndexOf('/');
    const dir = slashIdx >= 0 ? rel.slice(0, slashIdx) : '';
    const dirKey = dir.toLowerCase();

    let usedSet = usedLowerByDir.get(dirKey);
    if (!usedSet) {
      usedSet = new Set<string>();
      usedLowerByDir.set(dirKey, usedSet);
    }

    let candidateName = sanitizeDownloadFilename(`${safeStem}${extFormatted}`, item.filename);
    let collisionResolved = false;
    if (usedSet.has(candidateName.toLowerCase())) {
      collisionResolved = true;
      collisionCount += 1;
      let counter = 2;
      while (counter < 10000) {
        const nextTry = sanitizeDownloadFilename(`${safeStem}_${counter}${extFormatted}`, item.filename);
        if (!usedSet.has(nextTry.toLowerCase())) {
          candidateName = nextTry;
          break;
        }
        counter += 1;
      }
    }
    usedSet.add(candidateName.toLowerCase());

    const nextRelativePath = dir ? `${dir}/${candidateName}` : candidateName;
    const changed = candidateName !== item.filename;
    if (changed) changedCount += 1;

    entries.push({
      id: item.id,
      originalFilename: item.filename,
      nextFilename: candidateName,
      originalRelativePath: rel,
      nextRelativePath,
      changed,
      collisionResolved,
    });
  }

  return { entries, changedCount, collisionCount };
}

/**
 * Generates a safe shell rename script (.sh) so users can apply planned renames on disk.
 */
export function buildBulkRenameShellScript(plan: BulkRenamePlan): string {
  const escapePosix = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '# Generated by FrameVault Bulk Rename',
    '',
  ];
  for (const entry of plan.entries) {
    if (!entry.changed) continue;
    lines.push(
      `if [ -e ${escapePosix(entry.originalRelativePath)} ]; then mv -n -- ${escapePosix(entry.originalRelativePath)} ${escapePosix(entry.nextRelativePath)}; fi`
    );
  }
  lines.push('');
  return lines.join('\n');
}
