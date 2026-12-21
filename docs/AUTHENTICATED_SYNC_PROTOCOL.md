# AETHER authenticated synchronization protocol v1

**Status:** Normative design for the M3 in-process authenticated-handshake/session milestone. The repository implements the pure cryptographic contract in `src/core/secure-sync.js`, the M2 local persistent key-store contract in `src/core/secure-key-store.js` and the M3 endpoint in `src/core/secure-session.js`; it does not implement a network endpoint or enrollment service.

## 1. Protocol constants

```text
protocol: aether.secure-sync
version: 1
identity signature: ECDSA-P256-SHA256
key agreement: ECDH-P256
key derivation: HKDF-SHA256
content encryption: AES-256-GCM
transcript/frame digest: SHA-256
```

Unknown versions, algorithms, roles, directions and content types fail closed. There is no downgrade to an unauthenticated or plaintext mode.

## 2. Roles and trust

- **Client device:** an AETHER installation with an approved identity fingerprint and local sync scope.
- **Sync server:** a TLS-authenticated, authorization-aware relay. It may route opaque frames but is not trusted with synchronization plaintext.
- **Peer device:** a second authorized AETHER device when multi-device synchronization is enabled. The server mediates enrollment and delivery; the peer still authenticates at the protocol layer.

The server’s TLS identity is validated by the platform. A deployment may additionally configure a server identity public key. An unknown server/device identity is not accepted by first contact alone.

## 3. Handshake messages

The outer transport carries bounded JSON handshake messages. Public keys and nonces use unpadded base64url. No private key, bearer token, application credential or plaintext sync record may appear in a handshake message.

### 3.1 `client.hello`

```json
{
  "type": "client.hello",
  "protocol": "aether.secure-sync",
  "version": 1,
  "sessionId": "session-opaque-id",
  "deviceId": "device-client-id",
  "nonce": "client-random-nonce",
  "ephemeralPublicKey": "SPKI-base64url",
  "algorithms": {
    "identitySignature": "ECDSA-P256-SHA256",
    "ephemeralAgreement": "ECDH-P256",
    "keyDerivation": "HKDF-SHA256",
    "contentEncryption": "AES-256-GCM",
    "digest": "SHA-256"
  },
  "identityKeyFingerprint": "base64url-sha256-of-client-spki",
  "deviceKeyFingerprint": "base64url-sha256-of-client-device-spki",
  "requestedScope": "local-aether-scope"
}
```

`sessionId`, `deviceId` and `requestedScope` are bounded identifiers, not secrets. The session ID must be fresh and generated from a platform CSPRNG-backed identifier.

### 3.2 `server.hello`

The server returns the selected suite and its fresh ephemeral public key. It does not authorize an unknown device merely by replying.

```json
{
  "type": "server.hello",
  "protocol": "aether.secure-sync",
  "version": 1,
  "sessionId": "same-session-id",
  "deviceId": "server-or-peer-id",
  "nonce": "server-random-nonce",
  "ephemeralPublicKey": "SPKI-base64url",
  "algorithms": {
    "identitySignature": "ECDSA-P256-SHA256",
    "ephemeralAgreement": "ECDH-P256",
    "keyDerivation": "HKDF-SHA256",
    "contentEncryption": "AES-256-GCM",
    "digest": "SHA-256"
  },
  "identityKeyFingerprint": "base64url-sha256-of-server-spki",
  "deviceKeyFingerprint": "base64url-sha256-of-server-device-spki",
  "scope": "approved-scope-or-rejected"
}
```

The client rejects a changed session ID, unsupported suite, scope mismatch, reused nonce or missing server identity binding.

### 3.3 Signed authentication proofs

Each identity signs a canonical object, including the SHA-256 digest of the complete transcript:

```json
{
  "protocol": "aether.secure-sync",
  "version": 1,
  "purpose": "handshake-authentication",
  "role": "client | server",
  "sessionId": "same-session-id",
  "transcriptHash": "base64url-sha256",
  "identityKeyFingerprint": "base64url-sha256-of-spki",
  "identityPublicKey": "SPKI-base64url",
  "signature": "WebCrypto-ECDSA-signature-base64url"
}
```

The verifier checks the signature, recomputes the public-key fingerprint, checks the expected role and session, and checks authorization against the configured device/scope registry. Proof-of-possession is not authorization.

The client and server both send an authenticated `handshake.finished` message under the derived direction keys before application frames. M3 implements this as an in-process encrypted frame with sequence `0`; the later transport milestone must carry the same message without changing its fields or state preconditions.

### 3.4 M3 session states and transitions

The in-process endpoint exposes exactly these states: `uninitialized`, `initiating`, `authenticating`, `established`, `suspended`, `expired`, `invalidated`, `revoked` and `failed`.

