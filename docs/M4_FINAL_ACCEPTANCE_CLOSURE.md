# M4 final acceptance closure report

- **Decision date:** 5 December 2026 UTC
- **Branch:** `arena/525782f8-aether`
- **Starting verified aggregate HEAD:** `7749de7afe786a12bfa63329972159e57fea2457`
- **Latest aggregate tested runtime and browser-harness commit:** `1ffe19a75a569d437ceed8423f8d7debe5bfb329`
- **Latest B4 tested harness/workflow commit:** `950da4561b847f61c50146a91efe930c39f82e2e`
- **Earlier historical harness commit:** `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`
- **Latest aggregate genuine browser evidence:** run `47996905042`, persisted at `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/`
- **Latest B4 disk-backed evidence:** run `48009200106`, persisted at `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/`
- **Pull request:** #1 — open and unmerged
- **Decision:** **M4 NOT ACCEPTED**
- **Merge decision:** **Do not merge PR #1**

This is the consolidated closure report requested after the existing one-time browser preflight and review-package preparation. It is not a new audit plan and does not restart M4. No M5/M6, transport, enrollment, authorization, hardware-backed-security or production-E2EE scope was added.

## 1. Browser installation determination

The environment has Playwright `1.65.2` and can reach `registry.npmjs.org`. That does not provide a browser runtime:

- `./node_modules/.bin/playwright install --dry-run chromium` resolves Chrome for Testing `1255` to `https://cdn.playwright.dev/...` and companion ffmpeg artifacts to `cdn.playwright.dev` or `playwright.download.prss.microsoft.com`.
- Those download hosts are outside the authorized outbound host list for this environment.
- The npm package `@playwright/browser-chromium@1.65.2` is only a `15,615`-byte installer wrapper and contains no browser binary.
- No Chromium, Chrome, Firefox or WebKit executable exists in the recorded local inventory.
- No disallowed-host download was attempted.
- The browser acceptance preflight was not repeated.

**Exact infrastructure dependency:** either provide the matching Playwright Chromium `1255` cache at `/home/user/.cache/ms-playwright/chromium-1255` with its required companion artifacts, or authorize access to `cdn.playwright.dev` and `playwright.download.prss.microsoft.com` in an approved environment. The detailed recorded assessment is in `docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json` and `docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.md`.

The local preflight remains a historical infrastructure record, but an authorized GitHub Actions route subsequently executed genuine Playwright Chromium. Earlier run `47968405390` used the exact committed harness at `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`, Chromium `159.0.8154.6`, origin `http://127.0.0.1:4173`, and persisted checksummed raw artifacts; its B1/B3/B5 PASS and B4 negative observation remain historically bound to that run, while its B2 policy was unclassified. Latest run `47996905042` used tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329` and recorded B1/B2/B3/B5 PASS, B4 BLOCKED and B6 BLOCKED under the explicit persistent-profile-only policy. No fake browser API, fake IndexedDB, Node-only Web Crypto, device emulation or artificial storage clearing was promoted to acceptance evidence.

### Evidence identity reconciliation

The earlier `8a1eed3...` to `4b76671...` range contains 32 changed paths, `2,638` insertions and `96` deletions, limited to `.aether` state, documentation/evidence artifacts and `scripts/aether-continuity.mjs`; there are no changes under `src/`, `.github/` or `scripts/m4-browser-acceptance.mjs`. That historical evidence remains bound to run `47968405390` and tested commit `8a1eed3...`. Aggregate run `47996905042` is separately bound to tested runtime/harness commit `1ffe19a...` and its recorded evidence commit; it produced B1/B2/B3/B5 PASS. B4-only run `48009200106` is separately bound to tested commit `950da456...` and evidence commit `529d937...`; it produced a disk-backed BLOCKED result after record survival and absent attribution. Neither B4 run supplies a PASS, and B6/independent-review evidence remain absent. The identity rule and remaining action owners are maintained in [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md).

## 2. Physical iOS/Safari determination

No genuine physical iOS/Safari environment is available:

- `adb`: unavailable;
- `xcrun`: unavailable;
- `ios-deploy`: unavailable;
- iOS simulator: unavailable;
- physical iPhone 13 mini: unavailable;
- physical iPhone 16: unavailable.

Desktop Playwright profiles cannot satisfy named-device coverage. The exact dependency is an authorized operator with the required physical device(s), Safari/PWA access, a stable HTTPS origin and permission to capture the browser version, device model, iOS/WebKit build, profile mode, timestamps, redacted storage observations and SHA-256 manifest. The complete procedure is [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md); until its signed manifest and captures exist, B6 and affected named-device coverage remain BLOCKED.

## 3. Independent review readiness

The existing package at `docs/M4_INDEPENDENT_REVIEW_PACKAGE.md`, exact-hash manifest at `docs/M4_INDEPENDENT_REVIEW_MANIFEST.json` and report validator at `scripts/m4-review-package.mjs` are ready for external execution but are not a review result.

The outstanding owner action is to appoint a named reviewer using the exact request in [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md), who:

1. did not author the M1-M4 implementation, fixtures or acceptance evidence;
2. discloses organizational, financial and prior-review conflicts;
3. has relevant cryptographic/protocol and Web Crypto/IndexedDB security expertise;
4. verifies the exact source and test SHA-256 hashes in the package;
5. reviews exact implementation/review target commit `a5932715908f658f7619af21f22c65866c87e268` and the matching machine-readable artifact/hash manifest rather than an unrecorded working tree, while keeping historical browser evidence bound to `8a1eed3a...` and the latest browser evidence separately bound to tested commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`;
6. completes C1, C2, C3 and C4, including independent vectors or reference calculations where requested;
7. records findings, severity, limitations, residual risk, remediation and retest requirements; and
8. signs and dates the report using the package's required format.

