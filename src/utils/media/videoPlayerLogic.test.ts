import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VIDEO_ADJUSTMENTS,
  VIDEO_PLAYBACK_RATES,
  buildSnapshotFilename,
  buildVideoFilterCss,
  buildVideoTransformCss,
  clampMediaTime,
  clampSeekPreviewPercent,
  clampVolume,
  classifyPlayerViewportLayout,
  classifyVideoTapZone,
  computeBufferedSegments,
  computeSeekTimeFromClientX,
  convertSrtToVtt,
  cycleVideoFitMode,
  formatRemainingTime,
  hasCustomVideoAdjustments,
  isConsecutiveTap,
  shouldLoopToA,
  stepPlaybackRate,
} from '@/utils/media/videoPlayerLogic';

test('clampVolume, clampMediaTime, and computeSeekTimeFromClientX bound values safely', () => {
  assert.equal(clampVolume(-0.2), 0);
  assert.equal(clampVolume(1.5), 1);
  assert.equal(clampVolume(0.734), 0.73);
  assert.equal(clampVolume(Number.NaN), 1);

  assert.equal(clampMediaTime(-3, 120), 0);
  assert.equal(clampMediaTime(150, 120), 120);
  assert.equal(clampMediaTime(42.5, 120), 42.5);
  assert.equal(clampMediaTime(10, 0), 10);

  assert.equal(computeSeekTimeFromClientX(150, 100, 200, 100), 25);
  assert.equal(computeSeekTimeFromClientX(50, 100, 200, 100), 0);
  assert.equal(computeSeekTimeFromClientX(500, 100, 200, 100), 100);
  assert.equal(computeSeekTimeFromClientX(150, 100, 0, 100), 0);
});

test('stepPlaybackRate, cycleVideoFitMode, and formatRemainingTime behave predictably', () => {
  assert.equal(stepPlaybackRate(1, 'up'), 1.25);
  assert.equal(stepPlaybackRate(1, 'down'), 0.75);
  assert.equal(stepPlaybackRate(VIDEO_PLAYBACK_RATES[VIDEO_PLAYBACK_RATES.length - 1], 'up'), 3);
  assert.equal(stepPlaybackRate(VIDEO_PLAYBACK_RATES[0], 'down'), 0.25);

  assert.equal(cycleVideoFitMode('contain'), 'cover');
  assert.equal(cycleVideoFitMode('cover'), 'fill');
  assert.equal(cycleVideoFitMode('fill'), 'contain');

  assert.equal(formatRemainingTime(15, 135), '-2:00');
  assert.equal(formatRemainingTime(200, 135), '-0:00');
  assert.equal(formatRemainingTime(10, 0), '-0:00');
});

test('video adjustment CSS builders and custom detector stay clean at neutral defaults', () => {
  assert.equal(hasCustomVideoAdjustments(DEFAULT_VIDEO_ADJUSTMENTS), false);
  assert.equal(buildVideoFilterCss(DEFAULT_VIDEO_ADJUSTMENTS), undefined);
  assert.equal(buildVideoTransformCss(0, false), undefined);

  const custom = { brightness: 1.2, contrast: 1.1, saturation: 0.8, flipH: true };
  assert.equal(hasCustomVideoAdjustments(custom), true);
  assert.equal(buildVideoFilterCss(custom), 'brightness(1.20) contrast(1.10) saturate(0.80)');
  assert.equal(buildVideoTransformCss(90, true), 'rotate(90deg) scaleX(-1)');
});

test('computeBufferedSegments and shouldLoopToA support multi-range buffering and A-B looping', () => {
  assert.deepEqual(
    computeBufferedSegments(
      [
        { start: 0, end: 25 },
        { start: 50, end: 75 },
        { start: 80, end: 120 }, // clamped to 100%
        { start: 30, end: 20 }, // invalid ignored
      ],
      100
    ),
    [
      { startPct: 0, widthPct: 25 },
      { startPct: 50, widthPct: 25 },
      { startPct: 80, widthPct: 20 },
    ]
  );
  assert.deepEqual(computeBufferedSegments([{ start: 0, end: 10 }], 0), []);

  assert.equal(shouldLoopToA(10, null, 20), false);
  assert.equal(shouldLoopToA(10, 10, 10), false);
  assert.equal(shouldLoopToA(19.9, 10, 20), false);
  assert.equal(shouldLoopToA(20.0, 10, 20), true);
});

test('convertSrtToVtt converts CRLF SRT timestamps to WebVTT and preserves existing WebVTT', () => {
  const srt = '\uFEFF1\r\n00:00:01,250 --> 00:00:04,500\r\nHello world\r\n\r\n2\r\n00:01:02,000 --> 00:01:05,750\r\nSecond cue';
  const vtt = convertSrtToVtt(srt);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.match(vtt, /00:00:01\.250 --> 00:00:04\.500/);
  assert.match(vtt, /00:01:02\.000 --> 00:01:05\.750/);
  assert.equal(vtt.includes('\r'), false);

  const existingVtt = 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nAlready VTT';
  assert.equal(convertSrtToVtt(existingVtt), existingVtt + '\n');
  assert.equal(convertSrtToVtt(''), 'WEBVTT\n\n');
});

test('buildSnapshotFilename sanitizes names and formats minute/hour stamps cleanly', () => {
  assert.equal(buildSnapshotFilename('My Vacation Clip.mp4', 75), 'My_Vacation_Clip_frame_1m15s.png');
  assert.equal(buildSnapshotFilename('film.mkv', 3725), 'film_frame_1h02m05s.png');
  assert.equal(buildSnapshotFilename('', -10), 'video_frame_0m00s.png');
});

test('classifyPlayerViewportLayout distinguishes portrait, short-landscape mobile, and desktop', () => {
  assert.equal(classifyPlayerViewportLayout(390, 844), 'portrait');
  assert.equal(classifyPlayerViewportLayout(375, 667), 'portrait');
  assert.equal(classifyPlayerViewportLayout(844, 390), 'short-landscape');
  assert.equal(classifyPlayerViewportLayout(667, 375), 'short-landscape');
  assert.equal(classifyPlayerViewportLayout(1440, 900), 'desktop');
  assert.equal(classifyPlayerViewportLayout(1024, 768), 'desktop');
});

test('classifyVideoTapZone, isConsecutiveTap, and clampSeekPreviewPercent support mobile touch gestures', () => {
  assert.equal(classifyVideoTapZone(0.15), 'rewind');
  assert.equal(classifyVideoTapZone(0.5), 'toggle');
  assert.equal(classifyVideoTapZone(0.85), 'forward');

  assert.equal(
    isConsecutiveTap(
      { x: 60, y: 200, timeMs: 1000, action: 'rewind' },
      { x: 70, y: 210, timeMs: 1180, action: 'rewind' }
    ),
    true
  );
  assert.equal(
    isConsecutiveTap(
      { x: 60, y: 200, timeMs: 1000, action: 'rewind' },
      { x: 320, y: 210, timeMs: 1180, action: 'forward' }
    ),
    false
  );
  assert.equal(
    isConsecutiveTap(
      { x: 60, y: 200, timeMs: 1000, action: 'rewind' },
      { x: 65, y: 205, timeMs: 1450, action: 'rewind' }
    ),
    false
  );

  // On narrow 240px timeline bar with frame preview (76px half-width), edge percentages clamp safely inside
  const leftClamped = clampSeekPreviewPercent(2, 240, true);
  assert.ok(leftClamped > 25 && leftClamped < 40);
  const rightClamped = clampSeekPreviewPercent(99, 240, true);
  assert.ok(rightClamped > 60 && rightClamped < 75);
});
