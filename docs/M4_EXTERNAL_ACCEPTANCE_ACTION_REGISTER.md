# M4 external acceptance action register

- **Register date:** 5 December 2026 UTC
- **Branch:** `arena/525782f8-aether`
- **Current verified starting HEAD:** `4b76671a639035fce663cadd86ca8b10a68f741b`
- **Latest genuine browser run:** `47968405390`
- **Tested implementation and browser-harness commit:** `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`
- **Current M4 decision:** **NOT ACCEPTED**
- **PR:** #1, open and unmerged

This is an executable escalation register, not acceptance evidence. It records the exact missing evidence, accountable owner role, next action and dependency for every B1-B6 and C1-C4 row. No owner approval, physical-device result, browser eviction result, reviewer identity or reviewer signature is being inferred.

## Evidence identity rule

Run `47968405390` is permanently bound to harness/tested-implementation commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`. The exact range from that commit through starting HEAD `4b76671a639035fce663cadd86ca8b10a68f741b` contains 32 paths, `2,638` insertions and `96` deletions, limited to `.aether` state, documentation/evidence records and `scripts/aether-continuity.mjs`. It contains no changes under `src/`, `.github/`, or `scripts/m4-browser-acceptance.mjs`.

Therefore B1, B3 and B5 may continue to be cited as historical evidence for the unchanged runtime/harness, but every citation must retain the tested commit `8a1eed3...` and the run ID. The evidence is not silently relabeled as a test of `4b76671...` or of any later commit. The range fact permits limited historical reuse; it does not expand browser, device, eviction or reviewer coverage.

## Requirement-level action matrix

`Named owner` is a role plus the recorded identity state. Where no person has been supplied, the identity is explicitly **NOT PROVIDED** rather than invented.

| ID | Status | Named owner | Exact missing evidence or decision | Next executable action | Dependency / gate |
|---|---|---|---|---|---|
| B1 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the recorded Chromium persistent-profile boundary. Other browser/device classes remain untested. | Preserve `47968405390` raw files and checksums; do not rerun an unchanged case. | Existing checksummed evidence; historical reuse remains bound to `8a1eed3...`. |
| B2 | UNVERIFIED | Project owner — person not provided | A written owner decision must classify the observed private-context write followed by context-close loss as either (a) **private/incognito is ephemeral-only and unsupported for durable M4 outbox use**, with no ordinary/plaintext fallback and honest non-durability, or (b) another explicitly approved policy. Persistent profiles are the recommended durable M4 acceptance mode. | Complete the B2 decision form below, reference the exact `m4-B2.json` artifact, and only then update the status. Do not rerun merely to avoid making the policy decision. | Owner approval; the existing observation alone cannot decide product policy. |
| B3 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the recorded Chromium profile and native quota-pressure boundary. It does not generalize to iOS or other browsers. | Preserve the `QuotaExceededError` and fail-closed transaction evidence; run only if the approved browser/profile boundary changes. | Existing checksummed evidence from `47968405390`. |
| B4 | BLOCKED | Browser/OS acceptance environment owner — person not provided | An actual browser quota-manager/OS storage-eviction event that removes the origin record, with supported browser diagnostics tying the event to eviction. The prior `fallocate` pressure attempt is not that event. | Obtain authorization and use the materially different procedure in [`M4_B4_EVICTION_ANALYSIS.md`](M4_B4_EVICTION_ANALYSIS.md) on a disk-backed Linux Chromium environment; capture diagnostics, CDP usage/quota, filesystem state and post-reload record absence. Do not call storage-clearing APIs. | Dedicated browser/OS environment, owner authorization and a supported diagnostic path. |
| B5 | PASS, bounded | Browser acceptance custodian — identity not recorded | None for the deterministic post-persist interruption boundary. It is not an OS-kill, hardware-crash or iOS result. | Preserve the exact harness and raw artifact; do not repeat without a material harness/environment change. | Existing checksummed evidence from `47968405390`. |
| B6 | BLOCKED | Physical-device acceptance owner/operator — person not provided | A complete authorized physical iPhone/Safari/PWA manifest and raw captures for the named device(s), with hashes, pass/fail results and the unchanged-baseline record. | Assign the device operator and execute [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md) on the named device(s). Desktop emulation is not a substitute. | Authorized physical device, stable approved origin, Safari/PWA access and capture permission. |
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

The owner must record exactly one policy, or explicitly reject both and state the replacement policy:

```text
B2 owner decision

