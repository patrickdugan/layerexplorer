import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Static Netlify build produces complete self-contained dist/ bundle', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build_static.mjs')], { cwd: ROOT });
  const required = [
    'dist/index.html',
    'dist/styles.css',
    'dist/app.js',
    'dist/_redirects',
    'dist/assets/logo.svg',
    'dist/assets/favicon.svg',
    'dist/lib/verifiers.mjs',
    'dist/lib/search.mjs',
    'dist/data/manifest.json',
    'dist/data/tradelayer.json',
    'dist/data/lightninger.json',
    'dist/data/utxoref.json',
    'dist/data/proofs.json'
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing ${rel} in static dist/`);
  }
});
