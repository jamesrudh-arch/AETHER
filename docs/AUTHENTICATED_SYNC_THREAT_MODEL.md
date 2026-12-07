# AETHER authenticated synchronization threat model

- **Status:** M4 local encrypted-outbox contract exercised; not an external security review
- **Date:** 2026-12-05 UTC
- **System:** M1/M2/M3 authenticated-session foundation plus M4 durable local encrypted outbox for the existing local-only synchronization ledger; production transport remains disabled
- **Boundary:** [`AUTHENTICATED_TRANSPORT_ADR.md`](AUTHENTICATED_TRANSPORT_ADR.md), [`END_TO_END_ENCRYPTION_ADR.md`](END_TO_END_ENCRYPTION_ADR.md), [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md), [`../src/core/secure-session.js`](../src/core/secure-session.js), [`../src/core/encrypted-outbox.js`](../src/core/encrypted-outbox.js), [`M4_TRACEABILITY.md`](M4_TRACEABILITY.md)

## 1. Security objectives

A future implementation must provide evidence for all of the following before a production endpoint is enabled:

1. Only an explicitly authorized device identity can establish an AETHER sync session for an approved scope.
2. A relay cannot read synchronization payloads, memory text, task content, credentials or private context.
3. Frames cannot be altered, replayed across a session, replayed within the bounded window or accepted for another scope/direction/session.
4. Disconnection and reconnection do not bypass local consent, key lifecycle, operation approval or conflict resolution.
5. Lost, revoked or rotated devices cannot establish new sessions after the authorization boundary takes effect.
6. Diagnostics, logs, URLs, backups and error objects do not expose private keys, plaintext payloads or bearer secrets.
7. The system reports uncertainty and unavailable external evidence instead of claiming secure deployment based on local fixtures.

## 2. Assets

| Asset | Confidentiality | Integrity/availability | Location/boundary |
| --- | --- | --- | --- |
| Device identity private key | Critical | Critical | Non-extractable platform `CryptoKey` in the dedicated M2 IndexedDB key store; never ordinary AETHER state |
| Ephemeral session private key | Critical, short-lived | Critical | In-memory session context only |
| Session AES keys and nonce prefixes | Critical | Critical | In-memory session context only |
| Sync records, memories, revisions and conflict payloads | High | High | Ordinary local state, M4 encrypted outbox and future encrypted frames |
| M4 outbox envelope metadata/ciphertext | Metadata: medium; ciphertext: high | High | Separate `aether-encrypted-outbox-v1` IndexedDB `records` store; no plaintext payload |
| Consent, scope and authorization state | High | Critical | Local policy plus server/device registry |
| Public keys and fingerprints | Low confidentiality | High integrity | Device registry, handshake and redacted local metadata |
| Sequence/replay state and operation IDs | Medium metadata | High integrity | Session/outbox/ledger state |
| Server routing metadata | Medium | Medium | Relay logs and delivery state |
| Security diagnostics and evidence | High | High integrity | Local report/log boundary; redacted only |

## 3. Actors and trust assumptions

### Actors

- **Authorized user:** may approve a bounded device/scope and conflict resolution.
- **Authorized device:** owns an identity key and may request sync only within its approved scope.
- **Unregistered device:** may possess a valid key but has no access until explicitly enrolled.
- **Network attacker:** can observe, delay, drop, reorder, duplicate and alter transport bytes.
- **Malicious relay/server operator:** can inspect metadata, refuse delivery, alter public responses and attempt to inject frames, but is not given plaintext content keys.
- **Compromised browser/process/device:** may read live plaintext, invoke available CryptoKey operations, alter the UI or suppress consent; E2EE cannot repair a compromised endpoint.
- **Malicious or stale synchronized peer:** may send validly authenticated but semantically stale or conflicting revisions.
- **Supply-chain or deployment attacker:** may replace JavaScript, server configuration or trust material before the client runs.

### Assumptions that require evidence

- The deployed origin uses a valid secure context and a correctly configured TLS stack.
- The Web Crypto implementation on each supported browser correctly implements the selected algorithms.
- The AETHER bundle and server are deployed with integrity controls and reviewed CSP/permissions policy.
- Device authorization and revocation state are stored and checked by a separately reviewed service.
- Users can distinguish a real approval from an attacker-controlled prompt or recovery request.

These are assumptions, not current repository evidence.

## 4. Threat analysis

