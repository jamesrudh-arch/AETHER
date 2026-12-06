# AETHER Phase 3.5 controlled browser acceptance and genuine inference audit

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Starting/audited commit: `0d4bee909958c784e9756e03e8bd0b5420ccb3cb` (`0d4bee9`)
Pull request: #1 (open)

## Outcome

Phase 3.5 investigated the existing WebLLM path and prepared a reproducible controlled-browser acceptance procedure. It did **not** establish AETHER's first genuine intelligence session in this sandbox because the required browser/WebGPU runtime, model artifact egress, configured upstream and physical devices are unavailable.

No mock, deterministic fallback, package catalogue entry or procedure is counted as genuine inference. No optional provider is promoted to `ACTIVE / VERIFIED`, and no visual understanding or device acceptance is claimed. No new voice service, paid provider or speculative feature was added.

The requested status vocabulary is used exactly in the capability matrix:

- **IMPLEMENTED** — the integration or selected configuration exists in the repository; this run did not establish the complete acceptance behavior.
- **AUTOMATED TESTED** — repeatable Node/unit/boundary evidence passed; it is not browser, upstream-provider or physical-device evidence.
- **REAL RUNTIME VERIFIED** — a genuine browser/model/device path executed and produced direct evidence. No intelligence capability received this status in this sandbox.
- **PARTIALLY VERIFIED** — some parts of the stated end-to-end capability have evidence, while required runtime parts remain open.
- **NOT TESTED** — the required real environment was unavailable for execution.
- **UNAVAILABLE** — the required implementation or environment is absent and the capability cannot be claimed.

## Phase 1 — environment and model investigation

### Runtime inventory

```text
OS                     Debian 12 Linux sandbox, x86_64
Node                   v22.22.3
npm                    10.9.8
browser executables    0 found under /usr/bin, /usr/local/bin, /opt, /home, /root and /tmp
iOS simulator          unavailable
physical iPhone        unavailable
/dev/dri               unavailable
Node navigator.gpu     undefined
Node window            undefined
remote AETHER config   no endpoint, model or API key configured
```

`npm ci` installed the locked dependency tree successfully. The sandbox can inspect packages from npm, but it has no browser executable or WebGPU implementation. The model catalogue points at Hugging Face and raw GitHub artifact URLs; those artifact hosts are not available as a permitted model-download route in this run, so no model weight or WebAssembly artifact was downloaded.

### Existing execution options

| Option | What exists | Phase 3.5 decision |
| --- | --- | --- |
| AETHER local rules | Deterministic offline adapter with tests and UI integration | Keep as truthful fallback; it is not a general model and does not count as genuine intelligence. |
| WebLLM/WebGPU | Locked `@mlc-ai/web-llm@0.2.89`, lazy module import, catalogue, WebGPU probe, explicit load, stream and cancellation seam | Use as the first genuine-inference path when a compatible browser and artifact route are available. No browser execution here. |
| Transformers.js/ONNX | Descriptor only; package/model artifacts are not installed or integrated | Do not add a second runtime during this audit. |
| Server-managed remote | Same-origin gateway and OpenAI-compatible adapter with server-only credentials | Keep optional; no endpoint/model/key was configured, so no upstream test is possible. |
| Native iOS/Core ML | No Mac/Xcode, simulator or device available | Do not introduce a native path speculatively. |

### Selected initial model

The initial controlled-browser candidate is:

```text
Llama-3.2-1B-Instruct-q4f16_1-MLC
```

Evidence from the installed WebLLM 0.2.89 catalogue:

| Field | Observed value |
| --- | --- |
| Model artifact | `https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC` |
| MLC WebAssembly library | `https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Llama-3.2-1B-Instruct-q4f16_1_cs1k-webgpu.wasm` |
| Catalogue VRAM estimate | `879.04 MB` |
| Low-resource flag | `true` |
| Context window | `4096` tokens |
| WebLLM package | `0.2.89`, Apache-2.0 package licence |
| AETHER wiring | Existing provider descriptor, first model entry and `DEFAULT_WEBLLM_MODEL` |

