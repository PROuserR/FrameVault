'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Loader2,
  Code,
  Globe,
  ShieldAlert,
  Copy,
  Check,
  Terminal,
  Server,
  Instagram,
  KeyRound,
  Eye,
  EyeOff,
  X,
  ArrowRight,
  ArrowUpRight,
  FolderTree,
  Link2,
  Plus,
  Upload,
} from 'lucide-react';
import { parseLinkListInput } from '@/utils/scraper/linkQueueLogic';

interface SamplePresetMeta {
  id: string;
  name: string;
  category: string;
  imageCount: number;
}

const SAMPLE_PRESET_META: SamplePresetMeta[] = [
  {
    id: 'nature_wildlife',
    name: 'National Parks & Wildlife Photo Gallery',
    category: 'Nature & Landscape',
    imageCount: 8,
  },
  {
    id: 'architectural_showcase',
    name: 'Metropolitan Architecture & Modern Spaces',
    category: 'Architecture',
    imageCount: 6,
  },
  {
    id: 'ecommerce_store',
    name: 'Artisan Hardware & Scandinavian Goods',
    category: 'E-Commerce / Shopify',
    imageCount: 6,
  },
];

const NESTED_HUB_DESCRIPTION =
  'Parent hub page linking to 3 independent child galleries, each with its own thumbnails linking to full-res master subpages.';
import type { WorkspaceTabId } from '@/components/layout/Header';
import {
  SQLITE_KV_KEYS,
  sanitizeCaptureDraftSnapshot,
} from '@/utils/core/workspacePersistenceLogic';
import {
  fetchWorkspaceStateFromSqlite,
  getCachedSqliteSetting,
  saveWorkspaceSettingToSqlite,
} from '@/utils/core/workspaceSqliteClient';

export type ExtractorMode = 'url' | 'links' | 'nested' | 'instagram' | 'harvester' | 'paste';

export interface NestedDiscoverOptions {
  urlPatternFilter?: string;
  sameOriginOnly: boolean;
  maxGalleries: number;
  followLinkedPages: boolean;
  autoScrape?: boolean;
}

interface ScraperControlsProps {
  onScrape: (
    url: string,
    customHtml?: string,
    followLinkedPages?: boolean,
    relayOverride?: string,
    igOptions?: { sessionCookie?: string; maxPosts?: number }
  ) => void;
  onDiscoverNestedGalleries?: (url: string, options: NestedDiscoverOptions) => void;
  onFetchInstagramProfile?: (
    profileUrl: string,
    sessionCookie?: string,
    maxPosts?: number
  ) => void;
  isLoading: boolean;
  isDiscoveringNested?: boolean;
  isCrawlingNested?: boolean;
  currentUrl: string;
  relayUrl?: string;
  onRelayUrlChange?: (val: string) => void;
  geoBlocked?: boolean;
  instagramSession?: string;
  onInstagramSessionChange?: (val: string) => void;
  instagramMaxPosts?: number;
  onInstagramMaxPostsChange?: (val: number) => void;
  instagramLoginRequired?: boolean;
  requestedMode?: ExtractorMode | null;
  onModeHandled?: () => void;
  onModeChange?: (mode: ExtractorMode) => void;
  onAddLinksToQueue?: (rawText: string) => {
    added: number;
    duplicateCount: number;
    invalidCount: number;
  };
  onLoadSampleLinks?: () => void;
  linkQueueCount?: number;
  compactHeader?: boolean;
  onSelectTab?: (tab: WorkspaceTabId) => void;
  showPreviews?: boolean;
  onToggleShowPreviews?: (show?: boolean) => void;
}

