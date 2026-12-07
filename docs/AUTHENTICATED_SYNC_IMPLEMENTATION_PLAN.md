# AETHER authenticated sync implementation plan

- **Status:** Design complete; crypto contract milestone implemented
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

### M2 — Persistent key lifecycle adapter — next

Implement a dedicated IndexedDB key object store, not ordinary AETHER JSON state:

- create and load non-extractable identity keys;
- store only `CryptoKey` objects and public metadata;
- explicit absent/available/rotating/revoked/invalidated/recovery-required states;
- user-approved scope binding;
- redacted diagnostics and backup exclusion;
- restart, quota, permission and missing-key recovery behavior.

Required tests: fake IndexedDB restart/load, corrupt/missing key, private-mode/quota failure, revocation, key generation monotonicity, no private key serialization and no key bytes in export/log fixtures.

### M3 — In-process handshake/session state machine

Implement the protocol state machine without a network dependency:

- hello validation and algorithm negotiation;
- server/device authorization callback;
- transcript proof verification;
- encrypted `handshake.finished` confirmation;
- session close and timeout states;
- sequence allocation and replay-window ownership;
- explicit downgrade and authorization failures.

Use deterministic fault fixtures and an in-process peer, not a fake success flag. Do not call the production server because none exists for this milestone.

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
| Primitive selection | Only documented Web Crypto primitives are used; no custom cipher/MAC/KDF | PASS for M1 source review |
| Key non-exportability | Identity/ephemeral private `CryptoKey.extractable === false`; PKCS8 export rejects | PASS in M1 Node tests |
| Transcript authentication | Tampered transcript, role, fingerprint or signature fails | PASS in M1 Node tests |
| Key agreement | Independent client/server derivation decrypts in both directions | PASS in M1 Node tests |
| Frame confidentiality/integrity | Plaintext absent from frame; header/ciphertext tampering fails | PASS in M1 Node tests |
| Replay | Duplicate/stale/out-of-window rejected; bounded out-of-order accepted | PASS in M1 Node tests |
| Scope/peer binding | Wrong session/device/direction/scope cannot release plaintext | PASS in M1 Node tests |
| Network transport | TLS/WSS/HTTPS adapter and secure-origin deployment | NOT IMPLEMENTED |
| Persistent key store | IndexedDB CryptoKey lifecycle and redacted failure behavior | NOT IMPLEMENTED |
| Offline/reconnect | Encrypted outbox and explicit receipt/acceptance states | NOT IMPLEMENTED |
| Conflict preservation | Remote revisions flow through Phase 4A state machine | NOT IMPLEMENTED |
| Rotation/recovery | Authorized rotation, revocation and recovery-required state | DESIGN ONLY |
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
