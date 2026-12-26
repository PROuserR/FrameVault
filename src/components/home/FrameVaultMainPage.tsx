'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';
import {
  Globe,
  Images,
  SlidersHorizontal,
  Film,
  Users,
  ImagePlus,
  Gamepad2,
  BookOpen,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Layers,
  HardDrive,
  Sparkles,
  Search,
  Copy,
  CheckCircle2,
  Palette,
} from 'lucide-react';
import type { WorkspaceTabId } from '@/utils/editor/unifiedEditorLogic';
import heroImg from '@/assets/images/hero_framevault_vision_1798314505220.jpg';
import pipelineImg from '@/assets/images/darkroom_creative_pipeline_1798314504919.jpg';

interface FrameVaultMainPageProps {
  onSelectTab: (tab: WorkspaceTabId) => void;
  onRunNatureSample?: () => void;
}

const HERO_IMAGE_PATH = heroImg.src;
const PIPELINE_IMAGE_PATH = pipelineImg.src;

export const FrameVaultMainPage: React.FC<FrameVaultMainPageProps> = ({
  onSelectTab,
  onRunNatureSample,
}) => {
  return (
    <div className="space-y-10 sm:space-y-14 pb-12 animate-panel-enter">
      {/* 1. Hero Section: Sovereign Creative Operating System */}
      <section className="relative overflow-hidden rounded-3xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] p-6 sm:p-9 lg:p-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Hero Narrative */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.12em] text-[#71717A] dark:text-[#A1A1AA]">
              <span className="font-semibold text-[#2F6BFF] dark:text-[#3B6CFF]">
                FrameVault OS
              </span>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span>The Local Creative Media Workstation</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[46px] font-bold text-[#111113] dark:text-[#F4F4F6] tracking-[-0.035em] leading-[1.08] [text-wrap:balance]">
              The sovereign optical workstation for high-velocity extraction and visual creation.
            </h1>

            <p className="text-sm sm:text-base text-[#52525B] dark:text-[#A1A1AA] leading-relaxed max-w-2xl">
              Unite high-velocity web scraping, air-gapped local &amp; SMB network galleries, offline perceptual intelligence, non-destructive photo darkroom grading, 24fps GIF89a motion synthesis, and dual Gemini + ComfyUI diffusion into one fluid, private desktop environment.
            </p>

            {/* Primary Action Row */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onSelectTab('scraper')}
                data-testid="hero-launch-scraper"
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-xl text-sm font-semibold transition-colors shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-4 h-4" />
                <span>Open Web Scraper</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('gallery')}
                data-testid="hero-launch-gallery"
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Images className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Explore Image Viewer</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('generate')}
                className="inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>AI Gen &amp; Edit</span>
              </button>
            </div>

            {/* Quiet trust markers */}
            <div className="pt-3 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#71717A] dark:text-[#71717A] font-mono">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>100% On-Device SQLite</span>
              </span>
              <span className="flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Air-Gapped LAN SMB</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Zero Cloud Lock-In</span>
              </span>
            </div>
          </div>

          {/* Right Hero Visual Showcase */}
          <div className="lg:col-span-5 relative group">
            <div className="relative aspect-[16/10] sm:aspect-[16/9] lg:aspect-[4/3] rounded-2xl overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] bg-[#09090B] shadow-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={HERO_IMAGE_PATH}
                alt="FrameVault high-tech optical workstation with ultra-wide curved OLED displays showing high-resolution gallery photography and waveforms"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500 ease-out"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
              />
              <div className="absolute bottom-4 left-4 right-4 text-white text-xs space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                  <span>DUAL-ENGINE WORKSTATION</span>
                  <span className="text-emerald-400 font-semibold">ONLINE · LOCAL</span>
                </div>
                <p className="font-medium text-white/95 text-[13px] leading-snug">
                  High-throughput web extraction, master un-shrinking, and offline perceptual intelligence.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Architectural Pillars: Why FrameVault */}
      <section aria-labelledby="pillars-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#71717A]">
              Core Architecture
            </div>
            <h2
              id="pillars-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight mt-0.5"
            >
              Engineered for local control and lossless fidelity
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] max-w-md">
            Four foundational principles governing how FrameVault captures, indexes, processes, and protects creative media.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="fv-surface rounded-2xl p-5 sm:p-6 border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                <HardDrive className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
                01. Absolute Local Sovereignty
              </h3>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-1.5">
                All settings, thumbnails, albums, and ratings persist inside a high-speed local SQLite database with zero telemetry and air-gapped LAN SMB network shares.
              </p>
            </div>
            <div className="pt-2 text-[11px] font-mono text-[#71717A]">
              WAL Mode · Zero Cloud Lock-In
            </div>
          </div>

          <div className="fv-surface rounded-2xl p-5 sm:p-6 border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                <Globe className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
                02. Lossless Master Extraction
              </h3>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-1.5">
                Heuristic pattern matchers peel back CDN thumbnail parameters to recover original camera masters from complex web structures, galleries, and Instagram carousels.
              </p>
            </div>
            <div className="pt-2 text-[11px] font-mono text-[#71717A]">
              Deep Resolve · Spider Crawling
            </div>
          </div>

          <div className="fv-surface rounded-2xl p-5 sm:p-6 border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
                <Copy className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
                03. Perceptual Intelligence
              </h3>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-1.5">
                Exact binary SHA-256 duplicate detection combined with 64-bit dHash perceptual clustering and multimodal natural language visual search running locally in under 15ms.
              </p>
            </div>
            <div className="pt-2 text-[11px] font-mono text-[#71717A]">
              SHA-256 · dHash · Vector Search
            </div>
          </div>

          <div className="fv-surface rounded-2xl p-5 sm:p-6 border border-[#E2E2DF] dark:border-white/[0.08] space-y-3 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-3">
                <Palette className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]">
                04. Complete Creative Pipeline
              </h3>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-1.5">
                Non-destructive color grading, multi-format conversion (PNG, AVIF, WebP, TIFF), 24fps GIF89a crossfade animations, and dual Gemini + ComfyUI generative diffusion.
              </p>
            </div>
            <div className="pt-2 text-[11px] font-mono text-[#71717A]">
              Darkroom · GIF89a · Generative
            </div>
          </div>
        </div>
      </section>

      {/* 3. Interactive Studio Matrix: Asymmetric Bento Grid */}
      <section aria-labelledby="studios-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#71717A]">
              Workstation Studios
            </div>
            <h2
              id="studios-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight mt-0.5"
            >
              Every creative tool under one roof
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] max-w-md">
            Click any studio card to immediately launch its specialized workspace with seamless cross-studio Working Tray handoffs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* Tile 1: Web Scraper & Media Extractor (Col 7) */}
          <article className="md:col-span-7 fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-6 flex flex-col justify-between gap-4 group">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
                <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Studio 01 · Ingestion</span>
                </span>
                <span>Web &amp; Social</span>
              </div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6]">
                Web Scraper &amp; Media Extractor
              </h3>
              <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                Extract full-resolution media from any webpage, Instagram profile, or nested gallery hub. Features deep-resolve unshrinking, multi-threaded task queues with delay throttling, and console harvester scripts to bypass geo-blocks.
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E2DF]/60 dark:border-white/[0.06]">
              <div className="text-[11px] font-mono text-[#71717A]">
                Single URL · Bulk Task Queue · Spider Crawl · Instagram
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('scraper')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-white dark:hover:bg-[#E4E4E7] text-white dark:text-[#111113] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Launch Scraper</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>

          {/* Tile 2: Image Viewer & Duplicate Intelligence (Col 5) */}
          <article className="md:col-span-5 fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-6 flex flex-col justify-between gap-4 group">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <Images className="w-3.5 h-3.5" />
                  <span>Studio 02 · Vault</span>
                </span>
                <span>Local &amp; SMB</span>
              </div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6]">
                Image Viewer &amp; Duplicate Intelligence
              </h3>
              <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                Browse disk directories and Wi-Fi SMB shares. Detect exact SHA-256 and perceptual dHash near-duplicates with Best Quality keep recommendations, or search using natural language visual queries.
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E2DF]/60 dark:border-white/[0.06]">
              <div className="text-[11px] font-mono text-[#71717A]">
                SHA-256 · Visual Search · Side-by-Side Compare
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('gallery')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Open Gallery</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </article>

          {/* Tile 3: Photo Editor, Crop & Format Conversion (Col 6 with Image) */}
          <article className="md:col-span-6 fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] overflow-hidden flex flex-col justify-between group">
            <div className="relative aspect-[16/9] bg-[#09090B] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={PIPELINE_IMAGE_PATH}
                alt="Contemporary digital darkroom workspace with color calibrated display and camera lenses"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
              />
              <div className="absolute bottom-3 left-4 right-4 text-white text-xs">
                <span className="font-mono text-[10px] text-zinc-300 uppercase tracking-wider">
                  STUDIO 03 · DARKROOM
                </span>
                <h4 className="font-display text-base font-bold text-white mt-0.5">
                  Photo Editor, Filters &amp; Format Converter
                </h4>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-3 flex-1 flex flex-col justify-between">
              <p className="text-xs sm:text-[13px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                Non-destructive exposure, tonal curves, color filters, face-aware AR lenses, exact aspect ratio cropping, markup brush layers, and lossless batch format conversion (PNG, WebP, AVIF, JPEG, ICO, TIFF).
              </p>
              <div className="pt-2 flex items-center justify-between border-t border-[#E2E2DF]/60 dark:border-white/[0.06]">
                <span className="text-[11px] font-mono text-[#71717A]">
                  7 Professional Grading Tools
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTab('editor')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-white dark:hover:bg-[#E4E4E7] text-white dark:text-[#111113] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Launch Editor</span>
                </button>
              </div>
            </div>
          </article>

          {/* Tile 4: Generative AI, GIF Motion & Face Sorting (Col 6 Grid) */}
          <div className="md:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Sub-card: AI Gen & Edit */}
            <article className="fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold">STUDIO 04</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-1.5">
                  AI Gen &amp; Edit
                </h4>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  Dual-engine Gemini 2.5/Flash and local ComfyUI/SD synthesis. Multi-reference outfit editing and prompt engineering.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('generate')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
              >
                <span>Open AI Gen</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>

            {/* Sub-card: GIF89a Motion */}
            <article className="fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">STUDIO 05</span>
                  <Film className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-1.5">
                  GIF89a Motion
                </h4>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  256-color quantization, Bayer dithering, video clip trimming, boomerang loops, and crossfade transitions up to 24fps.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('gif')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
              >
                <span>Launch Motion</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>

            {/* Sub-card: Face & ID Sort */}
            <article className="fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                  <span className="text-blue-600 dark:text-blue-400 font-semibold">STUDIO 06</span>
                  <Users className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-1.5">
                  Face &amp; ID Sort
                </h4>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  Local InsightFace + ONNX embeddings and Gemini vision to filter landscapes and group portraits by subject identity.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('classifier')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
              >
                <span>Open Classifier</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>

            {/* Sub-card: Pixel Blast Arcade */}
            <article className="fv-surface rounded-2xl border border-[#E2E2DF] dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                  <span className="text-pink-600 dark:text-pink-400 font-semibold">STUDIO 07</span>
                  <Gamepad2 className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-1.5">
                  Pixel Blast Arcade
                </h4>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1 leading-relaxed">
                  Tactical block puzzle arcade game where clearing rows reveals custom collectible gallery decks with chiptune soundscapes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('pixelblast')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
              >
                <span>Play Pixel Blast</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>
          </div>
        </div>
      </section>

      {/* 4. Quantitative Rigor: Performance & Security Metrics */}
      <section className="rounded-2xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] p-6 sm:p-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 text-center divide-y lg:divide-y-0 lg:divide-x divide-[#E2E2DF] dark:divide-white/[0.08]">
          <div className="space-y-1 pt-4 lg:pt-0">
            <div className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] font-mono tabular-nums">
              &lt; 15 ms
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Perceptual dHash &amp; SHA-256 Hashing
            </p>
          </div>

          <div className="space-y-1 pt-4 lg:pt-0">
            <div className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] font-mono tabular-nums">
              100%
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Air-Gapped On-Device Persistence
            </p>
          </div>

          <div className="space-y-1 pt-4 lg:pt-0">
            <div className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] font-mono tabular-nums">
              0
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              External Cloud Storage Lock-In
            </p>
          </div>

          <div className="space-y-1 pt-4 lg:pt-0">
            <div className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] font-mono tabular-nums">
              9 Studios
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Unified Under One Working Tray
            </p>
          </div>
        </div>
      </section>

      {/* 5. Quick-Start Workflows */}
      <section aria-labelledby="workflows-heading" className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2
            id="workflows-heading"
            className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6]"
          >
            Curated Workflows
          </h2>
          <span className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
            Instant launch shortcuts
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => {
              if (onRunNatureSample) {
                onRunNatureSample();
              } else {
                onSelectTab('scraper');
              }
            }}
            className="p-4 text-left rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 transition-colors cursor-pointer group space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[#111113] dark:text-[#F4F4F6]">
                Extract Sample Exhibition
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#71717A] group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] line-clamp-2">
              Launch Web Scraper with 6 high-resolution nature artworks and master unshrink heuristics.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('gallery')}
            className="p-4 text-left rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 transition-colors cursor-pointer group space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[#111113] dark:text-[#F4F4F6]">
                Audit Duplicate Photos
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#71717A] group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] line-clamp-2">
              Open Duplicate Intelligence in Image Viewer to cluster exact bytes and perceptual near-copies.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('gif')}
            className="p-4 text-left rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 transition-colors cursor-pointer group space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[#111113] dark:text-[#F4F4F6]">
                Create Looping GIF
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#71717A] group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] line-clamp-2">
              Trim video clips or assemble still frame sequences with Bayer dithering and boomerang loops.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('docs')}
            className="p-4 text-left rounded-xl fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 transition-colors cursor-pointer group space-y-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[#111113] dark:text-[#F4F4F6]">
                API &amp; Manual
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#71717A] group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
            </div>
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] line-clamp-2">
              Explore OpenAPI specifications, deployment guides, keyboard shortcuts, and REST endpoints.
            </p>
          </button>
        </div>
      </section>
    </div>
  );
};