Owner name and role: NOT RECORDED
Decision date: NOT RECORDED
Policy selected:
  [ ] Durable M4 outbox is supported only in persistent profiles. Private/incognito
      may be used only as explicitly ephemeral mode; it must never fall back to
      plaintext or ordinary persistence and must surface non-durability honestly.
  [ ] Private/incognito is unsupported for M4 outbox use and must fail honestly
      before presenting durable-success semantics.
  [ ] Other policy: _________________________________________________
Rationale and user-visible behavior:
Evidence reviewed: m4-B2.json from run 47968405390
Owner approval/signature: NOT RECORDED
```

A checked option without the owner's name, date and approval is not acceptance evidence. The repository must not change B2 to PASS until the completed decision is attached or recorded in the authoritative owner system.

## B4 environment authorization request

The required environment is **a dedicated disk-backed Linux host or VM running the approved Chromium build, with the persistent profile and an externally controlled allocator on the same monitored filesystem**. A 256 MiB tmpfs profile plus `fallocate` is specifically not sufficient because that was already attempted and did not produce attributable eviction. The accountable role is the **browser/OS acceptance environment owner**; the person and authorization are not provided in this repository.

Before execution, that owner must record:

```text
B4 authorization

Environment owner: NOT RECORDED
Host/VM and OS build: NOT RECORDED
Chromium build and launch flags: NOT RECORDED
Filesystem type, mount and initial free space: NOT RECORDED
Diagnostic/logging capability confirmed: NOT RECORDED
Pressure procedure approved: NOT RECORDED
Destructive-data boundary and cleanup approved: NOT RECORDED
Approval/signature/date: NOT RECORDED
```

The operator must use the analysis document's pass conditions. An origin disappearing after `Storage.clearDataForOrigin`, DevTools manual clearing, profile deletion, an OS kill, or an unlogged filesystem failure is not B4 acceptance evidence.

## B6 device-owner handoff

The required operator is the **physical-device acceptance owner**. The device names are fixed for this procedure, but their asset identifiers and operator are not available here:

- `AETHER-M4-B6-IPHONE13MINI-01` — Apple iPhone 13 mini; asset/UDID: **NOT PROVIDED**;
- `AETHER-M4-B6-IPHONE16-01` — Apple iPhone 16; asset/UDID: **NOT PROVIDED**.

The operator must either run both devices or record an owner-approved reason for a narrower device set. The complete capture and pass rules are in [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md). No device result exists at the time of this register.

## C1-C4 reviewer appointment request

The accountable owner is the **Project owner**. The reviewer must be a named external person with demonstrated cryptography/protocol and Web Crypto/IndexedDB security competence, no author/contributor conflict, a completed conflict disclosure, exact-hash verification and a signed dated report. Current state:

```text
Reviewer name: NOT ASSIGNED
Organization/role: NOT ASSIGNED
Qualifications: NOT RECORDED
Conflict disclosure: NOT RECORDED
Review target: 4b76671a639035fce663cadd86ca8b10a68f741b
Tested browser-evidence commit: 8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0
Signed report: ABSENT
```

Internal tests, this agent's review-package preparation, owner approval and an unsigned report cannot close C1-C4.

## Closure rule

M4 remains **NOT ACCEPTED** until B2 has an owner decision, B4 has attributable eviction evidence or an explicitly documented owner disposition accepted by the M4 gate, B6 has authorized physical-device evidence, and C1-C4 have one independently signed report with no unresolved critical/high findings. B1/B3/B5 remain preserved PASS results only within their recorded Chromium boundary. PR #1 remains open and unmerged; no deployment, production transport, real-money activity or M5/M6 work is authorized.
