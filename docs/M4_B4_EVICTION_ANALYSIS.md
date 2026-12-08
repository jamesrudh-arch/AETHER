# M4 B4 browser storage-eviction analysis and authorized test procedure

- **Status:** BLOCKED; analysis and escalation prepared, no new eviction result
- **Date:** 5 December 2026 UTC
- **Requirement:** B4 — browser/OS eviction is detected rather than treated as durable success
- **Existing qualifying attempt:** none
- **Latest negative harness attempts:** GitHub Actions runs `47968405390` (harness commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`) and `47996905042` (tested commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`); both used the non-qualifying controlled filesystem-pressure path and remain BLOCKED
- **Accountable owner:** Browser/OS acceptance environment owner — named person and authorization not provided

This document separates browser quota allocation, browser storage eviction and arbitrary filesystem pressure. It does not convert the existing negative attempt into a PASS.

## 1. What the existing run demonstrated

The B4 case in the earlier run created a record in a separate persistent Chromium profile on a 256 MiB tmpfs, allocated `248,594,432` bytes with a `16,777,216`-byte reserve using `fallocate`, observed 94% filesystem use, removed only the pressure file and reopened the origin. The encrypted record remained `ready` with the same digest `juN3qtLMD7E5GvxJd4qu0IiLDLSJvkcqMaNGKABXWzA`; the post-pressure read returned `OUTBOX_RECORD_READ`. Latest run `47996905042` repeated the same non-qualifying pressure shape on its isolated tmpfs profile; its record also remained present and its B4 artifact is BLOCKED. Neither run is disk-backed attributable eviction evidence.

The run did not call a storage-clearing API and did not delete the profile. Its correct disposition is **BLOCKED**, not PASS and not FAIL: it supplied a controlled negative observation, but no browser/OS eviction occurred and no supported diagnostic attributed any data loss to the browser quota manager.

## 2. Mechanisms that must not be conflated

### 2.1 Origin quota allocation failure

A write can fail because the origin's current quota allocation cannot satisfy the transaction. In the recorded B3 case, genuine Chromium raised `QuotaExceededError` during noncompressible IndexedDB pressure and the encrypted-outbox transaction failed closed without a stored plaintext or false-success record. That is quota/exhaustion handling, not eviction.

Expected evidence is a browser-native write error, a failed transaction and no plaintext fallback. A record that was already committed and later disappears is not required for B3.

### 2.2 Browser quota-manager storage eviction

A browser storage subsystem may remove best-effort origin data when the browser/OS reports storage pressure and the browser's eviction policy selects an origin. The exact policy is browser- and platform-specific; it is not equivalent to filling an arbitrary directory. For B4, the operator must show both the post-pressure disappearance and an attributable browser/OS storage-pressure or quota-manager diagnostic, or an owner-approved platform trace that unambiguously identifies the eviction event.

The web page normally has no portable event that says “the quota manager evicted this origin.” A later `IndexedDB` miss, a lower usage estimate or an empty origin inventory is an observation of the result. It is not, by itself, attribution of the cause.

### 2.3 Arbitrary filesystem pressure

An external `fallocate`, a full tmpfs, a deleted profile directory, a host cleanup job or an OS-killed browser can make I/O fail or remove files without demonstrating browser-managed origin eviction. The existing run is in this category because its external allocator did not cause a record eviction. It remains useful negative evidence, but it cannot close B4.

## 3. Supported observability and its limits

The authorized operator must capture the following before, during and after pressure:

1. **Web Storage API:** `navigator.storage.estimate()` with `usage`, `quota` and any available `usageDetails`; capture `navigator.storage.persisted()` if the browser exposes it. These values are origin-scoped estimates, not eviction-cause telemetry.
2. **Chromium DevTools Protocol:** on the browser debugging connection, call `Storage.getUsageAndQuota` for the exact origin and retain the returned `usage`, `quota`, `overrideActive` and `usageBreakdown`. This is supported browser observability for origin storage accounting, not a storage-clear operation and not an eviction event.
3. **Profile/filesystem inventory:** record the profile path, filesystem type, total/free bytes, origin/database directory inventory and timestamps. This establishes the pressure boundary and rules out an unobserved profile deletion; it does not establish that Chromium evicted an origin.
4. **Browser diagnostics:** capture the approved Chromium browser stderr/log/trace channel with the exact build and launch flags. The log must contain a storage-pressure, quota-manager or equivalent browser/OS event that names or unambiguously identifies the target-origin eviction. If the approved build cannot expose such an event, the result remains BLOCKED even if the record disappears.
5. **Application observation:** before pressure, inspect a redacted encrypted record summary; after pressure and a fresh browser start, inspect the same stable ID. A qualifying loss must return `OUTBOX_RECORD_NOT_FOUND` (or the exact equivalent) with no raw plaintext, no ordinary-storage fallback and no storage API clear/delete in the test log.

