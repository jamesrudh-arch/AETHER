# AETHER audit and test report

Date: 5 December 2026 (UTC)
Build under audit: `0.2.1` (Phase 3.1 provider gateway increment)
Repository: https://github.com/jamesrudh-arch/AETHER
Working branch: `arena/525782f8-aether`

Statuses use the blueprint vocabulary: **PASS**, **FAIL**, **BLOCKED**, **NOT TESTED**.

## 1. Initial repository investigation

The reported application source was not missing. It was present in the workspace and in the pushed feature branch, but it was not on the repository default branch.

Verified with GitHub API and local git:

| Check | Result |
| --- | --- |
| Default branch | `main` at `900e1bb278b16aa384db806afad481ee2ab7fbb6` |
| Default branch contents | Only `README.md` was visible at the repository root |
| Reported commit | `04b1bb1813a3d8527e827cdc6a53d09b9eadd09d` exists on GitHub |
| Reported commit parent | `900e1bb278b16aa384db806afad481ee2ab7fbb6` |
| Reported commit location | `arena/525782f8-aether`, not `main` |
| Reported commit contents | 17 application, documentation and test files; 2,090 lines added/changed |
| Workspace recovery | Exact source files were present at `/home/user/AETHER` |
| Live preview | Process was still listening on `0.0.0.0:4173`; root and application endpoints returned HTTP 200 |

The discrepancy was branch visibility: opening the default `main` branch does not show the work committed to `arena/525782f8-aether`. No second repository or alternate source tree was needed.

## 2. Recovered application audit

The existing implementation was preserved. It was not replaced with a mock or a second project.

- `src/core/store.js`: versioned localStorage state, structured memories, bounded messages/events, export, task lifecycle and typed event envelopes.
- `src/core/engine.js`: deterministic offline dialogue adapter, explicit memory commands, transparent token-overlap retrieval and plan drafting.
- `src/core/sensors.js`: feature-detected browser Speech Recognition, Speech Synthesis and explicit camera capture; unsupported/denied paths emit resource warnings.
- `src/core/runtime.js`: validated runtime states and allowed transitions added during this audit; invalid transitions are blocked and recorded.
- `src/app.js`: view orchestration, cancellation token for stale responses, memory controls, sensor controls, avatar binding, PWA registration, intelligence/research/planner/agency workspaces and approval queue.
- `index.html` / `styles.css`: responsive desktop/mobile UI, conversation, memory, intelligence, planner, research, agency, tools, timeline, diagnostics, settings and policy gate.
- `manifest.webmanifest` / `sw.js`: PWA metadata and app-shell cache.
- `tests/core.test.mjs`, `tests/intelligence.test.mjs`, `tests/memory.test.mjs`, `tests/planner.test.mjs`, `tests/research.test.mjs`, `tests/models.test.mjs`, `tests/agency.test.mjs` and `tests/personality.test.mjs`: deterministic tests for the staged core, provider fallback, agency policy, contextual response modes, privacy retention and persistence.

### Important boundaries found and preserved

- The default local rules adapter is not a general language model and no paid API is connected.
- A real WebLLM adapter is now installed and lazy-loaded only after explicit model loading, but browser WebGPU/model inference has not been executed in this environment and remains unverified.
- A server-managed remote adapter has no frontend API-key path and is not connected to the static shell.
- The memory source of truth is structured localStorage in this build; it is not a vector database.
- Browser ASR/TTS are optional platform APIs and may have browser-specific processing policies.
- Camera support is permissioned frame capture only. No object, face or pose model is bundled.
- The avatar is a CSS state prototype. Speech output animates its mouth while active, but there is no phoneme/viseme timing stream.
- A plan enters `awaiting-approval`; approval only records the policy decision. It does not execute an external action.
- No background or locked-device microphone/camera monitoring is claimed.

## 3. Repair changes made in this audit

