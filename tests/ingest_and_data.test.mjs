import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

const FILES = ['manifest.json', 'tradelayer.json', 'lightninger.json', 'utxoref.json', 'proofs.json'];

test('All canonical datasets exist, are scrubbed of host paths/secrets, and stay well below 100 MB', () => {
  let totalBytes = 0;
  for (const fn of FILES) {
    const p = path.join(DATA_DIR, fn);
    assert.ok(fs.existsSync(p), `Missing data/${fn}`);
    const txt = fs.readFileSync(p, 'utf8');
    totalBytes += Buffer.byteLength(txt, 'utf8');
    for (const pat of [/C:\\Users/i, /C:\/Users/i, /(?<![A-Za-z])D:\\(?!n\b)/i, /(?<![A-Za-z])D:\//i, /Users[\\\/]patri/i, /ghp_/i, /hf_/i, /edilmedeiros/i]) {
      assert.doesNotMatch(txt, pat, `Unscrubbed token ${pat} in data/${fn}`);
    }
  }
  assert.ok(totalBytes < 5 * 1024 * 1024, `Unexpectedly large datasets: ${totalBytes} B`);
});

test('All 3 protocols are richly populated with honest qualification boundaries and bit-exact oracle walks', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'manifest.json'), 'utf8'));
  const tl = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'tradelayer.json'), 'utf8'));
  const shz = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'lightninger.json'), 'utf8'));
  const utxo = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'utxoref.json'), 'utf8'));
  const proofs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'proofs.json'), 'utf8'));

  // Honesty boundaries strictly false
  assert.equal(manifest.qualificationBoundaries.productionQualified, false);
  assert.equal(manifest.qualificationBoundaries.mainnetFundedVerdictBinding, false);
  assert.equal(manifest.qualificationBoundaries.tradelayerPublicTestnet4Qualified, false);
  assert.equal(manifest.qualificationBoundaries.fullWhirL1ScriptVerified, false);

  // TradeLayer completeness + bit-exact Rust SplitMix64 replay + Testnet4 readiness
  assert.ok(tl.transactions.length >= 12);
  assert.equal(tl.txTypeCatalog.length, 37);
  assert.equal(tl.thousandBlockCampaign.primaryLongLiquidation.walkChart.verifiedMatchEnd, true);
  assert.equal(tl.thousandBlockCampaign.secondaryShortLiquidation.walkChart.verifiedMatchEnd, true);
  assert.equal(manifest.counts.whirV3BridgesVerified, 12);
  assert.equal(tl.testnet4Readiness.snapshot.headers.length, 20);
  assert.equal(tl.testnet4Readiness.chainFreshnessCompat.circuit_and_protocol_gaps.length, 8);
  assert.equal(tl.testnet4Readiness.feeAndCpfpPlan.fee_tiers.length, 8);

  // Lightninger / SHZ completeness
  assert.ok(shz.trades.length >= 6);
  assert.ok(shz.settlements.length >= 4);
  assert.ok(shz.hftBenchmark.sustained_signed_intents_per_sec > 20000);
  assert.equal(shz.whirSoundnessGate.overallPassed, true);

  // UTXO-Ref BitVM3 + Lean 4 completeness
  assert.equal(utxo.transactions.length, 4);
  assert.equal(utxo.leanFormalVerification.totalSorry, 0);
  assert.equal(utxo.leanFormalVerification.totalAxioms, 2);
  assert.ok(utxo.leanFormalVerification.totalTheorems >= 250);
  assert.equal(utxo.koalaBearVerifiedTuple.verified.ok, true);

  // Unified ZK proofs
  assert.ok(proofs.proofs.length >= 11);
  assert.ok(proofs.proofs.every((p) => p.productionQualified === false));
});