export const ScraperControls: React.FC<ScraperControlsProps> = ({
  onScrape,
  onDiscoverNestedGalleries,
  onFetchInstagramProfile,
  isLoading,
  isDiscoveringNested = false,
  isCrawlingNested = false,
  currentUrl,
  relayUrl = '',
  onRelayUrlChange,
  geoBlocked = false,
  instagramSession = '',
  onInstagramSessionChange,
  instagramMaxPosts = 200,
  onInstagramMaxPostsChange,
  instagramLoginRequired = false,
  requestedMode = null,
  onModeHandled,
  onModeChange,
  onAddLinksToQueue,
  onLoadSampleLinks,
  linkQueueCount = 0,
  compactHeader = false,
  showPreviews = true,
  onToggleShowPreviews,
}) => {
  const [mode, setModeState] = useState<ExtractorMode>('url');
  const [url, setUrl] = useState(currentUrl);
  const [customHtml, setCustomHtml] = useState('');
  const [linkListInput, setLinkListInput] = useState('');
  const [linkListFeedback, setLinkListFeedback] = useState<string | null>(null);
  const linkFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [followLinkedPages, setFollowLinkedPages] = useState(true);
  const [nestedFilterPattern, setNestedFilterPattern] = useState('');
  const [nestedSameOriginOnly, setNestedSameOriginOnly] = useState(true);
  const [nestedMaxGalleries, setNestedMaxGalleries] = useState(30);
  const [igProfileInput, setIgProfileInput] = useState('');
  const [showSessionToken, setShowSessionToken] = useState(false);
  const [copiedHarvester, setCopiedHarvester] = useState(false);
  const [copiedIgHarvester, setCopiedIgHarvester] = useState(false);

  const setMode = React.useCallback(
    (nextMode: ExtractorMode) => {
      setModeState(nextMode);
      onModeChange?.(nextMode);
    },
    [onModeChange]
  );

  const prevGeoBlockedRef = React.useRef(geoBlocked);
  const prevIgRequiredRef = React.useRef(instagramLoginRequired);
  const prevCurrentUrlRef = React.useRef(currentUrl);
  const hasHydratedDraftRef = React.useRef(false);
  const skipNextDraftSaveRef = React.useRef(false);

  // Sync external currentUrl updates (e.g., restored captureSession or finished scrape)
  useEffect(() => {
    if (currentUrl !== prevCurrentUrlRef.current) {
      prevCurrentUrlRef.current = currentUrl;
      if (currentUrl) {
        setUrl(currentUrl);
      }
    }
  }, [currentUrl]);

  // Hydrate Capture Studio composer draft (mode, url, pasted HTML, link list, nested options, IG handle)
  useEffect(() => {
    let cancelled = false;
    void fetchWorkspaceStateFromSqlite()
      .then((state) => {
        if (cancelled) return;
        const draft = sanitizeCaptureDraftSnapshot(
          state?.settings?.[SQLITE_KV_KEYS.captureDraft] ??
            getCachedSqliteSetting(SQLITE_KV_KEYS.captureDraft)
        );
        if (draft) {
          skipNextDraftSaveRef.current = true;
          if (!requestedMode) {
            setMode(draft.mode);
          }
          if (draft.url) {
            setUrl(draft.url);
          }
          if (draft.customHtml) {
            setCustomHtml(draft.customHtml);
          }
          if (draft.linkListInput) {
            setLinkListInput(draft.linkListInput);
          }
          setFollowLinkedPages(draft.followLinkedPages);
          setNestedFilterPattern(draft.nestedFilterPattern);
          setNestedSameOriginOnly(draft.nestedSameOriginOnly);
          setNestedMaxGalleries(draft.nestedMaxGalleries);
          if (draft.igProfileInput) {
            setIgProfileInput(draft.igProfileInput);
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          hasHydratedDraftRef.current = true;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [requestedMode, setMode]);

  // Persist Capture Studio composer draft on edits (zero secrets saved)
  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    const draft = sanitizeCaptureDraftSnapshot({
      mode,
      url,
      customHtml,
      linkListInput,
      followLinkedPages,
      nestedFilterPattern,
      nestedSameOriginOnly,
      nestedMaxGalleries,
      igProfileInput,
      updatedAt: Date.now(),
    });
    if (draft) {
      saveWorkspaceSettingToSqlite(SQLITE_KV_KEYS.captureDraft, draft, 180, 600);
    }
  }, [
    mode,
    url,
    customHtml,
    linkListInput,
    followLinkedPages,
    nestedFilterPattern,
    nestedSameOriginOnly,
    nestedMaxGalleries,
    igProfileInput,
  ]);

  useEffect(() => {
    if (geoBlocked && !prevGeoBlockedRef.current) {
      setMode('harvester');
    }
    prevGeoBlockedRef.current = geoBlocked;
  }, [geoBlocked]);

  useEffect(() => {
    if (instagramLoginRequired && !prevIgRequiredRef.current) {
      setMode('instagram');
    }
    prevIgRequiredRef.current = instagramLoginRequired;
  }, [instagramLoginRequired]);

  useEffect(() => {
    if (requestedMode) {
      setMode(requestedMode);
      onModeHandled?.();
    }
  }, [requestedMode, onModeHandled, setMode]);

  const handleModeTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const order: ExtractorMode[] = ['url', 'links', 'nested', 'instagram', 'harvester', 'paste'];
    const idx = order.indexOf(mode);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setMode(order[(idx + 1) % order.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setMode(order[(idx - 1 + order.length) % order.length]);
    }
  };

  const linkPreviewStats = React.useMemo(
    () => (linkListInput.trim() ? parseLinkListInput(linkListInput) : null),
    [linkListInput]
  );

  const handleSubmitLinkList = () => {
    if (!linkListInput.trim() || !onAddLinksToQueue) return;
    const result = onAddLinksToQueue(linkListInput);
    const parts: string[] = [];
    if (result.added > 0) {
      parts.push(`Added ${result.added} gallery ${result.added === 1 ? 'task' : 'tasks'}`);
    } else {
      parts.push('No new gallery tasks added');
    }
    if (result.duplicateCount > 0) {
      parts.push(`${result.duplicateCount} duplicate${result.duplicateCount === 1 ? '' : 's'} skipped`);
    }
    if (result.invalidCount > 0) {
      parts.push(`${result.invalidCount} invalid ${result.invalidCount === 1 ? 'line' : 'lines'} ignored`);
    }
    setLinkListFeedback(parts.join(' · '));
    if (result.added > 0) {
      setLinkListInput('');
    }
  };

  const handleImportLinkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onAddLinksToQueue) return;
    try {
      const text = await file.text();
      const result = onAddLinksToQueue(text);
      const parts: string[] = [`Imported ${file.name}: ${result.added} added`];
      if (result.duplicateCount > 0) parts.push(`${result.duplicateCount} skipped`);
      if (result.invalidCount > 0) parts.push(`${result.invalidCount} invalid`);
      setLinkListFeedback(parts.join(' · '));
    } catch {
      setLinkListFeedback('Could not read the selected link file.');
    }
  };

  const triggerNestedDiscovery = (targetUrl: string, autoScrape: boolean) => {
    const clean = targetUrl.trim();
    if (!clean || !onDiscoverNestedGalleries) return;
    onDiscoverNestedGalleries(clean, {
      urlPatternFilter: nestedFilterPattern.trim() || undefined,
      sameOriginOnly: nestedSameOriginOnly,
      maxGalleries: nestedMaxGalleries,
      followLinkedPages,
      autoScrape,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'links') {
      handleSubmitLinkList();
    } else if (mode === 'nested') {
      triggerNestedDiscovery(url, false);
    } else if (mode === 'paste' && customHtml.trim()) {
      onScrape(
        url.trim() || 'https://custom-html-snippet.local',
        customHtml,
        followLinkedPages,
        relayUrl,
        { sessionCookie: instagramSession, maxPosts: instagramMaxPosts }
      );
    } else if (mode === 'instagram') {
      handleTriggerInstagramFetch();
    } else if (url.trim()) {
      onScrape(url.trim(), undefined, followLinkedPages, relayUrl, {
        sessionCookie: instagramSession,
        maxPosts: instagramMaxPosts,
      });
    }
  };

  const handleSelectSamplePreset = async (presetId: string) => {
    const { SAMPLE_PRESETS } = await import('@/utils/scraper/samplePages');
    const preset = SAMPLE_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setUrl(preset.url);
    setMode('url');
    onScrape(preset.url, preset.html, followLinkedPages, relayUrl);
  };

  const handleCopyHarvester = async () => {
    try {
      const { OPEN_TAB_HARVESTER_SCRIPT } = await import('@/utils/scraper/harvesterScripts');
      await navigator.clipboard.writeText(OPEN_TAB_HARVESTER_SCRIPT);
      setCopiedHarvester(true);
      setTimeout(() => setCopiedHarvester(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyIgHarvester = async () => {
    try {
      const { INSTAGRAM_PROFILE_HARVESTER_SCRIPT } = await import('@/utils/scraper/harvesterScripts');
      await navigator.clipboard.writeText(INSTAGRAM_PROFILE_HARVESTER_SCRIPT);
      setCopiedIgHarvester(true);
      setTimeout(() => setCopiedIgHarvester(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleTriggerInstagramFetch = () => {
    const rawCandidate = (igProfileInput || url).trim();
    if (!rawCandidate) return;
    const normalized =
      !rawCandidate.includes('/') &&
      !rawCandidate.startsWith('@') &&
      /^[a-zA-Z0-9._]{1,30}$/.test(rawCandidate)
        ? `@${rawCandidate}`
        : rawCandidate;
    setUrl(normalized);
    if (onFetchInstagramProfile) {
      onFetchInstagramProfile(normalized, instagramSession, instagramMaxPosts);
    } else {
      onScrape(normalized, undefined, followLinkedPages, relayUrl, {
        sessionCookie: instagramSession,
        maxPosts: instagramMaxPosts,
      });
    }
  };

  const resolvedIgValue = igProfileInput || (/instagram\.com|^@/i.test(url) ? url : '');

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Main Left Deck: Editorial Copy + Omnibox Scraper Controls */}
        <div
          className={`${
            compactHeader ? 'lg:col-span-12' : 'lg:col-span-7 xl:col-span-8'
          } fv-surface rounded-2xl p-4 sm:p-7 flex flex-col justify-between transition-colors`}
        >
          <div>
            {!compactHeader ? (
              <div className="mb-5 sm:mb-6">
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] sm:tracking-[0.1em] text-[#71717A] dark:text-[#71717A] flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-2.5">
                  <span className="font-semibold text-[#2F6BFF] dark:text-[#3B6CFF]">
                    Web Scraper &amp; Media Extractor
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Master Un-Shrink Engine · Deep Resolve</span>
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-[-0.03em] sm:tracking-[-0.035em] leading-[1.1] sm:leading-[1.08] [text-wrap:balance]">
                  Extract full-resolution master media from any web source.
                </h1>
                <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-2.5 max-w-2xl">
                  Extract full-resolution images from webpages, Instagram profiles, nested gallery hubs, or sequential URL queues. Automatically bypass CDN thumbnails, resolve high-res master links, and batch-download pristine ZIP archives.
                </p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h1 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Web Scraper &amp; Media Extractor
                </h1>
              </div>
            )}

            {/* 6-Mode Linear-Style Bottom-Underline Switcher */}
            <div
              role="tablist"
              aria-label="Extraction Source Mode"
              className="fv-mobile-rail flex items-center gap-x-0.5 sm:gap-x-1 border-b border-[#E2E2DF] dark:border-white/[0.08] mb-5"
            >
              {(
                [
                  { id: 'url', label: 'Webpage URL', icon: Globe, alert: false },
                  {
                    id: 'links',
                    label: linkQueueCount > 0 ? `Gallery Tasks (${linkQueueCount})` : 'Gallery Tasks',
                    icon: Link2,
                    alert: false,
                  },
                  { id: 'nested', label: 'Nested', icon: FolderTree, alert: false },
                  {
                    id: 'instagram',
                    label: 'Instagram',
                    icon: Instagram,
                    alert: instagramLoginRequired,
                  },
                  {
                    id: 'harvester',
                    label: 'Harvester',
                    icon: ShieldAlert,
                    alert: geoBlocked,
                  },
                  { id: 'paste', label: 'Paste HTML', icon: Code, alert: false },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isSelected = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    data-testid={`capture-mode-${item.id}`}
                    aria-selected={isSelected}
                    onClick={() => setMode(item.id)}
                    onKeyDown={handleModeTabKeyDown}
                    className={`relative flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'text-[#111113] dark:text-[#F4F4F6]'
                        : item.alert
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-[#71717A] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#2F6BFF] dark:text-[#3B6CFF]' : ''
                      }`}
                    />
                    <span>{item.label}</span>
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 right-0 -bottom-px h-[2px] bg-[#2F6BFF] dark:bg-[#3B6CFF] rounded-full transition-opacity duration-150"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unified Omnibox Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'instagram' && mode !== 'harvester' && mode !== 'links' && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                    {mode === 'nested' ? (
                      <FolderTree className="w-4 h-4" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={
                      mode === 'nested'
                        ? 'https://example.com/archives/ — webpage linking to multiple child gallery URLs...'
                        : mode === 'paste'
                          ? 'Optional source webpage URL for relative link resolution...'
                          : 'https://example.com/gallery, instagram.com/username, or batch preview URLs...'
                    }
                    required={mode === 'url' || mode === 'nested'}
                    className="w-full h-12 pl-10 pr-10 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-sm text-[#111113] dark:text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/35 focus:border-[#2F6BFF] dark:focus:border-[#3B6CFF] transition-all"
                  />
                  {url && (
                    <button
                      type="button"
                      aria-label="Clear URL input"
                      onClick={() => setUrl('')}
                      className="absolute inset-y-0 right-2.5 flex items-center text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {mode === 'nested' ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isDiscoveringNested || isCrawlingNested || !url.trim()}
                      className="h-12 flex items-center justify-center gap-2 px-4 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] disabled:opacity-60 text-[#111113] dark:text-[#F4F4F6] font-semibold text-sm rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isDiscoveringNested ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Scanning...</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-4 h-4" />
                          <span>Discover Galleries</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isDiscoveringNested || isCrawlingNested || !url.trim()}
                      onClick={() => triggerNestedDiscovery(url, true)}
                      className="h-12 flex items-center justify-center gap-2 px-5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF] focus-visible:ring-offset-2 cursor-pointer"
                    >
                      {isCrawlingNested ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Crawling All...</span>
                        </>
                      ) : (
                        <>
                          <FolderTree className="w-4 h-4" />
                          <span>Scrape All Nested</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      isLoading ||
                      (mode === 'paste' ? !customHtml.trim() && !url.trim() : !url.trim())
                    }
                    className="h-12 flex items-center justify-center gap-2 px-5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-55 text-white font-semibold text-sm rounded-xl transition-colors shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Extracting...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Extract Full Images</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Mode: Sequential Gallery Task Queue Composer */}
            {mode === 'links' && (
              <div className="space-y-3 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="link-queue-textarea"
                    className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    Paste multiple webpage gallery URLs or @instagram profiles (one per line) — each link becomes a full-res extraction task
                  </label>
                  {linkListInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setLinkListInput('');
                        setLinkListFeedback(null);
                      }}
                      className="text-xs text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer"
                    >
                      Clear input
                    </button>
                  )}
                </div>

                <textarea
                  id="link-queue-textarea"
                  data-testid="link-queue-textarea"
                  rows={4}
                  value={linkListInput}
                  onChange={(e) => {
                    setLinkListInput(e.target.value);
                    if (linkListFeedback) setLinkListFeedback(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmitLinkList();
                    }
                  }}
                  placeholder={
                    'https://example.com/galleries/set-01\nhttps://example.com/galleries/set-02\nhttps://www.instagram.com/photographer/'
                  }
                  className="w-full p-3.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/35 focus:border-[#2F6BFF] dark:focus:border-[#3B6CFF] transition-all"
                />

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={!linkListInput.trim()}
                      data-testid="link-queue-add-btn"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-45 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {linkPreviewStats && linkPreviewStats.validLinks.length > 0
                          ? `Add ${linkPreviewStats.validLinks.length} Gallery ${
                              linkPreviewStats.validLinks.length === 1 ? 'Task' : 'Tasks'
                            }`
                          : 'Add Gallery Tasks'}
                      </span>
                    </button>

                    <input
                      ref={linkFileInputRef}
                      type="file"
                      accept=".txt,.csv,.md,.list,text/plain"
                      onChange={handleImportLinkFile}
                      className="hidden"
                      aria-label="Import gallery URL list text file"
                    />
                    <button
                      type="button"
                      onClick={() => linkFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import .txt</span>
                    </button>

                    {onLoadSampleLinks && (
                      <button
                        type="button"
                        onClick={() => {
                          onLoadSampleLinks();
                          setLinkListFeedback('Loaded 3 sample webpage galleries ready to extract one by one.');
                        }}
                        data-testid="link-queue-load-samples-btn"
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#111113] dark:text-[#E4E4E7] rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Load Sample Galleries</span>
                      </button>
                    )}
                  </div>

                  <span
                    data-testid="link-queue-feedback"
                    className="text-xs text-[#71717A] dark:text-[#A1A1AA] font-mono tabular-nums"
                  >
                    {linkListFeedback
                      ? linkListFeedback
                      : linkPreviewStats
                        ? `${linkPreviewStats.validLinks.length} valid${
                            linkPreviewStats.duplicateCount > 0
                              ? ` · ${linkPreviewStats.duplicateCount} dup`
                              : ''
                          }${
                            linkPreviewStats.invalidLines.length > 0
                              ? ` · ${linkPreviewStats.invalidLines.length} invalid`
                              : ''
                          }`
                        : 'Press ⌘/Ctrl + Enter to add tasks'}
                  </span>
                </div>
              </div>
            )}

            {/* Mode: Webpage URL Options & Quick Test Presets */}
            {mode === 'url' && (
              <div className="pt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#E2E2DF] dark:border-white/[0.07] text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label
                    className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                    title="Resolves signed master links inside linked detail / photo subpages"
                  >
                    <input
                      type="checkbox"
                      checked={followLinkedPages}
                      onChange={(e) => setFollowLinkedPages(e.target.checked)}
                      className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                    />
                    <span>Follow Linked Detail Webpages</span>
                  </label>

                  {onToggleShowPreviews && (
                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Skip loading scraped image previews in the contact sheet to save mobile data and bandwidth"
                    >
                      <input
                        type="checkbox"
                        data-testid="scraper-data-saver-toggle"
                        checked={!showPreviews}
                        onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                      />
                      <span>Save Data (Hide Previews)</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                  <span className="text-[#71717A] whitespace-nowrap">Try sample:</span>
                  {SAMPLE_PRESET_META.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void handleSelectSamplePreset(preset.id)}
                      className="px-2 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#E4E4E7] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] border border-transparent hover:border-[#E2E2DF] dark:hover:border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {preset.name.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('nested');
                      setUrl('preset:nested_galleries_hub');
                      triggerNestedDiscovery('preset:nested_galleries_hub', true);
                    }}
                    className="px-2 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#E4E4E7] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] border border-transparent hover:border-[#E2E2DF] dark:hover:border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title={NESTED_HUB_DESCRIPTION}
                  >
                    Nested Hub
                  </button>
                </div>
              </div>
            )}

            {/* Mode: Nested Multi-Gallery Options */}
            {mode === 'nested' && (
              <div className="pt-3.5 flex flex-col gap-3 border-t border-[#E2E2DF] dark:border-white/[0.07] text-xs animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Follows every photo thumbnail detail webpage inside each child gallery to get full-res masters"
                    >
                      <input
                        type="checkbox"
                        checked={followLinkedPages}
                        onChange={(e) => setFollowLinkedPages(e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0"
                      />
                      <span>Follow Linked Detail Webpages</span>
                    </label>

                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Keep discovered child gallery links on the same root website domain"
                    >
                      <input
                        type="checkbox"
                        checked={nestedSameOriginOnly}
                        onChange={(e) => setNestedSameOriginOnly(e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0"
                      />
                      <span>Same domain only</span>
                    </label>

                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save bandwidth"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isDiscoveringNested || isCrawlingNested}
                    onClick={() => {
                      setUrl('preset:nested_galleries_hub');
                      triggerNestedDiscovery('preset:nested_galleries_hub', false);
                    }}
                    className="px-3 py-1.5 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#E4E4E7] rounded-lg transition-colors text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Try Nested Hub Sample (3 Galleries)
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex-1">
                    <label htmlFor="nested-url-filter" className="sr-only">
                      Optional gallery URL or title filter pattern
                    </label>
                    <input
                      id="nested-url-filter"
                      type="text"
                      value={nestedFilterPattern}
                      onChange={(e) => setNestedFilterPattern(e.target.value)}
                      placeholder="Optional URL or title filter (e.g. /galleries/ or /2026/i)"
                      className="w-full px-3 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg font-mono text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA] shrink-0">
                    <span className="font-medium whitespace-nowrap">Max Galleries</span>
                    <select
                      aria-label="Maximum child galleries to discover"
                      value={nestedMaxGalleries}
                      onChange={(e) => setNestedMaxGalleries(Number(e.target.value))}
                      className="px-2.5 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    >
                      <option value={15}>15</option>
                      <option value={30}>30</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* Mode: Instagram Profile Studio */}
            {mode === 'instagram' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      Instagram Profile Full-Resolution Extractor
                    </h2>
                    <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                      Extracts public grids &amp; carousels instantly, or add your{' '}
                      <code className="font-mono text-[#111113] dark:text-[#E4E4E7]">sessionid</code> cookie to paginate timelines.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyIgHarvester}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#E4E4E7] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    {copiedIgHarvester ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied IG Harvester</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy IG Profile Harvester</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <label
                      htmlFor="ig-profile-input"
                      className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                    >
                      Profile URL or @username
                    </label>
                    <input
                      id="ig-profile-input"
                      type="text"
                      value={resolvedIgValue}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setIgProfileInput(nextVal);
                        setUrl(nextVal);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleTriggerInstagramFetch();
                        }
                      }}
                      placeholder="https://www.instagram.com/natgeo/ or @natgeo"
                      className="w-full px-3.5 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-sm text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label
                      htmlFor="ig-session-input"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#71717A]" />
                      <span>Optional sessionid or Cookie Header</span>
                    </label>
                    <div className="relative">
                      <input
                        id="ig-session-input"
                        type={showSessionToken ? 'text' : 'password'}
                        value={instagramSession}
                        onChange={(e) => onInstagramSessionChange?.(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleTriggerInstagramFetch();
                          }
                        }}
                        placeholder="sessionid or csrftoken=...; sessionid=..."
                        className="w-full pl-3.5 pr-9 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      />
                      <button
                        type="button"
                        aria-label={showSessionToken ? 'Hide sessionid' : 'Show sessionid'}
                        onClick={() => setShowSessionToken(!showSessionToken)}
                        className="absolute inset-y-0 right-2.5 flex items-center text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer"
                      >
                        {showSessionToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-3 flex items-end gap-2">
                    <div className="w-24">
                      <label
                        htmlFor="ig-max-posts"
                        className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                      >
                        Max Photos
                      </label>
                      <select
                        id="ig-max-posts"
                        value={instagramMaxPosts}
                        onChange={(e) => onInstagramMaxPostsChange?.(Number(e.target.value))}
                        className="w-full px-2.5 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-xs font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      >
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                        <option value={200}>200</option>
                        <option value={500}>500</option>
                        <option value={1000}>1000</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={isLoading || !resolvedIgValue.trim()}
                      onClick={handleTriggerInstagramFetch}
                      className="flex-1 py-2.5 px-4 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-45 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Fetching...</span>
                        </>
                      ) : (
                        <span>Fetch Profile</span>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save data"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                    <span>
                      Tip: If your server IP hits an Instagram rate limit, run the IG Harvester script in your logged-in tab and paste its JSON.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('paste')}
                    className="inline-flex items-center gap-1 text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline font-medium whitespace-nowrap cursor-pointer"
                  >
                    <span>Open Paste Box</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Mode: Open-Tab Harvester & Relay Bypass */}
            {mode === 'harvester' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Terminal className="w-4 h-4 text-[#71717A] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Open-Tab Console Harvester &amp; Relay Worker
                      </h2>
                      <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5 leading-relaxed">
                        Bypass server geo-blocks or private sessions by running the harvester script in your open gallery browser tab, then pasting the resulting JSON manifest.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyHarvester}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {copiedHarvester ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Harvester Script</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Console Harvester</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode('paste')}
                      className="px-3.5 py-2 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#111113] dark:text-[#E4E4E7] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Paste JSON Output
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <label
                    htmlFor="relay-url-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] shrink-0"
                  >
                    <Server className="w-3.5 h-3.5 text-[#71717A]" />
                    <span>Optional Relay / CORS Worker URL</span>
                  </label>
                  <input
                    id="relay-url-input"
                    type="text"
                    value={relayUrl}
                    onChange={(e) => onRelayUrlChange?.(e.target.value)}
                    placeholder="https://your-non-uk-worker.workers.dev/?url="
                    className="flex-1 px-3.5 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                  />
                </div>
              </div>
            )}

            {/* Mode: Paste Previews / HTML / JSON */}
            {mode === 'paste' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-2 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label
                    htmlFor="custom-html-textarea"
                    className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    Paste Preview Image URLs (one per line), Raw HTML Source, or Harvester JSON Manifest
                  </label>
                  <div className="flex items-center gap-3 shrink-0">
                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-xs text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save bandwidth"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                    {customHtml && (
                      <button
                        type="button"
                        onClick={() => setCustomHtml('')}
                        className="text-xs text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer"
                      >
                        Clear paste box
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="custom-html-textarea"
                  rows={5}
                  value={customHtml}
                  onChange={(e) => setCustomHtml(e.target.value)}
                  placeholder={
                    'https://cdn.example.com/images/thumb/photo_01.jpg\nhttps://example.com/photo/123456\n— or paste View-Source HTML or Harvester JSON —'
                  }
                  className="w-full p-3.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                />
              </div>
            )}
          </form>
        </div>

        {/* Right Column: Web Scraping Toolkit & Target Presets */}
        {!compactHeader && (
          <aside className="lg:col-span-5 xl:col-span-4 fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-[0.06em] text-[#71717A]">
                <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold whitespace-nowrap shrink-0">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>Scraper Engine</span>
                </span>
                <span className="truncate whitespace-nowrap text-right">Un-Shrink · Deep</span>
              </div>

              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Extraction Presets &amp; Targets
                </h2>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  Test extraction with pre-configured high-resolution photo sets or nested multi-gallery archives.
                </p>
              </div>

              {/* Sample Preset Buttons */}
              <div className="space-y-2 pt-1">
                {SAMPLE_PRESET_META.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleSelectSamplePreset(preset.id)}
                    className="w-full p-2.5 rounded-xl bg-[#F6F6F4] hover:bg-[#EEEEEC] dark:bg-[#09090B] dark:hover:bg-white/[0.05] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate font-mono mt-0.5">
                        {preset.category} · {preset.imageCount} images
                      </div>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#71717A] group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 transition-colors" />
                  </button>
                ))}
              </div>
            </div>

            {/* Heuristics Specs */}
            <div className="pt-3 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-1.5 text-[11px] font-mono text-[#71717A]">
              <div className="flex items-center justify-between">
                <span>CDN Un-Shrinking:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Enabled</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Instagram GraphSidecar:</span>
                <span className="text-[#111113] dark:text-[#E4E4E7]">Carousel Resolve</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Nested Spider:</span>
                <span className="text-[#111113] dark:text-[#E4E4E7]">Same-Origin Crawl</span>
              </div>
            </div>
          </aside>
        )}
      </section>
    </div>
  );
};
