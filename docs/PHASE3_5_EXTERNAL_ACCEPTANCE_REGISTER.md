# AETHER Phase 3.5 external acceptance register

Date: 6 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Controlling matrix: [`PHASE3_5_REQUIREMENT_MATRIX.json`](PHASE3_5_REQUIREMENT_MATRIX.json)
Implementation handoff: [`PHASE4_READINESS.md`](PHASE4_READINESS.md)

## Purpose and evidence rule

This is the actionable register for acceptance that cannot be established by the Debian repository sandbox alone. It is separate from the repository implementation gates and does not convert a procedure, test double, desktop emulation, synthetic media stream, fake permission, or deterministic local response into physical-device or genuine multimodal evidence.

Every completed item must preserve the exact commit, device/OS/browser, origin, provider/model, permission decision, timestamps, request/event IDs, relevant redacted logs, screenshots or recordings where consented, and the result classification. Do not commit credentials, private recordings, raw conversations, unredacted camera frames or model artifacts.

## Current external status

- The repaired genuine desktop WebLLM route passed on push run `47707574234` and its redacted evidence is committed at [`real-webllm-evidence/47707574234/evidence.json`](real-webllm-evidence/47707574234/evidence.json) in evidence commit `e03589f`.
- The matching pull-request browser run `47707578302` passed. A later PR-triggered run `47708548336` is `action_required` with no browser job; at the current skip-CI handoff head, PR #1 is open, its check rollup is empty and GitHub reports merge state `UNKNOWN`; the last non-skip handoff head reported `CLEAN`. Full external acceptance is still not claimed because the physical-device/provider gates remain open.
- The repaired harness waited for durable `task.started`, verified the persisted task state, reloaded, and observed `task.recovery_required`; this closes the repository-solvable harness race without closing external device/provider gates.
- The earlier failed push run `47694875517` remains preserved as defect evidence under [`real-webllm-evidence/47694875517/evidence.json`](real-webllm-evidence/47694875517/evidence.json), and is not reclassified as a model failure.
- No physical iPhone, Mobile Safari, real microphone/camera permission session, visual analyzer, private/quota profile, browser-kill write run, controlled battery/thermal run or configured remote provider is available in this repository environment.

## Register

### EA-01 — Genuine desktop WebLLM lifecycle rerun

**Prerequisites**

- Authorized macOS or Linux desktop with a real Chromium-family browser.
- Non-fallback WebGPU adapter/device with `shader-f16`; SwiftShader is not acceptable for a hardware claim.
- Localhost/HTTPS origin, network access to the selected WebLLM artifacts, sufficient storage/memory/GPU budget, and permission to preserve redacted artifacts.

**Exact test**

Run `.github/workflows/real-webllm.yml` on the repaired commit, or run `scripts/real-webllm-e2e.mjs` with `AETHER_BASE_URL`, `AETHER_BROWSER_EXECUTABLE`, `AETHER_EVIDENCE_PATH` and `AETHER_SCREENSHOT_PATH`. The workflow must exercise controlled artifact failure/retry, eight genuine turns, approval-bound local task execution, pre-inference/active/streaming cancellation, browser reload recovery, unload/reload, and two-tab contention/isolation.

**Expected result**

`evidence.status` is `passed`; the exact target model is `Llama-3.2-1B-Instruct-q4f16_1-MLC`; adapter/device is non-fallback; model load, streamed structured inference, cancellation, retry, durable restart recovery and post-lifecycle inference have direct events with `fallback: false` and `genuine: true` where applicable; the multi-tab result is not `FAIL`.

**Evidence required**

Raw `evidence.json`, final screenshot, host GPU/browser report, uploaded artifact URL, workflow/job URL, exact commit SHA and any expected controlled-failure event. A failed run must be retained with its root cause and not overwritten by a later pass.

### EA-02 — iPhone 13 mini and iPhone 16 Mobile Safari/PWA

