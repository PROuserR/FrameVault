/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface FolderFileLike {
  name: string;
  type?: string;
  webkitRelativePath?: string;
  size?: number;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i;

export function isSupportedImageFile(file: FolderFileLike): boolean {
  if (!file || typeof file.name !== 'string') return false;
  if (file.type && file.type.toLowerCase().startsWith('image/')) {
    return true;
  }
  return IMAGE_EXT_REGEX.test(file.name);
}

export function getRelativePath(file: FolderFileLike): string {
  const raw = (file.webkitRelativePath || file.name || '').trim();
  return raw.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function filterFolderImageFiles<T extends FolderFileLike>(files: Iterable<T> | ArrayLike<T>): T[] {
  const list = Array.from(files as ArrayLike<T>);
  return list
    .filter((file) => {
      if (!isSupportedImageFile(file)) return false;
      // Ignore macOS AppleDouble / hidden metadata files like ._photo.jpg
      if (file.name.startsWith('._')) return false;
      return true;
    })
    .sort((a, b) => getRelativePath(a).localeCompare(getRelativePath(b)));
}

export function getFolderRootLabel(files: FolderFileLike[]): string {
  for (const file of files) {
    const rel = getRelativePath(file);
    const parts = rel.split('/').filter(Boolean);
    if (parts.length > 1) return parts[0];
  }
  return 'Selected Folder';
}

export function getSubfolderCount(files: FolderFileLike[]): number {
  const folders = new Set<string>();
  for (const file of files) {
    const rel = getRelativePath(file);
    const parts = rel.split('/').filter(Boolean);
    if (parts.length > 2) {
      // Exclude root folder and filename
      folders.add(parts.slice(1, -1).join('/'));
    }
  }
  return folders.size;
}

export function formatRelativeSubfolderLabel(file: FolderFileLike): string {
  const rel = getRelativePath(file);
  const parts = rel.split('/').filter(Boolean);
  if (parts.length <= 2) return '';
  return parts.slice(1, -1).join(' / ');
}

export function stripImageExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '') || filename;
}

export function pickRandomIndex(
  length: number,
  excludeIndex = -1,
  rng: () => number = Math.random
): number {
  if (length <= 0) return -1;
  if (length === 1) return 0;

  const clampedRng = () => Math.min(0.999999999, Math.max(0, rng()));
  if (excludeIndex >= 0 && excludeIndex < length) {
    const pick = Math.floor(clampedRng() * (length - 1));
    return pick >= excludeIndex ? pick + 1 : pick;
  }
  return Math.floor(clampedRng() * length);
}
