# AETHER project decisions

This file is an append-only decision record for the machine-readable continuity projection. The canonical implementation and acceptance documents remain under `docs/`.

## DEC-0001 — M4 forward migration

- **Date:** 5 December 2026 UTC
- **Scope:** M4 encrypted local outbox
- **Decision:** Supported installations that may contain v1 outbox records must migrate forward to v2 on open. Migration validates, decrypts through the authorized M2 generation, re-encrypts under v2 bindings, preserves tombstones, commits atomically and fails closed while retaining legacy data for retry.
- **Owner status:** Approved and locally verified.
- **Evidence:** `docs/M4_ACCEPTANCE_CLOSURE_PLAN.md`, `src/core/encrypted-outbox.js`, `tests/encrypted-outbox.test.mjs`

## DEC-0002 — M4 concurrent deletion

- **Date:** 5 December 2026 UTC
- **Scope:** M4 encrypted local outbox
- **Decision:** When concurrent deletion ends in one valid tombstone, both local callers may resolve successfully. Stable IDs remain tombstoned and cannot be reused.
- **Owner status:** Approved and locally verified.
- **Evidence:** `docs/M4_ACCEPTANCE_CLOSURE_PLAN.md`, `tests/encrypted-outbox.test.mjs`

## DEC-0003 — Hardware-backed protection

- **Date:** 5 December 2026 UTC
- **Scope:** M4 security claims
- **Decision:** Hardware-backed protection is explicitly not asserted and is not an M4 acceptance requirement. Non-extractability must not be described as hardware attestation.
- **Owner status:** Approved; no hardware-backed claim is authorized.
- **Evidence:** `docs/M4_TRACEABILITY.md`, `docs/M4_FINAL_ACCEPTANCE_CLOSURE.md`

## DEC-0004 — M4 external acceptance remains open

- **Date:** 5 December 2026 UTC
- **Scope:** B1-B6 and C1-C4
- **Decision:** Do not mark M4 accepted or merge PR #1 while genuine browser/device evidence is blocked or independent C1-C4 review is unverified. Do not substitute fake IndexedDB, Node-only Web Crypto, device emulation, artificial storage clearing or internal review.
- **Owner status:** Active acceptance gate.
- **Evidence:** `docs/M4_FINAL_ACCEPTANCE_CLOSURE.md`, `docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json`, `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`

## Pending owner decisions

- B2 private/incognito behavior policy after a genuine browser observation.
- Appointment of an independent qualified cryptographic/protocol reviewer, including conflict disclosure and signed C1-C4 report.

## DEC-0005 — Historical genuine remote Chromium evidence disposition

- **Date:** 5 December 2026 UTC
- **Scope:** Superseded M4 browser evidence run `47964985424`
- **Decision:** Preserve the exact historical disposition: B1 PASS and B5 PASS within that run's committed harness boundary; B2/B3 remained UNVERIFIED and B4/B6 remained BLOCKED. It is retained for comparison only.
- **Owner status:** Historical evidence; superseded by DEC-0006 for current closure.
- **Evidence:** `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47964985424/evidence.json`, `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47964985424/SHA256SUMS`

## DEC-0006 — Genuine native-quota evidence disposition

- **Date:** 5 December 2026 UTC
- **Scope:** M4 browser evidence run `47967635869`
- **Decision:** Accept only the evidence actually recorded by the exact run: B1, B3 and B5 PASS within the recorded genuine Chromium/persistent-profile boundary; B2 remains UNVERIFIED; B4 and B6 remain BLOCKED. B3 PASS is supported by browser-reported `QuotaExceededError`, noncompressible native IndexedDB pressure on a 256 MiB tmpfs profile, a pre-created available M2 key and an encrypted-outbox transactional failure with no stored record or plaintext fallback. M4 remains NOT ACCEPTED.
- **Owner status:** Evidence disposition recorded; B2 policy, B4/B6 environment access and C1-C4 review decisions remain pending.
- **Evidence:** `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47967635869/evidence.json`, `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47967635869/SHA256SUMS`, `docs/M4_FINAL_ACCEPTANCE_CLOSURE.md`

## DEC-0007 — Genuine browser/OS pressure attempt disposition

