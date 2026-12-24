# LayerExplorer v4.0.0-rc1 — Independent Release Qualification Report (`LAYEREXPLORER-V4-02`)

- **Repository / PR:** `patrickdugan/layerexplorer` PR #1 (`v4/unified-zk-explorer` → `master`)
- **Starting Baseline Audited:** `f888c3b1e2e16e23c3fdfed3edf91686be58b4f3`
- **Target Domain (Read-Only Verified):** `layerexplorer.com`
- **Release Qualification Verdict:** **REPRODUCIBLE NON-PRODUCTION RELEASE CANDIDATE (`v4.0.0-rc1`)**
- **Explicit Boundaries:** `productionQualified: false` · `mainnetFundedVerdictBinding: false` · `tradelayerPublicTestnet4Qualified: false` · `fullWhirL1ScriptVerified: false` · **No deployment, no DNS change, no merge, no live funds, and no network transactions were executed.**

---

## 1. Executive Summary

An independent clean-checkout replay, upstream receipt cross-check, static/offline browser QA pass, and read-only public hosting audit were completed against PR #1 (`f888c3b1`).

1. **Clean-Checkout Baseline Replay (`f888c3b1`):** Passed `9/9` unit/server/verifier tests, `VERIFY_DIST=PASS`, and byte-identical static builds (`13` files).
2. **Provenance & Honesty Audit:** Independent line-by-line verification against pinned upstream commits (`TradeLayer-Rust@a67ffa7f`, `TradeLayer-Rust@fc87c6b4`, `SatsHedgeZero@c6e99c5a`, `UTXO-Ref@58d995a0`) and live `mempool.space/testnet4` exposed **7 concrete provenance/honesty defects (P1–P7)** plus **2 static/offline packaging gaps** (external Google Fonts CDN dependency and non-JSON `/api/health` handling under Netlify SPA fallback). All **9** defects were fixed, verified by a new standalone provenance auditor (`84/84` strict upstream checks PASS), and covered by expanded automated tests (`13/13` PASS).
3. **Browser QA (Pure Static `dist/` Mode — Zero `/api/*` Backend):** Desktop (`1280×800`), mobile (`390×844` across all 6 routes, `374.67px <= 390px` zero horizontal overflow), direct SPA pathname routing + explicit `404` page, accessibility checks, `503` unavailable-snapshot recovery, live Testnet4 `HTTP 404` graceful degradation, and zero-network pure-JS cryptographic verification all passed with `0` console/page errors and `0` external CDN requests.
4. **Public Domain & Hosting Audit (Read-Only):** `layerexplorer.com` and `www.layerexplorer.com` currently resolve to `172.81.181.19` (`TTL=86400s`, OnlyDomains NS), serving Ubuntu's default `Welcome to nginx!` on HTTP and failing HTTPS with a **TLS hostname mismatch** (`CN=api.layerwallet.com`). Legacy `layerexplorer.netlify.app` returns `HTTP 404`. Public launch is blocked on TLS/vHost provisioning or DNS cutover.

---

## 2. Independent Provenance Cross-Check & Remediations (P1–P7)

Every transaction (`20` indexed), ZK proof suite (`11`), Testnet4 header (`20`), and Lean 4 module (`11` modules / `282` theorems / `2` axioms / `0` `sorry`) was cross-checked directly against its pinned upstream commit and (for public Testnet4 entries) against live `mempool.space/testnet4`.

### Canonical Network Taxonomy (Enforced by `scripts/audit_provenance.mjs`)

