import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VISUAL_SEARCH_MIN_SCORE,
  buildSuggestedSearchQueries,
  computeFingerprintSimilarity,
  cosineSimilarity,
  dHashSimilarity,
  deserializeVectorFromBuffer,
  hammingDistanceHex,
  histogramIntersection,
  matchesVisualSearchMinScore,
  normalizeScorePercent,
  rankVisualSearchMatches,
  serializeVectorToBuffer,
  type VisualFingerprint,
} from './visualSearchLogic.ts';

function makeFingerprint(overrides?: Partial<VisualFingerprint>): VisualFingerprint {
  return {
    dHashHex: '0123456789abcdef',
    colorHist: [0.3, 0.2, 0.1, ...Array(21).fill(0.4 / 21)],
    stats: {
      brightness: 0.55,
      contrast: 0.45,
      warmth: 0.25,
      saturation: 0.5,
      edgeDensity: 0.3,
      aspectRatio: 1.33,
    },
    dominantColors: ['#CC3322', '#222222', '#EEEEEE'],
    ...overrides,
  };
}

describe('visualSearchLogic', () => {
  it('computes cosine similarity safely across identical, orthogonal, and mismatched vectors', () => {
    assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-6);
    assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
    assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
    assert.equal(cosineSimilarity([], []), 0);
    assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
  });

  it('computes dHash Hamming distance and similarity accurately', () => {
    assert.equal(hammingDistanceHex('0000', '0000'), 0);
    assert.equal(hammingDistanceHex('0000', 'ffff'), 16);
    assert.equal(dHashSimilarity('abcd1234', 'abcd1234'), 1);
    assert.equal(dHashSimilarity('0000', 'ffff'), 0);
  });

  it('computes normalized histogram intersection', () => {
    assert.ok(Math.abs(histogramIntersection([1, 1, 0], [2, 2, 0]) - 1) < 1e-6);
    assert.equal(histogramIntersection([1, 0, 0], [0, 1, 0]), 0);
  });

  it('serializes and deserializes Float32 vectors cleanly for SQLite storage', () => {
    const input = [0.125, -0.5, 0.75, 1.0, -0.25];
    const buf = serializeVectorToBuffer(input);
    assert.equal(buf.byteLength, input.length * 4);
    const decoded = deserializeVectorFromBuffer(buf);
    assert.ok(decoded);
    assert.equal(decoded.length, input.length);
    for (let i = 0; i < input.length; i++) {
      assert.ok(Math.abs(decoded[i] - input[i]) < 1e-6);
    }
    assert.equal(deserializeVectorFromBuffer(new Uint8Array([1, 2, 3])), null);
  });

  it('scores identical style fingerprints higher than mismatched ones', () => {
    const warm = makeFingerprint();
    const similarWarm = makeFingerprint({
      dHashHex: '0123456789abcded',
      stats: { brightness: 0.56, contrast: 0.44, warmth: 0.24, saturation: 0.52, edgeDensity: 0.29, aspectRatio: 1.33 },
    });
    const cool = makeFingerprint({
      dHashHex: 'fedcba9876543210',
      colorHist: [...Array(12).fill(0), ...Array(12).fill(1 / 12)],
      stats: { brightness: 0.2, contrast: 0.85, warmth: -0.6, saturation: 0.2, edgeDensity: 0.8, aspectRatio: 0.75 },
    });

    const closeSim = computeFingerprintSimilarity(warm, similarWarm, 'style');
    const farSim = computeFingerprintSimilarity(warm, cool, 'style');
    assert.ok(closeSim.overall > farSim.overall);
    assert.ok(closeSim.styleScore > 0.85);
  });

  it('ranks semantic + visual matches correctly and excludes the reference item itself', () => {
    const candidates = [
      {
        id: 'ref',
        itemKey: 'local:ref',
        filename: 'red_ferrari.jpg',
        fingerprint: makeFingerprint(),
        embedding: [1, 0, 0, 0],
        tags: ['car', 'red'],
      },
      {
        id: 'match-car',
        itemKey: 'local:car',
        filename: 'red_porsche_track.jpg',
        fingerprint: makeFingerprint({ dHashHex: '0123456789abcdee' }),
        embedding: [0.96, 0.1, 0, 0],
        tags: ['sports car', 'red'],
      },
      {
        id: 'unrelated',
        itemKey: 'local:tree',
        filename: 'green_forest.jpg',
        fingerprint: makeFingerprint({
          dHashHex: 'fedcba9876543210',
          colorHist: [...Array(6).fill(0), 0.8, ...Array(17).fill(0.2 / 17)],
          stats: { brightness: 0.35, contrast: 0.4, warmth: -0.35, saturation: 0.45, edgeDensity: 0.7, aspectRatio: 1.5 },
        }),
        embedding: [0, 1, 0, 0],
        tags: ['forest'],
      },
    ];

    const ranked = rankVisualSearchMatches({
      candidates,
      queryText: 'red sports car',
      queryEmbedding: [0.98, 0.05, 0, 0],
      referenceFingerprint: candidates[0].fingerprint,
      referenceEmbedding: candidates[0].embedding,
      excludeId: 'ref',
      mode: 'semantic',
      engine: 'hybrid',
      minScore: 10,
    });

    assert.ok(ranked.every((m) => m.id !== 'ref'));
    assert.equal(ranked[0]?.id, 'match-car');
    assert.ok(ranked[0].score > (ranked[1]?.score ?? 0));
  });

  it('normalizes score percentage safely and builds starter suggestions', () => {
    assert.equal(normalizeScorePercent(0.28, 0.28, 0.88), 0);
    assert.equal(normalizeScorePercent(0.88, 0.28, 0.88), 100);
    assert.equal(normalizeScorePercent(0.58, 0.28, 0.88), 50);
    const tips = buildSuggestedSearchQueries(['sunset', 'architecture']);
    assert.ok(tips.length > 0);
    assert.ok(tips.length <= 5);
  });

  it('defaults to 70 and filters strictly above the minimum score threshold', () => {
    assert.equal(DEFAULT_VISUAL_SEARCH_MIN_SCORE, 70);
    assert.equal(matchesVisualSearchMinScore(70, 70), false);
    assert.equal(matchesVisualSearchMinScore(69, 70), false);
    assert.equal(matchesVisualSearchMinScore(71, 70), true);
    assert.equal(matchesVisualSearchMinScore(95, 70), true);
    assert.equal(matchesVisualSearchMinScore(0, 0), true);

    const base = makeFingerprint();
    const far = makeFingerprint({
      dHashHex: 'fedcba9876543210',
      colorHist: [...Array(12).fill(0), ...Array(12).fill(1 / 12)],
      stats: { brightness: 0.1, contrast: 0.9, warmth: -0.9, saturation: 0.1, edgeDensity: 0.9, aspectRatio: 0.5 },
    });
    const ranked = rankVisualSearchMatches({
      candidates: [
        { id: 'strong', itemKey: 'local:strong', filename: 'strong.jpg', fingerprint: base },
        { id: 'weak', itemKey: 'local:weak', filename: 'weak.jpg', fingerprint: far },
      ],
      referenceFingerprint: base,
      mode: 'visual',
      engine: 'local',
      minScore: DEFAULT_VISUAL_SEARCH_MIN_SCORE,
    });
    assert.deepEqual(ranked.map((m) => m.id), ['strong']);
    assert.ok(ranked[0].score > 70);
  });
});
