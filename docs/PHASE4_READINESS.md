# AETHER Phase 4 readiness and engineering handoff

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Phase 3.5 matrix: [`PHASE3_5_REQUIREMENT_MATRIX.json`](PHASE3_5_REQUIREMENT_MATRIX.json)
External register: [`PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md`](PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md)
Execution ledger: [`AETHER_EXECUTION_STATE.json`](AETHER_EXECUTION_STATE.json)
Cleanup audit: [`AETHER_CONTAMINATION_REMOVAL_REPORT.md`](AETHER_CONTAMINATION_REMOVAL_REPORT.md)
Authenticated transport ADR: [`AUTHENTICATED_TRANSPORT_ADR.md`](AUTHENTICATED_TRANSPORT_ADR.md)
E2EE ADR: [`END_TO_END_ENCRYPTION_ADR.md`](END_TO_END_ENCRYPTION_ADR.md)
Threat model: [`AUTHENTICATED_SYNC_THREAT_MODEL.md`](AUTHENTICATED_SYNC_THREAT_MODEL.md)
M4 traceability/blocker register: [`M4_TRACEABILITY.md`](M4_TRACEABILITY.md)

## Decision

**Phase 3.5 engineering implementation is complete.** The restart-recovery harness repair is committed, local gates pass, and repaired push run `47707574234` plus latest push run `47773449283` passed; matching PR run `47773457531` for implementation head `f26443b` also passed. **Full external acceptance is not complete**; PR #1 remains open and unmerged against `main`; the substantive cleanup is complete at `c15e1f5`, with final execution-ledger metadata at `02afcb5`; the authenticated sync design/crypto milestone is `aad4be3`. Historical browser workflow metadata is retained for provenance only, and the device/provider gates remain external.

**Phase 4A local-only synchronization implementation is now complete for repository-solvable contract work.** The versioned schema/state-machine module is implemented in `src/core/sync.js`, deterministic behavior and negative fixtures are in `tests/sync.test.mjs`, and the ADR/verification record are `docs/PHASE4A_SYNC_ADR.md` and `docs/PHASE4A_VERIFICATION.md`. This does not claim a server, authenticated remote sync, end-to-end encryption, physical-device behavior or external-provider verification.

**The authenticated transport/E2EE design milestone, M2 local persistent key-store contract, M3 in-process authenticated session contract and M4 durable local encrypted-outbox contract are implemented.** `src/core/secure-sync.js` uses established Web Crypto primitives for non-extractable P-256 identity/ephemeral keys, transcript proofs, HKDF-SHA-256 directional keys, AES-256-GCM frames and bounded replay protection. `src/core/secure-key-store.js` persists non-extractable identity/device `CryptoKey` objects only in the separate `aether-secure-keyring-v1` IndexedDB keyring, upgrades v1 to the public `lifecycle` store, supports local generation rotation, invalidation, revocation and deletion tombstones, fails closed on storage/integrity failures and blocks silent regeneration. `src/core/secure-session.js` consumes both M2 key outcomes, authenticates client/server roles, confirms fresh ephemeral material with encrypted `handshake.finished`, invokes explicit authorization callbacks and enforces the required session lifecycle without changing Phase 4A or enabling synchronization. `src/core/encrypted-outbox.js` uses a separate `aether-encrypted-outbox-v1` store, derives a non-extractable local key from the M2 device generation, encrypts payloads before persistence, authenticates metadata, detects corruption/substitution, bounds records and recovers interrupted encrypted writes without using M3 session secrets. This remains repository-local Node/fake-IndexedDB evidence: no network endpoint, enrollment service, M5 offline/reconnection delivery, M6 production transport/authorization, deployment security, hardware-backed claim, interoperability or production E2EE acceptance is made.

This distinction is intentional:

- Repository-solvable persistence, provider, agency, lifecycle, telemetry, privacy, fallback, cache-accounting and evidence-package work is implemented and covered by automated tests or preserved genuine desktop evidence.
- Physical iPhone/Safari, real microphone/camera, visual analysis, private/quota, browser-process termination, sustained battery/thermal and configured-remote-provider evidence remains external acceptance work.
- Those external obligations remain in the separate register and must not be reclassified as passed by simulation or by adding more deterministic doubles.
- Phase 4 may proceed on independent repository work now that this handoff and the repaired desktop rerun are green; it must not weaken or silently replace the open Phase 3.5 evidence requirements.

