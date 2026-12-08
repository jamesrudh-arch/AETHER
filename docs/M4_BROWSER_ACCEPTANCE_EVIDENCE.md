# M4 browser/device acceptance evidence

- **Evidence status:** Genuine remote Chromium evidence recorded; M4 remains NOT ACCEPTED
- **Local preflight date:** 5 December 2026 UTC
- **Latest tested runtime and browser-harness commit:** `1ffe19a75a569d437ceed8423f8d7debe5bfb329`
- **Earlier historical harness commit:** `8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0`
- **Current aggregate evidence commit:** `7749de7afe786a12bfa63329972159e57fea2457`
- **Latest B4 evidence commit:** `529d937a20e148e083f65207fed7c9a571a6af24`
- **Harness:** [`../scripts/m4-browser-acceptance.mjs`](../scripts/m4-browser-acceptance.mjs)
- **Action register:** [`M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md`](M4_EXTERNAL_ACCEPTANCE_ACTION_REGISTER.md)
- **Historical preflight artifact:** [`M4_BROWSER_ACCEPTANCE_EVIDENCE.json`](M4_BROWSER_ACCEPTANCE_EVIDENCE.json)
- **Latest aggregate remote evidence:** [`47996905042/evidence.json`](M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/evidence.json)
- **Latest aggregate workflow run:** `47996905042` on GitHub Actions `ubuntu-latest`
- **Latest B4 disk-backed evidence:** [`48009200106/evidence.json`](M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/evidence.json)
- **Latest B4 workflow run:** `48009200106` on GitHub Actions `ubuntu-latest`
- **Requested origin:** `http://127.0.0.1:4173`

## Actual preflight result

The harness was built, syntax-checked and executed with:

```text
M4_RUN_ID=m4-browser-preflight-2026-12-05 \
M4_RUN_DATE=2026-12-05 \
M4_EVIDENCE_PATH=docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json \
node scripts/m4-browser-acceptance.mjs --preflight
```

Observed infrastructure:

| Dependency | Actual result |
|---|---|
| Playwright | `1.65.2` installed |
| Playwright Chromium | Missing: `/home/user/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome` |
| Playwright Firefox | Missing: `/home/user/.cache/ms-playwright/firefox-1572/firefox/firefox` |
| Playwright WebKit | Missing: `/home/user/.cache/ms-playwright/webkit-2388/pw_run.sh` |
| OS browser executable | None found in `/usr`, `/opt`, `/root` or `/home` |
| Android Debug Bridge | Not installed |
| iOS simulator tooling | `xcrun` not installed |
| `ios-deploy` | Not installed |
| Physical iPhone 13 mini | Not available |
| Physical iPhone 16 | Not available |

The preflight artifact records **B1-B6 as BLOCKED**. No fake-IndexedDB, Node Web Crypto or device-emulation result was promoted to browser/device evidence.

## Browser installation capability assessment

A one-time capability assessment was performed on 5 December 2026 against evidence commit `2cb3429829c8a84a17f9e6957cc739b958813b76`; the browser acceptance preflight was not repeated.

- The npm registry is reachable and Playwright `1.65.2` is installed.
- `playwright install --dry-run chromium` resolves the required Chrome for Testing `1255` artifact to `cdn.playwright.dev`, with ffmpeg fallbacks at `cdn.playwright.dev` and `playwright.download.prss.microsoft.com`.
- The authorized outbound hosts are limited to GitHub, npm registry and PyPI hosts; the Playwright download hosts are not authorized in this environment.
- The npm `@playwright/browser-chromium@1.65.2` package is only a small installer wrapper (`15,615` unpacked bytes) containing `install.js` and JavaScript metadata, not a browser binary.
- Therefore the browser cannot legitimately be installed from the currently authorized network. No disallowed-host download was attempted.

**Exact dependency:** provide the matching Playwright Chromium 1255 cache at `/home/user/.cache/ms-playwright/chromium-1255` and companion artifacts, or authorize `cdn.playwright.dev` and `playwright.download.prss.microsoft.com` in the approved environment. This is an infrastructure blocker, not a browser acceptance result.