- A client moves `uninitialized → initiating → authenticating → established` after both proofs, authorization callbacks and encrypted finished confirmations succeed. A server enters `initiating` when it accepts a client hello and follows the same authenticated path.
- `established → suspended → established` is allowed only through the explicit local lifecycle API and a successful M2 key revalidation on resume.
- Any active state may become `expired`, `invalidated`, `revoked` or `failed`; terminal states are not reusable for a new handshake.
- Expiration, invalidation, revocation, malformed/replayed messages, proof failure, authorization rejection, frame authentication failure and recovery-required key outcomes fail closed. Terminal lifecycle calls are idempotent; a replayed protocol message is not treated as an idempotent success.
- `authenticated`, `authorized`, `synchronizationReady` and `syncEnabled` are separate observations. M3 never changes Phase 4A consent, authorization, conflict, tombstone, correction or export state.

## 4. Key derivation

Both sides compute ECDH over the fresh ephemeral private key and the peer’s ephemeral public key. HKDF-SHA-256 uses the transcript digest as salt and a canonical info structure containing protocol, version, session ID, transcript digest and an explicit direction label.

The two direction labels are exactly:

```text
client-to-server
server-to-client
```

Each label derives 32 bytes of AES key material followed by 4 bytes of nonce-prefix material. The client’s send key must equal the server’s receive key by derivation, but the keys must remain directionally separate. New sessions must never reuse a direction key.

## 5. Encrypted data frame

```json
{
  "header": {
    "protocol": "aether.secure-sync",
    "version": 1,
    "type": "sync.frame",
    "sessionId": "session-opaque-id",
    "senderDeviceId": "device-client-id",
    "direction": "client-to-server",
    "sequence": "1",
    "messageId": "opaque-message-id",
    "scopeId": "local-aether-scope",
    "schemaVersion": 1,
    "contentType": "application/json"
  },
  "nonce": "12-byte-base64url",
  "ciphertext": "AES-GCM-ciphertext-and-128-bit-tag-base64url"
}
```

The canonical serialized header is AES-GCM additional authenticated data. Header changes therefore fail authentication even though the header is visible to the relay. The payload is a canonical JSON serialization of an existing `aether.sync.*` contract or an opaque binary protocol extension.

The nonce is `directionNoncePrefix || uint64(sequence)`. Sequence values are canonical unsigned decimal strings from `0` through `2^64 - 1`; M3 reserves sequence `0` for `handshake.finished` and starts application frames at `1`. A sender must never reuse a sequence in one session and direction.

## 6. Receiver procedure

For every frame, in order:

1. Validate protocol, version, frame type, bounded identifiers, direction, content type, sequence, nonce and ciphertext shape.
2. Check the authenticated session, peer device, approved scope and expected schema.
3. Check the bounded replay window without mutating it.
4. Recompute the nonce from the receive direction prefix and sequence.
5. Authenticate/decrypt with AES-GCM and the canonical header as additional data.
6. Commit the replay-window update only after successful authentication.
7. Parse the plaintext only according to the authenticated content type.
8. Validate the resulting AETHER sync contract.
9. Apply through `src/core/sync.js`; never directly mutate application state.

A failed frame must not release plaintext or consume a replay sequence. A duplicate, stale, wrong-direction, wrong-scope, wrong-peer or wrong-session frame is rejected explicitly.

## 7. Synchronization messages inside frames

The first application payloads are:

- `sync.operation`: an existing prepared `aether.sync.operation` with an operation ID and revision; the server receipt is not operation acceptance.
- `sync.ack`: encrypted receipt containing message ID, operation ID, receipt status and bounded failure code.
- `sync.conflict`: encrypted validated conflict information when the receiving local ledger detects a conflict.
- `sync.resolve`: an explicitly approved conflict resolution; it cannot be synthesized by the relay.
- `sync.close`: an authenticated session-close reason and final acknowledged sequence.

Record payloads, memory text and private context stay inside ciphertext. Operation IDs support deduplication but are not a substitute for authenticated encryption.

## 8. Offline and reconnect behavior

The local runtime remains usable while disconnected. M4 provides a local-only outbox adapter that stores only encrypted envelopes after its caller supplies a bounded record; it does not deliver them. If the M2 storage key is unavailable, the record operation fails closed and no plaintext is stored. M5 may add approved operation/reconnection policy; it must preserve this boundary and report `awaiting-authenticated-session` rather than sending plaintext.

On reconnect:

1. create a new session and perform the full handshake;
2. send unacknowledged operations with new session sequence numbers but their original operation IDs;
3. treat duplicate receipts as idempotent acknowledgements;
4. pass accepted revisions through the existing merge state machine;
5. retain and surface explicit conflicts; and
6. require an approval-bound resolution for any conflict.