## Source-of-truth interpretation

The Master Canon does not define a separately numbered “Phase 4” section. It defines the dependency-aware build sequence in §19 as workstreams 0–14. Existing project audit documents use “Phase 4” in two related ways:

1. `PHASE3_5_AUDIT.md` uses **Phase 4 — real persistence readiness** for browser persistence, private/quota and interrupted-write acceptance.
2. `PHASE3_AUDIT.md` uses **Phase 4 roadmap** for post-acceptance engineering: authenticated sync, connector security, multi-agent/project memory, personalization, accessibility/internationalization, conditional native iOS and long-duration reliability.

This handoff preserves both meanings rather than inventing a new product requirement or omitting the earlier phase obligations.

## Phase 4 engineering scope

The first independent Phase 4 workstream is **optional authenticated synchronization and conflict-safe durable state**, not trading or external side effects. Later workstreams may proceed only when their prerequisites are met:

1. Authenticated sync with end-to-end encryption and explicit conflict resolution.
2. A reviewed connector registry with signed manifests, capability grants and revocation.
3. Multi-agent/project memory only after privacy, cost, isolation and provenance controls are proven.
4. On-device personalization or adapter training only after model, licence and retention review.
5. Accessibility, internationalization and voice-language support across named target devices.
6. Native iOS only if physical PWA validation demonstrates a concrete browser limitation.
7. Long-duration reliability, observability and recovery across supported provider combinations.

No Phase 4 item may add a compulsory paid service, expose credentials, connect real-money execution, or merge AETHER with DY-TRADES. Any trading-adjacent experiment must remain paper-trading-only, use synthetic data/accounts, and have no broker order, wallet, payment or real-funds path.

## Entry criteria

Phase 4 engineering can begin when all of the following are true:

- The current branch contains the Phase 3.5 harness repair, a clean working tree and reproducible local gates.
- `npm test`, `npm run check`, `npm run build`, `npm run requirements`, `npm audit --omit=dev --audit-level=high`, `git diff --check` and `npm run phase35:package` pass.
- The 408-row matrix and external register are synchronized, with no failed result hidden as a pass.
- The product remains local-first: remote inference, sync and connectors are opt-in and consent-bound.
- The sync design has a threat model, key lifecycle, revocation story, conflict policy, migration plan and deletion/export semantics before implementation.
- Phase 3.5 external evidence remains visible in the register; it need not be supplied before independent sync design and contract tests begin. Affected external evidence is required before making mobile/voice/vision, private/quota/termination, sustained-resource or configured-provider claims.

## Dependencies and non-dependencies

### Required dependencies

- Existing `AetherStore`, checksummed persistence, backup/export, retention and cross-tab merge behavior.
- Existing privacy policy fields, provider provenance, event correlation, redaction and approval boundaries.
- A documented server contract and key-management approach; no credentials may be placed in the browser bundle.
- Conflict fixtures covering concurrent updates, deletion, correction, stale clients, schema migration and recovery.

### Explicit non-dependencies

- An iPhone is not required to design or test the sync protocol in Node.
- A visual analyzer is not required for sync implementation.
- Real-funds trading, broker credentials, payments and external financial accounts are never a dependency and must not be introduced.
- Unverified Mobile Safari or voice behavior must not block independent persistence/sync contract work, but it must remain visible in the Phase 3.5 register.

## Phase 4 deliverables

1. A short architecture decision record defining authenticated sync, encryption boundaries, conflict semantics and failure recovery.
2. Versioned sync request/response schemas with redacted diagnostics and explicit consent states.
3. Local-only default behavior and a feature flag that keeps sync disabled until configured and approved.
4. Deterministic tests for key absence, consent, authentication failure, replay/idempotency, conflict resolution, deletion, export, migration, M4 encrypted local persistence and later offline recovery.
5. A threat-model update covering prompt/tool data, metadata, logs, URLs, server retention and key revocation.
6. A reproducible acceptance manifest and updated execution ledger; no claim of production deployment without a real deployment smoke test.
7. A paper-trading-only guard if any future project workflow mentions markets: synthetic fixtures only, no real order API, no wallet/payment path and no real funds.

