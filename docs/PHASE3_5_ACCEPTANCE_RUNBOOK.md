# Phase 3.5 acceptance runbook

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`

This runbook separates automated boundary evidence from genuine browser/device evidence. A passing Node test is never evidence of WebGPU, microphone, camera, IndexedDB quota, thermal, battery, Mobile Safari or visual-model behavior.

## Automated boundary gate

Run from the repository root:

```sh
npm ci
npm test
npm run check
npm run build
npm audit --omit=dev --audit-level=high
git diff --check
```

The `tests/phase35-boundaries.test.mjs` suite covers controlled provider initialization failure and retry, WebLLM probe failure/recovery with an engine-shaped test adapter, cancellation, model contention lease behavior, bounded context growth, cross-tab snapshot merging with per-runtime session IDs, quota fallback provenance, browser speech state transitions through a test double, and the visual analyzer contract. It is automated evidence only.

## Genuine desktop browser gate

The existing workflow is `.github/workflows/real-webllm.yml`. A qualifying run must use a real browser and a non-fallback WebGPU adapter. The workflow sets:

- `AETHER_CONTROLLED_LOAD_FAILURE=1`: clear Cache API entries, take the page offline, observe a real model-load failure, restore connectivity and retry;
- `AETHER_LONG_TURNS=8`: run eight consecutive genuine streamed turns and preserve context/resource evidence;
- `AETHER_MULTITAB=1`: open a second real browser tab, verify model-lease contention and perform concurrent approved-memory writes.

The harness must record failure provenance (`failure_category`, `failure_phase`, `failure_provenance`) and must not accept a fallback or a local-rules response as genuine. Raw output is written to `docs/real-webllm-evidence/<workflow-run-id>/` on push runs.

A desktop result can upgrade only desktop rows. It cannot establish iPhone/Mobile Safari, physical microphone/camera, thermal discharge or visual understanding.

## Genuine voice and camera gate

On a physical browser/device, record:

1. microphone permission grant and denial separately;
2. partial and final recognition results, no-speech/no-match, stop, restart and recovery;
3. speech output start, replacement, cancellation, user barge-in and synthesis error;
4. camera permission, preview start/stop, frame readiness, capture cleanup and denial;
5. browser/vendor processing and whether offline operation is unverified.

A Playwright permission grant, synthetic media stream or Node speech double is not physical microphone/camera acceptance.

## Genuine persistence and contention gate

Use two real tabs in the same browser profile. Enable conversation retention only for the explicit retention run. Record:

- independent `session_id` correlation for each tab;
- concurrent memory/message writes and the resulting merged durable collections;
- model-load contention and release after unload/failure;
- IndexedDB `navigator.storage.estimate()` usage/quota and `navigator.storage.persisted()` where exposed;
- private-mode and quota runs separately, including the exact browser error and whether the runtime falls back to localStorage or memory;
- interrupted write/reload and checksum recovery.

The coordinator is best-effort browser coordination, not a security boundary against hostile pages. Any missing BroadcastChannel/Web Locks/storage feature must remain visible in evidence.

## Mobile Safari/iPhone gate

Run separately on physical iPhone 13 mini and iPhone 16. Record iOS and Safari versions, model/artifact route, WebGPU adapter status, memory/lifecycle behavior, orientation and touch interactions, reload, PWA update, storage persistence, foreground/background transitions, microphone/camera permissions, battery observations and failures. Desktop emulation and desktop WebGPU are not substitutes. The current workspace has no iOS simulator or physical iPhone; these rows remain `BLOCKED` until external evidence is attached.

## Resource and visual gate

Capture sustained inference timing, context size, JS heap/device-memory fields, storage usage, adapter limits and runtime stats. Battery is recorded only when `navigator.getBattery()` exposes it; the absence of a standardized thermal API is recorded as unavailable. Do not infer GPU VRAM, temperature or battery drain from JS heap or one desktop sample.

The vision boundary accepts only an analyzer that declares image input (`modality: 'vision'`, `inputModality: 'image'`, or `inputModalities` containing `image`) and a result with explicit visual-understanding provenance. Image staging, camera capture and text-only inference remain capture-only and cannot create a visual-understanding claim.