| Canonical Network ID | UI Badge | Public Chain? | Scope & Evidence Boundary |
|---|---|---|---|
| `public-bitcoin-testnet4` | `PUBLIC TESTNET4` | Yes (valueless tBTC4) | TradeLayer headers `#168,015..#168,034` **100% match** live `mempool.space/testnet4`. SatsHedgeZero historical txids currently return **HTTP 404** (`#162,905` canonical; `#162,934` reorged). |
| `isolated-bip325-signet` | `ISOLATED SIGNET` | No (`connections=0`) | TradeLayer 1,000-block campaign & 6-proof WHIR V3 custody (`Core 31.1`, `-acceptnonstdtxn=0`). Off-chain WHIR-gated Espresso signer quorum. |
| `local-bitcoin-regtest` | `LOCAL REGTEST` | No (`connections=0`) | TradeLayer Core 31.1 P2A/CPFP rehearsal, SatsHedgeZero Core 33k Nova clearing (`#121`), and UTXO-Ref BitVM3 36,387-leaf Taproot bond slashing (4/4 paths). |
| `offline-verification-corpus` | `OFFLINE CORPUS` | No (zero broadcast) | Offline WHIR/Nova/Cairo-Stwo/Shinigami proof receipts and Lean 4 formal verification corpus. |

### Seven Provenance & Honesty Defects Remediated Since `f888c3b1`

| ID | Protocol | Defect Found in `f888c3b1` | Remediation in `v4.0.0-rc1` |
|---|---|---|---|
| **P1** | TradeLayer | Six Signet `OP_RETURN` milestone anchors carried invented `vsize: 141` and `feeSats: 282` not present in `testnet_1000block_whir_liquidation_report.json`. | Set to `null`; UI renders `vsize n/r`. Verified verbatim against `a67ffa7f`. |
| **P2** | Lightninger | `SHZIDX01` anchor carried invented `vsize: 162, feeSats: 250`; Core 33k clearing carried invented `feeSats: 1000` and omitted block `#121` / hash `51062e13...`. | Aligned verbatim to `clearing_33k_core_nova_receipt.json` and `explorer_beta_status_receipt.json`. |
| **P3** | Lightninger | `venuePlumbing` synthesized `oraclePackets` (`seq 1041..1043`) and `slotUs` timestamps absent from upstream receipts. | Removed synthetic rows; displays verbatim FROST quorum, HFT coalescer, and funded DLC UTXO receipts with `provenance: "derived-from-evidence-snapshot"` and `liveVenueConnected: false`. |
| **P4** | Lightninger | All 5 historical Testnet4 txids (`c9136b4e...`, `2fc1511c...`, `ca258b44...`, `2ac7713e...`, `7246cb0a...`) currently return `HTTP 404` on `mempool.space/testnet4`; anchor `#162,934` (`0000000040e64500...`) was reorged (`canonical = 00000000a04a7482...`). | Added `publicChainStatus`, `publicChainAuditNote`, prominent disclosure banner, and `PUBLIC MEMPOOL 404` / `ANCHOR REORGED · TX 404` badges. |
| **P5** | TradeLayer | Local Core 31.1 P2A/CPFP rehearsal used ambiguous `local-testnet4-policy-rehearsal` label. | Re-labeled strictly to canonical `local-bitcoin-regtest` (`LOCAL REGTEST`). |
| **P6** | All | ZK proofs table conflated client-side live JS re-verification with upstream receipt acceptance and carried estimated `securityBits` where unmeasured. | Split `CLIENT VERIFIED` (`verifiedByClientNow: true`, 2 suites) vs `UPSTREAM RECEIPT` (9 suites) and retained numeric `securityBits` only where upstream receipts record them. |
| **P7** | UTXO-Ref | `utxoref-shinigami-virtual-cet` summary implied all 3 brackets (`17`, `101`, `1,001`) were proved; upstream receipts show `17` verified (`9,307,296 B`, `verifierExitCode: 0`) while `101` and `1,001` are unproved input manifests (`proofSha256: null`, `verified: false`). | Updated title, summary, `proofBytes`, and status badge to honestly report **`PARTIAL (1/3 VERIFIED)`**. |

### Additional Static / Offline Hardening Fixes

