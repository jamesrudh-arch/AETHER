# AETHER authenticated synchronization threat model

- **Status:** Initial design threat model; not an external security review
- **Date:** 2026-12-05 UTC
- **System:** Optional authenticated transport for the existing local-only synchronization ledger
- **Boundary:** [`AUTHENTICATED_TRANSPORT_ADR.md`](AUTHENTICATED_TRANSPORT_ADR.md), [`END_TO_END_ENCRYPTION_ADR.md`](END_TO_END_ENCRYPTION_ADR.md), [`AUTHENTICATED_SYNC_PROTOCOL.md`](AUTHENTICATED_SYNC_PROTOCOL.md)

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
| Sync records, memories, revisions and conflict payloads | High | High | Local AETHER state and encrypted frames |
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
| T5 | Device impersonation | Transcript-bound ECDSA proof plus explicit authorization registry | Unknown fingerprint and wrong-role proof are rejected | Proof tested; registry not implemented |
| T6 | Public-key substitution | Fingerprint binding, signed transcript and configured server trust | Changed key/fingerprint fails verification | Proof/fingerprint tested; deployment trust not tested |
| T7 | Algorithm downgrade | Versioned suite is in transcript and unsupported suites fail closed | No common secure suite means no session | Contract constants tested; negotiation not implemented |
| T8 | Scope confusion | Scope is local policy input and authenticated frame AAD | Frame for another scope is rejected | Tested locally |
| T9 | Nonce reuse | Fresh session keys; direction-specific prefix plus sequence | Reused sequence/nonce is rejected and never generated by sender state | Nonce derivation/replay tested; sender persistence not implemented |
| T10 | Key extraction from logs/backups | Non-extractable private keys, separate IndexedDB keyring, public-only diagnostics/markers, non-enumerable handles and no key export | Negative fixtures find no private handle in metadata, backups, ordinary snapshots or lifecycle markers | M2 Node/fake-IndexedDB boundary tested; browser/XSS/security review not tested |
| T11 | Lost device remains authorized | Revocation checked before session acceptance; rotation closes sessions | Revoked identity cannot establish a new session | Design only; authorization service absent |
| T12 | Recovery account takeover | No ad hoc recovery phrase; old-device/out-of-band approval and revocation | Recovery threat model and abuse tests pass | Design only; recovery not implemented |
| T13 | Relay reads metadata | Minimized headers and no payload/plaintext logging | Logs contain no payload/secret; metadata exposure is documented | Design only |
| T14 | Relay drops/reorders frames | Acknowledgements distinguish receipt from acceptance; local outbox/retry and conflict ledger | Offline/reconnect test preserves operation IDs and conflicts | Design only |
| T15 | Malicious authenticated peer sends valid stale content | Existing `sync.js` validation and explicit conflict state machine | No automatic winner or stale resurrection | Phase 4A tested; remote integration not implemented |
| T16 | XSS invokes keys or reads plaintext | Existing CSP/permissions boundary, strict input handling, user approval, short-lived sessions | Browser security review and injected-script tests | Existing code boundary; security review required |
| T17 | Supply-chain/deployment replacement | Locked dependencies, build checks, deployment integrity and external review | Reproducible artifact and deployment verification | Local lock/build evidence only |
| T18 | Browser/crypto implementation defect | Platform Web Crypto, compatibility matrix and independent review | Named-browser tests and review report | Node Web Crypto only |
| T19 | Denial of service via high sequence injection | Replay state commits only after successful authentication; session rate/size limits | Failed frames cannot advance replay state; resource limits hold | Crypto contract tested; transport limits not implemented |
| T20 | Plaintext fallback during outage | Local-only queue and explicit waiting state; no unauthenticated retry | Disconnect test never transmits plaintext | Design only |

## 5. Security invariants

The implementation must preserve these invariants:

- No private key bytes enter JSON, localStorage, URLs, logs, backups or ordinary AETHER state.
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

## 6. Required security acceptance plan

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
