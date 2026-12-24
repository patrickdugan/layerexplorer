/**
 * LayerExplorer v4 Isomorphic Pure-JS Cryptographic Verifiers
 * Zero external dependencies — executes identically in Node.js 20+ and modern browsers.
 *
 * Implements:
 *   1. Pure-JS FIPS 180-4 SHA-256, SHA-256d, and BIP340/SHZ tagged hashes
 *   2. Exact 6-Proof Pure-CPU WHIR V3 Cross-Proof Linkage & Unanimity Verifier
 *      (matches UTXO-Ref `utxoref_v2_whir_verifier.js` & Lean 4 `WhirClearingV3.lean`)
 *   3. BIP94 Bitcoin Testnet4 / Signet 80-Byte Header PoW Verifier
 *   4. KoalaBear (p = 2^31 - 2^24 + 1 = 2130706433) WHIR Folding Check Verifier
 *   5. TradeLayer OP_RETURN / Anchor / P2A Payload Decoder
 *   6. Lightninger (SatsHedgeZero) Tagged-Hash Fill/Intent Binding Verifier
 */

export const KOALABEAR_PRIME = 2130706433n; // 2^31 - 2^24 + 1

export const ESPRESSO_RELEASE_VK_PIN =
  'ee146cd80b0ec03b78ecbcbb0c86dfcfcb524f65507dbc104b7f5a4e5d9eb39a';
export const WHIR_PROFILE_ID = 'r1_f6_4_p16';
export const WHIR_SOUNDNESS_REGIME = 'JohnsonBound';

export const NETWORK_GENESIS_HASHES = Object.freeze({
  'bitcoin-mainnet': '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  'bitcoin-signet': '00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6',
  'bitcoin-testnet4': '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
  'bitcoin-regtest': '0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206',
  signet: '00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6',
  testnet4: '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
  regtest: '0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206'
});

export const TESTNET4_POW_LIMIT_BITS = 0x1d00ffff;
export const SIGNET_POW_LIMIT_BITS = 0x1e0377ae;

export const WHIR_V3_PROOF_SPECS = Object.freeze({
  oracle_top: Object.freeze({
    cli: 'oracle-ed25519-top',
    relationId: 'tl/oracle-ed25519-top/v2',
    vkPin: '7386109450732486866a09fc0eb2da434db5e68dcb8f7282c387c168978294e6',
    publicBytes: 160,
    witnessBytes: 226,
    constraints: 1831809
  }),
  oracle_bot: Object.freeze({
    cli: 'oracle-ed25519-bot',
    relationId: 'tl/oracle-ed25519-bot/v2',
    vkPin: '08da03051d1982edde7df1bdd61f894594fa12a7473325ad047014df1980b1b5',
    publicBytes: 32,
    witnessBytes: 438,
    constraints: 1488209
  }),
  chain_freshness: Object.freeze({
    cli: 'chain-freshness',
    relationId: 'tl/chain-freshness/v2',
    vkPin: '7f0b94a72ade96e44afabe251752ac0df12cef496686c1ff5590923388e7fbd2',
    publicBytes: 240,
    witnessBytes: 1282,
    constraints: 1545477
  }),
  clearing_inclusion: Object.freeze({
    cli: 'clearing-inclusion',
    relationId: 'tl/clearing-inclusion/v3',
    vkPin: '701bfdba724c54f1184c73acf235e49f91eba823ed8e3a6ad378bcd246d95e46',
    publicBytes: 252,
    witnessBytes: 1713,
    constraints: 2032420
  }),
  clearing_settlement: Object.freeze({
    cli: 'clearing-settlement',
    relationId: 'tl/clearing-settlement/v3',
    vkPin: 'cc48cbe938cafd7474d7c6140db9a012e0262b0058b85cdc03ffe9bfaef841f4',
    publicBytes: 677,
    witnessBytes: 1011,
    constraints: 2047057
  })
});

