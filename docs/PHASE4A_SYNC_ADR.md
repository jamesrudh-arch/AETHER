# ADR: Phase 4A local-only synchronization contracts and conflict state machine

- **Status:** Accepted for Phase 4A implementation
- **Date:** 2026-12-05 UTC
- **Scope:** Local contract validation, deterministic merge decisions, consent/key lifecycle boundaries, export and migration recovery
- **Implementation:** [`src/core/sync.js`](../src/core/sync.js)
- **Fixtures:** [`tests/sync.test.mjs`](../tests/sync.test.mjs)

## Decision

Phase 4A adds a **pure, local-only synchronization contract module**. It defines versioned records and state transitions that can be used by the existing local runtime without introducing a transport, a connector, a server, browser credential access, or an external side effect.

The module is a policy and merge boundary, not a remote synchronization product. It does not call `fetch`, `WebSocket`, `EventSource`, `XMLHttpRequest`, browser credentials, IndexedDB, localStorage or any external service. It never transmits a record. Existing persistence and store ownership remains unchanged.

Synchronization is not an ambient capability:

1. A policy starts local-only, unconfigured, without consent, without a usable key lifecycle and with `syncEnabled: false`.
2. A caller must explicitly configure a local scope.
3. Consent must be requested and then approved with a bounded scope and approval identifier.
4. A key lifecycle must reach `available`; the module accepts only opaque key identifiers and never accepts key bytes.
5. The exact approval identifier, configured scope and enabled policy are required for each operation.
6. Revocation, expiration, key invalidation, key revocation or disablement makes subsequent operations unauthorized.

No default, retry, recovery path or migration path bypasses those gates.

## Context and boundaries

The existing repository has three relevant ownership boundaries:

| Boundary | Owner | Phase 4A responsibility |
| --- | --- | --- |
| Runtime state, hydration, cross-tab merge, memory lifecycle and backup import/export | `src/core/store.js` | Remains the runtime state owner. It is not silently replaced by a second persistence system. |
| IndexedDB/localStorage/memory fallback, checksummed snapshots and recovery | `src/core/persistence.js` | Remains the durable local persistence owner. A future caller must use its existing atomic/previous-snapshot recovery boundary. |
| Record identity, revision ordering, tombstones, corrections, consent, key lifecycle, conflicts, local operations, export and migration metadata | `src/core/sync.js` | Provides pure validation and deterministic transitions. It does not own storage or transport. |

`src/core/memory.js` remains the product-memory semantic owner. The sync contract can represent a memory record, but it does not claim that every existing memory/index/cache path has been converted to a replicated ledger. Downstream propagation and product acceptance remain separate obligations.

### In scope

- Versioned local schemas and fail-closed validation.
- Deterministic revision matching, stale detection, concurrent conflict creation and explicit resolution.
- Tombstones that retain deletion history and block stale resurrection.
- Correction links that identify the superseded revision.
- Consent and key lifecycle states with invalid-transition rejection.
- Prepared/applying/committed/interrupted/failed/recovery-required operation state.
- Deterministic, integrity-checked, key-free export packages.
- Migration metadata with unsupported-version rejection and explicit rollback/recovery states.
- Negative and adversarial behavior fixtures.

### Out of scope and prohibited in Phase 4A

- A sync server, API, connector registry, provider adapter or automatic external transmission.
- Browser credential discovery, token storage, URL-based secret delivery or privileged API keys in a bundle.
- Production authenticated remote synchronization or a claim of end-to-end encryption. The module defines the consent/key boundary; it does not implement cryptography or key management.
- Automatic conflict winners, silent overwrite, stale resurrection or deletion bypass.
- External financial execution, payment services, real-funds accounts or domain-specific execution systems. Such concerns remain outside this local synchronization contract.
- Physical-device, external-provider, mobile Safari or deployment verification. This ADR is repository-local evidence only.

## Versioned contract family

`SYNC_SCHEMA_VERSION` is currently `1`, and `SUPPORTED_SYNC_SCHEMA_VERSIONS` is an explicit allowlist. Every persisted contract has a `schema` and `schemaVersion`. Unknown versions are rejected rather than guessed or downgraded.

The implementation uses bounded identifiers and ISO timestamps. Payloads are plain objects (or `null` only where the operation explicitly permits deletion). Canonical serialization sorts object keys and preserves array order. The local FNV-1a canonical checksum detects accidental/tampered package changes; it is **not** authentication, encryption or a replacement for a cryptographic integrity service.

