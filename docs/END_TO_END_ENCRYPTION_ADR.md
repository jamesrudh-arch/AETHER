# ADR: AETHER end-to-end encryption and key lifecycle

- **Status:** M4 local encrypted-at-rest outbox contract implemented; production E2EE is not yet claimed
- **Date:** 2026-12-05 UTC
- **Scope:** Identity keys, ephemeral session agreement, authenticated encryption, replay state, rotation and recovery requirements
- **Related:** [`AUTHENTICATED_TRANSPORT_ADR.md`](AUTHENTICATED_TRANSPORT_ADR.md), [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md), [`AUTHENTICATED_SYNC_THREAT_MODEL.md`](AUTHENTICATED_SYNC_THREAT_MODEL.md)
- **First implementation:** [`src/core/secure-sync.js`](../src/core/secure-sync.js)
- **M2 persistent key store:** [`src/core/secure-key-store.js`](../src/core/secure-key-store.js), [`tests/secure-key-store.test.mjs`](../tests/secure-key-store.test.mjs)
- **M3 in-process session:** [`src/core/secure-session.js`](../src/core/secure-session.js), [`tests/secure-session.test.mjs`](../tests/secure-session.test.mjs)
- **M4 local encrypted outbox:** [`src/core/encrypted-outbox.js`](../src/core/encrypted-outbox.js), [`tests/encrypted-outbox.test.mjs`](../tests/encrypted-outbox.test.mjs)

## Decision

AETHER will use the platform Web Crypto API rather than implementing cryptographic primitives in project code. The protocol composition is deliberately narrow and versioned:

| Purpose | Primitive | Required property |
| --- | --- | --- |
| Device identity and handshake proof | ECDSA over P-256 with SHA-256 | Long-lived identity proof; private key is non-extractable |
| Per-session key agreement | ECDH over P-256 | Fresh ephemeral key pair for each session |
| Session key derivation | HKDF with SHA-256 | Transcript- and direction-separated key material |
| Payload confidentiality and integrity | AES-256-GCM | Authenticated encryption with a 128-bit authentication tag |
| Fingerprints and transcript binding | SHA-256 | Stable public-key and handshake transcript identifiers |
| Randomness | `crypto.getRandomValues` / platform Web Crypto | Nonce and identifier entropy from the platform CSPRNG |

The repository does not provide a fallback cipher, home-grown MAC, password-based key derivation, deterministic nonce from a secret that the protocol did not establish, or plaintext key export.

## Identity and device authentication

A device identity consists of:

```text
identityKey = ECDSA P-256 private CryptoKey, non-extractable
identityPublicKey = SPKI public key bytes
identityFingerprint = base64url(SHA-256(identityPublicKey))
```

The fingerprint is an identifier, not a secret. A server may store the public key, fingerprint, device label, enrollment status, allowed scopes, creation time, last-seen time and revocation state. It must not store a private key or a plaintext recovery secret.

A signature proves possession of a key. It does not prove that the device is authorized. Authorization is a separate, explicit server/device-enrollment decision and must be checked before a session is accepted.

## Session establishment

Each session generates an ephemeral ECDH P-256 key pair. The client and server sign a canonical transcript containing the protocol version, session identifier, both hello messages, nonces, ephemeral public keys and algorithm suite. After both proofs and authorization succeed, ECDH produces a shared secret.

HKDF-SHA-256 derives independent material for `client-to-server` and `server-to-client` directions. Each direction receives:

- a 256-bit AES-GCM key; and
- a four-byte nonce prefix.

A frame nonce is the concatenation of its direction’s prefix and an eight-byte unsigned sequence number. Sequence numbers are canonical decimal strings in the wire format but are encoded as unsigned big-endian 64-bit values in the nonce. A sequence cannot be reused with the same direction key. A new session always has new ephemeral keys and new direction material.

The current crypto contract derives and tests these keys. M2 adds a local persistence adapter for identity/device keys, and M3 composes those outcomes into an in-process authenticated handshake/session state machine. M3 does not implement a network handshake, production transport or a production authorization service. No production E2EE claim is made.

