import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProvenanceAudit } from '../scripts/audit_provenance.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

test('Provenance auditor validates all data SHA-256 checksums, canonical networks, honesty flags, and live crypto', () => {
  const res = runProvenanceAudit({ strictUpstream: false });
  assert.equal(res.ok, true, `Provenance audit failures: ${JSON.stringify(res.failures)}`);
  assert.ok(res.passedChecks >= 40, `Expected >= 40 provenance checks, got ${res.passedChecks}`);
});

test('Zero invented vsize/fee fields on anchor receipts and explicit Testnet4 404/reorg annotations', () => {
  const tl = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'tradelayer.json'), 'utf8'));
  const shz = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'lightninger.json'), 'utf8'));

  const anchors = tl.transactions.filter((t) => t.kind.includes('Milestone Anchor'));
  assert.equal(anchors.length, 6);
  for (const a of anchors) {
    assert.equal(a.vsize, null, `Anchor ${a.txid} must not invent vsize`);
    assert.equal(a.feeSats, null, `Anchor ${a.txid} must not invent feeSats`);
    assert.equal(a.network, 'isolated-bip325-signet');
  }

  // TradeLayer P2A/CPFP rehearsal txs must be explicitly labeled local-bitcoin-regtest
  const p2a = tl.transactions.filter((t) => t.kind.includes('P2A'));
  assert.equal(p2a.length, 2);
  for (const tx of p2a) {
    assert.equal(tx.network, 'local-bitcoin-regtest');
  }

  // Lightninger historical Testnet4 settlements carry explicit 404/reorg disclosures
  const t4s = shz.settlements.filter((s) => s.network === 'public-bitcoin-testnet4');
  assert.equal(t4s.length, 3);
  assert.ok(t4s.some((s) => s.publicChainStatus === 'REORGED_ANCHOR_AND_TX_404'));
  assert.ok(t4s.every((s) => s.publicChainAuditNote.includes('404')));

  // Venue plumbing explicitly marked as evidence-derived snapshot with zero invented packet seqs
  assert.equal(shz.venuePlumbing.provenance, 'derived-from-evidence-snapshot');
  assert.equal(shz.venuePlumbing.liveVenueConnected, false);
  assert.equal(shz.venuePlumbing.oraclePackets, undefined);
});
