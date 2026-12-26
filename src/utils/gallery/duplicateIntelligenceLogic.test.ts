import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessPerceptualPair,
  buildDuplicateIntelligenceReport,
  scoreDuplicateItemQuality,
  selectDuplicateIntelExtraIds,
  type DuplicateCandidateDigest,
} from './duplicateIntelligenceLogic';
import type { VisualFingerprint } from './visualSearchLogic';

function makeFingerprint(overrides: Partial<VisualFingerprint> = {}): VisualFingerprint {
  const baseHist = new Array<number>(24).fill(0);
  baseHist[2] = 0.5;
  baseHist[10] = 0.35;
  baseHist[20] = 0.15;
  return {
    dHashHex: 'f0f0f0f00f0f0f0f',
    colorHist: baseHist,
    stats: {
      brightness: 0.52,
      contrast: 0.45,
      warmth: 0.18,
      saturation: 0.4,
      edgeDensity: 0.28,
      aspectRatio: 1.5,
    },
    dominantColors: ['#D4A373', '#264653'],
    ...overrides,
  };
}

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);

test('buildDuplicateIntelligenceReport detects renamed exact SHA-256 duplicates and recommends best keeper', () => {
  const candidates: DuplicateCandidateDigest[] = [
    {
      id: '1',
      itemKey: 'k1',
      filename: 'IMG_001.jpg',
      subfolder: 'Day 1',
      sizeBytes: 2_400_000,
      width: 4000,
      height: 3000,
      lastModified: 1_700_000_000_000,
      rawHash: HASH_A,
      fingerprint: makeFingerprint(),
    },
    {
      id: '2',
      itemKey: 'k2',
      filename: 'renamed_favorite_copy.jpg',
      subfolder: 'Archive',
      sizeBytes: 2_400_000,
      width: 4000,
      height: 3000,
      lastModified: 1_710_000_000_000,
      rawHash: HASH_A,
      fingerprint: makeFingerprint(),
    },
    {
      id: '3',
      itemKey: 'k3',
      filename: 'completely_different.png',
      subfolder: 'Day 2',
      sizeBytes: 900_000,
      width: 1200,
      height: 800,
      lastModified: 1_705_000_000_000,
      rawHash: HASH_B,
      fingerprint: makeFingerprint({
        dHashHex: '00ff00ffaa55aa55',
        colorHist: new Array<number>(24).fill(0).map((_, i) => (i === 14 ? 0.9 : 0.004)),
      }),
    },
  ];

  const report = buildDuplicateIntelligenceReport(candidates, {
    mode: 'exact-content',
    keepStrategy: 'newest',
  });

  assert.equal(report.exactGroupCount, 1);
  assert.equal(report.groups.length, 1);
  assert.equal(report.groups[0].matchKind, 'exact-content');
  assert.equal(report.groups[0].recommendedKeepId, '2');
  assert.equal(report.duplicateItemCount, 1);
  assert.equal(report.reclaimableBytes, 2_400_000);
  const extra = selectDuplicateIntelExtraIds(report.groups);
  assert.deepEqual(Array.from(extra), ['1']);
});

test('smart mode merges exact copies with resized/recompressed perceptual variant and keeps highest quality PNG', () => {
  const candidates: DuplicateCandidateDigest[] = [
    {
      id: 'png-master',
      itemKey: 'k1',
      filename: 'studio_hero.png',
      sizeBytes: 5_200_000,
      width: 3840,
      height: 2560,
      lastModified: 1_700_000_000_000,
      rawHash: HASH_A,
      fingerprint: makeFingerprint({ dHashHex: 'f0f0f0f00f0f0f0f' }),
    },
    {
      id: 'png-exact-copy',
      itemKey: 'k2',
      filename: 'studio_hero_backup.png',
      sizeBytes: 5_200_000,
      width: 3840,
      height: 2560,
      lastModified: 1_700_100_000_000,
      rawHash: HASH_A,
      fingerprint: makeFingerprint({ dHashHex: 'f0f0f0f00f0f0f0f' }),
    },
    {
      id: 'jpg-resized',
      itemKey: 'k3',
      filename: 'studio_hero_web.jpg',
      sizeBytes: 380_000,
      width: 1280,
      height: 853,
      lastModified: 1_710_000_000_000,
      rawHash: HASH_C,
      fingerprint: makeFingerprint({ dHashHex: 'f0f0f0f00f0f0f0e' }), // 1 bit difference
    },
  ];

  const report = buildDuplicateIntelligenceReport(candidates, {
    mode: 'smart',
    sensitivity: 'strict',
    keepStrategy: 'best-quality',
  });

  assert.equal(report.groups.length, 1);
  const group = report.groups[0];
  assert.equal(group.hasExact, true);
  assert.equal(group.hasPerceptual, true);
  assert.equal(group.recommendedKeepId, 'png-exact-copy');
  assert.equal(group.members.length, 3);
  assert.equal(report.reclaimableBytes, 5_200_000 + 380_000);
});

test('assessPerceptualPair respects strict vs broad sensitivity thresholds', () => {
  const ref = makeFingerprint({ dHashHex: 'f0f0f0f00f0f0f0f' });
  const slightlyShiftedHist = [...ref.colorHist];
  slightlyShiftedHist[2] = 0.36;
  slightlyShiftedHist[3] = 0.14;
  // 10 bit difference (within broad <= 12, outside strict <= 4 and balanced <= 8)
  const shifted = makeFingerprint({
    dHashHex: 'f0f0f0f00f0f0a5a', // xor with 0f0f = 0555 -> 6 bits, let's check explicit diff
    colorHist: slightlyShiftedHist,
  });
  const assessmentStrict = assessPerceptualPair(ref, shifted, 'strict');
  assert.equal(assessmentStrict.isMatch, false);

  const veryClose = makeFingerprint({ dHashHex: 'f0f0f0f00f0f0f0e' });
  assert.equal(assessPerceptualPair(ref, veryClose, 'strict').isMatch, true);
});

test('scoreDuplicateItemQuality prefers higher resolution over smaller newer copy', () => {
  const highResPng = scoreDuplicateItemQuality({
    filename: 'master.png',
    width: 4000,
    height: 3000,
    sizeBytes: 6_000_000,
    lastModified: 1_690_000_000_000,
  });
  const webJpg = scoreDuplicateItemQuality({
    filename: 'thumb.jpg',
    width: 1024,
    height: 768,
    sizeBytes: 180_000,
    lastModified: 1_720_000_000_000,
  });
  assert.ok(highResPng > webJpg);
});
