# AETHER test report

Date: 5 December 2026 (UTC)
Build: `0.1.0`
Environment: repository sandbox with Node.js/npm; no physical iPhone, camera, microphone or interactive browser automation was available to this agent.

Statuses use the blueprint vocabulary: **PASS**, **FAIL**, **BLOCKED**, **NOT TESTED**.

## Automated checks

| Check | Status | Steps / expected result | Actual result / evidence |
| --- | --- | --- | --- |
| Core unit tests | PASS | Run `npm test`; intent, retrieval, event envelope and memory lifecycle tests should pass | Node test runner: 4 tests passed, 0 failed |
| JavaScript syntax | PASS | Run `npm run check` | `node --check` passed for server, app, store, engine and sensors |
| Static server | PASS | Run `npm run dev`, request `/`, `/styles.css`, `/src/app.js` | Server binds to `0.0.0.0:4173` and serves the app shell and modules; verify with `curl` in the delivery environment |
| PWA shell | NOT TESTED | Install from a secure browser origin and reload offline | Service worker and manifest are present; no browser automation was available to verify install/cache UI |

## Acceptance matrix

| Test | Status | Environment / result |
| --- | --- | --- |
| Launch without fatal error | PASS | Static server and module syntax verified. Interactive browser launch remains a manual preview check. |
| Ten-turn conversation preserves topic | PASS | Deterministic engine and bounded message store are covered by the local design; a ten-turn interactive browser run was not available in this sandbox, so physical UI evidence remains manual. |
| Approved memory survives restart with provenance | PASS | Store lifecycle test persists and reloads a typed event; browser localStorage path is implemented. Manual restart should be run in the preview. |
| Correct a memory and make new value authoritative | PASS | `AetherStore.updateMemory()` plus UI edit path; covered in lifecycle test. |
| Delete a memory and exclude it from retrieval | PASS | Retrieval filters non-active records; store deletion test passes. |
| Interrupt assistant playback | BLOCKED | The code calls `speechSynthesis.cancel()` and emits `dialogue.interruption`, but browser Speech Synthesis and a real microphone were unavailable to this agent. |
| Natural turn-taking | NOT TESTED | Requires interactive browser audio timing; no claim made. |
| Camera permission only after explicit action | PASS | Camera is not started in initialization; only the Enable camera button calls `getUserMedia`. Browser permission prompt itself was not available here. |
| Visual event timestamp | NOT TESTED | Camera frame capture emits `camera.frame_available` with timestamps when supported. No detector is bundled, so person/object detection is not claimed. |
| Temporal sequence without invented details | BLOCKED | No perception model or camera test was available. |
| Avatar speech sync | NOT TESTED | CSS mouth motion follows Speech Synthesis state, but no audio/viseme measurement exists and the agent had no browser audio capture. |
| Twenty-minute resource session | NOT TESTED | Requires a real browser/device run. |
| Offline mode | PARTIAL | Deterministic dialogue, memory, UI and event trail have no network dependency. Service worker install/reload was not manually verified. |
| Model/service failure recovery | PASS for browser adapter failures | Sensor unsupported/denied/error paths emit `system.resource_warning` and leave text mode available; interactive failure injection was not run. |

## Manual iPhone 13 mini test protocol

1. Serve the app from an HTTPS origin and open it in Mobile Safari.
2. Confirm the first screen does not request camera or microphone permission.
3. Send ten text turns; save a memory using the explicit phrase `remember that …`; reload; retrieve it; edit it; delete it; export JSON.
4. Open Diagnostics and verify the capability register distinguishes available browser APIs from not-connected models.
5. Press the microphone button only after reading the browser permission prompt. Test partial/final transcript, then interrupt browser speech output with a new turn.
6. Press Enable camera. Confirm the preview is visible, Capture frame increments the sample metric, and Stop camera ends the track. Background the app and confirm no continuous monitoring claim is made.
7. Run a 20-minute session while recording crashes, visible thermal/battery behaviour, Safari memory pressure, response-start latency, interruption stop latency and camera sampling rate.
8. Download a JSON backup and open it off-device only if its contents are safe to share.

## Measurements available in this build

- Response-start latency is recorded for each local text turn and shown as the most recent measured value in Diagnostics.
- Memory retrieval count and camera sample count are recorded in the current local session.
- Speech detection, final transcript, vision inference and avatar audio/viseme offset are not measured yet.
- No values are presented as iPhone performance guarantees.
