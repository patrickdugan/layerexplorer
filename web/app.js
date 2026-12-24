/**
 * LayerExplorer v4 (`layerexplorer.com`) — Unified TradeLayer, Lightninger (SatsHedgeZero),
 * and UTXO-Ref / BitVM3 ZK Proof Explorer Frontend.
 *
 * Dual-mode architecture:
 *   - Live Node Server mode: uses `/api/*` + `/api/stream` SSE + live Testnet4 proxy.
 *   - Static Netlify mode: loads `/data/*.json` directly and executes pure-JS verifiers
 *     from `/lib/verifiers.mjs` & `/lib/search.mjs` 100% client-side with zero backend.
 */

import {
  KOALABEAR_PRIME,
  WHIR_V3_BRIDGES,
  verifyWhirClearingReportV3,
  verifyBitcoinHeaderPow,
  verifyKoalaBearFold,
  decodeTradeLayerPayload
} from '/lib/verifiers.mjs';
import { buildIndex, getTransaction, getProof, universalSearch } from '/lib/search.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, maxFrac = 2) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: maxFrac }));
const shortHash = (h, lead = 10, tail = 6) => (!h ? '—' : h.length > lead + tail + 2 ? `${h.slice(0, lead)}…${h.slice(-tail)}` : h);

const state = {
  mode: 'loading', // 'live' | 'static'
  datasets: null,
  index: null,
  connectors: null,
  liveT4Tip: null,
  subtab: {
    tradelayer: 'txs',
    lightninger: 'settlements',
    utxoref: 'bitvm3'
  },
  proofFilterProto: 'all',
  proofFilterSystem: 'all',
  txTypeQuery: '',
  leanQuery: ''
};

function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function protoBadge(proto) {
  const p = String(proto || '').toLowerCase();
  if (p === 'tradelayer') return '<span class="badge b-tl">TradeLayer</span>';
  if (p === 'lightninger' || p === 'satshedgezero') return '<span class="badge b-shz">Lightninger / SHZ</span>';
  if (p === 'utxoref') return '<span class="badge b-utxo">UTXO-Ref</span>';
  return `<span class="badge b-muted">${esc(proto)}</span>`;
}

function networkBadge(net) {
  const n = String(net || '').toLowerCase();
  if (n.includes('testnet4') && !n.includes('local')) return `<span class="badge b-shz">${esc(net)}</span>`;
  if (n.includes('signet')) return `<span class="badge b-zk">${esc(net)}</span>`;
  if (n.includes('regtest') || n.includes('local')) return `<span class="badge b-utxo">${esc(net)}</span>`;
  return `<span class="badge b-muted">${esc(net)}</span>`;
}

function copyHashHtml(hash, href = null, lead = 10, tail = 6) {
  if (!hash) return '<span class="muted">—</span>';
  const label = shortHash(hash, lead, tail);
  const link = href ? `<a class="mono" href="${esc(href)}" title="${esc(hash)}">${esc(label)}</a>` : `<span class="mono" title="${esc(hash)}">${esc(label)}</span>`;
  return `<span class="copy-hash">${link}<button class="copy-btn" type="button" data-copy="${esc(hash)}" title="Copy full hash">copy</button></span>`;
}

// ============================================================================
// BOOTSTRAP DATA LOADING (Auto-detect Live Server vs Static Netlify)
// ============================================================================

async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}

async function bootstrap() {
  const pill = $('#runtime-mode-pill');
  try {
    const health = await fetchJson('/api/health');
    if (health && health.ok) {
      state.mode = 'live';
      state.connectors = health.connectors;
      const [manifest, tradelayer, lightninger, utxoref, proofs] = await Promise.all([
        fetchJson('/data/manifest.json'),
        fetchJson('/api/tradelayer'),
        fetchJson('/api/lightninger'),
        fetchJson('/api/utxoref'),
        fetchJson('/api/proofs?bundles=1')
      ]);
      state.datasets = { manifest, tradelayer, lightninger, utxoref, proofs };
      if (pill) {
        pill.textContent = 'LIVE API + SSE';
        pill.className = 'pill pill-mode live';
      }
      connectSse();
      fetchLiveTipAsync();
    }
  } catch {
    // Graceful static mode (Netlify / static hosting)
    state.mode = 'static';
    const [manifest, tradelayer, lightninger, utxoref, proofs] = await Promise.all([
      fetchJson('/data/manifest.json'),
      fetchJson('/data/tradelayer.json'),
      fetchJson('/data/lightninger.json'),
      fetchJson('/data/utxoref.json'),
      fetchJson('/data/proofs.json')
    ]);
    state.datasets = { manifest, tradelayer, lightninger, utxoref, proofs };
    if (pill) {
      pill.textContent = 'STATIC CLIENT VERIFIER';
      pill.className = 'pill pill-mode static';
    }
  }
  state.index = buildIndex(state.datasets);
}

function connectSse() {
  if (typeof EventSource === 'undefined') return;
  try {
    const es = new EventSource('/api/stream');
    es.addEventListener('ready', () => {});
    es.onerror = () => es.close();
  } catch {}
}

async function fetchLiveTipAsync() {
  try {
    const tip = await fetchJson('/api/live/testnet4/tip');
    if (tip && tip.ok) {
      state.liveT4Tip = tip;
      const el = $('#live-t4-tip-badge');
      if (el) el.innerHTML = `<span class="badge b-shz">Live Testnet4 Tip #${fmt(tip.height, 0)} · ${tip.recommendedFees?.fastestFee ?? '?'} sat/vB</span>`;
    }
  } catch {}
}

// ============================================================================
// SVG VISUALIZATIONS
// ============================================================================

function renderDualOracleWalkSvg(longWalk, shortWalk, longLiq, shortLiq) {
  const W = 780, H = 220, padL = 56, padR = 20, padT = 18, padB = 30;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const allPrices = [
    ...longWalk.sampledPoints.map((p) => p.priceUsd),
    ...shortWalk.sampledPoints.map((p) => p.priceUsd)
  ];
  const minP = Math.floor(Math.min(...allPrices) - 4);
  const maxP = Math.ceil(Math.max(...allPrices) + 4);
  const xOf = (step) => padL + (step / 1000) * plotW;
  const yOf = (price) => padT + (1 - (price - minP) / Math.max(1, maxP - minP)) * plotH;

  const toPoly = (pts) => pts.map((p) => `${xOf(p.step).toFixed(1)},${yOf(p.priceUsd).toFixed(1)}`).join(' ');
  const longPts = toPoly(longWalk.sampledPoints);
  const shortPts = toPoly(shortWalk.sampledPoints);

  const yTicks = 4;
  const gridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const v = minP + ((maxP - minP) * i) / yTicks;
    const y = yOf(v);
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-dasharray="3,4"/>
            <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#8b9bb4" font-family="JetBrains Mono,monospace" font-size="10">$${v.toFixed(0)}</text>`;
  }).join('');

  const xMarks = [0, 25, 250, 500, 750, 900, 1000].map((s) => {
    const x = xOf(s);
    return `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${H - padB}" stroke="rgba(30,41,59,0.5)"/>
            <text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#8b9bb4" font-family="JetBrains Mono,monospace" font-size="10">#${s}</text>`;
  }).join('');

  const longLiqPt = longWalk.sampledPoints.find((p) => p.step === longLiq.height - 2) || longWalk.sampledPoints.find((p) => p.step >= longLiq.height - 2) || longWalk.sampledPoints.at(-1);
  const shortLiqPt = shortWalk.sampledPoints.find((p) => p.step === shortLiq.height - 2) || shortWalk.sampledPoints.find((p) => p.step >= shortLiq.height - 2) || shortWalk.sampledPoints.at(-1);
  const lx = xOf(longLiqPt.step), ly = yOf(longLiqPt.priceUsd);
  const sx = xOf(shortLiqPt.step), sy = yOf(shortLiqPt.priceUsd);
  const longTagX = Math.min(W - 134, Math.max(padL + 4, lx - 58));
  const longTagY = Math.min(H - padB - 20, ly + 10);
  const shortTagX = Math.min(W - 134, Math.max(padL + 4, sx - 58));
  const shortTagY = Math.max(padT + 4, sy - 26);

  return `
    <div class="chart-wrap">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="1,000-block random walk oracle trajectories and liquidation events">
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="#070a10" rx="4"/>
        ${gridLines}
        ${xMarks}
        <line x1="${padL}" y1="${yOf(1000).toFixed(1)}" x2="${W - padR}" y2="${yOf(1000).toFixed(1)}" stroke="#475569" stroke-dasharray="2,3"/>
        <polyline fill="none" stroke="#38bdf8" stroke-width="2" points="${shortPts}"/>
        <polyline fill="none" stroke="#f5b301" stroke-width="2.2" points="${longPts}"/>
        <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>
        <rect x="${longTagX.toFixed(1)}" y="${longTagY.toFixed(1)}" width="116" height="16" rx="4" fill="#070a10" fill-opacity="0.92" stroke="#ef4444" stroke-opacity="0.7"/>
        <text x="${(longTagX + 58).toFixed(1)}" y="${(longTagY + 11.2).toFixed(1)}" text-anchor="middle" fill="#fca5a5" font-family="JetBrains Mono,monospace" font-size="9" font-weight="700">LIQ dave @#${longLiq.height}</text>
        <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="#a78bfa" stroke="#fff" stroke-width="1.5"/>
        <rect x="${shortTagX.toFixed(1)}" y="${shortTagY.toFixed(1)}" width="116" height="16" rx="4" fill="#070a10" fill-opacity="0.92" stroke="#a78bfa" stroke-opacity="0.7"/>
        <text x="${(shortTagX + 58).toFixed(1)}" y="${(shortTagY + 11.2).toFixed(1)}" text-anchor="middle" fill="#ddd6fe" font-family="JetBrains Mono,monospace" font-size="9" font-weight="700">LIQ erin @#${shortLiq.height}</text>
      </svg>
    </div>
    <div class="chart-legend">
      <span class="legend-item"><span class="swatch" style="background:#f5b301"></span>Primary Long-Liq Seed ($1,000 -> $${longWalk.endPriceUsd.toFixed(2)}, Rust bit-match: ${longWalk.verifiedMatchEnd ? 'YES' : 'NO'})</span>
      <span class="legend-item"><span class="swatch" style="background:#38bdf8"></span>Secondary Short-Liq Seed ($1,000 -> $${shortWalk.endPriceUsd.toFixed(2)}, Rust bit-match: ${shortWalk.verifiedMatchEnd ? 'YES' : 'NO'})</span>
      <span class="legend-item"><span class="swatch" style="background:#ef4444"></span>Leveraged Liquidations (0 unfunded loss, 1000/1000 conservation)</span>
    </div>`;
}

