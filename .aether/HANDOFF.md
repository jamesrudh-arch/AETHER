# AETHER handoff

- **Project:** AETHER
- **Branch:** `arena/525782f8-aether`
- **Base commit:** `900e1bb278b16aa384db806afad481ee2ab7fbb6`
- **Current M4 decision:** NOT ACCEPTED; PR #1 remains open and unmerged. Software-verifiable Canon requirement `CANON-20-361` and five focused agency boundary requirements (`CANON-6-104`, `CANON-13-214`, `CANON-13-217`, `CANON-13-218`, `CANON-14-244`) are PASS from exact-commit evidence; external B4/B6/C1-C4 gates remain open.
- **Current Canon work:** The persistent continuity projection, consent-gated remote vision path and authorized browser-evidence route are implemented. Aggregate GitHub Actions run `47996905042` was inspected and persisted with checksums plus runner metadata: B1, B2, B3 and B5 PASS within the tested Chromium/policy boundary. Disk-backed B4 run `48009200106` was separately inspected and persisted with large-root ext4, CDP/filesystem and fresh-context evidence: B4 remains BLOCKED. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact; the Browser/OS environment owner must diagnose setup or provide a materially different approved environment. B6/C1-C4 remain external.
- **Current verified evidence HEAD:** `529d937a20e148e083f65207fed7c9a571a6af24`; aggregate B1/B2/B3/B5 evidence remains bound to tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`, while B4-only evidence is bound to tested commit `950da4561b847f61c50146a91efe930c39f82e2e`. Earlier evidence remains bound to its own `8a1eed3...` commit; no cross-commit relabeling is allowed.
- **External action package:** [`docs/M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](../docs/M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md), [`docs/M4_B4_EVICTION_ANALYSIS.md`](../docs/M4_B4_EVICTION_ANALYSIS.md), [`docs/M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](../docs/M4_B6_PHYSICAL_DEVICE_PROCEDURE.md) and [`docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`](../docs/M4_INDEPENDENT_REVIEW_PACKAGE.md) contain the remaining actions; B4 run `48009200106` is recorded as a genuine BLOCKED result, not a PASS. Loopback dispatches `48031962525` and `48032519696` failed before the harness and have no acceptance artifacts; B4 diagnostics are requested in issue #4. B6 engagement is issue #2 and C1-C4 engagement is issue #3. The B6 bundle and C1-C4 report validators are `scripts/m4-b6-evidence.mjs` and `scripts/m4-review-package.mjs`.
- **Runtime implementation boundary:** Local M4 encrypted outbox is preserved and locally verified. No production transport, enrollment, authorization, M5/M6 synchronization, hardware-backed claim or production E2EE claim is authorized or asserted.

## Verified state to preserve

- M4 local migration/deletion implementation and prior regression evidence remain valid historical evidence.
- B1, B2, B3 and B5 are bounded PASS for the exact genuine Chromium run `47996905042` and its tested persistent-profile/policy boundary. B2 rejects ephemeral/private use before key/record persistence with `OUTBOX_DURABILITY_UNAVAILABLE`; B3 records browser-native `QuotaExceededError` and a fail-closed encrypted-outbox transaction with no stored record or plaintext fallback. Earlier run `47968405390` remains separately preserved under its own commit binding.
- B4 remains BLOCKED. Disk-backed run `48009200106` on large-root ext4 used a reversible external pressure file, captured web/CDP/filesystem data and fresh-context recovery; the encrypted record survived, `recordMissing` was false and no browser diagnostic attributed eviction. The 10 GiB cap left approximately 81 GiB free. No storage API clearing was used; do not repeat the tmpfs or unchanged large-root ext4 path. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact. The Browser/OS environment owner must obtain setup diagnostics or provide a materially different approved environment before any further route attempt.
- B6 remains BLOCKED because no named physical iPhone/Safari/PWA evidence exists; desktop Chromium is insufficient. The required bundles now have an exact schema and validator, including offline/reconnection and operator signature fields.
- C1-C4 remain UNVERIFIED because no qualified independent reviewer, conflict disclosure, signed report, remediation and retest exist. The exact target is `a5932715908f658f7619af21f22c65866c87e268` and its hash manifest/validator are prepared.
- Do not repeat the local browser preflight, unchanged full regression suite or completed browser cases without a material environment/source change. Preserve exact remote evidence and do not promote B2/B4/B6/C1-C4 beyond their recorded statuses.

## Exact next action

1. Preserve aggregate run `47996905042` and its checksummed B1/B2/B3/B5 evidence plus disk-backed B4 run `48009200106` and its BLOCKED disposition in all closure, traceability and continuity records; retain run `47968405390` under its original binding.
2. Do not dispatch another B4 route from this checkpoint. The Browser/OS acceptance environment owner must obtain setup diagnostics/root cause for runs `48031962525` and `48032519696`, or provide a materially different approved environment, before deciding on any further exact-procedure attempt.
3. Continue the authorized physical-device and independent-review engagements in issues #2 and #3 using the external action register; do not self-sign, emulate devices or infer approval.
4. Run focused regression for changed components, syntax, JSON, whitespace and continuity checks for the coherent closure record; do not repeat the full suite without a material change.
5. Commit and push only this branch with the reconciled evidence and control records. Keep PR #1 open and unmerged.
4. Continue repository-solvable Master Canon work without weakening acceptance criteria. For B4, B6 and C1-C4, use the existing packages only when the attributable platform trigger, authorized physical devices or independent reviewer genuinely becomes available; never self-sign or infer approval.
5. Independently advance production-grade M5/M6 implementation only with explicit authorization and real operational/deployment evidence; do not represent local contracts as production transport, enrollment, authorization, synchronization or E2EE.

## External dependencies

- Matching Playwright Chromium cache or authorized Playwright download hosts for local reproduction.
- Authorized physical iOS/Safari/PWA test environment for named-device coverage and attributable mobile storage/eviction evidence.
- Independent qualified C1-C4 reviewer with exact source-hash verification, conflict disclosure, signed findings, remediation and retest.
- Authorized production infrastructure, enrollment authority, key-management/hardware-backed protection and deployment access for M5/M6 claims.

Before acting, reconcile live HEAD and working-tree state with this handoff. Never discard user changes or treat this handoff as stronger than the repository.