- Removed external Google Fonts CDN `<link>` tags from `web/index.html`, enforced zero-CDN check in `scripts/verify_dist.mjs`, and tightened `netlify.toml` CSP (`style-src 'self' 'unsafe-inline'`, `font-src 'self'`).
- Hardened `/api/health` detection in `web/app.js` to verify `Content-Type: application/json` before parsing JSON (eliminates console errors under Netlify `/* /index.html 200` SPA fallback).
- Added deterministic `dist/release-checksums.json` (zero wall-clock timestamp inside build step), `--out <dir>` flag to `scripts/build_static.mjs`, dual hash + pathname SPA routing, explicit `404 — Route Not Found` page, freshness/staleness banner (`snapshotStaleAfterDays: 7`), `online`/`offline` listeners, and graceful `503` snapshot-unavailable recovery card.
- Fixed a regex edge case in `scripts/ingest_ecosystem.mjs` (`scrubObject`) where `[A-Z]:/` matched `https://` (`s:/`) and added URL integrity checks across all `sourcePins`, `sourceUrl`, and `explorerUri` fields in `scripts/audit_provenance.mjs`.
- Added `.gitattributes` enforcing `eol=lf` across all text/JSON/JS/CSS/HTML/SVG files plus LF normalization inside `scripts/build_static.mjs` after the independent Windows clean-checkout replay revealed `core.autocrlf=true` altered `data/*.json` SHA-256 digests relative to Linux CI.

---

## 3. Static Artifact Provenance, Data Refresh & Verification Receipts

### Data Refresh & Staleness Model

- **Build-time ingestion (manual, pinned):** `npm run ingest` reads pinned commits from sibling repos (`TradeLayer-Rust`, `SatsHedgeZero`, `UTXO-Ref`), runs pure-JS cryptographic verification during ingestion (6-proof WHIR V3 12-bridge check + KoalaBear fold), scrubs all local host paths/secrets, and writes SHA-256 checksums of all four datasets into `data/manifest.json` (`dataFileSha256`) alongside `ingestedAtUtc` and `snapshotStaleAfterDays: 7`.
- **Runtime behavior:**
  - **Static mode (Netlify / Nginx):** Serves `dist/` with zero backend. Displays `STATIC SNAPSHOT MODE · Pinned snapshot: <UTC>` and warns automatically (`[STALE >7d]`) once the snapshot ages past 7 days. All pure-JS verifiers run 100% locally offline (`0` network calls). Optional on-demand Testnet4 transaction lookups query `mempool.space/testnet4` only when clicked and degrade gracefully on `HTTP 404` or offline failure.
  - **Live Node server mode (`npm start`):** Serves `/api/*`, `/api/stream` SSE, optional `LIGHTNINGER_API_URL` proxy, and live Testnet4 tip polling; explicitly flags degraded/unreachable live upstream probes in `#freshness-bar`.

### Automated Verification Receipts (`v4.0.0-rc1`)

| Check | Command | Result |
|---|---|---|
| Unit, API, Crypto, Provenance & Static Tests | `npm test` | **PASS — 13 / 13 tests (0 failures)** |
| Strict Upstream Cross-Check Auditor | `node scripts/audit_provenance.mjs --strict-upstream` | **PASS — 84 / 84 checks (`tradelayer`, `lightninger`, `utxoref` all cross-checked)** |
| Deterministic Static Build | `npm run build` (verified across 2 isolated temp `--out` runs) | **PASS — 13 files + `release-checksums.json`, `476,107 B`, byte-identical** |
| Dist Verification & Scrub Gate | `node scripts/verify_dist.mjs` | **`VERIFY_DIST=PASS` (0 runtime deps, 0 CDN URLs, 13/13 SHA-256 verified, 100% scrubbed)** |

Full SHA-256 checksums for all `13` built static files, `dist/release-checksums.json`, `3` QA screenshots, and `14` core source files are committed in [`fixtures/release_checksums.json`](../fixtures/release_checksums.json). Full machine-readable qualification receipts are committed in [`fixtures/release_qualification_receipt.json`](../fixtures/release_qualification_receipt.json).

