/**
 * Ephemeral SMB session storage, pooled connection management, and target validation.
 */
import crypto from 'crypto';
import pLimit from 'p-limit';
import smb2 from '@miguel-cagide/smb2';
import {
  isBlockedSmbHost,
  isValidSmbPort,
  normalizeSmbShareName,
} from '@/utils/smb/smbGalleryLogic.ts';
import {
  MAX_SESSIONS,
  SESSION_TTL_MS,
  SMB_POOL_IDLE_MS,
  SMB_POOL_MAX_OPS,
  SmbThumbnailCache,
  UUID_RE,
  type SmbStoredSession,
} from './smbTypes';

export interface PooledSmbHandle {
  sessionId: string;
  client: InstanceType<typeof smb2.Client>;
  session: Awaited<ReturnType<InstanceType<typeof smb2.Client>['authenticate']>>;
  tree: Awaited<ReturnType<Awaited<ReturnType<InstanceType<typeof smb2.Client>['authenticate']>>['connectTree']>>;
  limit: ReturnType<typeof pLimit>;
  activeOps: number;
  closed: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

type GlobalSmbSessionStore = typeof globalThis & {
  __framevaultSmbSessions?: Map<string, SmbStoredSession>;
  __framevaultSmbPool?: Map<string, PooledSmbHandle>;
  __framevaultSmbConnecting?: Map<string, Promise<PooledSmbHandle>>;
  __framevaultSmbThumbCache?: SmbThumbnailCache;
};

function getSessionStore(): Map<string, SmbStoredSession> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbSessions) {
    g.__framevaultSmbSessions = new Map();
  }
  return g.__framevaultSmbSessions;
}

function getPoolStore(): Map<string, PooledSmbHandle> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbPool) {
    g.__framevaultSmbPool = new Map();
  }
  return g.__framevaultSmbPool;
}

function getConnectingStore(): Map<string, Promise<PooledSmbHandle>> {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbConnecting) {
    g.__framevaultSmbConnecting = new Map();
  }
  return g.__framevaultSmbConnecting;
}

export function getThumbnailCache(): SmbThumbnailCache {
  const g = globalThis as GlobalSmbSessionStore;
  if (!g.__framevaultSmbThumbCache) {
    g.__framevaultSmbThumbCache = new SmbThumbnailCache();
  }
  return g.__framevaultSmbThumbCache;
}

export function disposePooledSmbConnection(sessionId: string): void {
  const pool = getPoolStore();
  const handle = pool.get(sessionId);
  if (!handle) return;
  pool.delete(sessionId);
  handle.closed = true;
  if (handle.idleTimer) {
    clearTimeout(handle.idleTimer);
    handle.idleTimer = null;
  }
  void handle.tree.disconnect().catch(() => {});
  void handle.client.close().catch(() => {});
}

export function cleanupExpiredSmbSessions(now = Date.now()): void {
  const store = getSessionStore();
  const thumbCache = getThumbnailCache();
  for (const [id, session] of store.entries()) {
    if (now - session.lastUsedAt > SESSION_TTL_MS) {
      store.delete(id);
      disposePooledSmbConnection(id);
      thumbCache.deleteBySessionPrefix(id);
    }
  }
  while (store.size > MAX_SESSIONS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
    disposePooledSmbConnection(oldest);
    thumbCache.deleteBySessionPrefix(oldest);
  }
}

export function createOrUpdateSmbSession(params: {
  sessionId?: string;
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
  share: string;
}): string {
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const now = Date.now();
  const id =
    params.sessionId && UUID_RE.test(params.sessionId)
      ? params.sessionId
      : crypto.randomUUID();

  const existing = store.get(id);
  if (
    existing &&
    (existing.host !== params.host ||
      existing.port !== params.port ||
      existing.share !== params.share ||
      existing.username !== params.username ||
      existing.password !== params.password)
  ) {
    disposePooledSmbConnection(id);
    getThumbnailCache().deleteBySessionPrefix(id);
  }

  // Refresh LRU recency cleanly
  store.delete(id);
  store.set(id, {
    id,
    host: params.host,
    port: params.port,
    domain: params.domain,
    username: params.username,
    password: params.password,
    share: params.share,
    createdAt: now,
    lastUsedAt: now,
  });
  cleanupExpiredSmbSessions(now);
  return id;
}

export function getSmbSession(sessionId: string): SmbStoredSession | null {
  if (!sessionId || !UUID_RE.test(sessionId)) return null;
  cleanupExpiredSmbSessions();
  const store = getSessionStore();
  const found = store.get(sessionId);
  if (!found) return null;
  found.lastUsedAt = Date.now();
  store.delete(sessionId);
  store.set(sessionId, found);
  return found;
}

export function deleteSmbSession(sessionId: string): boolean {
  if (!sessionId || !UUID_RE.test(sessionId)) return false;
  disposePooledSmbConnection(sessionId);
  getThumbnailCache().deleteBySessionPrefix(sessionId);
  return getSessionStore().delete(sessionId);
}

/** Validates SMB host & port and throws descriptive client-safe error on SSRF/bad input. */
export function assertValidSmbTarget(host: string, port = 445): { host: string; port: number } {
  const cleanHost = (host || '').trim().replace(/^\[|\]$/g, '');
  if (!cleanHost || isBlockedSmbHost(cleanHost)) {
    throw new Error(
      'Invalid or restricted SMB host address. Provide a valid LAN IP (e.g. 192.168.1.50) or device hostname (e.g. Studio-NAS.local).'
    );
  }
  const numericPort = Number(port || 445);
  if (!isValidSmbPort(numericPort)) {
    throw new Error('Unsupported SMB port. Allowed SMB ports are 445, 139, 1445, or 4445.');
  }
  return { host: cleanHost, port: numericPort };
}

