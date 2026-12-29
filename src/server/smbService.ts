/**
 * @module smbService
 * Public facade for the server-side SMB2/SMB3 LAN discovery, browsing, and streaming modules.
 * Implementation lives in focused submodules under `src/server/smb/*`.
 */
export {
  SmbThumbnailCache,
  type LanInterfaceSummary,
  type LanDiscoveryRuntimeContext,
  type SmbStoredSession,
  type SmbDiscoveryResult,
  type SmbBrowseResult,
  type SmbCachedThumbnail,
  type SmbTreeDirectoryReader,
  type SmbOpenFileMetadata,
} from './smb/smbTypes';

export {
  cleanupExpiredSmbSessions,
  createOrUpdateSmbSession,
  getSmbSession,
  deleteSmbSession,
  assertValidSmbTarget,
  formatFriendlySmbError,
} from './smb/smbSessions';

export {
  detectLocalLanInterfaces,
  getLanDiscoveryContext,
  probeSmb2Host,
  discoverLanSmbDevices,
} from './smb/smbDiscovery';

export {
  readAllSmbDirectoryEntries,
  probeSmbShares,
  walkSmbDirectoryTree,
  browseSmbShareImages,
} from './smb/smbBrowser';

export {
  readSmbFileRangePipelined,
  readSmbShareImage,
  openSmbFileStream,
} from './smb/smbFileReader';
