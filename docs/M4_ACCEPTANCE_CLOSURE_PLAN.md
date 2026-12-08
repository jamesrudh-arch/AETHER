# M4 targeted acceptance-closure plan

- **Plan date:** 5 December 2026 UTC
- **Branch:** `arena/525782f8-aether`
- **Current verified aggregate baseline:** `7749de7afe786a12bfa63329972159e57fea2457` (latest aggregate evidence commit; working tree was clean at handoff)
- **Latest B4 disk-backed evidence commit:** `529d937a20e148e083f65207fed7c9a571a6af24`
- **Aggregate tested runtime and browser-harness commit:** `1ffe19a75a569d437ceed8423f8d7debe5bfb329`
- **B4 tested harness/workflow commit:** `950da4561b847f61c50146a91efe930c39f82e2e`
- **M4 implementation/review target:** `a5932715908f658f7619af21f22c65866c87e268`
- **Machine-readable independent-review manifest:** [`M4_INDEPENDENT_REVIEW_MANIFEST.json`](M4_INDEPENDENT_REVIEW_MANIFEST.json)
- **Existing audit:** [`M4_INDEPENDENT_AUDIT.md`](M4_INDEPENDENT_AUDIT.md)
- **Scope:** approved focused M4 closure work only; no M5/M6 expansion

This is a closure plan, not an implementation authorization. It does not start M5 or M6, add transport/enrollment/synchronization, change Phase 4A authority, alter the ordinary persistence boundary, or make a production E2EE or hardware-backed-security claim.

## Evidence identity and external action register

