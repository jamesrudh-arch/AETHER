# M4 external acceptance action register

- **Register date:** 5 December 2026 UTC
- **Branch:** `arena/525782f8-aether`
- **Current verified starting HEAD:** `529d937a20e148e083f65207fed7c9a571a6af24`
- **Latest aggregate genuine browser run:** `47996905042`
- **Latest B4 disk-backed verification run:** `48009200106`
- **Latest aggregate tested implementation/browser-harness commit:** `1ffe19a75a569d437ceed8423f8d7debe5bfb329`
- **B4 tested harness/workflow commit:** `950da4561b847f61c50146a91efe930c39f82e2e`
- **Current M4 decision:** **NOT ACCEPTED**
- **PR:** #1, open and unmerged
- **B4 environment-owner engagement:** GitHub issue [#4](https://github.com/jamesrudh-arch/AETHER/issues/4), escalation [comment](https://github.com/jamesrudh-arch/AETHER/issues/4#issuecomment-7526863972)
- **B6 external engagement:** GitHub issue [#2](https://github.com/jamesrudh-arch/AETHER/issues/2), escalation [comment](https://github.com/jamesrudh-arch/AETHER/issues/2#issuecomment-7526864048)
- **C1-C4 external engagement:** GitHub issue [#3](https://github.com/jamesrudh-arch/AETHER/issues/3), escalation [comment](https://github.com/jamesrudh-arch/AETHER/issues/3#issuecomment-7526864087)

This is an executable escalation register, not acceptance evidence. It records the exact missing evidence, accountable owner role, next action and dependency for every B1-B6 and C1-C4 row. The existing owner authorization is the execution mandate for the recorded B2 policy and B4 run; no additional authorization request is made. No physical-device result, browser-eviction PASS, reviewer identity or reviewer signature is being inferred.

## Evidence identity rule

Run `47968405390` is permanently bound to harness/tested-implementation commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`. The exact range from that commit through starting HEAD `4b76671a639035fce663cadd86ca8b10a68f741b` contains 32 paths, `2,638` insertions and `96` deletions, limited to `.aether` state, documentation/evidence records and `scripts/aether-continuity.mjs`. It contains no changes under `src/`, `.github/`, or `scripts/m4-browser-acceptance.mjs`.

Therefore the earlier B1, B3 and B5 evidence remains citable as historical evidence for the unchanged runtime/harness only with tested commit `8a1eed3...` and its original run ID. The evidence is not silently relabeled as a test of `4b76671...` or of any later commit. The range fact permits limited historical reuse; it does not expand browser, device, eviction or reviewer coverage.

The latest aggregate genuine run `47996905042` is separately bound to tested implementation/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329` and evidence commit `7749de7afe786a12bfa63329972159e57fea2457`; it produced B1/B2/B3/B5 PASS and B4/B6 BLOCKED. The subsequent B4-only disk-backed run `48009200106` is bound to tested commit `950da4561b847f61c50146a91efe930c39f82e2e` and evidence commit `529d937a20e148e083f65207fed7c9a571a6af24`; it produced B4 BLOCKED after record survival and absent attribution. Raw evidence remains bound to each run and tested commit; later closure-document commits must not be substituted for either tested commit.

## Requirement-level action matrix

`Named owner` is a role plus the recorded identity state. Where no person has been supplied, the identity is explicitly **NOT PROVIDED** rather than invented.

| ID | Status | Named owner | Exact missing evidence or decision | Next executable action | Dependency / gate |
|---|---|---|---|---|---|
| B1 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the recorded Chromium persistent-profile boundary. Other browser/device classes remain untested. | Preserve latest run `47996905042` raw files and checksums; retain `47968405390` as historical evidence and do not rerun an unchanged case. | Existing checksummed evidence; latest result remains bound to `1ffe19a...`, historical reuse remains bound to `8a1eed3...`. |
| B2 | PASS | Owner-approved M4 closure mandate; policy adopted in this change | The policy is now explicit: durable M4 outbox use is supported only in persistent profiles; private/incognito is ephemeral-only/unsupported for durable use, fails before key/record persistence, never falls back to plaintext or ordinary persistence and surfaces `OUTBOX_DURABILITY_UNAVAILABLE`. | Preserve the focused implementation test and genuine Chromium run `47996905042` (`m4-B2.json`); do not rerun without a material policy/runtime change. | Existing owner authorization supplied in the current closure mandate; evidence remains bound to tested commit `1ffe19a...`. |
| B3 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the recorded Chromium profile and native quota-pressure boundary. It does not generalize to iOS or other browsers. | Preserve the latest `QuotaExceededError` and fail-closed transaction evidence from `47996905042`; run only if the approved browser/profile boundary changes. | Existing checksummed evidence; latest result is bound to `1ffe19a...`, historical run `47968405390` remains preserved. |
| B4 | BLOCKED | Browser/OS acceptance environment owner — identity not recorded | An actual browser quota-manager/OS storage-eviction event that removes the origin record, with supported browser diagnostics tying the event to eviction. Run `48009200106` used large-root ext4 pressure, but the record survived and browser diagnostics were unavailable, so no PASS was inferred. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the harness and produced no acceptance artifact. | Preserve `48009200106` and both setup-failure records; do not repeat tmpfs or unchanged large-root ext4. Diagnostic request is open in [GitHub issue #4](https://github.com/jamesrudh-arch/AETHER/issues/4): the environment owner must return preparation logs, persistence failure details, runner/artifact-host availability, root cause and, if needed, a materially different approved environment before any further dispatch. If execution becomes possible, inspect raw process/log/CDP trace and retain BLOCKED unless the exact origin is named with fresh-context record loss. Do not call storage-clearing APIs. | Dedicated real-disk-backed ext4 loopback volume, near-low-free-space trigger, browser diagnostics and fresh-context recovery. |
| B5 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the deterministic post-persist interruption boundary. It is not an OS-kill, hardware-crash or iOS result. | Preserve the exact harness and raw artifact from `47996905042`; do not repeat without a material harness/environment change. | Existing checksummed evidence; latest result is bound to `1ffe19a...`, historical run `47968405390` remains preserved. |
| B6 | BLOCKED | Physical-device acceptance owner/operator — identity not recorded | A complete authorized physical iPhone/Safari/PWA manifest and raw captures for both named devices, with hashes, persistence/restart, private-mode, applicable quota/eviction, interruption, offline/reconnection and unchanged-baseline results. | Assign the device operator and execute [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md); validate each bundle with `scripts/m4-b6-evidence.mjs`. Desktop emulation and simulators are not substitutes. | Authorized iPhone 13 mini and iPhone 16, stable approved HTTPS origin, Safari/PWA access, capture permission and operator signature. |
| C1 | UNVERIFIED | Project owner to appoint a qualified independent reviewer — reviewer not assigned | Signed C1 findings from a reviewer independent of the implementation author and acceptance evidence, with conflict disclosure and exact source-hash verification. | Appoint the reviewer using the request in [`M4_INDEPENDENT_REVIEW_PACKAGE.md`](M4_INDEPENDENT_REVIEW_PACKAGE.md); obtain the signed C1 section and track findings/remediation. | Named qualified external reviewer and conflict disclosure. |
| C2 | UNVERIFIED | Project owner to appoint a qualified independent reviewer — reviewer not assigned | Signed C2 analysis, including independent HKDF context-separation vectors/reference calculations and rotation disposition. | Same appointment; reviewer verifies the exact commit/hash set before producing C2 findings. | Named reviewer, exact source hashes and independent vectors. |
| C3 | UNVERIFIED | Project owner to appoint a qualified independent reviewer — reviewer not assigned | Signed C3 analysis of AES-GCM, AAD, nonce/header binding, negative vectors and declared limitations. | Same appointment; reviewer records severity, reproducibility and residual risk. | Named reviewer and independent cryptographic analysis. |
| C4 | UNVERIFIED | Project owner to appoint a qualified independent reviewer — reviewer not assigned | Signed C4 analysis of revocation, rotation, deletion, migration and recovery-required interactions, plus remediation disposition. | Same appointment; resolve and retest all critical/high findings before any acceptance decision. | Named reviewer, signed report and closed remediation. |

## B2 owner decision form — do not pre-fill

The existing genuine observation is preserved at `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/m4-B2.json`:

- first private-context write: `OUTBOX_RECORD_READY`;
- `localStorageKeys`: empty;
- `sessionStorageKeys`: empty;
- ordinary persistence fallback: `false`;
- after closing the non-persistent context: `OUTBOX_RECORD_NOT_FOUND`;
- harness disposition: `UNVERIFIED`.

The existing owner-authorized M4 closure mandate resolves the policy as follows:

```text
B2 owner decision — RECORDED

Authority: existing owner-authorized M4 closure mandate in the current execution directive
Decision date: 5 December 2026 UTC
Policy selected: durable M4 outbox is supported only in persistent profiles.
Private/incognito policy: ephemeral-only and unsupported for durable M4 outbox use.
Required behavior: reject before key/record persistence; never use plaintext or ordinary
storage fallback; surface OUTBOX_DURABILITY_UNAVAILABLE and non-durability honestly.
Evidence reviewed: focused outbox policy test and m4-B2.json from run 47996905042
Implementation: explicit durabilityMode persistent-profile / ephemeral-only / unknown;
non-persistent and unknown modes fail closed.
Owner identity: not supplied in the directive; the mandate itself is the authority.
```

This is no longer an open owner-decision blocker. B2 is PASS only within the genuine Chromium observation and the explicit implementation boundary above; it does not generalize to browsers or devices not tested.

## B4 environment execution record

The prior required environment was a **disk-backed Linux host running the approved Chromium build, with the persistent profile and an externally controlled allocator on the same monitored filesystem**. Run `48009200106` supplied that environment on Ubuntu `26.04.1 LTS`, Linux `7.0.0-1020-azure`, Chromium `159.0.8154.6`, Playwright `1.65.2`, Node `22.23.5`, ext4 `/dev/nvme0n1p1` mounted at `/`, and a reversible pressure file outside the profile. The existing owner-authorized M4 mandate was the execution authority; no new authorization request is needed. The materially different `b4-loopback-ext4` workflow path was attempted twice with a small real-disk-backed ext4 volume and richer diagnostics, but both dispatches failed before the server or B4 harness and produced no acceptance artifact.

The retained B4 execution record is:

```text
Run: 48009200106
Tested commit: 950da4561b847f61c50146a91efe930c39f82e2e
Evidence commit: 529d937a20e148e083f65207fed7c9a571a6af24
Evidence SHA-256: d4fb90500e1b3ea08dea007e0c9cbdfac8a981c32441fa067c4ec3ce73d7ef36
Filesystem: ext4 /dev/nvme0n1p1 mounted at /
Pressure: 10 GiB fallocate target, 2 GiB target-free threshold
Result: BLOCKED; record survived fresh-context recovery and no browser diagnostic attributed eviction
```

The first loopback dispatch `48031962525` at head `45fcfb486e562a3c6857387dd3272e860772de9c` failed during environment preparation before the server or B4 harness ran; no raw acceptance artifact or hash is available, so it is recorded as BLOCKED with no result. The explicit `losetup` fallback and cleanup correction was then pushed.

The second dispatch `48032519696` at head `de9986514e06911e4f7a97bd8fa8fa5fa4eba50b` failed at the same environment-preparation step before the server or B4 harness ran. No raw acceptance artifact or hash is available, and the runner log/artifact host was inaccessible from this sandbox; no failure cause is inferred. Both runs are BLOCKED setup failures with no B4 result.

Next dependency: the Browser/OS acceptance environment owner must obtain the runner setup logs/root cause or provide a materially different approved environment. No further B4 dispatch is made from this checkpoint. If execution becomes possible, inspect and hash `chrome-debug.log`, `chrome-storage-trace.json`, filesystem/mount metadata, CDP observations and the fresh-context result. A green workflow is not a B4 PASS; preserve `BLOCKED` unless every pass condition in the analysis document is met.

The operator must use the analysis document's pass conditions. An origin disappearing after `Storage.clearDataForOrigin`, DevTools manual clearing, profile deletion, an OS kill, or an unlogged filesystem failure is not B4 acceptance evidence.

## B6 device-owner handoff

The required operator is the **physical-device acceptance owner**. The external handoff is initiated in [GitHub issue #2](https://github.com/jamesrudh-arch/AETHER/issues/2). The device names are fixed for this procedure, but their asset identifiers and operator are not available here:

- `AETHER-M4-B6-IPHONE13MINI-01` — Apple iPhone 13 mini; asset/UDID: **NOT PROVIDED**;
- `AETHER-M4-B6-IPHONE16-01` — Apple iPhone 16; asset/UDID: **NOT PROVIDED**.

The operator must either run both devices or record an owner-approved reason for a narrower device set. The complete capture and pass rules are in [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md). No device result exists at the time of this register.

## C1-C4 reviewer appointment request

The accountable owner is the **Project owner**. The external appointment request is initiated in [GitHub issue #3](https://github.com/jamesrudh-arch/AETHER/issues/3). The reviewer must be a named external person with demonstrated cryptography/protocol and Web Crypto/IndexedDB security competence, no author/contributor conflict, a completed conflict disclosure, exact-hash verification and a signed dated report. Current state:

```text
Reviewer name: NOT ASSIGNED
Organization/role: NOT ASSIGNED
Qualifications: NOT RECORDED
Conflict disclosure: NOT RECORDED
Review target: a5932715908f658f7619af21f22c65866c87e268
Artifact/hash manifest: docs/M4_INDEPENDENT_REVIEW_MANIFEST.json
C1-C4 scope: cryptographic security, key management, authentication/session boundary, applicable enrollment/E2EE non-claims and trust boundaries
Signed report: ABSENT
```

Use `node scripts/m4-review-package.mjs validate-report <signed-report.json> --manifest=docs/M4_INDEPENDENT_REVIEW_MANIFEST.json` after the external reviewer returns a signed report. Internal tests, this agent's review-package preparation, owner approval and an unsigned report cannot close C1-C4.

## Closure rule

M4 remains **NOT ACCEPTED** until B4 has attributable eviction evidence or an explicitly documented owner disposition accepted by the M4 gate, B6 has authorized physical-device evidence, and C1-C4 have one independently signed report with no unresolved critical/high findings. B1/B2/B3/B5 remain bounded PASS results for the tested Chromium/policy boundary; B2 is not generalized to untested browsers or devices. PR #1 remains open and unmerged; no deployment, production transport, real-money activity or M5/M6 work is authorized.
