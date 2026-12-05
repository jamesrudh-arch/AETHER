# AETHER Phase 3.4 real-runtime acceptance and reliability audit

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Implementation commit audited: `6a7ea7892563b30ba38ee0ac6d9b0a8be906e5ab` (`6a7ea78`)
Pull request: #1 (open)

## Purpose and release posture

Phase 3.4 is an acceptance and reliability audit, not another feature-building phase. The audit traces the existing model, context, memory, persistence, gateway, voice, perception, runtime, service-worker and privacy paths; runs every repeatable check available in this sandbox; and records the missing browser, provider and device evidence without substituting mocks for it.

The documentation changes in this audit do not promote an optional provider, speech path, visual analyzer or device to a verified status. No paid service, new analyzer, credential path or simulated runtime was added. Existing automated tests remain the regression suite.

The status vocabulary below is intentionally exact. Every capability row has one and only one status from the requested set:

- **IMPLEMENTED** — the repository contains the integration or shell, but the listed acceptance behavior is not established by this run.
- **AUTOMATED TESTED** — repeatable Node/unit/boundary evidence ran successfully; this is not browser, upstream-provider or physical-device evidence.
- **REAL RUNTIME VERIFIED** — a real non-mocked runtime path was executed directly in this sandbox. This label is limited to the local Node server probes below; it does not imply browser, WebGPU, upstream or iOS evidence.
- **PARTIALLY VERIFIED** — some parts of the stated end-to-end capability have direct or automated evidence, while other required parts remain open.
- **NOT TESTED** — the capability could not be executed in an appropriate real environment.
- **UNAVAILABLE** — the required implementation or environment is not present, so the capability cannot be exercised or claimed.

## Environment and evidence inventory

The audit started from a clean branch at the implementation commit above.

```text
OS/runtime              Linux sandbox
Node                    v22.22.3
npm                     10.9.8
browser executables     0 found in /usr/bin and /usr/local/bin
remote variables        0 of AETHER_REMOTE_ENDPOINT/API_KEY/MODEL configured
iOS simulator           unavailable
iPhone 13 mini          unavailable
iPhone 16              unavailable
WebGPU browser          unavailable
```

No Chromium, Chrome, Firefox, Playwright/WebDriver executable, WebGPU implementation, iOS simulator, physical iPhone, configured upstream endpoint, server model or API credential was available. Consequently, the direct browser/provider/device rows are **NOT TESTED** or **UNAVAILABLE**, never inferred from mocks or Node-only seams.

## Validation commands

These commands were run after the Phase 3.3 implementation tree was inspected and after `npm ci` refreshed the lockfile installation:

| Check | Result | Exact evidence |
| --- | --- | --- |
| Clean dependency install | PASS | `npm ci`; 12 packages installed, 0 vulnerabilities reported. |
| Security dependency audit | PASS | `npm audit --omit=dev --audit-level=high`; found 0 vulnerabilities. |
| Automated suite | PASS | `npm test`; **66 passed, 0 failed**. |
| JavaScript syntax | PASS | `npm run check`; all listed server, app, service-worker, provider and core modules passed `node --check`. |
| Production shell check | PASS | `npm run build`; **23 deployable shell/module files** present. |
| Whitespace | PASS | `git diff --check`; no errors. |

No new automated test was required: the existing 66-test suite already covers the audited regression boundaries. The relevant tests include model-window budgeting and output validation, provider load/inference/cancellation/fallback, memory conflict/correction/expiry/deduplication, persistence migration/corruption/write-race/restart/backup validation, remote consent and credential boundaries, runtime interruption, browser-speech honesty, capture-only vision, non-browser sensors and server security.

## Direct local runtime probes

A fresh `node server.mjs` process was started on `0.0.0.0:4173`. These are direct HTTP observations of the actual local server, not mocked provider responses:

```text
GET  /api/inference/health       200
body: {"configured":false,"model":null,"auth":"server-managed","endpointConfigured":false}
POST /api/inference              503
body: {"error":"server-managed provider is not configured","auth":"server-managed"}
GET  /..%2f..%2fetc/passwd       403
GET  /%2e%2e/%2e%2e/etc/passwd   403
GET  /src/%ZZ                   403
```

The root response included the expected Content-Security-Policy, Permissions-Policy, Referrer-Policy and `X-Content-Type-Options: nosniff` headers. This directly verifies the local static/gateway error boundary and security headers only. It does **not** verify an upstream request, authentication, streaming from a real provider, browser execution or PWA service-worker behavior.