export function formatFriendlySmbError(err: unknown): string {
  if (!err) return 'SMB request failed.';
  const e = err as { code?: string; message?: string; description?: string };
  const code = e.code || '';
  if (code === 'STATUS_LOGON_FAILURE') {
    return 'Authentication failed (STATUS_LOGON_FAILURE). Verify username, password, or leave guest credentials if public sharing is enabled.';
  }
  if (code === 'STATUS_BAD_NETWORK_NAME') {
    return 'SMB share not found on device (STATUS_BAD_NETWORK_NAME). Verify share spelling or probe common shares.';
  }
  if (code === 'STATUS_ACCESS_DENIED') {
    return 'Permission denied for this SMB share or directory (STATUS_ACCESS_DENIED).';
  }
  if (code === 'STATUS_OBJECT_NAME_NOT_FOUND' || code === 'STATUS_OBJECT_PATH_NOT_FOUND') {
    return 'Requested SMB folder or image path was not found on the share.';
  }
  const raw = e.message || String(err);
  if (/ECONNREFUSED/i.test(raw)) {
    return 'Connection refused on SMB port. Confirm file sharing (SMB) is enabled on the target device.';
  }
  if (/ETIMEDOUT|timeout/i.test(raw)) {
    return 'Connection timed out reaching SMB host. Confirm both devices share the same network or VPN.';
  }
  return e.description || raw || 'SMB operation failed.';
}

export async function createConnectedSmbClient(creds: {
  host: string;
  port: number;
  domain: string;
  username: string;
  password: string;
}) {
  const client = new smb2.Client(creds.host, {
    port: creds.port,
    connectTimeout: 6500,
    requestTimeout: 20000,
    readableErrors: true,
  });
  // Prevent unhandled EventEmitter error crashes when a remote NAS drops a socket
  client.on('error', () => {
    // Handled via pool eviction / promise rejection
  });

  try {
    const session = await client.authenticate({
      domain: creds.domain || '',
      username: creds.username || 'guest',
      password: creds.password || '',
    });
    return { client, session };
  } catch (err) {
    try {
      await client.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

export function schedulePoolIdleClose(handle: PooledSmbHandle): void {
  if (handle.idleTimer) {
    clearTimeout(handle.idleTimer);
    handle.idleTimer = null;
  }
  if (handle.closed || handle.activeOps > 0) return;
  handle.idleTimer = setTimeout(() => {
    if (handle.activeOps === 0) {
      disposePooledSmbConnection(handle.sessionId);
    }
  }, SMB_POOL_IDLE_MS);
  if (typeof handle.idleTimer.unref === 'function') {
    handle.idleTimer.unref();
  }
}

export async function getOrCreatePooledSmbConnection(session: SmbStoredSession): Promise<PooledSmbHandle> {
  const pool = getPoolStore();
  const existing = pool.get(session.id);
  if (existing && !existing.closed && existing.client.connected) {
    if (existing.idleTimer) {
      clearTimeout(existing.idleTimer);
      existing.idleTimer = null;
    }
    return existing;
  }
  if (existing) {
    disposePooledSmbConnection(session.id);
  }

  const connecting = getConnectingStore();
  const inFlight = connecting.get(session.id);
  if (inFlight) return inFlight;

  const promise = (async (): Promise<PooledSmbHandle> => {
    const { host, port } = assertValidSmbTarget(session.host, session.port);
    const share = normalizeSmbShareName(session.share);
    const { client, session: smbSession } = await createConnectedSmbClient({
      host,
      port,
      domain: session.domain,
      username: session.username,
      password: session.password,
    });
    let tree: PooledSmbHandle['tree'];
    try {
      tree = await smbSession.connectTree(share);
    } catch (err) {
      try {
        await client.close();
      } catch {
        // ignore
      }
      throw err;
    }

    const handle: PooledSmbHandle = {
      sessionId: session.id,
      client,
      session: smbSession,
      tree,
      limit: pLimit(SMB_POOL_MAX_OPS),
      activeOps: 0,
      closed: false,
      idleTimer: null,
    };
    client.on('error', () => {
      handle.closed = true;
      if (pool.get(session.id) === handle) {
        pool.delete(session.id);
      }
    });
    pool.set(session.id, handle);
    return handle;
  })().finally(() => {
    connecting.delete(session.id);
  });

  connecting.set(session.id, promise);
  return promise;
}

export function isRetryableSmbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = `${e.code || ''} ${e.message || ''}`;
  return /client_closed|not_connected|ECONNRESET|EPIPE|ETIMEDOUT|request_timeout|STATUS_USER_SESSION_DELETED|STATUS_NETWORK_NAME_DELETED/i.test(
    msg
  );
}

export async function withPooledSmbTree<T>(
  session: SmbStoredSession,
  fn: (tree: PooledSmbHandle['tree'], handle: PooledSmbHandle) => Promise<T>
): Promise<T> {
  const runOnce = async (): Promise<T> => {
    const handle = await getOrCreatePooledSmbConnection(session);
    return handle.limit(async () => {
      if (handle.closed) throw new Error('client_closed');
      handle.activeOps++;
      if (handle.idleTimer) {
        clearTimeout(handle.idleTimer);
        handle.idleTimer = null;
      }
      try {
        return await fn(handle.tree, handle);
      } finally {
        handle.activeOps = Math.max(0, handle.activeOps - 1);
        schedulePoolIdleClose(handle);
      }
    });
  };

  try {
    return await runOnce();
  } catch (err) {
    if (isRetryableSmbConnectionError(err)) {
      disposePooledSmbConnection(session.id);
      return await runOnce();
    }
    throw err;
  }
}