No reviewer is assigned. No independent report, signature, approval or finding disposition exists. Internal tests, owner decisions and this agent's package preparation cannot satisfy C1-C4.

## 4. Final requirement-level matrix

`FAIL` has no current rows. `PASS` rows are limited to the repository-local or explicitly approved M4 boundary; they do not promote browser/device or independent-review rows.

| ID | Requirement | Status | Remaining dependency or boundary |
|---|---|---|---|
| M4-01 | Dedicated durable local record store separate from ordinary snapshots | PASS | Local evidence; no browser durability claim beyond B1. |
| M4-02 | Structured records with stable bounded IDs, metadata, schema and key generation | PASS | Local evidence. |
| M4-03 | Payload encrypted before persistence with authenticated encryption | PASS | Local evidence; no production E2EE claim. |
| M4-04 | Authenticated metadata binding prevents cross-record substitution | PASS | Local evidence; C3 remains independently unverified. |
| M4-05 | Corruption detection and integrity validation | PASS | Local evidence; C1-C3 remain independently unverified. |
| M4-06 | M2 device-key boundary is authoritative | PASS | Local evidence; C1 remains independently unverified. |
| M4-07 | Explicit local key lifecycle; no M3 ephemeral session secret as permanent key | PASS | Local evidence; C1/C2 remain independently unverified. |
| M4-08 | Missing, unavailable, invalidated, revoked, recovery-required and deleted keys fail closed | PASS | Local evidence; C1/C4 remain independently unverified. |
| M4-09 | Required local outbox states are explicit | PASS | Local evidence. |
| M4-10 | Local acknowledgement is not remote delivery | PASS | Local-only boundary; transport is not implemented. |
| M4-11 | Atomic/interruption-safe encrypted writes | PASS | Local contract and genuine Chromium B5 harness-boundary recovery evidence pass; this is not a hardware-backed crash/OS-kill claim. |
| M4-12 | Bounded resources and local quota/exhaustion handling | PASS | Genuine Chromium evidence at run `47996905042` confirms browser-native quota exhaustion and encrypted-outbox fail-closed handling within the recorded constrained profile; broader device/browser coverage remains separate. |
| M4-13 | Duplicate insertion and concurrent operations are guarded/idempotent | PASS | Local two-adapter deletion evidence; browser cross-tab evidence remains BLOCKED. |
| M4-14 | Malformed/corrupt records fail closed | PASS | Local evidence. |
| M4-15 | Restart/reload and M4 schema compatibility | PASS | Local v1-to-v2 migration evidence; browser/device durability remains BLOCKED. |
| M4-16 | Idempotent deletion and stable-ID tombstones | PASS | Local concurrent-deletion evidence; cross-browser/tab evidence remains BLOCKED. |
| M4-17 | Sensitive plaintext is not copied into ordinary state/export | PASS | Local/source-boundary evidence. |
| M4-18 | Phase 4A policy and export authority remain unchanged | PASS | Scope boundary preserved. |
| M4-19 | No network, enrollment or background transmission | PASS | Scope boundary preserved; no transport claim. |
| M4-20 | M5 offline/reconnection, receipts and remote operation acceptance | UNVERIFIED | Intentionally deferred to M5; do not implement in this closure. |
| M4-21 | M6 production transport, authorization, enrollment and deployment | UNVERIFIED | Intentionally deferred to M6; do not implement in this closure. |
| M4-22 | Browser private-mode, native quota, termination and named-device persistence | BLOCKED | Real browser runtime, native quota/eviction environment and named physical iOS access are unavailable. |
| M4-23 | Hardware-backed protection and independent security review | UNVERIFIED | Hardware is explicitly unclaimed; independent C1-C4 review has not been performed. |
| M4-24 | Production end-to-end encryption claim | UNVERIFIED | Not claimed and not authorized by M4. |
| B1 | Durable keys/ciphertext survive supported-browser reload/restart | PASS | Genuine Chromium `159.0.8154.6` persistent-profile evidence at run `47996905042` recovered encrypted data across reload and context restart; no plaintext sentinel was stored. Earlier run `47968405390` remains separately preserved. |
| B2 | Private/incognito behavior fails honestly without ordinary-storage fallback | PASS, bounded | Genuine Chromium run `47996905042` rejected private/ephemeral outbox use before key/record persistence with `OUTBOX_DURABILITY_UNAVAILABLE`; no local/session storage keys or ordinary fallback were used. Policy is persistent profiles only for durable M4; private/incognito is ephemeral-only/unsupported. |
| B3 | Native browser quota exhaustion has no plaintext/false-durability failure | PASS | Genuine Chromium run `47996905042` on the constrained native profile reported `QuotaExceededError`; the pre-created encrypted outbox failed closed transactionally and no stored record or plaintext fallback was observed. Earlier run `47968405390` remains separately preserved. |
| B4 | Browser/OS eviction is detected rather than treated as durable success | BLOCKED | Disk-backed run `48009200106` on ext4 supplied pre/under/post filesystem, web/CDP quota and fresh-context recovery evidence; the encrypted record survived and no browser diagnostic attributed eviction. Earlier tmpfs runs `47968405390` and `47996905042` remain historical negative evidence. A disk-backed attributable eviction event is still required; clearing storage is not sufficient. |
| B5 | Real interruption during persistence is atomic and recoverable | PASS | Genuine Chromium run `47996905042` used the committed post-persist interruption hook, closed/reopened the context and recovered the encrypted payload to `ready`; it is not an OS-kill or hardware-backed claim. Earlier run `47968405390` remains separately preserved. |
| B6 | Browser/device evidence is reproducible without changing the 167-test baseline | BLOCKED | Desktop Chromium manifest exists, but authorized physical iPhone/Safari evidence for named-device coverage is still absent; baseline remains preserved. |
| C1 | Independent review of M2-derived key handling and lifecycle binding | UNVERIFIED | Named independent qualified reviewer, hash verification and signed C1 report. |
| C2 | Independent review of HKDF context separation and rotation | UNVERIFIED | Same reviewer requirements plus independent vectors/reference calculations and signed C2 report. |
| C3 | Independent review of AES-GCM, AAD and nonce construction | UNVERIFIED | Same reviewer requirements plus cryptographic analysis/negative vectors and signed C3 report. |
| C4 | Independent review of rotation, revocation, deletion and recovery interactions | UNVERIFIED | Same reviewer requirements plus lifecycle/migration/deletion analysis and signed C4 report. |
| H1 | Hardware-backed protection treated as an M4 requirement or non-claim | UNVERIFIED | Owner decision is recorded as an explicit non-claim; no hardware-backed PASS may be reported. |
| H2 | Platform evidence for any future hardware claim | BLOCKED | Physical device/vendor evidence and independent platform review would be required for a future claim; this is not an M4 prerequisite. |
| S1 | Owner approves forward migration as M4 scope | PASS | Owner decision recorded. |
| S2 | Versioned v1-to-v2 transformation and cryptographic compatibility defined | PASS | Local implementation and focused evidence recorded. |
| S3 | Migration is atomic, idempotent, interruption-safe and fail-closed | PASS | Local focused evidence recorded; browser interruption remains B5. |
| S4 | v1-only fail-closed boundary accepted instead of migration | PASS | Not selected; required migration policy remains in force. |
| D1 | Owner approves concurrent deletion semantics | PASS | Both-success tombstone policy recorded. |
| D2 | Selected deletion race policy implemented and tested | PASS | Local two-adapter evidence recorded; browser scheduling remains external. |

