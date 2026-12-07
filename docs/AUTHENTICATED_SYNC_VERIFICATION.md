# AETHER authenticated sync design and crypto verification

- **Verification scope:** M0 design, M1 pure cryptographic contract, M2 persistent key-store contract and M3 in-process authenticated session contract
- **Date:** 2026-12-05 UTC
- **Implementations:** [`src/core/secure-sync.js`](../src/core/secure-sync.js), [`src/core/secure-key-store.js`](../src/core/secure-key-store.js), [`src/core/secure-session.js`](../src/core/secure-session.js)
- **Fixtures:** [`tests/secure-sync.test.mjs`](../tests/secure-sync.test.mjs), [`tests/secure-key-store.test.mjs`](../tests/secure-key-store.test.mjs), [`tests/secure-session.test.mjs`](../tests/secure-session.test.mjs)

## Evidence policy

This record distinguishes repository-local contract evidence from transport, browser, deployment and external security evidence. Passing M1/M2 tests does not prove that a server is secure, that target browsers persist keys safely, that keys are hardware-backed, that endpoints interoperate or that the protocol has received independent review.

## M1 results

The following tests passed locally with Node 22 Web Crypto:

- identity and ephemeral key generation use P-256 and retain non-extractable private keys;
- private-key PKCS8 export is rejected;
- public SPKI export/import and SHA-256 fingerprint binding work;
- client/server handshake proofs bind role, identity, session and transcript;
- altered transcript, role or expected identity fails verification;
- both roles derive interoperable, direction-separated session keys;
- AES-256-GCM encrypts/decrypts JSON frames;
- frame headers bind protocol, session, sender, direction, sequence, message, scope, schema and content type;
- altered headers fail authentication;
- peer and session binding rejects unauthorized frame metadata;
- sequence-derived nonces differ by sequence;
- failed authentication does not consume replay state;
- bounded replay windows accept permitted out-of-order frames and reject duplicates/stale frames;
- the module has no network, browser-storage or logging capability.

Command:

```text
node --test tests/secure-sync.test.mjs
```

Expected M1 result: **8 passed, 0 failed**. The M2 adapter fixture file adds **13 passed, 0 failed**; the M3 endpoint fixture file adds **13 passed, 0 failed**; the full repository suite is reported in `TEST_REPORT.md`.

## M3 in-process authenticated session results

`node --test tests/secure-session.test.mjs` passed **13/13** deterministic fixtures using Node 22 Web Crypto and fake IndexedDB-backed M2 stores:

- both client and server load M2 identity/device outcomes and complete transcript-bound proof authentication;
- each side creates fresh non-extractable ephemeral ECDH material and derives matching direction-separated session keys through `secure-sync.js`;
- both roles exchange encrypted sequence-zero `handshake.finished` confirmations before entering `established`;
- explicit peer authorization, scope binding, exact algorithm binding and redacted public snapshots remain separate from Phase 4A synchronization readiness;
- application frame sequence allocation and replay-window ownership are endpoint-local and authentication failures terminate the session without releasing plaintext;
- invalidated, revoked, recovery-required, missing, corrupted and deleted-tombstone M2 outcomes fail closed with their source codes retained only as redacted failure metadata;
- malformed, downgraded, tampered, replayed and unauthorized handshakes are rejected;
- expiration, suspension/resume, M2 revalidation, invalidation, revocation, idempotent terminal calls and precondition failures are covered;
- the module source contains no network, browser-storage, connector, logging or synchronization-enable path.

This is an in-process Node contract only. It does not establish network authentication, a production authorization service, interoperability, browser/device acceptance, hardware-backed protection, transport security or production E2EE readiness.

## M2 persistent key-store results

`node --test tests/secure-key-store.test.mjs` passed **13/13** deterministic fixtures using Node 22 Web Crypto and `fake-indexeddb`:

- separate `aether-secure-keyring-v1` `keys`/`lifecycle` stores for identity and device keys;
- version-1-to-version-2 upgrade that creates the lifecycle store and migrates only public markers;
- restart retrieval of non-extractable identity keys with a successful signing probe;
- identity and device retrieval/rotation with a fresh non-extractable generation and terminal prior-key revocation;
- rejected PKCS8 export and non-enumerable key handles in returned load results;
- stable SPKI/SHA-256 fingerprints and public-only metadata serialization;
- missing-record lifecycle markers that block silent regeneration;
- corrupt public metadata detection, private-handle removal and `recovery-required` state;
- explicit transaction-aborted, quota, unavailable-connection and permission/private-mode categories;
- terminal revocation and explicit invalidation with private-handle deletion and public-only lifecycle metadata;
- deletion that removes the key record but retains a `KEY_DELETED` recovery tombstone;
- reconciliation with `sync.js` lifecycle states without enabling synchronization; and
- concurrent creation/retrieval with one durable identity and no replacement.

The M2 adapter does not use `persistence.js`, localStorage, memory fallback, ordinary AETHER state, backup envelopes, logs, diagnostics or URLs for private keys. It does not downgrade to extractable keys or assert hardware-backed storage. These are source/test boundary claims, not browser security-review findings.

## Security claims deliberately not made

The following remain incomplete and are not marked verified:

- production HTTPS/TLS/WSS transport;
- server identity provisioning or device authorization;
- browser/physical-device acceptance of the M2 IndexedDB key store (the local contract is implemented and tested);
- encrypted outbox and `AetherStore`/`sync.js` integration;
- authenticated `handshake.finished` network exchange and production transport;
- disconnect/reconnect interoperability;
- authenticated protocol rotation and remote recovery implementation (M2 local generation rotation, invalidation, revocation, deletion and recovery-required handling plus M3 session closure are tested in-process);
- browser compatibility or physical-device behavior;
- traffic-analysis/metadata protection;
- penetration testing;
- independent cryptographic or protocol review;
- production end-to-end encryption acceptance.

## Regression gate

The complete repository regression suite, syntax/build/requirements/package checks, dependency audit and documentation diff check must pass before this milestone is committed. Phase 3.5 evidence remains unchanged and no externally blocked row is promoted by this design.