| ID | Threat | Mitigation/design response | Acceptance requirement | Current status |
| --- | --- | --- | --- | --- |
| T1 | Network observer reads sync content | AES-256-GCM E2EE payloads; TLS protects outer channel | Interoperability and ciphertext-only inspection show no plaintext | Crypto contract tested; network not tested |
| T2 | Network attacker alters a frame | AES-GCM tag authenticates canonical header and ciphertext | Header/ciphertext tampering is rejected before plaintext release | Tested locally |
| T3 | Replay within a live session | Directional sequence, nonce derivation and bounded replay window | Duplicate/stale/out-of-window frames are rejected | Tested locally |
| T4 | Old-session frame replayed after reconnect | New ephemeral session keys, session binding and authorization | Frame from a closed/unknown session cannot decrypt or apply | Session contract tested; transport lifecycle not tested |
| T5 | Device impersonation | Transcript-bound ECDSA proof plus an explicit injected authorization callback | Unknown fingerprint and wrong-role proof are rejected | M3 proof and unauthorized-peer fixtures pass; production registry absent |
| T6 | Public-key substitution | Fingerprint binding, signed transcript and configured server trust | Changed key/fingerprint fails verification | M3 hello/proof binding tested; deployment trust not tested |
| T7 | Algorithm downgrade | Exact versioned suite is in each transcript and unsupported suites fail closed | No common secure suite means no session | M3 downgrade fixtures pass |
| T8 | Scope confusion | Scope is negotiated locally and authenticated in frame AAD | Frame for another scope is rejected | M3 scope fixtures pass |
| T9 | Nonce reuse | Fresh session ephemeral material; M4 generates a fresh per-record nonce prefix and binds the frame to the stable record ID/key generation | Reused or changed nonce cannot release plaintext | PASS in M1/M3/M4 local fixtures; browser/device behavior not tested |
| T10 | Key or plaintext extraction from logs/backups | Non-extractable M2 private keys, on-demand non-extractable M4 derived AES key, encrypted payload-only outbox records, public-only diagnostics/markers and no key export | Negative fixtures find no private handle or sensitive payload in metadata, snapshots, diagnostics or outbox records | PASS at Node/fake-IndexedDB M2/M4 boundary; browser/XSS/security review not tested |
| T11 | Lost device remains authorized | M2 revoked/invalidation outcomes close sessions before establishment or on resume; authorization callback remains explicit | Revoked identity cannot establish a new session | M3 local revocation fixtures pass; production registry/service absent |
| T12 | Recovery account takeover | No ad hoc recovery phrase; recovery-required/missing/corrupt/tombstone outcomes fail closed and cannot silently replace keys | Recovery threat fixtures do not establish a session | M3 local outcomes pass; recovery protocol not implemented |
| T13 | Relay or local storage reads metadata | M4 stores only bounded non-sensitive envelope metadata; payload and caller message text are encrypted; future relay metadata remains minimized | No payload/plaintext appears in an outbox record or diagnostic; visible metadata is documented | PASS for M4 local record boundary; relay metadata design only |
| T14 | Interrupted local write or future relay drops/reorders frames | M4 transactional encrypted insertion, persisted-to-ready recovery, stable IDs and explicit local states; M5/M6 must add receipt/acceptance handling | Restart preserves ciphertext and stable IDs; future offline/reconnect preserves conflicts | M4 local interruption/concurrency PASS; relay/offline behavior M5/M6 NOT IMPLEMENTED |
| T15 | Malicious authenticated peer sends valid stale content | Existing `sync.js` validation and explicit conflict state machine | No automatic winner or stale resurrection | Phase 4A tested; remote integration not implemented |
| T16 | XSS invokes keys or reads plaintext | Existing CSP/permissions boundary, strict input handling, user approval, short-lived sessions and redacted M3 snapshots | Browser security review and injected-script tests | Existing code boundary; security review required |
| T17 | Supply-chain/deployment replacement | Locked dependencies, build checks, deployment integrity and external review | Reproducible artifact and deployment verification | Local lock/build evidence only |
| T18 | Browser/crypto implementation defect | Platform Web Crypto, compatibility matrix and independent review | Named-browser tests and review report | Node Web Crypto only |
| T19 | Denial of service via high sequence or unbounded local records | Replay state commits only after successful authentication; M4 bounds payload, metadata, active records and total bytes and rejects quota failures | Failed frames cannot advance replay state; local resource bounds hold | PASS for M3 replay and M4 local limits; transport rate limits not implemented |
| T20 | Plaintext fallback during outage or unavailable key | M4 has no unsafe persistence fallback, derives only from an available M2 device key and leaves records encrypted/local when a key is unavailable; M5 must preserve this on reconnect | Key/storage failures do not release or transmit plaintext | PASS at M4 local boundary; disconnect/reconnect not implemented |