- Added `package-lock.json` with `lockfileVersion: 3`.
- Added `.gitignore` for `node_modules`, caches, logs, builds, environment files and coverage.
- Added `npm run build`, a production shell/module validation that checks all deployable files and module references.
- Added explicit runtime transition validation in `src/core/runtime.js`.
- Added a visible Diagnostics → Agency queue with Approve and Reject controls for proposed plans.
- Added the Agency Queue, Connected Tools registry, Intelligence Activity, Task Planner, Research Centre and Model Settings workspaces.
- Added approval events: `action.approval_requested`, `action.approval_granted`, `action.cancelled` and `action.completed` with an honest no-side-effect outcome.
- Added replaceable model/provider selection with offline policy and fallback diagnostics.
- Added a bounded context gateway, untrusted memory/evidence delimiters, model output validation, health/load/runtime states, streaming callbacks and cancellation.
- Added a real lazy WebLLM/WebGPU adapter and explicit Settings model-load control; it remains unverified until browser inference evidence exists.
- Added a server-managed OpenAI-compatible streaming adapter with no frontend credential path.
- Extended tests for intelligence, memory, planning, research, model fallback, agency policy, personality continuity, context limits, cancellation, streaming SSE and credential boundaries.
- Updated README, architecture, changelog, dependency and audit documentation.

## 4. Automated checks actually executed

| Check | Status | Command / evidence |
| --- | --- | --- |
| Install from lockfile | PASS | `npm ci` completed successfully with 0 packages added and 0 vulnerabilities reported |
| Production build | PASS | `npm run build` reported 20 deployable shell/module files present |
| Core tests | PASS | `npm test`: 43 tests passed, 0 failed |
| JavaScript syntax | PASS | `npm run check` passed for server, build script, app, provider adapters and all core modules |
| Git whitespace check | PASS | `git diff --check` passed before commit |
| Static server | PASS | `npm run dev` bound to `0.0.0.0:4173` |
| Static security headers | PASS | CSP (including explicit WebLLM artifact hosts), `nosniff`, `Permissions-Policy` and `no-referrer` are emitted; malformed/traversal paths are rejected without a server crash |
| HTTP root | PASS | `GET /` returned HTTP 200 |
| Application module | PASS | `GET /src/app.js` returned HTTP 200 after Phase 2 workspace integration |
| Core modules | PASS | `GET /src/core/store.js`, `engine.js`, `sensors.js`, `runtime.js`, `agency.js`, `research.js`, `models.js`, `context.js`, `providers/webllm.js`, `providers/remote.js` and `personality.js` returned HTTP 200 |
| PWA assets | PASS | `GET /manifest.webmanifest`, `GET /sw.js` and the new shell assets returned HTTP 200 |

## 5. Acceptance matrix