- **Date:** 5 December 2026 UTC
- **Scope:** M4 browser evidence run `47968405390`
- **Decision:** Preserve the exact evidence: B1, B3 and B5 PASS within the genuine Chromium/persistent-profile boundary; B2 remains UNVERIFIED; B4 remains BLOCKED because a separate persistent Chromium profile was subjected to externally allocated native filesystem pressure on a 256 MiB tmpfs, but the encrypted record survived and no attributable eviction event was observed; B6 remains BLOCKED. M4 remains NOT ACCEPTED.
- **Owner status:** Evidence disposition recorded; no storage API clearing was used and no eviction PASS was inferred.
- **Evidence:** `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/evidence.json`, `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/SHA256SUMS`, `docs/M4_FINAL_ACCEPTANCE_CLOSURE.md`

## DEC-0008 — External acceptance escalation and evidence identity

- **Date:** 5 December 2026 UTC
- **Scope:** M4 B1-B6 and C1-C4 closure controls
- **Decision:** Preserve run `47968405390` as evidence of the unchanged runtime/browser harness at commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0` only. The exact range through `4b76671a639035fce663cadd86ca8b10a68f741b` contains no `src/`, `.github/` or `scripts/m4-browser-acceptance.mjs` changes, but this fact does not close B2, B4, B6 or C1-C4. Use the external action register, B4 analysis and B6 procedure for owner escalation; do not invent the B2 decision, eviction event, physical-device result or independent reviewer.
- **Owner status:** Escalation prepared; Project owner, browser/OS acceptance environment owner, physical-device acceptance owner and independent reviewer identities remain not provided.
- **Evidence:** `docs/M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`, `docs/M4_B4_EVICTION_ANALYSIS.md`, `docs/M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`, `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`

## DEC-0009 — B2 persistent-profile-only policy resolved

- **Date:** 5 December 2026 UTC
- **Scope:** M4 B2 private/incognito durability behavior
- **Decision:** Under the existing owner-authorized M4 closure mandate, durable outbox use is supported only in a declared `persistent-profile`. `ephemeral-only` private/incognito and `unknown` durability modes fail closed before key/record persistence with `OUTBOX_DURABILITY_UNAVAILABLE`; no plaintext or ordinary-storage fallback is allowed, and non-durability is surfaced honestly.
- **Owner status:** Authorized policy resolved and implemented; no individual name was supplied in the directive, so no identity is invented.
- **Verification:** Focused outbox test passed; genuine Chromium run `47996905042` recorded B2 PASS at tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`.
- **Evidence:** `src/core/encrypted-outbox.js`, `tests/encrypted-outbox.test.mjs`, `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/m4-B2.json`

## DEC-0010 — B4 disk-backed verification remains BLOCKED

- **Date:** 5 December 2026 UTC
- **Scope:** M4 B4 browser/OS eviction attribution
- **Execution:** Existing owner-authorized mandate was used for GitHub Actions run `48009200106` at tested commit `950da4561b847f61c50146a91efe930c39f82e2e`.
- **Environment:** Ubuntu `26.04.1 LTS`, Linux `7.0.0-1020-azure`, Chromium `159.0.8154.6`, Playwright `1.65.2`, Node `22.23.5`, ext4 `/dev/nvme0n1p1` mounted at `/`; reversible 10 GiB external pressure file with a 2 GiB target-free threshold.
- **Evidence:** Web storage estimates/persisted state, CDP `Storage.getUsageAndQuota`, filesystem snapshots, browser metadata, fresh-context recovery and SHA-256 manifest persisted in `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/` at evidence commit `529d937a20e148e083f65207fed7c9a571a6af24`; `evidence.json` SHA-256 `d4fb90500e1b3ea08dea007e0c9cbdfac8a981c32441fa067c4ec3ce73d7ef36`.
- **Disposition:** **BLOCKED**. The encrypted record survived reload and fresh-context recovery; `recordMissing` was false and no browser diagnostic was available or attributable. No storage-clearing API or profile deletion was used. This is not a B4 PASS and the old tmpfs experiment will not be repeated.

## DEC-0011 — Advance B4/B6/C1-C4 without promoting unverified evidence