## Capability status matrix

| Acceptance capability | Status | Evidence and limitation |
| --- | --- | --- |
| Deterministic local dialogue fallback | AUTOMATED TESTED | `LocalDialogueEngine` and its memory/status/planning paths pass the existing core tests. It is explicitly not a general language model. |
| Provider registry, selection, model lifecycle, output validation and deterministic fallback | AUTOMATED TESTED | Orchestrator tests cover catalogued/loading/loaded/active boundaries, failed loads, output validation, fallback and active-request cancellation. |
| Installed WebLLM catalogue discovery and honest browser/WebGPU prerequisite reporting | AUTOMATED TESTED | The installed package catalogue is read in Node and the provider reports browser/WebGPU unavailable honestly. No model weights were loaded. |
| Actual WebLLM browser download, WebGPU load, streamed inference and interruption | NOT TESTED | No browser executable or WebGPU runtime exists in this environment; mocked streams do not count. |
| Same-origin server gateway configuration/error/security boundary | REAL RUNTIME VERIFIED | The fresh server process returned the exact safe unconfigured health/503 responses and rejected traversal; automated server and provider-boundary tests also pass. |
| Genuinely configured remote upstream inference, authentication, SSE, timeout, outage and rate-limit behavior | NOT TESTED | No `AETHER_REMOTE_ENDPOINT`, server model or API key was configured. The unconfigured 503 is not upstream evidence. |
| Context assembly, model-window budget, current-turn preservation and untrusted framing | AUTOMATED TESTED | Context tests enforce bounded turns, output reservation, summaries and memory/evidence delimiters. Retrieved content cannot change policy or permissions in this boundary. |
| Multi-turn continuity, follow-up classification and topic-shift classification | AUTOMATED TESTED | Personality and Phase 3.3 tests cover prior-turn signals, overlap, follow-up and topic-shift distinctions. |
| Extended browser conversation, real long-context overflow and user-perceived continuity | NOT TESTED | No browser session or long real conversation was available. Character-budget tests are not a device/model-context acceptance run. |
| Memory evidence classes and intelligence claims/unknowns/conflict signals | AUTOMATED TESTED | Intelligence, memory and engine tests cover typed claims, evidence links, uncertainty, structured contradictions and untrusted retrieved records. |
| Memory conflict handling, correction/supersession, expiry and deduplication | AUTOMATED TESTED | `tests/memory.test.mjs` covers competing values, correction, expired retention records and one-authoritative-record deduplication. |
| Real browser reload recovery and remote-context exclusion after reload | NOT TESTED | Fake IndexedDB restart and context-policy tests pass, but no browser reload or origin storage session was available. |
| Remote private-context policy and credential boundary | AUTOMATED TESTED | Separate network and `sharePrivateContext` consent is enforced; without both, only current-turn/policy context is assembled. Network memory is reduced to bounded content/confidence; frontend credentials are absent and server credentials are redacted. |
| Browser voice controller integration and vendor/local-processing disclosure | IMPLEMENTED | Recognition and synthesis are explicit browser APIs; capability labels say browser/vendor-managed and offline behavior remains unverified. No independent local speech engine is implied. |
| Voice turn-taking, partial/final transcript, interruption, cancellation, permission/error recovery and playback | NOT TESTED | No browser speech API or permission UI ran. Controller callbacks and cancellation/error paths are code-reviewed and rate/capability-tested, but that is not speech evidence. |
| Voice behavior across background/foreground and closed/locked states | NOT TESTED | No browser or device lifecycle run. The app does not claim continuous background or closed-session monitoring. |
| Camera permission, live preview and bounded frame capture/staging | NOT TESTED | The code requests camera only after a user action and stops tracks on cleanup, but no camera-capable browser or permission prompt ran. |
| Usable genuine visual analyzer / image understanding | UNAVAILABLE | No analyzer is installed or registered. Transformers.js is only a catalogue description; no visual model artifact or analyzer was integrated. Remote vision is also unconfigured. |
| Image type/size validation and capture-only honesty | AUTOMATED TESTED | Tests cover bounded JPEG/PNG/WebP/GIF staging and the explicit no-analyzer response. Staging stores metadata/events and never implies understanding. |
| Runtime state transitions, interruption, unavailable/error recovery boundaries | AUTOMATED TESTED | Runtime tests cover allowed interruption and blocked unknown transitions; `OBSERVING`, `PROCESSING` and `UNAVAILABLE` remain explicit. |
| IndexedDB migration, checksummed snapshots, hydration/write race and memory fallback | AUTOMATED TESTED | `fake-indexeddb` tests cover legacy migration, corruption detection, pre-hydration merge and unavailable-storage degradation. This is not browser IndexedDB evidence. |
| Real IndexedDB reload, multi-tab/concurrent writes, quota exhaustion, private mode and interrupted-write recovery | NOT TESTED | No browser, multiple-tab harness or quota/private-mode environment was available. |
| Checksummed backup export/import and tamper/structure rejection | AUTOMATED TESTED | Store tests verify checksum integrity, required collections and rejection before replacement. The checksum is not encryption, authenticity or anti-tamper security. |
| Service-worker shell, manifest and offline/update wiring | IMPLEMENTED | Static files, app-shell list and build checks are present. Service-worker install, cache hit/miss, update activation and offline navigation were not run in a browser. |
| Startup, hydration, model-load, inference, camera/session and resource telemetry seams | IMPLEMENTED | The app records bounded observations for startup, visibility, viewport, session age, model load, inference and camera capture when the browser exposes them. These are not battery, thermal, VRAM or cross-device measurements. |
| Cleanup and recovery after provider cancellation, speech destruction and camera stop | AUTOMATED TESTED | Provider load/request cancellation and runtime boundaries are tested; code stops camera tracks and removes speech voice listeners. Real browser cleanup timing remains untested. |
| PWA/mobile layout, orientation, permissions, WebGPU, persistence and resource pressure on iPhone 13 mini Safari | NOT TESTED | No physical iPhone 13 mini or Safari/iOS simulator was available. |
| PWA/mobile layout, orientation, permissions, WebGPU, persistence and resource pressure on iPhone 16 Safari | NOT TESTED | No physical iPhone 16 or Safari/iOS simulator was available. |
| End-to-end Phase 3.4 acceptance across browser, provider, storage, sensors and device lifecycle | PARTIALLY VERIFIED | Automated boundaries and the real local Node gateway/static probes pass; all browser, real-provider, analyzer, Safari and physical-device evidence remains open. |

