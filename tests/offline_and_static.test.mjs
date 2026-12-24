import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

test('Deterministic static build produces byte-identical release-checksums.json across clean runs', (t) => {
  const out1 = fs.mkdtempSync(path.join(os.tmpdir(), 'layerexplorer-det1-'));
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'layerexplorer-det2-'));
  t.after(() => {
    fs.rmSync(out1, { recursive: true, force: true });
    fs.rmSync(out2, { recursive: true, force: true });
  });
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build_static.mjs'), '--out', out1], { cwd: ROOT });
  const c1 = fs.readFileSync(path.join(out1, 'release-checksums.json'), 'utf8');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build_static.mjs'), '--out', out2], { cwd: ROOT });
  const c2 = fs.readFileSync(path.join(out2, 'release-checksums.json'), 'utf8');
  assert.equal(c1, c2, 'release-checksums.json must be byte-identical across repeated builds');

  const parsed = JSON.parse(c1);
  assert.ok(parsed.fileCount >= 13);
  assert.ok(parsed.files['index.html']?.sha256?.length === 64);
});

test('Static Netlify simulation (zero /api backend, /* -> /index.html 200 fallback) + accessibility & offline markers', async (t) => {
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'layerexplorer-static-'));
  t.after(() => fs.rmSync(distDir, { recursive: true, force: true }));
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build_static.mjs'), '--out', distDir], { cwd: ROOT });

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const full = path.join(distDir, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    } else {
      // Exact Netlify SPA fallback: returns HTTP 200 text/html index.html even for /api/health!
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(path.join(distDir, 'index.html')).pipe(res);
    }
  });

  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => srv.close(resolve)));

  // 1. /api/health returns 200 text/html under Netlify fallback — client detects non-JSON cleanly!
  const healthRes = await fetch(`${base}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.match(healthRes.headers.get('content-type') || '', /text\/html/);

  // 2. Direct SPA path routes return index.html cleanly
  for (const route of ['/', '/tradelayer', '/lightninger', '/zk-proofs', '/utxoref', '/verify', '/nonexistent-route']) {
    const r = await fetch(`${base}${route}`);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /class="skip-link"/, 'Skip-to-content accessibility link required');
    assert.match(html, /id="freshness-bar"/, 'Freshness/offline status bar required');
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/, 'Must have zero external font CDN calls for offline reliability');
  }

  // 3. Static JSON datasets & isomorphic verifiers are served directly from dist/
  const manifest = await (await fetch(`${base}/data/manifest.json`)).json();
  assert.equal(manifest.qualificationBoundaries.productionQualified, false);
  const checksums = await (await fetch(`${base}/release-checksums.json`)).json();
  assert.ok(checksums.fileCount >= 13);
});
