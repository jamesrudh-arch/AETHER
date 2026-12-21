# AETHER M4 traceability and blocker register

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Implementation: [`../src/core/encrypted-outbox.js`](../src/core/encrypted-outbox.js)
Fixtures: [`../tests/encrypted-outbox.test.mjs`](../tests/encrypted-outbox.test.mjs)
Browser evidence: [`M4_BROWSER_ACCEPTANCE_EVIDENCE.md`](M4_BROWSER_ACCEPTANCE_EVIDENCE.md)
Independent review package: [`M4_INDEPENDENT_REVIEW_PACKAGE.md`](M4_INDEPENDENT_REVIEW_PACKAGE.md)
External action register: [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md)
B4 analysis: [`M4_B4_EVICTION_ANALYSIS.md`](M4_B4_EVICTION_ANALYSIS.md)
B6 physical-device procedure: [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md)
Final closure report: [`M4_FINAL_ACCEPTANCE_CLOSURE.md`](M4_FINAL_ACCEPTANCE_CLOSURE.md)
Related ledger: [`AETHER_EXECUTION_STATE.json`](AETHER_EXECUTION_STATE.json)

## Status vocabulary

- **PASS** — the repository-local M4 contract is implemented and covered by repeatable evidence.
- **FAIL** — a required M4 behavior is known to fail. No M4 row is currently FAIL.
- **BLOCKED** — the evidence requires a browser/device/deployment or later-milestone capability that is intentionally unavailable in M4.
- **UNVERIFIED** — the behavior may exist in the design or code boundary, but this repository run does not establish it.

A local Node/fake-IndexedDB PASS never promotes a BLOCKED or UNVERIFIED external row to production acceptance.

## Evidence identity and action ownership

The earlier genuine browser run `47968405390` remains permanently bound to tested runtime/harness commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`. The range through closure-control HEAD `4b76671a639035fce663cadd86ca8b10a68f741b` contains 32 changed paths, `2,638` insertions and `96` deletions limited to `.aether`, documentation/evidence and `scripts/aether-continuity.mjs`; no `src/`, `.github/` or `scripts/m4-browser-acceptance.mjs` path changed. Aggregate run `47996905042` is separately bound to tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329` and evidence commit `7749de7afe786a12bfa63329972159e57fea2457`; it records B1/B2/B3/B5 PASS and B4/B6 BLOCKED. B4-only run `48009200106` is separately bound to tested commit `950da4561b847f61c50146a91efe930c39f82e2e` and evidence commit `529d937a20e148e083f65207fed7c9a571a6af24`; it records a disk-backed BLOCKED result with the record surviving fresh-context recovery and no attributable diagnostic. Neither run supplies physical-device or independent-review evidence, and no result is silently transferred across commits.

Requirement-level status, named owner roles, exact missing evidence, next executable action and dependency are maintained in [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md). B4's mechanism distinction, missing-proof diagnosis and one-time loopback-ext4 gate are in [`M4_B4_EVICTION_ANALYSIS.md`](M4_B4_EVICTION_ANALYSIS.md); the complete physical-device handoff and bundle validator are in [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md) and `scripts/m4-b6-evidence.mjs`.

## Approved owner decisions

- **Migration:** require v1-to-v2 migration wherever a supported installation may contain v1 records. The local implementation upgrades the existing database to version 2, validates and decrypts v1 active records through the M2-authorized generation, re-encrypts with v2 bindings, preserves tombstones, drops unknown fields, and commits migration plus its completion marker atomically. Failed migration remains fail-closed and leaves legacy data available for retry.
- **Concurrent deletion:** both racing callers receive successful idempotent outcomes when the final state is a valid deleted tombstone. The operation never treats a deletion race loser as a concurrency failure solely because another caller won.
- **Hardware:** hardware-backed protection is explicitly unclaimed and is not an M4 acceptance requirement. Non-extractability is not hardware attestation; no hardware-backed PASS is recorded.

These decisions do not close the separate browser/device or independent-review evidence rows, and M4 is not declared accepted while those rows remain BLOCKED/UNVERIFIED.

## M4 acceptance matrix

