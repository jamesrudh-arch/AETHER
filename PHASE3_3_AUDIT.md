# AETHER Phase 3.3 audit

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Audited commit before Phase 3.3 changes: `d372c2aca635d0aff93f22404e66038ebe40e56a`
Pull request: #1 (open)

## Purpose

This is the Phase 3.3 starting-state audit. It records what the repository actually implements and what this environment can actually execute before any Phase 3.3 feature changes. It deliberately separates automated Node evidence, browser evidence, real-provider evidence and physical-device evidence.

## Baseline verification before Phase 3.3 changes

The branch was clean and local `HEAD` matched `origin/arena/525782f8-aether` at the audited commit. Node and npm reported `v22.22.3` and `10.9.8`. No Chromium, Chrome, Firefox, Playwright executable or iOS simulator was available in the sandbox.

```text
npm ci                 PASS · 12 packages · 0 vulnerabilities
npm test               PASS · 58 passed · 0 failed
npm run check          PASS
npm run build          PASS · 21 deployable shell files
git diff --check       PASS
```

## Current implementation audit

| Area | Repository implementation at baseline | Evidence status before Phase 3.3 |
| --- | --- | --- |
| Phase 1 shell/PWA | Vanilla responsive shell, manifest, service worker, static Node server, mobile CSS | Static files and build check pass; no browser/PWA install run |
| Runtime state | `IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `INTERRUPTED`, `REACTING`, `ERROR`, `DISCONNECTED` transitions | Node transition tests pass; browser state choreography not executed |
| Local dialogue | Deterministic `LocalDialogueEngine` with explicit memory/plan/status intents, claims and uncertainty labels | Node tests pass; not a general language model and no real generative inference |
| Memory | Structured records, lexical relevance scoring, retention, provenance/evidence class, correction, conflicts, duplicate detection and deletion | Node tests pass; real browser restart/retrieval not executed |
| Conversation continuity | Recent-turn context, topic signals, bounded summaries and bounded context assembly | Node tests pass; no long browser session or user study |
| Untrusted context | Memories, summaries and evidence are delimited as untrusted; provider output is validated and reviewed | Node boundary tests pass |
| IndexedDB persistence | `aether-local-runtime-v2`, `snapshots/current`, checksummed envelopes, legacy localStorage migration, serialized writes and visible fallback diagnostics | `fake-indexeddb` migration/corruption/race tests pass; no real browser reload/quota/private-mode run |
| Backup/restore | Checksummed `aether-backup` v1 JSON export/import with size, mirror, collection and migration checks | Node tests pass; no browser file-picker/download run |
| Provider lifecycle | Providers begin `catalogued`; explicit load reaches `loaded / unverified`; successful validated inference reaches `active` | Orchestrator tests pass; no real provider has reached active in this environment |
| WebLLM | Locked `@mlc-ai/web-llm@0.2.89`, model catalogue discovery, WebGPU probe, explicit load, streaming, interruption and resource observations | Node imports catalogue and honestly reports no browser/WebGPU; no model download/load/inference |
| Remote provider | Same-origin `/api/inference` adapter, server-only credentials, HTTPS upstream requirement, validation, limits, timeout, rate limit, disconnect cancellation and SSE proxy | Unconfigured health/validation/503 and adapter SSE boundaries pass; no real upstream configured or called |
| Security | CSP, Permissions Policy, `nosniff`, no-referrer, traversal rejection, server request limits, credential boundary and untrusted framing | Static/server/unit tests pass; no deployment penetration or browser security audit |
| Browser voice | `SensorController` detects browser Speech Recognition/Speech Synthesis, selects voices, speaks, cancels speech and emits state/events | Code exists; no browser speech recognition, voice playback, offline behavior or vendor-processing run |
| Camera/perception | Explicit camera permission, live preview, capture-to-canvas and capture-only event; no vision model or image analysis implementation | Camera code not executed; visual understanding is not implemented or claimed |
| Diagnostics | Storage backend/integrity, provider lifecycle, startup/hydration/model-load/inference measurements, sensor support and capability labels | UI code/build reviewed; no browser rendering or device measurement |

## Baseline evidence classification

### Automated evidence

- 58 Node tests pass across agency, core store, intelligence, memory, models, persistence, personality, planner, provider boundaries, research and server boundaries.
- `fake-indexeddb` verifies migration, checksummed snapshot corruption detection, write/hydration race merging, restart continuity and memory fallback.
- WebLLM catalogue metadata loads from the installed package; the Node probe returns unavailable because there is no browser runtime/WebGPU.
- Server tests exercise safe health output, request validation, unconfigured response, traversal rejection and security headers.

### Not available before Phase 3.3

- No browser automation executable, WebGPU browser, iOS simulator or physical iPhone.
- No server-side endpoint, API key or model configuration was supplied in the environment.
- No real model weights were downloaded or executed.
- No real remote inference, authentication, SSE upstream stream, timeout, outage or rate-limit run was performed.
- No browser IndexedDB reload, private browsing, quota exhaustion or interrupted write was performed.
- No real microphone, speech recognition, speech synthesis, camera permission, image analysis or visual question-answering run was performed.
- No Safari/iPhone/PWA install, orientation, background/foreground, offline reload, battery, thermal or long-session run was performed.

## Starting decision

Phase 3.3 must not report real inference, real speech, real visual understanding or iPhone/Safari acceptance until direct evidence is available. Work may improve the integration seams, diagnostics, natural state feedback and modular capability boundaries, but unavailable hardware/services must remain explicitly unavailable rather than being replaced by mocks or optimistic labels.

## Phase 3.3 implementation update

The following integration work was added after the baseline audit:

1. `src/core/context.js` now exposes model-window-aware budgets and a `buildProviderContext` boundary. A remote provider receives only the current turn by default. A second explicit `sharePrivateContext` setting is required before bounded conversation/memory/evidence context can be sent; selected network memory records omit identifiers, session, provenance, retention and access fields. All retrieved records remain delimited as untrusted.
2. `src/core/personality.js` and `src/core/engine.js` now report prior-turn, overlap, follow-up and topic-shift signals without treating the current user turn as its own prior context. The UI preserves a topic across follow-ups.
3. `src/core/voice.js` and `src/core/sensors.js` add rate normalization, voice refresh cleanup, queued speech cancellation, recognition no-match/error status and explicit browser/vendor/offline uncertainty. This remains a browser API integration seam, not offline speech evidence.
4. `src/core/vision.js` adds bounded image validation, in-memory staging and a real analyzer interface. The UI exposes selected-image/camera-capture staging and an honest `unavailable` path when no analyzer is registered. No visual understanding is claimed.
5. `src/core/runtime.js` adds `OBSERVING`, `PROCESSING` and `UNAVAILABLE` states. Diagnostics and the capability register distinguish sensor availability, capture-only operation, processing and unsupported analysis.
6. `src/app.js` adds a separate remote-context consent control, privacy telemetry, model-context metadata, bounded resource samples (including session age, visibility and viewport observations) and explicit vision controls. `state.metrics.resourceSamples` remains observational and bounded.
7. Documentation in README, ARCHITECTURE and TEST_REPORT now records the privacy consent boundary, evidence categories and remaining NOT TESTED acceptance items.

## Phase 3.3 automated result

- `npm test`: **66 passed, 0 failed**.
- `npm run check`: **PASS**.
- `npm run build`: **PASS**, 23 deployable shell/module files.
- `git diff --check`: **PASS**.

New unit/boundary coverage is in `tests/phase33.test.mjs`. It covers model-window budgeting, current-turn preservation, remote context exclusion and field stripping, continuity classification, runtime states, browser speech honesty, image validation/staging/unavailable analysis, non-browser sensor capability reporting and migrated privacy defaults.

## Evidence still unavailable

The implementation changes do not change the baseline limitations. There is still no browser executable, WebGPU runtime, iOS simulator, physical iPhone, remote upstream endpoint, API key/model configuration or browser permission environment in this sandbox. Consequently:

- WebLLM download/load/inference/stream interruption and browser resource pressure are **NOT TESTED**.
- Server-managed remote authentication/upstream inference/SSE/timeout/outage/rate-limit behavior with a real provider is **NOT TESTED**.
- Speech recognition, speech playback, barge-in timing, camera permission/capture, image analyzer output and offline speech behavior are **NOT TESTED**.
- IndexedDB page reload, PWA install/offline reload, quota/private mode, Safari layout and background/foreground lifecycle are **NOT TESTED**.
- iPhone 13 mini and iPhone 16 compatibility, battery/thermal behavior and sustained long-session behavior are **NOT TESTED**.

The correct release classification remains: **implementation audited; automated boundaries PASS; critical runtime/provider/browser/device acceptance NOT TESTED**. Do not promote any optional provider, speech path or vision path to `ACTIVE`/understood without direct evidence.

## Phase 3.3 security and permission review

- Camera and microphone remain user-gesture initiated. The server's Permissions-Policy remains `camera=(self), microphone=(self)`; no load-time permission request was introduced.
- Browser speech is explicitly described as browser/vendor-managed or unverified; no offline recognition/synthesis claim was added. Recognition errors distinguish denied, recoverable and failed states.
- Image staging accepts only JPEG/PNG/WebP/GIF up to 8 MB, keeps the Blob in the in-memory controller and records metadata/events rather than image bytes in the durable store. No image analyzer is registered.
- Remote context sharing is a separate persisted opt-in from network policy. Without both, the app builds a current-turn-only request; with both, selected context is capped and reduced before untrusted framing. No frontend credential path was added.
- Existing CSP, same-origin gateway, server request limits, credential redaction, traversal rejection, output validation and untrusted retrieved-data delimiters remain in force.

This is a code/configuration review only. Deployment penetration testing, browser permission UI, storage quota/private-mode behavior and device security behavior remain **NOT TESTED**.
