# AETHER Phase 3.5 external acceptance package

Date: 6 December 2026 (UTC)
Branch: `arena/525782f8-aether`  
Controlling specification: [`AETHER_MASTER_CANON.html`](../AETHER_MASTER_CANON.html)  
Definitive matrix: [`PHASE3_5_REQUIREMENT_MATRIX.json`](PHASE3_5_REQUIREMENT_MATRIX.json)  
Runbook: [`PHASE3_5_ACCEPTANCE_RUNBOOK.md`](PHASE3_5_ACCEPTANCE_RUNBOOK.md)

## Purpose and release boundary

This package is the reproducible handoff for the Phase 3.5 acceptance work that cannot be truthfully completed in the repository's Debian sandbox. It separates:

- deterministic automated evidence;
- genuine desktop browser/WebLLM evidence already preserved in the repository;
- physical-device, browser-mode, permission, provider, analyzer and sustained-resource evidence that must be collected externally.

A procedure, a feature-detection result, a fake speech object, an injected engine, a deterministic local response, a software-only adapter or a desktop emulation is not a passing physical-device or genuine multimodal result. A missing external prerequisite is recorded as `BLOCKED BY EXTERNAL REQUIREMENT` or `NOT TESTED`, never silently converted into success.

The current full-external-acceptance decision remains **PARTIALLY VERIFIED**. Phase 3.5 engineering is complete, but the canon's definition of done still requires real voice, camera/vision, avatar synchronization and both named iPhone targets. Do not claim full acceptance or production readiness from the desktop run. Independent Phase 4 repository work may proceed after this handoff without waiting for hardware, provided it does not weaken or relabel the open external rows.

## Reproduce the repository gates

From the repository root:

```sh
npm ci
npm run requirements
npm run phase35:matrix
npm test
npm run check
npm run build
npm audit --omit=dev --audit-level=high
git diff --check
npm run phase35:package
```

Expected current automated result: `npm test` passes with no failures; `npm run check`, `npm run build`, the dependency audit, the canon hash check and the matrix/package checks pass. The package check validates the 12 required handoff artifacts, 14 referenced evidence paths and 38 mapped source/test paths, including the separate external register and Phase 4 readiness document. The reviewed 408-row matrix currently records `50 VERIFIED`, `222 PARTIALLY VERIFIED`, `34 BLOCKED BY EXTERNAL REQUIREMENT`, `102 NOT TESTED` and `0 FAILED`. These commands do not prove a physical microphone, camera, Safari/iPhone, private-mode quota, battery, thermal or vision-model result.

## Evidence rules

For every row in the matrix, retain:

1. requirement ID and the exact original criterion;
2. repository commit, branch and clean/dirty state;
3. OS, browser/version, device model, iOS version and origin;
4. test command, exit code and timestamp for automated evidence;
5. provider/model ID, execution mode, fallback flag, request ID, timings and resource observations for inference;
6. permission decision, sensor lifecycle events and redacted recordings/logs only when consented;
7. storage backend, quota/usage/persisted state, private-mode status and exact browser error where relevant;
8. a result of `VERIFIED`, `PARTIALLY VERIFIED`, `BLOCKED BY EXTERNAL REQUIREMENT`, `NOT TESTED` or `FAILED`.

Do not commit secrets, API keys, private recordings, raw user conversations, unredacted camera frames or large model artifacts. Store external evidence in an access-controlled location and add only a redacted manifest/reference to this repository.

## Gate A — genuine desktop WebLLM and model lifecycle

### Prerequisites

- Authorized macOS or Linux desktop with a current Chromium-family browser.
- A non-fallback WebGPU adapter and device; SwiftShader must be disabled for a hardware claim.
- HTTPS or localhost origin and network access to the selected WebLLM artifact/config/tokenizer/WASM hosts.
- Enough storage, system memory and GPU budget for `Llama-3.2-1B-Instruct-q4f16_1-MLC`.

### Procedure

