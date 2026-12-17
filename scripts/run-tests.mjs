import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';

const rootDir = process.cwd();
const testsDir = path.join(rootDir, 'tests');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'madadmitra-tests-'));

try {
  const entries = fs
    .readdirSync(testsDir)
    .filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.mts'))
    .map((f) => path.join(testsDir, f));

  const mjsTests = fs
    .readdirSync(testsDir)
    .filter((f) => f.endsWith('.test.mjs'))
    .map((f) => path.join(testsDir, f));

  const compiledFiles = [];

  if (entries.length > 0) {
    await build({
      entryPoints: entries,
      outdir: outDir,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      outExtension: { '.js': '.cjs' },
      define: {
        'import.meta.env': JSON.stringify({
          DEV: false,
          PROD: true,
          MODE: 'test',
          VITE_SUPABASE_URL: '',
          VITE_SUPABASE_ANON_KEY: '',
          VITE_RAZORPAY_KEY_ID: '',
          VITE_ERROR_WEBHOOK_URL: '',
        }),
      },
      external: ['node:*'],
    });

    for (const entry of entries) {
      const base = path.basename(entry).replace(/\.m?ts$/, '.cjs');
      compiledFiles.push(path.join(outDir, base));
    }
  }

  const allTargets = [...compiledFiles, ...mjsTests];
  if (allTargets.length === 0) {
    console.error('No test files found in tests/.');
    process.exit(1);
  }

  const res = spawnSync(process.execPath, ['--test', ...allTargets], {
    stdio: 'inherit',
    cwd: rootDir,
  });

  process.exitCode = res.status ?? 1;
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