**Prerequisites**

- Physical iPhone 13 mini and physical iPhone 16, recorded iOS and Safari/WebKit versions, battery/storage state, and authorized HTTPS deployment of the exact commit.
- Permission to install the PWA and capture only consented screenshots/logs; no production user data.

**Exact test**

For each device separately: install from Safari; verify manifest, standalone launch, service-worker update and safe-area/keyboard layout; run text turns with retention off and on; create/export/correct/delete/reset an approved memory; reload, close/reopen and perform an offline shell reload; inspect provider/fallback state; exercise permission denial and recovery; background, lock, unlock and return; record viewport, touch targets, screen-reader labels and reduced-motion behavior. If WebGPU/model loading is attempted, it must be an explicit user action and must record the same provider/model/event fields as EA-01.

**Expected result**

The shell is usable at the named viewport without clipped controls or unsafe background claims; retention and recovery match the selected policy; denied permissions remain denied until user retry; returning from background does not silently record or speak; unsupported WebGPU/model paths remain explicitly unverified and local fallback remains truthful.

**Evidence required**

Per-device test manifest, iOS/Safari versions, screenshots or screen recording where consented, accessibility observations, exported redacted event log, storage/reload results, offline behavior, model/provider diagnostics if attempted, and a signed result for each device. Do not combine the two device results.

### EA-03 — Real microphone, transcription, speech output and interruption

**Prerequisites**

- Physical target device/browser with a real microphone and visible permission/recording indicators; user consent for any audio capture.
- A real inference route or an explicitly documented local fallback; a supported browser speech-synthesis voice.

**Exact test**

After a user gesture, grant microphone permission and speak a nonce-bearing utterance. Record permission, `audio.started`, partial/final transcript, the selected provider decision and response. Enable speech output, verify audible playback, interrupt mid-sentence, stop recognition, mute/unmute, deny/revoke permission, simulate no-speech/lost-microphone recovery, then perform a second context-correct turn. Repeat background/lock/return on each mobile target.

**Expected result**

The transcript is real and reaches the selected route; speech events identify start/completion/error; interruption stops playback and late output; mute prevents recognition from starting; permission denial/revocation is visible; the second turn preserves context without claiming offline/on-device processing unless directly evidenced.

**Evidence required**

Consent record, browser/device versions, redacted event timeline, transcript/result pair, provider/model/request IDs, audio start/stop/interruption timestamps, screenshots of permission/recording indicators and a short consented recording only when policy permits.

### EA-04 — Real camera capture and genuine visual analysis

**Prerequisites**

- A user-authorized vision-capable provider/model, documented modality, license/retention review and server-side credentials if needed.
- Physical device/browser with camera permission; a consented test scene containing a distinctive marker or document that is not private.

**Exact test**

Grant camera permission after a user action; verify active indicator, preview, front/rear switch and track cleanup. Capture one frame, record its redacted hash/metadata, submit it to the documented vision provider, ask a question whose answer depends on the marker, then ask a follow-up about the same image. Deny/revoke camera permission and verify no capture continues. Do not use the capture-only response as a visual result.

**Expected result**

The response is traceably associated with the captured frame and vision-capable provider, identifies uncertainty where appropriate, answers the marker-dependent question, supports the follow-up, and never implies continuous surveillance. A missing analyzer remains `BLOCKED BY EXTERNAL REQUIREMENT`.

**Evidence required**

Provider/model/task/modality manifest, consent and permission events, frame hash rather than raw private image, request/response IDs, redacted response showing frame grounding, follow-up event, camera lifecycle events and cleanup evidence.

### EA-05 — Private browsing, quota exhaustion and failed cache/storage writes

**Prerequisites**

- Fresh normal and private/incognito profiles, browser DevTools, a documented controlled quota/eviction method, and no deletion of unrelated user data.

**Exact test**

