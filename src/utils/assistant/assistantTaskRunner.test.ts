import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantTaskSystemInstruction,
  extractAssistantTaskPlanFromText,
  isExplicitAutomationRequest,
  parseOfflineAutomationCommand,
  sanitizeAssistantTaskAction,
} from '@/utils/assistant/assistantTaskRunner';

test('buildAssistantTaskSystemInstruction documents core automation verbs and safety rules', () => {
  const prompt = buildAssistantTaskSystemInstruction();
  assert.match(prompt, /framevault-actions/);
  assert.match(prompt, /generate_image/);
  assert.match(prompt, /generate_workflow/);
  assert.match(prompt, /create_virtual_album/);
  assert.match(prompt, /sqlite_search/);
  assert.match(prompt, /set_theme/);
  assert.match(prompt, /followUp/);
});

test('sanitizeAssistantTaskAction validates enums, URLs, and rejects unsafe or invalid actions', () => {
  assert.equal(sanitizeAssistantTaskAction({ type: 'navigate', tab: 'unknown' }), null);
  assert.equal(
    sanitizeAssistantTaskAction({ type: 'scrape_url', url: 'javascript:alert(1)' }),
    null
  );
  assert.equal(sanitizeAssistantTaskAction({ type: 'generate_image', prompt: '   ' }), null);

  const validNav = sanitizeAssistantTaskAction({
    type: 'navigate',
    label: 'Crop tool',
    tab: 'editor',
    editorTool: 'crop',
  });
  assert.deepEqual(validNav, {
    type: 'navigate',
    label: 'Crop tool',
    tab: 'editor',
    editorTool: 'crop',
  });

  const validGen = sanitizeAssistantTaskAction({
    type: 'generate_image',
    prompt: 'Sunlit greenhouse with ferns',
    aspectRatio: '16:9',
    styleIds: ['kodachrome-64', 'not-a-real-style'],
    followUp: 'editor-filters',
  });
  assert.equal(validGen?.type, 'generate_image');
  if (validGen?.type === 'generate_image') {
    assert.deepEqual(validGen.styleIds, ['kodachrome-64']);
    assert.equal(validGen.followUp, 'editor-filters');
    assert.equal(validGen.aspectRatio, '16:9');
  }
});

test('extractAssistantTaskPlanFromText strips framevault-actions block and returns validated steps', () => {
  const raw = [
    'On it! I will generate that wallpaper and switch to light mode.',
    '```framevault-actions',
    JSON.stringify([
      {
        type: 'generate_image',
        label: 'Generate misty lighthouse',
        prompt: 'Misty coastal lighthouse at dawn',
        aspectRatio: '16:9',
        followUp: 'editor',
      },
      { type: 'set_theme', label: 'Switch to Light Mode', mode: 'light' },
      { type: 'scrape_url', url: 'file:///etc/passwd' },
    ]),
    '```',
  ].join('\n');

  const res = extractAssistantTaskPlanFromText(raw);
  assert.equal(res.cleanText, 'On it! I will generate that wallpaper and switch to light mode.');
  assert.equal(res.actions.length, 2);
  assert.equal(res.actions[0]?.type, 'generate_image');
  assert.equal(res.actions[1]?.type, 'set_theme');
});

test('parseOfflineAutomationCommand parses single image gen, chaining, workflows, SQLite, theme, and nav', () => {
  // Single image gen + aspect ratio + follow-up editor chain
  const single = parseOfflineAutomationCommand(
    'Generate a 16:9 cinematic image of a neon ramen shop in the rain and open it in Photo Editor'
  );
  assert.ok(single);
  assert.equal(single.actions.length, 1);
  assert.equal(single.actions[0]?.type, 'generate_image');
  if (single.actions[0]?.type === 'generate_image') {
    assert.equal(single.actions[0].aspectRatio, '16:9');
    assert.equal(single.actions[0].followUp, 'editor');
    assert.ok(single.actions[0].styleIds?.includes('anamorphic-noir'));
    assert.match(single.actions[0].prompt, /neon ramen shop/i);
  }

  // Multi-image workflow (run/generate -> autoStart: true)
  const wf = parseOfflineAutomationCommand('Generate 6 photos of minimalist ceramic mugs on oak table');
  assert.ok(wf);
  assert.equal(wf.actions[0]?.type, 'generate_workflow');
  if (wf.actions[0]?.type === 'generate_workflow') {
    assert.equal(wf.actions[0].count, 6);
    assert.equal(wf.actions[0].autoStart, true);
  }

  // Multi-image workflow planning ("plan/draft workflow" -> autoStart: false)
  const wfPlan = parseOfflineAutomationCommand('Plan a 12-shot workflow for brutalist tea house architecture');
  assert.ok(wfPlan);
  assert.equal(wfPlan.actions[0]?.type, 'generate_workflow');
  if (wfPlan.actions[0]?.type === 'generate_workflow') {
    assert.equal(wfPlan.actions[0].count, 12);
    assert.equal(wfPlan.actions[0].autoStart, false);
  }

  // Multi-image workflow automate ("automate workflow" -> autoStart: true)
  const wfAuto = parseOfflineAutomationCommand('Automate a 4-shot workflow of botanical glass terrariums');
  assert.ok(wfAuto);
  assert.equal(wfAuto.actions[0]?.type, 'generate_workflow');
  if (wfAuto.actions[0]?.type === 'generate_workflow') {
    assert.equal(wfAuto.actions[0].count, 4);
    assert.equal(wfAuto.actions[0].autoStart, true);
  }

  // Attachment edit -> img2img
  const edit = parseOfflineAutomationCommand('Restyle this into vintage watercolor and crop it', {
    hasAttachment: true,
  });
  assert.ok(edit);
  assert.equal(edit.actions[0]?.type, 'generate_image');
  if (edit.actions[0]?.type === 'generate_image') {
    assert.equal(edit.actions[0].mode, 'img2img');
    assert.equal(edit.actions[0].useAttachment, true);
    assert.equal(edit.actions[0].followUp, 'editor-crop');
  }

  // Compound album + theme + navigation
  const combo = parseOfflineAutomationCommand(
    'Create virtual album "Kyoto Trip", switch to light mode, and open Online SMB'
  );
  assert.ok(combo);
  assert.ok(combo.actions.some((a) => a.type === 'create_virtual_album' && a.name === 'Kyoto Trip'));
  assert.ok(combo.actions.some((a) => a.type === 'set_theme' && a.mode === 'light'));
  assert.ok(combo.actions.some((a) => a.type === 'navigate' && a.tab === 'gallery' && a.gallerySource === 'smb'));

  // SQLite search
  const search = parseOfflineAutomationCommand('Search SQLite for sunset');
  assert.ok(search);
  assert.equal(search.actions[0]?.type, 'sqlite_search');

  // Pure questions must NOT trigger offline automation
  assert.equal(parseOfflineAutomationCommand('How do I generate an image in FrameVault?'), null);
  assert.equal(parseOfflineAutomationCommand('What keyboard shortcuts exist?'), null);
  assert.equal(parseOfflineAutomationCommand('Write a vivid image prompt for a lighthouse'), null);

  assert.equal(isExplicitAutomationRequest('Open Online SMB'), true);
  assert.equal(isExplicitAutomationRequest('How do I open Online SMB?'), false);
});