| ID | Mandatory requirement | Status | Evidence / boundary |
| --- | --- | --- | --- |
| M4-01 | Dedicated durable local record store, separate from ordinary AetherStore snapshots | PASS | `aether-encrypted-outbox-v1` remains the dedicated namespace; database version 2 upgrades the existing v1 store and retains the separate `records` object store. |
| M4-02 | Structured records with stable bounded IDs, metadata, schema version and key generation | PASS | Record validator and restart fixture. |
| M4-03 | Payload encrypted before persistence with authenticated encryption | PASS | Existing M1 AES-GCM secure-frame primitive is called before `records.add()`. Raw-record assertion contains no payload/plaintext field. |
| M4-04 | Authenticated metadata binding prevents ciphertext substitution between records | PASS | M1 additional authenticated data binds record ID/type/scope/schema/key ID/generation/creation time/metadata; tampering and cross-record substitution fixtures fail closed. |
| M4-05 | Corruption detection and integrity validation | PASS | SHA-256 canonical record digest, structural validation, frame validation and AES-GCM authentication. |
| M4-06 | M2 device-key boundary is authoritative | PASS | Every encrypt/decrypt/recovery key load calls `keyStore.loadKey(deviceKeyId)` and requires an available device generation in the configured scope. |
| M4-07 | Local encryption-key lifecycle is explicit and no M3 ephemeral session secret is a permanent key | PASS | Domain-separated HKDF derives a non-extractable AES-GCM key on demand; no `secure-session.js` import and no derived key persistence. |
| M4-08 | Missing, unavailable, invalidated, revoked, recovery-required and deleted-tombstone keys fail closed | PASS | M2 lifecycle fixtures are consumed by M4 key-closure fixtures; no silent regeneration or alternate authority. |
| M4-09 | Explicit states: created, encrypted, persisted, ready, reserved, acknowledged locally, failed, deleted | PASS | Enqueue state history and guarded reserve/release/local-ack/fail/retry/delete methods. |
| M4-10 | Local acknowledgement is not remote delivery or operation acceptance | PASS | `acknowledgeLocally()` returns `remoteDelivered: false`; no transport exists. |
| M4-11 | Atomic/interruption-safe encrypted writes | PASS at local and recorded Chromium harness boundary | Transactional insertion and injected post-persist interruption recover an encrypted `persisted` record; genuine Chromium run `47996905042` recovered the record after the interrupted boundary. This is not an OS-kill or hardware-backed crash claim. Earlier run `47968405390` remains historical. |
| M4-12 | Bounded resource usage and quota/exhaustion handling | PASS locally | Payload, metadata, active-record and total-byte bounds; capacity/quota failures do not fall back. |
| M4-13 | Duplicate insertion and concurrent operations are guarded/idempotent | PASS | Stable-ID duplicate/concurrent insertion fixtures plus optimistic state updates; approved concurrent deletion policy now returns successful outcomes to both racing callers when a valid tombstone wins. |
| M4-14 | Malformed/corrupt records fail closed | PASS | Schema/state/AAD/frame/digest corruption fixture. |
| M4-15 | Restart/reload and schema compatibility at the M4 version boundary | PASS | Local fixture migrates v1 active records to v2 by validated decrypt/re-encrypt, preserves tombstones, writes an atomic completion marker, reloads/decrypts after migration, and refuses corrupted v1 input without destroying the legacy record. Browser/device upgrade durability remains BLOCKED. |
| M4-16 | Idempotent deletion and stable-ID tombstones | PASS | Sequential and two-adapter race fixtures both resolve successfully when deletion wins; final raw state is one ciphertext-free tombstone and stable-ID reuse remains rejected. Cross-browser/tab evidence is BLOCKED. |
| M4-17 | AetherStore composition does not copy sensitive plaintext into ordinary state/export | PASS | Explicit delegation methods and composition fixture; ordinary snapshot/export does not contain outbox payload. |
| M4-18 | Phase 4A consent, authorization, conflicts, tombstones and export authority remain unchanged | PASS | No M4 import or mutation of `sync.js` authority; regression suite and source boundary. |
| M4-19 | No network, WebSocket, fetch delivery, enrollment or background transmission | PASS | M4 source guard and diagnostics report `networkEnabled: false`; no transport code was added. |
| M4-20 | M5 offline/reconnection recovery, receipts and remote operation acceptance | UNVERIFIED | Intentionally not implemented in M4; assigned to M5. Local `ready`/`acknowledged-locally` must not be interpreted as delivery. |
| M4-21 | M6 production transport, server authorization, enrollment and secure deployment | UNVERIFIED | Intentionally not implemented in M4; assigned to M6. |
| M4-22 | Browser private-mode/quota/termination and named-device persistence | BLOCKED | Aggregate run `47996905042` covers B1/B2/B3/B5 for the explicit persistent-profile-only policy; disk-backed B4 run `48009200106` captured the required negative observability but the record survived and no attributable eviction occurred; B6 remains unverified. No local substitute is promoted. |
| M4-23 | Hardware-backed key protection and independent security review | UNVERIFIED | Owner explicitly approved hardware-backed protection as unclaimed and not an M4 acceptance requirement; code reports `hardwareBacked: not-asserted`. `M4_INDEPENDENT_REVIEW_PACKAGE.md` is prepared, but independent cryptographic/platform review has not occurred. |
| M4-24 | Production end-to-end encryption claim | UNVERIFIED | Not claimed. M4 proves only the local encrypted-outbox contract boundary. |