In each profile record IndexedDB/localStorage access, `navigator.storage.estimate()`, `navigator.storage.persisted()` and exact errors. With retention enabled, create approved memory/conversation data, export a backup, reload and verify checksums. In private mode and under a controlled quota limit, force a real write/cache failure, then restore storage and write again.

**Expected result**

The UI and event ledger identify `fallback`, `recovered`, `quota` or `permission-or-private-mode` as appropriate; no failed write is presented as durable success; export remains available; a verified/recovered backend is shown only after a successful repair write.

**Evidence required**

Browser/profile/mode, quota configuration, before/after storage estimates, exact browser error, event/diagnostic export, checksummed envelopes before/after, screenshots and the successful recovery write.

### EA-06 — Browser termination during a persistence write

**Prerequisites**

- Browser profile with retention enabled, a bounded write-heavy test, OS process-control permission and a safe disposable origin/database.

**Exact test**

Start a bounded sequence of approved memories/events and terminate the browser process while a write is pending. This must be a process termination, not reload, tab close or simulated exception. Reopen the origin, inspect the current/previous envelopes and checksums, then perform a repair write. Repeat once with two tabs.

**Expected result**

The reopened state is the last complete verified snapshot or an explicit recovered/fallback state; no partial snapshot is accepted; the repair write persists successfully; the old backup is not reintroduced after repair; each tab retains its own runtime session identity.

**Evidence required**

OS termination command/time, browser profile, write sequence, envelope/checksum inspection, recovery diagnostics, post-repair reload, two-tab session IDs and redacted logs. The deterministic fake-IndexedDB corruption test is not sufficient evidence for this item.

### EA-07 — Sustained battery, thermal and memory-pressure behavior

**Prerequisites**

- Physical target device, reproducible power state, named OS/browser/model, a 20-minute low-resource and normal-mode protocol, and an approved battery/thermal measurement method.

**Exact test**

Record baseline battery/charging/thermal/memory state. Run the normal shell, then a bounded text/model session and camera/speech only when independently authorized. Maintain foreground and background/lock transitions according to the device protocol. Record resource samples at fixed intervals and stop on thermal, crash, battery or permission safety limits.

**Expected result**

No unsupported background execution is claimed; low-resource mode reduces work; crashes, reloads, throttling, thermal warnings and battery drain are recorded; the result is device-specific and does not generalize to other hardware.

**Evidence required**

Timestamped resource/battery/thermal samples, device/OS/browser/model, mode settings, crash/reload log, duration, start/end battery and a signed result. A browser without thermal instrumentation must explicitly report that field unavailable.

### EA-08 — Configured remote inference gateway

**Prerequisites**

- Authorized HTTPS upstream endpoint/model and server-managed credential configured outside the repository; explicit user approval for network use and bounded private-context sharing.
- No credential in frontend code, URL, logs, repository or evidence package.

**Exact test**

Run the same-origin gateway health check, send a nonce-bearing request and a streamed SSE request, exercise timeout/abort/malformed/oversized response paths, then repeat with private-context sharing disabled and enabled. Verify provider identity, request IDs, redacted logs and fallback policy.

**Expected result**

Health reports configuration without secrets; request/stream succeeds only through the server gateway; browser requests contain no authorization header; private context is excluded unless separately consented; timeout/abort/failure remains visible; fallback never masquerades as remote success.

**Evidence required**

Redacted server configuration fingerprint, endpoint/model (not secret), request/response status and timing, SSE chunks or hashes, provider decision events, privacy-policy fields, timeout/abort events, gateway logs with secrets removed and deployment URL.

## Completion rule

Each item remains `NOT TESTED`, `PARTIALLY VERIFIED` or `BLOCKED BY EXTERNAL REQUIREMENT` until its exact prerequisites and evidence exist. External evidence must update only the affected matrix rows; it must not promote neighboring rows by implication. The register is a handoff, not a substitute for execution.
