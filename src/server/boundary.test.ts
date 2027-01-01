import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MAX_SOURCE_LINES = 2000;

const SERVER_ONLY_PACKAGES = new Set([
  'sharp',
  'playwright-core',
  'got-scraping',
  '@miguel-cagide/smb2',
]);

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function isServerEntryFile(rel: string): boolean {
  return (
    rel === 'instrumentation.ts' ||
    rel.startsWith('server/') ||
    rel.startsWith('app/api/') ||
    /^app\/.*\/route\.(ts|tsx)$/.test(rel)
  );
}

test('frontend and shared modules never import server modules or Node-only packages', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files = collectSourceFiles(srcRoot);
  const violations: string[] = [];

  for (const file of files) {
    const rel = path.relative(srcRoot, file).replace(/\\/g, '/');
    if (isServerEntryFile(rel)) continue;

    const content = fs.readFileSync(file, 'utf8');
    const importPattern = /(?:from|import\s*\()\s*['"]([^'"]+)['"]/g;
    let match: RegExpExecArray | null;
    while ((match = importPattern.exec(content)) !== null) {
      const specifier = match[1];
      const pkgBase = specifier.startsWith('@')
        ? specifier.split('/').slice(0, 2).join('/')
        : specifier.split('/')[0];

      const isServerPath =
        specifier.startsWith('@/server/') ||
        specifier === '@/server' ||
        /(^|\/)server(\/|$)/.test(specifier);
      const isNodeOnlyPkg =
        specifier.startsWith('node:') || SERVER_ONLY_PACKAGES.has(pkgBase);

      if (isServerPath || isNodeOnlyPkg) {
        violations.push(`${rel} -> ${specifier}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Frontend/shared modules must not import server modules or Node-only packages:\n${violations.join('\n')}`
  );
});

test('all TypeScript source files stay at or below 2,000 lines', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files = collectSourceFiles(srcRoot);
  const oversized: string[] = [];

  for (const file of files) {
    const rel = path.relative(srcRoot, file).replace(/\\/g, '/');
    const lineCount = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
    if (lineCount > MAX_SOURCE_LINES) {
      oversized.push(`${rel} (${lineCount} lines)`);
    }
  }

  assert.deepEqual(
    oversized,
    [],
    `Source files must not exceed ${MAX_SOURCE_LINES} lines:\n${oversized.join('\n')}`
  );
});
