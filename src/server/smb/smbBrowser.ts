/**
 * SMB share probing, multi-page QueryDirectory enumeration, and BFS tree browsing.
 */
import pLimit from 'p-limit';
import {
  DEFAULT_COMMON_SMB_SHARES,
  DEFAULT_SMB_MAX_DIRS,
  DEFAULT_SMB_MAX_IMAGES,
  DEFAULT_SMB_MAX_OTHER_FILES,
  HARD_CAP_SMB_MAX_DIRS,
  HARD_CAP_SMB_MAX_IMAGES,
  HARD_CAP_SMB_MAX_OTHER_FILES,
  classifySmbDirectoryEntries,
  isHiddenOrSystemSmbPath,
  normalizeSmbShareName,
  normalizeSmbSubPath,
  type RawSmbDirectoryEntry,
  type SmbRemoteFileRecord,
  type SmbRemoteFolderRecord,
  type SmbRemoteImageRecord,
  type SmbShareProbeResult,
} from '@/utils/smb/smbGalleryLogic.ts';
import {
  SMB2_ACCESS_READ_LIST,
  SMB2_CMD_CLOSE,
  SMB2_CMD_CREATE,
  SMB2_CMD_QUERY_DIRECTORY,
  SMB2_CREATE_DISP_OPEN,
  SMB2_FILE_ATTR_DIRECTORY,
  SMB_MAX_ENTRIES_PER_DIR,
  SMB2_SHARE_ACCESS_ALL,
  SMB2_STATUS_NO_MORE_FILES,
  SMB2_STATUS_NO_SUCH_FILE,
  SMB_DIR_WALK_CONCURRENCY,
  filetimeToUnixMs,
  getSmbStatusCode,
  isEmptySmbDirectoryError,
  type SmbBrowseResult,
  type SmbTreeDirectoryReader,
} from './smbTypes';

import {
  assertValidSmbTarget,
  createConnectedSmbClient,
  createOrUpdateSmbSession,
  formatFriendlySmbError,
  getSmbSession,
  withPooledSmbTree,
} from './smbSessions';