This is a **candidate selection**, not a performance result. It was chosen because it is already wired into AETHER, is the lower-memory q4f16 Llama 3.2 variant in the installed catalogue, is marked low-resource and has a 4096-token context compatible with the existing bounded context path. The q4f32 sibling requires `1128.82 MB` by the same catalogue metadata. The smaller `SmolLM2-360M-Instruct-q4f16_1-MLC` reports `376.06 MB` and 4096 tokens, but it is not currently wired, and this sandbox has no independent quality, device or upstream licence evidence to justify changing the working architecture for it.

The `vram_required_MB` value is package metadata, not measured device memory, latency, battery or thermal evidence. The model record does not independently establish commercial-use rights; the upstream model repository licence and restrictions must be reviewed before distribution or commercial use. The project therefore keeps the model licence as “must be reviewed” and makes no commercial-use claim.

### Format, download and offline requirements

WebLLM uses an MLC model record with remote model/tokenizer/config artifacts plus a compiled `.wasm` model library. `CreateMLCEngine()` is called only after the user selects Load. A genuine run requires:

- a secure browser context with WebGPU and a successful adapter request;
- access to the model artifact and WebAssembly library hosts;
- enough browser storage, GPU/VRAM and system memory for the selected model;
- model initialization/compilation time and a browser tab that remains active;
- a real prompt response that passes AETHER output validation.

The package being installed is not model execution. Model weights are not bundled, the service worker does not guarantee model-artifact caching, and offline inference can only be evaluated after a successful artifact load and browser cache/persistence test.

## Phase 2 — genuine inference attempt

The actual provider probe was run against the installed adapter:

```text
catalogue model found: Llama-3.2-1B-Instruct-q4f16_1-MLC
provider.probe(): {"ok":false,"reason":"browser runtime is unavailable"}
provider.health(): {"browser":false,"webgpu":false,"loadedModelId":null,"ready":false}
```

This is an honest prerequisite failure. `CreateMLCEngine()` was not reached; therefore this run has no model download, initialization, prompt, generated response, stream, cancellation, initialization failure/recovery cycle or model resource measurement. The direct status is:

| Capability | Status | Evidence |
| --- | --- | --- |
| WebLLM package/catalogue inspection | AUTOMATED TESTED | The installed package was imported and the selected model metadata was read. |
| WebGPU/browser prerequisite probe | AUTOMATED TESTED | The adapter returned `browser runtime is unavailable`; Node has no `window` or `navigator.gpu`. |
| Actual model download and initialization | NOT TESTED | No browser and no permitted artifact-download route. |
| Actual prompt processing and generated response | NOT TESTED | No model engine was initialized. |
| Actual streaming output | NOT TESTED | No model engine was initialized. |
| Actual cancellation during load/inference | NOT TESTED | Only orchestrator/provider boundary cancellation tests exist; no real engine request ran. |
| Initialization failure and recovery after a real failure | NOT TESTED | No browser load was possible. |
| Model resource consumption | NOT TESTED | Catalogue VRAM metadata is not a measurement. |
| Deterministic local fallback | AUTOMATED TESTED | Existing orchestrator and core tests pass, but fallback text is not model inference. |
| First genuinely operational intelligence session | NOT TESTED | No real model response was produced in this environment. |

There are no `REAL RUNTIME VERIFIED` intelligence results in this report.

A fresh local `node server.mjs` process was also sanity-probed, but this does not count as model evidence: `GET /` returned 200; `/api/inference/health` returned 200 with `configured:false`; an unconfigured inference POST returned 503; traversal probes returned 403; and CSP, Permissions-Policy, Referrer-Policy and `nosniff` headers were present.

## Phase 3 — conversational continuity readiness

The existing architecture is ready for a real model session but its end-to-end behavior remains untested until the selected model actually runs:

| Acceptance capability | Status | Current evidence |
| --- | --- | --- |
| Model-window-aware context budgeting and current-turn preservation | AUTOMATED TESTED | Existing context tests enforce output reservation, bounded turns and current-turn retention. |
| Follow-up and topic-shift signals | AUTOMATED TESTED | Existing personality/Phase 3.3 tests cover prior-turn, overlap, follow-up and topic-shift signals. |
| Memory retrieval and evidence classes | AUTOMATED TESTED | Existing memory/intelligence tests cover relevance, typed claims, evidence, uncertainty and untrusted framing. |
| Conflicting memory, correction, expiry and deduplication | AUTOMATED TESTED | Existing memory tests cover all four lifecycle cases. |
| Long real conversation and actual model context overflow | NOT TESTED | No genuine model session ran; character-budget tests cannot establish tokenization or device behavior. |
| Model-grounded follow-up/reference/topic-change answers | NOT TESTED | Deterministic local responses are not evidence of generated continuity. |
| Reload recovery of a real model conversation | NOT TESTED | No browser reload or real IndexedDB page session ran. |
| End-to-end intelligence continuity | PARTIALLY VERIFIED | Context and memory boundaries are automated-tested, but actual model grounding is untested. |

The controlled run must inspect the actual request/context and record the provider decision, model id, context window, truncation flag, private-context policy and fallback flag. A response that is produced by local rules after a WebLLM failure must remain labelled as fallback.

## Phase 4 — real persistence readiness

| Persistence capability | Status | Evidence |
| --- | --- | --- |
| IndexedDB schema, checksums, migration and serialized write boundary | AUTOMATED TESTED | `fake-indexeddb` tests cover migration, checksum corruption, pre-hydration merge and fallback. |
| Backup export/import structure and checksum rejection | AUTOMATED TESTED | Existing persistence tests cover required collections, mirror/checksum validation and tamper rejection. |
| Browser IndexedDB write/read/reload persistence | NOT TESTED | No browser runtime was available. |
| Multiple-tab/concurrent writes | NOT TESTED | No browser multi-tab harness was available. |
| Quota/private mode behavior | NOT TESTED | No browser profile/private-mode environment was available. |
| Interrupted-write recovery | NOT TESTED | No real browser interruption could be induced. |
| Real persistence across a genuine model session | NOT TESTED | No genuine model session ran. |

Fake IndexedDB results remain separate from browser evidence and cannot be upgraded to real persistence acceptance.

## Phase 5 — voice and image readiness

| Interaction capability | Status | Evidence |
| --- | --- | --- |
| Existing browser voice controller boundary | IMPLEMENTED | Browser/vendor-managed recognition and synthesis, partial/final events, error states and interruption code are present. |
| Actual microphone permission, recognition, synthesis and interruption | NOT TESTED | No browser permission UI or speech runtime was available. |
| Voice behavior in background/foreground | NOT TESTED | No browser/device lifecycle run was available. |
| Image selection/camera staging and capture-only boundary | AUTOMATED TESTED | Image validation, bounded staging and no-analyzer responses are covered by existing tests. |
| Genuine visual analyzer and visual understanding | UNAVAILABLE | No analyzer is installed or registered; staging must not imply understanding. |

No new voice service was added. A real visual analyzer will only be integrated after a usable, affordable option is actually installed and its model/task/licence/runtime evidence is collected.

## Phase 6 — mobile acceptance

| Mobile capability | Status | Evidence |
| --- | --- | --- |
| Mobile Safari/PWA installation and shell startup | NOT TESTED | No Safari runtime, iOS simulator or physical device was available. |
| iPhone 13 mini permissions, IndexedDB, reload/offline, viewport and backgrounding | NOT TESTED | No physical iPhone 13 mini was available. |
| iPhone 16 permissions, IndexedDB, reload/offline, viewport and backgrounding | NOT TESTED | No physical iPhone 16 was available. |
| Mobile WebGPU/model load/resource pressure | NOT TESTED | No iOS device or compatible browser ran WebLLM. |
| Battery/thermal/memory-pressure acceptance | NOT TESTED | No sustained device run was possible. |

The existing responsive shell and manifest remain implemented, but static/mobile CSS inspection is not mobile acceptance.

## Privacy and safety findings

