import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayerExplorerServer } from '../server/index.mjs';

test('LayerExplorer HTTP + SSE server serves all endpoints, search, and live cryptographic verifiers', async (t) => {
  const srv = createLayerExplorerServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => srv.close(resolve)));

  // 1. Health & Overview
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.mode, 'live-node-server');
  assert.equal(health.qualificationBoundaries.productionQualified, false);

  const overview = await (await fetch(`${base}/api/overview`)).json();
  assert.ok(overview.recentTransactions.length >= 10);
  assert.ok(overview.featuredProofs.length >= 11);

  // 2. Protocol endpoints
  const tl = await (await fetch(`${base}/api/tradelayer`)).json();
  assert.equal(tl.txTypeCatalog.length, 37);

  const shz = await (await fetch(`${base}/api/lightninger`)).json();
  assert.ok(shz.settlements.length >= 4);

  const utxo = await (await fetch(`${base}/api/utxoref`)).json();
  assert.equal(utxo.transactions.length, 4);

  // 3. Proofs filter & detail
  const whirProofs = await (await fetch(`${base}/api/proofs?protocol=tradelayer&system=whir`)).json();
  assert.ok(whirProofs.total >= 4);

  const detail = await (await fetch(`${base}/api/proof/tl-whir-v3-1k-suite`)).json();
  assert.equal(detail.ok, true);
  assert.equal(detail.proof.linkageVerification.checksPassed, 12);

  // 4. Cross-protocol transaction lookup (TradeLayer, Lightninger Testnet4, UTXO-Ref BitVM3)
  for (const prefix of ['0eee552524b0', 'c9136b4e090d', 'f0d0abf87292', '615256be6d4f']) {
    const txRes = await (await fetch(`${base}/api/tx/${prefix}`)).json();
    assert.equal(txRes.ok, true, `Failed lookup for ${prefix}`);
    assert.equal(txRes.source, 'indexed');
  }

  // 5. Universal cross-protocol search
  for (const q of ['0eee5525', 'koalabear', 'c9136b4e', 'honest_whir_bitvm_claim_unslashable']) {
    const sr = await (await fetch(`${base}/api/search?q=${encodeURIComponent(q)}`)).json();
    assert.ok(sr.total >= 1, `Expected search hit for ${q}`);
  }

  // 6. Live POST cryptographic verification endpoints (valid + fail-closed tamper!)
  const whirOk = await (await fetch(`${base}/api/verify/whir-v3`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ proofId: 'tl-whir-v3-1k-suite', tamperBridge: false })
  })).json();
  assert.equal(whirOk.ok, true);
  assert.equal(whirOk.linkageChecksPassed, 12);

  const whirBad = await (await fetch(`${base}/api/verify/whir-v3`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ proofId: 'tl-whir-v3-1k-suite', tamperBridge: true })
  })).json();
  assert.equal(whirBad.ok, false);

  const kbOk = await (await fetch(`${base}/api/verify/koalabear-fold`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a: 510223063, b: 858392648, alpha: 317379016, y: 1697881908, q: 127861731 })
  })).json();
  assert.equal(kbOk.ok, true);

  const plOk = await (await fetch(`${base}/api/verify/tx-decode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hex: '51024e73' })
  })).json();
  assert.equal(plOk.kind, 'BITCOIN_P2A_ANCHOR');

  // 7. Static assets & SPA fallback
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /LayerExplorer/);
  const css = await (await fetch(`${base}/styles.css`)).text();
  assert.match(css, /--bg-canvas/);
  const mod = await (await fetch(`${base}/lib/verifiers.mjs`)).text();
  assert.match(mod, /KOALABEAR_PRIME/);

  // 8. SSE /api/stream ready event
  const ctrl = new AbortController();
  const sseRes = await fetch(`${base}/api/stream`, { signal: ctrl.signal });
  assert.equal(sseRes.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = sseRes.body.getReader();
  const { value } = await reader.read();
  const chunk = new TextDecoder().decode(value);
  assert.match(chunk, /event: ready/);
  ctrl.abort();
});
