#!/usr/bin/env node
/**
 * LayerExplorer v4 HTTP + SSE Server (`layerexplorer.com`)
 * Zero external runtime dependencies — pure Node.js 20+/22 ESM.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  verifyWhirV3CrossProofLinkage,
  verifyWhirClearingReportV3,
  verifyBitcoinHeaderPow,
  verifyKoalaBearFold,
  decodeTradeLayerPayload,
  verifyShzTaggedCommitment
} from '../lib/verifiers.mjs';
import { buildIndex, getTransaction, getProof, universalSearch } from '../lib/search.mjs';
import {
  getConnectorStatus,
  fetchLiveTestnet4Tip,
  fetchLiveTestnet4Tx,
  proxyLightningerVenue
} from '../lib/connectors.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const WEB_DIR = path.join(ROOT, 'web');
const LIB_DIR = path.join(ROOT, 'lib');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

export function loadDatasets(dataDir = DATA_DIR) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
  return {
    manifest: read('manifest.json'),
    tradelayer: read('tradelayer.json'),
    lightninger: read('lightninger.json'),
    utxoref: read('utxoref.json'),
    proofs: read('proofs.json')
  };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function sendFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
  });
  fs.createReadStream(filePath).pipe(res);
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Request body exceeds 1 MiB limit');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function createLayerExplorerServer(options = {}) {
  const datasets = loadDatasets(options.dataDir || DATA_DIR);
  const idx = buildIndex(datasets);
  const sseClients = new Set();

  const heartbeat = setInterval(() => {
    const payload = `event: pulse\ndata: ${JSON.stringify({
      tsUtc: new Date().toISOString(),
      counts: idx.manifest.counts
    })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }, 15_000);
  heartbeat.unref();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      // -------------------- API ENDPOINTS --------------------
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          service: 'layerexplorer',
          version: idx.manifest.version,
          mode: 'live-node-server',
          counts: idx.manifest.counts,
          connectors: getConnectorStatus(),
          qualificationBoundaries: idx.manifest.qualificationBoundaries
        });
      }

      if (pathname === '/api/overview' && req.method === 'GET') {
        const recentTransactions = [
          ...(idx.tradelayer.transactions || []).slice(0, 6),
          ...(idx.lightninger.settlements || []).slice(0, 4),
          ...(idx.utxoref.transactions || []).slice(0, 4)
        ];
        return sendJson(res, 200, {
          manifest: idx.manifest,
          connectors: getConnectorStatus(),
          recentTransactions,
          recentTrades: (idx.lightninger.trades || []).slice(0, 6),
          featuredProofs: (idx.proofs.proofs || []).map(({ verifiableBundle, ...rest }) => rest),
          oracleCampaignChart: {
            longWalk: idx.tradelayer.thousandBlockCampaign.primaryLongLiquidation.walkChart,
            shortWalk: idx.tradelayer.thousandBlockCampaign.secondaryShortLiquidation.walkChart,
            longLiq: idx.tradelayer.thousandBlockCampaign.primaryLongLiquidation.liquidationEvents[0],
            shortLiq: idx.tradelayer.thousandBlockCampaign.secondaryShortLiquidation.liquidationEvents[0]
          }
        });
      }

      if (pathname === '/api/tradelayer' && req.method === 'GET') {
        return sendJson(res, 200, idx.tradelayer);
      }

      if (pathname === '/api/lightninger' && req.method === 'GET') {
        let liveVenue = null;
        if (process.env.LIGHTNINGER_API_URL) {
          try {
            liveVenue = await proxyLightningerVenue('api/status');
          } catch {
            liveVenue = { unreachable: true };
          }
        }
        return sendJson(res, 200, { ...idx.lightninger, liveVenue });
      }

      if (pathname === '/api/utxoref' && req.method === 'GET') {
        return sendJson(res, 200, idx.utxoref);
      }

      if (pathname === '/api/proofs' && req.method === 'GET') {
        const proto = (url.searchParams.get('protocol') || 'all').toLowerCase();
        const sys = (url.searchParams.get('system') || 'all').toLowerCase();
        const includeBundles = url.searchParams.get('bundles') === '1';
        let list = idx.proofs.proofs || [];
        if (proto !== 'all') list = list.filter((p) => p.protocol.toLowerCase() === proto);
        if (sys !== 'all') list = list.filter((p) => p.proofSystem.toLowerCase().includes(sys));
        if (!includeBundles) {
          list = list.map(({ verifiableBundle, ...rest }) => rest);
        }
        return sendJson(res, 200, {
          total: list.length,
          bridgesSpec: idx.proofs.bridgesSpec,
          specs: idx.proofs.specs,
          proofs: list
        });
      }

      if (pathname.startsWith('/api/proof/') && req.method === 'GET') {
        const id = pathname.slice('/api/proof/'.length);
        const found = getProof(idx, id);
        if (!found) return sendJson(res, 404, { ok: false, error: `Proof '${id}' not found` });
        return sendJson(res, 200, { ok: true, proof: found });
      }

      if (pathname.startsWith('/api/tx/') && req.method === 'GET') {
        const txid = pathname.slice('/api/tx/'.length);
        const found = getTransaction(idx, txid);
        if (found) {
          const linkedProofs = (found.proofIds || [])
            .map((pid) => getProof(idx, pid))
            .filter(Boolean)
            .map(({ verifiableBundle, ...rest }) => rest);
          return sendJson(res, 200, { ok: true, source: 'indexed', transaction: found, linkedProofs });
        }
        if (/^[0-9a-f]{64}$/i.test(txid)) {
          try {
            const liveTx = await fetchLiveTestnet4Tx(txid);
            return sendJson(res, 200, { ok: true, source: 'live-public-testnet4', transaction: liveTx, linkedProofs: [] });
          } catch (err) {
            return sendJson(res, 404, { ok: false, error: `Transaction not indexed and Testnet4 lookup failed: ${err.message}` });
          }
        }
        return sendJson(res, 404, { ok: false, error: `Transaction '${txid}' not found` });
      }

      if (pathname === '/api/search' && req.method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)));
        return sendJson(res, 200, universalSearch(idx, q, limit));
      }

      if (pathname === '/api/live/testnet4/tip' && req.method === 'GET') {
        try {
          return sendJson(res, 200, await fetchLiveTestnet4Tip());
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message });
        }
      }

      if (pathname.startsWith('/api/live/testnet4/tx/') && req.method === 'GET') {
        const txid = pathname.slice('/api/live/testnet4/tx/'.length);
        try {
          return sendJson(res, 200, await fetchLiveTestnet4Tx(txid));
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message });
        }
      }

      // -------------------- LIVE CRYPTOGRAPHIC VERIFIER ENDPOINTS --------------------
      if (pathname === '/api/verify/whir-v3' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (body.report && body.bundle) {
          return sendJson(res, 200, verifyWhirClearingReportV3(body.report, body.bundle));
        }
        if (body.public_hex) {
          return sendJson(res, 200, verifyWhirV3CrossProofLinkage(body.public_hex));
        }
        // Verify indexed proof by ID (with optional 1-bit tamper drill!)
        const proof = getProof(idx, body.proofId || 'tl-whir-v3-1k-suite');
        if (!proof?.verifiableBundle) {
          return sendJson(res, 400, { ok: false, reason: 'Provide {report, bundle}, {public_hex}, or verifiable proofId' });
        }
        const rep = structuredClone(proof.verifiableBundle.report);
        const bun = structuredClone(proof.verifiableBundle.bundle);
        if (body.tamperBridge) {
          // Flip 1 nibble in clearing_settlement[436..468] (statement_digest bridge) to demonstrate fail-closed rejection
          const hx = bun.public_hex.clearing_settlement;
          const pos = 436 * 2;
          const flipped = hx[pos] === 'a' ? 'b' : 'a';
          bun.public_hex.clearing_settlement = hx.slice(0, pos) + flipped + hx.slice(pos + 1);
        }
        return sendJson(res, 200, verifyWhirClearingReportV3(rep, bun));
      }

      if (pathname === '/api/verify/header-pow' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, verifyBitcoinHeaderPow(body.headerHex || body.header_hex || ''));
      }

      if (pathname === '/api/verify/koalabear-fold' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, verifyKoalaBearFold(body));
      }

      if (pathname === '/api/verify/tx-decode' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, decodeTradeLayerPayload(body.hex || ''));
      }

      if (pathname === '/api/verify/shz-commitment' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, verifyShzTaggedCommitment(body));
      }

      // -------------------- SERVER-SENT EVENTS STREAM --------------------
      if (pathname === '/api/stream' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        res.write(`event: ready\ndata: ${JSON.stringify({
          service: 'layerexplorer',
          version: idx.manifest.version,
          counts: idx.manifest.counts
        })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      // -------------------- STATIC FILES & SPA FALLBACK --------------------
      if (pathname.startsWith('/lib/')) {
        const rel = path.normalize(pathname.slice('/lib/'.length));
        if (rel.startsWith('..') || path.isAbsolute(rel)) return sendJson(res, 403, { error: 'Forbidden' });
        return sendFile(res, path.join(LIB_DIR, rel));
      }

      if (pathname.startsWith('/data/')) {
        const rel = path.normalize(pathname.slice('/data/'.length));
        if (rel.startsWith('..') || path.isAbsolute(rel)) return sendJson(res, 403, { error: 'Forbidden' });
        return sendFile(res, path.join(DATA_DIR, rel));
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { ok: false, error: `Unknown API route: ${pathname}` });
      }

      const relWeb = pathname === '/' ? 'index.html' : path.normalize(pathname.replace(/^\/+/, ''));
      if (relWeb.startsWith('..') || path.isAbsolute(relWeb)) {
        return sendJson(res, 403, { error: 'Forbidden' });
      }
      const target = path.join(WEB_DIR, relWeb);
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        return sendFile(res, target);
      }
      return sendFile(res, path.join(WEB_DIR, 'index.html'));
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  });

  server.on('close', () => {
    clearInterval(heartbeat);
    for (const c of sseClients) {
      try { c.end(); } catch {}
    }
    sseClients.clear();
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4100);
  const host = process.env.HOST || '127.0.0.1';
  const srv = createLayerExplorerServer();
  srv.listen(port, host, () => {
    console.log(`LayerExplorer v4 listening on http://${host}:${port}`);
  });
}
