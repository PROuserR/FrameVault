'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronUp,
  Database,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Settings,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  fetchCurrentLocalSession,
  getLocalAccountSnapshot,
  loginAndHydrateLocalAccount,
  logoutLocalAccount,
  pushLocalProfileToSqlite,
  registerAndInitializeLocalAccount,
  subscribeLocalAccountState,
  type LocalAccountStoreSnapshot,
} from '@/utils/settings/localAccountClient';

interface SidebarAccountFooterProps {
  collapsed?: boolean;
  onOpenSettingsSection?: (sectionId: 'settings-section-account' | 'settings-section-backup') => void;
  onNotify?: (message: string) => void;
}

function formatCompactSyncTime(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Not synced yet';
  try {
    return new Date(timestampMs).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Synced';
  }
}

export const SidebarAccountFooter: React.FC<SidebarAccountFooterProps> = ({
  collapsed = false,
  onOpenSettingsSection,
  onNotify,
}) => {
  const [accountState, setAccountState] = useState<LocalAccountStoreSnapshot>(() =>
    getLocalAccountSnapshot()
  );
  const [isOpen, setIsOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = subscribeLocalAccountState(setAccountState);
    void fetchCurrentLocalSession();
    return unsub;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [isOpen]);

  const user = accountState.user;
  const initials = (user?.displayName || user?.username || 'FV').slice(0, 2).toUpperCase();

  const statusDotClass = !user
    ? 'bg-zinc-400 dark:bg-zinc-500'
    : accountState.syncStatus === 'syncing'
      ? 'bg-blue-500 animate-pulse'
      : accountState.syncStatus === 'error'
        ? 'bg-rose-500'
        : 'bg-emerald-500';

  const statusLabel = !user
    ? 'Sign in / Backup'
    : accountState.syncStatus === 'syncing'
      ? 'Auto-syncing…'
      : accountState.syncStatus === 'error'
        ? 'Sync retry'
        : accountState.updatedAt > 0
          ? `Synced ${formatCompactSyncTime(accountState.updatedAt)}`
          : `@${user.username}`;

  const handleSubmitQuickAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      if (authMode === 'register') {
        const res = await registerAndInitializeLocalAccount({
          username: username.trim(),
          displayName: displayName.trim() || undefined,
          password,
        });
        setPassword('');
        setDisplayName('');
        setUsername('');
        setAuthMode('login');
        onNotify?.(`Signed in as ${res.user.displayName} (auto-sync active).`);
      } else {
        const res = await loginAndHydrateLocalAccount({
          username: username.trim(),
          password,
        });
        setPassword('');
        setUsername('');
        onNotify?.(
          res.action === 'hydrated'
            ? `Signed in as ${res.user.displayName} · Loaded saved profile.`
            : `Signed in as ${res.user.displayName} · Auto-sync initialized.`
        );
      }
      setIsOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleManualSync = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await pushLocalProfileToSqlite();
      onNotify?.('Profile synced to local SQLite.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      await logoutLocalAccount();
      setAuthMode('login');
      setIsOpen(false);
      onNotify?.('Signed out of local profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const jumpTo = (sectionId: 'settings-section-account' | 'settings-section-backup') => {
    setIsOpen(false);
    onOpenSettingsSection?.(sectionId);
  };

  return (
    <div
      ref={containerRef}
      className={`relative border-t border-[var(--fv-border)] ${
        collapsed ? 'px-2 py-2.5 flex justify-center' : 'px-3 py-2.5'
      }`}
    >
      <button
        type="button"
        data-testid="sidebar-profile-chip"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={
          user
            ? `Active profile ${user.displayName}, ${statusLabel}`
            : 'Local Guest profile, click to sign in or open backup'
        }
        title={user ? `${user.displayName} (@${user.username}) · ${statusLabel}` : 'Local Guest · Sign in or SQLite Backup'}
        onClick={() => {
          setErrorMsg(null);
          setIsOpen((prev) => !prev);
        }}
        className={`group flex items-center rounded-xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          collapsed
            ? 'w-10 h-10 justify-center bg-[#F6F6F4] dark:bg-[#141418] hover:bg-[#EEEEEC] dark:hover:bg-[#1D1D24] border border-[var(--fv-border)]'
            : 'w-full px-2.5 py-2 justify-between gap-2 bg-[#F6F6F4]/80 dark:bg-[#141418]/90 hover:bg-[#EEEEEC] dark:hover:bg-[#1C1C23] border border-[var(--fv-border)]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-7 h-7 rounded-lg bg-blue-600/12 border border-blue-500/25 text-blue-600 dark:text-blue-400 flex items-center justify-center text-[11px] font-bold shrink-0">
            {user ? initials : <User className="w-3.5 h-3.5" />}
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-[#141418] ${statusDotClass}`}
            />
          </div>
          {!collapsed && (
            <div className="min-w-0 text-left">
              <div className="text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F6] truncate leading-tight">
                {user ? user.displayName : 'Local Guest'}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate leading-tight mt-0.5">
                {statusLabel}
              </div>
            </div>
          )}
        </div>
        {!collapsed && (
          <ChevronUp
            className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
              isOpen ? 'rotate-180 text-blue-500' : ''
            }`}
          />
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Account Status and Quick Profile Menu"
          data-testid="sidebar-profile-popover"
          className={`z-50 w-72 rounded-2xl border border-[var(--fv-border)] bg-white dark:bg-[#141418] shadow-xl p-3.5 space-y-3 ${
            collapsed
              ? 'fixed left-[76px] bottom-3'
              : 'absolute left-3 right-3 bottom-full mb-2 w-auto min-w-[244px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--fv-border)]">
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                {user ? 'Local Profile & Sync' : 'Local Account Sign-In'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close profile menu"
              className="p-1 rounded-lg text-zinc-400 hover:text-[#111113] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {user ? (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                    {user.displayName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    Auto-sync
                  </span>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  @{user.username} · {statusLabel}
                </div>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleManualSync()}
                  disabled={isBusy || accountState.syncStatus === 'syncing'}
                  className="w-full h-8 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isBusy || accountState.syncStatus === 'syncing' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Sync Profile Now</span>
                </button>

                <button
                  type="button"
                  onClick={() => jumpTo('settings-section-backup')}
                  className="w-full h-8 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] hover:bg-[#EEEEEC] dark:hover:bg-[#1A1A22] border border-[var(--fv-border)] text-[#111113] dark:text-zinc-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>SQLite Backup &amp; Restore</span>
                </button>

                <button
                  type="button"
                  onClick={() => jumpTo('settings-section-account')}
                  className="w-full h-8 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] hover:bg-[#EEEEEC] dark:hover:bg-[#1A1A22] border border-[var(--fv-border)] text-[#111113] dark:text-zinc-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span>Switch / Account Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={isBusy}
                  className="w-full h-8 px-2.5 rounded-xl border border-[var(--fv-border)] hover:border-rose-500/40 text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 p-0.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setErrorMsg(null);
                  }}
                  className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setErrorMsg(null);
                  }}
                  className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Create
                </button>
              </div>

              <form onSubmit={handleSubmitQuickAuth} className="space-y-2">
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  aria-label="Username"
                  required
                  minLength={3}
                  maxLength={32}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {authMode === 'register' && (
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display Name (optional)"
                    aria-label="Display Name"
                    maxLength={48}
                    className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                )}
                <input
                  type="password"
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (8+ chars)"
                  aria-label="Password"
                  required
                  minLength={8}
                  maxLength={128}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full h-8 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : authMode === 'register' ? (
                    <UserPlus className="w-3.5 h-3.5" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5" />
                  )}
                  <span>{authMode === 'register' ? 'Create & Sync Profile' : 'Sign In & Hydrate'}</span>
                </button>
              </form>

              <div className="pt-1 border-t border-[var(--fv-border)] grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => jumpTo('settings-section-backup')}
                  className="w-full h-8 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] hover:bg-[#EEEEEC] dark:hover:bg-[#1A1A22] border border-[var(--fv-border)] text-[#111113] dark:text-zinc-200 text-[11px] font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>SQLite Backup &amp; Restore</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