| Contract | Required semantics |
| --- | --- |
| `aether.sync.identity` | `recordId`, supported `recordType`, and local `scopeId`; one stable identity per logical record. |
| `aether.sync.revision` | `revisionId`, record identity, parent/base revision references, positive `revisionNumber`, writer, operation, payload and payload hash. A revision never changes after it is accepted. |
| `aether.sync.record` | Identity, active/deleted/conflicted state, head revision, complete local revision ledger, tombstones, corrections and conflict history. |
| `aether.sync.tombstone` | Tombstone identity, record identity, deletion revision, parent revision, deletion time, bounded reason and `local-ledger-only` propagation marker. |
| `aether.sync.correction` | Correction identity, correction revision, superseded revision, time, `user-approved` actor and bounded rationale. |
| `aether.sync.conflict` | Conflict identity, kind, open/resolved status, base/current/incoming revision references, timestamps and explicit resolution metadata. |
| `aether.sync.consent` | Versioned state, scope, approval identifier and timestamps; approval is never implied by configuration. |
| `aether.sync.key-lifecycle` | State, opaque internal key references, generation and lifecycle timestamps; no key bytes or secret material. |
| `aether.sync.policy` | Local-only flag, disabled-by-default enablement, explicit configuration, consent and key lifecycle. |
| `aether.sync.operation` | Prepared local merge/resolution request, exact approval, immutable operation hash and explicit execution phase. |
| `aether.sync.export` | Deterministically ordered records, manifest counts/IDs, redacted security summary, migration summary and integrity checksum. |
| `aether.sync.migration` | Source/target version, migration identity, lifecycle state, timestamps and bounded failure metadata. |

All validators reject key-material-shaped fields. Export validation additionally rejects approval identifiers, key identifiers and key-material fields from its security summary. `redactSyncPolicy()` returns state/generation metadata only; it does not return a key identifier or key material.

## Consent state machine

Allowed transitions are deliberately explicit:

```text
not-granted --request(scope)--> requested --approve(scope, approval)--> approved
requested ---------------------> revoked   (explicit revoke)
approved ----------------------> revoked   (explicit revoke)
approved ----------------------> expired   (expiry)
revoked/expired --request------> requested
revoked/expired --reset-------> not-granted
```

Approval requires both a bounded scope and a new approval identifier. A policy update disables synchronization until the caller explicitly enables it again. A consent event never silently enables synchronization.

## Key lifecycle state machine

The module tracks lifecycle state, not secret bytes:

```text
absent --create-requested--> creating --created(opaque keyId)--> available
available --rotate-requested(pending keyId)--> rotating --rotated--> available
available/rotating --revoke--> revoked
available/rotating --invalidate--> invalidated
revoked/invalidated --recover-requested--> recovery-required --rekey-requested--> creating
```

`available` requires an opaque `keyId`; `revoked`, `invalidated` and `recovery-required` expose no current key reference. Key rotation is not an implicit authorization: the policy is disabled by the update and must be explicitly re-enabled. The module never derives, serializes, logs, exports or diagnoses secret key material. Existing local browser persistence is not encrypted at rest; that fact remains visible and is not changed by this contract module.

## Merge and conflict decision procedure

For an incoming revision and a valid record:

1. Validate the schema, record identity, payload hash, parent/base references and revision ordering.
2. If the revision ID is already in the ledger, return `matching` without changing state.
3. If an equivalent base/payload/operation is already present, return `matching` without appending a duplicate.
4. If `baseRevisionId` is exactly the current head and the revision is the next child, apply it. A direct child is the only path that can advance the head.
5. A direct update to a deleted record is rejected with `restore-required`. A restore must name the current tombstone exactly and use the deletion head as its base.
6. Any other valid revision is appended as a non-head conflict candidate, the current head is preserved, and the record enters `conflicted`. No candidate is selected automatically.
7. An open conflict blocks additional writes until it is explicitly resolved.

Conflict kinds are deterministic:

- `creation-conflict` — a different create candidate targets an identity that already has a record.
- `concurrent-update` — another valid branch was based on an older/current-known head.
- `stale-revision` — the incoming base is absent or behind the current head without a deletion-specific condition.
- `deletion-conflict` — the record is deleted or the incoming operation is a delete.
- `correction-conflict` — the incoming revision carries a correction link.

Resolution requires all of: an open conflict, a current head matching the conflict snapshot, an allowed local operation, the exact approved consent identifier, an available key lifecycle when required, and `approved: true`. The caller must choose `accept-incoming` or `keep-current`. Resolution appends a new `resolve` revision containing the chosen revision ID, rejected revision ID, decision and approval metadata; it never edits or removes the original revisions.