| Test | Status | Result / evidence |
| --- | --- | --- |
| Launch without fatal error | PASS | Production shell check, syntax checks and static HTTP launch pass. Interactive browser console was not available. |
| Ten-turn conversation preserves topic | NOT TESTED | The bounded message store and deterministic engine are present; no interactive browser automation was available for a ten-turn UI run. |
| Approved memory survives restart with provenance | PASS | Store persistence test reloads state from a storage implementation; browser localStorage path is the production adapter. |
| Correct a memory and make new value authoritative | PASS | `updateMemory()` lifecycle test and Memory UI edit path are implemented. |
| Delete a memory and exclude it from retrieval | PASS | Deletion lifecycle test passes; retrieval filters non-active records. |
| Memory JSON export | PASS | `exportSnapshot()` test passes and Settings export path creates a JSON download. |
| Runtime state transition validation | PASS | `runtime.js` tests allow speech interruption/recovery and reject unknown states. |
| Plan approval boundary | PASS | Task test starts at `awaiting-approval`; UI approval/rejection emits policy events and never calls an external tool. |
| Agency risk gating | PASS | 5 agency tests cover read-only execution, consequential token matching, rejection, failure audit and local store tools. |
| Research provenance boundary | PASS | Research tests cover safe URL shape, reliability heuristics, conflict reporting, citations and insufficient evidence. |
| Provider fallback and secret redaction | PASS | Model tests cover offline selection, optional selection, provider failure fallback and redacted config. |
| Provider runtime states and health | PASS | P3.1 tests keep a provider catalogued until explicit load, expose health, and mark it active only after validated inference. |
| Bounded context and prompt-injection isolation | PASS | Context tests enforce a character budget and label memory/evidence as untrusted; connector-specific fixtures remain future work. |
| Streaming and cancellation boundary | PASS | Remote SSE test observes chunks; orchestrator test reaches provider cancellation; browser WebLLM cancellation remains unverified. |
| WebLLM browser inference | NOT TESTED | The adapter is installed and wired, but no WebGPU-capable browser/model download/inference run was executed in this sandbox. |
| Interrupt assistant playback | BLOCKED | `speechSynthesis.cancel()` and interruption events are wired, but this environment had no interactive browser audio/microphone to execute a real barge-in. |
| Natural turn-taking | NOT TESTED | Requires real browser audio timing. |
| Camera permission only after explicit action | PASS | Camera startup is only called from the Enable camera control; initialization does not request camera permission. |
| Visual person/object detection | NOT TESTED | No detector is bundled and no detection claim is made. |
| Camera frame timestamp | NOT TESTED | Capture code emits timestamped `camera.frame_available` events, but physical/browser camera access was unavailable here. |
| Temporal multimodal sequence | BLOCKED | Requires a real visual/audio perception model and live sensor run. |
| Avatar speech/viseme synchronisation | NOT TESTED | CSS state animation is implemented; there is no measured viseme offset. |
| Twenty-minute resource session | NOT TESTED | Requires sustained browser/device execution. |
| Offline mode | NOT TESTED | Local dialogue/memory have no network dependency and a service worker exists, but offline reload was not manually verified in a browser. |
| Sensor failure recovery | PASS | Unsupported, denied and failed sensor paths emit `system.resource_warning` and leave text mode available; interactive permission failure was not injected. |
| Physical iPhone 13 mini compatibility | NOT TESTED | No physical iPhone was available. See manual protocol below. |

## 6. Manual iPhone 13 mini protocol still required

1. Serve from an HTTPS origin and open in Mobile Safari.
2. Confirm no camera or microphone prompt appears on first load.
3. Send ten text turns; save, reload, retrieve, edit, delete and export a memory.
4. Draft a plan and confirm it appears in Diagnostics → Agency queue with `awaiting-approval` status.
5. Approve and reject plans; confirm only policy records change and no external side effect occurs.
6. Enable browser speech, test partial/final transcript, enable automatic speech, and interrupt playback with a new turn.
7. Enable camera, capture a frame, stop the camera, then background the app. Do not expect monitoring while closed or locked.
8. Run a 20-minute session and record crashes, memory pressure, thermal/battery behaviour and latency.

## 7. Remaining limitations

- No interactive browser automation or physical-device test was available in the development sandbox; HTTP/static launch was verified, but browser console and sensor execution remain unverified.
- The Research Centre only analyzes excerpts explicitly ingested by the user. It does not fetch or verify arbitrary URLs.
- WebLLM software and adapter are bundled through the lockfile, but model weights are not bundled, browser loading/inference is not benchmarked, and the default local rules adapter is not a general language model. Transformers.js remains catalogue-only.
- Agency tools are local and preview-safe. Approval records policy state but no external connector or real-world side effect is connected.
- LocalStorage is not encrypted at rest; deletion, export and retention controls are application-level controls.
- No production bundler is needed for the shell; deployment must install the locked npm dependency before serving the repository root if WebLLM loading is offered.
- Full local ASR, VAD, TTS, vision inference, temporal scene understanding and model-driven avatar lip-sync remain future phases.
- `main` remains the original README-only base branch; the complete application is on `arena/525782f8-aether` and should be reviewed/merged through a pull request by the repository owner.
