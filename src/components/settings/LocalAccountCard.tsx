'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  LogOut,
  Save,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  applyProfileSnapshotToLocal,
  fetchCurrentLocalSession,
  getLocalAccountSnapshot,
  loginAndHydrateLocalAccount,
  logoutLocalAccount,
  pullLocalProfileFromSqlite,
  pushLocalProfileToSqlite,
  registerAndInitializeLocalAccount,
  subscribeLocalAccountState,
  type LocalAccountStoreSnapshot,
} from '@/utils/settings/localAccountClient';
import type { StudioThemeConfig } from '@/utils/settings/studioThemes';

interface LocalAccountCardProps {
  onApplyTheme: (config: StudioThemeConfig) => void;
  onApplySidebarCollapsed: (collapsed: boolean) => void;
  onApplyCapturePreviews: (show: boolean) => void;
  onApplyRelayUrl: (url: string) => void;
  onProfileSynced?: () => void;
  onNotify?: (message: string) => void;
}

function formatSavedTime(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Not saved yet';
  try {
    return new Date(timestampMs).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Saved locally';
  }
}

export const LocalAccountCard: React.FC<LocalAccountCardProps> = ({
  onApplyTheme,
  onApplySidebarCollapsed,
  onApplyCapturePreviews,
  onApplyRelayUrl,
  onProfileSynced,
  onNotify,
}) => {
  const [accountState, setAccountState] = useState<LocalAccountStoreSnapshot>(() =>
    getLocalAccountSnapshot()
  );
  const user = accountState.user;
  const lastSavedAt = accountState.updatedAt;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState<string>('');
  const [displayName, setDisplayName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeLocalAccountState(setAccountState);
    void fetchCurrentLocalSession();
    return unsub;
  }, []);

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      if (mode === 'register') {
        const result = await registerAndInitializeLocalAccount({
          username: username.trim(),
          displayName: displayName.trim() || undefined,
          password,
        });
        setPassword('');
        setDisplayName('');
        setStatusMsg('Account created, current settings saved, and auto-sync is now active.');
        onNotify?.(`Signed in as ${result.user.displayName} (auto-sync active).`);
      } else {
        const result = await loginAndHydrateLocalAccount(
          {
            username: username.trim(),
            password,
          },
          {
            onApplyTheme,
            onApplySidebarCollapsed,
            onApplyCapturePreviews,
            onApplyRelayUrl,
          }
        );
        setPassword('');
        if (result.action === 'hydrated') {
          onProfileSynced?.();
          setStatusMsg(
            `Signed in & restored saved profile (${result.presetCount} presets${
              result.galleryCount > 0 ? `, ${result.galleryCount} gallery items` : ''
            }). Auto-sync active.`
          );
          onNotify?.(`Signed in as ${result.user.displayName} & restored saved profile.`);
        } else {
          setStatusMsg('Signed in & initialized saved profile with auto-sync active.');
          onNotify?.(`Signed in as ${result.user.displayName}.`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveToSqlite = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      await pushLocalProfileToSqlite();
      setStatusMsg('Settings, export presets, and gallery tags synced to local SQLite.');
      onNotify?.('Saved current settings & presets to your local SQLite profile.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadFromSqlite = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const profile = await pullLocalProfileFromSqlite();
      const stats = applyProfileSnapshotToLocal(profile, {
        onApplyTheme,
        onApplySidebarCollapsed,
        onApplyCapturePreviews,
        onApplyRelayUrl,
      });
      onProfileSynced?.();
      setStatusMsg(
        `Loaded saved profile (${stats.presetCount} presets${
          stats.galleryCount > 0 ? `, ${stats.galleryCount} gallery items` : ''
        }).`
      );
      onNotify?.('Restored your saved settings & presets from local SQLite.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLogout = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await logoutLocalAccount();
      setMode('login');
      onNotify?.('Signed out of local profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const initials = (user?.displayName || user?.username || 'U')
    .slice(0, 2)
    .toUpperCase();

  return (
    <section
      id="settings-section-account"
      aria-labelledby="settings-heading-account"
      className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2
              id="settings-heading-account"
              className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]"
            >
              Local Account &amp; Saved Profile
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Optional local SQLite profile on this machine to save your theme, workspace defaults, export presets, and gallery tags. No cloud required.
          </p>
        </div>
        {!user && (
          <div className="inline-flex items-center rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] p-1 self-start">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {user ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 text-blue-600 dark:text-blue-400 flex items-center justify-center font-display text-sm font-bold shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                  {user.displayName}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                  {accountState.syncStatus === 'syncing' ? 'Syncing…' : 'Auto-sync on'}
                </span>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                @{user.username} · Saved {formatSavedTime(lastSavedAt)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToSqlite}
              disabled={isBusy}
              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save to Profile</span>
            </button>
            <button
              type="button"
              onClick={handleLoadFromSqlite}
              disabled={isBusy}
              className="h-9 px-3.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] border border-[var(--fv-border)] text-[#111113] dark:text-[#F4F4F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Load Saved</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isBusy}
              className="h-9 px-3 rounded-xl border border-[var(--fv-border)] text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmitAuth} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className={mode === 'register' ? 'sm:col-span-3' : 'sm:col-span-4'}>
            <label
              htmlFor="local-auth-username"
              className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Username
            </label>
            <input
              id="local-auth-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="alex_dev"
              required
              minLength={3}
              maxLength={32}
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {mode === 'register' && (
            <div className="sm:col-span-3">
              <label
                htmlFor="local-auth-display"
                className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Display Name (optional)
              </label>
              <input
                id="local-auth-display"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex"
                maxLength={48}
                className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          <div className={mode === 'register' ? 'sm:col-span-3' : 'sm:col-span-5'}>
            <label
              htmlFor="local-auth-password"
              className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Password
            </label>
            <input
              id="local-auth-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              minLength={8}
              maxLength={128}
              className="w-full h-9 px-3 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isBusy}
              className="w-full h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : mode === 'register' ? (
                <UserPlus className="w-3.5 h-3.5" />
              ) : (
                <UserCheck className="w-3.5 h-3.5" />
              )}
              <span>{mode === 'register' ? 'Create Account' : 'Sign In'}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
