# AETHER handoff

- **Project:** AETHER
- **Branch:** `arena/525782f8-aether`
- **Starting commit for this continuity update:** `303a9f4f42e36038da7699c555a5e96bcdd0ec0c`
- **Current M4 decision:** NOT ACCEPTED; PR #1 remains open and unmerged.
- **Current Canon work:** The persistent continuity projection and a consent-gated remote vision request path are implemented and focused-tested.
- **Runtime implementation boundary:** Local M4 encrypted outbox is preserved and locally verified. No transport, enrollment, authorization, M5/M6 semantics, hardware-backed claim or production E2EE claim is authorized.

## Verified state to preserve

- M4 local migration/deletion implementation and prior regression evidence remain valid historical evidence.
- B1-B6 remain BLOCKED because the approved browser runtime, native storage/eviction environment and named devices are unavailable.
- C1-C4 remain UNVERIFIED because no independent reviewer or signed report exists.
- Do not repeat the browser preflight, full regression suite or completed documentation without a material environment/source change.

## Exact next action

1. Run `node scripts/aether-continuity.mjs snapshot` and `node scripts/aether-continuity.mjs check` after each meaningful repository-control change.
2. Continue repository-solvable work from the canonical AETHER specification, preserving existing source boundaries and evidence labels.
3. If browser/device acceptance becomes possible, run the existing harness once against the exact final implementation and capture its manifest.
4. If an independent reviewer becomes available, use `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`; do not self-sign or infer approval.

## External dependencies

- Matching Playwright Chromium 1255 cache or authorized Playwright download hosts.
- Authorized physical iOS/Safari/PWA test environment for named-device coverage.
- Independent qualified C1-C4 reviewer with source-hash verification, conflict disclosure and signed report.

Before acting, reconcile live HEAD and working-tree state with this handoff. Never discard user changes or treat this handoff as stronger than the repository.