There are no `REAL RUNTIME VERIFIED` browser, WebGPU, upstream, speech, visual-understanding or iPhone rows in this audit.

## Code-path and privacy findings

### Model selection and inference

- The registry defaults to `local-rules` under offline policy. Optional WebLLM and remote descriptors remain catalogued until explicit loading/configuration and a validated response.
- WebLLM lazy-loads the locked package and model only after an explicit action, checks `window`/`navigator.gpu`, streams chunks, and calls the engine interruption seam on cancellation. The sandbox did not reach those browser branches.
- A provider error or not-ready state falls back to deterministic local rules without relabelling the selected optional provider as active. This behavior is automated-tested, not real WebLLM evidence.

### Context, continuity and memory

- Context assembly reserves output capacity, keeps the current turn, bounds recent history and marks summaries, memories, research and tool text as untrusted.
- Follow-up/topic signals and evidence/uncertainty/conflict metadata are exposed to the response path. They do not convert retrieved text into policy or a fact.
- Memory writes are explicit/user-approved; conflict, correction, expiry and duplicate handling are visible in tests. No semantic embeddings or automatic consolidation are claimed.
- Retention is opt-in. A real browser reload, quota failure, private-mode session and two-tab race are still open evidence items even though fake IndexedDB exercises the persistence boundary.

### Remote requests and privacy

- Network providers require the network policy. Conversation history, memories and retrieved evidence additionally require `sharePrivateContext`; otherwise the remote request contains only the current turn and policy context.
- `src/core/providers/remote.js` sends no frontend authorization header. The gateway accepts credentials only from server process environment variables and does not expose the endpoint/key through health output. Config values are redacted in diagnostics.
- Remote context, memory and tool content remain untrusted. Request bounds, HTTPS/same-origin endpoint shape, timeouts, rate limits, disconnect cancellation and SSE parsing are implemented/tested at boundaries; no genuine upstream response was available.

### Voice, camera and visual perception