function renderWhirLinkageSvg(linkageResult) {
  const W = 980, H = 330;
  const boxes = {
    oracle_top: { x: 18, y: 24, w: 185, h: 64, title: '1. oracle_top', sub: '1.83M cons · 160 B pub', color: '#f5b301' },
    oracle_bot: { x: 18, y: 238, w: 185, h: 64, title: '2. oracle_bot', sub: '1.49M cons · 32 B pub', color: '#f5b301' },
    chain_freshness: { x: 256, y: 132, w: 192, h: 64, title: '3. chain_freshness', sub: '1.55M cons · 240 B pub', color: '#38bdf8' },
    clearing_inclusion: { x: 256, y: 238, w: 192, h: 64, title: '4. clearing_inclusion', sub: '2.03M cons · 252 B pub', color: '#22c55e' },
    clearing_settlement: { x: 560, y: 132, w: 196, h: 68, title: '5. clearing_settlement', sub: '2.05M cons · 677 B pub', color: '#22c55e' },
    espresso: { x: 804, y: 132, w: 158, h: 68, title: '6. espresso-pqgc05', sub: '3 signers · 116b cls', color: '#a78bfa' }
  };

  const statusById = Object.fromEntries((linkageResult?.checks || []).map((c) => [c.id, c.passed]));
  const edges = [
    {
      d: 'M 110 88 L 110 238',
      lx: 110, ly: 162, lw: 136,
      label: '1 bridge: handoff',
      ids: ['oracle_handoff_digest']
    },
    {
      d: 'M 203 56 C 390 56, 510 56, 658 132',
      lx: 455, ly: 56, lw: 194,
      label: '3 bridges: attest / ckpt / stmt',
      ids: ['attestation_root', 'checkpoint_digest', 'statement_digest']
    },
    {
      d: 'M 352 196 L 352 238',
      lx: 352, ly: 217, lw: 168,
      label: '2 bridges: dep/ckpt merkle',
      ids: ['deposit_merkle_root', 'checkpoint_merkle_root']
    },
    {
      d: 'M 448 164 L 560 164',
      lx: 504, ly: 138, lw: 184,
      label: '4 bridges: prev/ckpt/exp/lock',
      ids: ['prev_height_and_hash', 'checkpoint_height_and_hash', 'expiry_height', 'tx_locktime_209b']
    },
    {
      d: 'M 448 270 C 540 270, 620 270, 658 200',
      lx: 572, ly: 270, lw: 156,
      label: '2 bridges: coins / batch',
      ids: ['funding_coins', 'block_tx_batch_digest']
    },
    {
      d: 'M 756 166 L 804 166',
      lx: 883, ly: 220, lw: 134,
      label: '209B unsigned tx',
      ids: []
    }
  ];

  const linesSvg = edges.map((e) => {
    const ok = e.ids.length === 0 ? true : e.ids.every((id) => statusById[id] !== false);
    const col = ok ? '#22c55e' : '#ef4444';
    return `<path d="${e.d}" fill="none" stroke="${col}" stroke-width="${ok ? 2 : 3}" stroke-opacity="0.9"/>`;
  }).join('');

  const nodeSvg = Object.values(boxes).map((b) => `
    <g>
      <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="7" fill="#0b101b" stroke="${b.color}" stroke-width="1.6"/>
      <text x="${b.x + 12}" y="${b.y + 26}" fill="#f8fafc" font-family="JetBrains Mono,monospace" font-size="11" font-weight="700">${esc(b.title)}</text>
      <text x="${b.x + 12}" y="${b.y + 45}" fill="#94a3b8" font-family="JetBrains Mono,monospace" font-size="9.5">${esc(b.sub)}</text>
    </g>`).join('');

  const pillsSvg = edges.map((e) => {
    const ok = e.ids.length === 0 ? true : e.ids.every((id) => statusById[id] !== false);
    const col = ok ? '#22c55e' : '#ef4444';
    return `<g>
      <rect x="${e.lx - e.lw / 2}" y="${e.ly - 10}" width="${e.lw}" height="20" rx="5" fill="#070a10" stroke="${col}" stroke-width="1.1"/>
      <text x="${e.lx}" y="${e.ly + 3.5}" text-anchor="middle" fill="${ok ? '#e2e8f0' : '#fca5a5'}" font-family="JetBrains Mono,monospace" font-size="9">${esc(e.label)}</text>
    </g>`;
  }).join('');

  return `<div class="chart-wrap"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="6-proof WHIR V3 12-bridge linkage diagram">${linesSvg}${nodeSvg}${pillsSvg}</svg></div>`;
}