export async function readAllSmbDirectoryEntries(
  tree: SmbTreeDirectoryReader,
  smbDirArg = ''
): Promise<{ entries: RawSmbDirectoryEntry[]; truncated: boolean }> {
  if (typeof tree.request !== 'function') {
    try {
      const entries = (await tree.readDirectory(smbDirArg)) as RawSmbDirectoryEntry[];
      return { entries: Array.isArray(entries) ? entries : [], truncated: false };
    } catch (dirErr) {
      if (isEmptySmbDirectoryError(dirErr)) return { entries: [], truncated: false };
      throw dirErr;
    }
  }

  const normalizedWinPath = smbDirArg.replace(/\//g, '\\').replace(/^\\+|\\+$/g, '');
  const pathBuf = Buffer.from(normalizedWinPath, 'ucs2');
  const openRes = await tree.request(
    { type: SMB2_CMD_CREATE },
    {
      buffer: pathBuf,
      desiredAccess: SMB2_ACCESS_READ_LIST,
      fileAttributes: SMB2_FILE_ATTR_DIRECTORY,
      shareAccess: SMB2_SHARE_ACCESS_ALL,
      createDisposition: SMB2_CREATE_DISP_OPEN,
      createOptions: 0,
      nameOffset: 0x0078,
      createContextsOffset: 0x007a + pathBuf.length,
    }
  );
  const fileId = openRes.body?.fileId;
  if (!fileId) {
    return { entries: [], truncated: false };
  }

  const patternBuf = Buffer.from('*', 'ucs2');
  const allEntries: RawSmbDirectoryEntry[] = [];
  const seenKeys = new Set<string>();
  let truncated = false;

  try {
    while (allEntries.length < SMB_MAX_ENTRIES_PER_DIR) {
      let pageEntries: RawSmbDirectoryEntry[] = [];
      try {
        const qRes = await tree.request(
          { type: SMB2_CMD_QUERY_DIRECTORY },
          {
            fileId,
            flags: 0,
            fileIndex: 0,
            outputBufferLength: 0x00010000,
            buffer: patternBuf,
          }
        );
        pageEntries = Array.isArray(qRes.data) ? qRes.data : [];
      } catch (qErr) {
        if (isEmptySmbDirectoryError(qErr) || getSmbStatusCode(qErr) === SMB2_STATUS_NO_MORE_FILES) {
          break;
        }
        throw qErr;
      }

      if (pageEntries.length === 0) break;

      let addedThisPage = 0;
      for (const entry of pageEntries) {
        const rawName = entry?.filename || '';
        if (!rawName || rawName === '.' || rawName === '..') continue;
        const fileIdHint = (entry as { fileId?: string })?.fileId || '';
        const dedupeKey = `${fileIdHint}|${rawName}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
        allEntries.push(entry);
        addedThisPage++;
        if (allEntries.length >= SMB_MAX_ENTRIES_PER_DIR) {
          truncated = true;
          break;
        }
      }

      // Guard against non-compliant servers repeating the same page indefinitely
      if (addedThisPage === 0) break;
    }
  } finally {
    try {
      await tree.request({ type: SMB2_CMD_CLOSE }, { fileId });
    } catch {
      // ignore close failure
    }
  }

  return { entries: allEntries, truncated };
}

/**
 * Probes a list of candidate SMB share names on a host to see which shares are mounted & readable.
 */
export async function probeSmbShares(params: {
  host: string;
  port?: number;
  domain?: string;
  username?: string;
  password?: string;
  candidateShares?: string[];
}): Promise<SmbShareProbeResult[]> {
  const { host, port } = assertValidSmbTarget(params.host, params.port ?? 445);
  const candidates = Array.from(
    new Set(
      (params.candidateShares && params.candidateShares.length > 0
        ? params.candidateShares
        : [...DEFAULT_COMMON_SMB_SHARES]
      )
        .map((s) => {
          try {
            return normalizeSmbShareName(s);
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    )
  ).slice(0, 20);

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain: (params.domain || '').trim(),
    username: (params.username || '').trim() || 'guest',
    password: params.password || '',
  });

  const results: SmbShareProbeResult[] = [];
  try {
    for (const shareName of candidates) {
      try {
        const tree = await session.connectTree(shareName);
        let entries: RawSmbDirectoryEntry[] = [];
        try {
          const paged = await readAllSmbDirectoryEntries(tree as unknown as SmbTreeDirectoryReader, '');
          entries = paged.entries;
        } catch (dirErr) {
          if (!isEmptySmbDirectoryError(dirErr)) throw dirErr;
        }
        const classified = classifySmbDirectoryEntries(entries);
        try {
          await tree.disconnect();
        } catch {
          // ignore
        }
        results.push({
          share: shareName,
          accessible: true,
          sampleImageCount: classified.imageCount,
          sampleFolderCount: classified.folderCount,
        });
      } catch (err) {
        results.push({
          share: shareName,
          accessible: false,
          sampleImageCount: 0,
          sampleFolderCount: 0,
          error: formatFriendlySmbError(err),
        });
      }
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  return results;
}

/**
 * Walks an SMB tree in **Breadth-First Search (BFS)** order with bounded concurrency and
 * multi-page `QueryDirectory` enumeration so ALL top-level folders, nested subfolders,
 * empty folders, non-image files, and huge directories are discovered accurately without
 * stopping early after the first 2 busy folders.
 */
export async function walkSmbDirectoryTree(
  tree: SmbTreeDirectoryReader,
  startSubPath = '',
  options: {
    recursive?: boolean;
    maxImages?: number;
    maxDirs?: number;
    maxOtherFiles?: number;
    includeOtherFiles?: boolean;
    concurrency?: number;
  } = {}
): Promise<{
  items: SmbRemoteImageRecord[];
  otherFiles: SmbRemoteFileRecord[];
  folders: SmbRemoteFolderRecord[];
  scannedDirs: number;
  totalFolders: number;
  truncated: boolean;
  foldersTruncated: boolean;
}> {
  const recursive = options.recursive ?? true;
  const includeOtherFiles = options.includeOtherFiles ?? true;
  const maxImages = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_IMAGES, Number(options.maxImages || DEFAULT_SMB_MAX_IMAGES))
  );
  const maxDirs = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_DIRS, Number(options.maxDirs || DEFAULT_SMB_MAX_DIRS))
  );
  const maxOtherFiles = Math.max(
    0,
    Math.min(
      HARD_CAP_SMB_MAX_OTHER_FILES,
      Number(options.maxOtherFiles ?? DEFAULT_SMB_MAX_OTHER_FILES)
    )
  );
  const concurrency = Math.max(
    1,
    Math.min(6, Number(options.concurrency || (typeof tree.request === 'function' ? SMB_DIR_WALK_CONCURRENCY : 1)))
  );

  const collected: SmbRemoteImageRecord[] = [];
  const collectedOtherFiles: SmbRemoteFileRecord[] = [];
  const folders: SmbRemoteFolderRecord[] = [];
  const visitedDirs = new Set<string>();
  const cleanStart = (startSubPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  let scannedDirs = 0;
  let truncated = false;
  let foldersTruncated = false;

  const queue: string[] = [cleanStart];
  visitedDirs.add(cleanStart.toLowerCase());
  const limit = pLimit(concurrency);

  while (queue.length > 0) {
    if (scannedDirs >= maxDirs) {
      foldersTruncated = true;
      truncated = true;
      break;
    }

    // Drain current BFS level in bounded parallel batches so all sibling folders are visited fairly
    const remainingDirBudget = maxDirs - scannedDirs;
    const batch = queue.splice(0, Math.min(queue.length, remainingDirBudget));
    if (queue.length > 0 && batch.length >= remainingDirBudget) {
      foldersTruncated = true;
      truncated = true;
    }

    const levelResults = await Promise.all(
      batch.map((currentRelPath) =>
        limit(async () => {
          scannedDirs++;
          const smbDirArg = currentRelPath ? currentRelPath.replace(/\//g, '\\') : '';
          let entries: RawSmbDirectoryEntry[] = [];
          let dirReadTruncated = false;
          let skipped = false;
          let errorText: string | undefined;

          try {
            const res = await readAllSmbDirectoryEntries(tree, smbDirArg);
            entries = res.entries;
            dirReadTruncated = res.truncated;
          } catch (dirErr) {
            if (!isEmptySmbDirectoryError(dirErr)) {
              skipped = true;
              errorText = formatFriendlySmbError(dirErr);
            }
          }

          return {
            currentRelPath,
            entries,
            dirReadTruncated,
            skipped,
            errorText,
          };
        })
      )
    );

    const nextLevelDirs: string[] = [];

    for (const dirRes of levelResults) {
      const { currentRelPath, entries, dirReadTruncated, skipped, errorText } = dirRes;
      const slashIdx = currentRelPath.lastIndexOf('/');
      const folderName = currentRelPath
        ? slashIdx === -1
          ? currentRelPath
          : currentRelPath.slice(slashIdx + 1)
        : '';
      const parentPath = currentRelPath
        ? slashIdx === -1
          ? ''
          : currentRelPath.slice(0, slashIdx)
        : '';

      if (skipped) {
        if (currentRelPath) {
          folders.push({
            path: currentRelPath,
            name: folderName,
            parentPath,
            directImageCount: 0,
            directOtherFileCount: 0,
            directSubfolderCount: 0,
            directBytes: 0,
            skipped: true,
            error: errorText,
          });
        }
        continue;
      }

      const remainingImages = Math.max(0, maxImages - collected.length);
      const remainingOther = includeOtherFiles
        ? Math.max(0, maxOtherFiles - collectedOtherFiles.length)
        : 0;

      // Classify with full remaining count; even when remainingImages is 0, keep accurate counts,
      // folder structure, and up to 4 cover paths per folder!
      const classified = classifySmbDirectoryEntries(
        entries,
        currentRelPath,
        remainingImages,
        Date.now(),
        remainingOther
      );

      if (classified.images.length > 0) {
        collected.push(...classified.images);
      }
      if (includeOtherFiles && classified.otherFiles.length > 0) {
        collectedOtherFiles.push(...classified.otherFiles);
      }
      if (classified.truncated || dirReadTruncated) {
        truncated = true;
      }

      // Preserve up to 4 IMAGE cover paths per folder (never videos/audio) even when global maxImages was already reached
      let coverPaths: string[] | undefined;
      const directImageCovers = classified.images.filter(
        (img) => !img.mediaKind || img.mediaKind === 'image'
      );
      if (directImageCovers.length > 0) {
        coverPaths = directImageCovers.slice(0, 4).map((img) => img.relativePath);
      } else if (classified.imageCount > 0 && remainingImages === 0) {
        const previewOnly = classifySmbDirectoryEntries(entries, currentRelPath, 16, Date.now(), 0);
        const imageOnlyCovers = previewOnly.images.filter(
          (img) => !img.mediaKind || img.mediaKind === 'image'
        );
        if (imageOnlyCovers.length > 0) {
          coverPaths = imageOnlyCovers.slice(0, 4).map((img) => img.relativePath);
        }
      }

      if (currentRelPath) {
        folders.push({
          path: currentRelPath,
          name: folderName,
          parentPath,
          directImageCount: classified.imageCount,
          directOtherFileCount: classified.otherFileCount,
          directSubfolderCount: classified.folderCount,
          directBytes: classified.totalFileBytes,
          truncated: classified.truncated || dirReadTruncated || undefined,
          ...(coverPaths && coverPaths.length > 0 ? { coverPaths } : {}),
        });
      }

      if (recursive) {
        for (const childDir of classified.childDirs) {
          const key = childDir.toLowerCase();
          if (visitedDirs.has(key)) continue;
          visitedDirs.add(key);
          nextLevelDirs.push(childDir);
        }
      }
    }

    if (nextLevelDirs.length > 0) {
      queue.push(...nextLevelDirs);
    }
  }

  return {
    items: collected,
    otherFiles: collectedOtherFiles,
    folders,
    scannedDirs,
    totalFolders: folders.length,
    truncated,
    foldersTruncated,
  };
}

/**
 * Connects to an SMB2/SMB3 share, walks ALL folders & subfolders in BFS order with paginated
 * `QueryDirectory` enumeration, and returns gallery metadata paired with an opaque `sessionId`.
 */
export async function browseSmbShareImages(params: {
  sessionId?: string;
  host?: string;
  port?: number;
  share?: string;
  subPath?: string;
  domain?: string;
  username?: string;
  password?: string;
  recursive?: boolean;
  maxImages?: number;
  maxDirs?: number;
  maxOtherFiles?: number;
  includeOtherFiles?: boolean;
}): Promise<SmbBrowseResult> {
  const existing = params.sessionId ? getSmbSession(params.sessionId) : null;
  const rawHost = (params.host || existing?.host || '').trim();
  const rawPort = Number(params.port || existing?.port || 445);
  const { host, port } = assertValidSmbTarget(rawHost, rawPort);

  const share = normalizeSmbShareName(params.share || existing?.share || '');
  if (!share) {
    throw new Error('SMB Share name is required (for example: Photos, Pictures, or Shared).');
  }

  const subPath = normalizeSmbSubPath(params.subPath || '');
  const domain = (params.domain ?? existing?.domain ?? '').trim();
  const username = (params.username ?? existing?.username ?? '').trim() || 'guest';
  const password = params.password !== undefined ? params.password : existing?.password || '';

  const recursive = params.recursive ?? true;
  const maxImages = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_IMAGES, Number(params.maxImages || DEFAULT_SMB_MAX_IMAGES))
  );
  const maxDirs = Math.max(
    1,
    Math.min(HARD_CAP_SMB_MAX_DIRS, Number(params.maxDirs || DEFAULT_SMB_MAX_DIRS))
  );
  const includeOtherFiles = params.includeOtherFiles ?? true;

  const { client, session } = await createConnectedSmbClient({
    host,
    port,
    domain,
    username,
    password,
  });

  let collected: SmbRemoteImageRecord[] = [];
  let otherFiles: SmbRemoteFileRecord[] = [];
  let folders: SmbRemoteFolderRecord[] = [];
  let scannedDirs = 0;
  let totalFolders = 0;
  let truncated = false;
  let foldersTruncated = false;

  try {
    const tree = await session.connectTree(share);
    const walked = await walkSmbDirectoryTree(
      tree as unknown as SmbTreeDirectoryReader,
      subPath,
      {
        recursive,
        maxImages,
        maxDirs,
        maxOtherFiles: params.maxOtherFiles,
        includeOtherFiles,
      }
    );
    collected = walked.items;
    otherFiles = walked.otherFiles;
    folders = walked.folders;
    scannedDirs = walked.scannedDirs;
    totalFolders = walked.totalFolders;
    truncated = walked.truncated;
    foldersTruncated = walked.foldersTruncated;

    try {
      await tree.disconnect();
    } catch {
      // ignore
    }
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }

  const activeSessionId = createOrUpdateSmbSession({
    sessionId: existing?.id,
    host,
    port,
    domain,
    username,
    password,
    share,
  });

  return {
    sessionId: activeSessionId,
    host,
    port,
    share,
    subPath,
    scannedDirs,
    totalFolders,
    truncated,
    foldersTruncated,
    items: collected,
    folders,
    otherFiles,
  };
}
