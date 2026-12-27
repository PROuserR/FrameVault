import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_MANUAL_CHAPTERS,
  USER_MANUAL_PLAYBOOKS,
  filterUserManualChapters,
} from '@/utils/docs/userManualContent.ts';

describe('userManualContent', () => {
  it('covers every core studio and avoids outdated img2img jargon', () => {
    assert.ok(USER_MANUAL_CHAPTERS.length >= 7);
    assert.ok(USER_MANUAL_PLAYBOOKS.length >= 3);

    const combinedText = USER_MANUAL_CHAPTERS.map((c) =>
      `${c.title} ${c.summary} ${c.bestResultsTips.map((t) => `${t.title} ${t.detail}`).join(' ')}`
    ).join(' ');

    assert.match(combinedText, /Capture Studio/);
    assert.match(combinedText, /Folder Gallery/);
    assert.match(combinedText, /Online SMB/);
    assert.match(combinedText, /Video Player/);
    assert.match(combinedText, /poster frame/i);
    assert.match(combinedText, /Photo Editor/);
    assert.match(combinedText, /GIF89a/);
    assert.match(combinedText, /A-B loop/i);
    assert.match(combinedText, /Face & ID Sort/);
    assert.match(combinedText, /AI Edit/);
    assert.match(combinedText, /Qwen Image 2\.1 Turbo/i);
    assert.match(combinedText, /SQLite/);
    assert.match(combinedText, /Virtual Albums/);
    assert.match(combinedText, /Contact Sheet/);
    assert.match(combinedText, /Split Wipe/);
    assert.match(combinedText, /Pixel Blast/);
    assert.match(combinedText, /Mode & AI/);
    assert.match(combinedText, /2-ply/);
    assert.match(combinedText, /TanStack/);
    assert.doesNotMatch(combinedText, /\bimg2img\b/i);

    const allManualText = [
      ...USER_MANUAL_CHAPTERS.map((c) => `${c.whenToUse} ${c.summary} ${c.bestResultsTips.map((t) => t.detail).join(' ')}`),
      ...USER_MANUAL_PLAYBOOKS.map((p) => p.steps.join(' ')),
    ].join(' ');
    assert.match(allManualText, /1–8/);
    assert.match(allManualText, /Settings \(key 8\)/);
    assert.match(allManualText, /key 9 for Online SMB/);
    assert.doesNotMatch(allManualText, /1–7 and 9|Settings \(key 9\)|key 8 for Online SMB/);
  });

  it('filters manual chapters cleanly by category and search query', () => {
    const all = filterUserManualChapters('all', '');
    assert.equal(all.length, USER_MANUAL_CHAPTERS.length);

    const bestPractices = filterUserManualChapters('best-practices', '');
    assert.ok(bestPractices.length >= 1);
    assert.ok(bestPractices.every((c) => c.category === 'best-practices'));

    const qwenHits = filterUserManualChapters('all', 'Qwen');
    assert.ok(qwenHits.some((c) => c.id === 'ai-image-gen'));

    const subtitleHits = filterUserManualChapters('all', 'subtitles');
    assert.ok(subtitleHits.some((c) => c.id === 'video-player-and-gif'));

    const hoverHits = filterUserManualChapters('all', 'hover');
    assert.ok(hoverHits.some((c) => c.id === 'folder-gallery'));

    const gifHits = filterUserManualChapters('all', 'Ping-Pong');
    assert.ok(gifHits.some((c) => c.id === 'video-player-and-gif'));
    assert.ok(gifHits.some((c) => c.id === 'gif-motion'));

    const pbHits = filterUserManualChapters('all', 'Pixel Blast');
    assert.ok(pbHits.some((c) => c.id === 'pixel-blast'));

    assert.ok(USER_MANUAL_PLAYBOOKS.some((p) => p.id === 'playbook-video-highlight-gif'));
    assert.ok(USER_MANUAL_PLAYBOOKS.some((p) => p.id === 'playbook-pixel-blast-race'));

    const empty = filterUserManualChapters('studios', 'xyznonexistenttoken999');
    assert.equal(empty.length, 0);
  });
});
