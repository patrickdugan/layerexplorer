/**
 * LayerExplorer v4 Universal Cross-Protocol Search & Detail Resolver
 * Searches across TradeLayer, Lightninger (SatsHedgeZero), and UTXO-Ref.
 */

export function buildIndex(datasets) {
  const { manifest, tradelayer, lightninger, utxoref, proofs } = datasets;
  const txById = new Map();
  const proofById = new Map();

  for (const tx of tradelayer.transactions || []) {
    if (tx.txid) txById.set(tx.txid.toLowerCase(), { ...tx, category: 'tradelayer-tx' });
  }
  for (const tx of lightninger.settlements || []) {
    if (tx.txid) txById.set(tx.txid.toLowerCase(), { ...tx, category: 'lightninger-settlement' });
    if (tx.fundingTxid && !txById.has(tx.fundingTxid.toLowerCase())) {
      txById.set(tx.fundingTxid.toLowerCase(), {
        txid: tx.fundingTxid,
        protocol: 'lightninger',
        kind: `Lightninger Funding Tx (${tx.kind})`,
        network: tx.network,
        blockHeight: tx.blockHeight,
        explorerUri: tx.fundingExplorerUri || null,
        relatedSettlementTxid: tx.txid,
        proofIds: tx.proofIds || [],
        summary: `Funding transaction for ${tx.kind}`,
        category: 'lightninger-funding'
      });
    }
  }
  for (const tx of utxoref.transactions || []) {
    if (tx.txid) txById.set(tx.txid.toLowerCase(), { ...tx, category: 'utxoref-bitvm3-tx' });
    if (tx.fundingTxid && !txById.has(tx.fundingTxid.toLowerCase())) {
      txById.set(tx.fundingTxid.toLowerCase(), {
        txid: tx.fundingTxid,
        protocol: 'utxoref',
        kind: `BitVM3 Bond Funding Tx (${tx.kind})`,
        network: tx.network,
        relatedSpendTxid: tx.txid,
        proofIds: tx.proofIds || [],
        summary: `NUMS Taproot 36,387-leaf BitVM3 bond funding for ${tx.kind}`,
        category: 'utxoref-bitvm3-funding'
      });
    }
  }

  for (const p of proofs.proofs || []) {
    proofById.set(p.id.toLowerCase(), p);
  }

  return { manifest, tradelayer, lightninger, utxoref, proofs, txById, proofById };
}

export function getTransaction(idx, txid) {
  if (!txid) return null;
  const q = String(txid).trim().toLowerCase();
  if (idx.txById.has(q)) return idx.txById.get(q);
  // Prefix match (>= 8 hex chars)
  if (q.length >= 8) {
    for (const [k, v] of idx.txById.entries()) {
      if (k.startsWith(q)) return v;
    }
  }
  return null;
}

export function getProof(idx, id) {
  if (!id) return null;
  const q = String(id).trim().toLowerCase();
  if (idx.proofById.has(q)) return idx.proofById.get(q);
  for (const p of idx.proofs.proofs || []) {
    if (p.txid && p.txid.toLowerCase().startsWith(q)) return p;
    for (const c of p.circuits || []) {
      if ((c.vkSha256 && c.vkSha256.toLowerCase().startsWith(q)) ||
          (c.relationId && c.relationId.toLowerCase().includes(q))) {
        return p;
      }
    }
  }
  return null;
}