## Frame protection

The authenticated data for each encrypted frame is the canonical serialization of its public header:

```text
protocol, version, type, sessionId, senderDeviceId, direction,
sequence, messageId, scopeId, schemaVersion, contentType
```

The header is not secret, but any change to it invalidates the AES-GCM tag. Payloads are encrypted as bytes; JSON payloads use the canonical AETHER serialization before encryption. The ciphertext, nonce and header are the only frame values exposed to a relay.

The receiver verifies session, peer, role, direction, scope, schema and nonce/sequence binding before releasing plaintext. It checks a bounded replay window and commits the new replay state only after successful authenticated decryption. A failed ciphertext cannot consume a sequence number.

## Key storage

The M2 key store is implemented as `IndexedDBSecureKeyStore` in [`src/core/secure-key-store.js`](../src/core/secure-key-store.js). It uses the separate database `aether-secure-keyring-v1` with `keys` and public-only `lifecycle` object stores. Database version 2 upgrades a v1 database by creating the lifecycle store and migrating only public markers in the upgrade transaction; it never uses the ordinary `aether-local-runtime-v2/snapshots` store or a localStorage/memory fallback for private keys.

The adapter:

1. stores non-extractable identity (`ECDSA P-256`) and device (`ECDH P-256`) `CryptoKey` objects in the dedicated IndexedDB key store;
2. stores public SPKI, SHA-256 fingerprint, generation, status, `scopeId`, device/role identifiers and bounded non-secret timestamps/failure categories;
3. never enumerates private handles in returned results and never serializes a private key into JSON, localStorage, an ordinary snapshot, a backup, a URL, a log or diagnostics;
4. exposes explicit creation/retrieval, local generation rotation, invalidation, revocation, deletion and lifecycle reconciliation hooks; a key result never enables synchronization or grants authorization by itself;
5. fails closed for missing, corrupt, invalidated, revoked, unavailable, non-extractable-check failures, transaction, connection, quota and permission/private-mode failures;
6. retains a public-only lifecycle marker or deletion tombstone so a missing, invalidated or deleted identity cannot be silently regenerated or replaced; and
7. exposes only redacted diagnostics and explicitly does not assert hardware-backed storage.

Local key-store lifecycle semantics are explicit: `available` is usable; `invalidated` removes the private handle and requires recovery; `revoked` is terminal and retains only public status; and `recovery-required` blocks use or replacement. `rotateKey()` creates a distinct generation in one read/write transaction, then marks the prior local record revoked. `deleteKey()` removes the key record but keeps a public `KEY_DELETED` recovery tombstone, so deletion does not become an unreviewed identity replacement. These are local storage primitives, not the later authenticated protocol rotation, enrollment or session-closure state machine.

M2 is repository-local evidence using Node Web Crypto and `fake-indexeddb`. It does not establish browser restart behavior, private-mode/quota behavior on target browsers, hardware-backed security, physical-device support, interoperability, deployment security or external review. Ordinary AETHER snapshots and backups remain unencrypted at rest and outside this E2EE boundary.

## M3 in-process session boundary

`AuthenticatedSessionEndpoint` consumes M2 identity/device `loadKey()` results and refuses establishment for every non-available, mismatched, corrupted, missing or tombstoned outcome. It uses the existing M1 transcript proof, fresh ephemeral ECDH, HKDF and AES-GCM helpers rather than introducing new cryptographic primitives. Both roles must pass an injected authorization callback and exchange encrypted `handshake.finished` confirmations before `established`. The endpoint owns only in-memory session state, directional sequence/replay windows, expiration and explicit suspension/invalidation/revocation/failure transitions; it never changes Phase 4A consent, conflict, tombstone, correction, export or synchronization state.

M3 tests are local Node Web Crypto/fake-IndexedDB evidence. They establish neither network authentication nor production E2EE readiness, hardware-backed protection, browser/device behavior, server enrollment, authenticated key rotation/recovery, interoperability or independent review. A later transport must preserve the M3 messages and preconditions rather than bypassing them.

## M4 local encrypted-at-rest outbox boundary