Key static bundle checksums (`dist/`):
- `dist/release-checksums.json`: `c638962e164d0f0603a0b7975ee9bb6ebe4d0591e123a1001458dd18c8109dba`
- `dist/index.html` (`4,589 B`): `5632fe540d4a38bc48f61944929e7e3074669c2a03dbedbc2d4687344ea7543b`
- `dist/app.js` (`93,746 B`): `9596e9931501f411766763720f955a0b6a33ba278a043c17cf3c64f5284a28bd`
- `dist/styles.css` (`17,754 B`): `4b3a8a9fc6012aaffdcc626caf5fd03c69d43e36925e058b836d16d7246bcfa5`
- `dist/lib/verifiers.mjs` (`26,899 B`): `737daa02517d2fb9bb6a529bdd2e80f460b47a2adad68517550d00c0e6afc5c2`
- `dist/data/manifest.json` (`3,947 B`): `6562cef7e817e62d9239085de87d3de11dd3cb9e4aaec20e4b28a00cf475c74c`

---

## 4. Browser QA Summary (Pure Static `dist/` Host — Zero `/api/*` Backend)

Tested against a local static host serving strictly `dist/` with Netlify-identical `/* → /index.html` (`HTTP 200`) fallback and zero `/api/*` backend:

| QA Area | Observed Result |
|---|---|
| **Desktop Boot (`1280×800`)** | **PASS** — Pill: `STATIC CLIENT VERIFIER`; Freshness bar: `STATIC SNAPSHOT MODE`; `0` console/page errors; `0` failed requests; `0` external origin requests. |
| **Direct SPA Pathname & 404** | **PASS** — `/zk-proofs` renders cleanly via direct pathname; `/does-not-exist` renders explicit `404 — Route Not Found` page with return link. |
| **Live Verifier & Tamper Drill** | **PASS** — `12/12` WHIR V3 cross-proof bridges + 3 signers PASS; 1-bit tamper in bridge #4 (`statement_digest`) fails closed red; Shinigami renders `PARTIAL (1/3 VERIFIED)`. |
| **Mobile Layout (`390×844`)** | **PASS** — All 6 routes (`#/`, `#/tradelayer`, `#/lightninger`, `#/zk-proofs`, `#/utxoref`, `#/verify`) measure `374.67px <= 390px` (zero horizontal overflow). Tap targets: `.nav-link` `42.75px`, `.tab-btn`/`.btn` `38px` (meets WCAG 2.2 AA `24px`; noted below `44px` AAA target). |
| **Accessibility** | **PASS** — `.skip-link[href="#app-root"]`, `aria-current="page"` on active nav link across all 6 routes, `role="tablist"`/`role="tab"`/`aria-selected`, `aria-live="polite"` status regions, keyboard `/` search focus + `Escape` blur, alt/aria labels verified. |
| **Failure & Offline States** | **PASS (with harness note)** — Simulated HTTP `503` on `/data/*.json` renders graceful `Data Unavailable / Offline Error` card with `Retry Loading Snapshot` and recovers cleanly when restored. Clicking `Live Check on Public Testnet4` on `c9136b4e...` gracefully reports `HTTP 404` with `0` uncaught errors. Clicking `Verify Lab` + running both WHIR V3 and KoalaBear verifiers added **`0` network requests**. *(Harness note: `webview_browser` does not expose `context.setOffline(true)` to fire a synthetic browser `offline` event; `window.offline`/`online` listeners and `navigator.onLine` guards are implemented in `web/app.js` and covered by static review.)* |

### Captured QA Screenshots

| View | Artifact | SHA-256 Prefix |
|---|---|---|
| Desktop `1280×800` — Lightninger Testnet4 404/Reorg Disclosure & Static Snapshot Bar | [`01-desktop-lightninger-testnet4-audit.png`](qa-screenshots/01-desktop-lightninger-testnet4-audit.png) | `38d52c62e98b…` |
| Mobile `390×844` — Overview Responsive Layout (Zero Overflow) | [`02-mobile-390x844-overview.png`](qa-screenshots/02-mobile-390x844-overview.png) | `26bc4037cf0f…` |
| Desktop `1280×800` — Verify Lab Pure-JS Verifiers (Zero Network Requests) | [`03-desktop-static-verify-lab-zero-net.png`](qa-screenshots/03-desktop-static-verify-lab-zero-net.png) | `f6828a29f6ae…` |