- Local rules remain the offline default. Optional WebLLM is user-triggered and does not silently download at startup.
- Remote provider use remains opt-in through network policy; private history/memory/evidence additionally require bounded context-sharing consent. No remote provider is configured in this environment.
- Browser speech is explicitly browser/vendor-managed when exposed; it is not described as an independently local speech engine.
- Memory, summaries, retrieved evidence and tool results remain untrusted and cannot change policy or approval boundaries.
- Raw image bytes remain in the in-memory capture/staging path; no analyzer is installed and no visual result is claimed.
- Model artifacts may be cached by the browser after explicit download, but they are not part of the repository's app-shell guarantee. The model source and licence must be reviewed separately.
- The selected model candidate does not create a paid dependency. Any optional upstream service remains server-managed and user-controlled.

## Controlled browser acceptance procedure

Run this procedure on a controlled HTTPS deployment or a local `localhost` origin in a browser with WebGPU. Record date, browser version, OS, model id, model metadata, raw network observations, timings, resource observations and exported AETHER events. Use a real browser/model only; do not inject fake `navigator.gpu`, fake model responses or fake permissions.

### A. Browser/model setup

1. Run `npm ci`, `npm run build`, and `npm run dev` on the host. Use a secure origin; iPhone testing requires HTTPS.
2. In DevTools, record the browser/version and confirm `await navigator.gpu.requestAdapter()` returns a non-null adapter. Record adapter name/vendor/limits if exposed. If it fails, record **NOT TESTED** for inference and retain the local fallback.
3. Open Settings → Model Settings. Select `Llama-3.2-1B-Instruct-q4f16_1-MLC`. Record the model id, catalogue VRAM estimate (`879.04 MB`) and context window (`4096`); do not treat these as measured device resources.
4. Enable network only if required for model artifact download and inspect the Network panel. Confirm the model/config/tokenizer/WASM requests are real requests to the catalogue hosts and record status, byte counts and failures. Do not expose any remote API credential.
5. Click Load once. Record progress, start/end times, browser storage/cache behavior, `cognition.model_loaded`, adapter probe/resources and whether the UI remains `LOADED / UNVERIFIED` before inference.
6. Send a unique prompt such as `Return a short answer containing the nonce AETHER-REAL-<date-time>.` Capture the complete generated text and the UI timeline event. Verify `cognition.model_decision` has `provider_id: webllm`, the selected model id, `fallback: false`, a non-null request id and `status: observed`. A local-rules response, empty response or mocked stream fails this step.
7. Repeat with streaming enabled and record chunk arrival, final text and inference latency. Verify the provider reaches `ACTIVE / VERIFIED` only after validated output.
8. Start a deliberately long generation, cancel it from the existing UI/new-turn path, and verify the model request stops, the UI does not append stale output, the runtime recovers and the provider remains usable. Record the cancellation event and cleanup.
9. Test initialization failure using a real controlled condition such as a browser without WebGPU or blocked artifact request, never a fake response. Record the error, local fallback, retry and recovery after restoring the condition.
10. Record `navigator.deviceMemory`, `performance.memory` where exposed, WebGPU adapter limits, model-load/inference timings, browser storage use and any visible memory/thermal/battery effects. Do not infer battery or thermal results from desktop metrics.

### B. Real continuity and persistence

1. With the genuine provider active, run a fixed transcript containing a follow-up, topic change, earlier reference, evidence-backed question, unknown, conflicting memory, correction and duplicate memory write. Export the AETHER event/state backup.
2. Inspect each model decision for context window, character budget, truncation, summary inclusion, memory count, evidence count, privacy policy and fallback. Record any context overflow/error and recovery.
3. Enable retention, reload the browser and verify IndexedDB reads the conversation/memory. Repeat with retention off and confirm ordinary turns are not durably retained.
4. Open two tabs and perform concurrent memory/message writes. Test backup export/import, tamper the checksum, simulate quota/private-mode conditions where supported, and record every recovery/fallback status separately from fake-IndexedDB results.

### C. Voice, image and mobile

1. Test microphone grant, denial, no-speech/no-match, partial/final transcript, stop, speech output, barge-in, replacement, cancellation and error recovery. Record whether processing is browser/vendor-managed.
2. Test camera grant/denial/start/stop/frame readiness and cleanup. Stage an image and run the explicit analyzer action; with no registered analyzer the expected result remains **UNAVAILABLE**, never “understood.”
3. On physical iPhone 13 mini and iPhone 16, record iOS/Safari versions, PWA install/update, HTTPS permissions, IndexedDB reload, offline shell, viewport/orientation, WebGPU availability, background/foreground, memory pressure and any resource failure. Record physical-device evidence separately for each phone. No simulator or desktop result can substitute for either device.