- **Date:** 5 December 2026 UTC
- **Scope:** M4 remaining external workstreams
- **Decision:** Preserve B4 run `48009200106` as **BLOCKED**. Implement the one-time `b4-loopback-ext4` route with a small real-disk-backed ext4 volume, near-low-free-space pressure, same-mount verification and richer Chromium/process/CDP diagnostics; execute it only once after push and retain BLOCKED unless exact-origin attribution, encrypted-record loss and fresh-context recovery all exist. In parallel, use the physical-device bundle validator for the required iPhone 13 mini and iPhone 16 Safari/PWA runs, and use the exact-hash C1-C4 review manifest/validator for a genuinely independent signed report.
- **Evidence boundary:** No physical-device result, reviewer identity, signed report, eviction event or M4 PASS is inferred by this decision. M4 remains **NOT ACCEPTED**.
- **Authorization:** Existing owner-authorized mandates are reused; no new authorization request is made. No storage-clearing API, device emulation, reviewer substitution, production transport, enrollment, M5/M6 work or production E2EE claim is authorized by this entry.
- **Control artifacts:** `docs/M4_B4_EVICTION_ANALYSIS.md`, `docs/M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`, `docs/M4_B6_EVIDENCE_SCHEMA.json`, `docs/M4_INDEPENDENT_REVIEW_MANIFEST.json`, `scripts/m4-b6-evidence.mjs`, `scripts/m4-review-package.mjs`.

## DEC-0012 — Loopback route setup failure is not B4 evidence

- **Date:** 5 December 2026 UTC
- **Scope:** M4 B4 loopback-ext4 dispatch `48031962525`
- **Observation:** The workflow failed during environment preparation and raw-evidence persistence before the server or B4 harness ran. Accessible GitHub metadata confirms the pressure case did not execute; the runner log/artifact host was inaccessible from this sandbox, so no failure cause or evidence hash is inferred.
- **Disposition:** **BLOCKED with no acceptance artifact**. Do not count the run as record survival, record loss or a B4 result. A narrow `losetup` fallback/cleanup correction is prepared for one justified retry; tmpfs and unchanged large-root ext4 paths remain prohibited.
- **Related engagements:** Physical-device B6 issue #2 and independent C1-C4 review issue #3 are open; no external result is inferred from opening them.

## DEC-0013 — Stop B4 dispatches after the corrected route fails before the harness

- **Date:** 5 December 2026 UTC
- **Scope:** M4 B4 loopback-ext4 dispatch `48032519696` at head `de9986514e06911e4f7a97bd8fa8fa5fa4eba50b`
- **Observation:** After the explicit `losetup` fallback/cleanup correction, the workflow again failed during environment preparation and raw-evidence persistence before the server or B4 harness ran. Accessible metadata confirms no pressure case, record observation, acceptance artifact or evidence hash; the runner log/artifact host was inaccessible, so no cause is inferred.
- **Disposition:** **BLOCKED with no acceptance artifact**. Do not dispatch another B4 route from this checkpoint. The Browser/OS acceptance environment owner must obtain setup logs/root cause or provide a materially different approved environment before any further attempt. This does not alter the genuine negative evidence or status of run `48009200106`; tmpfs and unchanged large-root ext4 paths remain prohibited.

## DEC-0014 — Close only the local regression requirement with exact evidence

- **Date:** 5 December 2026 UTC
- **Scope:** `CANON-20-361-all-existing-tests-must-be-r`
- **Evidence:** Exact commit `e7baf5947c94bb67983c9fb462fc1c5bb08a074b`; `npm test`; 24 test files; 179 passed, 0 failed, 0 cancelled and 0 skipped; evidence SHA-256 `d240a7249a0a3083a2b356b272d17822a5f7dbea4b832cd115be71109b5ec35a`.
- **Disposition:** The local regression criterion is **PASS**. This does not imply browser/device acceptance, B4 eviction attribution, B6 physical-device evidence or independent C1-C4 review. External statuses remain unchanged.

## DEC-0015 — Close five repository-local agency boundary requirements

- **Date:** 5 December 2026 UTC
- **Scope:** `CANON-6-104`, `CANON-13-214`, `CANON-13-217`, `CANON-13-218` and `CANON-14-244`
- **Evidence:** Focused test file `tests/agency-acceptance-boundaries.test.mjs` at exact commit `4e0a033e33863396f06db07471dfc6bc946b17b3`; 5/5 tests passed; evidence SHA-256 `7d65e22d919d63d2c1c0ea71cf058557dfe20cb794d70d7205dbd1ac26206642`.
- **Disposition:** These five local software criteria are **PASS**: risk/side-effect classification, modular tool registration, untrusted output validation, idempotency propagation/deduplication and exact human approval gating. The evidence is explicitly limited to repository-local behavior and does not close B4, B6, C1-C4 or any external runtime claim.

No decision in this file authorizes spending, paid infrastructure, credential disclosure, destructive external actions, production deployment, transport, enrollment, authorization, M5/M6 work or a production E2EE claim.
