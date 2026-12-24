# LayerExplorer (`layerexplorer.com` v4.0.0)

[![Netlify Status](https://api.netlify.com/api/v1/badges/aa779194-82e4-4174-904a-1d84fd905904/deploy-status)](https://app.netlify.com/sites/layerexplorer/deploys)

Unified, zero-dependency block, trade, and zero-knowledge proof explorer for:

1. **TradeLayer (`TradeLayer-Rust`)** — On-chain Signet/Testnet4 settlements, 1,000-block random-walk oracle (`0.01%..0.10%/block`) & live long/short liquidations, all 37 canonical transaction type routes, 6-proof pure-CPU Spartan-WHIR V3 custody receipts, and Public Bitcoin Testnet4 BIP94 + P2A/CPFP readiness telemetry.
2. **Lightninger (`SatsHedgeZero`)** — Live public Bitcoin Testnet4 3-party Nova atomic clearing & Bob-offline MNR-03 settlements, 5-stage fill provenance pipeline (`FROST Oracle Packet → Fill Binding → 100 ms Batch → Nova/WHIR → Clearing Waterfall`), HFT engine benchmarks (`28,217 signed intents/s`, `161 µs` p50), and the theorem-backed WHIR soundness release gate (`UniqueDecoding` / `JohnsonBound`, rejecting `CapacityBound`).
3. **UTXO-Ref & BitVM3** — Live Bitcoin Core 31.1 NUMS Taproot BitVM3 WHIR proof-dispute bond (`36,387` leaves, zero DLCs: honest CSV=6 timeout settlement + 3 L1 disprove-leaf slashing transactions), Full-WHIR L1 engineering budget (`7,144` vs `~6.89 × 10⁹` gates), Ark ZK Miniscript & Shinigami Virtual CET proofs, and all `282` kernel-checked Lean 4 theorems (`0` `sorry`, strictly `2` axioms).

## Dual-Mode Zero-Dependency Architecture

- **Live Full-Stack Server (`npm start` → `http://127.0.0.1:4100`):** Pure Node.js 20+/22 ESM HTTP + SSE server with REST API (`/api/*`), live cryptographic verifier endpoints (`POST /api/verify/*`), Server-Sent Events (`/api/stream`), and optional read-only upstream connectors (`MEMPOOL_TESTNET4_API`, `TRADELAYER_RPC_URL`, `LIGHTNINGER_API_URL`, `UTXOREF_RPC_URL`).
- **Static Netlify Deployment (`npm run build` → `dist/`, configured via `netlify.toml`):** Ships scrubbed JSON snapshots (`dist/data/*.json`) plus the identical isomorphic pure-JS verifiers (`dist/lib/verifiers.mjs`) so every page, search query, SVG chart, and live cryptographic verification/tamper test works 100% client-side with zero backend required.

## Quick Start

```bash
# Run all unit, cryptographic verifier, API, and static-build tests
npm test

# Start the live Node.js explorer & verifier server (default http://127.0.0.1:4100)
npm start

# Build the static Netlify bundle for layerexplorer.com into ./dist
npm run build

# Optional: refresh scrubbed datasets from local sibling checkouts
npm run ingest
```

## Explicit Qualification & Honesty Boundaries

- **TradeLayer WHIR V3 (`TradeLayer-Rust` PR #164):** Isolated local BIP-325 challenge-51 Signet; off-chain 6-proof WHIR-gated Espresso signer quorum (`bitcoin_l1_script_enforced_proof_verification = false`, `public_testnet4_qualified = false`).
- **Lightninger (`SatsHedgeZero`):** Public Bitcoin Testnet4 (valueless tBTC4) & Core regtest clearing receipts (`production_ready = false`).
- **UTXO-Ref BitVM3 (`UTXO-Ref` PR #17):** Bitcoin Core 31.1 regtest NUMS Taproot slashing for 7,144-gate WHIR claim-binding + 31-bit KoalaBear fold + wire equivocation (`fullWhirL1ScriptVerified = false`, `productionQualified = false`).
