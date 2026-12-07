# AETHER authenticated sync design and crypto verification

- **Verification scope:** M0 design plus M1 pure cryptographic contract
- **Date:** 2026-12-05 UTC
- **Implementation:** [`src/core/secure-sync.js`](../src/core/secure-sync.js)
- **Fixtures:** [`tests/secure-sync.test.mjs`](../tests/secure-sync.test.mjs)

## Evidence policy

This record distinguishes repository-local contract evidence from transport, browser, deployment and external security evidence. Passing M1 tests does not prove that a server is secure, that a browser stores keys safely, that endpoints interoperate or that the protocol has received independent review.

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

Expected result for this milestone: **8 passed, 0 failed**.

## Security claims deliberately not made

The following remain incomplete and are not marked verified:

- production HTTPS/TLS/WSS transport;
- server identity provisioning or device authorization;
- persistent IndexedDB key storage;
- encrypted outbox and `AetherStore`/`sync.js` integration;
- authenticated `handshake.finished` network exchange;
- disconnect/reconnect interoperability;
- rotation, revocation and recovery implementation;
- browser compatibility or physical-device behavior;
- traffic-analysis/metadata protection;
- penetration testing;
- independent cryptographic or protocol review;
- production end-to-end encryption acceptance.

## Regression gate

The complete repository regression suite, syntax/build/requirements/package checks, dependency audit and documentation diff check must pass before this milestone is committed. Phase 3.5 evidence remains unchanged and no externally blocked row is promoted by this design.