export const WHIR_V3_PROOF_ORDER = Object.freeze([
  'oracle_top',
  'oracle_bot',
  'chain_freshness',
  'clearing_inclusion',
  'clearing_settlement'
]);

export const WHIR_V3_BRIDGES = Object.freeze([
  { id: 'oracle_handoff_digest', from: 'oracle_top', fromRange: [128, 160], to: 'oracle_bot', toRange: [0, 32], bytes: 32 },
  { id: 'attestation_root', from: 'oracle_top', fromRange: [32, 64], to: 'clearing_settlement', toRange: [364, 396], bytes: 32 },
  { id: 'checkpoint_digest', from: 'oracle_top', fromRange: [64, 96], to: 'clearing_settlement', toRange: [404, 436], bytes: 32 },
  { id: 'statement_digest', from: 'oracle_top', fromRange: [96, 128], to: 'clearing_settlement', toRange: [436, 468], bytes: 32 },
  { id: 'deposit_merkle_root', from: 'chain_freshness', fromRange: [176, 208], to: 'clearing_inclusion', toRange: [0, 32], bytes: 32 },
  { id: 'checkpoint_merkle_root', from: 'chain_freshness', fromRange: [208, 240], to: 'clearing_inclusion', toRange: [32, 64], bytes: 32 },
  { id: 'prev_height_and_hash', from: 'chain_freshness', fromRange: [40, 80], to: 'clearing_settlement', toRange: [188, 228], bytes: 40 },
  { id: 'checkpoint_height_and_hash', from: 'chain_freshness', fromRange: [80, 120], to: 'clearing_settlement', toRange: [260, 300], bytes: 40 },
  { id: 'expiry_height', from: 'chain_freshness', fromRange: [164, 172], to: 'clearing_settlement', toRange: [396, 404], bytes: 8 },
  { id: 'tx_locktime_209b', from: 'chain_freshness', fromRange: [172, 176], to: 'clearing_settlement', toRange: [673, 677], bytes: 4 },
  { id: 'funding_coins', from: 'clearing_inclusion', fromRange: [64, 220], to: 'clearing_settlement', toRange: [0, 156], bytes: 156 },
  { id: 'block_tx_batch_digest', from: 'clearing_inclusion', fromRange: [220, 252], to: 'clearing_settlement', toRange: [332, 364], bytes: 32 }
]);

// ============================================================================
// 1. Pure-JS FIPS 180-4 SHA-256 (Isomorphic Node + Browser)
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const textEncoder = new TextEncoder();

export function utf8ToBytes(str) {
  return textEncoder.encode(String(str));
}