The earlier genuine browser run remains bound to `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`; the exact range through `4b76671a639035fce663cadd86ca8b10a68f741b` changes only `.aether`, documentation/evidence and `scripts/aether-continuity.mjs` paths. The latest aggregate genuine run `47996905042` is separately bound to tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329` and produced B1/B2/B3/B5 PASS. B4-only run `48009200106` is separately bound to tested commit `950da4561b847f61c50146a91efe930c39f82e2e` and produced a disk-backed BLOCKED result with the record surviving fresh-context recovery and no attributable diagnostic. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact; the Browser/OS environment owner must diagnose setup or provide a materially different approved environment. B6/C1-C4 remain governed by [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md), which names the accountable owner roles and exact missing evidence.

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

## Evidence package updates

- Historical local preflight and current remote evidence: [`M4_BROWSER_ACCEPTANCE_EVIDENCE.md`](M4_BROWSER_ACCEPTANCE_EVIDENCE.md), [`M4_BROWSER_ACCEPTANCE_EVIDENCE.json`](M4_BROWSER_ACCEPTANCE_EVIDENCE.json) and [`M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/evidence.json`](M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/evidence.json). B1/B2/B3/B5 are bounded PASS; B4/B6 remain BLOCKED. Earlier run `47968405390` remains separately preserved.
- Independent review package, exact-hash manifest and report validator: [`M4_INDEPENDENT_REVIEW_PACKAGE.md`](M4_INDEPENDENT_REVIEW_PACKAGE.md), [`M4_INDEPENDENT_REVIEW_MANIFEST.json`](M4_INDEPENDENT_REVIEW_MANIFEST.json) and `scripts/m4-review-package.mjs`. C1-C4 remain UNVERIFIED; no reviewer signature or approval is present.
- External action and owner-escalation register: [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md). B2 is closed only within the owner-authorized policy and tested Chromium boundary; B4, B6 and C1-C4 remain open.

## Requirement-by-requirement closure matrix

| ID | Closure requirement | Current status | Automatic verification | Real browser / physical device | Independent reviewer | Owner decision | Evidence required to pass |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | Durable M2 CryptoKeys and M4 ciphertext survive reload/restart on a supported browser | PASS | Genuine GitHub Actions run `47996905042` at tested commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329` used Playwright Chromium `159.0.8154.6` and a persistent profile; encrypted record recovered across reload/context restart. | Desktop Chromium only; named iOS coverage remains separate. | Not performed. | Browser PASS is limited to the recorded origin/profile/browser manifest. Earlier run `47968405390` remains historical. | `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/evidence.json` and matching `SHA256SUMS`. |
| B2 | Private/incognito browsing fails honestly and never falls back to ordinary persistence | PASS, bounded | Run `47996905042` exercised the genuine non-persistent Chromium context after the policy implementation. The outbox rejected the operation with `OUTBOX_DURABILITY_UNAVAILABLE` before key/record persistence; local/session storage remained empty and no ordinary fallback was used. | Genuine Chromium private-context result; other browsers/devices remain untested. | Not applicable to B2; owner policy is recorded. | Owner-approved policy: persistent profiles only for durable M4; private/incognito is ephemeral-only/unsupported for durable use. | `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/m4-B2.json`, focused policy test and completed decision in the action register. |
| B3 | Native browser quota exhaustion is handled without partial plaintext or false durability | PASS | Genuine run `47996905042` used a constrained native profile, wrote noncompressible IndexedDB pressure data until Chromium reported `QuotaExceededError`, and verified the pre-created encrypted outbox failed closed transactionally without a stored record or plaintext. | Browser/profile boundary is verified; other browser/device environments remain unverified. | Not performed. | The evidence is limited to the recorded Chromium/profile boundary and does not generalize to iOS or other browsers. Earlier run `47968405390` remains historical. | `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/m4-B3.json` and matching `SHA256SUMS`. |
| B4 | Eviction is detected and never silently treated as successful durable storage | BLOCKED | Large-root disk-backed run `48009200106` on ext4 captured pre/under/post filesystem, web/CDP quota and fresh-context recovery evidence; the encrypted record remained present and no browser diagnostic attributed eviction. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact; no cause is inferred because runner logs were inaccessible. | Requires attributable browser/OS storage eviction on a supported browser/device; the Browser/OS environment owner must diagnose setup or provide a materially different approved environment before any further attempt. | Not performed. | No eviction evidence is manufactured. | `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/evidence.json` and `SHA256SUMS`; any future route evidence must include raw logs/trace, exact-origin attribution, record loss and fresh-context recovery. |
| B5 | An interrupted browser write is atomic and recoverable at the `persisted` boundary | PASS | Genuine run `47996905042` used a real persistent profile, injected a deterministic post-persist interruption, closed/reopened the context and recovered the encrypted record to `ready` with payload confirmation and no plaintext storage. | This is test-hook interruption/recovery evidence, not hardware-backed crash or OS-kill evidence. | Not performed. | PASS is limited to the recorded harness boundary. Earlier run `47968405390` remains historical. | `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/m4-B5.json` and matching `SHA256SUMS`. |
| B6 | Browser/device evidence is reproducible and does not change the 167-test baseline | BLOCKED | Desktop Chromium manifest and raw artifacts exist, but named physical iPhone/Safari/PWA evidence was not produced. | Physical iPhone 13 mini/iPhone 16 and Safari/PWA operator access remain required. | Not performed. | Desktop evidence cannot establish named-device coverage. | Browser manifest plus authorized physical-device evidence and baseline record. |
| S1 | Owner decides whether forward M4 schema migration is in M4 acceptance scope | PASS | Owner approved required v1-to-v2 migration for supported installations containing v1 records. | Browser upgrade evidence is still tracked by B1/B3/B5. | External review remains open. | Approved: migration is an M4 requirement. | Decision recorded below and in `M4_TRACEABILITY.md`. |
| S2 | Define the versioned record transformation and cryptographic compatibility rule | PASS | v1 database version 1 upgrades to database version 2; v1 active records are validated, decrypted with the authorized M2 generation and re-encrypted with v2 AAD/frame bindings; tombstones are transformed without ciphertext; unknown fields are dropped. | Real-browser upgrade evidence remains BLOCKED. | Cryptographic review remains UNVERIFIED. | Approved transformation retains IDs/states/tombstones and fails closed without plaintext fallback. | `src/core/encrypted-outbox.js` migration path and focused v1 fixture evidence. |
| S3 | Migration is atomic, idempotent, interruption-safe and fail-closed | PASS | Focused tests pass: successful active/tombstone migration, v2 reload/idempotence, corrupted v1 digest refusal with legacy record retained; one read/write transaction commits records plus completion marker. | Browser interruption/quota evidence is BLOCKED. | Reviewer signoff remains UNVERIFIED. | Failed migration must leave legacy records available for retry/recovery; no reset or fallback. | `node --test tests/encrypted-outbox.test.mjs` closure results and raw v1/v2 assertions. |
| S4 | If migration is explicitly out of M4, make fail-closed v1-only behavior an accepted boundary | PASS (not selected) | The owner selected required migration, so v1-only scoping is not the accepted policy. | Not applicable to the approved policy. | Not applicable. | Do not use S4 to waive migration. | S1/S2 decision record. |
| D1 | Owner decides what concurrent deletion means | PASS | Owner approved both racing callers receiving successful idempotent outcomes when the final state is deleted. | Cross-tab browser evidence is still tracked separately. | External review remains open. | Approved outcomes are success with `deleted`; callers may report `OUTBOX_RECORD_DELETED` or `OUTBOX_RECORD_ALREADY_DELETED`. | Decision recorded below and in `M4_TRACEABILITY.md`. |
| D2 | Implement/test the selected deletion race policy without changing unrelated M4 behavior | PASS | Focused Promise.allSettled race across two adapters returns two fulfilled successful outcomes; final record is one ciphertext-free tombstone and stable-ID reuse remains rejected. | Browser cross-tab scheduling was not run. | Reviewer signoff remains UNVERIFIED. | Final-state deletion wins over the prior optimistic-read conflict for this operation only. | `tests/encrypted-outbox.test.mjs` concurrent deletion assertions and raw tombstone inspection. |
| C1 | Independent reviewer evaluates M2-derived key handling and lifecycle binding | UNVERIFIED | Review package and exact-hash manifest prepared at `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md` and `docs/M4_INDEPENDENT_REVIEW_MANIFEST.json`; no reviewer assigned or report performed. | Browser compatibility is separate from review. | Required independent reviewer evidence is absent. | Reviewer must be independent, qualified and conflict-disclosed. | Signed C1 report against exact review target `a5932715908f658f7619af21f22c65866c87e268`, validated by `scripts/m4-review-package.mjs`. |
| C2 | Independent reviewer evaluates HKDF context separation and key rotation | UNVERIFIED | Exact source/test hashes and C2 questions are in the review package/manifest; no independent vectors or approval exist. | Browser compatibility is separate from review. | Required independent reviewer evidence is absent. | Rotation/data-availability disposition must be reviewed. | Signed C2 report, exact hash verification and independent vectors/reference calculations. |
| C3 | Independent reviewer evaluates AES-GCM, AAD and nonce generation | UNVERIFIED | Exact source/test hashes and C3 questions are in the review package/manifest; no independent report exists. | Browser Web Crypto evidence is blocked and cannot substitute for review. | Required independent reviewer evidence is absent. | Reviewer must cover nonce/AAD/header/error misuse resistance and the local-vs-production E2EE boundary. | Signed C3 report and negative/vector evidence. |
| C4 | Independent reviewer evaluates key rotation, revocation, deletion and recovery-required interactions | UNVERIFIED | Exact lifecycle/migration/deletion evidence and C4 questions are in the review package/manifest; no independent report exists. | Browser/device lifecycle evidence is blocked. | Required independent reviewer evidence is absent. | No remote recovery or production E2EE claim is authorized; enrollment remains an M6 non-claim. | Signed C4 report with remediation/retest and residual-risk disposition. |
| H1 | Determine whether hardware-backed protection is a required M4 property or an unclaimed platform capability | UNVERIFIED | Only non-extractability and Web Crypto properties are locally observable. | No platform attestation/evidence was collected. | Platform-security review was not performed. | Owner approved hardware-backed protection as explicitly unclaimed and not an M4 acceptance requirement; `hardwareBacked: not-asserted`. | Preserve the non-claim in all matrices; never report hardware backing as PASS. |
| H2 | Collect platform evidence without changing the M4 key API or claiming more than the platform proves | BLOCKED | No platform evidence was collected; local non-extractability tests are not hardware evidence. | Physical-device/browser runs unavailable. | Review unavailable. | No hardware-backed claim is made. | Device/browser logs and vendor evidence would be required for any future platform claim. |

## Remaining legitimate closure path

1. Decisions S1/D1/H1 are complete and are recorded above; do not revisit them as implicit defaults.
2. Keep the focused v1-to-v2 migration and both-success deletion tests green while preserving the 167-test regression baseline as a separately reported reference.
3. Preserve the completed aggregate Chromium cases and the disk-backed B4 negative result. Execute only the outstanding physical-device matrix for B6 and, if a materially different supported browser/OS trigger or attributable diagnostic becomes available, one new B4 attempt; treat unavailable or nondeterministic evidence as BLOCKED and do not repeat the tmpfs or unchanged ext4 path.
4. Obtain one independent cryptographic/protocol review covering M2 key handling, HKDF context separation, AES-GCM/AAD/nonce use, rotation, migration and deletion lifecycle closure. Remediate and retest any critical/high findings before acceptance.
5. Run only gates affected by a material source/environment change and assemble the closure package: focused tests, the 167-test baseline as a historical reference, syntax, build, 408-requirement validation, Phase 3.5 package, dependency audit, whitespace check, browser/device manifests and reviewer report.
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