1. Run the existing authorized workflow `.github/workflows/real-webllm.yml` or run the harness with `AETHER_BASE_URL`, `AETHER_BROWSER_EXECUTABLE`, `AETHER_EVIDENCE_PATH` and `AETHER_SCREENSHOT_PATH` set.
2. Record the secure-context result, adapter/device creation, fallback-adapter status, adapter limits and `shader-f16` where exposed.
3. Click **Load model** once. Record real model/config/tokenizer/WASM requests, response status, byte counts, cache backend, storage usage, start/end/progress and `cognition.model_loaded`.
4. Send a unique nonce-bearing prompt. Require `provider_id: webllm`, the exact model ID, `execution_mode: browser-webgpu`, `fallback: false`, `genuine: true`, a request ID and validated non-empty output.
5. Repeat with streaming, then cancel once before inference, once during a long generation and once during an approved local task. Confirm stale output is not appended and the runtime remains usable.
6. Block a real artifact/module request or disable the real prerequisite, record the failure category and phase, restore the condition, retry and verify that no fallback was mislabeled as WebLLM.
7. Unload, reload and run a post-lifecycle inference. Record resource cleanup and model state transitions.
8. Run eight consecutive genuine turns and two cooperating tabs. Record distinct runtime session IDs, model contention, merged durable memories and zero unexpected page errors.

The latest qualifying desktop evidence is under `docs/real-webllm-evidence/47707574234/` from repaired push run `47707574234` (committed at `e03589f`). It verifies the exercised desktop route only; the matching PR run `47707578302` passed, while later PR-triggered run `47708548336` is `action_required` with no browser job. At the current skip-CI handoff head, PR #1 remains open, its check rollup is empty and GitHub reports merge state `UNKNOWN`; the last non-skip handoff head reported `CLEAN`.

## Gate B — storage, private mode, quota and browser termination

Run each mode separately and retain the exact browser/OS/mode in evidence:

### Normal profile and reload

1. Enable **Retain conversation history**.
2. Create an approved memory and a conversation turn, export a backup, reload the page and verify the records and checksum.
3. Open two tabs, write distinct approved memories concurrently and verify both records, distinct `session_id` values and no cross-session identity replacement.
4. Disable retention, create another ordinary turn, reload and verify that the ordinary conversation is not durably retained while explicit export still works.

### Private browsing / restricted storage

1. Open the deployment in a fresh private/incognito window. Do not infer private-mode behavior from a normal profile.
2. Record `indexedDB` open, `localStorage` access, `navigator.storage.estimate()`, `navigator.storage.persisted()` and any `SecurityError`, `NotAllowedError` or quota error.
3. Create a memory and flush/reload. The UI must say `fallback`, `recovered` or another explicit non-durable status when durable storage is unavailable; it must never say verified IndexedDB persistence.
4. Confirm no secret or private context is placed in a URL, log or server request.

### Quota and failed writes

1. Use browser DevTools or a controlled profile with a documented storage limit. Record the limit and do not delete unrelated user data.
2. Fill or restrict the origin until a real write produces `QuotaExceededError` or the browser's documented equivalent.
3. Verify the event/diagnostic category is `quota`, the live state remains usable, the fallback backend is visible and the user can export a backup.
4. Restore storage and write again. Verify the status transitions to a verified/recovered backend only after a successful write.

### Browser termination / interrupted persistence

1. With retention enabled, begin a write-heavy but bounded sequence of approved memories or events.
2. Close the tab/browser or terminate the browser process while a write is pending; do not replace this with a page reload. Record the exact action and timestamp.
3. Reopen the same origin and inspect the stored envelope. Expected outcomes are the last complete checksum-verified snapshot or an explicit recovery/fallback status; a partially written or falsely successful snapshot fails the gate.
4. Verify a subsequent write replaces the corrupt/incomplete current record and that the previous committed snapshot is not reintroduced after repair.
5. Repeat once with two tabs and record lock/coordination behavior.

The repository now retains a previous committed snapshot and atomically replaces the current envelope, and automated tests cover corruption repair and concurrent writers. Those tests are not a claim that a physical browser kill has been observed; this gate remains external until directly run.

## Gate C — physical voice and speech

Run on each target browser/device separately. Browser Speech Recognition may send audio to a browser/vendor service; record the actual browser route and do not call it on-device or offline without evidence.

1. Grant microphone permission after the user action. Record the visible recording indicator and `audio.started`.
2. Speak a real utterance. Capture partial and final transcript events and confirm the final transcript reaches the selected real inference provider.
3. Test stop, mute, unmute, no-speech, no-match, denied permission, lost microphone and a second turn after recovery.
4. Enable speech output with a named supported voice and rate. Record `dialogue.speech_started`, audible output and `dialogue.speech_completed` or a documented synthesis error.
5. Interrupt mid-sentence with the microphone or Stop control. Verify audio stops promptly, the active response is cancelled or safely discarded, context is preserved and the next turn is correct.
6. Background the page, lock the phone and return. Verify capture and speech do not continue silently; record the browser's actual behavior.

A Node speech double or synthetic media stream is automated boundary evidence only.

## Gate D — camera and genuine visual understanding