## Phase 4A implementation result

The first Phase 4 task is complete: the local-only schema and deterministic conflict state machine were implemented and tested without a server, connector, trading adapter or credential path. The existing Phase 3.5 external register remains active and no external row was reclassified. The repaired desktop rerun remains preserved at `docs/real-webllm-evidence/47707574234/`; it is confirmation of the desktop gate, not a reason to reopen Phase 3.5 engineering.

The authenticated transport/E2EE workstream is implemented through M4 at the local contract boundary. M2 is complete at the local adapter boundary: `IndexedDBSecureKeyStore` and its 13 deterministic fixtures cover v1-to-v2 upgrade, initial generation, restart/retrieval, non-extractability, fingerprint consistency, missing/corrupt records, transaction/quota/connection/permission categories, local rotation, invalidation, deletion tombstones, revocation, recovery-required behavior, exposure attempts and concurrent operations. M3 adds `AuthenticatedSessionEndpoint` and 13 fixtures for both-role transcript authentication, explicit authorization, fresh ephemeral agreement, encrypted finished confirmation, replay/lifecycle ownership and every M2 failure outcome. `reconcileSyncKeyLifecycle()` and M3 both keep synchronization disabled. M4 adds only local encrypted record persistence; it does not add delivery, receipts or Phase 4A authorization. M5 offline/reconnection and M6 production transport/authorization remain intentionally out of scope until their threat model, key-management approach, server retention/deletion contract, independent security review and external acceptance plan are approved. The local contracts are not a production transport or E2EE deployment.

## M3 implementation result

M3 is **AUTOMATED TESTED — IN-PROCESS LOCAL CONTRACT ONLY**. The endpoint uses function calls between two roles, not sockets, fetch, WebSockets or a relay. It preserves Phase 4A consent, authorization, conflict, tombstone, correction, export and recovery authority; a key’s availability and a successful handshake do not make synchronization ready. Required external gates remain open: network/TLS, enrollment/authorization service, browser/device persistence, hardware-backed status, interoperability and independent security review.

## M4 implementation result

M4 is **AUTOMATED TESTED — DURABLE LOCAL CONTRACT ONLY**. `EncryptedAetherOutbox` and `tests/encrypted-outbox.test.mjs` add a separate `aether-encrypted-outbox-v1` IndexedDB namespace (database version 2, with required v1-to-v2 upgrade) with stable structured records, SHA-256 corruption detection, M1 AES-GCM encrypted payloads, authenticated record metadata, M2 device-key-generation lifecycle, bounded capacity and explicit local states: `created`, `encrypted`, `persisted`, `ready`, `reserved`, `acknowledged-locally`, `failed` and `deleted`. The outbox never writes sensitive payload plaintext, never uses M3 ephemeral session material as a permanent key, never falls back to ordinary persistence and never enables synchronization.

The 11 focused M4 fixtures pass at the Node Web Crypto/fake-IndexedDB boundary (the original 9 plus two closure fixtures): restart/reload, modified ciphertext/AAD, cross-record substitution, duplicate/concurrent insertion, missing/invalidated/revoked/deleted keys, malformed/corrupt records, interrupted writes, resource exhaustion, guarded transitions and idempotent deletion. The `AetherStore` composition surface delegates encrypted records without copying their plaintext into ordinary state or export. `acknowledged-locally` explicitly reports no remote delivery. M5 owns offline/reconnection recovery; M6 owns production transport and authorization; v1-to-v2 migration and both-success concurrent deletion are covered locally; browser/private-mode/quota/termination and external security acceptance remain open. Hardware-backed protection remains explicitly unclaimed.

## Carry-forward acceptance obligations

The following are not Phase 4 substitutes and remain open until the external register is executed: both named iPhones, Mobile Safari/PWA lifecycle, real microphone-to-transcript-to-response-to-audio interruption, genuine camera/vision analysis, private/quota storage behavior, browser termination during a write, sustained battery/thermal/memory pressure and configured remote inference. The successful desktop WebLLM route is evidence for that route only.
