import {
  ARTISTIC_SAMPLE_COLLECTION,
  type ArtisticSampleAsset,
} from '@/utils/gallery/artisticGalleryAssets';
import type { FolderGalleryItem } from '@/utils/gallery/folderGalleryLogic';
import {
  classifyResolution,
  detectFormat,
  type ScrapedImage,
} from '@/utils/scraper/scraperLogic';

export interface DropFileWithPath {
  file: File;
  relativePath: string;
}

export const SAMPLE_FOLDER_BLUEPRINT: ArtisticSampleAsset[] = ARTISTIC_SAMPLE_COLLECTION;

async function readAllDirectoryEntries(
  reader: FileSystemDirectoryReader
): Promise<FileSystemEntry[]> {
  const entries: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    entries.push(...batch);
  }
  return entries;
}

export async function collectDroppedEntryFiles(
  entry: FileSystemEntry,
  parentPath: string
): Promise<DropFileWithPath[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
    return [{ file, relativePath: rel }];
  }
  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nextPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const results: DropFileWithPath[] = [];
    for (const child of children) {
      const nested = await collectDroppedEntryFiles(child, nextPath);
      results.push(...nested);
    }
    return results;
  }
  return [];
}

export function toScrapedImages(items: FolderGalleryItem[]): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: 'Local Folder Master',
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}
