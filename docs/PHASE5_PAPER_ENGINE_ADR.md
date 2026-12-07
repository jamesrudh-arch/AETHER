# Phase 5 paper-engine architecture decision record

Date: 5 December 2026 (UTC)
Status: accepted for the first local contract increment; not an operational or external-acceptance sign-off.

## Decision

Begin Phase 5 with a pure, paper-only event engine and independently testable boundaries. Do not connect a broker execution API, wallet, payment rail, credentials or real funds. Provider acquisition is read-only and is an input boundary, not an execution boundary.

## Boundaries

1. **Trusted time (`trusted-time.js`)** requires a fresh quorum of independent source IDs, bounded local skew and bounded cross-source spread. It returns no clock value when quorum or consistency is absent. Duplicate source IDs do not increase quorum.
2. **Acquisition (`market-data.js`)** only permits HTTPS GET requests to the exact public Binance/Kraken hosts. It normalizes provider responses into `aether.market.observation` records containing canonical instrument, source/receive time, response digest, endpoint/method provenance and explicit quality. Adapter output is `unverified` by default because a mocked or unreviewed response is not external evidence.
3. **Strategy (`strategy.js`)** consumes validated trusted observations, requires fresh independent source agreement and returns `NO_TRADE` for insufficient, stale, conflicting or below-threshold evidence. It cannot submit an order.
4. **Risk (`risk.js`)** independently evaluates a signal against instrument allowlists, cash, position, order-notional and position-notional policy. A failed check returns `NO_TRADE`.
5. **Order (`order.js`)** owns versioned intents and lifecycle/quantity conservation. It does not acquire data or execute fills.
6. **Paper execution/accounting (`paper-engine.js`)** accepts only `mode: paper-only`, serializes dispatch, rejects event-ID/payload reuse, deduplicates identical observations, reserves cash, uses deterministic top-of-book limit fills, rejects shorting and verifies accounting invariants.
7. **Durability (`paper-store.js`)** appends an integrity-checked event line before an atomic state checkpoint. A crash between those operations leaves the previous snapshot and allows journal replay. A malformed trailing journal record is surfaced as recovery-required or an error; it is not silently accepted.
8. **Backup/operation/monitoring (`backup.js`, `paper-operation.js`, `monitoring.js`)** expose explicit authorization, bounded local liveness and paper-only reporting contracts. They do not claim off-host independence or continuous external operation.

## Required acceptance criteria for this increment

- All schemas reject unknown versions and malformed values.
- Insufficient, stale or conflicting observations cannot become a strategy signal or order.
- Duplicate events and observations are idempotent; reused identifiers with changed payloads are conflicts.
- Concurrent dispatch is serialized; an interrupted atomic checkpoint can be recovered from the journal.
- State, order, position and cash invariants fail closed.
- Local reports identify `paper-only` mode and avoid valuation without fresh trusted evidence.
- Automated tests use synthetic responses/times and label their evidence accordingly.

## Deferred acceptance

The following require separate authorized evidence and remain open: genuine Binance/Kraken provider responses, trusted-time source observations, the six Bandit findings with their actual report/source revision, independently hosted backup/recovery receipts, long-duration continuous paper operation, production scheduling/alerting, and any claim of trading performance or suitability. See `docs/PHASE4B_PROGRESS.md` and `docs/PHASE5_PROGRESS.md`.
