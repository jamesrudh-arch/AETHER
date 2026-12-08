# ADR: authenticated AETHER synchronization transport

- **Status:** M4 local durable encrypted-outbox boundary implemented; production transport is not implemented or authorized
- **Date:** 2026-12-05 UTC
- **Scope:** Device-authenticated sessions carrying the existing local synchronization contracts
- **Related:** [`PHASE4A_SYNC_ADR.md`](PHASE4A_SYNC_ADR.md), [`END_TO_END_ENCRYPTION_ADR.md`](END_TO_END_ENCRYPTION_ADR.md), [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md)
- **First implementation:** [`src/core/secure-sync.js`](../src/core/secure-sync.js)
- **M4 local record implementation:** [`src/core/encrypted-outbox.js`](../src/core/encrypted-outbox.js) with [`tests/encrypted-outbox.test.mjs`](../tests/encrypted-outbox.test.mjs)
- **M3 in-process session implementation:** [`src/core/secure-session.js`](../src/core/secure-session.js) with [`tests/secure-session.test.mjs`](../tests/secure-session.test.mjs)

## Context

Phase 4A intentionally stopped at a pure local ledger and deterministic conflict state machine. `src/core/sync.js` does not transmit data, own persistence or implement cryptography. A later synchronization capability must add transport without changing the local source of truth, bypassing consent, or converting a local contract fixture into external evidence.

AETHER needs two separate security properties:

1. **Authenticated transport:** the client and an authorized server/device endpoint know which protocol peer they are speaking to, and frames cannot be silently altered or replayed within a session.
2. **End-to-end encryption:** a relay or synchronization server can route and acknowledge opaque frames but cannot decrypt synchronization records. The local devices hold the content-encryption session keys.

TLS alone does not provide the second property, and an application signature alone does not provide confidentiality or replay protection. The design therefore composes platform TLS with an application-level, transcript-bound session protocol.

## Decision

### 1. Preserve local-first and disabled-by-default behavior

- `src/core/sync.js` remains the record, revision, consent, operation and conflict owner.
- A transport adapter is an optional caller of the local sync boundary; it is not imported into the local ledger.
- No network request, key creation or remote enrollment occurs on startup.
- M4 provides a local encrypted record boundary but does not authorize operations, enable synchronization or claim delivery. A later M5/M6 integration must require a user-approved bounded scope and an available key lifecycle before an approved operation enters any delivery workflow.
- Existing `localOnly: true` and `syncEnabled: false` defaults remain unchanged until a separately reviewed integration changes them.

M1 implements the pure Web Crypto contract, M2 adds a separate local IndexedDB key-store adapter, M3 composes them into an in-process authenticated session endpoint and M4 adds a separate encrypted local outbox. The M4 adapter derives a non-extractable local AES-GCM key from the M2 device generation through domain-separated HKDF, binds record metadata as authenticated data and never imports M3 session material. `secure-sync.js` remains a pure module with no network, browser-storage or logging capability; `secure-key-store.js` owns only the dedicated `aether-secure-keyring-v1` keyring and never enables synchronization; `secure-session.js` owns only message validation, authorization-callback orchestration, session lifecycle and frame/replay ownership in memory. The M3 endpoint has no transport, enrollment or Phase 4A policy authority. `describeSecureSyncBoundary()` and `describeAuthenticatedSessionBoundary()` report transport as false and local-contract evidence only. No production transport or E2EE deployment is authorized.

### 2. Use a narrow transport adapter

The future adapter exposes only protocol messages, not arbitrary URLs or application fetch calls:

```text
connect(session parameters) -> authenticated session or explicit failure
send(encrypted frame)       -> transport receipt, not content acceptance
receive()                   -> opaque protocol frame
close(reason)               -> terminal session event
```

The deployment transport is:

- HTTPS with TLS 1.3 or the platform’s strongest available secure configuration for request/response synchronization and bootstrap; and
- `wss://` over the same authenticated origin for bidirectional live delivery when a long-lived session is needed.

The server endpoint is a relay and authorization service, not a plaintext AETHER memory store. It may authenticate devices, authorize scopes, route opaque frames, enforce limits, persist encrypted envelopes and return receipt acknowledgements. It must not receive browser private keys or plaintext synchronization payloads.

No new server endpoint is added in this milestone. The existing optional inference gateway is a separate capability and is not reused as a synchronization relay.

### 3. Authenticate both sides before data

- The server is authenticated by normal TLS certificate validation and an explicitly configured deployment identity. Trust-on-first-use is not an implicit authorization rule.
- Each AETHER device has a long-lived ECDSA P-256 identity key. The private `CryptoKey` is non-extractable; the public SPKI and SHA-256 fingerprint are the device identity record.
- A fresh ECDH P-256 ephemeral key is generated per session. The complete client/server hello transcript is signed by the corresponding identity keys.
- The server authorizes a device fingerprint and scope separately from proof-of-possession. A valid signature from an unknown device is not sufficient access.
- The client verifies the server identity against the configured deployment trust and the signed transcript before accepting a session.

The exact handshake fields and ordering are normative in [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md). Authentication failures are terminal for that session; no fallback to unauthenticated sync is permitted.

### 4. Bind transport authorization to AETHER scope

Every session is bound to:

- protocol and schema version;
- session identifier;
- client and server/device identity fingerprints;
- approved local scope;
- negotiated algorithm suite;
- transcript hash; and
- directional sequence spaces.

A frame for another scope, role, session, schema or direction is rejected before plaintext is released. The transport does not grant agency permissions, external tool permissions or access to unrelated local projects.

### 5. Reconnect through a new session

A disconnect destroys the live session context. Reconnection performs a new hello, fresh ephemeral key exchange, fresh transcript signatures and fresh directional keys. An unacknowledged local operation may be sent again under the new session with its stable operation identity; receipt deduplication and the existing sync operation state prevent duplicate application.

Offline local work remains local. On reconnect:

1. the authenticated session is established;
2. the encrypted outbox sends bounded operations in deterministic order;
3. the recipient validates and applies each operation through the existing `sync.js` contract;
4. receipt acknowledgements distinguish transport receipt from operation acceptance;
5. stale/concurrent/deletion/correction cases remain explicit conflicts; and
6. no remote or local side silently chooses a conflict winner.

### 6. Treat server metadata as sensitive but not plaintext content

The relay necessarily sees some metadata: endpoint connection timing, authenticated device identifiers, frame sizes, session identifiers, scope identifiers if not separately encrypted, sequence numbers and delivery outcomes. The protocol minimizes this metadata and does not put record payloads, memory text, credentials, private keys or model context in headers, URLs or logs. A later metadata-hiding design requires separate review; this ADR does not claim traffic-analysis resistance.

## M4 local-only decision boundary

M4 deliberately stops before transport:

- `src/core/encrypted-outbox.js` owns the separate `aether-encrypted-outbox-v1` IndexedDB `records` store. It does not reuse ordinary snapshots, local fallback persistence, `sync.js` authorization or the M3 in-memory session store.
- A record is a structured envelope with a stable bounded ID, schema version, scope, key ID/generation, timestamps, bounded non-sensitive metadata, an M1 AES-GCM frame and a SHA-256 corruption digest. The payload is not stored as plaintext.
- The M1 frame additional authenticated data binds record identity, type, scope, schema, M2 key generation, creation time and metadata. Swapping ciphertext or changing those values fails closed.
- The local key is derived on demand from an available M2 ECDH device key and is never written to IndexedDB. Missing, invalidated, revoked, recovery-required and deletion-tombstone outcomes block encryption/decryption; no alternate key is generated.
- `created`, `encrypted`, `persisted`, `ready`, `reserved`, `acknowledged-locally`, `failed` and `deleted` are local record states. `acknowledged-locally` explicitly does not mean transport receipt, remote acknowledgement, operation acceptance or delivery.
- IndexedDB writes are bounded and transactional. An interrupted encrypted write can be recovered from `persisted` only after integrity and authentication checks. Deleted tombstones remain to prevent stable-ID reuse.
- `AetherStore` exposes explicit delegation methods but does not copy outbox plaintext into ordinary state or exports. No WebSocket, fetch delivery, enrollment, background transmission or synchronization-enable path is introduced.

M5 owns offline/reconnection recovery. M6 owns production transport, enrollment and authorization. This ADR therefore does not claim a production transport, production E2EE or secure browser/device deployment.

## Rejected alternatives

- **TLS-only synchronization:** authenticates the channel but permits a server endpoint to read plaintext records.
- **A custom cipher or custom key wrapping format:** rejected in favor of Web Crypto implementations of established primitives and a small, testable composition.
- **Unauthenticated public-key exchange:** permits active impersonation and downgrade attacks.
- **Trust-on-first-use server/device enrollment:** rejected because first contact can be attacker-controlled and AETHER has an explicit approval boundary.
- **Sending local backup files to the server:** rejected; backup/export remains a separate user-controlled local boundary.
- **Embedding credentials or API keys in the browser bundle:** prohibited by the existing AETHER security requirements.
- **Importing any DY-TRADES, broker, wallet, payment or trading component:** unrelated to AETHER and prohibited.

## Consequences

Positive:

- The local Phase 4A state machine remains the authority for merge, deletion, correction and conflict behavior.
- Server compromise does not automatically expose encrypted synchronization payloads.
- Device authentication, replay state and scope binding are explicit testable contracts.
- Reconnect behavior can be tested independently of a production service.

Costs and limits:

- A server-side authorization/enrollment component, secure deployment configuration and operational key revocation are still required.
- Browser Web Crypto and secure-context support must be tested on named target devices.
- Ordinary AETHER snapshots remain an existing separate persistence boundary and may contain retained application state; M4 specifically adds encrypted-at-rest payload protection for its dedicated outbox, but this does not make all browser storage encrypted or claim hardware-backed protection.
- Compromise of an unlocked device or the running AETHER process can expose plaintext before encryption or after decryption.
- External security review is required before enabling a remote transport or making an end-to-end security claim.

## Acceptance gate for this ADR

This design is internally consistent enough for the M1/M2/M3 contracts and M4 local encrypted-outbox boundary. It is **not** a production transport acceptance, a server deployment acceptance, an external cryptographic review, an M5 offline/reconnect acceptance or a device acceptance. Those remain explicit future gates in [`AUTHENTICATED_SYNC_IMPLEMENTATION_PLAN.md`](AUTHENTICATED_SYNC_IMPLEMENTATION_PLAN.md).