export function hexToBytes(hex) {
  const clean = String(hex || '').trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error('Invalid lowercase/even-length hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

export function sha256Bytes(data) {
  const bytes = data instanceof Uint8Array ? data : utf8ToBytes(data);
  const bitLen = BigInt(bytes.length) * 8n;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(bytes, 0);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setBigUint64(padLen - 8, bitLen, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, h0, false); ov.setUint32(4, h1, false); ov.setUint32(8, h2, false); ov.setUint32(12, h3, false);
  ov.setUint32(16, h4, false); ov.setUint32(20, h5, false); ov.setUint32(24, h6, false); ov.setUint32(28, h7, false);
  return out;
}

export function sha256Hex(data) {
  return bytesToHex(sha256Bytes(data));
}

export function sha256dBytes(data) {
  return sha256Bytes(sha256Bytes(data));
}

export function taggedHashHex(tag, payload) {
  const th = sha256Bytes(utf8ToBytes(tag));
  const msg = payload instanceof Uint8Array ? payload : utf8ToBytes(payload);
  return bytesToHex(sha256Bytes(concatBytes(th, th, msg)));
}

function slicesEqual(a, a0, a1, b, b0, b1) {
  if (a1 - a0 !== b1 - b0) return false;
  for (let i = 0; i < a1 - a0; i++) {
    if (a[a0 + i] !== b[b0 + i]) return false;
  }
  return true;
}

// ============================================================================
// 2. 6-Proof WHIR V3 Cross-Proof Linkage & Report Verifier
// ============================================================================

export function verifyWhirV3CrossProofLinkage(publicHex) {
  const pubs = {};
  const recordHashes = {};
  for (const k of WHIR_V3_PROOF_ORDER) {
    const hx = publicHex && publicHex[k];
    if (typeof hx !== 'string' || !/^[0-9a-f]+$/i.test(hx)) {
      return { ok: false, reason: `Missing or non-hex public record for ${k}`, checks: [] };
    }
    const bytes = hexToBytes(hx);
    if (bytes.length !== WHIR_V3_PROOF_SPECS[k].publicBytes) {
      return {
        ok: false,
        reason: `${k} public length ${bytes.length} != expected ${WHIR_V3_PROOF_SPECS[k].publicBytes}`,
        checks: []
      };
    }
    pubs[k] = bytes;
    recordHashes[k] = sha256Hex(bytes);
  }

  const checks = WHIR_V3_BRIDGES.map((br) => {
    const aSlice = pubs[br.from].subarray(br.fromRange[0], br.fromRange[1]);
    const bSlice = pubs[br.to].subarray(br.toRange[0], br.toRange[1]);
    const passed = slicesEqual(
      pubs[br.from], br.fromRange[0], br.fromRange[1],
      pubs[br.to], br.toRange[0], br.toRange[1]
    );
    return {
      id: br.id,
      from: `${br.from}[${br.fromRange[0]}..${br.fromRange[1]}]`,
      to: `${br.to}[${br.toRange[0]}..${br.toRange[1]}]`,
      bytes: br.bytes,
      lhsHex: bytesToHex(aSlice),
      rhsHex: bytesToHex(bSlice),
      passed
    };
  });

  const failed = checks.filter((c) => !c.passed);
  return {
    ok: failed.length === 0,
    mode: 'testnet_clearing_v3',
    checksPassed: checks.length - failed.length,
    totalChecks: checks.length,
    reason: failed.length ? `Cross-proof linkage mismatch: ${failed.map((f) => f.id).join(', ')}` : null,
    oracleTopGenesisHex: bytesToHex(pubs.oracle_top.subarray(0, 32)),
    recordHashes,
    checks
  };
}

export function verifyWhirClearingReportV3(report, bundle) {
  const details = [];
  const fail = (reason) => ({ ok: false, reason, details, productionQualified: false });

  if (!report || report.mode !== 'testnet_clearing_v3' || report.status !== 'PASS') {
    return fail('Invalid V3 report mode or status');
  }
  if (!report.qualification || Object.values(report.qualification).some((v) => v !== false)) {
    return fail('Qualification flags must all be strictly false');
  }
  details.push({ check: 'qualification_honesty', ok: true, note: 'All qualification flags strictly false' });

  if (report.testnet4_verifier_config?.allow_public_broadcast !== false) {
    return fail('allow_public_broadcast must remain false');
  }
  if (!report.settlement?.mempool_accepted || report.settlement?.mining_method !== 'mempool_generatetoaddress') {
    return fail('Settlement was not accepted via standard mempool relay');
  }
  details.push({ check: 'standard_mempool_relay', ok: true, note: `txid ${report.settlement.txid}` });

  const link = verifyWhirV3CrossProofLinkage(bundle?.public_hex);
  if (!link.ok) return { ...fail(link.reason), linkage: link };
  details.push({ check: 'cross_proof_12_bridges', ok: true, note: `${link.checksPassed}/12 byte bridges matched` });

  const expectedGenesis = NETWORK_GENESIS_HASHES[String(report.network || '').toLowerCase()];
  if (expectedGenesis) {
    if (String(report.genesis_hash || '').toLowerCase() !== expectedGenesis || link.oracleTopGenesisHex !== expectedGenesis) {
      return { ...fail('oracle_top[0..32] genesis hash mismatch against declared network'), linkage: link };
    }
    details.push({ check: 'genesis_binding', ok: true, note: `oracle_top[0..32] == ${expectedGenesis.slice(0, 16)}...` });
  }

  const signerRoles = ['guardian0', 'guardian1', 'pqsb'];
  const unsignedSet = new Set();
  const fpSet = new Set();
  const recSet = new Set();
  const polSet = new Set();
  for (const role of signerRoles) {
    const s = report.signers?.[role];
    if (!s || s.releases !== 1) return { ...fail(`Signer ${role} missing or releases != 1`), linkage: link };
    const esp = s.receipt;
    if (
      !esp ||
      esp.relation_id !== 'shz/espresso-release-pqgc05/v1' ||
      esp.vk_sha256 !== ESPRESSO_RELEASE_VK_PIN ||
      esp.profile_id !== WHIR_PROFILE_ID ||
      esp.soundness_assumption !== WHIR_SOUNDNESS_REGIME ||
      esp.status !== 'accepted' ||
      esp.honest_verdict !== 'accepted' ||
      esp.backend !== 'pure-cpu-verifier' ||
      Number(esp.classical_security_bits) < 96 ||
      esp.honesty?.custody_authorized !== false ||
      esp.honesty?.bitvm3_onchain_verified !== false ||
      esp.honesty?.pure_cpu_verifier_zero_cuda !== true ||
      esp.honesty?.vk_authenticated !== true
    ) {
      return { ...fail(`Signer ${role} 6th-proof espresso verification failed`), linkage: link };
    }
    if (!report.whir_record_sha256 || s.record_sha256 !== report.whir_record_sha256) {
      return { ...fail(`Signer ${role} whir_record_sha256 mismatch`), linkage: link };
    }
    unsignedSet.add(s.unsigned_sha256);
    fpSet.add(s.fingerprint);
    recSet.add(s.record_sha256);
    polSet.add(s.policy_sha256);
  }
  if (unsignedSet.size !== 1 || fpSet.size !== 1 || recSet.size !== 1 || polSet.size !== 3) {
    return { ...fail('3-signer unanimity or distinct per-role policy check failed'), linkage: link };
  }
  details.push({ check: 'three_signer_unanimity_and_espresso_vk', ok: true, note: '3/3 signers unanimous + distinct policies + pinned Espresso VK' });

  for (const k of WHIR_V3_PROOF_ORDER) {
    const spec = WHIR_V3_PROOF_SPECS[k];
    const meta = report.v3_proofs?.[k];
    if (!meta || meta.relation_id !== spec.relationId || meta.vk_sha256 !== spec.vkPin) {
      return { ...fail(`V3 VK pin or relation mismatch for ${k}`), linkage: link };
    }
    if (meta.record_sha256 !== link.recordHashes[k]) {
      return { ...fail(`V3 public record SHA-256 mismatch for ${k}`), linkage: link };
    }
    if (!meta.strict_interactive_passed || Number(meta.interactive_union_bound_bits) < 96 || meta.parser_controls_rejected !== 16) {
      return { ...fail(`V3 soundness or parser gate failed for ${k}`), linkage: link };
    }
  }
  details.push({ check: 'five_v3_vk_pins_soundness_parser_gates', ok: true, note: '5/5 V3 proofs pinned, >=96b strict interactive, 16/16 parser controls' });

  return {
    ok: true,
    txid: report.settlement.txid,
    linkageChecksPassed: link.checksPassed,
    linkage: link,
    details,
    productionQualified: false
  };
}

// ============================================================================
// 3. BIP94 Bitcoin Testnet4 / Signet 80-Byte Header PoW Verifier
// ============================================================================

export function compactBitsToTarget(nbits) {
  const n = Number(nbits) >>> 0;
  const size = (n >>> 24) & 0xff;
  const mant = n & 0x007fffff;
  if ((n & 0x00800000) !== 0 || size < 4 || size > 32 || mant === 0) {
    throw new Error(`Invalid compact nBits target: 0x${n.toString(16).padStart(8, '0')}`);
  }
  const m2 = (mant >>> 16) & 0xff;
  const m1 = (mant >>> 8) & 0xff;
  if (m2 === 0 && m1 < 0x80) {
    throw new Error(`Non-canonical compact nBits target: 0x${n.toString(16).padStart(8, '0')}`);
  }
  return BigInt(mant) << BigInt(8 * (size - 3));
}

function leBytesToBigInt(bytes) {
  let out = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) {
    out = (out << 8n) | BigInt(bytes[i]);
  }
  return out;
}

export function verifyBitcoinHeaderPow(headerHex) {
  const raw = hexToBytes(headerHex);
  if (raw.length !== 80) {
    return { ok: false, reason: `Expected 80-byte (160 hex char) Bitcoin header, got ${raw.length} bytes` };
  }
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const version = dv.getInt32(0, true);
  const prevHash = bytesToHex(raw.slice(4, 36).reverse());
  const merkleRoot = bytesToHex(raw.slice(36, 68).reverse());
  const timestamp = dv.getUint32(68, true);
  const nbits = dv.getUint32(72, true);
  const nonce = dv.getUint32(76, true);

  let target;
  try {
    target = compactBitsToTarget(nbits);
  } catch (err) {
    return { ok: false, reason: err.message };
  }
  const t4Limit = compactBitsToTarget(TESTNET4_POW_LIMIT_BITS);
  const sigLimit = compactBitsToTarget(SIGNET_POW_LIMIT_BITS);
  const hashLe = sha256dBytes(raw);
  const hashInt = leBytesToBigInt(hashLe);
  const blockHash = bytesToHex(new Uint8Array(hashLe).reverse());
  const powValid = hashInt <= target;
  const isMinDiffTestnet4 = nbits === TESTNET4_POW_LIMIT_BITS;
  const difficultyRatio = Number((t4Limit * 10000n) / target) / 10000;

  return {
    ok: powValid,
    powValid,
    blockHash,
    version,
    prevHash,
    merkleRoot,
    timestamp,
    timestampIso: new Date(timestamp * 1000).toISOString(),
    nbitsHex: `0x${nbits.toString(16).padStart(8, '0')}`,
    nonce,
    targetWithinTestnet4Limit: target <= t4Limit,
    targetWithinSignetCircuitLimit: target <= sigLimit,
    isMinDiffTestnet4,
    difficultyVsMinDiff: difficultyRatio,
    reason: powValid ? null : 'SHA256d(header) exceeds compact target'
  };
}

// ============================================================================
// 4. KoalaBear (p = 2^31 - 2^24 + 1 = 2130706433) WHIR Fold Verifier
// ============================================================================

export function verifyKoalaBearFold({ a, b, alpha, y, q }) {
  try {
    const A = BigInt(a);
    const B = BigInt(b);
    const AL = BigInt(alpha);
    const Y = BigInt(y);
    const Q = BigInt(q);
    const P = KOALABEAR_PRIME;

    const rangeChecks = {
      aInField: A >= 0n && A < P,
      bInField: B >= 0n && B < P,
      alphaInField: AL >= 0n && AL < P,
      yInField: Y >= 0n && Y < P,
      qNonNegative: Q >= 0n && Q <= P
    };
    const lhs = A + AL * B;
    const rhs = Q * P + Y;
    const expectedY = lhs % P;
    const expectedQ = lhs / P;
    const equationHolds = lhs === rhs;
    const canonicalRemainder = Y === expectedY && Q === expectedQ;
    const allRangeOk = Object.values(rangeChecks).every(Boolean);
    const ok = allRangeOk && equationHolds && canonicalRemainder;

    return {
      ok,
      prime: P.toString(),
      inputs: { a: A.toString(), b: B.toString(), alpha: AL.toString(), y: Y.toString(), q: Q.toString() },
      lhs: lhs.toString(),
      rhs: rhs.toString(),
      expectedY: expectedY.toString(),
      expectedQ: expectedQ.toString(),
      rangeChecks,
      equationHolds,
      canonicalRemainder,
      bitWidthLhs: lhs.toString(2).length,
      no63BitOverflow: lhs < (1n << 63n),
      reason: ok
        ? null
        : !allRangeOk
          ? 'One or more inputs outside KoalaBear prime field [0, 2130706433)'
          : `Fold mismatch: expected y=${expectedY}, q=${expectedQ}`
    };
  } catch (err) {
    return { ok: false, reason: `Invalid integer input: ${err.message}` };
  }
}

// ============================================================================
// 5. TradeLayer OP_RETURN & Script Payload Decoder
// ============================================================================

export function decodeTradeLayerPayload(hexInput) {
  try {
    const raw = hexToBytes(hexInput);
    if (raw.length === 0) return { ok: false, reason: 'Empty hex payload' };
    const hex = bytesToHex(raw);

    // Pay-to-Anchor (P2A): OP_1 PUSH2 0x4e73
    if (hex === '51024e73') {
      return {
        ok: true,
        kind: 'BITCOIN_P2A_ANCHOR',
        protocol: 'Bitcoin / TradeLayer CPFP',
        standardRelay: true,
        summary: 'Standard BIP/Core 28+ Pay-to-Anchor (OP_1 <0x4e73>) keyless CPFP fee-bump output',
        bytes: raw.length,
        fields: { witnessVersion: 1, program: '4e73', keylessCpfp: true }
      };
    }

    // Strip OP_RETURN + single-byte push if present
    let payload = raw;
    let hadOpReturn = false;
    if (raw[0] === 0x6a && raw.length >= 2) {
      hadOpReturn = true;
      if (raw[1] <= 75 && raw.length === 2 + raw[1]) {
        payload = raw.slice(2);
      } else if (raw[1] === 0x4c && raw.length >= 3 && raw.length === 3 + raw[2]) {
        payload = raw.slice(3);
      } else if (raw[1] === 0x61) {
        return {
          ok: true,
          kind: 'TRADELAYER_NONSTANDARD_V1_MARKER',
          protocol: 'TradeLayer V1/V2 Research Marker',
          standardRelay: false,
          summary: 'Legacy 1-sat non-standard OP_RETURN OP_NOP marker (superseded by 0-sat push-only V3 marker)',
          bytes: raw.length,
          fields: { opReturn: true, nonPushOpcode: '0x61 (OP_NOP)', payloadHex: bytesToHex(raw.slice(2)) }
        };
      }
    }

    const ascii = Array.from(payload).map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');

    // V3 32-byte push-only redemption_event_v2 marker (`6a20<32B>`)
    if (hadOpReturn && payload.length === 32 && raw[1] === 0x20) {
      return {
        ok: true,
        kind: 'TRADELAYER_V3_REDEMPTION_MARKER',
        protocol: 'TradeLayer WHIR V3',
        standardRelay: true,
        summary: 'Mempool-standard 0-sat OP_RETURN PUSH32 <redemption_event_v2> (34B TX_NULL_DATA)',
        bytes: raw.length,
        fields: { opReturn: true, markerSats: 0, redemptionEventV2Sha256: bytesToHex(payload) }
      };
    }

    // TradeLayer 1,000-block milestone anchors (`TL1K-*|<32B>`)
    const pipeIdx = payload.indexOf(0x7c);
    if (pipeIdx > 0 && ascii.startsWith('TL1K-')) {
      const tag = ascii.slice(0, pipeIdx);
      const digestBytes = payload.slice(pipeIdx + 1);
      return {
        ok: true,
        kind: 'TRADELAYER_1000BLK_MILESTONE_ANCHOR',
        protocol: 'TradeLayer 1,000-Block Campaign',
        standardRelay: true,
        summary: `On-chain Signet milestone commitment (${tag})`,
        bytes: raw.length,
        fields: { milestoneTag: tag, commitmentSha256: bytesToHex(digestBytes), commitmentBytes: digestBytes.length }
      };
    }

    // TradeLayer V3 clearing carrier (`tlK2`), V2 redeem (`tlR2`), V2 send (`tlS2`)
    if (ascii.startsWith('tlK2')) {
      return {
        ok: true,
        kind: 'TRADELAYER_V3_CLEARING_CARRIER',
        protocol: 'TradeLayer Clearing V3',
        standardRelay: true,
        summary: 'Perpetual clearing trade carrier (tlK2)',
        bytes: raw.length,
        fields: { magic: 'tlK2', bodyBytes: payload.length - 4, bodyHex: bytesToHex(payload.slice(4)) }
      };
    }
    if (ascii.startsWith('tlR2')) {
      return {
        ok: true,
        kind: 'TRADELAYER_V2_REDEEM_CARRIER',
        protocol: 'TradeLayer V2/V3 Redemption',
        standardRelay: true,
        summary: 'Vault redemption carrier (tlR2)',
        bytes: raw.length,
        fields: {
          magic: 'tlR2',
          depositReceiptId: payload.length >= 36 ? bytesToHex(payload.slice(4, 36)) : null,
          bodyBytes: payload.length - 4
        }
      };
    }
    if (ascii.startsWith('tlS2')) {
      return {
        ok: true,
        kind: 'TRADELAYER_V2_SEND_CARRIER',
        protocol: 'TradeLayer V2 Send',
        standardRelay: true,
        summary: 'Multi-holder token send carrier (tlS2)',
        bytes: raw.length,
        fields: { magic: 'tlS2', bodyBytes: payload.length - 4, bodyHex: bytesToHex(payload.slice(4)) }
      };
    }
    if (ascii.startsWith('SHZIDX01')) {
      return {
        ok: true,
        kind: 'SHZ_INDEX_ANCHOR',
        protocol: 'Lightninger / SatsHedgeZero',
        standardRelay: true,
        summary: 'SatsHedgeZero / Lightninger hourly index anchor (SHZIDX01)',
        bytes: raw.length,
        fields: { magic: 'SHZIDX01', commitmentHex: bytesToHex(payload.slice(8)) }
      };
    }
    if (ascii.startsWith('tl')) {
      const txTypeChar = ascii.slice(2, 3);
      return {
        ok: true,
        kind: 'TRADELAYER_LEGACY_CARRIER',
        protocol: 'TradeLayer Protocol',
        standardRelay: true,
        summary: `TradeLayer OP_RETURN marker (base36 type prefix '${txTypeChar}')`,
        bytes: raw.length,
        fields: { magic: 'tl', txTypeCode: parseInt(txTypeChar, 36), asciiPreview: ascii }
      };
    }

    return {
      ok: true,
      kind: hadOpReturn ? 'GENERIC_OP_RETURN' : 'RAW_SCRIPT_BYTES',
      protocol: 'Bitcoin Script',
      standardRelay: payload.length <= 80,
      summary: hadOpReturn ? `Generic OP_RETURN (${payload.length} B payload)` : `Raw bytes (${raw.length} B)`,
      bytes: raw.length,
      fields: { opReturn: hadOpReturn, payloadHex: bytesToHex(payload), asciiPreview: ascii }
    };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

// ============================================================================
// 6. Lightninger (SatsHedgeZero) Tagged-Hash Fill/Intent Verifier
// ============================================================================

export function verifyShzTaggedCommitment({ tag, preimage, expectedDigest }) {
  if (!tag || preimage === undefined) {
    return { ok: false, reason: 'tag and preimage are required' };
  }
  const recomputed = taggedHashHex(tag, String(preimage));
  const matches = expectedDigest ? recomputed === String(expectedDigest).trim().toLowerCase() : true;
  return { ok: matches, tag, recomputed, expected: expectedDigest || null, matches };
}
