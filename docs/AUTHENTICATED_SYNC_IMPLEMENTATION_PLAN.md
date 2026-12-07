# AETHER authenticated sync implementation plan

- **Status:** M3 in-process authenticated-handshake/session milestone implemented and locally verified; transport remains next
- **Date:** 2026-12-05 UTC
- **Owner boundary:** AETHER only; no DY-TRADES work is in scope
- **Source of truth:** [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md), [`AUTHENTICATED_SYNC_THREAT_MODEL.md`](AUTHENTICATED_SYNC_THREAT_MODEL.md)

## Milestone sequence

### M0 — Design and threat model — complete

Deliverables:

- authenticated transport ADR;
- end-to-end encryption/key lifecycle ADR;
- normative protocol specification;
- threat model and security acceptance criteria;
- explicit residual risks and external review requirements.

Exit condition: no protocol step depends on plaintext transport, implicit approval, custom cryptography or automatic conflict resolution.

### M1 — Pure cryptographic contract — implemented in this milestone

`src/core/secure-sync.js` and `tests/secure-sync.test.mjs` implement/test:

- non-extractable ECDSA P-256 identity keys;
- non-extractable ECDH P-256 ephemeral keys;
- public SPKI import/export and SHA-256 fingerprints;
- transcript-bound, role-bound handshake proof creation/verification;
- HKDF-SHA-256 direction-separated AES-256-GCM session material;
- sequence-derived nonces;
- authenticated headers and encrypted JSON frames;
- peer/session/scope/direction/schema binding;
- bounded replay windows with duplicate/stale/out-of-order behavior;
- failed-authentication non-consumption of replay state;
- a crypto-only capability declaration showing no network/storage/logging behavior.

Exit condition: Node Web Crypto tests pass. This does not establish transport, key persistence, interoperability, browser/device acceptance or external review.

### M2 — Persistent key lifecycle adapter — implemented

`src/core/secure-key-store.js` and `tests/secure-key-store.test.mjs` implement a dedicated IndexedDB keyring (`aether-secure-keyring-v1`) separate from ordinary AETHER JSON state:

- create and retrieve non-extractable identity (`ECDSA P-256`) and device (`ECDH P-256`) keys;
- persist private `CryptoKey` handles only in the dedicated `keys` store and public SPKI/fingerprint/generation/status/scope/redacted lifecycle metadata in `keys` plus the public-only `lifecycle` marker store;
- retain explicit `available`, `invalidated`, `revoked` and `recovery-required` storage states while reconciling with the existing `sync.js` `absent`, `creating`, `available`, `rotating`, `revoked`, `invalidated` and `recovery-required` vocabulary;
- define local creation/retrieval, rotation to a distinct generation, terminal invalidation/revocation and deletion-with-recovery-tombstone behavior; local rotation is not the later authenticated protocol rotation;
- upgrade database version 1 to version 2 by creating the lifecycle store and copying only public lifecycle markers in the upgrade transaction;
- keep synchronization disabled and authorization separate from key retrieval;
- block silent regeneration after a missing or deleted record using the lifecycle marker;
- classify transaction abort, connection, quota and permission/private-mode failures;
- expose non-enumerable key handles for cryptographic use and public-only diagnostics/backup paths;
- avoid any fallback to ordinary snapshots, localStorage, memory persistence, extractable keys or hardware-backed security claims.

Required deterministic tests are complete: initial generation, fake IndexedDB restart/retrieval, non-extractability, fingerprint consistency, schema upgrade, missing/corrupt records, transaction/quota/connection/permission failures, revocation, invalidation, local rotation, deletion tombstones, recovery-required lifecycle reconciliation, exposure attempts and concurrent operations.

M2 evidence is local Node Web Crypto plus `fake-indexeddb`. Browser restart, browser private-mode/quota, physical-device behavior, hardware-backed status, interoperability and external security review remain unverified.

### M3 — In-process handshake/session state machine — implemented

`src/core/secure-session.js` and `tests/secure-session.test.mjs` implement and verify the protocol state machine without a network dependency:

- strict client/server hello validation, exact suite binding and scope negotiation;
- consumption of M2 `loadKey()` outcomes for both non-extractable identity and device keys;
- transcript-bound ECDSA proof verification for both roles plus an explicit injected peer-authorization callback;
- fresh non-extractable ephemeral ECDH material and matching HKDF/AES-GCM direction keys through the existing M1 primitives;
- encrypted sequence-zero `handshake.finished` confirmation in both directions before `established`;
- endpoint-owned application sequence allocation and bounded replay-window updates;
- required `uninitialized`, `initiating`, `authenticating`, `established`, `suspended`, `expired`, `invalidated`, `revoked` and `failed` states with guarded transitions, expiration, revalidation, terminal lifecycle handling and idempotency;
- fail-closed malformed, downgrade, proof, authorization, replay, frame, invalidated, revoked, recovery-required, missing, corrupted and deleted-tombstone fixtures;
- redacted snapshots with no private key handles, no Phase 4A policy mutation and no synchronization enablement.

The peer is an in-process function-call harness only. It does not call a production server because none exists for this milestone. M3 evidence is Node Web Crypto plus fake IndexedDB; it is not network authentication, interoperability, browser/device acceptance, hardware-backed protection or a production E2EE claim.

