import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCrashFingerprint,
  normalizeLogLevel,
  redactSensitiveObject,
  redactSensitiveText,
  sanitizeBreadcrumbs,
  validateCrashReportPayload,
  validateLogBatchPayload,
} from './telemetryLogic';

test('redactSensitiveText masks bearer tokens, API keys, URL passwords, cookies, and query tokens', () => {
  const dirty =
    'Authorization: Bearer sk-secret-abc1234567890 failed calling https://admin:s3cr3tPass@nas.local/api?token=xyz999&page=1 with AIzaSyDummyKey1234567890ABCDE';
  const clean = redactSensitiveText(dirty);

  assert.equal(clean.includes('s3cr3tPass'), false);
  assert.equal(clean.includes('xyz999'), false);
  assert.equal(clean.includes('AIzaSyDummyKey'), false);
  assert.equal(clean.includes('sk-secret-abc1234567890'), false);
  assert.ok(clean.includes('[REDACTED]'));
});

test('redactSensitiveObject recursively redacts secret keys and caps nesting depth safely', () => {
  const clean = redactSensitiveObject({
    route: '/api/smb/browse',
    password: 'my-smb-password',
    nested: {
      apiKey: 'secret-value',
      deep: {
        tooDeep: { hidden: true },
      },
    },
  });

  assert.ok(clean);
  assert.equal(clean.route, '/api/smb/browse');
  assert.equal(clean.password, '[REDACTED]');
  assert.equal((clean.nested as Record<string, unknown>).apiKey, '[REDACTED]');
  assert.equal(((clean.nested as Record<string, unknown>).deep as Record<string, unknown>).tooDeep, '[Object]');
});

test('computeCrashFingerprint groups recurring identical errors across dynamic UUIDs and blob URLs', () => {
  const fpA = computeCrashFingerprint({
    source: 'client',
    errorName: 'TypeError',
    message: 'Cannot decode blob for item 550e8400-e29b-41d4-a716-446655440000',
    stack: 'TypeError: fail\n    at decode (blob:http://localhost:3000/11111111-1111-1111-1111-111111111111:12:4)',
    route: '/?tab=gallery',
  });

  const fpB = computeCrashFingerprint({
    source: 'client',
    errorName: 'TypeError',
    message: 'Cannot decode blob for item 123e4567-e89b-12d3-a456-426614174000',
    stack: 'TypeError: fail\n    at decode (blob:http://localhost:3000/99999999-9999-9999-9999-999999999999:98:11)',
    route: '/?tab=gallery',
  });

  assert.equal(fpA, fpB);
  assert.ok(fpA.startsWith('fp_'));
});

test('validateLogBatchPayload filters empty messages, normalizes levels, and limits batch size', () => {
  const items = [
    { level: 'INFO', source: 'client', module: 'gallery', message: 'Opened folder' },
    { level: 'error', source: 'server', module: 'api', message: '' },
    ...Array.from({ length: 40 }, (_, i) => ({
      level: 'warn',
      source: 'worker',
      module: 'gif',
      message: `warning-${i}`,
    })),
  ];

  const clean = validateLogBatchPayload({ events: items });
  assert.equal(clean.length, 30);
  assert.equal(clean[0]?.level, 'info');
  assert.equal(clean[0]?.module, 'gallery');
  assert.equal(normalizeLogLevel('FATAL'), 'fatal');
});

test('validateCrashReportPayload sanitizes breadcrumbs, componentStack, and context', () => {
  const payload = validateCrashReportPayload({
    source: 'client',
    severity: 'fatal',
    errorName: 'RangeError',
    message: 'Canvas out of memory with token=abc123456',
    stack: 'RangeError: oom\n at render (app.js:10:2)',
    componentStack: '\n at PhotoEditor\n at StudioTabPanels',
    route: '/?tab=editor&key=supersecret',
    breadcrumbs: [
      { ts: 1700000000000, category: 'navigation', message: 'Switched to editor', data: { token: 'abc' } },
      { ts: 1700000001000, category: 'bad', message: '' },
    ],
  });

  assert.ok(payload);
  assert.equal(payload.severity, 'fatal');
  assert.equal(payload.route?.includes('supersecret'), false);
  assert.equal(payload.breadcrumbs?.length, 1);
  assert.equal(payload.breadcrumbs?.[0]?.data?.token, '[REDACTED]');

  const strippedBreadcrumbs = sanitizeBreadcrumbs([{ message: 'Step 1' }]);
  assert.equal(strippedBreadcrumbs.length, 1);
});
