#!/usr/bin/env node
/**
 * Cross-platform unit test runner (Windows CMD/PowerShell, macOS, Linux).
 * Expands *.test.ts / *.test.tsx recursively in pure Node and spawns tsx --test.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function collectTests(targetPath) {
  const absTarget = path.resolve(ROOT_DIR, targetPath);
  if (!fs.existsSync(absTarget)) return [];

  const stat = fs.statSync(absTarget);
  if (stat.isFile()) {
    return /\.(test)\.(ts|tsx|mts|cts|js|mjs)$/.test(absTarget) ? [absTarget] : [];
  }

  const results = [];
  const stack = [absTarget];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git' || entry.name === 'dist') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (/\.test\.(ts|tsx|mts|cts|js|mjs)$/.test(entry.name)) {
        results.push(full);
      }
    }
  }
  return results;
}

const rawTargets = process.argv.slice(2);
const searchRoots = rawTargets.length > 0 ? rawTargets : ['src'];
const testFiles = Array.from(new Set(searchRoots.flatMap(collectTests))).sort();

if (testFiles.length === 0) {
  console.error(`[run-tests] No test files found under: ${searchRoots.join(', ')}`);
  process.exit(1);
}

let tsxCli;
try {
  tsxCli = require.resolve('tsx/cli', { paths: [ROOT_DIR] });
} catch {
  console.error('[run-tests] Could not locate tsx/cli. Run `bun install` first.');
  process.exit(1);
}

const result = spawnSync(process.execPath, [tsxCli, '--test', ...testFiles], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
});

if (result.error) {
  console.error('[run-tests] Failed to run tests:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