## Final classification

| Phase 3.5 outcome | Status | Reason |
| --- | --- | --- |
| Existing WebLLM integration and selected candidate | IMPLEMENTED | Existing adapter and selected model metadata are present and documented. |
| WebLLM catalogue/prerequisite investigation | AUTOMATED TESTED | Installed package inspection and honest Node prerequisite probe passed. |
| First genuine intelligence session | NOT TESTED | No browser/WebGPU/model artifact route was available. |
| Real continuity/persistence/voice/mobile acceptance | NOT TESTED | All require an unavailable browser/device environment. |
| Genuine visual understanding | UNAVAILABLE | No analyzer is installed or registered. |
| Phase 3.5 delivery readiness | PARTIALLY VERIFIED | Automated seams and procedure are ready; the central real-runtime objective remains open. |

The correct release statement is: **model candidate selected and integration audited; automated boundaries pass; first genuine inference and controlled browser/device acceptance remain NOT TESTED; visual understanding is UNAVAILABLE.**

## Implementation follow-up — `e347d62` — 5 December 2026 (UTC)

This follow-up records code and automated evidence added after the controlled audit. It intentionally does not change the final classification above.

### Implemented seams

- The AETHER WebLLM provider is wired to the exact target model `Llama-3.2-1B-Instruct-q4f16_1-MLC`, with the installed catalogue used for the model record, artifact URLs and metadata. The AETHER descriptor exposes only this target for the Phase 3.5 path.
- The adapter probes the real browser/WebGPU boundary before loading, passes a custom WebLLM app configuration with the selected model and IndexedDB artifact cache, reports progress and resources, forwards `response_format`, streams OpenAI-compatible deltas, propagates abort/interrupt and disposes the engine on unload.
- Runtime orchestration keeps provider catalogue/loading/loaded/active/degraded states distinct, retains provider/model/request/execution/fallback provenance, rejects duplicate requests, supports explicit load cancellation, waits for active inference cleanup during unload and keeps fallback output marked `genuine: false`.
- Genuine provider output for an explicitly loaded WebLLM model is the only path that requests the structured model-decision envelope for `agency.plan`. The envelope is parsed and bounded before planner handoff. It must require approval, use valid step/dependency schemas, stay within 32 steps, contain an acyclic dependency graph and avoid direct shell/URL/credential-execution instructions.
- Plans remain approval-bound. Agency tool contracts now enforce declared permissions before invocation, preserve structured failure/cancellation results, validate successful output schemas, reject duplicate active actions and preserve timeout/recovery states. No model-generated text directly invokes a consequential external tool.
- The browser app now persists model-decision and task-result provenance in messages/events, exposes explicit model unload cleanup and updates the service-worker shell for the cognition module.

### Automated evidence at `e347d62`

| Check | Result |
| --- | --- |
| `npm run requirements` | PASS — 408 canon requirements, synchronized hash |
| `npm test` | PASS — 94 passed, 0 failed |
| `npm run check` | PASS |
| `npm run build` | PASS — 25 deployable shell/module files |
| `npm audit --omit=dev --audit-level=high` | PASS — 0 vulnerabilities |
| `git diff --check` | PASS |
| Local server smoke | REAL RUNTIME VERIFIED for shell/gateway only: root/module/health 200, unconfigured POST 503, traversal 403, security headers present |

The WebLLM lifecycle tests use an injected engine-shaped fake. They prove adapter contract behavior only and are not browser/model evidence.

### Acceptance remains open

The sandbox still has no browser executable, `navigator.gpu`, `/dev/dri`, permitted artifact route, configured remote provider, iOS simulator or physical iPhone. `CreateMLCEngine()` has not executed here. No genuine model initialization, generated response, `cognition.model_decision` event with `provider_id: webllm`, `fallback: false`, `genuine: true`, `status: observed`, stream, cancellation, recovery, browser persistence, voice, vision or mobile evidence exists. Phase 3.5 remains incomplete and must not be marked verified.