---

## 5. Read-Only Public Domain & Hosting Audit (`layerexplorer.com`)

Performed strictly read-only (DNS queries + HTTP/HTTPS `HEAD`/`GET` + TLS certificate inspection; **zero changes made**):

- **Authoritative DNS:** `ns1.onlydomains.com`, `ns2.onlydomains.com`, `ns3.onlydomains.com`
- **Active Records:**
  - `layerexplorer.com` `A` → **`172.81.181.19`** (`TTL = 86400s` / 24 hours)
  - `www.layerexplorer.com` `A` → **`172.81.181.19`** (`TTL = 86400s` / 24 hours)
  - `AAAA`: none · `CNAME`: none · `CAA`: none
- **HTTP (`:80`) Observation:** Both apex and `www` return `HTTP 200 OK` from `nginx/1.24.0 (Ubuntu)` serving the default Ubuntu stub page **`Welcome to nginx!`**.
- **HTTPS (`:443`) Observation:** **FAILS TLS verification (`CERTIFICATE_VERIFY_FAILED: Hostname mismatch`)** on both `layerexplorer.com` and `www.layerexplorer.com`. Port 443 presents a Let's Encrypt certificate (`CN=api.layerwallet.com`, `SAN=['api.layerwallet.com', 'testnet-api.layerwallet.com']`, valid `2026-10-12` → `2027-01-10`, SHA-256 prefix `ac0831a4a321…`).
- **Legacy Netlify Host:** `https://layerexplorer.netlify.app/` returns **`HTTP 404 Not Found`** (disconnected; stale badge removed from `README.md`).

---

## 6. Deployment & Rollback Checklist (Prepared Only — NOT Executed)

> **Pre-Flight Prerequisite (Both Options):** Wait for human review & explicit approval to merge PR #1 (`v4/unified-zk-explorer` → `master`), build `dist/` from the approved commit (`npm run check`), and verify `dist/release-checksums.json` matches `fixtures/release_checksums.json`.

### Option A: Deploy Static `dist/` to Existing Ubuntu Nginx Host (`172.81.181.19`) — Zero DNS Change

1. **Snapshot current Nginx state (for rollback):**
   - Back up `/etc/nginx/sites-available/`, `/etc/nginx/sites-enabled/`, and `/var/www/html` into `/var/backups/layerexplorer-pre-v4-$(date -u +%Y%m%dT%H%M%SZ)/`.
2. **Stage immutable release directory:**
   - Upload verified `dist/` to `/var/www/layerexplorer/releases/v4.0.0-rc1/` and verify every file against `release-checksums.json` (`sha256sum` check).
   - Point symlink `/var/www/layerexplorer/current` → `/var/www/layerexplorer/releases/v4.0.0-rc1/`.
3. **Configure Nginx vHost (`/etc/nginx/sites-available/layerexplorer.com`):**
   - Set `server_name layerexplorer.com www.layerexplorer.com;` and `root /var/www/layerexplorer/current;`.
   - Configure SPA fallback: `location / { try_files $uri $uri/ /index.html; }`.
   - Mirror `netlify.toml` security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, strict offline-safe `Content-Security-Policy`, and `Cache-Control: no-cache` on `/index.html` and `/data/*.json`).
   - Run `sudo nginx -t` (verify zero impact on `api.layerwallet.com` / `testnet-api.layerwallet.com` vHosts!).
4. **Provision TLS certificate (resolves `HOSTING-TLS-01`):**
   - Run `sudo certbot --nginx -d layerexplorer.com -d www.layerexplorer.com --redirect` (confirm HTTP→HTTPS redirect and auto-renewal timer `systemctl status certbot.timer`).
