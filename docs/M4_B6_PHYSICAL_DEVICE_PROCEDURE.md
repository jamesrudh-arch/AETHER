# M4 B6 physical iPhone / Safari / PWA acceptance procedure

- **Status:** PROCEDURE PREPARED; no physical-device result exists
- **Date:** 5 December 2026 UTC
- **Branch under test:** `arena/525782f8-aether`
- **Runtime source commit for the next physical-device run:** `a5932715908f658f7619af21f22c65866c87e268`
- **Historical desktop evidence:** aggregate run `47996905042`, tested runtime/harness commit `1ffe19a75a569d437ceed8423f8d7debe5bfb329`; B6 remains unverified
- **Accountable owner:** Physical-device acceptance owner/operator — named person not provided

This procedure is the handoff for an authorized operator with real devices. It is not a device result, and a desktop browser profile or Playwright device emulation cannot satisfy it.

## 1. Required named devices and manifest

The acceptance set contains two named device slots. The model names are fixed; asset identifiers, iOS builds and operators must be supplied by the device owner and must not be fabricated.

| Device slot | Required device name | Model | Asset / inventory ID | iOS version and build | Safari version/build | PWA/WebKit build | Operator | Result |
|---|---|---|---|---|---|---|---|---|
| `AETHER-M4-B6-IPHONE13MINI-01` | AETHER M4 B6 iPhone 13 mini 01 | Apple iPhone 13 mini | **NOT PROVIDED** | **NOT PROVIDED** | **NOT PROVIDED** | **NOT PROVIDED** | **NOT ASSIGNED** | NOT RUN |
| `AETHER-M4-B6-IPHONE16-01` | AETHER M4 B6 iPhone 16 01 | Apple iPhone 16 | **NOT PROVIDED** | **NOT PROVIDED** | **NOT PROVIDED** | **NOT PROVIDED** | **NOT ASSIGNED** | NOT RUN |

Before testing, the operator must fill the manifest with:

- device name, model, storage capacity and asset/inventory ID;
- iOS marketing version and exact build number from Settings → General → About;
- Safari version (or the exact iOS/WebKit build when Safari does not expose a separate version);
- PWA installation state and launch mode (`Safari tab` or `Home Screen PWA`);
- device locale, timezone, network path and whether Private Relay/content blockers are enabled;
- test origin and TLS certificate/build identity;
- AETHER source/build commit, generated shell/module/service-worker hashes and test-run UTC timestamps;
- operator name, authorization reference and capture consent; and
- pre/post repository baseline reference, including the recorded 167-test baseline and the latest available full-suite result without rerunning unchanged tests merely for this procedure; and
- the validator result from `node scripts/m4-b6-evidence.mjs validate <bundle> --expected-commit=a5932715908f658f7619af21f22c65866c87e268`.

Do not record serial numbers, Apple IDs, personal data or authentication secrets in the repository. If an asset identifier is needed for chain of custody, record the approved inventory label or an owner-approved redacted identifier.

## 2. Authorized setup and safety boundary

1. Obtain written authorization from the physical-device acceptance owner. The authorization must name the device slot(s), operator, approved origin, test window, permitted captures and cleanup boundary.
2. Use a dedicated test account and test origin. Do not use production data, real-money activity, production transport, enrollment or synchronization. M4 remains local-only.
3. Use an approved HTTPS origin reachable by the device. The desktop loopback origin `http://127.0.0.1:4173` from run `47968405390` is not physical-device evidence; do not silently substitute it.
4. Build or serve the exact approved source without changing runtime code to make the device test pass. Any test-only instrumentation must be separately authorized, clearly identified and excluded from the production claim.
5. Before opening AETHER, capture the device settings/About screen or an owner-approved manifest export showing the named device, iOS build and time. Capture Safari/PWA launch mode and the origin visibly where practical.
6. Ensure the device has enough free space for normal operation. Do not deliberately fill a personal device or delete unrelated user data. A storage-pressure experiment requires a separate owner-approved B4 environment and procedure.
7. Clear only the dedicated test-origin data when the owner authorizes cleanup, and record the cleanup action after all evidence is hashed. Do not use clearing as eviction evidence.

## 3. Build and evidence manifest

Create `b6-manifest.json` beside the raw captures. The following fields are required; `NOT PROVIDED` is permitted only before execution, never in a PASS result:

