# M4 B4 browser storage-eviction analysis and authorized test procedure

- **Status:** BLOCKED; disk-backed verification executed, but no attributable eviction occurred
- **Date:** 5 December 2026 UTC
- **Requirement:** B4 — browser/OS eviction is detected rather than treated as durable success
- **Latest disk-backed verification:** GitHub Actions run `48009200106`, tested commit `950da4561b847f61c50146a91efe930c39f82e2e`, evidence commit `529d937a20e148e083f65207fed7c9a571a6af24`
- **Latest negative harness attempts:** GitHub Actions runs `47968405390` (harness commit `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`) and `47996905042` (tested commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`) used the non-qualifying tmpfs pressure path; run `48009200106` used disk-backed ext4 and remains BLOCKED because the record survived and no diagnostic attributed eviction; loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the harness and produced no acceptance artifact
- **Accountable owner:** Browser/OS acceptance environment owner — individual identity not recorded; execution authority is the existing owner-authorized M4 mandate

This document separates browser quota allocation, browser storage eviction and arbitrary filesystem pressure. It does not convert the existing negative attempt into a PASS.

## 1. What the existing run demonstrated

The earlier runs created records in separate persistent Chromium profiles on 256 MiB tmpfs filesystems, allocated external pressure with `fallocate`, and observed the encrypted records remaining present; their B4 artifacts are BLOCKED and remain useful negative evidence only.

The latest disk-backed run `48009200106` used GitHub Actions `ubuntu-latest` with Ubuntu `26.04.1 LTS`, Linux `7.0.0-1020-azure`, Playwright Chromium `159.0.8154.6`, Node `22.23.5`, and an ext4 `/dev/nvme0n1p1` filesystem mounted at `/`. It allocated a reversible 10 GiB pressure file outside the persistent profile, captured filesystem state, `navigator.storage.estimate()`/`persisted()`, CDP `Storage.getUsageAndQuota`, browser metadata and a fresh-context recovery observation. The pre-pressure encrypted record was `ready` with ciphertext/AAD and no plaintext sentinel; the record remained `ready` with the same redacted digest after reload and fresh restart. `OUTBOX_RECORD_READ` was returned in both observations, `recordMissing` was `false`, and the browser diagnostic capture was unavailable (`attributable: false`, `originMentioned: false`). The evidence SHA-256 is `d4fb90500e1b3ea08dea007e0c9cbdfac8a981c32441fa067c4ec3ce73d7ef36`; the complete manifest is in the run directory.

No run called a storage-clearing API or deleted the profile. The correct disposition remains **BLOCKED**, not PASS and not FAIL: the disk-backed attempt supplied the required negative observation and observability captures, but no browser/OS eviction occurred and no supported diagnostic attributed any data loss to the browser quota manager.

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

## 4. Actual missing proof and next materially different route

Run `48009200106` did not reach the declared low-free-space condition on the host volume. Its 10 GiB pressure cap reduced available space from approximately 90 GiB to approximately 81 GiB, while the configured 2 GiB target-free threshold was never approached. The profile and pressure file were on the same root ext4 filesystem, but the host remained far from a meaningful disk-pressure boundary and the browser log supplied no attributable event. The missing proof is therefore not another record read: it is a platform-controlled storage-pressure event that both reaches a defensible low-free-space boundary and emits a diagnostic naming the tested origin, followed by fresh-context record loss and recovery evidence.

The repository now provides a materially different **loopback-ext4** route through the `b4-loopback-ext4` workflow dispatch input. It creates a small ext4 filesystem image backed by the runner's real disk, mounts it, places the persistent Chromium profile and external pressure allocator on that same mount, drives free space toward a 256 MiB threshold while retaining a 512 MiB safety floor, and captures Chromium stderr, quota/storage logs and a CDP storage trace. This is not tmpfs and is not the unchanged large-root-filesystem experiment. The route is an authorized verification attempt, not a predicted PASS; if Chromium still supplies no attributable diagnostic or the record survives, the result remains **BLOCKED**.

The new diagnostic bundle is useful only when it contains all of the following: the loopback filesystem/mount manifest, pressure before/under/after snapshots, browser launch flags and version, raw stderr/log/trace, CDP usage/quota, the encrypted pre-record, a fresh-context `OUTBOX_RECORD_NOT_FOUND`, no clearing/deletion action and a SHA-256 manifest. Human inspection must confirm that any claimed eviction event names the exact origin; the harness continues to gate PASS on that attribution.

The first dispatch of this route, GitHub Actions run `48031962525` at head `45fcfb486e562a3c6857387dd3272e860772de9c`, failed during environment preparation and the raw-evidence persistence step before the server or B4 harness ran. GitHub's accessible run metadata confirms no pressure case executed; the runner log/artifact host was not accessible from this sandbox, so no failure cause or evidence hash is inferred. This run is **BLOCKED with no acceptance artifact**, not a B4 result and not a reason to promote or repeat the old pressure paths.

After the explicit `losetup` fallback and cleanup correction was pushed, the second dispatch, run `48032519696` at head `de9986514e06911e4f7a97bd8fa8fa5fa4eba50b`, failed at the same environment-preparation step before the server or B4 harness ran. Its accessible metadata likewise shows no pressure case or acceptance artifact, and the runner log/artifact host was again inaccessible; no root cause is inferred. The two setup failures are **BLOCKED with no acceptance result**, not B4 record observations. The complete environment-owner request is open in [GitHub issue #4](https://github.com/jamesrudh-arch/AETHER/issues/4), covering preparation diagnostics, evidence-persistence details, runner/artifact-host availability and root-cause classification. No further route dispatch is authorized from this checkpoint without runner setup logs/root-cause diagnosis or a materially different approved environment. The old tmpfs and unchanged large-root ext4 paths remain prohibited.

## 5. Materially different authorized test

The large-root-filesystem disk-backed procedure below was executed under the existing owner-authorized M4 mandate in run `48009200106`. It produced a properly captured negative result, not an acceptance PASS. Do not request the existing authorization again. The loopback-ext4 route was attempted twice but did not reach the harness; the remaining dependency is the Browser/OS acceptance environment owner obtaining setup diagnostics and deciding whether a materially different approved environment can execute the exact procedure without clearing/deleting storage.

### Required environment

- A dedicated Linux host or VM with a real disk-backed filesystem such as the approved ext4/XFS test volume; do not use the already-tested 256 MiB tmpfs profile.
- The Chromium build/version and launch flags recorded in the manifest.
- The persistent browser profile, the AETHER origin and the external pressure allocator on the same controlled volume.
- Browser stderr/trace logging and CDP access retained for the entire run.
- No unrelated jobs, automatic cleanup or profile-management service on the volume.
- A reversible pressure file and a documented stop threshold that leaves enough space for cleanup and log flushing.
- For the next route, a real-disk-backed ext4 loopback image with the profile and pressure file on the mounted image; the image must be verified as ext4, not tmpfs/ramfs, before Chromium launches.
- Chromium stderr plus quota/storage log verbosity and a CDP storage trace retained through the pressure and reload phases.

Run `48009200106` was materially different from run `47968405390`: it exercised disk-backed host free-space pressure on ext4, captured browser/CDP/filesystem observability and performed a fresh persistent-context recovery check rather than relying only on a tmpfs directory fill. It still did not produce an attributable eviction event. The new `b4-loopback-ext4` route is materially different again because the browser sees a small dedicated ext4 volume and the harness captures trace/process diagnostics; it has not yet produced evidence and must not be described as a PASS.

### Procedure

If the Browser/OS acceptance environment owner supplies setup logs/root-cause remediation or a materially different approved environment, use only the `b4-loopback-ext4` procedure; do not dispatch `b4-disk-backed` again for this purpose. Before Chromium starts, verify `storage_mode=b4-loopback-ext4`, `disk_backed=true`, `filesystem_type=ext4`, a dedicated mount target and the profile/pressure paths on that mount. If any check fails, record **BLOCKED** without running the pressure case. No further dispatch is made from this checkpoint while both setup failures lack diagnostics.

1. Record host, kernel, filesystem, mount, Chromium, Playwright, Node, origin, profile path and UTC start time. Hash the build manifest and operator script before starting.
2. Launch the persistent Chromium profile with the approved diagnostic flags. Do not enable a storage quota override and do not call `Storage.clearDataForOrigin`, `Storage.clearDataForStorageKey`, `IndexedDB.deleteDatabase`, DevTools “Clear storage,” profile deletion or equivalent.
3. Open the stable test origin. Create one encrypted outbox record with a stable ID and a non-secret sentinel. Capture the redacted record summary, `navigator.storage.estimate()`, `navigator.storage.persisted()` where available, CDP `Storage.getUsageAndQuota`, filesystem state and the browser diagnostic log offset.
4. Create a separate control origin or control record in the same profile if the owner approves. Record both inventories so a broad profile deletion can be distinguished from target-origin eviction.
5. Allocate pressure from outside the Chromium origin/database directories on the same disk-backed volume in documented increments. After each increment, capture filesystem state, browser diagnostics, web storage estimate and CDP usage. Stop immediately at the owner-approved threshold or on any safety signal.
6. Do not clear storage and do not delete the pressure file until the browser/OS diagnostic window has been captured. Allow the browser's documented storage-pressure/eviction process to run for the approved observation interval.
7. Close the page normally, remove only the external pressure file, and record the post-cleanup filesystem state. Start a fresh Chromium process/profile session without changing the origin data.
8. Reload the origin and inspect the stable record. Capture post-pressure web/CDP usage and the full relevant browser/OS diagnostic. Hash all raw captures before cleanup of the dedicated test volume.
9. Classify the run only using the pass conditions below. If the record survives, if the diagnostic is absent/ambiguous, or if any manual/API clearing or profile deletion occurred, record **BLOCKED** and preserve the negative result; do not repeat the old tmpfs attempt.

## 6. B4 pass, blocked and invalid conditions

### PASS requires all of these

- The pre-pressure record was committed and its raw summary contained ciphertext/AAD but no plaintext.
- The pressure trigger was the authorized disk-backed browser/OS condition, not manual or API clearing.
- The supported browser/OS diagnostic explicitly identifies quota-manager/storage-pressure eviction of the target origin, or the owner has pre-approved an equivalent platform trace with the same attribution strength.
- A fresh browser session reports the stable record missing, with no ordinary-storage or plaintext fallback.
- CDP/web usage and filesystem captures are consistent with target-origin data removal.
- The complete manifest, operator identity/authorization, raw logs and SHA-256 manifest are retained.

### BLOCKED means any of these

- The record survives, as in runs `47968405390`, `47996905042` and `48009200106`.
- The record disappears but no browser/OS diagnostic attributes the cause.
- Only filesystem pressure, an I/O error, browser termination or a profile cleanup is observed.
- The browser exposes no supported diagnostic sufficient to distinguish eviction from corruption/deletion.
- The operator cannot prove that no storage-clearing API or manual profile deletion was used.

### Invalid / do not promote

- A test that calls any storage-clearing API or deletes the origin/profile.
- A test that reports only `navigator.storage.estimate()` or a changed filesystem percentage.
- A test that uses a mocked browser, fake IndexedDB, Node-only Web Crypto or device emulation.
- A test performed without owner authorization or outside the named environment manifest.

## 7. Current disposition and escalation

The authorized large-root-filesystem B4 verification was executed in run `48009200106` and persisted at `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/`. The ext4 environment, Chromium manifest, filesystem pressure, CDP usage/quota, fresh-context recovery and SHA-256 manifest are retained. Because the record survived and no browser diagnostic attributed an eviction, the result is **BLOCKED**, not PASS. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server/harness and produced no acceptance artifact; the Browser/OS acceptance environment owner must obtain diagnostics or provide a materially different approved environment before any further attempt. Do not repeat the old tmpfs or unchanged large-root ext4 path. M4 remains **NOT ACCEPTED**.
