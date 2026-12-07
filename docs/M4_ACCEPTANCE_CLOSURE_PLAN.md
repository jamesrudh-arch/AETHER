# M4 targeted acceptance-closure plan

- **Plan date:** 5 December 2026 UTC
- **Branch:** `arena/525782f8-aether`
- **Current committed baseline:** `205e6247c538e22f4e5ab31c8eb9d1098a4af41d` (focused closure implementation and local evidence)
- **M4 implementation audited:** `bae9fb36bd78f61e64e059bfedfb4781026d4b1a`
- **Existing audit:** [`M4_INDEPENDENT_AUDIT.md`](M4_INDEPENDENT_AUDIT.md)
- **Scope:** approved focused M4 closure work only; no M5/M6 expansion

This is a closure plan, not an implementation authorization. It does not start M5 or M6, add transport/enrollment/synchronization, change Phase 4A authority, alter the ordinary persistence boundary, or make a production E2EE or hardware-backed-security claim.

## Baseline invariants

The following must remain unchanged while closure evidence is collected:

- `npm test` regression baseline: **167 passing tests** before closure-only additions; the baseline remains green and additions are reported separately.
- Canon requirement inventory: **408 items** in `docs/AETHER_REQUIREMENTS.json`.
- Phase 4A remains the authority for local policy, consent, authorization, revisions, conflicts, tombstones, corrections and exports.
- M4 remains local-only: no network delivery, enrollment, synchronization enablement, reconnect logic, M5 receipt semantics, or M6 authorization.
- `aether-encrypted-outbox-v1` remains a separate IndexedDB namespace; no ordinary snapshot/localStorage/memory fallback may receive outbox plaintext.
- PR #1 remains open and unmerged.
- Any new browser/device/reviewer harness is audit evidence only and must not silently become production runtime code.

## Closure status vocabulary

- **OPEN — automatic:** can be closed with repository tests, static/source checks or deterministic fixtures.
- **OPEN — browser/device:** requires a real browser profile, secure origin or physical device.
- **OPEN — independent review:** requires an external reviewer who did not author the implementation or acceptance evidence.
- **OPEN — owner decision:** cannot be closed by a test; a scope, policy or semantic decision is required first.
- **PASS:** the specified evidence has been collected and reviewed against an explicit acceptance rule.
- **BLOCKED:** the required environment or prerequisite is unavailable; do not infer a pass.

## Approved owner decision record

The owner approved all three focused decisions before implementation work:

1. **Forward migration required:** supported installations that can contain v1 records must perform a v1-to-v2 migration on open. The implementation keeps the existing database name, upgrades the IndexedDB database to version 2, validates v1 records, decrypts active payloads through the authorized M2 device-generation key, re-encrypts them under v2 AAD/frame bindings, preserves deleted tombstones without ciphertext, and commits record changes plus a completion marker atomically. Migration failure is fail-closed and leaves legacy records available for retry/recovery.
2. **Concurrent deletion both-success:** when two local deletion calls race and the final state is a valid deleted tombstone, both callers resolve successfully and neither reports `OUTBOX_CONCURRENT_UPDATE` merely because it lost the deletion race. Stable IDs remain tombstoned and cannot be reused.
3. **Hardware protection unclaimed:** hardware-backed protection is not an M4 requirement. M4 records only `hardwareBacked: not-asserted`; non-extractability is not treated as hardware attestation.

These decisions are scope/policy decisions, not independent cryptographic or browser/device acceptance evidence. M4 remains unaccepted overall while mandatory external and independent-review rows remain BLOCKED or UNVERIFIED.

## Requirement-by-requirement closure matrix

