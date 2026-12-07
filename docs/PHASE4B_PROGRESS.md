# Phase 4B progress record

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Scope: independent Phase 4B evidence and remediation; this record does not promote unobserved external behavior to acceptance.

**Authoritative cross-phase governance, engineering and acceptance status:** [`PHASE5_GOVERNANCE_ENGINEERING_ACCEPTANCE_REPORT.md`](PHASE5_GOVERNANCE_ENGINEERING_ACCEPTANCE_REPORT.md). Phase 4B remains open; the report is the current source for the authorization hold, artifact reconciliation and exact closure gate.

## Evidence boundary

The latest repository investigation found no Python source, Bandit configuration, Bandit output, six-finding register, Binance/Kraken observation capture, trusted-time observation capture, off-host backup target, recovery receipt or continuous-operation log in the checkout or reachable repository history. GitHub REST issue/PR-comment checks found only the open PR, no Bandit discussion, and GitHub code search returned zero `Bandit` matches for this repository. The six previously reported Bandit findings therefore cannot be identified or remediated from actual source/report evidence in this repository. No finding IDs, affected lines or closure claims are invented here. The missing report/source bundle remains an explicit blocker.

The sandbox's allowed outbound hosts do not include `api.binance.com` or `api.kraken.com`; no provider call was made and no provider response, timestamp, market observation or operational outcome is claimed. A real observation must be captured by an authorized external run and stored with request-free provenance, source timestamp, receive timestamp, normalized payload digest and the exact run/environment record.

## Repository implementation status

| Requirement | Repository code | Automated evidence | External acceptance status |
|---|---|---|---|
| Six Bandit findings | Not identifiable; no Python/report artifact exists | Search/inventory investigation only | **BLOCKED — source and report required** |
| Binance read-only acquisition | `src/core/market-data.js` `createBinanceMarketDataAdapter` uses allowlisted HTTPS public time and book-ticker endpoints, no credentials or write endpoints | Mocked response normalization, endpoint allowlist, timeout/cancellation and symbol/provenance tests in `tests/trading-core.test.mjs` | **NOT EXTERNALLY VERIFIED** |
| Kraken read-only acquisition | `src/core/market-data.js` `createKrakenMarketDataAdapter` uses allowlisted HTTPS public time and ticker endpoints, no credentials or write endpoints | Mocked response normalization, endpoint allowlist, timeout/cancellation and symbol/provenance tests | **NOT EXTERNALLY VERIFIED** |
| Normalization/validation/provenance | Versioned `aether.market.observation` records, canonical instrument field, response digest, provider endpoint/method, bid/ask/last checks, future timestamp and quality checks; adapter output stays `unverified` by default | Invalid/inverted/future/mismatched fixtures; provider-specific normalizer fixtures | **AUTOMATED TESTED ONLY** |
| Trusted time | `src/core/trusted-time.js` requires independent fresh sources, bounded skew, median, monotonicity and fail-closed quorum | Insufficient, stale, conflicting, failed-source and backward-time fixtures | **NOT EXTERNALLY VERIFIED** |
| Off-host backup/recovery | No independently hosted target is configured or reachable; local crash-safe journal/state store is separate Phase 5 work | `src/core/paper-store.js` tests interrupted atomic checkpoint and truncated journal handling locally | **NOT ACCEPTED; independent host and recovery receipt required** |
| Continuous paper operation | No long-duration external run was performed; engine/monitoring contracts are local and paper-only | Concurrency, idempotency, lifecycle, accounting, interrupted-write and report fixtures | **NOT ACCEPTED; continuous run log required** |

## Security and trading boundaries

- Provider adapters are GET-only, HTTPS-only, host-allowlisted and credential-free. They do not expose broker order, wallet, payment or real-funds functionality.
- Market evidence is not a trading signal by itself. `src/core/strategy.js` returns `NO_TRADE` for insufficient, stale or conflicting evidence; `src/core/risk.js` rejects non-ready evidence and fails closed on limits, cash and position availability.
- `src/core/paper-engine.js` enforces `mode: paper-only`, durable event idempotency, serialized dispatch, deterministic top-of-book fills, no shorting, accounting invariants and explicit recovery states.
- `src/core/paper-store.js` writes an append journal before an atomic state checkpoint and replays an uncheckpointed event after an interrupted write. This is local recovery behavior, not off-host durability.
- Tests use injected response doubles and synthetic timestamps. They are not provider observations, device evidence, trusted external timestamps or continuous-operation evidence.

## Required next evidence

1. Attach the actual Bandit report and the exact Python/source revision, then remediate only the six observed findings and rerun Bandit.
2. Run the adapters in an authorized environment that can reach both allowlisted public endpoints; preserve raw response hashes and observed UTC timestamps without credentials.
3. Run trusted-time verification against independent authorized sources and preserve the source IDs, sample times, spread/skew and failure cases.
4. Configure an independently hosted backup target under explicit authorization; perform write/read/restore and interrupted-recovery tests, then preserve receipts and host identity.
5. Run the paper engine continuously for a defined duration/cycle count with external process/restart evidence, no live execution path, and a report that distinguishes completed cycles from skipped/error cycles.

Until those artifacts exist, Phase 4B remains **partially implemented / externally unverified**, not accepted.
