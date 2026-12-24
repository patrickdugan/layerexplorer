#!/usr/bin/env node
/**
 * Builds the static Netlify-ready `dist/` bundle for layerexplorer.com.
 * Works 100% client-side with pure-JS verifiers + static JSON datasets,
 * and automatically upgrades to live API/SSE when served by `server/index.mjs`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyRecursive(path.join(ROOT, 'web'), DIST);
copyRecursive(path.join(ROOT, 'data'), path.join(DIST, 'data'));
fs.mkdirSync(path.join(DIST, 'lib'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'lib', 'verifiers.mjs'), path.join(DIST, 'lib', 'verifiers.mjs'));
fs.copyFileSync(path.join(ROOT, 'lib', 'search.mjs'), path.join(DIST, 'lib', 'search.mjs'));

// Create _redirects for Netlify SPA safety alongside netlify.toml
fs.writeFileSync(path.join(DIST, '_redirects'), '/* /index.html 200\n', 'utf8');

console.log(`Built static LayerExplorer bundle into ${path.relative(ROOT, DIST)}/`);