| ID | Closure requirement | Current status | Automatic verification | Real browser / physical device | Independent reviewer | Owner decision | Evidence required to pass |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | Durable M2 CryptoKeys and M4 ciphertext survive reload/restart on a supported browser | BLOCKED | Node/fake-IndexedDB regression and new migration fixtures pass locally; no browser/device run was available. | No supported-browser, named-iPhone or PWA run in this environment. | Not performed. | Browser/device evidence remains mandatory and is not inferred from local tests. | Platform-stamped raw-IDB/diagnostic artifact, stable ID, key generation, successful restart decrypt and no-plaintext scan. |
| B2 | Private/incognito browsing fails honestly and never falls back to ordinary persistence | BLOCKED | Source/test boundary has no localStorage, memory or ordinary snapshot fallback; private-mode behavior was not run. | No private/incognito browser run was available. | Not performed. | Owner-approved private-mode policy still needs a browser result. | Per-browser private-mode result, exact error/diagnostic code and no-fallback assertion. |
| B3 | Native browser quota exhaustion is handled without partial plaintext or false durability | BLOCKED | Logical M4 limits and fail-closed behavior pass locally; native quota pressure was not exercised. | No native quota/device pressure run was available. | Not performed. | Do not promote logical `maxTotalBytes` evidence to native quota evidence. | Native exception/category, storage estimate, raw IDB inspection and recovery/cleanup trace. |
| B4 | Eviction is detected and never silently treated as successful durable storage | BLOCKED | No deterministic eviction harness exists in this repository run. | No supported-browser/device eviction run was available. | Not performed. | No eviction PASS is claimed. | Pre/post storage inventory, eviction trigger, raw IDB/key-store state and owner-approved data-loss policy. |
| B5 | An interrupted browser write is atomic and recoverable at the `persisted` boundary | BLOCKED | Fake-IndexedDB transaction-abort and post-persist recovery tests pass; real page/process termination was not run. | No browser termination/PWA lifecycle run was available. | Not performed. | Local interruption evidence is retained as local-only. | Reproducible termination script, raw IDB before/after, state/digest/AAD validation and repeated runs. |
| B6 | Browser/device evidence is reproducible and does not change the 167-test baseline | BLOCKED | The 167-test regression baseline remains green; closure additions are separately reported. Browser/device evidence is absent. | No browser/device manifest is available. | Not performed. | Keep baseline count and closure additions distinct. | Gate logs plus exact browser/device commit/origin/harness manifests. |
| S1 | Owner decides whether forward M4 schema migration is in M4 acceptance scope | PASS | Owner approved required v1-to-v2 migration for supported installations containing v1 records. | Browser upgrade evidence is still tracked by B1/B5. | External review remains open. | Approved: migration is an M4 requirement. | Decision recorded below and in `M4_TRACEABILITY.md`. |
| S2 | Define the versioned record transformation and cryptographic compatibility rule | PASS | v1 database version 1 upgrades to database version 2; v1 active records are validated, decrypted with the authorized M2 generation and re-encrypted with v2 AAD/frame bindings; tombstones are transformed without ciphertext; unknown fields are dropped. | Real-browser upgrade evidence remains BLOCKED. | Cryptographic review remains UNVERIFIED. | Approved transformation retains IDs/states/tombstones and fails closed without plaintext fallback. | `src/core/encrypted-outbox.js` migration path and focused v1 fixture evidence. |
| S3 | Migration is atomic, idempotent, interruption-safe and fail-closed | PASS | Focused tests pass: successful active/tombstone migration, v2 reload/idempotence, corrupted v1 digest refusal with legacy record retained; one read/write transaction commits records plus completion marker. | Browser interruption/quota evidence is BLOCKED. | Reviewer signoff remains UNVERIFIED. | Failed migration must leave legacy records available for retry/recovery; no reset or fallback. | `node --test tests/encrypted-outbox.test.mjs` closure results and raw v1/v2 assertions. |
| S4 | If migration is explicitly out of M4, make fail-closed v1-only behavior an accepted boundary | PASS (not selected) | The owner selected required migration, so v1-only scoping is not the accepted policy. | Not applicable to the approved policy. | Not applicable. | Do not use S4 to waive migration. | S1/S2 decision record. |
| D1 | Owner decides what concurrent deletion means | PASS | Owner approved both racing callers receiving successful idempotent outcomes when the final state is deleted. | Cross-tab browser evidence is still tracked separately. | External review remains open. | Approved outcomes are success with `deleted`; callers may report `OUTBOX_RECORD_DELETED` or `OUTBOX_RECORD_ALREADY_DELETED`. | Decision recorded below and in `M4_TRACEABILITY.md`. |
| D2 | Implement/test the selected deletion race policy without changing unrelated M4 behavior | PASS | Focused Promise.allSettled race across two adapters returns two fulfilled successful outcomes; final record is one ciphertext-free tombstone and stable-ID reuse remains rejected. | Browser cross-tab scheduling was not run. | Reviewer signoff remains UNVERIFIED. | Final-state deletion wins over the prior optimistic-read conflict for this operation only. | `tests/encrypted-outbox.test.mjs` concurrent deletion assertions and raw tombstone inspection. |
| C1 | Independent reviewer evaluates M2-derived key handling and lifecycle binding | OPEN — independent review | Existing source/tests cover M2 `loadKey`, generation/scope/key-ID binding, non-extractability checks, rotation closure and no silent regeneration. Re-run targeted M2/M4 tests at the exact reviewed commit. | Browser compatibility of non-extractable CryptoKey persistence is evidence for B1, not a substitute for cryptographic review. | Required: reviewer independent of implementation authors, with cryptography/protocol experience. Review `secure-key-store.js`, `secure-sync.js`, `encrypted-outbox.js`, tests, ADRs, threat model and diffs from M2 through M4. | Approve reviewer identity, scope, conflict disclosure, severity threshold and disposition process. | Signed review report naming the exact commit, reviewed files, assumptions, findings, severity, fixes/retests and unresolved residual risk. No critical/high issue may remain accepted silently. |
| C2 | Independent reviewer evaluates HKDF context separation and key rotation | OPEN — independent review | Verify salt/info labels, canonical serialization, purpose separation from M3, key ID/generation/scope binding, output usage/permissions, old-generation rejection and no derived-key persistence. Add independent known-answer/context-separation vectors if the reviewer requires them. | No physical device is sufficient to prove the composition; browser algorithm compatibility remains separate. | Reviewer must assess whether self-ECDH plus HKDF is an acceptable durable-local-key construction and whether rotation leaves old records intentionally inaccessible or safely migratable. | Approve the intended data-availability policy after local key rotation/invalidation. | Review notes plus independent vectors/reference calculation, explicit accept/reject rationale and owner signoff on rotation behavior. |
| C3 | Independent reviewer evaluates AES-GCM, AAD and nonce generation | OPEN — independent review | Verify AES-256-GCM/tag length, canonical AAD fields, frame/header binding, random nonce prefix plus sequence construction, no nonce reuse per key, ciphertext/AAD/nonce tamper rejection and plaintext-release ordering. Existing negative tests remain mandatory. | Run browser Web Crypto compatibility tests under B1; do not treat a browser pass as a design review. | Reviewer must inspect nonce uniqueness assumptions, sequence `0` local-record use, record-ID/session binding, error handling and misuse resistance. | Approve the documented threat boundary: encryption at rest for this outbox, not endpoint/XSS protection or traffic-analysis resistance. | Signed review section covering each property, independent test vectors/negative results, no unresolved critical/high findings and owner acceptance of residual limitations. |
| C4 | Independent reviewer evaluates key rotation, revocation, deletion and recovery-required interactions | OPEN — independent review | Run M2/M4 lifecycle tests for missing, corrupt, invalidated, revoked, deleted and rotated keys. Verify no silent regeneration, no old-key bypass, no plaintext fallback and no Phase 4A sync enablement. | Browser/device lifecycle evidence belongs to B1-B5; reviewer checks that platform results do not alter the local policy. | Reviewer confirms lifecycle state transitions are fail-closed and that any data-loss behavior is explicit. | Approve recovery and data-availability policy; M4 must not invent a recovery phrase or remote recovery path. | Review report, lifecycle state table, negative test logs, owner-approved recovery policy and explicit “not production E2EE” disposition. |
| H1 | Determine whether hardware-backed protection is a required M4 property or an unclaimed platform capability | UNVERIFIED | Only non-extractability and Web Crypto properties are locally observable. | No platform attestation/evidence was collected. | Platform-security review was not performed. | Owner approved hardware-backed protection as explicitly unclaimed and not an M4 acceptance requirement; `hardwareBacked: not-asserted`. | Preserve the non-claim in all matrices; never report hardware backing as PASS. |
| H2 | Collect platform evidence without changing the M4 key API or claiming more than the platform proves | BLOCKED | No platform evidence was collected; local non-extractability tests are not hardware evidence. | Physical-device/browser runs unavailable. | Review unavailable. | No hardware-backed claim is made. | Device/browser logs and vendor evidence would be required for any future platform claim. |