An authorized external execution route is available as `.github/workflows/m4-browser-acceptance.yml`. It installs the pinned real Chromium runtime on an Ubuntu GitHub runner, starts the committed AETHER server, and persists raw evidence. Aggregate run `47996905042` was inspected and bound to tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`; its checksums validate B1/B2/B3/B5 PASS plus B4/B6 BLOCKED. The separate disk-backed B4-only run `48009200106` is bound to tested commit `950da4561b847f61c50146a91efe930c39f82e2e`; it captured ext4, CDP/filesystem and fresh-context evidence but the record survived and no browser diagnostic attributed eviction, so it is BLOCKED. The earlier B4 negative attempt remains preserved at [`47968405390/m4-B4.json`](M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/m4-B4.json) with its original tested commit `8a1eed3...`; no evidence is relabeled across commits.

## Physical iOS availability

No genuine physical iOS/Safari environment is available in this workspace. The recorded inventory has no `adb`, `xcrun`, `ios-deploy`, iOS simulator, physical iPhone 13 mini or physical iPhone 16. Desktop Playwright profiles cannot satisfy named-device coverage. The exact dependency for device-specific evidence is an authorized operator with the named physical device(s), Safari/PWA access, a stable origin and permission to capture the browser/device manifest and raw redacted observations.

## Requirement-by-requirement result

| Requirement | Status | Actual evidence or missing dependency |
|---|---|---|
| B1 — reload/restart persistence | **PASS** | Genuine Chromium `159.0.8154.6` persistent-profile run persisted encrypted IndexedDB data across reload and context restart; raw record had ciphertext/frame/AAD and no plaintext sentinel. |
| B2 — private/incognito behavior | **PASS, bounded** | Genuine Chromium run `47996905042` rejected ephemeral/private outbox use before key/record persistence with `OUTBOX_DURABILITY_UNAVAILABLE`; no ordinary fallback was used under the owner-approved persistent-profile-only policy. |
| B3 — native quota exhaustion | **PASS** | Genuine Chromium on the constrained native tmpfs profile observed browser-confirmed `QuotaExceededError`; the pre-created encrypted outbox write failed closed transactionally with no stored record or plaintext fallback. |
| B4 — eviction detection | **BLOCKED** | Disk-backed run `48009200106` used Ubuntu `26.04.1 LTS`, Chromium `159.0.8154.6` and ext4 `/dev/nvme0n1p1`, captured web/CDP/filesystem data and fresh-context recovery; the encrypted record survived reload/restart and browser diagnostics were unavailable, so no attributable eviction event was observed. Storage clearing is not accepted as eviction evidence. |
| B5 — real interruption during persistence | **PASS** | Genuine Chromium persistent profile recorded the encrypted `persisted` boundary, injected a deterministic post-persist interruption, closed/reopened the context and recovered the payload to `ready` without plaintext storage. |
| B6 — reproducibility and baseline preservation | **BLOCKED** | Desktop Chromium manifest exists, but named physical iPhone/Safari/PWA evidence is still absent; desktop evidence cannot establish named-device coverage. |

## Harness execution when infrastructure is supplied

The harness supports:

- B1: persistent-profile creation, page reload, context close/reopen, raw-record redaction scan and key-generation continuity;
- B2: non-persistent private-context rejection before key/record persistence, explicit `OUTBOX_DURABILITY_UNAVAILABLE`, context-close no-fallback observation and policy evidence;
- B3: noncompressible IndexedDB pressure on the constrained persistent profile with `navigator.storage.estimate()` before/after, browser-native `QuotaExceededError`, and a pre-created-key encrypted-outbox attempt; PASS requires fail-closed outbox behavior with no stored plaintext or record;
- B5: real browser context close after the committed `persisted` boundary using the test-only fault-injection signal, followed by a new persistent-context inspection;
- B4: disk-backed run `48009200106` captured ext4 filesystem pressure, web/CDP quota observations, browser metadata and fresh-context recovery; the record remained present and no browser diagnostic attributed eviction, so the result is BLOCKED. Earlier tmpfs attempts remain preserved as negative evidence.

A future run must set `M4_BROWSER`, provide the matching Playwright browser binary, use a stable secure origin, capture browser version/profile/device details and retain the generated JSON artifact. For named iPhone acceptance, follow [`M4_B6_PHYSICAL_DEVICE_PROCEDURE.md`](M4_B6_PHYSICAL_DEVICE_PROCEDURE.md); a physical device and authorized Safari/PWA access are required, and Playwright device profiles are not physical-device evidence. For B4, follow [`M4_B4_EVICTION_ANALYSIS.md`](M4_B4_EVICTION_ANALYSIS.md); arbitrary filesystem pressure or storage clearing is not an eviction PASS.

## Current disposition

The latest aggregate genuine remote run `47996905042` records **B1/B2/B3/B5 PASS** within the tested Chromium/policy boundary. The subsequent disk-backed B4 run `48009200106` records **B4 BLOCKED** because the encrypted record survived fresh-context recovery and no browser diagnostic attributed eviction. **B6 remains BLOCKED**, and C1-C4 remain UNVERIFIED. M4 remains **NOT ACCEPTED**. This does not alter the approved local migration/deletion PASS results, the 167-test regression baseline, Phase 4A authority, or the explicit non-claim for hardware-backed protection and production E2EE.