M4 adds local encrypted payload protection without extending the production E2EE or transport claim:

- `EncryptedAetherOutbox` owns the separate `aether-encrypted-outbox-v1` IndexedDB database at version 2, requires v1-to-v2 migration on open where v1 records may exist, and never uses ordinary AETHER snapshots or unsafe fallback backends.
- Each durable record has a stable bounded ID, record type, scope, schema version, M2 device key ID/generation, timestamps, bounded non-sensitive metadata, authenticated M1 frame, SHA-256 corruption digest and an explicit local state.
- The payload is canonical JSON inside the M1 AES-GCM frame. The frame's additional authenticated data binds record ID, type, scope, schema, M2 key generation, creation time and metadata, preventing ciphertext or metadata substitution between records.
- The local AES-GCM key is derived on demand from the available M2 non-extractable ECDH device key using a domain-separated HKDF context. It is non-extractable and never persisted. M3 ephemeral session keys are not used as storage keys.
- The state history is `created → encrypted → persisted → ready`; guarded reservation, local acknowledgement, failure and deletion/tombstone transitions follow. `acknowledged-locally` is not remote receipt, operation acceptance or delivery.
- Key absence, invalidation, revocation, recovery-required state, deleted-key tombstones, malformed/corrupt records, duplicate IDs, interruption and resource exhaustion fail closed. Migration decrypts and re-encrypts active v1 records under v2 bindings, preserves tombstones, and leaves failed legacy data available for retry; racing deletion callers both resolve successfully when a valid tombstone wins. Transactional writes and restart recovery never write payload plaintext.
- The narrow `AetherStore` methods delegate to the outbox without putting its plaintext into ordinary messages, events, snapshots or exports. No transport, enrollment, background transmission or authorization policy is added.

This is at-rest protection for this one M4 outbox boundary, not a claim that all AETHER browser storage, ordinary snapshots, backups or a compromised endpoint are encrypted or safe.

## Rotation

Rotation is an authenticated state transition, not an overwrite:

1. The existing authorized identity signs a `key-rotation.proposal` containing the new public key, new fingerprint, generation and effective session boundary.
2. The new key signs a proof-of-possession statement over the same proposal.
3. The authorized server/device validates both proofs and records the new key as pending.
4. A second explicit approval activates the new key and revokes the old key for new sessions.
5. Existing sessions are closed at the activation boundary; queued content is re-established under a new session.
6. The local sync policy is disabled until the new key lifecycle is available and the user re-enables the approved scope.

A rotation must be idempotent by proposal identity and must retain an auditable, non-secret transition record. The implementation of this state machine is a later milestone.

## Recovery and loss

AETHER will not export a private key as a recovery file or invent a password-based recovery scheme. Recovery is one of:

- approval by an already authorized device over a new authenticated session;
- an independently reviewed platform/hardware-backed recovery mechanism; or
- an explicitly designed out-of-band account recovery procedure that revokes the lost device before enrolling a replacement.

Until recovery is complete, the key lifecycle is `recovery-required` and synchronization is unauthorized. Existing local records remain available under the local persistence policy; inability to sync is reported rather than bypassed. A recovery flow must be reviewed separately for account takeover, social engineering and denial-of-service risks.

## Non-goals and residual limits

- Encryption does not make a compromised or unlocked device safe.
- AES-GCM does not hide timing, frame size, endpoint, device or delivery metadata.
- The relay can drop, delay, reorder or refuse frames; the client must surface these outcomes.
- Ordinary local browser snapshots and user-created backups remain outside the M4 outbox boundary unless a separate at-rest encryption design is approved; M4 does not retrofit encryption into existing application persistence.
- A passing Web Crypto unit test does not establish interoperability, secure deployment, browser support on target devices or resistance to implementation misuse.

## Required external review

Before any production sync endpoint is enabled, an independent reviewer must assess the protocol composition, key lifecycle, downgrade handling, browser storage behavior, XSS/CSP assumptions, server authorization, recovery process, metadata exposure and implementation tests. The repository must record the review scope and outcome without storing confidential review material.
