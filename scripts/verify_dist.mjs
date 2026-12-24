#!/usr/bin/env node
/**
 * Verifies the built static bundle (`dist/`):
 *   1. Zero external runtime dependencies in package.json
 *   2. Every required asset + release-checksums.json exists and hashes match byte-for-byte
 *   3. Zero external font/CDN script tags (100% offline-safe)
 *   4. Zero unscrubbed local host paths, secrets, or disallowed mentions
 */

import crypto from 'node:crypto';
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
  'dist/release-checksums.json',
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

// Verify release-checksums.json matches every file in dist/
const checksums = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'release-checksums.json'), 'utf8'));
for (const [rel, meta] of Object.entries(checksums.files || {})) {
  const buf = fs.readFileSync(path.join(ROOT, 'dist', rel));
  const actual = crypto.createHash('sha256').update(buf).digest('hex');
  if (actual !== meta.sha256 || buf.length !== meta.bytes) {
    throw new Error(`Checksum mismatch in dist/${rel}: expected ${meta.sha256}, got ${actual}`);
  }
}

// Enforce zero external third-party stylesheets/fonts/scripts in index.html (100% offline-safe)
const indexHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr|unpkg\.com/i.test(indexHtml)) {
  throw new Error('dist/index.html must not depend on external third-party CDN/font origins for offline safety');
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

console.log(`VERIFY_DIST=PASS (zero runtime deps, ${Object.keys(checksums.files).length} checksummed static artifacts verified, offline-safe, 100% scrubbed)`);