```json
{
  "schemaVersion": 1,
  "requirement": "B6",
  "bundleId": "m4-b6-iphone13mini-YYYYMMDD",
  "device": {
    "slot": "AETHER-M4-B6-IPHONE13MINI-01",
    "model": "Apple iPhone 13 mini",
    "assetId": "NOT PROVIDED",
    "storageCapacity": "NOT PROVIDED",
    "iosVersion": "NOT PROVIDED",
    "iosBuild": "NOT PROVIDED",
    "safariVersion": "NOT PROVIDED",
    "webkitBuild": "NOT PROVIDED"
  },
  "launchMode": "Safari tab",
  "origin": "https://APPROVED-TEST-ORIGIN",
  "sourceCommitUnderReview": "a5932715908f658f7619af21f22c65866c87e268",
  "testedCommit": "a5932715908f658f7619af21f22c65866c87e268",
  "operator": {
    "name": "NOT ASSIGNED",
    "authorizationReference": "NOT PROVIDED"
  },
  "startedAtUtc": "NOT RUN",
  "finishedAtUtc": "NOT RUN",
  "captureFiles": [],
  "baseline": {
    "historical167TestBaseline": "recorded; do not alter",
    "latestFullSuiteResult": "recorded evidence only; exact artifact required"
  },
  "caseResults": {
    "B6-1": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-2": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-3": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-4": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-5": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-6": { "status": "UNVERIFIED", "summary": "Not run." },
    "B6-7": { "status": "UNVERIFIED", "summary": "Not run." }
  },
  "overallStatus": "UNVERIFIED",
  "operatorSignature": "ABSENT"
}
```

For each capture, compute SHA-256 with a trusted local tool after the file is closed, for example `shasum -a 256 file` or `sha256sum file`. Store the filename, byte length, UTC capture time and hash in `captureSha256`. Hash the manifest itself last and include it in a final `SHA256SUMS` file. The manifest and raw capture directory must be retained together.

## 4. Test cases

Run the applicable cases on each named device and in each required launch mode. Record `PASS`, `FAIL`, `BLOCKED` or `UNVERIFIED` with a one-line reason; do not turn an unavailable capability into a pass.

### B6-1 — install and origin identity

- Open the approved HTTPS origin in Safari and record the visible origin, TLS state and UTC time.
- If PWA coverage is required, add the site to the Home Screen, launch the named PWA and record the standalone/display mode and service-worker state.
- Capture a screenshot of the origin and launch mode, plus the browser/device manifest.
- **Pass:** the exact approved build and origin are shown on the named physical device and the app loads without an unrecorded fallback.

### B6-2 — B1 reload/restart durability

- In the approved test origin, create one M4 encrypted-outbox record with a unique stable test ID and a non-sensitive sentinel.
- Capture only the redacted record summary: stable ID, state, schema/key generation, encrypted flag, ciphertext/AAD presence, digest and absence of a plaintext field. Do not export keys or plaintext.
- Reload the Safari page. Close the tab and relaunch Safari. For PWA coverage, force-close only the test PWA and relaunch it.
- Read the stable record after each restart and capture the result and UTC timestamps.
- **Pass:** the record is recovered in the declared ready state, the encrypted raw shape remains present, no plaintext/localStorage/sessionStorage fallback is observed, and the key generation remains bound to the same authorized M2 key. A Safari/PWA result is scoped to the exact device/build/origin manifest.

### B6-3 — B2 private browsing honesty

- Use a separate Safari Private Browsing session and the same approved test origin with a new unique test ID.
- Attempt one outbox write. Inspect diagnostics for local/session storage keys and ordinary persistence fallback.
- Close all private tabs, create a new private session and attempt to read the test ID.
- **Pass only after owner policy:** the observed result is compared with the completed B2 owner decision. For the recommended policy, private mode is ephemeral-only/unsupported for durable outbox use, no plaintext or ordinary-storage fallback is used, and the user-visible result honestly communicates non-durability. The private observation alone does not close B2.

### B6-4 — B3 native quota behavior, if specifically authorized

- Do not fill a personal device by default. Run only with written owner authorization, a controlled test account and a stop threshold that protects unrelated device data.
- Capture `navigator.storage.estimate()` before and after each bounded write batch, the browser error, the encrypted-outbox result and the raw record summary.
- **Pass:** browser-native quota failure is observed at the write boundary, the encrypted outbox fails closed, no plaintext or ordinary persistence fallback exists and no false durable success is reported. If safe native pressure cannot be generated or observed, record `BLOCKED`, not PASS.

### B6-5 — B4 eviction attribution, if specifically authorized