The server may reorder or redeliver frames. The client must not infer acceptance from transport delivery alone.

## 9. Failure and downgrade rules

The following are terminal or fail-closed outcomes:

- unsupported protocol/version/algorithm;
- transcript or proof mismatch;
- unknown, revoked or unauthorized identity;
- scope mismatch;
- invalid key lifecycle or missing key;
- nonce/sequence mismatch;
- replay or stale frame;
- authentication/tag failure;
- malformed sync contract;
- server receipt without operation acceptance;
- reconnect without a new authenticated session.

There is no plaintext fallback, unauthenticated retry, automatic key export, automatic conflict winner or hidden remote-provider fallback.

## 9.1 M4 local durable record envelope

M4 uses a separate local record schema and does not change the wire protocol or authorize synchronization. Its durable envelope has this conceptual shape:

```json
{
  "schema": "aether.encrypted-outbox.record",
  "schemaVersion": 1,
  "recordId": "stable-local-id",
  "recordType": "message",
  "scopeId": "local-aether-scope",
  "keyId": "device-key-id",
  "keyGeneration": 1,
  "state": "ready",
  "createdAt": "2026-12-05T00:00:00.000Z",
  "updatedAt": "2026-12-05T00:00:00.000Z",
  "metadata": { "source": "bounded-non-sensitive-label" },
  "aad": "canonical-envelope-metadata-object",
  "frame": { "header": "M1-authenticated-frame-header", "nonce": "...", "ciphertext": "..." },
  "recordDigest": "sha-256-of-canonical-stored-envelope"
}
```

The payload is never a field in the stored record. M4 derives a non-extractable AES-GCM key on demand from the M2 ECDH device-key generation using the M1 Web Crypto/HKDF composition. The M3 ephemeral session key and session object are not used as a durable key. The M1 frame's additional authenticated data binds `recordId`, `recordType`, `scopeId`, schema version, M2 `keyId`/generation, `createdAt` and the bounded metadata; changing or substituting those values fails closed. The local state sequence is `created → encrypted → persisted → ready`, followed by guarded `reserved`, `acknowledged-locally`, `failed` and `deleted` transitions. `acknowledged-locally` means only that the local state transition committed; it is not a receipt, remote acknowledgement or delivery claim. Deleted records remain as tombstones so a stable ID cannot be silently reused.

M4 uses a dedicated IndexedDB database and has no localStorage/memory fallback, fetch, WebSocket, enrollment, transport or synchronization-enable path. A transaction interruption can leave only an encrypted `persisted` record, which the restart/recovery path validates before promoting to `ready`. M5 owns offline/reconnection recovery; M6 owns production transport and authorization.

## 10. Current implementation boundary

Implemented and tested in this repository:

- non-extractable P-256 identity and ephemeral key generation;
- public-key import/export and SHA-256 fingerprints;
- transcript-bound ECDSA handshake proofs;
- P-256 ECDH plus HKDF-SHA-256 directional session material;
- AES-256-GCM frame encryption/decryption with authenticated headers;
- sequence-derived nonces and bounded replay windows;
- explicit peer/session/scope/direction checks;
- pure crypto module with no network, browser-storage or logging capability;
- dedicated local IndexedDB key-store adapter with non-extractable identity/device keys, public-only lifecycle metadata, versioned upgrade migration, local rotation/invalidation/revocation/deletion behavior and explicit failure/recovery boundaries; it does not enable synchronization;
- in-process M3 endpoint that consumes M2 `loadKey()` outcomes, validates strict hello/proof/finished messages, invokes an explicit peer authorization callback, confirms matching ephemeral session material, owns sequence/replay state and enforces the required session lifecycle;
- M4 dedicated encrypted outbox with M2-derived non-extractable local storage key, authenticated envelope metadata, corruption detection, bounded resource usage, restart recovery, explicit local states and no transport path;
- positive and adversarial M3/M4 fixtures for available, invalidated, revoked, recovery-required, missing, corrupted and deleted-tombstone key outcomes, downgrade, malformed/replayed/tampered messages, unauthorized peers, expiration, suspension, invalidation, revocation, ciphertext/AAD substitution, duplicate IDs, interruption, concurrency and idempotent deletion.

Not implemented or accepted:

- server enrollment or a production authorization service (M3 only provides an injected local callback boundary);
- browser/physical-device acceptance beyond the local M2 IndexedDB key-store contract;
- M6 production transport adapter, TLS/WSS deployment, enrollment and authorization, or a wire-level network exchange;
- M5 offline/reconnection recovery, remote receipts and `sync.js` operation integration;
- authenticated protocol key rotation/recovery state machine (the M2 adapter only provides local generation/lifecycle primitives);
- interoperability, device, penetration or independent cryptographic review.