## 5. Remaining external dependencies and owner actions

| Dependency | Resolves | Exact action required |
|---|---|---|
| Matching Playwright browser artifacts | Desktop portion of B6 only if its environment changes materially | Aggregate B1/B2/B3/B5 evidence is already retained. Supply Chromium 1255 and companion artifacts only for a materially changed browser/harness or an outstanding desktop B6 portion; do not rerun unchanged passed cases or substitute a mock. |
| Native storage-pressure environment | B3 | **Resolved for recorded Chromium boundary:** run `47968405390` used a real persistent profile on a 256 MiB native tmpfs and captured `QuotaExceededError` plus fail-closed encrypted-outbox behavior. No claim is made for other browsers/devices. |
| Attributable eviction environment | B4 | **Attempted but unresolved:** disk-backed run `48009200106` used ext4 pressure, captured filesystem/web/CDP data and fresh-context recovery without storage clearing; the record survived and no browser diagnostic attributed eviction. Provide a materially different supported browser/OS trigger or diagnostic trace that genuinely identifies target-origin eviction. Do not repeat the tmpfs or unchanged ext4 path. |
| Physical iOS/Safari access | B6 and named-device portion of M4-22 | Provide the required physical iPhone/Safari or PWA operator environment and capture device/profile/origin/timestamp metadata. Desktop device emulation is insufficient. |
| Private-mode acceptance policy | B2 | **Resolved:** owner-approved policy is persistent profiles only for durable M4; private/incognito is ephemeral-only/unsupported, fails closed before key/record persistence and never falls back to plaintext/ordinary storage. |
| Independent reviewer appointment | C1-C4 and the review portion of M4-23 | Appoint a qualified independent reviewer, obtain conflict disclosure, verify the package hashes, receive the signed C1-C4 report, and remediate/retest any critical or high findings. |
| Later milestones | M4-20, M4-21 and any production E2EE claim | Keep these requirements deferred to M5/M6. Do not resolve them by expanding this branch's M4 scope. |

## Final disposition

M4 remains **NOT ACCEPTED** because B4 and B6 are BLOCKED and the independent review rows C1-C4 are UNVERIFIED. B1, B2, B3 and B5 are PASS only within the exact genuine Chromium/policy boundary recorded above; they do not establish attributable eviction, named-device coverage, hardware-backed protection or production E2EE. There is no known M4 behavior marked FAIL, and all previously recorded local PASS results remain preserved. PR #1 must remain open and unmerged.

No further B1/B2/B3/B5 execution should occur without a material runtime/harness change, and the old tmpfs or unchanged ext4 B4 path must not be repeated. Remaining closure execution requires a materially different supported B4 trigger or diagnostic path if one becomes available, physical-device access for B6 and an appointed independent reviewer for C1-C4. Hardware-backed protection remains **not asserted**, and production E2EE, transport, enrollment, authorization, M5 and M6 remain **not claimed**.