## Remaining legitimate closure path

1. Decisions S1/D1/H1 are complete and are recorded above; do not revisit them as implicit defaults.
2. Keep the focused v1-to-v2 migration and both-success deletion tests green while preserving the 167-test regression baseline as a separately reported reference.
3. Run the real-browser/device matrix for reload/restart, private mode, controlled native quota, eviction and interrupted-write cases on the approved browser/device set. Treat unavailable or nondeterministic evidence as BLOCKED.
4. Obtain one independent cryptographic/protocol review covering M2 key handling, HKDF context separation, AES-GCM/AAD/nonce use, rotation, migration and deletion lifecycle closure. Remediate and retest any critical/high findings before acceptance.
5. Re-run all gates and assemble the closure package: focused tests, 167-test baseline, syntax, build, 408-requirement validation, Phase 3.5 package, dependency audit, whitespace check, browser/device manifests and reviewer report.
6. Do not declare M4 accepted while mandatory browser/device or independent-review rows remain BLOCKED/UNVERIFIED. Production E2EE, transport, enrollment, synchronization and hardware-backed claims remain outside M4.

## Explicit non-claims

Until the evidence above exists, AETHER must not claim:

- durable persistence on any browser/device not tested;
- private-mode, quota, eviction or crash safety beyond the recorded runs;
- browser/device forward-migration durability beyond the local migration fixtures;
- cross-browser/cross-process deletion evidence beyond the local adapter race;
- hardware-backed key storage (explicitly `not-asserted`);
- independent cryptographic review completion;
- production transport, production authorization, production E2EE or M5/M6 readiness.
