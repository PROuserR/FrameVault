import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPromptAffixes,
  buildAlbumPromptSystemInstruction,
  buildAlbumPromptUserInstruction,
  formatFinalPromptList,
  isSupportedAlbumImageFile,
  normalizeAlbumPromptStyle,
  sanitizeGeneratedImagePrompt,
  sortAlbumEntriesNatural,
  summarizeAlbumPromptItems,
  type AlbumPromptItem,
} from './albumPromptLogic.ts';

function makeItem(overrides: Partial<AlbumPromptItem>): AlbumPromptItem {
  return {
    id: overrides.id || 'item-1',
    filename: overrides.filename || 'photo.jpg',
    relativePath: overrides.relativePath || overrides.filename || 'photo.jpg',
    previewUrl: overrides.previewUrl || 'data:image/jpeg;base64,AA==',
    status: overrides.status || 'done',
    prompt: overrides.prompt ?? 'Editorial portrait in warm late afternoon sunlight',
    engineLabel: overrides.engineLabel || 'Online · Gemini 4 Hydrogen',
    durationMs: overrides.durationMs ?? 820,
    error: overrides.error,
  };
}

test('normalizeAlbumPromptStyle falls back to detailed-gen for unknown values', () => {
  assert.equal(normalizeAlbumPromptStyle('flux-natural'), 'flux-natural');
  assert.equal(normalizeAlbumPromptStyle('sdxl-tags'), 'sdxl-tags');
  assert.equal(normalizeAlbumPromptStyle('concise'), 'concise');
  assert.equal(normalizeAlbumPromptStyle('edit-instruction'), 'edit-instruction');
  assert.equal(normalizeAlbumPromptStyle('invalid-style'), 'detailed-gen');
});

test('isSupportedAlbumImageFile filters non-images and SVGs cleanly', () => {
  assert.equal(isSupportedAlbumImageFile({ name: 'look_01.jpg', type: 'image/jpeg' }), true);
  assert.equal(isSupportedAlbumImageFile({ name: 'frame.webp', type: '' }), true);
  assert.equal(isSupportedAlbumImageFile({ name: 'vector.svg', type: 'image/svg+xml' }), false);
  assert.equal(isSupportedAlbumImageFile({ name: 'notes.txt', type: 'text/plain' }), false);
});

test('sortAlbumEntriesNatural sorts numeric filenames in human order', () => {
  const input = [
    { filename: 'shot_10.jpg', relativePath: 'album/shot_10.jpg' },
    { filename: 'shot_2.jpg', relativePath: 'album/shot_2.jpg' },
    { filename: 'shot_1.jpg', relativePath: 'album/shot_1.jpg' },
  ];
  const sorted = sortAlbumEntriesNatural(input);
  assert.deepEqual(
    sorted.map((x) => x.filename),
    ['shot_1.jpg', 'shot_2.jpg', 'shot_10.jpg']
  );
});

test('sanitizeGeneratedImagePrompt removes thought blocks, markdown wrappers, and conversational chatter', () => {
  const raw = `<|channel>thought internal reasoning <channel|>\nHere is the image generation prompt:\n\`\`\`text\n"Prompt: A weathered brass compass resting on wet cobblestones at twilight"\n\`\`\``;
  const clean = sanitizeGeneratedImagePrompt(raw, {
    prefix: '35mm editorial film,',
    suffix: ', crisp shallow depth of field',
  });
  assert.equal(
    clean,
    '35mm editorial film, A weathered brass compass resting on wet cobblestones at twilight, crisp shallow depth of field'
  );
});

test('applyPromptAffixes omits affixes cleanly when empty', () => {
  assert.equal(applyPromptAffixes('Neon diner at midnight'), 'Neon diner at midnight');
  assert.equal(
    applyPromptAffixes('Neon diner at midnight', 'cinematic', 'rain reflections'),
    'cinematic, Neon diner at midnight, rain reflections'
  );
});

test('summarizeAlbumPromptItems counts every status accurately', () => {
  const summary = summarizeAlbumPromptItems([
    makeItem({ id: '1', status: 'done' }),
    makeItem({ id: '2', status: 'done' }),
    makeItem({ id: '3', status: 'error', prompt: '', error: 'Timeout' }),
    makeItem({ id: '4', status: 'processing', prompt: '' }),
    makeItem({ id: '5', status: 'pending', prompt: '' }),
  ]);
  assert.deepEqual(summary, {
    total: 5,
    pending: 1,
    processing: 1,
    done: 2,
    error: 1,
    completedPercent: 60,
  });
});

test('formatFinalPromptList supports double-newline, numbered, filename-prefixed, json, and formula-safe csv', () => {
  const items: AlbumPromptItem[] = [
    makeItem({
      id: 'a',
      filename: '01.jpg',
      relativePath: '01.jpg',
      prompt: 'Sunlit ceramic studio with linen apron',
    }),
    makeItem({
      id: 'b',
      filename: '=evil.jpg',
      relativePath: 'sub/=evil.jpg',
      prompt: 'Quiet cedar bathhouse bathed in steam',
    }),
    makeItem({
      id: 'c',
      filename: '03.jpg',
      relativePath: '03.jpg',
      status: 'error',
      prompt: '',
      error: 'Network failure',
    }),
  ];

  assert.equal(
    formatFinalPromptList(items, { format: 'double-newline' }),
    'Sunlit ceramic studio with linen apron\n\nQuiet cedar bathhouse bathed in steam'
  );
  assert.equal(
    formatFinalPromptList(items, { format: 'numbered' }),
    '1. Sunlit ceramic studio with linen apron\n\n2. Quiet cedar bathhouse bathed in steam'
  );
  assert.equal(
    formatFinalPromptList(items, { format: 'filename-prefixed' }),
    '01.jpg | Sunlit ceramic studio with linen apron\nsub/=evil.jpg | Quiet cedar bathhouse bathed in steam'
  );

  const jsonParsed = JSON.parse(
    formatFinalPromptList(items, { format: 'json', albumName: 'Test Album', style: 'flux-natural' })
  );
  assert.equal(jsonParsed.albumName, 'Test Album');
  assert.equal(jsonParsed.totalImages, 3);
  assert.equal(jsonParsed.promptCount, 2);
  assert.equal(jsonParsed.prompts.length, 2);

  const csv = formatFinalPromptList(items, { format: 'csv' });
  assert.ok(csv.includes("'=evil.jpg"));
  assert.ok(csv.includes('Network failure'));
});

test('prompt instruction builders embed style and optional custom guidance', () => {
  const sys = buildAlbumPromptSystemInstruction('sdxl-tags');
  assert.ok(sys.toLowerCase().includes('comma-separated'));
  const usr = buildAlbumPromptUserInstruction({
    style: 'flux-natural',
    filename: 'hero.png',
    customGuidance: 'Emphasize fabric textures',
  });
  assert.ok(usr.includes('hero.png'));
  assert.ok(usr.includes('Emphasize fabric textures'));
});