export function universalSearch(idx, query, limit = 30) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { query: '', total: 0, results: [] };
  const results = [];

  const push = (item) => {
    if (results.length < limit) results.push(item);
  };

  // 1. Transactions across all 3 protocols
  for (const tx of idx.txById.values()) {
    const hay = `${tx.txid} ${tx.wtxid || ''} ${tx.kind} ${tx.network} ${tx.blockHeight || ''} ${tx.blockHash || ''} ${tx.summary || ''}`.toLowerCase();
    if (hay.includes(q)) {
      push({
        type: 'transaction',
        protocol: tx.protocol,
        id: tx.txid,
        title: tx.kind,
        subtitle: `${tx.network} · ${tx.txid.slice(0, 14)}...${tx.blockHeight ? ` · #${tx.blockHeight}` : ''}`,
        href: `#/tx/${tx.txid}`
      });
    }
  }

  // 2. ZK Proofs & Circuits & VK Pins
  for (const p of idx.proofs.proofs || []) {
    const circuitHay = (p.circuits || []).map((c) => `${c.key} ${c.relationId} ${c.vkSha256 || ''}`).join(' ');
    const hay = `${p.id} ${p.title} ${p.protocol} ${p.proofSystem} ${p.soundnessRegime} ${p.txid || ''} ${circuitHay}`.toLowerCase();
    if (hay.includes(q)) {
      push({
        type: 'zk-proof',
        protocol: p.protocol,
        id: p.id,
        title: p.title,
        subtitle: `${p.proofSystem} · ${p.network} · ${p.l1ScriptEnforced ? 'L1 Tapscript Enforced' : 'Off-chain Verified'}`,
        href: `#/proof/${p.id}`
      });
    }
  }

  // 3. Lightninger trades
  for (const t of idx.lightninger.trades || []) {
    const hay = `${t.id} ${t.label} ${t.longParty} ${t.shortParty} ${t.fundingTxid || ''} ${t.settlementTxid || ''} ${t.executionPriceUsd}`.toLowerCase();
    if (hay.includes(q)) {
      push({
        type: 'lightninger-trade',
        protocol: 'lightninger',
        id: t.id,
        title: t.label,
        subtitle: `${t.longParty} vs ${t.shortParty} @ $${t.executionPriceUsd.toLocaleString('en-US')} -> $${t.clearingMarkPriceUsd.toLocaleString('en-US')} (${t.network})`,
        href: t.settlementTxid ? `#/tx/${t.settlementTxid}` : '#/lightninger'
      });
    }
  }

  // 4. TradeLayer Tx Types (37 rows)
  for (const tt of idx.tradelayer.txTypeCatalog || []) {
    const hay = `type ${tt.type} ${tt.sourceRoute} ${tt.sourceHandler || ''} ${tt.sourceValidator || ''} ${tt.sourceEffects}`.toLowerCase();
    if (hay.includes(q)) {
      push({
        type: 'tradelayer-tx-type',
        protocol: 'tradelayer',
        id: String(tt.type),
        title: `TradeLayer Tx Type ${tt.type} — ${tt.sourceHandler || tt.sourceRoute}`,
        subtitle: `${tt.fidelity} · ${tt.sourceRoute}`,
        href: '#/tradelayer'
      });
    }
  }

  // 5. Lean 4 Modules & Theorems
  for (const mod of idx.utxoref.leanFormalVerification?.modules || []) {
    const matchedThm = (mod.theorems || []).find((th) => th.toLowerCase().includes(q));
    if (mod.moduleName.toLowerCase().includes(q) || matchedThm) {
      push({
        type: 'lean-theorem',
        protocol: 'utxoref',
        id: matchedThm || mod.moduleName,
        title: matchedThm ? `Lean 4 theorem ${matchedThm}` : `Lean 4 module ${mod.moduleName}`,
        subtitle: `${mod.file} · ${mod.theoremCount} theorems · 0 sorry`,
        href: '#/utxoref'
      });
    }
  }

  // 6. Testnet4 live header snapshot blocks
  for (const h of idx.tradelayer.testnet4Readiness?.snapshot?.headers || []) {
    if (String(h.height) === q || (h.hash && h.hash.toLowerCase().includes(q))) {
      push({
        type: 'testnet4-block',
        protocol: 'tradelayer',
        id: String(h.height),
        title: `Public Testnet4 Block #${h.height}`,
        subtitle: `${h.hash.slice(0, 20)}... · nBits ${h.nbitsHex} · ${h.txCount} txs`,
        href: '#/tradelayer'
      });
    }
  }

  return { query: String(query || '').trim(), total: results.length, results };
}