Exit condition: the dedicated M3 fixture file and the full repository suite pass while M4 transport remains disabled.

### M4 — Transport adapter and loopback fault harness

Define a narrow transport interface and implement a test-only loopback adapter first. Then separately implement the production same-origin HTTPS/WSS adapter after review.

Test:

- TLS/secure-origin policy at the deployment boundary;
- disconnect, timeout, reconnect and session replacement;
- duplicate, reorder, drop and delayed frames;
- receipt versus operation acceptance;
- bounded frame size/rate limits;
- no plaintext in transport logs or error objects.

Exit condition: loopback passes all transport threat fixtures; production endpoint remains disabled by default.

### M5 — Sync outbox and Phase 4A integration

Adapt existing `sync.js` operations without replacing it:

- local approved operation enters encrypted outbox only;
- outbox stores encrypted envelopes or a separately encrypted local record, never plaintext remote payloads by accident;
- new session resends with stable operation ID and new sequence;
- receipt acknowledgement is idempotent;
- decrypted revision goes through `applySyncOperation`/`mergeSyncRevision`;
- explicit conflicts remain open until approval-bound resolution;
- local state remains usable offline.

Required tests: offline edits, reconnect, duplicate receipt, stale revision, deletion/tombstone, correction, conflict resolution, interrupted outbox write and recovery.

### M6 — Key rotation and recovery

Implement the ADR state machine for old-key proof, new-key proof, activation boundary, revocation, existing-session closure and recovery-required behavior. Add abuse tests for unauthorized replacement, replayed rotation, recovery takeover and stale sessions.

No recovery phrase or exportable private-key backup is allowed without a separate design review.

### M7 — External security and device acceptance

Before release:

- independent cryptographic/protocol review;
- server authorization and deployment review;
- browser/Web Crypto compatibility matrix;
- physical-device/browser tests from the existing Phase 3.5 register;
- penetration/negative testing and redacted evidence package;
- explicit owner authorization to enable a remote sync endpoint.

## Measurable acceptance matrix

| Gate | Measurement | Current status |
| --- | --- | --- |
| Primitive selection | Only documented Web Crypto primitives are used; no custom cipher/MAC/KDF | PASS for M1/M3 source review |
| Key non-exportability | Identity/ephemeral private `CryptoKey.extractable === false`; PKCS8 export rejects | PASS in M1/M2/M3 local tests |
| Transcript authentication | Tampered transcript, role, fingerprint or signature fails | PASS in M1/M3 local tests |
| Key agreement | Independent client/server derivation decrypts in both directions | PASS in M1/M3 local tests |
| Frame confidentiality/integrity | Plaintext absent from frame; header/ciphertext tampering fails | PASS in M1/M3 local tests |
| Replay | Duplicate/stale/out-of-window rejected; bounded out-of-order accepted | PASS in M1/M3 local tests |
| Scope/peer binding | Wrong session/device/direction/scope cannot release plaintext | PASS in M1/M3 local tests |
| M2 key outcome integration | Available, invalidated, revoked, recovery-required, missing, corrupt and deleted-tombstone outcomes fail closed | PASS in M3 local tests |
| Session lifecycle | Required states, guarded transitions, expiration, suspension/resume, invalidation, revocation and idempotent terminal calls | PASS in M3 local tests |
| Encrypted finished confirmation | Both roles exchange sequence-zero authenticated confirmation before establishment | PASS in M3 local tests |
| Network transport | TLS/WSS/HTTPS adapter and secure-origin deployment | NOT IMPLEMENTED |
| Persistent key store | Dedicated IndexedDB CryptoKey lifecycle, public-only markers, version-2 upgrade, local rotation/invalidation/deletion behavior, redacted failure behavior and no-regeneration boundary | PASS at Node/fake-IndexedDB contract boundary; browser/device behavior NOT TESTED |
| Offline/reconnect | Encrypted outbox and explicit receipt/acceptance states | NOT IMPLEMENTED |
| Conflict preservation | Remote revisions flow through Phase 4A state machine | NOT IMPLEMENTED |
| Rotation/recovery | Authenticated protocol rotation/recovery, enrollment and session closure | DESIGN ONLY; local key-store rotation/revocation/invalidation/deletion are M2-only primitives |
| Interoperability | Independent peer/reference implementation | NOT TESTED |
| External security review | Reviewed protocol, code and deployment findings | NOT PERFORMED |
| Device acceptance | Named browser/device secure-context evidence | NOT TESTED |

## External dependencies and approvals

- Web Crypto API support for ECDSA P-256, ECDH P-256, HKDF-SHA-256 and AES-GCM.
- Secure-context HTTPS deployment and a reviewed TLS configuration.
- A server-side device authorization/receipt relay; none is currently in this repository.
- Safe server identity provisioning and revocation operations.
- IndexedDB support for non-extractable `CryptoKey` persistence, plus explicit fallback behavior.
- Independent security review before remote enablement.
- Owner approval for scope, device enrollment, key recovery and production transport.

No external dependency is treated as available evidence merely because the local cryptographic tests pass.
