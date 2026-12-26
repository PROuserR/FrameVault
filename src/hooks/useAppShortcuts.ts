'use client';

import { useEffect } from 'react';
import type { WorkspaceTabId } from '@/components/layout/Header';

interface UseAppShortcutsOptions {
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenSmbGallery: () => void;
  onToggleCommandPalette: () => void;
}

const TAB_BY_KEY: Record<string, WorkspaceTabId> = {
  h: 'home',
  H: 'home',
  '1': 'scraper',
  '2': 'gallery',
  '3': 'editor',
  '4': 'gif',
  '5': 'classifier',
  '6': 'generate',
  '7': 'docs',
  '8': 'settings',
  '0': 'pixelblast',
};

/**
 * Global keyboard shortcuts:
 * - Ctrl/Cmd + K: toggle Command Palette
 * - 1–8: switch workspace studios (Settings = 8)
 * - 9: jump directly to Gallery · Online SMB
 * - 0: jump directly to Pixel Blast arcade
 */
export function useAppShortcuts({
  onSelectTab,
  onOpenSmbGallery,
  onToggleCommandPalette,
}: UseAppShortcutsOptions): void {
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '9') {
        onOpenSmbGallery();
        return;
      }

      const mapped = TAB_BY_KEY[e.key];
      if (mapped) {
        onSelectTab(mapped);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [onSelectTab, onOpenSmbGallery, onToggleCommandPalette]);
}