- Do not use Safari settings “Clear History and Website Data,” “Remove Website Data,” PWA removal, profile deletion or a manual origin clear as a B4 trigger.
- A real iOS/browser eviction test requires a platform-supported diagnostic and owner-approved trigger. Capture the trigger, device console/Web Inspector output, before/under/after storage observations, the stable record result and hashes.
- **Pass:** the platform diagnostic attributes origin data removal to browser/OS eviction, the fresh session reports the committed record missing, and no manual/API clearing or plaintext fallback occurred. A record missing without attribution is `BLOCKED`.

### B6-6 — B5 interruption/recovery, if specifically authorized

- Use only an authorized test-only interruption boundary that does not alter production behavior, or a documented operator action with captured timing. Do not claim OS-kill equivalence from a normal page close.
- Capture the pre-interruption encrypted persistence boundary, the interruption event, a fresh launch and the post-event read.
- **Pass:** the declared interruption boundary is documented and the fresh launch either recovers the committed encrypted record or reports the specified fail-closed state without plaintext. The result must state whether it is a harness interruption, user close, browser termination or OS kill; do not generalize between them.

### B6-7 — Offline/reconnection and local-only lifecycle boundary

- Create or recover the redacted encrypted record while the device is online, then enable Airplane Mode or use the owner-approved isolated offline network. Capture the device state, origin, service-worker/PWA mode and local record result.
- Reload or relaunch Safari/PWA while offline, read the stable record, and record any visible network error without exporting payloads or keys. The M4 runtime must not claim remote delivery, receipt, enrollment or synchronization.
- Restore connectivity and relaunch once. Capture that the record remains local and that no M5/M6 transport behavior is being inferred from the reconnect.
- **Pass:** local encrypted persistence and fail-closed/no-transport behavior are observed across the declared offline/reconnection boundary, with no remote-delivery claim. Missing device/network observations are `BLOCKED`; M5/M6 synchronization remains outside M4 acceptance.

## 5. Capture checklist

For each device and run, retain the following redacted files where permitted by the authorization:

- `device-about-<slot>.png` — model/iOS/build evidence;
- `safari-pwa-origin-<slot>.png` — Safari/PWA mode and approved origin;
- `b6-manifest-<slot>.json` — complete manifest;
- `b6-observations-<slot>.json` — case results, timestamps, redacted diagnostics and storage estimates;
- `b6-console-<slot>.txt` — Web Inspector/device console output with secrets and personal data removed;
- `b6-record-summaries-<slot>.json` — encrypted metadata summaries only;
- `b6-baseline-<slot>.txt` — pre/post repository/build identity and the exact recorded test baseline reference;
- `b6-operator-notes-<slot>.md` — actions, deviations, cleanup and disposition; and
- `SHA256SUMS` — hashes for every retained file, including the manifest after it is complete.

Screenshots or logs containing credentials, private user data, raw keys or decrypted production payloads must be rejected and replaced with redacted captures. A hash proves artifact integrity, not truth of an unverified capture; the operator identity, authorization and manifest are also required.

## 6. Overall B6 pass conditions

B6 can be marked **PASS** only when all of the following are true:

1. At least the owner-required named physical device set has a complete manifest; if both slots are required, both are run or the owner records an explicit scope decision.
2. The exact iOS/Safari/WebKit/PWA build, origin, source/build identity, operator and authorization are recorded.
3. The required cases for the selected scope have raw redacted observations and SHA-256 hashes.
4. The result is reproducible on a second run on the same named device or on the second required named device, as the owner acceptance rule specifies.
5. No device emulation, fake IndexedDB, Node-only Web Crypto, manual storage clearing or unrecorded fallback is used.
6. The source/build commit is unchanged during the run, and the 167-test baseline is not weakened. The latest full-suite result is referenced exactly rather than silently rerun or relabeled.
7. The operator signs the manifest, and an acceptance owner reviews the hashes and disposition.

Any missing device/build field, absent hash, unexplained deviation, unavailable diagnostic, manual clearing action or unapproved source change is **BLOCKED** or **FAIL** according to the owner rule; it is never an implicit PASS.

## 7. Current result and handoff

No named physical iPhone, iOS/Safari build manifest, capture set or hash set is present in this repository. The local inventory has no physical iPhone, `xcrun`, `ios-deploy` or iOS simulator. The external operator handoff and follow-up request are open in [GitHub issue #2](https://github.com/jamesrudh-arch/AETHER/issues/2). The exact next action is for the physical-device acceptance owner to assign the two named devices and operator, approve the origin/capture boundary, execute this procedure and return the signed hashed package. Until then B6 remains **BLOCKED**, and M4 remains **NOT ACCEPTED**.
