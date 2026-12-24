/**
 * LayerExplorer v4 Optional Live Read-Only Upstream Connectors
 *
 * Fail-closed, read-only, short-TTL cached adapters for:
 *   - Public Bitcoin Testnet4 API (mempool.space/testnet4/api)
 *   - Optional TradeLayer JSON-RPC (TRADELAYER_RPC_URL)
 *   - Optional Lightninger / SHZ Venue API (LIGHTNINGER_API_URL)
 *   - Optional UTXORef Espresso RPC (UTXOREF_RPC_URL)
 */

const MEMPOOL_T4_BASE = (process.env.MEMPOOL_TESTNET4_API || 'https://mempool.space/testnet4/api').replace(/\/$/, '');
const CACHE_TTL_MS = 15_000;
const cache = new Map();

async function cachedFetch(key, fetcher, ttlMs = CACHE_TTL_MS) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.val;
  const val = await fetcher();
  cache.set(key, { ts: Date.now(), val });
  return val;
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export function getConnectorStatus() {
  return {
    mempoolTestnet4: { configured: true, mode: 'read-only-public', base: MEMPOOL_T4_BASE },
    tradelayerRpc: { configured: Boolean(process.env.TRADELAYER_RPC_URL), mode: process.env.TRADELAYER_RPC_URL ? 'live-rpc' : 'indexed-snapshot' },
    lightningerVenue: { configured: Boolean(process.env.LIGHTNINGER_API_URL), mode: process.env.LIGHTNINGER_API_URL ? 'live-venue-proxy' : 'indexed-evidence' },
    utxorefRpc: { configured: Boolean(process.env.UTXOREF_RPC_URL), mode: process.env.UTXOREF_RPC_URL ? 'live-rpc' : 'indexed-receipts' }
  };
}

export async function fetchLiveTestnet4Tip() {
  return cachedFetch('t4:tip', async () => {
    const [heightRes, hashRes, feesRes] = await Promise.all([
      fetchWithTimeout(`${MEMPOOL_T4_BASE}/blocks/tip/height`),
      fetchWithTimeout(`${MEMPOOL_T4_BASE}/blocks/tip/hash`),
      fetchWithTimeout(`${MEMPOOL_T4_BASE}/v1/fees/recommended`)
    ]);
    return {
      ok: true,
      network: 'bitcoin-testnet4',
      height: Number(await heightRes.text()),
      hash: (await hashRes.text()).trim(),
      recommendedFees: await feesRes.json(),
      fetchedAtUtc: new Date().toISOString()
    };
  }, 20_000);
}

export async function fetchLiveTestnet4Tx(txid) {
  const clean = String(txid || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error('txid must be 64 lowercase hex characters');
  }
  return cachedFetch(`t4:tx:${clean}`, async () => {
    const res = await fetchWithTimeout(`${MEMPOOL_T4_BASE}/tx/${clean}`);
    const tx = await res.json();
    return {
      ok: true,
      network: 'bitcoin-testnet4',
      txid: tx.txid,
      confirmed: Boolean(tx.status?.confirmed),
      blockHeight: tx.status?.block_height ?? null,
      blockHash: tx.status?.block_hash ?? null,
      blockTime: tx.status?.block_time ?? null,
      size: tx.size,
      weight: tx.weight,
      vsize: Math.ceil((tx.weight || 0) / 4),
      feeSats: tx.fee,
      vinCount: (tx.vin || []).length,
      voutCount: (tx.vout || []).length,
      vout: (tx.vout || []).map((o, i) => ({
        index: i,
        valueSats: o.value,
        scriptPubKeyType: o.scriptpubkey_type,
        address: o.scriptpubkey_address || null
      })),
      explorerUri: `https://mempool.space/testnet4/tx/${clean}`
    };
  }, 30_000);
}

export async function proxyLightningerVenue(subpath) {
  const base = process.env.LIGHTNINGER_API_URL;
  if (!base) return null;
  const cleanPath = String(subpath || '').replace(/^\/+/, '');
  if (!/^api\/(status|trades|explorer\/[a-z0-9/_-]+)$/i.test(cleanPath)) {
    throw new Error('Disallowed Lightninger proxy path');
  }
  const url = `${base.replace(/\/$/, '')}/${cleanPath}`;
  const res = await fetchWithTimeout(url, {}, 5000);
  return res.json();
}
