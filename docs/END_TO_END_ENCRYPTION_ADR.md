# ADR: AETHER end-to-end encryption and key lifecycle

- **Status:** Design milestone accepted for primitive-contract implementation; production E2EE is not yet claimed
- **Date:** 2026-12-05 UTC
- **Scope:** Identity keys, ephemeral session agreement, authenticated encryption, replay state, rotation and recovery requirements
- **Related:** [`AUTHENTICATED_TRANSPORT_ADR.md`](AUTHENTICATED_TRANSPORT_ADR.md), [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md), [`AUTHENTICATED_SYNC_THREAT_MODEL.md`](AUTHENTICATED_SYNC_THREAT_MODEL.md)
- **First implementation:** [`src/core/secure-sync.js`](../src/core/secure-sync.js)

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

The current crypto contract derives and tests these keys but does not implement the network handshake or a production key store. No production E2EE claim is made.

## Frame protection

The authenticated data for each encrypted frame is the canonical serialization of its public header:

```text
protocol, version, type, sessionId, senderDeviceId, direction,
sequence, messageId, scopeId, schemaVersion, contentType
```

The header is not secret, but any change to it invalidates the AES-GCM tag. Payloads are encrypted as bytes; JSON payloads use the canonical AETHER serialization before encryption. The ciphertext, nonce and header are the only frame values exposed to a relay.

The receiver verifies session, peer, role, direction, scope, schema and nonce/sequence binding before releasing plaintext. It checks a bounded replay window and commits the new replay state only after successful authenticated decryption. A failed ciphertext cannot consume a sequence number.

## Key storage

The production key store must:

1. store non-extractable `CryptoKey` objects in an IndexedDB object store separate from ordinary AETHER state;
2. store only public SPKI, fingerprints, key generation, status, scope and non-secret timestamps alongside them;
3. never serialize a private key into JSON, localStorage, a backup, a URL, a log or an error object;
4. require an explicit user-approved scope before a key can authorize synchronization;
5. fail closed when the key is missing, revoked, invalidated, unavailable or stored in an unsupported browser; and
6. expose only redacted diagnostics.

The first implementation deliberately does not add this persistent key store. The existing AETHER persistence layer is not encrypted at rest and must not be silently repurposed to store private key material.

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
- Local browser snapshots and user-created backups remain outside this E2EE boundary unless a separate at-rest encryption design is approved.
- A passing Web Crypto unit test does not establish interoperability, secure deployment, browser support on target devices or resistance to implementation misuse.

## Required external review

Before any production sync endpoint is enabled, an independent reviewer must assess the protocol composition, key lifecycle, downgrade handling, browser storage behavior, XSS/CSP assumptions, server authorization, recovery process, metadata exposure and implementation tests. The repository must record the review scope and outcome without storing confidential review material.
