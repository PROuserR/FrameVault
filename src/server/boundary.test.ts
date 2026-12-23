import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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

test('client modules never import from src/server/*', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files = collectSourceFiles(srcRoot);
  const violations: string[] = [];

  for (const file of files) {
    const rel = path.relative(srcRoot, file).replace(/\\/g, '/');
    if (rel.startsWith('server/') || rel.startsWith('app/api/')) continue;

    const content = fs.readFileSync(file, 'utf8');
    const isClientModule = /^\s*['"]use client['"]\s*;?/m.test(content);
    if (!isClientModule) continue;

    const importPattern = /(?:from|import\s*\()\s*['"]([^'"]+)['"]/g;
    let match: RegExpExecArray | null;
    while ((match = importPattern.exec(content)) !== null) {
      const specifier = match[1];
      if (
        specifier.startsWith('@/server/') ||
        specifier === '@/server' ||
        /(^|\/)server(\/|$)/.test(specifier)
      ) {
        violations.push(`${rel} -> ${specifier}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Client modules must not import server modules:\n${violations.join('\n')}`
  );
});
