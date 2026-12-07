# AETHER M4 traceability and blocker register

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Implementation: [`../src/core/encrypted-outbox.js`](../src/core/encrypted-outbox.js)
Fixtures: [`../tests/encrypted-outbox.test.mjs`](../tests/encrypted-outbox.test.mjs)
Related ledger: [`AETHER_EXECUTION_STATE.json`](AETHER_EXECUTION_STATE.json)

## Status vocabulary

- **PASS** — the repository-local M4 contract is implemented and covered by repeatable evidence.
- **FAIL** — a required M4 behavior is known to fail. No M4 row is currently FAIL.
- **BLOCKED** — the evidence requires a browser/device/deployment or later-milestone capability that is intentionally unavailable in M4.
- **UNVERIFIED** — the behavior may exist in the design or code boundary, but this repository run does not establish it.

A local Node/fake-IndexedDB PASS never promotes a BLOCKED or UNVERIFIED external row to production acceptance.

## M4 acceptance matrix

| ID | Mandatory requirement | Status | Evidence / boundary |
| --- | --- | --- | --- |
| M4-01 | Dedicated durable local record store, separate from ordinary AetherStore snapshots | PASS | `aether-encrypted-outbox-v1` version 1, `records` object store; source and positive fixture. |
| M4-02 | Structured records with stable bounded IDs, metadata, schema version and key generation | PASS | Record validator and restart fixture. |
| M4-03 | Payload encrypted before persistence with authenticated encryption | PASS | Existing M1 AES-GCM secure-frame primitive is called before `records.add()`. Raw-record assertion contains no payload/plaintext field. |
| M4-04 | Authenticated metadata binding prevents ciphertext substitution between records | PASS | M1 additional authenticated data binds record ID/type/scope/schema/key ID/generation/creation time/metadata; tampering and cross-record substitution fixtures fail closed. |
| M4-05 | Corruption detection and integrity validation | PASS | SHA-256 canonical record digest, structural validation, frame validation and AES-GCM authentication. |
| M4-06 | M2 device-key boundary is authoritative | PASS | Every encrypt/decrypt/recovery key load calls `keyStore.loadKey(deviceKeyId)` and requires an available device generation in the configured scope. |
| M4-07 | Local encryption-key lifecycle is explicit and no M3 ephemeral session secret is a permanent key | PASS | Domain-separated HKDF derives a non-extractable AES-GCM key on demand; no `secure-session.js` import and no derived key persistence. |
| M4-08 | Missing, unavailable, invalidated, revoked, recovery-required and deleted-tombstone keys fail closed | PASS | M2 lifecycle fixtures are consumed by M4 key-closure fixtures; no silent regeneration or alternate authority. |
| M4-09 | Explicit states: created, encrypted, persisted, ready, reserved, acknowledged locally, failed, deleted | PASS | Enqueue state history and guarded reserve/release/local-ack/fail/retry/delete methods. |
| M4-10 | Local acknowledgement is not remote delivery or operation acceptance | PASS | `acknowledgeLocally()` returns `remoteDelivered: false`; no transport exists. |
| M4-11 | Atomic/interruption-safe encrypted writes | PASS at fake-IndexedDB boundary | Transactional insertion and injected post-persist interruption recover an encrypted `persisted` record. Browser-killed transaction behavior is separate. |
| M4-12 | Bounded resource usage and quota/exhaustion handling | PASS locally | Payload, metadata, active-record and total-byte bounds; capacity/quota failures do not fall back. |
| M4-13 | Duplicate insertion and concurrent operations are guarded/idempotent | PASS | Stable-ID duplicate and concurrent insertion fixtures; optimistic digest/version retry for state updates. |
| M4-14 | Malformed/corrupt records fail closed | PASS | Schema/state/AAD/frame/digest corruption fixture. |
| M4-15 | Restart/reload and schema compatibility at the M4 version boundary | PASS locally | New adapter instance reloads and decrypts; unsupported schema versions fail closed. Browser reload/quota behavior is not claimed. |
| M4-16 | Idempotent deletion and stable-ID tombstones | PASS | Deleted tombstone is retained, second deletion is idempotent, and insertion with the deleted ID is rejected. |
| M4-17 | AetherStore composition does not copy sensitive plaintext into ordinary state/export | PASS | Explicit delegation methods and composition fixture; ordinary snapshot/export does not contain outbox payload. |
| M4-18 | Phase 4A consent, authorization, conflicts, tombstones and export authority remain unchanged | PASS | No M4 import or mutation of `sync.js` authority; regression suite and source boundary. |
| M4-19 | No network, WebSocket, fetch delivery, enrollment or background transmission | PASS | M4 source guard and diagnostics report `networkEnabled: false`; no transport code was added. |
| M4-20 | M5 offline/reconnection recovery, receipts and remote operation acceptance | UNVERIFIED | Intentionally not implemented in M4; assigned to M5. Local `ready`/`acknowledged-locally` must not be interpreted as delivery. |
| M4-21 | M6 production transport, server authorization, enrollment and secure deployment | UNVERIFIED | Intentionally not implemented in M4; assigned to M6. |
| M4-22 | Browser private-mode/quota/termination and named-device persistence | BLOCKED | Requires controlled browser/device runs not available in this repository environment. Deterministic failure fixtures are not promoted. |
| M4-23 | Hardware-backed key protection and independent security review | UNVERIFIED | M2/M4 do not assert hardware backing; review has not been performed. |
| M4-24 | Production end-to-end encryption claim | UNVERIFIED | Not claimed. M4 proves only the local encrypted-outbox contract boundary. |

## Blockers and disposition

| Blocker | Status | Owner / next milestone | Disposition |
| --- | --- | --- | --- |
| Browser IndexedDB private/quota/termination evidence | BLOCKED | External acceptance / Phase 3.5 register | Keep visible; do not simulate or promote. |
| M5 offline/reconnection and receipt semantics | UNVERIFIED | M5 | Do not add delivery logic to M4. |
| M6 HTTPS/WSS transport and server authorization/enrollment | UNVERIFIED | M6 | No endpoint or background transmission in M4. |
| Authenticated protocol rotation/recovery | UNVERIFIED | Later reviewed milestone | M2 local rotation/revocation is not protocol rotation/recovery. |
| Hardware-backed protection/interoperability | UNVERIFIED | Named-device/external review | Do not make a hardware or interoperability claim. |
| Independent cryptographic/protocol review | UNVERIFIED | Pre-production gate | Required before remote enablement. |

## Verification commands

The M4 fixture and all repository gates must remain green:

```text
node --test tests/encrypted-outbox.test.mjs
npm test
npm run check
npm run build
npm run requirements
npm run phase35:package
npm audit --omit=dev --audit-level=high
git diff --check
```

The 408-row canon inventory and Phase 3.5 matrix remain unchanged by M4. This document is an M4 traceability supplement, not a replacement for the canon or the external acceptance register.