The current repository has explicit camera capture and image staging but **no installed visual analyzer**. Until an authorized provider and a documented image-capable model are added, the expected result is `BLOCKED BY EXTERNAL REQUIREMENT`, not “understood”.

If an authorized analyzer exists in the test environment:

1. Record provider/model/task/modality and authorization before loading an image.
2. Grant camera permission after a user action, verify the active indicator, frame readiness, front/rear camera switching and track cleanup.
3. Capture one frame or select one bounded JPEG/PNG/WebP/GIF. Verify the request contains the captured image and not only text metadata.
4. Require a result with explicit image/vision modality, visual-understanding provenance, provider/model identity and `fallback: false`.
5. Ask a follow-up about the same image and verify the image context is preserved only for the approved scope.
6. Test denied permission, unavailable camera, camera switching, stop and deletion/clear behavior. No raw frame should be retained by default.

If no analyzer is authorized, attach the capability probe and keep the row blocked.

## Gate E — iPhone 13 mini, iPhone 16 and Safari/PWA

Run all checks independently on a physical iPhone 13 mini and a physical iPhone 16. Record the exact iOS and Safari versions, device storage state, origin and whether the app is an installed PWA or a browser tab.

- First open, install, update and service-worker/app-shell behavior.
- Narrow viewport, safe-area/notch layout, keyboard appearance, orientation, touch target and screen-reader labels.
- IndexedDB reload, export/import, retention off, quota/private mode and browser termination recovery.
- WebGPU adapter/model route if available; otherwise an honest capability block and supported alternative.
- Microphone/camera permission grant and denial, speech interruption, camera stop and track cleanup.
- Foreground/background, screen lock, return, reload and an in-progress task checkpoint.
- Resource samples before/after a sustained run; battery level/charging state where exposed; thermal result only from a documented device method.

Desktop emulation, a Mac browser, an iOS simulator and a GitHub macOS runner do not satisfy either physical-device row.

## Gate F — sustained inference, battery, thermal and recovery

1. Record baseline device battery, charging state, free storage, visibility and available memory fields.
2. Run a documented 20-minute or longer sequence of genuine inference with a fixed bounded transcript and no charger changes. Record turn count, latency, throughput, context size, cancellation and resource samples.
3. Record foreground/background transitions, model unload/reload, storage writes and any browser termination or GPU/device loss.
4. Record end battery and charging state. A battery API snapshot is not a controlled drain measurement; use `NOT TESTED` when discharge cannot be isolated.
5. Record the absence of a standardized browser thermal API when no such API is exposed. Do not infer temperature from JavaScript heap, adapter limits or a single battery value.

## Gate G — security, privacy and delivery

Run the automated security tests and inspect a deployed HTTPS instance:

- prompt-injection text in memory, research, image metadata, transcript and tool output cannot grant policy or permission;
- secrets remain server-side and health/error output is redacted;
- CSP, Permissions Policy, `nosniff`, referrer policy, traversal rejection, request bounds, rate limits and same-origin gateway behavior hold;
- unapproved or duplicate consequential action is rejected; successful output is schema-validated; cancellation/failure/recovery remains visible;
- private context is excluded unless both network and bounded sharing are explicitly enabled;
- service-worker app shell never caches `/api/` responses or claims offline model artifacts.

## Evidence manifest fields

Use one JSON object per environment with at least:

```json
{
  "requirementIds": [],
  "classification": "VERIFIED",
  "evidenceClass": "automated | genuine-browser | physical-device | external-provider | procedure",
  "commit": "full git commit",
  "branch": "arena/525782f8-aether",
  "os": "",
  "browser": "",
  "device": "",
  "ios": "",
  "origin": "",
  "storageMode": "normal | private | quota-restricted | unknown",
  "providerId": null,
  "modelId": null,
  "executionMode": null,
  "fallback": null,
  "genuine": null,
  "requestIds": [],
  "timestamps": { "startedAt": "", "finishedAt": "" },
  "observations": [],
  "limitations": [],
  "artifacts": []
}
```

`classification` must be one of the five values in the definitive matrix. A `physical-device` or `external-provider` manifest must name the device/provider; a procedure-only manifest cannot be `VERIFIED`.

## Current external blockers

At this finalization operation the repository has no authorized physical iPhone, iOS simulator, private-mode/quota test profile, browser-killed transaction run, physical microphone/camera session, configured remote vision/analyzer provider or controlled battery/thermal test rig. The evidence package therefore records those rows explicitly instead of manufacturing completion. The correct distinction is **Phase 3.5 engineering is complete; full external acceptance remains PARTIALLY VERIFIED**.