## Current external/review evidence

- **Software-verifiable quality gate:** **PASS** for `CANON-20-361-all-existing-tests-must-be-r`. At exact commit `e7baf5947c94bb67983c9fb462fc1c5bb08a074b`, `npm test` executed all 24 `tests/*.test.mjs` files and passed 179/179 tests with zero failures, cancellations or skips. Evidence: `docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/e7baf5947c94bb67983c9fb462fc1c5bb08a074b/npm-test.json`, SHA-256 `d240a7249a0a3083a2b356b272d17822a5f7dbea4b832cd115be71109b5ec35a`. This closes only the local regression criterion and does not promote browser/device/reviewer requirements.
- **Repository-local agency boundary gates:** **PASS** for `CANON-6-104`, `CANON-13-214`, `CANON-13-217`, `CANON-13-218` and `CANON-14-244`. The focused suite at exact commit `4e0a033e33863396f06db07471dfc6bc946b17b3` passed 5/5 tests covering risk/side-effect classification, modular tool registration, untrusted output validation, idempotency propagation/deduplication and exact human approval. Evidence: `docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/4e0a033e33863396f06db07471dfc6bc946b17b3/agency-boundaries.json`, SHA-256 `7d65e22d919d63d2c1c0ea71cf058557dfe20cb794d70d7205dbd1ac26206642`. These are local software criteria only; they do not close B4, B6 or C1-C4.
- **Browser cases:** **B1/B2/B3/B5 PASS; B4/B6 BLOCKED.** Aggregate run `47996905042` used Playwright Chromium `159.0.8154.6` and persisted checksummed evidence. B2 enforces the owner-approved persistent-profile-only policy and rejects ephemeral/private use before key or record persistence; B3 is verified only for the recorded constrained Chromium profile. Disk-backed run `48009200106` used large-root ext4, captured CDP/web/filesystem evidence and fresh-context recovery, but the record survived and no browser diagnostic attributed eviction. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact; the Browser/OS environment owner must diagnose setup or provide a materially different approved environment. B6 lacks named physical iPhone/Safari evidence. See the evidence directories and `docs/M4_FINAL_ACCEPTANCE_CLOSURE.md`.
- **C1-C4:** **UNVERIFIED**. The exact-commit review package and machine-readable hash manifest are prepared for review target `a5932715908f658f7619af21f22c65866c87e268`; the scope includes applicable authentication/session, enrollment non-claim, local-vs-production E2EE and trust-boundary findings. No independent reviewer, signature or finding disposition exists. See `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`, `docs/M4_INDEPENDENT_REVIEW_MANIFEST.json` and the owner appointment request in `docs/M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`.
- **Hardware:** **NOT ASSERTED**. The owner decision remains that hardware-backed protection is not an M4 requirement; no hardware-backed claim is made.

## Blockers and disposition

| Blocker | Status | Owner / next milestone | Disposition |
| --- | --- | --- | --- |
| Browser IndexedDB private/quota/termination evidence | BLOCKED | External acceptance / Phase 3.5 register | Keep visible; do not simulate or promote. |
| M5 offline/reconnection and receipt semantics | UNVERIFIED | M5 | Do not add delivery logic to M4. |
| M6 HTTPS/WSS transport and server authorization/enrollment | UNVERIFIED | M6 | No endpoint or background transmission in M4. |
| Authenticated protocol rotation/recovery | UNVERIFIED | Later reviewed milestone | M2 local rotation/revocation is not protocol rotation/recovery. |
| Hardware-backed protection/interoperability | UNVERIFIED | Named-device/external review | Do not make a hardware or interoperability claim. |
| Independent cryptographic/protocol review | UNVERIFIED | Pre-production gate | Required before remote enablement. |

## Verification commands

The M4 fixture and all repository gates must remain green:

```text
node --test tests/encrypted-outbox.test.mjs
npm test
npm run check
npm run build
npm run requirements
npm run phase35:package
npm audit --omit=dev --audit-level=high
git diff --check
```

The 408-row canon inventory and Phase 3.5 matrix remain unchanged by M4. This document is an M4 traceability supplement, not a replacement for the canon or the external acceptance register.
