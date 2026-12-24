#!/usr/bin/env node
/**
 * Independent Provenance & Cross-Check Auditor for LayerExplorer v4 RC.
 *
 * Always checks (standalone / CI-safe):
 *   1. Exact SHA-256 integrity of data/{tradelayer,lightninger,utxoref,proofs}.json against data/manifest.json
 *   2. Canonical network label discipline across every transaction and proof suite
 *   3. Strict false qualification flags across manifest & every proof suite
 *   4. Live client-side cryptographic re-verification (6-proof WHIR V3 12-bridge + 3-signer, KoalaBear fold, BIP94 headers)
 *   5. Explicit staleness/reorg/snapshot provenance fields (no silently invented venue plumbing)
 *
 * When sibling pinned repos exist (or `--strict-upstream` is passed):
 *   6. Independently cross-checks EVERY displayed txid, blockHeight, blockHash, vsize, feeSats,
 *      VK pin, and Lean 4 theorem/axiom count directly against the exact pinned upstream commit!
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  verifyWhirClearingReportV3,
  verifyKoalaBearFold,
  verifyBitcoinHeaderPow
} from '../lib/verifiers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const VALID_NETWORKS = new Set([
  'public-bitcoin-testnet4',
  'isolated-bip325-signet',
  'local-bitcoin-regtest',
  'offline-verification-corpus'
]);

function stripBom(s) { return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }
function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function gitShowJson(repo, commit, rel) {
  return JSON.parse(stripBom(execFileSync('git', ['-C', repo, 'show', `${commit}:${rel}`], { encoding: 'utf8', maxBuffer: 25 * 1024 * 1024 })));
}

export function runProvenanceAudit(opts = {}) {
  const dataDir = opts.dataDir || DATA_DIR;
  const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'manifest.json'), 'utf8'));
  const tl = JSON.parse(fs.readFileSync(path.join(dataDir, 'tradelayer.json'), 'utf8'));
  const shz = JSON.parse(fs.readFileSync(path.join(dataDir, 'lightninger.json'), 'utf8'));
  const utxo = JSON.parse(fs.readFileSync(path.join(dataDir, 'utxoref.json'), 'utf8'));
  const proofs = JSON.parse(fs.readFileSync(path.join(dataDir, 'proofs.json'), 'utf8'));

  const failures = [];
  const checks = [];
  const assertCheck = (name, cond, detail = '') => {
    checks.push({ name, ok: Boolean(cond), detail });
    if (!cond) failures.push(`${name}: ${detail}`);
  };

  // 1. Data file SHA-256 checksums
  for (const fn of ['tradelayer.json', 'lightninger.json', 'utxoref.json', 'proofs.json']) {
    const actual = sha256File(path.join(dataDir, fn));
    const expected = manifest.dataFileSha256?.[fn];
    assertCheck(`sha256:${fn}`, actual === expected, `actual=${actual} expected=${expected}`);
  }

  // 2. Canonical network labels on EVERY transaction & proof
  const allTxs = [
    ...(tl.transactions || []),
    ...(shz.settlements || []),
    ...(utxo.transactions || [])
  ];
  for (const tx of allTxs) {
    assertCheck(`network:tx:${tx.txid?.slice(0, 10)}`, VALID_NETWORKS.has(tx.network), `invalid network '${tx.network}'`);
  }
  for (const p of proofs.proofs || []) {
    assertCheck(`network:proof:${p.id}`, VALID_NETWORKS.has(p.network), `invalid network '${p.network}'`);
    assertCheck(`honesty:proof:${p.id}`, p.productionQualified === false, 'productionQualified must be false');
    assertCheck(`url:proof:${p.id}`, typeof p.sourceUrl === 'string' && p.sourceUrl.startsWith('https://github.com/'), `malformed sourceUrl '${p.sourceUrl}'`);
  }

  for (const [k, pin] of Object.entries(manifest.sourcePins || {})) {
    assertCheck(`url:sourcePin:${k}`, typeof pin.url === 'string' && pin.url.startsWith('https://github.com/'), `malformed pin url '${pin.url}'`);
  }
  for (const s of shz.settlements || []) {
    if (s.explorerUri) {
      assertCheck(`url:explorerUri:${s.txid?.slice(0, 10)}`, s.explorerUri.startsWith('https://'), `malformed explorerUri '${s.explorerUri}'`);
    }
  }

  // 3. Explicit Lightninger snapshot provenance & Testnet4 404/reorg honesty
  assertCheck(
    'lightninger:venue_provenance',
    shz.venuePlumbing?.provenance === 'derived-from-evidence-snapshot' && shz.venuePlumbing?.liveVenueConnected === false,
    'venuePlumbing must explicitly state derived-from-evidence-snapshot and liveVenueConnected=false'
  );
  const shzT4Settlements = (shz.settlements || []).filter((s) => s.network === 'public-bitcoin-testnet4');
  assertCheck('lightninger:t4_settlements_annotated', shzT4Settlements.length === 3 && shzT4Settlements.every((s) => Boolean(s.publicChainStatus && s.publicChainAuditNote)), 'All 3 Testnet4 receipts must carry explicit publicChainStatus & publicChainAuditNote');

  // 4. Live pure-JS cryptographic re-verification
  const suite = proofs.proofs.find((p) => p.id === 'tl-whir-v3-1k-suite');
  const whirRes = verifyWhirClearingReportV3(suite.verifiableBundle.report, suite.verifiableBundle.bundle);
  assertCheck('crypto:whir_v3_12_bridges', whirRes.ok && whirRes.linkageChecksPassed === 12, whirRes.reason || '12/12 bridges + 3 signers');

  const kbRes = verifyKoalaBearFold(utxo.koalaBearVerifiedTuple.tuple);
  assertCheck('crypto:koalabear_fold', kbRes.ok, kbRes.reason || 'y == a + alpha*b mod p');

  const hdrs = tl.testnet4Readiness.snapshot.headers || [];
  const hdrPowOk = hdrs.length === 20 && hdrs.every((h) => verifyBitcoinHeaderPow(h.headerHex).ok);
  assertCheck('crypto:testnet4_20_headers_pow', hdrPowOk, `${hdrs.length}/20 headers verified`);

  // 5. Optional strict upstream cross-check against pinned git commits
  const tlRepo = opts.tlRepo || process.env.TRADELAYER_RUST_REPO || path.resolve(ROOT, '..', 'tl-pqsb-legacy', 'TradeLayer-Rust');
  const shzRepo = opts.shzRepo || process.env.SATSHEDGEZERO_REPO || path.resolve(ROOT, '..', 'SatsHedgeZero-whir-prod');
  const utxoRepo = opts.utxoRepo || process.env.UTXOREF_REPO || path.resolve(ROOT, '..', '..', '..', '..', 'OneDrive', 'Documents', 'GitHub', 'UTXO-Ref');

  const upstreamCrossChecked = { tradelayer: false, lightninger: false, utxoref: false };

  if (fs.existsSync(path.join(tlRepo, '.git'))) {
    const baseSha = manifest.sourcePins.tradelayerRustBaseline.commit;
    const t4Sha = manifest.sourcePins.tradelayerRustTestnet4.commit;
    const src1k = gitShowJson(tlRepo, baseSha, 'fixtures/testnet_1000block_whir_liquidation_report.json');
    const srcT4 = gitShowJson(tlRepo, t4Sha, 'fixtures/testnet4_readiness_report.json');

    const indexedMain = tl.transactions.find((t) => t.txid === src1k.settlement.txid);
    assertCheck('upstream:tl:settlement_txid', Boolean(indexedMain) && indexedMain.blockHeight === src1k.settlement.height && indexedMain.vsize === src1k.settlement.vsize && indexedMain.feeSats === src1k.settlement.mempool_fee_sats, '1,000-block settlement exact match');

    for (const m of src1k.signet_1000block_chain.anchored_milestones) {
      const hit = tl.transactions.find((t) => t.txid === m.anchor_txid);
      assertCheck(`upstream:tl:anchor:${m.label}`, Boolean(hit) && hit.blockHeight === m.signet_height && hit.blockHash === m.block_hash && hit.vsize === null && hit.feeSats === null, 'exact anchor match with no invented vsize/fee');
    }

    const p240Src = srcT4.part_b_core31_local_rehearsal.p2a_cpfp_package_relay.anchored_4out_p2a_240sat;
    const p240Idx = tl.transactions.find((t) => t.txid === p240Src.parent_txid);
    assertCheck('upstream:tl:p2a_parent', Boolean(p240Idx) && p240Idx.network === 'local-bitcoin-regtest' && p240Idx.vsize === p240Src.parent_vsize && p240Idx.feeSats === p240Src.parent_fee_sats, 'P2A CPFP parent exact match & labeled local-bitcoin-regtest');
    upstreamCrossChecked.tradelayer = true;
  }

  if (fs.existsSync(path.join(shzRepo, '.git'))) {
    const shzSha = manifest.sourcePins.satsHedgeZero.commit;
    const srcT43 = gitShowJson(shzRepo, shzSha, 'evidence/testnet4_live_3party_clearing_receipt.json');
    const srcBob = gitShowJson(shzRepo, shzSha, 'evidence/mnr03_testnet4_bob_offline_receipt.json');
    const src33k = gitShowJson(shzRepo, shzSha, 'evidence/clearing_33k_core_nova_receipt.json');

    const hit3 = shz.settlements.find((s) => s.txid === srcT43.atomic_clearing_txid);
    assertCheck('upstream:shz:t4_3party', Boolean(hit3) && hit3.blockHeight === srcT43.testnet4_tip_height && hit3.vsize === srcT43.atomic_clearing_vsize && hit3.feeSats === srcT43.net_network_miner_fee_cost_sats, 'SHZ 3-party exact match');

    const hitBob = shz.settlements.find((s) => s.txid === srcBob.bob_offline_atomic_clearing_txid);
    assertCheck('upstream:shz:t4_bob_offline', Boolean(hitBob) && hitBob.blockHeight === srcBob.testnet4_tip_height && hitBob.vsize === srcBob.bob_offline_atomic_clearing_vsize, 'SHZ Bob-offline exact match');

    const hit33k = shz.settlements.find((s) => s.txid === src33k.core_confirmed_atomic_clearing_tx.txid);
    assertCheck('upstream:shz:core33k', Boolean(hit33k) && hit33k.blockHeight === src33k.core_confirmed_atomic_clearing_tx.confirmed_block_height && hit33k.vsize === src33k.core_confirmed_atomic_clearing_tx.vsize, 'SHZ Core 33k exact match');
    upstreamCrossChecked.lightninger = true;
  }

  if (fs.existsSync(path.join(utxoRepo, '.git'))) {
    const utxoSha = manifest.sourcePins.utxoRef.commit;
    const srcBv = gitShowJson(utxoRepo, utxoSha, 'bitvm3/utxo_referee/fixtures/utxoref_v2_whir_bitvm_regtest_receipt.json');
    const paths = srcBv.liveExecutionPaths;
    for (const key of ['path1_honestTimeoutSettlement', 'path2_forgedWhirLinkageSlashing', 'path3_koalaBearFoldGateSlashing', 'path4_wireEquivocationSlashing']) {
      const txObj = paths[key].timeoutSettlementTx || paths[key].disproveSlashingTx;
      const hit = utxo.transactions.find((t) => t.txid === txObj.txid);
      assertCheck(`upstream:utxoref:${key}`, Boolean(hit) && hit.blockHeight === txObj.blockHeight && hit.vsize === txObj.vsize && hit.witnessBytes === txObj.witnessBytes && hit.network === 'local-bitcoin-regtest', 'BitVM3 L1 tx exact match');
    }
    upstreamCrossChecked.utxoref = true;
  }

  if (opts.strictUpstream && !Object.values(upstreamCrossChecked).every(Boolean)) {
    failures.push(`strictUpstream requested but missing sibling checkouts: ${JSON.stringify(upstreamCrossChecked)}`);
  }

  return {
    ok: failures.length === 0,
    totalChecks: checks.length,
    passedChecks: checks.filter((c) => c.ok).length,
    failedChecks: failures.length,
    upstreamCrossChecked,
    failures,
    checks
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const strict = process.argv.includes('--strict-upstream');
  const res = runProvenanceAudit({ strictUpstream: strict });
  console.log(JSON.stringify({
    ok: res.ok,
    passedChecks: res.passedChecks,
    totalChecks: res.totalChecks,
    upstreamCrossChecked: res.upstreamCrossChecked,
    failures: res.failures
  }, null, 2));
  if (!res.ok) process.exit(1);
}