5. **Post-Deploy Verification Smoke Checks:**
   - `curl -fsSI https://layerexplorer.com/` → `HTTP/2 200`, valid TLS SAN covering `layerexplorer.com` & `www.layerexplorer.com`.
   - `curl -fsS https://layerexplorer.com/release-checksums.json` matches expected SHA-256.
   - `curl -fsSI https://layerexplorer.com/zk-proofs` → `HTTP/2 200` (`text/html`).
   - Verify `https://api.layerwallet.com/` and `https://testnet-api.layerwallet.com/` remain completely unaffected.
6. **Rollback (Option A — `< 30 seconds`):**
   - Switch symlink `/var/www/layerexplorer/current` back to previous release (or remove `layerexplorer.com` symlink from `/etc/nginx/sites-enabled/` and restore backed-up Nginx config), run `sudo nginx -t && sudo systemctl reload nginx`.

### Option B: Cutover to Netlify Static Hosting (`netlify.toml` Already Ready)

1. **At least 24 hours before cutover:** Lower `layerexplorer.com` and `www.layerexplorer.com` DNS TTL in OnlyDomains from `86400s` → `300s`.
2. **Create & verify Netlify preview deploy:** Connect `patrickdugan/layerexplorer`, set build command `npm run build` and publish dir `dist` (read automatically from `netlify.toml`), verify preview URL checksums (`release-checksums.json`) and CSP headers.
3. **DNS Cutover & TLS:** Add custom domains `layerexplorer.com` + `www.layerexplorer.com` in Netlify, update OnlyDomains `A`/`ALIAS` + `CNAME` per Netlify instructions, verify Let's Encrypt certificate issuance, and run the smoke checks from Option A Step 5.
4. **Rollback (Option B):**
   - **App-only rollback (`< 5 seconds`):** Click "Publish deploy" on prior verified build in Netlify Deploys UI (or `git revert` on `master`).
   - **DNS rollback (`<= 5 minutes` with 300s TTL):** Restore `A` records for `layerexplorer.com` and `www.layerexplorer.com` back to `172.81.181.19` in OnlyDomains.

---

## 7. Remaining Blockers (Explicit)

1. **`HOSTING-TLS-01` (Deployment Blocker):** `172.81.181.19` serves Ubuntu's default `Welcome to nginx!` on HTTP and a mismatched TLS cert (`CN=api.layerwallet.com`) on HTTPS; `layerexplorer.netlify.app` returns `404`. Valid TLS + vHost configuration (or Netlify cutover with pre-cutover TTL reduction) is required before public go-live.
2. **`DATA-REFRESH-01` (Operational Limitation):** Pinned datasets under `data/` are static snapshots refreshed manually via `npm run ingest` from local checkouts. There is no scheduled refresh workflow or live connected `shz-hftd` / TradeLayer RPC backend yet; snapshots older than 7 days trigger a visible stale warning.
3. **`SHZ-TESTNET4-01` (Public Chain Evidence):** Historical SatsHedgeZero Testnet4 txids currently return `HTTP 404` on `mempool.space/testnet4` and anchor `#162,934` was reorged. Fresh confirmed public Testnet4 transactions are required if live public-chain settlement verification is desired.
4. **`TL-TESTNET4-01` (Protocol Scope):** TradeLayer-Rust remains unqualified for public Bitcoin Testnet4 (`GAP-T4-01..08` open in PR #165) and uses off-chain 6-proof WHIR-gated Espresso signer quorum custody on isolated BIP-325 Signet rather than Bitcoin L1-enforced WHIR proof verification.
5. **`UTXOREF-SHINIGAMI-01` (Proof Completeness):** Two of three Shinigami-Stwo virtual CET receipts (`101` and `1,001` outcomes) are unproved input manifests (`verified: false`); Bitcoin L1 Tapscript enforcement in UTXO-Ref covers the 7,144-gate claim-binding + 31-bit KoalaBear fold bond on local regtest while the full 6.89B-gate WHIR verifier remains off-chain.
