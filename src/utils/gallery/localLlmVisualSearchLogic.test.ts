import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalLlmCaptionIndexPrompt,
  buildLocalLlmReferenceDescribePrompt,
  buildLocalLlmVisualScorePrompt,
  buildLocalLlmVisualSearchMatch,
  isSingleImageConstraintError,
  parseLocalLlmCaptionResponse,
  parseLocalLlmScoreResponse,
  resolveLocalLlmVisualBackend,
  sortAndFilterLocalLlmMatches,
} from './localLlmVisualSearchLogic.ts';
import type { CustomLlmSettings } from '../assistant/customLlmConfig.ts';
import type { VisualFingerprint } from './visualSearchLogic.ts';

function makeSettings(overrides?: Partial<CustomLlmSettings>): CustomLlmSettings {
  return {
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    model: 'qwen2.5vl:7b',
    transport: 'auto',
    systemPrompt: '',
    ...overrides,
  };
}

function makeFingerprint(): VisualFingerprint {
  return {
    dHashHex: '0123456789abcdef',
    colorHist: [0.3, 0.2, ...Array(22).fill(0.5 / 22)],
    stats: {
      brightness: 0.6,
      contrast: 0.5,
      warmth: 0.3,
      saturation: 0.55,
      edgeDensity: 0.35,
      aspectRatio: 1.5,
    },
    dominantColors: ['#D94A38', '#1A1C20', '#F1ECE4'],
  };
}

describe('localLlmVisualSearchLogic', () => {
  it('resolves local custom endpoint vs built-in gemma vs online gemini settings cleanly', () => {
    const ollama = resolveLocalLlmVisualBackend(makeSettings());
    assert.equal(ollama.kind, 'custom-endpoint');
    assert.equal(ollama.canRunLocalVision, true);
    assert.match(ollama.displayName, /Ollama · qwen2\.5vl:7b/);

    const builtin = resolveLocalLlmVisualBackend(makeSettings({ provider: 'builtin' }));
    assert.equal(builtin.kind, 'builtin-gemma');
    assert.equal(builtin.canRunLocalVision, true);

    const gemini = resolveLocalLlmVisualBackend(makeSettings({ provider: 'gemini' }));
    assert.equal(gemini.kind, 'online-gemini-selected');
    assert.equal(gemini.canRunLocalVision, false);
    assert.ok(gemini.setupHint);
  });

  it('builds structured prompts for scoring, reference description, and pre-indexing', () => {
    const scorePrompt = buildLocalLlmVisualScorePrompt({
      queryText: 'red sports car',
      mode: 'subject',
      filename: 'track_01.jpg',
      tags: ['automotive', 'red'],
    });
    assert.match(scorePrompt.userPrompt, /red sports car/);
    assert.match(scorePrompt.userPrompt, /track_01\.jpg/);

    const refPrompt = buildLocalLlmReferenceDescribePrompt({
      queryText: 'sunset mood',
      mode: 'style',
    });
    assert.match(refPrompt.userPrompt, /sunset mood/);

    const capPrompt = buildLocalLlmCaptionIndexPrompt();
    assert.match(capPrompt.userPrompt, /"caption"/);
  });

  it('parses strict JSON, fenced JSON with thought blocks, trailing commas, and plain text scores', () => {
    const clean = parseLocalLlmScoreResponse(
      '{"score": 88, "reason": "Red coupe parked on race circuit", "caption": "Red sports car on asphalt", "tags": ["Car", "Red", "car"]}'
    );
    assert.equal(clean.score, 88);
    assert.equal(clean.reason, 'Red coupe parked on race circuit');
    assert.equal(clean.caption, 'Red sports car on asphalt');
    assert.deepEqual(clean.tags, ['car', 'red']);

    const fenced = parseLocalLlmScoreResponse(
      '<thought>Checking red car pixels</thought>\n```json\n{"score": 92, "reason": "Strong front angle match",}\n```'
    );
    assert.equal(fenced.score, 92);
    assert.equal(fenced.reason, 'Strong front angle match');

    const unitFloat = parseLocalLlmScoreResponse('{"score": 0.84, "reason": "Warm portrait"}');
    assert.equal(unitFloat.score, 84);

    const plainText = parseLocalLlmScoreResponse('Score: 76% — matches warm golden lighting.');
    assert.equal(plainText.score, 76);

    const cap = parseLocalLlmCaptionResponse('```json\n{"caption": "Mountain lake at dawn", "tags": ["Lake", "Mountain"]}\n```');
    assert.equal(cap.caption, 'Mountain lake at dawn');
    assert.deepEqual(cap.tags, ['lake', 'mountain']);
  });

  it('builds and filters Local LLM matches strictly above minScore (e.g. > 70%)', () => {
    const fp = makeFingerprint();
    const high = buildLocalLlmVisualSearchMatch({
      id: 'img-1',
      itemKey: 'local:img-1',
      llmScore: 89,
      llmReason: 'Matches red coupe and track setting',
      mode: 'semantic',
      candidateFingerprint: fp,
      referenceFingerprint: fp,
    });
    const border = buildLocalLlmVisualSearchMatch({
      id: 'img-2',
      itemKey: 'local:img-2',
      llmScore: 70,
      llmReason: 'Borderline match',
      mode: 'semantic',
    });
    const low = buildLocalLlmVisualSearchMatch({
      id: 'img-3',
      itemKey: 'local:img-3',
      llmScore: 22,
      llmReason: 'Forest landscape without vehicle',
      mode: 'semantic',
    });

    assert.equal(high.aiVerified, true);
    assert.ok(high.score > 70);
    const filtered = sortAndFilterLocalLlmMatches([low, border, high], 70);
    assert.deepEqual(
      filtered.map((m) => m.id),
      ['img-1']
    );
  });

  it('detects single-image constraint errors cleanly for fallback', () => {
    assert.equal(
      isSingleImageConstraintError('HTTP 400: this model only supports 1 image per message'),
      true
    );
    assert.equal(isSingleImageConstraintError('Connection refused'), false);
  });
});
