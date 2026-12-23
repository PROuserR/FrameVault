import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerAppGuideOffline,
  buildAssistantSystemPrompt,
  getAssistantQuickPrompts,
  STUDIO_DIRECTORY_META,
  suggestAssistantActions,
} from '@/utils/assistant/assistantGuideLogic';
import { WORKSPACE_TABS } from '@/utils/editor/unifiedEditorLogic';

test('STUDIO_DIRECTORY_META covers every active WorkspaceTabId cleanly', () => {
  for (const tab of WORKSPACE_TABS) {
    const meta = STUDIO_DIRECTORY_META[tab];
    assert.ok(meta, `Missing directory metadata for tab: ${tab}`);
    assert.ok(meta.name.trim().length > 0);
    assert.ok(meta.summary.trim().length > 20);
    assert.ok(meta.keyActions.length >= 2);
  }
});

test('getAssistantQuickPrompts returns tailored starter questions for every studio', () => {
  for (const tab of WORKSPACE_TABS) {
    const prompts = getAssistantQuickPrompts(tab);
    assert.ok(prompts.length >= 2, `Expected quick prompts for ${tab}`);
    for (const p of prompts) {
      assert.ok(p.label.trim().length > 0);
      assert.ok(p.prompt.trim().length > 10);
    }
  }
});

test('buildAssistantSystemPrompt includes current studio name, tray counts, SQLite, and shortcuts', () => {
  const prompt = buildAssistantSystemPrompt({
    activeTab: 'generate',
    extractedCount: 14,
    trayCount: 3,
  });
  assert.match(prompt, /AI Image Gen/);
  assert.match(prompt, /Extracted images in session: 14/);
  assert.match(prompt, /Items staged in Working Tray: 3/);
  assert.match(prompt, /Cmd\/Ctrl\+K/);
  assert.match(prompt, /SQLite Database Backup & Restore/);
  assert.match(prompt, /Virtual Albums/);
  assert.match(prompt, /Contact Sheet/);
  assert.match(prompt, /Ctrl\/⌘\+Z/);
  assert.match(prompt, /1-8 \(switch studios\)/);
  assert.match(prompt, /9 \(jump to Gallery · Online SMB\)/);
  assert.doesNotMatch(prompt, /1-7 & 9/);
  assert.match(prompt, /framevault-actions/);
  assert.match(prompt, /generate_image/);
  assert.match(prompt, /B \(add timestamp bookmark\)/);
});

test('answerAppGuideOffline resolves common FrameVault workflows cleanly', () => {
  const ctx = { activeTab: 'scraper' as const, extractedCount: 0, trayCount: 0 };

  const editorAns = answerAppGuideOffline('Where can I rotate an image and add stickers?', ctx);
  assert.ok(editorAns);
  assert.equal(editorAns.matchedTopic, 'photo-editor');
  assert.match(editorAns.reply, /Photo Editor/);
  assert.match(editorAns.reply, /Ctrl\/⌘\+Z/);

  const downloadAns = answerAppGuideOffline('Why did my ZIP miss images and how do I verify checksums?', ctx);
  assert.ok(downloadAns);
  assert.equal(downloadAns.matchedTopic, 'capture-lossless');
  assert.match(downloadAns.reply, /SHA-256/);

  const styleAns = answerAppGuideOffline('How do Prompt Styles and Surprise Mix work?', ctx);
  assert.ok(styleAns);
  assert.equal(styleAns.matchedTopic, 'image-gen');
  assert.match(styleAns.reply, /Prompt Styles/);

  const tourAns = answerAppGuideOffline('Give me a tour of the app', ctx);
  assert.ok(tourAns);
  assert.equal(tourAns.matchedTopic, 'tour');
  assert.match(tourAns.reply, /8 studios/);
  assert.match(tourAns.reply, /8\. \*\*Settings\*\*/);
  assert.match(tourAns.reply, /SQLite/);

  const smbAns = answerAppGuideOffline('How do I discover an SMB NAS device on my LAN?', ctx);
  assert.ok(smbAns);
  assert.equal(smbAns.matchedTopic, 'smb-gallery');
  assert.match(smbAns.reply, /Online SMB/);
  assert.match(smbAns.reply, /press \*\*9\*\*/);
  assert.match(smbAns.reply, /Ready to Save/);

  const videoGifAns = answerAppGuideOffline('How do I make a GIF from a video clip with subtitles?', ctx);
  assert.ok(videoGifAns);
  assert.equal(videoGifAns.matchedTopic, 'gif-motion');
  assert.match(videoGifAns.reply, /GIF89a/);
  assert.match(videoGifAns.reply, /A-B Loop/);
  assert.match(videoGifAns.reply, /bookmark/i);

  const backupAns = answerAppGuideOffline('How do I export a SQLite backup or use global search?', ctx);
  assert.ok(backupAns);
  assert.equal(backupAns.matchedTopic, 'sqlite-backup');
  assert.match(backupAns.reply, /\*\*Settings\*\* \(\*\*8\*\*\)/);
  assert.match(backupAns.reply, /Merge/);
  assert.match(backupAns.reply, /Replace/);

  const shortcutsAns = answerAppGuideOffline(
    'What keyboard shortcuts exist across FrameVault and how does ⌘K global search work?',
    ctx
  );
  assert.ok(shortcutsAns);
  assert.equal(shortcutsAns.matchedTopic, 'shortcuts');
  assert.match(shortcutsAns.reply, /1–8.*switch studios/);
  assert.match(shortcutsAns.reply, /`9` Gallery · Online SMB/);
  assert.doesNotMatch(shortcutsAns.reply, /1–7, 9/);
  assert.match(shortcutsAns.reply, /K.*keep/i);
  assert.match(shortcutsAns.reply, /H.*hide UI/i);
  assert.match(shortcutsAns.reply, /B.*bookmark/i);

  const toolsAns = answerAppGuideOffline('How do virtual albums, duplicate detection, and contact sheets work?', ctx);
  assert.ok(toolsAns);
  assert.equal(toolsAns.matchedTopic, 'gallery-tools');
  assert.match(toolsAns.reply, /Split Wipe/);
  assert.match(toolsAns.reply, /Bulk Rename/);
});

test('suggestAssistantActions proposes actionable studio jumps without redundant current-tab clutter', () => {
  const actionsFromScraper = suggestAssistantActions(
    'Open Photo Editor to crop or add stickers, or generate styles in AI Image Gen.',
    'scraper'
  );
  assert.ok(actionsFromScraper.some((a) => a.tab === 'editor'));
  assert.ok(actionsFromScraper.some((a) => a.tab === 'generate'));
  assert.ok(!actionsFromScraper.some((a) => a.tab === 'scraper'));

  const cropSpecific = suggestAssistantActions(
    'Use Crop & Resize inside Photo Editor.',
    'editor'
  );
  assert.equal(cropSpecific[0]?.editorTool, 'crop');
  assert.equal(cropSpecific[0]?.label, 'Jump to Crop');

  const sqliteActions = suggestAssistantActions(
    'Export your SQLite backup in Settings or check keyboard shortcuts in docs.',
    'gallery'
  );
  assert.ok(sqliteActions.some((a) => a.tab === 'settings'));
  assert.ok(sqliteActions.some((a) => a.tab === 'docs'));

  const noFalseFilterAction = suggestAssistantActions(
    'Search SQLite live and jump straight to Gallery with that filter active.',
    'docs'
  );
  assert.ok(!noFalseFilterAction.some((a) => a.id === 'go-editor-filters'));
});