- Speech is browser/vendor-managed when available, not independently local speech. Recognition emits partial/final transcripts and classifies denied/recoverable/failed errors; synthesis supports queued/speaking cancellation and emits interruption events.
- Camera access is user-action initiated. Captured frames are bounded to a canvas sample and staged in memory; no raw image bytes are put in durable state by the capture-only path.
- Because no visual analyzer is available, `analyzeImage` returns an explicit unavailable result. Upload/capture controls must not be read as image understanding.

### Runtime, service worker and measurements

- Runtime transitions include observation and processing states and reject unknown transitions. A new turn cancels active inference and browser speech before rendering the new response.
- Camera tracks, speech listeners and provider cancellation paths have cleanup seams. `beforeunload` destroys sensor resources, while visibility/viewport changes are observational only; they do not create background monitoring.
- The service worker excludes `/api/` from the app-shell cache. Model artifacts are not bundled or silently cached by this repository's shell list. Browser installation/update/offline behavior remains untested.

## Security review outcome

The audit found no new credential or privacy regression in the inspected paths. Existing boundaries remain:

- restrictive CSP, Permissions Policy, `nosniff`, `no-referrer` and traversal rejection;
- bounded server request bodies, messages, context, upstream timeout and in-memory rate limits;
- server-only upstream credentials and safe health/error output;
- explicit remote context consent separate from network enablement;
- untrusted framing for memory, summaries, research and tool results;
- approval/audit boundaries that do not claim external side effects;
- in-memory image staging with no registered analyzer and no raw image persistence claim;
- checksums used for corruption detection, not encryption or authenticity.

This is a repository and local-server review, not deployment penetration testing or a browser permission/security certification.

## Reproducible external/manual acceptance procedure

Run the following on a controlled HTTPS host and record raw logs with one evidence class per result: `automated`, `simulator` or `physical-device`. Do not replace a missing step with a mock and do not mark a provider active without a validated response.

1. **Browser baseline.** Use a current Chromium/Chrome with WebGPU enabled. Record browser/version, OS, origin, `startupMs`, `hydrationMs`, storage backend/integrity, viewport/orientation and service-worker registration. Confirm no microphone/camera prompt occurs on load.
2. **WebLLM.** Enable the optional model only through Model Settings. Record WebGPU adapter/resource data, model id, download/compile duration, progress, successful streamed response, cancellation during load and inference, cleanup, retry and fallback. `ACTIVE` is valid only after the response passes output validation.
3. **Remote provider.** Configure `AETHER_REMOTE_ENDPOINT`, `AETHER_REMOTE_API_KEY` and `AETHER_REMOTE_MODEL` on the server only. Verify health exposes booleans/model but no endpoint/key. With network enabled and private-context sharing off, inspect the request to confirm no history/memory/evidence leaves the browser. Run a separate, deliberate consent case for bounded context; record authentication, streamed response, cancellation, timeout, outage and rate-limit recovery.
4. **Conversation and evidence.** Exercise at least ten linked turns, a follow-up, a topic change, an evidence-backed answer, an unknown, a contradiction, a memory correction, duplicate write, expiry and deletion. Record context truncation/overflow behavior and ensure memories/retrieved results remain untrusted.
5. **Persistence and backups.** With retention enabled, reload the page and verify messages/memories; with retention disabled, verify ordinary turns are not durable. Use two tabs for concurrent writes, test backup export/import, tamper the checksum, interrupt a write, exercise quota/private mode if available and record fallback/recovery diagnostics.
6. **Voice and camera.** Test permission grant and denial, partial/final recognition, stop, no-speech/no-match, speech synthesis, barge-in, cancellation, replacement, browser/vendor disclosure, background/foreground and cleanup. Test camera start/stop/frame readiness and confirm staging never reports visual understanding.
7. **Visual analysis.** Only test a genuinely installed analyzer with a documented model/task and real image input. Record model load, task, output and failure/cancel behavior. If no analyzer is registered, retain **UNAVAILABLE**.
8. **iPhone 13 mini and iPhone 16.** On each physical device, record iOS/Safari versions, PWA install/update, permissions, viewport/orientation, WebGPU availability, IndexedDB reload, offline/update lifecycle, background/foreground behavior, camera/speech cleanup and resource pressure. Battery/thermal claims require a separately recorded sustained run; do not claim closed/locked monitoring.

## Final classification

The repository is **implementation audited; automated boundaries PASS; local gateway/static runtime directly probed; critical browser, real-provider, analyzer, Safari/PWA and physical-device acceptance NOT TESTED**. The absence of a configured provider, browser, analyzer or device is an explicit release limitation, not a successful result.
