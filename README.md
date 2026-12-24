# LayerExplorer (`layerexplorer.com` v4.0.0-rc1)

Unified, zero-dependency block, trade, and zero-knowledge proof explorer for:

1. **TradeLayer (`TradeLayer-Rust`)** — On-chain isolated BIP-325 Signet settlements, 1,000-block random-walk oracle (`0.01%..0.10%/block`) & live long/short liquidations, all 37 canonical transaction type routes, 6-proof pure-CPU Spartan-WHIR V3 custody receipts, local Core 31.1 regtest P2A/CPFP package rescues, and read-only Public Bitcoin Testnet4 BIP94 header telemetry.
2. **Lightninger (`SatsHedgeZero`)** — Historical public Bitcoin Testnet4 3-party Nova atomic clearing & Bob-offline MNR-03 receipts (explicitly annotated where public Testnet4 txids return HTTP 404 or anchor blocks reorged), local Core regtest 33k-row Nova clearing, evidence-derived venue provenance summary, HFT engine benchmarks (`28,217 signed intents/s`, `161 µs` p50), and the theorem-backed WHIR soundness release gate (`UniqueDecoding` / `JohnsonBound`, rejecting `CapacityBound`).
3. **UTXO-Ref & BitVM3** — Local Bitcoin Core 31.1 regtest NUMS Taproot BitVM3 WHIR proof-dispute bond (`36,387` leaves, zero DLCs: honest CSV=6 timeout settlement + 3 L1 disprove-leaf slashing transactions), Full-WHIR L1 engineering budget (`7,144` vs `~6.89 × 10⁹` gates), Ark ZK Miniscript & Shinigami Virtual CET proofs, and all `282` kernel-checked Lean 4 theorems (`0` `sorry`, strictly `2` axioms).

## Dual-Mode Zero-Dependency Architecture

- **Live Full-Stack Server (`npm start` → `http://127.0.0.1:4100`):** Pure Node.js 20+/22 ESM HTTP + SSE server with REST API (`/api/*`), live cryptographic verifier endpoints (`POST /api/verify/*`), Server-Sent Events (`/api/stream`), and optional read-only upstream connectors (`MEMPOOL_TESTNET4_API`, `TRADELAYER_RPC_URL`, `LIGHTNINGER_API_URL`, `UTXOREF_RPC_URL`).
- **Static Deployment (`npm run build` → `dist/`, deterministic `dist/release-checksums.json`, zero external CDN/font requests):** Deployable to either the existing Ubuntu `nginx/1.24.0` VPS currently serving `layerexplorer.com` (`172.81.181.19`, once TLS for `layerexplorer.com` is provisioned) or Netlify (`netlify.toml`). Every page, search query, SVG chart, and pure-JS cryptographic verification/tamper test works 100% client-side offline.

## Quick Start & Verification

```bash
# Run all unit, verifier, provenance, static/offline, and HTTP+SSE API tests
npm test

# Run full release verification (tests + deterministic build + dist checksum/scrub + provenance audit)
npm run check

# Start the live Node.js explorer & verifier server (default http://127.0.0.1:4100)
npm start

# Optional: refresh scrubbed datasets from sibling local checkouts & verify strict upstream parity
npm run ingest
node scripts/audit_provenance.mjs --strict-upstream
```

## Release Qualification & Hosting Audit

See [`docs/RELEASE_QUALIFICATION_REPORT.md`](docs/RELEASE_QUALIFICATION_REPORT.md) for the independent clean-checkout replay, field-by-field provenance cross-check, desktop/mobile/offline/a11y browser QA, read-only `layerexplorer.com` DNS/TLS audit, non-executed deployment/rollback checklist, SHA-256 checksums, and remaining blockers.

## Explicit Qualification & Honesty Boundaries

- **TradeLayer WHIR V3 (`TradeLayer-Rust` PR #164):** Isolated local BIP-325 challenge-51 Signet; off-chain 6-proof WHIR-gated Espresso signer quorum (`bitcoin_l1_script_enforced_proof_verification = false`, `public_testnet4_qualified = false`).
- **Lightninger (`SatsHedgeZero`):** Historical public Testnet4 receipts (`c9136b4e...`, `ca258b44...`, `7246cb0a...` currently return HTTP 404 on `mempool.space/testnet4`; anchor `#162,934` reorged) + local Core regtest (`production_ready = false`).
- **UTXO-Ref BitVM3 (`UTXO-Ref` PR #17):** Local Core 31.1 regtest NUMS Taproot slashing for 7,144-gate WHIR claim-binding + 31-bit KoalaBear fold + wire equivocation (`fullWhirL1ScriptVerified = false`, `productionQualified = false`).