## 5. M3/M4 local evidence and residual boundary

`tests/secure-session.test.mjs` exercises the M3 in-process endpoint with Node Web Crypto and real M2 fake-IndexedDB key-store outcomes. `tests/encrypted-outbox.test.mjs` exercises the M4 adapter with the same Web Crypto and fake IndexedDB boundary. M4 covers:

- separate database/schema and structured records with stable bounded IDs, SHA-256 corruption detection and no ordinary-state fallback;
- M2 device-key loading for every encryption/decryption boundary, domain-separated HKDF derivation of a non-extractable AES-GCM key and no M3 session-secret import;
- authenticated record identity, scope, schema, key ID/generation, creation time and non-sensitive metadata binding;
- modified ciphertext/AAD, cross-record substitution, malformed/corrupt records, duplicate IDs, concurrent insertion, key absence/invalidation/revocation/deletion tombstones, bounded quota, interrupted persisted writes, restart/reload and guarded state transitions;
- local `acknowledged-locally` semantics that explicitly report `remoteDelivered: false`, idempotent deletion tombstones and no network capability.

This is repository-local Node Web Crypto/fake-IndexedDB evidence only. It does not establish browser quota/private-mode behavior, browser-killed IndexedDB transactions, physical-device persistence, hardware-backed protection, a network peer, TLS origin, server authorization/enrollment, cross-process transport, interoperability, traffic-analysis resistance, deployment security, independent review or production E2EE. M4 does not implement M5 offline/reconnect recovery or M6 production transport and authorization, and it does not change Phase 4A consent, authorization, conflict, tombstone, correction or export authority.

## 6. Security invariants

The implementation must preserve these invariants:

- No private key bytes or M3 ephemeral session secrets enter JSON, URLs, logs, backups, ordinary AETHER state or the M4 outbox.
- No M4 outbox record persists a sensitive payload in plaintext; only bounded envelope metadata, authenticated ciphertext and a corruption digest are durable.
- Every M4 encrypted record is bound to its stable record ID, scope, schema, record type, M2 key ID/generation, creation time and metadata; substitution fails closed.
- M4 never reports local persistence as remote receipt, operation acceptance or delivery.
- No frame is accepted without a verified session, peer, direction, scope, sequence and tag.
- Failed authentication does not advance replay state.
- A sequence number is never reused with a direction key.
- New sessions use new ephemeral key agreement material.
- A valid signature from an unauthorized identity is not accepted.
- Local invalidation, revocation and deletion tombstones remove or block private-key use; Phase 4A authorization remains closed until an explicit recovery/rekey transition, and reconnect cannot bypass it.
- Transport receipt is not operation acceptance.
- Encrypted payload validation still passes through the existing local sync state machine.
- No conflict is automatically resolved because transport delivery succeeded.
- No financial, trading, broker, wallet or payment capability is added.

## 7. Required security acceptance plan

Before enabling a remote endpoint:

1. Run the pure crypto contract suite in Node and at least the named supported browsers.
2. Run deterministic interoperability fixtures against an independently implemented test peer or a separately reviewed reference implementation.
3. Run negative tests for every threat row T1–T20 that is repository-solvable.
4. Run a loopback transport with disconnect, reorder, duplication, timeout and reconnect faults.
5. Run the local M2 key-store tests for schema upgrade, restart/retrieval, missing/corrupt key, rotation, invalidation, deletion, revocation, transaction/quota/permission failure and recovery-required states; separately run named-browser/device persistence, authenticated protocol rotation and recovery acceptance.
6. Run deployment tests for TLS, origin policy, CSP, server authorization, redaction and no-secret logging.
7. Obtain an independent cryptographic/protocol review and record scope, findings and disposition.
8. Execute named device/browser acceptance; do not promote external rows from local test results.

The current repository has not performed steps 2, 4, 6, 7 or 8 for this design. M2 closes only the local deterministic key-store contract boundary; browser/device persistence, transport, deployment, interoperability and external review remain unclaimed. The evidence record is [`AUTHENTICATED_SYNC_VERIFICATION.md`](AUTHENTICATED_SYNC_VERIFICATION.md).
