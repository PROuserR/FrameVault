#!/usr/bin/env node
/**
 * Cross-platform production build script (Windows CMD/PowerShell, macOS, Linux).
 * Sets NODE_ENV=production in process env before invoking Next.js CLI directly.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

let nextBin;
try {
  nextBin = require.resolve('next/dist/bin/next', { paths: [ROOT_DIR] });
} catch (err) {
  console.error('[cross-build] Could not locate next/dist/bin/next. Run `bun install` first.');
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
const result = spawnSync(process.execPath, [nextBin, 'build', ...extraArgs], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
  },
});

if (result.error) {
  console.error('[cross-build] Failed to run next build:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