## Tombstones and corrections

Deletion appends a revision with `operation: delete`, creates a tombstone and makes the record `deleted`. The tombstone remains in the ledger and the deleted record cannot be updated directly. A stale pre-delete update becomes a `deletion-conflict` and leaves the tombstone in place. This prevents an offline/stale writer from bringing a deleted value back merely by arriving later.

A correction appends a new revision with `operation: correct` and `correctionOf` pointing to the superseded revision. The correction ledger records the same relationship and requires a `user-approved` actor. The previous revision remains auditable but cannot become the head through stale replay. Conflict resolution is the only explicit path that can choose an incoming or current branch, and its choice is recorded.

## Operation, interruption and recovery semantics

Local merge and conflict-resolution operations are represented as:

```text
prepared -> applying -> committed
                    \-> interrupted -> recovery-required -> prepared
                    \-> failed      -> recovery-required -> prepared
prepared/recovery-required -> aborted
```

Only `prepared` operations may execute. An interrupted or failed operation cannot be retried by reusing an `applying` object; it must pass through recovery and increment its attempt. A failed merge produces an explicit failed operation and does not alter the record. A committed operation records its outcome and revision/conflict identity.

Migration metadata follows:

```text
not-started -> prepared -> running -> completed
                             \-> interrupted -> recovery-required -> running
                             \-> failed      -> recovery-required -> running
prepared/recovery-required/failed -> rolled-back
```

`migrateSyncExport()` validates before doing any transformation. Unsupported source/target versions are rejected. The function is pure: it does not replace local state. A storage owner must retain the prior valid snapshot, write a candidate to its existing checksummed/previous-snapshot boundary, validate it, and commit only after success; otherwise it must keep the previous snapshot and record `rolled-back` or `recovery-required` metadata. There is no partial-success claim.

## Export contract

`createSyncExport()` sorts records by `recordId`, includes revision and record counts, and records a sorted manifest of IDs. The security summary contains only consent state, key lifecycle state/generation and the encryption-required flag. It deliberately excludes approval IDs, key IDs, key bytes, credentials and payload-independent diagnostics that could expose secrets. A package is valid only when its canonical checksum and manifest match its content.

Exports are deterministic for the same records, export identity, timestamp and source version. They are suitable for local backup/migration fixtures, not for transmission to a provider. The existing `store.js`/`persistence.js` backup envelope remains the authoritative product backup path until a future integration is separately reviewed.

## Security assumptions and residual risks

- The module is fail-closed on malformed objects, unknown schema versions, unknown lifecycle events, invalid identifiers, cyclic/non-canonical values, key-material-shaped fields, checksum mismatches and unauthorized operations.
- The module assumes its caller protects the in-memory policy object and does not treat an opaque key identifier as secret key bytes.
- No key manager, encryption primitive, remote authentication or server retention policy is implemented here. Therefore this ADR does not claim authenticated remote sync or end-to-end encryption.
- Existing browser persistence is local and not encrypted at rest. The module does not weaken that boundary by adding a transport, but it also does not make plaintext local storage encrypted.
- A future transport must be a separate ADR and must prove authentication, encryption, replay resistance, key revocation, server retention, deletion propagation and external evidence before any remote capability is enabled.
- Logs, diagnostics and exports must use `redactSyncPolicy()` or equivalent summaries; raw revisions, policy objects and operation objects must not be dumped into telemetry.

## Rejected alternatives

1. **Implicit sync when a second tab appears.** Rejected because it violates opt-in consent and makes capability activation non-obvious.
2. **Last-write-wins timestamps.** Rejected because stale clients can overwrite corrections or resurrect deletions and because wall-clock order is not a conflict decision.
3. **Delete the losing branch.** Rejected because it destroys provenance and makes later audit/correction impossible.
4. **Put transport and key handling in `store.js`.** Rejected because it would blur runtime/persistence ownership and create a prohibited external path in the first task.
5. **Treat the local checksum as authentication/encryption.** Rejected; it is only deterministic corruption/tamper detection for fixtures and local package boundaries.

## Verification boundary

The deterministic fixture set is documented in [`PHASE4A_VERIFICATION.md`](PHASE4A_VERIFICATION.md). It verifies repository behavior in Node only. It does not claim physical-device, external-provider, browser/WebGPU, Mobile Safari, real voice/camera, server deployment or production cryptographic verification.
