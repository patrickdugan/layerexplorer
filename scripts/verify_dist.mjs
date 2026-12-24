#!/usr/bin/env node
/**
 * Verifies the built Netlify static bundle (`dist/`) exists, has zero external
 * runtime dependencies, and contains zero unscrubbed local host paths or secrets.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
if (Object.keys(pkg.dependencies || {}).length !== 0) {
  throw new Error('Zero external runtime dependencies policy violated in package.json');
}

const required = [
  'dist/index.html',
  'dist/app.js',
  'dist/styles.css',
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
  if (!fs.existsSync(path.join(ROOT, rel))) {
    throw new Error(`Missing static build artifact: ${rel}`);
  }
}

const forbidden = [
  /(?<![A-Za-z])C:\\Users/i,
  /(?<![A-Za-z])C:\/Users/i,
  /(?<![A-Za-z])D:\\(?!n\b)/i,
  /(?<![A-Za-z])D:\//i,
  /Users[\\/]patri/i,
  /ghp_/i,
  /hf_/i,
  /edilmedeiros/i
];

const bad = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(json|js|mjs|html|css|md)$/i.test(entry.name)) {
      const txt = fs.readFileSync(full, 'utf8');
      for (const pat of forbidden) {
        if (pat.test(txt)) bad.push([path.relative(ROOT, full), String(pat)]);
      }
    }
  }
}
walk(path.join(ROOT, 'dist'));

if (bad.length > 0) {
  throw new Error(`Unscrubbed tokens found in dist/: ${JSON.stringify(bad)}`);
}

console.log('VERIFY_DIST=PASS (zero runtime deps, all static artifacts present, 100% scrubbed)');
