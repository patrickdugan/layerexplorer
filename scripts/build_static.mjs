#!/usr/bin/env node
/**
 * Builds the deterministic static bundle (`dist/`) for layerexplorer.com
 * (works identically on Netlify, Nginx static hosting, Cloudflare Pages, or S3).
 *
 * Emits `dist/release-checksums.json` containing sorted SHA-256 checksums of
 * every built file for reproducible-build verification.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const outArgIdx = process.argv.indexOf('--out');
const DIST = outArgIdx !== -1 && process.argv[outArgIdx + 1]
  ? path.resolve(process.argv[outArgIdx + 1])
  : path.join(ROOT, 'dist');

const TEXT_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '']);

function copyDeterministicFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const ext = path.extname(src).toLowerCase();
  if (TEXT_EXTS.has(ext)) {
    const normalized = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
    fs.writeFileSync(dst, normalized, 'utf8');
  } else {
    fs.copyFileSync(src, dst);
  }
}

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src).sort()) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    copyDeterministicFile(src, dst);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyRecursive(path.join(ROOT, 'web'), DIST);
copyRecursive(path.join(ROOT, 'data'), path.join(DIST, 'data'));
fs.mkdirSync(path.join(DIST, 'lib'), { recursive: true });
copyDeterministicFile(path.join(ROOT, 'lib', 'verifiers.mjs'), path.join(DIST, 'lib', 'verifiers.mjs'));
copyDeterministicFile(path.join(ROOT, 'lib', 'search.mjs'), path.join(DIST, 'lib', 'search.mjs'));
fs.writeFileSync(path.join(DIST, '_redirects'), '/* /index.html 200\n', 'utf8');

// Compute deterministic sorted SHA-256 checksums (zero wall-clock timestamp inside!)
const files = {};
function hashTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      hashTree(full);
    } else {
      const rel = path.relative(DIST, full).replace(/\\/g, '/');
      const buf = fs.readFileSync(full);
      files[rel] = {
        bytes: buf.length,
        sha256: crypto.createHash('sha256').update(buf).digest('hex')
      };
    }
  }
}
hashTree(DIST);

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'manifest.json'), 'utf8'));
const checksumDoc = {
  schema: 'layerexplorer-static-release-checksums/v1',
  version: manifest.version,
  dataIngestedAtUtc: manifest.ingestedAtUtc,
  fileCount: Object.keys(files).length,
  totalBytes: Object.values(files).reduce((a, b) => a + b.bytes, 0),
  files
};
fs.writeFileSync(path.join(DIST, 'release-checksums.json'), JSON.stringify(checksumDoc, null, 2) + '\n', 'utf8');

console.log(`Built deterministic static LayerExplorer bundle into ${path.relative(ROOT, DIST)}/ (${checksumDoc.fileCount} files + release-checksums.json, ${checksumDoc.totalBytes.toLocaleString('en-US')} B)`);
