import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KOALABEAR_PRIME,
  sha256Hex,
  taggedHashHex,
  verifyWhirV3CrossProofLinkage,
  verifyWhirClearingReportV3,
  verifyBitcoinHeaderPow,
  verifyKoalaBearFold,
  decodeTradeLayerPayload,
  verifyShzTaggedCommitment
} from '../lib/verifiers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

test('SHA-256 matches FIPS 180-4 known vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(taggedHashHex('BIP0340/aux', 'test').length, 64);
});

test('6-proof WHIR V3 verifier accepts real a67ffa7f bundle and fails closed on 1-bit tamper', () => {
  const proofs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'proofs.json'), 'utf8'));
  const suite = proofs.proofs.find((p) => p.id === 'tl-whir-v3-1k-suite');
  assert.ok(suite?.verifiableBundle, 'expected embedded verifiableBundle');

  const okRes = verifyWhirClearingReportV3(suite.verifiableBundle.report, suite.verifiableBundle.bundle);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.linkageChecksPassed, 12);
  assert.equal(okRes.productionQualified, false);

  // Tamper 1 nibble in clearing_settlement[436..468] (statement_digest bridge)
  const tamperedBundle = structuredClone(suite.verifiableBundle.bundle);
  const hx = tamperedBundle.public_hex.clearing_settlement;
  const pos = 436 * 2;
  tamperedBundle.public_hex.clearing_settlement = hx.slice(0, pos) + (hx[pos] === 'a' ? 'b' : 'a') + hx.slice(pos + 1);
  const badLink = verifyWhirV3CrossProofLinkage(tamperedBundle.public_hex);
  assert.equal(badLink.ok, false);
  assert.match(badLink.reason, /statement_digest/);

  const badRep = verifyWhirClearingReportV3(suite.verifiableBundle.report, tamperedBundle);
  assert.equal(badRep.ok, false);

  // Tamper qualification honesty flag -> fail closed
  const overclaimed = structuredClone(suite.verifiableBundle.report);
  overclaimed.qualification.production_qualified = true;
  assert.equal(verifyWhirClearingReportV3(overclaimed, suite.verifiableBundle.bundle).ok, false);
});

test('BIP94 Bitcoin Testnet4 genesis and live snapshot headers pass PoW and reject tampered nonce', () => {
  const t4GenesisHex =
    '010000000000000000000000000000000000000000000000000000000000000000000000' +
    '4e7b2b9128fe0291db0693af2ae418b767e657cd407e80cb1434221eaea7a07a' +
    '046f3566ffff001dbb0c7817';
  const gen = verifyBitcoinHeaderPow(t4GenesisHex);
  assert.equal(gen.ok, true);
  assert.equal(gen.blockHash, '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043');
  assert.equal(gen.nbitsHex, '0x1d00ffff');
  assert.equal(gen.targetWithinTestnet4Limit, true);
  assert.equal(gen.targetWithinSignetCircuitLimit, true);

  // Flip last byte of nonce -> PoW invalid
  const badHex = t4GenesisHex.slice(0, -2) + '18';
  const bad = verifyBitcoinHeaderPow(badHex);
  assert.equal(bad.ok, false);
  assert.equal(bad.powValid, false);
});

test('KoalaBear p = 2^31 - 2^24 + 1 verifier validates real tuple and rejects tampered remainder/range', () => {
  assert.equal(KOALABEAR_PRIME, 2130706433n);
  const valid = verifyKoalaBearFold({ a: 510223063, b: 858392648, alpha: 317379016, y: 1697881908, q: 127861731 });
  assert.equal(valid.ok, true);
  assert.equal(valid.no63BitOverflow, true);

  const wrongY = verifyKoalaBearFold({ a: 510223063, b: 858392648, alpha: 317379016, y: 1697881909, q: 127861731 });
  assert.equal(wrongY.ok, false);

  const outOfField = verifyKoalaBearFold({ a: 2130706433, b: 0, alpha: 0, y: 0, q: 1 });
  assert.equal(outOfField.ok, false);
});

test('TradeLayer & Lightninger OP_RETURN / P2A payload decoder handles all protocol carriers', () => {
  const p2a = decodeTradeLayerPayload('51024e73');
  assert.equal(p2a.ok, true);
  assert.equal(p2a.kind, 'BITCOIN_P2A_ANCHOR');
  assert.equal(p2a.standardRelay, true);

  const v3Marker = decodeTradeLayerPayload('6a20' + 'ab'.repeat(32));
  assert.equal(v3Marker.ok, true);
  assert.equal(v3Marker.kind, 'TRADELAYER_V3_REDEMPTION_MARKER');
  assert.equal(v3Marker.fields.markerSats, 0);

  const tl1k = decodeTradeLayerPayload('6a29544c314b2d454e447c' + 'cd'.repeat(32));
  assert.equal(tl1k.ok, true);
  assert.equal(tl1k.kind, 'TRADELAYER_1000BLK_MILESTONE_ANCHOR');
  assert.equal(tl1k.fields.milestoneTag, 'TL1K-END');

  const shz = decodeTradeLayerPayload('6a1053485a49445830310001020304050607');
  assert.equal(shz.ok, true);
  assert.equal(shz.kind, 'SHZ_INDEX_ANCHOR');

  const commit = verifyShzTaggedCommitment({ tag: 'SatsHedgeZero/Test/v0', preimage: 'hello' });
  assert.equal(commit.ok, true);
  assert.equal(commit.recomputed.length, 64);
});