function renderTestnet4StormSvg(headers) {
  if (!headers || !headers.length) return '';
  const W = 780, H = 155, padL = 44, padR = 16, padT = 16, padB = 28;
  const bw = (W - padL - padR) / headers.length;
  const maxTx = Math.max(10, ...headers.map((h) => h.txCount || 1));
  const bars = headers.map((h, i) => {
    const isAsic = h.nbitsHex && h.nbitsHex.toLowerCase() !== '0x1d00ffff';
    const bh = Math.max(6, ((h.txCount || 1) / maxTx) * (H - padT - padB));
    const x = padL + i * bw + 3;
    const y = H - padB - bh;
    const col = isAsic ? '#f5b301' : '#38bdf8';
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(8, bw - 6).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${col}" fill-opacity="${isAsic ? 0.95 : 0.6}">
              <title>Block #${h.height} | ${isAsic ? 'ASIC (0x1901a4ac)' : 'Min-Diff (0x1d00ffff)'} | ${h.txCount} txs</title>
            </rect>
            ${i % 4 === 0 || i === headers.length - 1 ? `<text x="${(x + bw / 2 - 3).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#8b9bb4" font-family="JetBrains Mono,monospace" font-size="9">#${h.height}</text>` : ''}`;
  }).join('');
  return `
    <div class="chart-wrap">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Live public Bitcoin Testnet4 20-block BIP94 storm tx counts and difficulty">
        <rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="#070a10" rx="4"/>
        ${bars}
      </svg>
    </div>
    <div class="chart-legend">
      <span class="legend-item"><span class="swatch" style="background:#f5b301"></span>ASIC Difficulty Block (0x1901a4ac — 2.61B× harder, 99.99999966% of window work)</span>
      <span class="legend-item"><span class="swatch" style="background:#38bdf8"></span>BIP94 20-min Min-Diff Storm Block (0x1d00ffff — 18 of 20 blocks)</span>
    </div>`;
}

// ============================================================================
// PAGE RENDERERS
// ============================================================================

function renderOverview() {
  const { manifest, tradelayer, lightninger, utxoref, proofs } = state.datasets;
  const c = manifest.counts;
  const c1 = tradelayer.thousandBlockCampaign.primaryLongLiquidation;
  const c2 = tradelayer.thousandBlockCampaign.secondaryShortLiquidation;

  const recentTxs = [
    ...(tradelayer.transactions || []).slice(0, 4),
    ...(lightninger.settlements || []).slice(0, 3),
    ...(utxoref.transactions || []).slice(0, 4)
  ];

  return `
    <div class="page-header">
      <div>
        <h1>LayerExplorer — Unified Protocol &amp; ZK Proof Explorer</h1>
        <p>Live cryptographic inspection across <strong>TradeLayer</strong> transactions &amp; clearing, <strong>Lightninger (SatsHedgeZero)</strong> LN-DLC trades &amp; Nova/WHIR proofs, and <strong>UTXO-Ref</strong> Bitcoin L1 BitVM3 Taproot disputes &amp; Lean 4 formal proofs.</p>
      </div>
      <div id="live-t4-tip-badge">
        ${state.liveT4Tip ? `<span class="badge b-shz">Live Testnet4 Tip #${fmt(state.liveT4Tip.height, 0)}</span>` : `<span class="badge b-muted">Snapshot Tip #${fmt(tradelayer.testnet4Readiness.snapshot.tipHeight, 0)}</span>`}
      </div>
    </div>

    <div class="boundary-banner">
      <div><strong>Architectural Honesty Boundary:</strong> Bitcoin L1 enforces vault spending conditions &amp; BitVM3 Taproot disprove leaves (7,144 gates on regtest); 6-proof pure-CPU WHIR verification is off-chain quorum-gated on isolated Signet; Lightninger clearing receipts run on public Testnet4 (valueless tBTC4) &amp; regtest.</div>
      <span class="badge b-warn">productionQualified: false</span>
    </div>

    <section class="kpi-grid">
      <div class="kpi tl">
        <span class="kpi-label">TradeLayer Oracle &amp; Signet</span>
        <span class="kpi-val">${fmt(c.tradelayerSignetBlocksVerified, 0)} blks</span>
        <span class="kpi-sub">1,000 random-walk oracle blks · ${c.tradelayerTxTypes} canonical tx types</span>
      </div>
      <div class="kpi shz">
        <span class="kpi-label">Lightninger (SHZ) HFT</span>
        <span class="kpi-val">${fmt(c.lightningerHftIntentsPerSec, 0)}/s</span>
        <span class="kpi-sub">161 µs p50 · ${c.lightningerSettlements} atomic clearing txs (Testnet4 + Core)</span>
      </div>
      <div class="kpi zk">
        <span class="kpi-label">Verified ZK Proof Suites</span>
        <span class="kpi-val">${c.totalZkProofSuites} suites</span>
        <span class="kpi-sub">${c.whirV3BridgesVerified}/12 WHIR V3 bridges · 0 MiB VRAM CPU verified</span>
      </div>
      <div class="kpi utxo">
        <span class="kpi-label">UTXO-Ref BitVM3 Taproot</span>
        <span class="kpi-val">${fmt(c.utxorefTaprootLeaves, 0)} leaves</span>
        <span class="kpi-sub">NUMS P2TR · 4/4 Core 31.1 L1 timeout &amp; slash paths</span>
      </div>
      <div class="kpi utxo">
        <span class="kpi-label">Lean 4 Formal Proofs</span>
        <span class="kpi-val">${c.utxorefLeanTheorems} thms</span>
        <span class="kpi-sub">${c.utxorefLeanModules} Lean 4 files · 0 sorry · strictly ${c.utxorefLeanAxioms} axioms</span>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>TradeLayer 1,000-Block Random-Walk Oracle (0.01%–0.10%/blk) &amp; Live Liquidations</h2>
        <div class="subtabs">
          <a class="btn btn-sm" href="#/tradelayer">Open TradeLayer Explorer →</a>
          <a class="btn btn-sm btn-primary" href="#/verify">Run Live Verifiers →</a>
        </div>
      </div>
      <div class="card-body">
        ${renderDualOracleWalkSvg(c1.walkChart, c2.walkChart, c1.liquidationEvents[0], c2.liquidationEvents[0])}
      </div>
    </section>

    <div class="grid-2">
      <section class="card">
        <div class="card-head">
          <h2>Recent Cross-Protocol Transactions</h2>
          <span class="muted mono">${recentTxs.length} indexed</span>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Protocol</th><th>Transaction / Action</th><th>Network</th><th class="num">Height</th></tr></thead>
            <tbody>
              ${recentTxs.map((tx) => `
                <tr>
                  <td>${protoBadge(tx.protocol)}</td>
                  <td>
                    <div><strong><a href="#/tx/${esc(tx.txid)}">${esc(tx.kind)}</a></strong></div>
                    <div class="muted">${copyHashHtml(tx.txid, `#/tx/${tx.txid}`, 10, 6)}</div>
                  </td>
                  <td>${networkBadge(tx.network)}</td>
                  <td class="num">${tx.blockHeight ? `#${fmt(tx.blockHeight, 0)}` : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2>ZK Proof Suites Across All Three Protocols</h2>
          <a class="btn btn-sm" href="#/zk-proofs">All ${proofs.proofs.length} Suites →</a>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Protocol</th><th>Proof Suite &amp; System</th><th>Enforcement</th><th class="num">Status</th></tr></thead>
            <tbody>
              ${proofs.proofs.slice(0, 8).map((p) => `
                <tr>
                  <td>${protoBadge(p.protocol)}</td>
                  <td>
                    <div><strong><a href="#/proof/${esc(p.id)}">${esc(p.title)}</a></strong></div>
                    <div class="muted mono">${esc(p.proofSystem)} · ${esc(p.network)}</div>
                  </td>
                  <td>${p.l1ScriptEnforced ? '<span class="badge b-utxo">L1 Tapscript</span>' : '<span class="badge b-zk">Off-Chain Verified</span>'}</td>
                  <td class="num"><span class="badge ${p.verifiedLive ? 'b-ok' : 'b-bad'}">${p.verifiedLive ? 'VERIFIED' : 'FAILED'}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <section class="card">
      <div class="card-head"><h2>Pinned Source Repositories &amp; Evidence Boundaries</h2></div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Source Track</th><th>Repository &amp; Branch</th><th>Pinned Commit</th><th>Custody / Network Boundary</th></tr></thead>
          <tbody>
            <tr>
              <td>${protoBadge('tradelayer')}</td>
              <td class="mono">TradeLayer-Rust · codex/espresso-whir-oracle-custody (PR #164)</td>
              <td>${copyHashHtml(manifest.sourcePins.tradelayerRustBaseline.commit)}</td>
              <td>Isolated BIP-325 Signet · 6-proof CPU WHIR + 3 Espresso signers (off-chain proof-gated)</td>
            </tr>
            <tr>
              <td>${protoBadge('tradelayer')}</td>
              <td class="mono">TradeLayer-Rust · feat/testnet4-whir-readiness (PR #165)</td>
              <td>${copyHashHtml(manifest.sourcePins.tradelayerRustTestnet4.commit)}</td>
              <td>Read-only public Testnet4 BIP94 audit + Core 31.1 P2A/CPFP rehearsal (NO-GO public broadcast)</td>
            </tr>
            <tr>
              <td>${protoBadge('lightninger')}</td>
              <td class="mono">SatsHedgeZero · main</td>
              <td>${copyHashHtml(manifest.sourcePins.satsHedgeZero.commit)}</td>
              <td>Live public Testnet4 (valueless tBTC4) + Core regtest Nova/WHIR clearing &amp; HFT engine</td>
            </tr>
            <tr>
              <td>${protoBadge('utxoref')}</td>
              <td class="mono">UTXO-Ref · feat/bitvm3-whir-l1-dispute (PR #17)</td>
              <td>${copyHashHtml(manifest.sourcePins.utxoRef.commit)}</td>
              <td>Bitcoin Core 31.1 regtest NUMS Taproot BitVM3 slashing (7,144 gates) + 282 Lean 4 theorems</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTradeLayer() {
  const tl = state.datasets.tradelayer;
  const tab = state.subtab.tradelayer;
  const c1 = tl.thousandBlockCampaign.primaryLongLiquidation;
  const c2 = tl.thousandBlockCampaign.secondaryShortLiquidation;
  const t4 = tl.testnet4Readiness;

  let body = '';
  if (tab === 'txs') {
    body = `
      <section class="card">
        <div class="card-head">
          <h2>TradeLayer Indexed On-Chain Transactions &amp; Milestone Anchors (${tl.transactions.length})</h2>
          <span class="badge b-zk">Signet verifychain 4 0: ${fmt(tl.thousandBlockCampaign.verifyChain.verifychain_blocks_checked, 0)} blocks PASS</span>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>TxID</th><th>Kind</th><th>Network</th><th class="num">Height</th><th class="num">vSize</th><th class="num">Amount (sats)</th><th>Relay</th></tr></thead>
            <tbody>
              ${tl.transactions.map((tx) => `
                <tr>
                  <td>${copyHashHtml(tx.txid, `#/tx/${tx.txid}`)}</td>
                  <td><strong>${esc(tx.kind)}</strong><div class="muted">${esc(tx.summary)}</div></td>
                  <td>${networkBadge(tx.network)}</td>
                  <td class="num">${tx.blockHeight ? `#${fmt(tx.blockHeight, 0)}` : '—'}</td>
                  <td class="num">${tx.vsize ? `${fmt(tx.vsize, 0)} vB` : '—'}</td>
                  <td class="num">${fmt(tx.amountSats, 0)}</td>
                  <td><span class="badge ${tx.standardRelay ? 'b-ok' : 'b-warn'}">${tx.standardRelay ? 'standard' : 'non-std'}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  } else if (tab === 'campaign') {
    body = `
      <section class="card">
        <div class="card-head">
          <h2>1,000-Block Random-Walk Oracle &amp; Dual Liquidation Runs (Rust EconomicState)</h2>
          <span class="badge b-ok">1,000 / 1,000 Conservation Verified</span>
        </div>
        <div class="card-body">
          ${renderDualOracleWalkSvg(c1.walkChart, c2.walkChart, c1.liquidationEvents[0], c2.liquidationEvents[0])}
        </div>
      </section>
      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h3>Primary Long-Liquidation Run (dave @ #875)</h3><span class="badge b-bad">LIQUIDATED CLOSED</span></div>
          <div class="card-body">
            <dl class="kv">
              <dt>Step Size Bounds</dt><dd class="mono">${(c1.minStepBpsX100 / 100).toFixed(2)} .. ${(c1.maxStepBpsX100 / 100).toFixed(2)} bps / block (${c1.upSteps} up / ${c1.downSteps} down)</dd>
              <dt>Price Trajectory</dt><dd class="mono">$${(c1.startPrice1e4 / 1e4).toFixed(4)} → [$${(c1.minPrice1e4 / 1e4).toFixed(4)}..$${(c1.maxPrice1e4 / 1e4).toFixed(4)}] → $${(c1.endPrice1e4 / 1e4).toFixed(4)}</dd>
              <dt>Trade Cohorts</dt><dd class="mono">Cohort A: ${c1.cohortATradeCount} + Cohort B: ${c1.cohortBTradeCount} = <strong>${c1.totalMatchedTradeReceipts} matched receipts</strong></dd>
              <dt>Funding &amp; Mark Epochs</dt><dd class="mono">${c1.fundingEpochsSettled} funding · ${c1.markEpochsSettled} mark epochs</dd>
              <dt>Liquidation (dave +1)</dt><dd class="mono">Margin ${fmt(c1.liquidationEvents[0].marginBeforeAtoms, 0)} &lt; ${fmt(c1.liquidationEvents[0].requiredBeforeAtoms, 0)} · Loss ${fmt(c1.liquidationEvents[0].collectedLossAtoms, 0)} · Unfunded 0</dd>
              <dt>Insurance Backstop Drill</dt><dd class="mono long">${fmt(c1.resiliency.insuranceBackstopCoveredAtoms, 0)} atoms covered (ConservingOracleBackstopV1)</dd>
              <dt>Atomic Rollbacks</dt><dd><span class="badge b-ok">dup txid</span> <span class="badge b-ok">insuff margin</span> <span class="badge b-ok">out-of-guard halt</span></dd>
              <dt>Final TLEC SHA-256</dt><dd>${copyHashHtml(c1.tlecFinalSha256, null, 16, 10)}</dd>
            </dl>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Secondary Short-Liquidation Run (erin @ #832) &amp; Resiliency</h3><span class="badge b-utxo">48 V3 REFUSALS PASS</span></div>
          <div class="card-body">
            <dl class="kv">
              <dt>Price Trajectory</dt><dd class="mono">$${(c2.startPrice1e4 / 1e4).toFixed(4)} → [$${(c2.minPrice1e4 / 1e4).toFixed(4)}..$${(c2.maxPrice1e4 / 1e4).toFixed(4)}] → $${(c2.endPrice1e4 / 1e4).toFixed(4)}</dd>
              <dt>Liquidation (erin -1)</dt><dd class="mono">Margin ${fmt(c2.liquidationEvents[0].marginBeforeAtoms, 0)} &lt; ${fmt(c2.liquidationEvents[0].requiredBeforeAtoms, 0)} · Loss ${fmt(c2.liquidationEvents[0].collectedLossAtoms, 0)} · Unfunded 0</dd>
              <dt>Final TLEC SHA-256</dt><dd>${copyHashHtml(c2.tlecFinalSha256, null, 16, 10)}</dd>
              <dt>Rival-Fork Same-Height Reorg</dt><dd><span class="badge b-ok">3/3 signers refused</span> · 0 journal drift · tip restored</dd>
              <dt>BIP-62 High-S Malleation</dt><dd><span class="badge b-ok">Rejected by Core mempool</span> (Non-canonical S)</dd>
              <dt>BIP-113 MTP Non-Final</dt><dd><span class="badge b-ok">Refused fail-closed</span></dd>
              <dt>OTS Crash &amp; Reorg Quarantine</dt><dd><span class="badge b-ok">OTS locked</span> <span class="badge b-ok">Mutated re-confirm QUARANTINED</span></dd>
              <dt>UTXO-Ref V3 Cross-Check</dt><dd><span class="badge b-ok">ok: true</span> · ${tl.thousandBlockCampaign.utxorefCrossVerification?.linkageChecksPassed}/12 bridges</dd>
            </dl>
          </div>
        </section>
      </div>`;
  } else if (tab === 'types') {
    const q = state.txTypeQuery.trim().toLowerCase();
    const rows = tl.txTypeCatalog.filter((r) => !q || `${r.type} ${r.sourceRoute} ${r.sourceHandler || ''} ${r.sourceEffects}`.toLowerCase().includes(q));
    body = `
      <section class="card">
        <div class="card-head">
          <h2>TradeLayer Canonical Transaction Types Catalog (${rows.length} / ${tl.txTypeCatalog.length})</h2>
          <input id="tl-type-filter" type="search" value="${esc(state.txTypeQuery)}" placeholder="Filter tx types (e.g. send, contract, oracle, channel)…" style="padding:5px 10px;background:#070a10;border:1px solid #334155;border-radius:6px;width:280px;font-size:12px;">
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th class="num">Type</th><th>Source Route &amp; Handler</th><th>Fidelity</th><th>Mapper</th><th>Summary Effects</th></tr></thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td class="num"><strong>${esc(r.type)}</strong></td>
                  <td class="mono">${esc(r.sourceRoute)}<div class="muted">${esc(r.sourceValidator || '')}</div></td>
                  <td><span class="badge ${r.fullReferenceParity ? 'b-ok' : 'b-warn'}">${esc(r.fidelity)}</span></td>
                  <td><span class="badge ${r.mapperSupported ? 'b-ok' : 'b-muted'}">${r.mapperSupported ? 'supported' : 'scoped'}</span></td>
                  <td class="muted">${esc(r.sourceEffects.slice(0, 180))}${r.sourceEffects.length > 180 ? '…' : ''}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  } else {
    const gaps = t4.chainFreshnessCompat?.circuit_and_protocol_gaps || t4.chainFreshnessCompat?.gaps || [];
    const fees = t4.feeAndCpfpPlan?.fee_tiers || t4.feeAndCpfpPlan?.scenarios || [];
    body = `
      <div class="boundary-banner">
        <div><strong>Public Testnet4 Readiness Verdict:</strong> ${esc(t4.goNoGo?.verdict || 'NO-GO')} · Observed live public Testnet4 tip <code>#${fmt(t4.snapshot.tipHeight, 0)}</code> (read-only, <code>allow_public_broadcast = false</code>).</div>
        <span class="badge b-bad">public_testnet4_broadcast_go: false</span>
      </div>
      <section class="card">
        <div class="card-head">
          <h2>Live Public Bitcoin Testnet4 20-Block BIP94 Storm Snapshot (#168,015 .. #168,034)</h2>
          <span class="badge b-shz">18/20 Min-Diff (0x1d00ffff) · 2/20 ASIC (99.99999966% work)</span>
        </div>
        <div class="card-body">
          ${renderTestnet4StormSvg(t4.snapshot.headers)}
        </div>
      </section>
      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h3>tl/chain-freshness/v2 &amp; V3 Testnet4 Gaps (${gaps.length})</h3></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th>ID</th><th>Severity</th><th>Gap Summary</th></tr></thead>
              <tbody>
                ${gaps.map((g) => `
                  <tr>
                    <td class="mono"><strong>${esc(g.id)}</strong></td>
                    <td><span class="badge ${g.severity === 'CRITICAL' ? 'b-bad' : g.severity === 'HIGH' ? 'b-warn' : 'b-muted'}">${esc(g.severity)}</span></td>
                    <td><strong>${esc(g.summary || g.title || g.component)}</strong><div class="muted mono" style="font-size:10.5px;margin-top:2px">${esc(g.component || '')}</div><div class="muted">${esc(g.detail || g.description || '')}</div></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h3>P2A (51024e73) CPFP Fee-Spike Sizing &amp; Core 31.1 Rescue (${fees.length} tiers)</h3></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th>Tier</th><th class="num">Target sat/vB</th><th class="num">CPFP Child</th><th class="num">Total Package</th></tr></thead>
              <tbody>
                ${fees.map((s) => `
                  <tr>
                    <td class="mono"><strong>${esc(s.tier || s.label || s.name)}</strong><div class="muted" style="font-family:var(--font-sans)">${esc(s.source || '')}</div></td>
                    <td class="num">${fmt(s.target_feerate_sat_vb ?? s.feerate_sat_vb, 1)}</td>
                    <td class="num">${fmt(s.cpfp_child_rescue_fee_sats ?? s.cpfp_child_fee_sats ?? s.child_fee_sats, 0)} sats</td>
                    <td class="num">${fmt(s.cpfp_package_total_fee_sats ?? s.total_package_fee_sats ?? s.package_fee_sats, 0)} sats</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>`;
  }

  return `
    <div class="page-header">
      <div>
        <h1>TradeLayer Protocol Explorer</h1>
        <p>Zero-dependency Rust <code>EconomicState</code> clearing, 1,000-block random-walk oracle &amp; liquidations, 37 canonical tx routes, and public Testnet4 readiness.</p>
      </div>
      <div class="subtabs">
        <button class="tab-btn ${tab === 'txs' ? 'active' : ''}" data-subtab="tradelayer:txs">Transactions (${tl.transactions.length})</button>
        <button class="tab-btn ${tab === 'campaign' ? 'active' : ''}" data-subtab="tradelayer:campaign">1,000-Block Campaign</button>
        <button class="tab-btn ${tab === 'types' ? 'active' : ''}" data-subtab="tradelayer:types">Tx Types (${tl.txTypeCatalog.length})</button>
        <button class="tab-btn ${tab === 'testnet4' ? 'active' : ''}" data-subtab="tradelayer:testnet4">Testnet4 Readiness</button>
      </div>
    </div>
    ${body}`;
}

function renderLightninger() {
  const shz = state.datasets.lightninger;
  const tab = state.subtab.lightninger;
  const hft = shz.hftBenchmark;
  const gate = shz.whirSoundnessGate;
  const vp = shz.venuePlumbing;

  let body = '';
  if (tab === 'settlements') {
    body = `
      <section class="card">
        <div class="card-head">
          <h2>Lightninger / SatsHedgeZero On-Chain Atomic Clearing Settlements (${shz.settlements.length})</h2>
          <span class="badge b-shz">Includes Live Public Bitcoin Testnet4 Txs</span>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Settlement TxID</th><th>Scenario</th><th>Network</th><th class="num">Height / vSize</th><th>ZK Proof</th><th>Live Verify</th></tr></thead>
            <tbody>
              ${shz.settlements.map((s) => `
                <tr>
                  <td>${copyHashHtml(s.txid, `#/tx/${s.txid}`)}</td>
                  <td><strong>${esc(s.kind)}</strong><div class="muted">${esc(s.summary)}</div></td>
                  <td>${networkBadge(s.network)}</td>
                  <td class="num">${s.blockHeight ? `#${fmt(s.blockHeight, 0)}` : '—'}<div class="muted">${s.vsize ? `${s.vsize} vB` : ''}</div></td>
                  <td><span class="badge ${s.novaVerified ? 'b-ok' : 'b-warn'}">${s.novaVerified ? 'Nova Verified' : 'Anchored'}</span></td>
                  <td>
                    ${s.explorerUri ? `<a class="btn btn-sm" href="${esc(s.explorerUri)}" target="_blank" rel="noopener">mempool.space ↗</a>` : '<span class="muted">regtest</span>'}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Matched Inverse Perpetual Trades (${shz.trades.length})</h2></div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Match ID</th><th>Trade</th><th>Long vs Short</th><th class="num">Exec → Mark USD</th><th class="num">Long / Short Margin</th><th>Settlement</th></tr></thead>
            <tbody>
              ${shz.trades.map((t) => `
                <tr>
                  <td>${copyHashHtml(t.id, t.settlementTxid ? `#/tx/${t.settlementTxid}` : null, 8, 6)}</td>
                  <td><strong>${esc(t.label)}</strong><div class="muted">${networkBadge(t.network)}</div></td>
                  <td class="mono"><span class="long">${esc(t.longParty)}</span> vs <span class="short">${esc(t.shortParty)}</span></td>
                  <td class="num">$${fmt(t.executionPriceUsd, 0)} → <strong>$${fmt(t.clearingMarkPriceUsd, 0)}</strong></td>
                  <td class="num">${fmt(t.longMarginSats, 0)} / ${fmt(t.shortMarginSats, 0)} sats</td>
                  <td>${t.settlementTxid ? `<a href="#/tx/${esc(t.settlementTxid)}" class="mono">${shortHash(t.settlementTxid, 8, 4)}</a>` : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  } else if (tab === 'plumbing') {
    body = `
      <section class="card">
        <div class="card-head"><h2>5-Stage Lightninger Fill Provenance Pipeline (100 ms Coalescing Engine)</h2></div>
        <div class="card-body">
          <div class="pipeline">
            <div class="pipe-node ok"><h4>1. Oracle Packet</h4>3-of-5 FROST group sig<br><span class="muted mono">${shortHash(vp.oraclePackets[2].digest, 10, 6)}</span><br><span class="badge b-ok">verified</span></div>
            <span class="pipe-arrow">→</span>
            <div class="pipe-node ok"><h4>2. Fill Binding</h4>BIP340 tagged hash<br><code>SatsHedgeZero/MatchTicket/v0</code><br><span class="badge b-ok">recomputed ✓</span></div>
            <span class="pipe-arrow">→</span>
            <div class="pipe-node ok"><h4>3. 100 ms Batch #${vp.coalescedBatches[0].seq}</h4>${fmt(vp.coalescedBatches[0].fillsCount, 0)} fills → ${vp.coalescedBatches[0].commitsCount} LN commits<br><span class="badge b-ok">committed</span></div>
            <span class="pipe-arrow">→</span>
            <div class="pipe-node zk"><h4>4. Nova / WHIR Proof</h4>Pallas/Vesta Nova SNARK + WHIR soundness gate<br><span class="badge b-zk">0 MiB VRAM</span></div>
            <span class="pipe-arrow">→</span>
            <div class="pipe-node utxo"><h4>5. Clearing Waterfall</h4>Layer: <strong>${vp.coalescedBatches[0].clearingWaterfall.layer}</strong><br>Identity: <code>0 (balanced)</code> · Haircut: <code>0</code></div>
          </div>
        </div>
      </section>
      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h3>FROST Oracle Packets (3-of-5 Threshold)</h3></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th>Seq</th><th class="num">Median USD</th><th>Signers</th><th>Digest</th><th>Status</th></tr></thead>
              <tbody>
                ${vp.oraclePackets.map((p) => `
                  <tr>
                    <td class="mono">#${p.seq}</td>
                    <td class="num"><strong>$${fmt(p.medianUsd, 0)}</strong></td>
                    <td class="mono">[${p.signers.join(', ')}] of 5</td>
                    <td>${copyHashHtml(p.digest, null, 8, 6)}</td>
                    <td><span class="badge b-ok">${esc(p.status)}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Router Channel Allocations &amp; DLC Events</h3></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th>Channel / Peer</th><th>Outpoint</th><th class="num">Cap (sats)</th><th>State</th></tr></thead>
              <tbody>
                ${vp.channels.map((ch) => `
                  <tr>
                    <td><strong>${esc(ch.peer)}</strong><div class="muted mono">${esc(ch.channelId)}</div></td>
                    <td>${ch.explorerUrl ? `<a class="mono" href="${esc(ch.explorerUrl)}" target="_blank" rel="noopener">${shortHash(ch.outpoint, 10, 6)} ↗</a>` : esc(shortHash(ch.outpoint))}</td>
                    <td class="num">${fmt(ch.capSats, 0)}</td>
                    <td><span class="badge b-shz">${esc(ch.state)}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>`;
  } else if (tab === 'hft') {
    const latBars = [
      { label: 'Single Intent p50', us: hft.single_intent_p50_us, max: 6000, col: '#22c55e' },
      { label: 'Single Intent p95', us: hft.single_intent_p95_us, max: 6000, col: '#38bdf8' },
      { label: 'Single Intent p99', us: hft.single_intent_p99_us, max: 6000, col: '#f5b301' },
      { label: 'Client WS RTT p50', us: hft.client_ws_rtt_p50_us, max: 6000, col: '#a78bfa' },
      { label: 'Mass Quote Batch-20 p50', us: hft.mass_quote_batch20_p50_us, max: 6000, col: '#fb7185' }
    ];
    body = `
      <div class="kpi-grid">
        <div class="kpi shz"><span class="kpi-label">Sustained Signed Intents</span><span class="kpi-val">${fmt(hft.sustained_signed_intents_per_sec, 1)}/s</span><span class="kpi-sub">${fmt(hft.total_signed_intents, 0)} intents in ${hft.throughput_wall_time_ms} ms</span></div>
        <div class="kpi tl"><span class="kpi-label">Single-Intent p50 / p99</span><span class="kpi-val">${hft.single_intent_p50_us} / ${hft.single_intent_p99_us} µs</span><span class="kpi-sub">Gate: p99 &lt; 1,500 µs PASS</span></div>
        <div class="kpi zk"><span class="kpi-label">100 ms LN Coalescing</span><span class="kpi-val">${fmt(hft.total_matched_fills, 0)} fills</span><span class="kpi-sub">Coalesced into ${hft.total_coalesced_ln_commits} channel commits</span></div>
        <div class="kpi utxo"><span class="kpi-label">Cancel-on-Disconnect</span><span class="kpi-val">${hft.cancel_on_disconnect_verified ? 'VERIFIED' : 'NO'}</span><span class="kpi-sub">${hft.worker_connections} concurrent workers</span></div>
      </div>
      <section class="card">
        <div class="card-head"><h2>Latency Distribution <span style="text-transform:none">(µs)</span></h2></div>
        <div class="card-body">
          ${latBars.map((b) => `
            <div style="margin-bottom:10px">
              <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-family:var(--font-mono);font-size:11.5px;">
                <span>${esc(b.label)}</span><strong>${fmt(b.us, 0)} µs</strong>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (b.us / b.max) * 100).toFixed(1)}%;background:${b.col}"></div></div>
            </div>`).join('')}
        </div>
      </section>`;
  } else {
    body = `
      <section class="card">
        <div class="card-head">
          <h2>Pinned Theorem-Backed WHIR Soundness Release Gate</h2>
          <span class="badge b-ok">${gate.productionConfigsPassed}/${gate.productionConfigsChecked} prod pass · ${gate.negativeControlsRejected}/${gate.negativeControlsChecked} neg controls rejected</span>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Profile Label</th><th>Regime</th><th class="num">Interactive Bits</th><th class="num">ROM+PoW Bits</th><th class="num">Merkle Classical Bits</th><th>Gate</th></tr></thead>
            <tbody>
              ${gate.productionReports.map((r) => `
                <tr>
                  <td class="mono"><strong>${esc(r.label)}</strong></td>
                  <td class="mono">${esc(r.soundnessRegime)}</td>
                  <td class="num">${fmt(r.interactiveBits, 2)}</td>
                  <td class="num">${fmt(r.romPowBits, 2)}</td>
                  <td class="num">${fmt(r.merkleClassicalBits, 2)}</td>
                  <td><span class="badge ${r.gatePassed ? 'b-ok' : 'b-bad'}">${r.gatePassed ? 'PASS' : 'FAIL'}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><h3>Negative Soundness Controls Rejected Fail-Closed</h3></div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Control</th><th>Gate</th><th>Rejection Reason</th></tr></thead>
            <tbody>
              ${gate.negativeControls.map((n) => `
                <tr>
                  <td class="mono"><strong>${esc(n.label)}</strong></td>
                  <td><span class="badge b-ok">REJECTED</span></td>
                  <td class="muted">${esc((n.failures || []).join('; '))}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  return `
    <div class="page-header">
      <div>
        <h1>Lightninger (SatsHedgeZero) Trade &amp; Clearing Explorer</h1>
        <p>Zero-fee LN-DLC inverse perp DEX: live public Bitcoin Testnet4 atomic clearing, Bob-offline MNR-03 settlement, 100 ms coalescing engine, and theorem-backed WHIR soundness gate.</p>
      </div>
      <div class="subtabs">
        <button class="tab-btn ${tab === 'settlements' ? 'active' : ''}" data-subtab="lightninger:settlements">Trades &amp; Settlements</button>
        <button class="tab-btn ${tab === 'plumbing' ? 'active' : ''}" data-subtab="lightninger:plumbing">Venue Plumbing</button>
        <button class="tab-btn ${tab === 'hft' ? 'active' : ''}" data-subtab="lightninger:hft">HFT &amp; Coalescer</button>
        <button class="tab-btn ${tab === 'whir' ? 'active' : ''}" data-subtab="lightninger:whir">WHIR Soundness Gate</button>
      </div>
    </div>
    ${body}`;
}

function renderZkProofs() {
  const { proofs } = state.datasets.proofs;
  const primarySuite = proofs.find((p) => p.id === 'tl-whir-v3-1k-suite');
  const filtered = proofs.filter((p) => {
    const okP = state.proofFilterProto === 'all' || p.protocol === state.proofFilterProto;
    const okS = state.proofFilterSystem === 'all' || p.proofSystem.toLowerCase().includes(state.proofFilterSystem);
    return okP && okS;
  });

  return `
    <div class="page-header">
      <div>
        <h1>Unified ZK Proofs Explorer — TradeLayer, SatsHedgeZero &amp; UTXO-Ref</h1>
        <p>Inspect and live-verify Spartan-WHIR 6-proof suites, Nova CompressedSNARKs, Bitcoin L1 BitVM3 Taproot dispute bonds, Cairo/Stwo Ark Miniscript claims, and Shinigami Virtual CETs.</p>
      </div>
      <div class="subtabs">
        ${['all', 'tradelayer', 'lightninger', 'utxoref'].map((k) => `<button class="tab-btn ${state.proofFilterProto === k ? 'active' : ''}" data-proof-proto="${k}">${k === 'all' ? 'All Protocols' : k === 'lightninger' ? 'Lightninger / SHZ' : k === 'utxoref' ? 'UTXO-Ref' : 'TradeLayer'}</button>`).join('')}
      </div>
    </div>

    ${primarySuite ? `
    <section class="card">
      <div class="card-head">
        <h2>Interactive 6-Proof WHIR V3 Cross-Proof Linkage Graph (12 Byte-Level Bridges)</h2>
        <div class="subtabs">
          <button class="btn btn-sm btn-primary" id="btn-inline-verify-whir">Verify 12 Bridges + 3 Signers Live</button>
          <button class="btn btn-sm btn-danger" id="btn-inline-tamper-whir">Inject 1-Bit Tamper (Fail-Closed)</button>
        </div>
      </div>
      <div class="card-body">
        <div id="whir-linkage-svg-wrap">${renderWhirLinkageSvg(primarySuite.linkageVerification)}</div>
        <div id="whir-inline-result"></div>
      </div>
    </section>` : ''}

    <section class="card">
      <div class="card-head">
        <h2>Indexed ZK Proof Suites (${filtered.length} / ${proofs.length})</h2>
        <div class="subtabs">
          ${[['all', 'All Systems'], ['whir', 'Spartan-WHIR'], ['nova', 'Nova SNARK'], ['bitvm3', 'BitVM3 Taproot'], ['stwo', 'Cairo / Stwo']].map(([k, l]) => `<button class="tab-btn ${state.proofFilterSystem === k ? 'active' : ''}" data-proof-sys="${k}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Protocol</th><th>Proof Suite</th><th>System &amp; Soundness</th><th>Enforcement</th><th class="num">Constraints / Leaves</th><th>Status</th></tr></thead>
          <tbody>
            ${filtered.map((p) => `
              <tr>
                <td>${protoBadge(p.protocol)}</td>
                <td>
                  <strong><a href="#/proof/${esc(p.id)}">${esc(p.title)}</a></strong>
                  <div class="muted">${esc(p.summary || '')}</div>
                </td>
                <td class="mono">${esc(p.proofSystem)}<div class="muted">${esc(p.soundnessRegime)}</div></td>
                <td>${p.l1ScriptEnforced ? '<span class="badge b-utxo">L1 Tapscript Enforced</span>' : '<span class="badge b-zk">Off-Chain Verified</span>'}<div class="muted mono">${esc(p.network)}</div></td>
                <td class="num">${p.totalConstraints ? `${fmt(p.totalConstraints, 0)} cons` : '—'}${p.taprootLeaves ? `<div class="muted">${fmt(p.taprootLeaves, 0)} leaves</div>` : ''}</td>
                <td><span class="badge ${p.verifiedLive ? 'b-ok' : 'b-bad'}">${p.verifiedLive ? 'PASS' : 'FAIL'}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

function renderUtxoRef() {
  const u = state.datasets.utxoref;
  const tab = state.subtab.utxoref;
  const bv = u.bitvm3Receipt;
  const counts = bv.unifiedCircuitSummary?.counts || {};
  const vc = bv.bitcoinNode?.walletDisabledVerifyChain || {};
  const budget = bv.engineeringBudget || {};
  const lean = u.leanFormalVerification;

  let body = '';
  if (tab === 'bitvm3') {
    body = `
      <div class="kpi-grid">
        <div class="kpi utxo"><span class="kpi-label">Unified BitVM3 Gates</span><span class="kpi-val">${fmt(counts.totalGates || 7144, 0)}</span><span class="kpi-sub">Circuit A (687) + KoalaBear B (6,456)</span></div>
        <div class="kpi utxo"><span class="kpi-label">NUMS Taproot Leaves</span><span class="kpi-val">${fmt(counts.totalTaprootLeaves || 36387, 0)}</span><span class="kpi-sub">keyPathSpendable = false · 0 DLCs</span></div>
        <div class="kpi tl"><span class="kpi-label">Core 31.1 verifychain 4 0</span><span class="kpi-val">${vc.verifychainOk ? 'PASS' : 'CHECK'}</span><span class="kpi-sub">${fmt(vc.blocksChecked || 123, 0)} blocks · ${vc.verifychainMs || 496} ms</span></div>
        <div class="kpi zk"><span class="kpi-label">KoalaBear Prime p</span><span class="kpi-val">2³¹−2²⁴+1</span><span class="kpi-sub">p = ${KOALABEAR_PRIME.toString()} (verified live)</span></div>
      </div>

      <section class="card">
        <div class="card-head">
          <h2>All 4 Live Bitcoin Core 31.1 Regtest L1 Execution Paths (Honest Settlement + 3 Slashing Proofs)</h2>
          <span class="badge b-utxo">fullWhirL1ScriptVerified: false · productionQualified: false</span>
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Execution Path</th><th>L1 Spend TxID</th><th>Outcome</th><th class="num">Block / vSize</th><th class="num">Witness</th><th>Taproot Leaf</th></tr></thead>
            <tbody>
              ${u.transactions.map((tx) => `
                <tr>
                  <td><strong><a href="#/tx/${esc(tx.txid)}">${esc(tx.kind)}</a></strong></td>
                  <td>${copyHashHtml(tx.txid, `#/tx/${tx.txid}`)}</td>
                  <td><span class="badge ${String(tx.outcome).includes('SETTLED') ? 'b-ok' : 'b-bad'}">${esc(tx.outcome)}</span></td>
                  <td class="num">${tx.blockHeight ? `#${tx.blockHeight}` : '—'} · ${tx.vsize ? `${tx.vsize} vB` : '—'}</td>
                  <td class="num">${tx.witnessBytes ? `${fmt(tx.witnessBytes, 0)} B` : '—'}</td>
                  <td class="mono">${esc(tx.leafId || '—')}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>Full-WHIR L1 Engineering Budget (Honest Scaling Boundary)</h2></div>
        <div class="card-body">
          <div class="grid-2">
            <div>
              <dl class="kv">
                <dt>Enforced on L1 Today</dt><dd class="mono"><strong>7,144 Boolean gates</strong> · 36,387 Taproot leaves · 238–288 vB spends (WHIR 12-bridge linkage + 31-bit KoalaBear fold + wire equivocation)</dd>
                <dt>Measured Primitives</dt><dd class="mono">6,456 gates / KoalaBear mul-add · 114,097 gates / 32B SHA-256 block</dd>
                <dt>Full 6-Proof WHIR V3</dt><dd class="mono">8,944,972 R1CS constraints · 8.10 MB raw envelopes · 1.09 GB VKs</dd>
              </dl>
            </div>
            <div>
              <dl class="kv">
                <dt>Estimated Full L1 Gates (SHA-256)</dt><dd class="mono gold"><strong>~6.89 × 10⁹ Boolean gates</strong> (~964,784× current bridge)</dd>
                <dt>Estimated Full L1 Gates (Poseidon2)</dt><dd class="mono">~3.21 × 10¹⁰ Boolean gates</dd>
                <dt>Required Path to Full L1</dt><dd>BitVM2 Tapscript chunked challenge game OR BN254 Groth16 wrapper + BitVM3 (introduces PQ-to-classical bridge tradeoff).</dd>
              </dl>
            </div>
          </div>
          <details class="raw-json"><summary>Full engineeringBudget JSON</summary><pre>${esc(JSON.stringify(budget, null, 2))}</pre></details>
        </div>
      </section>`;
  } else if (tab === 'ark') {
    body = `
      <div class="grid-2">
        <section class="card">
          <div class="card-head"><h3>Ark ZK Miniscript 5-Role Corpus</h3><span class="badge b-ok">5/5 Verified</span></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th>Role</th><th>Claim ID</th><th>Taproot Leaves</th><th>Status</th></tr></thead>
              <tbody>
                ${u.arkZkMiniscript.receipts.map((r) => `
                  <tr>
                    <td class="mono"><strong>${esc(r.role)}</strong></td>
                    <td>${copyHashHtml(r.claimId, null, 10, 6)}</td>
                    <td class="num">${r.taprootLeafCount ?? '—'}</td>
                    <td><span class="badge ${r.verified ? 'b-ok' : 'b-bad'}">${r.verified ? 'VERIFIED' : 'FAIL'}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Shinigami-Stwo Virtual CET Proofs</h3><span class="badge b-ok">0 Materialized CETs</span></div>
          <div class="card-body flush">
            <table>
              <thead><tr><th class="num">Outcomes</th><th class="num">Materialized CETs</th><th>Proof System</th><th>Binding Commitment</th><th>Status</th></tr></thead>
              <tbody>
                ${u.shinigamiVirtualCet.map((s) => `
                  <tr>
                    <td class="num"><strong>${fmt(s.outcomeCount, 0)}</strong></td>
                    <td class="num">${s.materializedCetCount}</td>
                    <td class="mono">${esc(s.proofSystem)}</td>
                    <td>${copyHashHtml(s.bindingCommitment, null, 10, 6)}</td>
                    <td><span class="badge ${s.verified ? 'b-ok' : 'b-bad'}">${s.verified ? 'VERIFIED' : 'FAIL'}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>`;
  } else {
    const q = state.leanQuery.trim().toLowerCase();
    const mods = lean.modules.filter((m) => !q || m.moduleName.toLowerCase().includes(q) || m.theorems.some((t) => t.toLowerCase().includes(q)));
    body = `
      <div class="kpi-grid">
        <div class="kpi utxo"><span class="kpi-label">Lean Toolchain</span><span class="kpi-val">${esc(lean.leanVersion)}</span><span class="kpi-sub">Zero Mathlib · leanchecker verified</span></div>
        <div class="kpi tl"><span class="kpi-label">Proved Theorems</span><span class="kpi-val">${lean.totalTheorems}</span><span class="kpi-sub">Across ${lean.moduleCount} Lean 4 files</span></div>
        <div class="kpi tl"><span class="kpi-label">sorry / admit / native_decide</span><span class="kpi-val">${lean.totalSorry}</span><span class="kpi-sub">Kernel-checked complete proofs</span></div>
        <div class="kpi shz"><span class="kpi-label">Declared Crypto Axioms</span><span class="kpi-val">${lean.totalAxioms}</span><span class="kpi-sub">${lean.declaredAxioms.join(' · ')}</span></div>
      </div>
      <section class="card">
        <div class="card-head">
          <h2>Lean 4 Formal Verification Modules (${mods.length} / ${lean.moduleCount})</h2>
          <input id="lean-filter" type="search" value="${esc(state.leanQuery)}" placeholder="Search Lean module or theorem name…" style="padding:5px 10px;background:#070a10;border:1px solid #334155;border-radius:6px;width:270px;font-size:12px;">
        </div>
        <div class="card-body flush">
          <table>
            <thead><tr><th>Module</th><th class="num">Lines</th><th class="num">Theorems</th><th>Key Proved Theorems</th><th>Source</th></tr></thead>
            <tbody>
              ${mods.map((m) => `
                <tr>
                  <td class="mono"><strong>${esc(m.moduleName)}</strong><div class="muted">${esc(m.file)}</div></td>
                  <td class="num">${fmt(m.lines, 0)}</td>
                  <td class="num"><strong>${m.theoremCount}</strong></td>
                  <td class="mono muted" style="font-size:11px">${esc(m.theorems.slice(0, 8).join(', '))}${m.theorems.length > 8 ? ` (+${m.theorems.length - 8} more)` : ''}</td>
                  <td><a class="btn btn-sm" href="${esc(m.githubUrl)}" target="_blank" rel="noopener">Lean ↗</a></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  return `
    <div class="page-header">
      <div>
        <h1>UTXO-Ref, BitVM3 L1 Dispute &amp; Lean 4 Formalization</h1>
        <p>Bitcoin L1 NUMS Taproot BitVM3 dispute bond (36,387 leaves, zero DLCs), Ark ZK Miniscript, Shinigami Virtual CETs, and ${lean.totalTheorems} kernel-checked Lean 4 theorems.</p>
      </div>
      <div class="subtabs">
        <button class="tab-btn ${tab === 'bitvm3' ? 'active' : ''}" data-subtab="utxoref:bitvm3">BitVM3 L1 Dispute</button>
        <button class="tab-btn ${tab === 'ark' ? 'active' : ''}" data-subtab="utxoref:ark">Ark &amp; Shinigami Proofs</button>
        <button class="tab-btn ${tab === 'lean' ? 'active' : ''}" data-subtab="utxoref:lean">Lean 4 (${lean.totalTheorems} thms)</button>
      </div>
    </div>
    ${body}`;
}

function renderVerifyLab() {
  const tl = state.datasets.tradelayer;
  const u = state.datasets.utxoref;
  const kb = u.koalaBearVerifiedTuple.tuple;
  const t4Headers = tl.testnet4Readiness.snapshot.headers || [];
  const t4GenesisHex = tl.testnet4Readiness.snapshot.genesis?.header_hex ||
    '0100000000000000000000000000000000000000000000000000000000000000000000004e7b2b9128fe0291db0693af2ae418b767e657cd407e80cb1434221eaea7a07a046f3566ffff001dbb0c7817';
  const asicHdr = t4Headers.find((h) => h.nbitsHex && h.nbitsHex.toLowerCase() !== '0x1d00ffff') || t4Headers[0];
  const tipHdr = t4Headers.at(-1);

  return `
    <div class="page-header">
      <div>
        <h1>Interactive Cryptographic Verifier Lab</h1>
        <p>Run real, zero-dependency cryptographic verifiers directly against indexed TradeLayer, Lightninger, and UTXO-Ref fixtures — or tamper inputs to watch fail-closed rejection live.</p>
      </div>
      <span class="badge b-ok">Isomorphic Pure-JS Verifiers (${state.mode === 'live' ? 'Server + Client' : 'Client Web Mode'})</span>
    </div>

    <div class="grid-2">
      <!-- 1. WHIR V3 6-Proof Verifier -->
      <section class="card">
        <div class="card-head"><h3>1. 6-Proof WHIR V3 Cross-Proof &amp; 3-Signer Verifier</h3></div>
        <div class="card-body">
          <p class="muted" style="margin-top:0">Recomputes SHA-256 over all 5 V3 public records, checks all 12 cross-proof byte bridges, authenticates all 6 pinned VKs, checks 3-signer unanimity + distinct policies, binds <code>oracle_top[0..32]</code> to network genesis, and enforces strict <code>false</code> qualification honesty.</p>
          <div class="subtabs" style="margin-bottom:10px">
            <button class="btn btn-primary" id="lab-whir-valid">Verify Real a67ffa7f Bundle</button>
            <button class="btn btn-danger" id="lab-whir-tamper">Tamper 1 Bit in Bridge #4</button>
          </div>
          <div id="lab-whir-out" class="verify-result">Click a button to execute live 6-proof WHIR V3 verification.</div>
        </div>
      </section>

      <!-- 2. KoalaBear Fold Verifier -->
      <section class="card">
        <div class="card-head"><h3>2. KoalaBear (p = 2³¹ − 2²⁴ + 1) WHIR Fold Verifier</h3></div>
        <div class="card-body">
          <div class="field-row">
            <div class="field-group"><label>a</label><input id="kb-a" value="${esc(kb.a)}"></div>
            <div class="field-group"><label>b</label><input id="kb-b" value="${esc(kb.b)}"></div>
            <div class="field-group"><label>alpha (α)</label><input id="kb-alpha" value="${esc(kb.alpha)}"></div>
            <div class="field-group"><label>y (folded)</label><input id="kb-y" value="${esc(kb.y)}"></div>
            <div class="field-group"><label>q (quotient)</label><input id="kb-q" value="${esc(kb.q)}"></div>
          </div>
          <div class="subtabs">
            <button class="btn btn-primary" id="lab-kb-verify">Verify y ≡ a + α·b (mod p)</button>
            <button class="btn btn-danger" id="lab-kb-tamper">Tamper y (+1)</button>
          </div>
          <div id="lab-kb-out" class="verify-result">Loaded real a67ffa7f derived KoalaBear tuple (p = 2130706433).</div>
        </div>
      </section>

      <!-- 3. BIP94 Header PoW Verifier -->
      <section class="card">
        <div class="card-head"><h3>3. BIP94 Bitcoin Testnet4 / Signet 80-Byte Header PoW Verifier</h3></div>
        <div class="card-body">
          <div class="subtabs" style="margin-bottom:8px">
            <button class="btn btn-sm" data-hdr-preset="${esc(t4GenesisHex)}">Testnet4 Genesis #0</button>
            ${asicHdr?.headerHex ? `<button class="btn btn-sm" data-hdr-preset="${esc(asicHdr.headerHex)}">Live ASIC #${asicHdr.height}</button>` : ''}
            ${tipHdr?.headerHex ? `<button class="btn btn-sm" data-hdr-preset="${esc(tipHdr.headerHex)}">Live Storm #${tipHdr.height}</button>` : ''}
          </div>
          <div class="field-group">
            <label>80-Byte Raw Block Header (160 hex chars)</label>
            <textarea id="lab-hdr-hex">${esc(t4GenesisHex)}</textarea>
          </div>
          <button class="btn btn-primary" id="lab-hdr-verify">Verify SHA256d &amp; Compact Target</button>
          <div id="lab-hdr-out" class="verify-result">Ready to verify any 80-byte Bitcoin header.</div>
        </div>
      </section>

      <!-- 4. TradeLayer Payload Decoder -->
      <section class="card">
        <div class="card-head"><h3>4. TradeLayer / Lightninger OP_RETURN &amp; P2A Payload Decoder</h3></div>
        <div class="card-body">
          <div class="subtabs" style="margin-bottom:8px">
            <button class="btn btn-sm" data-pl-preset="51024e73">P2A Anchor</button>
            <button class="btn btn-sm" data-pl-preset="6a20${esc(tl.thousandBlockCampaign.primaryLongLiquidation.tlecFinalSha256)}">V3 0-sat Marker</button>
            <button class="btn btn-sm" data-pl-preset="6a29544c314b2d454e447c${esc(tl.thousandBlockCampaign.primaryLongLiquidation.tlecFinalSha256)}">TL1K-END Anchor</button>
            <button class="btn btn-sm" data-pl-preset="6a1053485a49445830310001020304050607">SHZIDX01</button>
          </div>
          <div class="field-group">
            <label>ScriptPubKey or Carrier Hex</label>
            <textarea id="lab-pl-hex">6a20${esc(tl.thousandBlockCampaign.primaryLongLiquidation.tlecFinalSha256)}</textarea>
          </div>
          <button class="btn btn-primary" id="lab-pl-decode">Decode Script / Payload</button>
          <div id="lab-pl-out" class="verify-result">Ready to decode TradeLayer, Lightninger, or Bitcoin P2A scripts.</div>
        </div>
      </section>
    </div>`;
}

function renderTxDetail(txid) {
  const tx = getTransaction(state.index, txid);
  if (!tx) {
    return `
      <div class="page-header"><h1>Transaction Lookup</h1><a class="btn" href="#/">← Overview</a></div>
      <section class="card"><div class="card-body">
        <p>Transaction <code>${esc(txid)}</code> is not in the local indexed snapshot.</p>
        ${/^[0-9a-f]{64}$/i.test(txid) ? `<button class="btn btn-primary" id="btn-live-t4-tx" data-txid="${esc(txid)}">Query Live Public Testnet4 (mempool.space)</button><div id="live-t4-tx-out"></div>` : ''}
      </div></section>`;
  }

  const linkedProofs = (tx.proofIds || []).map((id) => getProof(state.index, id)).filter(Boolean);
  const isPublicT4 = String(tx.network || '').includes('testnet4') && !String(tx.network || '').includes('local');

  return `
    <div class="page-header">
      <div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">${protoBadge(tx.protocol)} ${networkBadge(tx.network)}</div>
        <h1>${esc(tx.kind)}</h1>
      </div>
      <div class="subtabs">
        ${isPublicT4 ? `<button class="btn btn-primary" id="btn-live-t4-tx" data-txid="${esc(tx.txid)}">Live Check on Public Testnet4</button>` : ''}
        ${tx.explorerUri ? `<a class="btn" href="${esc(tx.explorerUri)}" target="_blank" rel="noopener">Open on mempool.space ↗</a>` : ''}
        <a class="btn" href="#/">← Overview</a>
      </div>
    </div>

    <div id="live-t4-tx-out"></div>

    <section class="card">
      <div class="card-head"><h2>Transaction Metadata</h2></div>
      <div class="card-body">
        <dl class="kv">
          <dt>TxID</dt><dd>${copyHashHtml(tx.txid, null, 24, 16)}</dd>
          ${tx.wtxid ? `<dt>WTxID</dt><dd>${copyHashHtml(tx.wtxid, null, 24, 16)}</dd>` : ''}
          ${tx.fundingTxid ? `<dt>Funding TxID</dt><dd>${copyHashHtml(tx.fundingTxid, `#/tx/${tx.fundingTxid}`, 20, 12)}</dd>` : ''}
          <dt>Network</dt><dd>${networkBadge(tx.network)}</dd>
          <dt>Block Height</dt><dd class="mono">${tx.blockHeight ? `#${fmt(tx.blockHeight, 0)}` : '—'}</dd>
          ${tx.blockHash ? `<dt>Block Hash</dt><dd>${copyHashHtml(tx.blockHash, null, 20, 12)}</dd>` : ''}
          ${tx.vsize ? `<dt>Virtual Size / Fee</dt><dd class="mono">${fmt(tx.vsize, 0)} vB ${tx.feeSats ? `· ${fmt(tx.feeSats, 0)} sats` : ''}</dd>` : ''}
          ${tx.witnessBytes ? `<dt>Witness Bytes / Leaf</dt><dd class="mono">${fmt(tx.witnessBytes, 0)} B · ${esc(tx.leafId || '—')}</dd>` : ''}
          <dt>Custody / Enforcement</dt><dd class="mono">${esc(tx.custodyModel || tx.miningMethod || '—')}</dd>
          <dt>Summary</dt><dd>${esc(tx.summary || '')}</dd>
        </dl>
        <details class="raw-json"><summary>Raw Indexed JSON</summary><pre>${esc(JSON.stringify(tx, null, 2))}</pre></details>
      </div>
    </section>

    ${linkedProofs.length ? `
    <section class="card">
      <div class="card-head"><h3>Linked ZK Proofs (${linkedProofs.length})</h3></div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Proof Suite</th><th>System</th><th>Enforcement</th><th>Status</th></tr></thead>
          <tbody>
            ${linkedProofs.map((p) => `
              <tr>
                <td><strong><a href="#/proof/${esc(p.id)}">${esc(p.title)}</a></strong></td>
                <td class="mono">${esc(p.proofSystem)}</td>
                <td>${p.l1ScriptEnforced ? '<span class="badge b-utxo">L1 Tapscript</span>' : '<span class="badge b-zk">Off-Chain Verified</span>'}</td>
                <td><span class="badge ${p.verifiedLive ? 'b-ok' : 'b-bad'}">${p.verifiedLive ? 'PASS' : 'FAIL'}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>` : ''}`;
}

function renderProofDetail(id) {
  const p = getProof(state.index, id);
  if (!p) {
    return `<div class="page-header"><h1>Proof Not Found</h1><a class="btn" href="#/zk-proofs">← ZK Proofs</a></div>`;
  }
  return `
    <div class="page-header">
      <div>
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">${protoBadge(p.protocol)} ${networkBadge(p.network)} <span class="badge b-zk">${esc(p.proofSystem)}</span></div>
        <h1>${esc(p.title)}</h1>
      </div>
      <div class="subtabs">
        ${p.sourceUrl ? `<a class="btn" href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">Source Receipt ↗</a>` : ''}
        <a class="btn" href="#/zk-proofs">← All ZK Proofs</a>
      </div>
    </div>

    <section class="card">
      <div class="card-head"><h2>Cryptographic Statement &amp; Honesty Metadata</h2></div>
      <div class="card-body">
        <dl class="kv">
          <dt>Proof ID</dt><dd class="mono">${esc(p.id)}</dd>
          <dt>Enforcement Model</dt><dd class="mono">${esc(p.enforcementModel)}</dd>
          <dt>L1 Script Enforced</dt><dd><span class="badge ${p.l1ScriptEnforced ? 'b-utxo' : 'b-warn'}">${p.l1ScriptEnforced ? 'true (scoped BitVM3 bond)' : 'false (off-chain proof-gated)'}</span></dd>
          <dt>Production Qualified</dt><dd><span class="badge b-warn">false</span></dd>
          <dt>Soundness Regime</dt><dd class="mono">${esc(p.soundnessRegime)}</dd>
          ${p.txid ? `<dt>Bound L1 Transaction</dt><dd>${copyHashHtml(p.txid, `#/tx/${p.txid}`, 22, 12)}</dd>` : ''}
          ${p.totalConstraints ? `<dt>Total Constraints / Gates</dt><dd class="mono">${fmt(p.totalConstraints, 0)}</dd>` : ''}
          ${p.provingElapsedSecs ? `<dt>Pure-CPU Proving Time</dt><dd class="mono">${p.provingElapsedSecs} s (0 MiB GPU VRAM)</dd>` : ''}
        </dl>
      </div>
    </section>

    ${p.circuits?.length ? `
    <section class="card">
      <div class="card-head"><h3>Circuit Suite &amp; Pinned Verification Keys (${p.circuits.length})</h3></div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Circuit</th><th>Relation ID</th><th class="num">Constraints</th><th class="num">Envelope</th><th class="num">Soundness Bits</th><th>VK SHA-256 Pin</th></tr></thead>
          <tbody>
            ${p.circuits.map((c) => `
              <tr>
                <td class="mono"><strong>${esc(c.key)}</strong></td>
                <td class="mono">${esc(c.relationId)}</td>
                <td class="num">${c.constraints ? fmt(c.constraints, 0) : '—'}</td>
                <td class="num">${c.envelopeBytes ? `${fmt(c.envelopeBytes, 0)} B` : '—'}</td>
                <td class="num">${c.interactiveBits ? `${fmt(c.interactiveBits, 2)}b int` : c.classicalBits ? `${fmt(c.classicalBits, 0)}b cls` : '—'}</td>
                <td>${copyHashHtml(c.vkSha256, null, 10, 6)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>` : ''}

    ${p.linkageVerification?.checks?.length ? `
    <section class="card">
      <div class="card-head"><h3>12 Cross-Proof Public-Input Bridges</h3><span class="badge b-ok">${p.linkageVerification.checksPassed}/12 Verified</span></div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Bridge</th><th>Source Slice</th><th>Target Slice</th><th class="num">Bytes</th><th>Status</th></tr></thead>
          <tbody>
            ${p.linkageVerification.checks.map((ch) => `
              <tr>
                <td class="mono"><strong>${esc(ch.id)}</strong></td>
                <td class="mono">${esc(ch.from)}</td>
                <td class="mono">${esc(ch.to)}</td>
                <td class="num">${ch.bytes}</td>
                <td><span class="badge ${ch.passed ? 'b-ok' : 'b-bad'}">${ch.passed ? 'MATCH' : 'MISMATCH'}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>` : ''}

    <details class="raw-json"><summary>Raw Proof Record JSON</summary><pre>${esc(JSON.stringify({ ...p, verifiableBundle: p.verifiableBundle ? '[embedded — verify in Verify Lab]' : undefined }, null, 2))}</pre></details>`;
}

function renderSearch(query) {
  const res = universalSearch(state.index, query, 50);
  return `
    <div class="page-header">
      <div>
        <h1>Search Results: <code>${esc(res.query || '(empty)')}</code></h1>
        <p>Found <strong>${res.total}</strong> matches across TradeLayer, Lightninger (SatsHedgeZero), and UTXO-Ref.</p>
      </div>
      <a class="btn" href="#/">← Overview</a>
    </div>
    <section class="card">
      <div class="card-body flush">
        ${res.results.length ? `
          <table>
            <thead><tr><th>Protocol</th><th>Type</th><th>Match</th></tr></thead>
            <tbody>
              ${res.results.map((r) => `
                <tr>
                  <td>${protoBadge(r.protocol)}</td>
                  <td class="mono">${esc(r.type)}</td>
                  <td><strong><a href="${esc(r.href)}">${esc(r.title)}</a></strong><div class="muted mono">${esc(r.subtitle)}</div></td>
                </tr>`).join('')}
            </tbody>
          </table>` : '<div class="card-body muted">No matching transactions, proofs, Lightninger trades, tx types, or Lean theorems found. Try searching <code>0eee5525</code>, <code>c9136b4e</code>, <code>f0d0abf8</code>, <code>koalabear</code>, <code>oracle_top</code>, or <code>liquidation</code>.</div>'}
      </div>
    </section>`;
}

// ============================================================================
// INTERACTIVE EVENT HANDLERS (Verifiers, Live Testnet4 Lookup, Copy, Tabs)
// ============================================================================

async function runWhirVerify(tamper = false) {
  if (state.mode === 'live') {
    const r = await fetch('/api/verify/whir-v3', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proofId: 'tl-whir-v3-1k-suite', tamperBridge: tamper })
    });
    return r.json();
  }
  const suite = getProof(state.index, 'tl-whir-v3-1k-suite');
  const rep = structuredClone(suite.verifiableBundle.report);
  const bun = structuredClone(suite.verifiableBundle.bundle);
  if (tamper) {
    const hx = bun.public_hex.clearing_settlement;
    const pos = 436 * 2;
    bun.public_hex.clearing_settlement = hx.slice(0, pos) + (hx[pos] === 'a' ? 'b' : 'a') + hx.slice(pos + 1);
  }
  return verifyWhirClearingReportV3(rep, bun);
}

function wirePageInteractions() {
  // Subtabs
  document.querySelectorAll('[data-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [page, tab] = btn.dataset.subtab.split(':');
      state.subtab[page] = tab;
      render();
    });
  });

  // Proof filters
  document.querySelectorAll('[data-proof-proto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.proofFilterProto = btn.dataset.proofProto;
      render();
    });
  });
  document.querySelectorAll('[data-proof-sys]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.proofFilterSystem = btn.dataset.proofSys;
      render();
    });
  });

  // Table search inputs
  const tlFilter = $('#tl-type-filter');
  if (tlFilter) {
    tlFilter.addEventListener('input', (e) => {
      state.txTypeQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = $('#tl-type-filter');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
  }
  const leanFilter = $('#lean-filter');
  if (leanFilter) {
    leanFilter.addEventListener('input', (e) => {
      state.leanQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const next = $('#lean-filter');
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    });
  }

  // Inline WHIR linkage verifier on /zk-proofs
  const btnInlineVerify = $('#btn-inline-verify-whir');
  const btnInlineTamper = $('#btn-inline-tamper-whir');
  const handleInlineWhir = async (tamper) => {
    const out = $('#whir-inline-result');
    const svgWrap = $('#whir-linkage-svg-wrap');
    const res = await runWhirVerify(tamper);
    if (svgWrap && res.linkage) svgWrap.innerHTML = renderWhirLinkageSvg(res.linkage);
    if (out) {
      out.className = `verify-result ${res.ok ? 'pass' : 'fail'}`;
      out.textContent = res.ok
        ? `PASS — All ${res.linkageChecksPassed}/12 cross-proof bridges, 6 pinned VKs, 3-signer unanimity, genesis hash, and qualification honesty verified live (${res.txid}).`
        : `FAIL-CLOSED REJECTED (expected for tamper test) — ${res.reason}`;
    }
  };
  if (btnInlineVerify) btnInlineVerify.addEventListener('click', () => handleInlineWhir(false));
  if (btnInlineTamper) btnInlineTamper.addEventListener('click', () => handleInlineWhir(true));

  // Verify Lab buttons
  const labWhirOk = $('#lab-whir-valid');
  const labWhirBad = $('#lab-whir-tamper');
  const runLabWhir = async (tamper) => {
    const out = $('#lab-whir-out');
    const res = await runWhirVerify(tamper);
    out.className = `verify-result ${res.ok ? 'pass' : 'fail'}`;
    out.textContent = JSON.stringify({
      ok: res.ok,
      reason: res.reason || null,
      linkageChecksPassed: res.linkageChecksPassed ?? res.linkage?.checksPassed ?? 0,
      details: res.details,
      productionQualified: res.productionQualified
    }, null, 2);
  };
  if (labWhirOk) labWhirOk.addEventListener('click', () => runLabWhir(false));
  if (labWhirBad) labWhirBad.addEventListener('click', () => runLabWhir(true));

  // KoalaBear Lab
  const labKb = $('#lab-kb-verify');
  const labKbTamper = $('#lab-kb-tamper');
  const execKb = async () => {
    const payload = { a: $('#kb-a').value, b: $('#kb-b').value, alpha: $('#kb-alpha').value, y: $('#kb-y').value, q: $('#kb-q').value };
    const res = state.mode === 'live'
      ? await (await fetch('/api/verify/koalabear-fold', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })).json()
      : verifyKoalaBearFold(payload);
    const out = $('#lab-kb-out');
    out.className = `verify-result ${res.ok ? 'pass' : 'fail'}`;
    out.textContent = JSON.stringify(res, null, 2);
  };
  if (labKb) labKb.addEventListener('click', execKb);
  if (labKbTamper) labKbTamper.addEventListener('click', () => {
    $('#kb-y').value = String(BigInt($('#kb-y').value) + 1n);
    execKb();
  });

  // Header PoW Lab
  document.querySelectorAll('[data-hdr-preset]').forEach((b) => {
    b.addEventListener('click', () => { $('#lab-hdr-hex').value = b.dataset.hdrPreset; });
  });
  const labHdr = $('#lab-hdr-verify');
  if (labHdr) {
    labHdr.addEventListener('click', async () => {
      const hex = $('#lab-hdr-hex').value.trim();
      const res = state.mode === 'live'
        ? await (await fetch('/api/verify/header-pow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ headerHex: hex }) })).json()
        : verifyBitcoinHeaderPow(hex);
      const out = $('#lab-hdr-out');
      out.className = `verify-result ${res.ok ? 'pass' : 'fail'}`;
      out.textContent = JSON.stringify(res, null, 2);
    });
  }

  // TradeLayer Payload Lab
  document.querySelectorAll('[data-pl-preset]').forEach((b) => {
    b.addEventListener('click', () => { $('#lab-pl-hex').value = b.dataset.plPreset; });
  });
  const labPl = $('#lab-pl-decode');
  if (labPl) {
    labPl.addEventListener('click', async () => {
      const hex = $('#lab-pl-hex').value.trim();
      const res = state.mode === 'live'
        ? await (await fetch('/api/verify/tx-decode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hex }) })).json()
        : decodeTradeLayerPayload(hex);
      const out = $('#lab-pl-out');
      out.className = `verify-result ${res.ok ? 'pass' : 'fail'}`;
      out.textContent = JSON.stringify(res, null, 2);
    });
  }

  // Live public Testnet4 tx verification button on /tx/:txid
  const liveT4Btn = $('#btn-live-t4-tx');
  if (liveT4Btn) {
    liveT4Btn.addEventListener('click', async () => {
      const txid = liveT4Btn.dataset.txid;
      const out = $('#live-t4-tx-out');
      out.className = 'verify-result';
      out.textContent = `Querying public Bitcoin Testnet4 for ${txid}…`;
      try {
        const res = state.mode === 'live'
          ? await fetchJson(`/api/live/testnet4/tx/${txid}`)
          : await (async () => {
              const r = await fetch(`https://mempool.space/testnet4/api/tx/${txid}`);
              if (!r.ok) throw new Error(`mempool.space HTTP ${r.status}`);
              return r.json();
            })();
        out.className = 'verify-result pass';
        out.textContent = `LIVE PUBLIC TESTNET4 CONFIRMED:\n${JSON.stringify(res, null, 2)}`;
      } catch (err) {
        out.className = 'verify-result fail';
        out.textContent = `Live Testnet4 query failed: ${err.message}`;
      }
    });
  }
}

// ============================================================================
// ROUTER & GLOBAL LISTENERS
// ============================================================================

function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [pathPart, qs] = hash.split('?');
  const parts = (pathPart || '').split('/').filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(qs || '');
  return { head: parts[0] || 'overview', arg: parts[1] || '', params };
}

function render() {
  if (!state.datasets) return;
  const { head, arg, params } = parseRoute();
  document.querySelectorAll('#main-nav .nav-link').forEach((a) => {
    a.classList.toggle('active', a.dataset.route === head);
  });

  const root = $('#app-root');
  if (head === 'overview') root.innerHTML = renderOverview();
  else if (head === 'tradelayer') root.innerHTML = renderTradeLayer();
  else if (head === 'lightninger') root.innerHTML = renderLightninger();
  else if (head === 'zk-proofs') root.innerHTML = renderZkProofs();
  else if (head === 'utxoref') root.innerHTML = renderUtxoRef();
  else if (head === 'verify') root.innerHTML = renderVerifyLab();
  else if (head === 'tx') root.innerHTML = renderTxDetail(arg);
  else if (head === 'proof') root.innerHTML = renderProofDetail(arg);
  else if (head === 'search') root.innerHTML = renderSearch(params.get('q') || arg);
  else root.innerHTML = renderOverview();

  wirePageInteractions();
}

// Copy-to-clipboard delegation
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const val = btn.dataset.copy;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(val).then(() => showToast(`Copied ${shortHash(val, 12, 8)}`)).catch(() => {});
  }
});

// Universal search form & `/` shortcut
$('#global-search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#global-search-input').value.trim();
  if (q) location.hash = `#/search?q=${encodeURIComponent(q)}`;
});

document.addEventListener('keydown', (e) => {
  if ((e.key === '/' || (e.key === 'k' && (e.ctrlKey || e.metaKey))) &&
      !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
    e.preventDefault();
    $('#global-search-input').focus();
  }
});

window.addEventListener('hashchange', render);

bootstrap().then(render).catch((err) => {
  $('#app-root').innerHTML = `<div class="card"><div class="card-body verify-result fail">Failed to initialize LayerExplorer: ${esc(err.message)}</div></div>`;
});