No current web-platform API gives the page a portable, authoritative “evicted by the quota manager” reason. `navigator.storage.estimate()` and CDP usage data must therefore be paired with an attributable browser/OS diagnostic and a controlled trigger.

## 4. Materially different authorized test

This is a proposed test, not an executed result. It must not be run until the environment owner records the authorization form in [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md).

### Required environment

- A dedicated Linux host or VM with a real disk-backed filesystem such as the approved ext4/XFS test volume; do not use the already-tested 256 MiB tmpfs profile.
- The Chromium build/version and launch flags recorded in the manifest.
- The persistent browser profile, the AETHER origin and the external pressure allocator on the same controlled volume.
- Browser stderr/trace logging and CDP access retained for the entire run.
- No unrelated jobs, automatic cleanup or profile-management service on the volume.
- A reversible pressure file and a documented stop threshold that leaves enough space for cleanup and log flushing.

This environment is materially different from run `47968405390` because it exercises disk-backed host free-space pressure and captures browser-level diagnostics rather than relying only on a tmpfs directory fill.

### Procedure

1. Record host, kernel, filesystem, mount, Chromium, Playwright, Node, origin, profile path and UTC start time. Hash the build manifest and operator script before starting.
2. Launch the persistent Chromium profile with the approved diagnostic flags. Do not enable a storage quota override and do not call `Storage.clearDataForOrigin`, `Storage.clearDataForStorageKey`, `IndexedDB.deleteDatabase`, DevTools “Clear storage,” profile deletion or equivalent.
3. Open the stable test origin. Create one encrypted outbox record with a stable ID and a non-secret sentinel. Capture the redacted record summary, `navigator.storage.estimate()`, `navigator.storage.persisted()` where available, CDP `Storage.getUsageAndQuota`, filesystem state and the browser diagnostic log offset.
4. Create a separate control origin or control record in the same profile if the owner approves. Record both inventories so a broad profile deletion can be distinguished from target-origin eviction.
5. Allocate pressure from outside the Chromium origin/database directories on the same disk-backed volume in documented increments. After each increment, capture filesystem state, browser diagnostics, web storage estimate and CDP usage. Stop immediately at the owner-approved threshold or on any safety signal.
6. Do not clear storage and do not delete the pressure file until the browser/OS diagnostic window has been captured. Allow the browser's documented storage-pressure/eviction process to run for the approved observation interval.
7. Close the page normally, remove only the external pressure file, and record the post-cleanup filesystem state. Start a fresh Chromium process/profile session without changing the origin data.
8. Reload the origin and inspect the stable record. Capture post-pressure web/CDP usage and the full relevant browser/OS diagnostic. Hash all raw captures before cleanup of the dedicated test volume.
9. Classify the run only using the pass conditions below. If the record survives, if the diagnostic is absent/ambiguous, or if any manual/API clearing or profile deletion occurred, record **BLOCKED** and preserve the negative result; do not repeat the old tmpfs attempt.

## 5. B4 pass, blocked and invalid conditions

### PASS requires all of these

- The pre-pressure record was committed and its raw summary contained ciphertext/AAD but no plaintext.
- The pressure trigger was the authorized disk-backed browser/OS condition, not manual or API clearing.
- The supported browser/OS diagnostic explicitly identifies quota-manager/storage-pressure eviction of the target origin, or the owner has pre-approved an equivalent platform trace with the same attribution strength.
- A fresh browser session reports the stable record missing, with no ordinary-storage or plaintext fallback.
- CDP/web usage and filesystem captures are consistent with target-origin data removal.
- The complete manifest, operator identity/authorization, raw logs and SHA-256 manifest are retained.

### BLOCKED means any of these

- The record survives, as in run `47968405390`.
- The record disappears but no browser/OS diagnostic attributes the cause.
- Only filesystem pressure, an I/O error, browser termination or a profile cleanup is observed.
- The browser exposes no supported diagnostic sufficient to distinguish eviction from corruption/deletion.
- The operator cannot prove that no storage-clearing API or manual profile deletion was used.

### Invalid / do not promote

- A test that calls any storage-clearing API or deletes the origin/profile.
- A test that reports only `navigator.storage.estimate()` or a changed filesystem percentage.
- A test that uses a mocked browser, fake IndexedDB, Node-only Web Crypto or device emulation.
- A test performed without owner authorization or outside the named environment manifest.

## 6. Current disposition and escalation

No qualifying disk-backed B4 test was authorized or executed in this workspace. The latest remote harness artifact records the repeated tmpfs pressure attempt as **BLOCKED**; it is not promoted as eviction evidence. The exact owner action is: provide the named disk-backed Chromium/Linux environment, confirm supported browser diagnostics, approve the reversible pressure procedure, and return the signed manifest plus raw hashed evidence. Until then B4 remains **BLOCKED** and M4 remains **NOT ACCEPTED**.
