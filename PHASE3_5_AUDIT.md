# AETHER Phase 3.5 controlled browser acceptance and genuine inference audit

Date: 6 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Starting/audited commit: `0d4bee909958c784e9756e03e8bd0b5420ccb3cb` (`0d4bee9`)
Latest implementation commit: `23b5845` (`Stabilize browser restart recovery acceptance`)
Latest raw-evidence commit: `e03589f` (`Record real WebLLM acceptance evidence 47707574234`)
Pull request: #1 (open, merge state `UNKNOWN` on the current skip-CI handoff head)

## Outcome

The initial 5 December sandbox audit correctly found that the local Debian sandbox had no browser, WebGPU adapter, model-artifact route or physical device. That limitation still applies to local execution, but it was subsequently resolved for the selected controlled acceptance route on an authorized GitHub-hosted macOS 15 arm64 runner.

Run `47662375223` executed the real `Llama-3.2-1B-Instruct-q4f16_1-MLC` path in a browser with a non-fallback WebGPU adapter and `shader-f16`. It loaded the model from the real artifact/cache path, produced genuine streamed structured planning, enforced rejection and approval, executed and verified the bounded local task, exercised active/streaming cancellation, recovered a persisted task after browser reload, unloaded/reloaded the model and produced post-lifecycle genuine inference. Raw evidence is preserved at [`docs/real-webllm-evidence/47662375223/evidence.json`](docs/real-webllm-evidence/47662375223/evidence.json), with the final screenshot beside it.

The continuation at implementation commit `44552db` then ran workflow `47667391104` and reruns `47668336301` and `47669683747` on the same genuine macOS 15 arm64 route. It induced a real offline WebLLM module/artifact failure, recorded `download`/`module-discovery` provenance, restored connectivity and retried successfully; ran eight consecutive genuine turns; verified two-tab model contention, concurrent memory writes and distinct tab session correlation; and preserved raw evidence at [`docs/real-webllm-evidence/47669683747/evidence.json`](docs/real-webllm-evidence/47669683747/evidence.json), with the earlier runs also retained.

The repaired harness was then exercised by push run `47707574234` on an authorized macOS 15 arm64 host. It passed the genuine WebGPU/model/inference/continuity route, persisted the failure/retry evidence, waited for durable `task.started`, verified persisted `running`/`verifying` state before reload, observed `task.recovery_required`, and committed the redacted evidence at [`docs/real-webllm-evidence/47707574234/evidence.json`](docs/real-webllm-evidence/47707574234/evidence.json). The matching pull-request browser run `47707578302` passed; later PR-triggered run `47708548336` is `action_required` with no browser job. At the current skip-CI handoff head, PR #1 is open, its check rollup is empty and GitHub reports merge state `UNKNOWN`; the last non-skip handoff head reported `CLEAN`.

No mock, deterministic fallback, package catalogue entry or procedure is counted as genuine inference. Phase 3.5 **engineering implementation is complete**: repository-solvable work and the harness race are closed. Full external acceptance remains **PARTIALLY VERIFIED** because private-mode/quota, browser-killed write recovery, physical voice, Mobile Safari/iPhone, thermal/battery discharge, genuine visual understanding and configured remote inference remain open or externally blocked. No new voice service, paid provider or speculative feature was added.

The requested status vocabulary is used exactly in the capability matrix:

- **IMPLEMENTED** — the integration or selected configuration exists in the repository; this run did not establish the complete acceptance behavior.
- **AUTOMATED TESTED** — repeatable Node/unit/boundary evidence passed; it is not browser, upstream-provider or physical-device evidence.
- **REAL RUNTIME VERIFIED** — a genuine browser/model/device path executed and produced direct evidence.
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
| WebLLM/WebGPU | Locked `@mlc-ai/web-llm@0.2.89`, lazy module import, catalogue, WebGPU probe, explicit load, stream and cancellation seam | Selected path is REAL RUNTIME VERIFIED by controlled runs `47662375223` and `47667391104`; the local sandbox itself still has no browser/WebGPU runtime. |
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

## Phase 2 — initial sandbox probe and controlled acceptance

The initial provider probe was run against the installed adapter in the local Node sandbox:

```text
catalogue model found: Llama-3.2-1B-Instruct-q4f16_1-MLC
provider.probe(): {"ok":false,"reason":"browser runtime is unavailable"}
provider.health(): {"browser":false,"webgpu":false,"loadedModelId":null,"ready":false}
```

That remains an honest local prerequisite failure. A separate controlled browser run then supplied the missing real environment. Its direct status is:

| Capability | Status | Evidence |
| --- | --- | --- |
| WebLLM package/catalogue inspection | AUTOMATED TESTED | The installed package was imported and the selected model metadata was read. |
| WebGPU/browser prerequisite probe | REAL RUNTIME VERIFIED | Run `47662375223` observed a secure browser, non-fallback adapter, device creation and `shader-f16`. |
| Actual model download and initialization | REAL RUNTIME VERIFIED | The target model loaded in the browser from the real WebLLM artifact/cache path; `cognition.model_loaded` and artifact responses were captured. |
| Actual prompt processing and generated response | REAL RUNTIME VERIFIED | Genuine `webllm` / `browser-webgpu` decisions were observed with `fallback: false` and `genuine: true`. |
| Actual streaming output | REAL RUNTIME VERIFIED | The primary structured decision and later genuine inference reported streamed output. |
| Actual cancellation during load/inference | REAL RUNTIME VERIFIED | Pre-inference, active local-task and streaming inference cancellation were captured; the provider remained usable afterward. |
| Initialization failure and recovery after a real failure | REAL RUNTIME VERIFIED | Run `47667391104` blocked the WebLLM module request, captured `module-discovery`/`download` retryable provenance without activating the provider, restored the route and completed a genuine retry. |
| Model resource consumption | PARTIALLY VERIFIED | Browser device-memory, JS-heap, storage, adapter-limit and battery snapshots were captured; GPU VRAM, thermal telemetry and controlled battery-discharge measurement were not available. |
| Deterministic local fallback | AUTOMATED TESTED | Existing orchestrator and core tests pass, but fallback text is not model inference. |
| First genuinely operational intelligence session | REAL RUNTIME VERIFIED | The run produced a genuine structured approval-bound plan and genuine task-result response. |

The complete raw record is [`docs/real-webllm-evidence/47662375223/evidence.json`](docs/real-webllm-evidence/47662375223/evidence.json). The evidence is direct browser/model evidence, not a mock or injected engine test.

A fresh local `node server.mjs` process was also sanity-probed, but this does not count as model evidence: `GET /` returned 200; `/api/inference/health` returned 200 with `configured:false`; an unconfigured inference POST returned 503; traversal probes returned 403; and CSP, Permissions-Policy, Referrer-Policy and `nosniff` headers were present.

## Phase 3 — conversational continuity readiness

The controlled run now proves the selected model can operate through the core browser lifecycle, while broader conversation continuity remains open:

| Acceptance capability | Status | Current evidence |
| --- | --- | --- |
| Model-window-aware context budgeting and current-turn preservation | REAL RUNTIME VERIFIED | Genuine decision events record the 4096-token model window, context budget, character count, truncation and privacy policy; unit tests cover the boundary. |
| Follow-up and topic-shift signals | AUTOMATED TESTED | Existing personality/Phase 3.3 tests cover prior-turn, overlap, follow-up and topic-shift signals. |
| Memory retrieval and evidence classes | AUTOMATED TESTED | Existing memory/intelligence tests cover relevance, typed claims, evidence, uncertainty and untrusted framing. |
| Conflicting memory, correction, expiry and deduplication | AUTOMATED TESTED | Existing memory tests cover all four lifecycle cases. |
| Long real conversation and actual model context overflow | REAL RUNTIME VERIFIED | Run `47669683747` completed eight consecutive genuine turns with bounded context evidence (`maxContextCharacters: 2585`); this is long-turn continuity evidence, not proof of a model-window overflow. |
| Model-grounded follow-up/reference/topic-change answers | PARTIALLY VERIFIED | The eight-turn genuine sequence passed, but it is not a complete externally reviewed transcript for every follow-up/reference/topic-shift criterion. |
| Reload recovery of a real model conversation | PARTIALLY VERIFIED | Browser reload recovered a persisted approved task checkpoint and the model was loaded again; retained multi-turn conversation persistence was not tested as a separate gate. |
| End-to-end intelligence continuity | REAL RUNTIME VERIFIED | Eight genuine non-fallback turns passed with bounded-context and provenance evidence; broader conversational quality review remains open. |

The controlled run must inspect the actual request/context and record the provider decision, model id, context window, truncation flag, private-context policy and fallback flag. A response that is produced by local rules after a WebLLM failure must remain labelled as fallback.

## Phase 4 — real persistence readiness

| Persistence capability | Status | Evidence |
| --- | --- | --- |
| IndexedDB schema, checksums, migration and serialized write boundary | AUTOMATED TESTED | `fake-indexeddb` tests cover migration, checksum corruption, pre-hydration merge and fallback. |
| Backup export/import structure and checksum rejection | AUTOMATED TESTED | Existing persistence tests cover required collections, mirror/checksum validation and tamper rejection. |
| Browser IndexedDB write/read/reload persistence | REAL RUNTIME VERIFIED | The controlled browser reloaded the persisted task/event state, emitted `task.recovery_required`, reloaded the model and continued to post-lifecycle inference. |
| Multiple-tab/concurrent writes | REAL RUNTIME VERIFIED | Run `47667391104` opened two genuine browser tabs, recorded model contention, persisted both tab memories in IndexedDB and reported distinct runtime session IDs. |
| Quota/private mode behavior | NOT TESTED | No browser profile/private-mode environment was included. |
| Interrupted-write recovery | PARTIALLY VERIFIED | Automated interrupted-artifact and runtime reload recovery passed; an actual browser-killed IndexedDB transaction was not injected. |
| Real persistence across a genuine model session | REAL RUNTIME VERIFIED | Run `47667391104` persisted two tab memories during the genuine model route and the final IndexedDB snapshot contained both; retained multi-turn conversation persistence across reload remains open. |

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
| WebLLM catalogue/prerequisite investigation | REAL RUNTIME VERIFIED | Automated catalogue inspection plus controlled run `47662375223` proved the selected browser/WebGPU prerequisite and model load. |
| First genuine intelligence session | REAL RUNTIME VERIFIED | Genuine structured planning, approval-bound execution and task-result inference passed without fallback. |
| Real continuity/persistence/voice/mobile acceptance | PARTIALLY VERIFIED | Eight-turn continuity and two-tab durable-memory/session-isolation evidence passed on the controlled desktop route; interactive voice, Safari/iPhone, quota/private-mode and sustained resource acceptance remain open. |
| Genuine visual understanding | UNAVAILABLE | No analyzer is installed or registered. |
| Phase 3.5 engineering delivery readiness | VERIFIED | Repository-solvable implementation, local gates and the repaired desktop restart-recovery route are complete. |

The correct release statement is: **Phase 3.5 engineering is complete; selected model integration, genuine browser WebLLM planning/execution, controlled failure/retry, eight-turn continuity, the exercised two-tab persistence/session-isolation route and repaired restart recovery are REAL RUNTIME VERIFIED by runs `47662375223`, `47667391104`, `47668336301`, `47669683747` and `47707574234`; automated boundaries pass; full external acceptance remains PARTIALLY VERIFIED because quota/private-mode, browser-killed-write, voice, visual, physical-device, configured-remote and sustained-resource acceptance remain open or unavailable.**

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

The local sandbox still has no browser executable, `navigator.gpu`, `/dev/dri`, configured remote provider, iOS simulator or physical iPhone; the controlled runs executed on an authorized external macOS arm64 runner. Runs `47662375223`, `47667391104`, `47668336301`, `47669683747` and repaired run `47707574234` provide genuine desktop WebLLM lifecycle, controlled failure/retry, eight-turn continuity, two-tab contention/isolation, durable-memory and restart-recovery evidence. Quota/private mode, actual browser-killed write recovery, interactive voice, visual analysis, Mobile Safari/iPhone, configured remote inference and sustained thermal/battery acceptance remain **NOT TESTED**, **PARTIALLY VERIFIED** or **UNAVAILABLE**. Phase 3.5 engineering is complete; full external acceptance remains partial.


## Controlled acceptance addendum — run `47662375223` (CI runner evidence)

The workflow [`/.github/workflows/real-webllm.yml`](.github/workflows/real-webllm.yml) passed on an authorized GitHub macOS 15 arm64 host. The raw record is stored under [`docs/real-webllm-evidence/47662375223/`](docs/real-webllm-evidence/47662375223/).

- The browser reported a secure context, a non-fallback WebGPU adapter, a created device and `shader-f16`; SwiftShader was disabled.
- `Llama-3.2-1B-Instruct-q4f16_1-MLC` loaded through the real WebLLM artifact/cache path. The evidence records `provider_id: webllm`, `execution_mode: browser-webgpu`, `fallback: false`, and `genuine: true`.
- The first structured model decision was valid and created an approval-bound plan. An unapproved plan was rejected; a separately approved plan executed three bounded local steps, passed all verification checks and produced a genuine non-fallback task-result response with boolean `genuine: true`.
- Pre-inference cancellation, active local-task cancellation and streaming response cancellation all produced durable cancellation events. A browser reload recovered an approved active task as `task.recovery_required`; the model was then loaded, unloaded, reloaded and used for post-lifecycle genuine inference.
- No page errors or failed network requests were recorded in the acceptance evidence. The run is direct browser/model evidence, not an injected fake-engine test.

This addendum upgrades only the capabilities directly exercised by the run. It does not close the remaining voice, visual, mobile, quota, browser-killed-write or physical-device requirements.

## Controlled acceptance addendum — run `47667391104` (CI runner evidence)

The follow-up workflow passed on an authorized GitHub macOS 15 arm64 host. The raw record is stored under [`docs/real-webllm-evidence/47667391104/`](docs/real-webllm-evidence/47667391104/). The workflow now fails closed if the multi-tab boundary returns `FAIL`.

- The browser again reported a secure non-fallback WebGPU adapter with `shader-f16`; the final state used the IndexedDB backend, with no page errors. The one failed network request was the deliberately blocked controlled-failure module request and is expected evidence, not an unexplained runtime failure.
- Controlled failure/retry passed: the blocked WebLLM module request produced a retryable `failure_phase: module-discovery`, `failure_category: download` event, did not activate the provider, and the restored route loaded `Llama-3.2-1B-Instruct-q4f16_1-MLC` on retry.
- Eight consecutive genuine turns passed with bounded context evidence (`count: 8`, `genuine: true`, `maxContextCharacters: 2710`).
- The two-tab boundary passed: both tabs persisted distinct memories, the final IndexedDB snapshot reported `persistedBackend: indexeddb`, a model contention event identified `failure_phase: coordination` and `failure_category: contention`, and `stateIsolation.distinct` was true for the two runtime session IDs.
- The run reports sustained resource telemetry as `PARTIALLY VERIFIED`; battery snapshots were exposed, but no controlled discharge period was available and no standardized thermal API was exposed. It does not establish physical voice/camera interaction, Mobile Safari/iPhone behavior, private-mode/quota behavior, browser-killed write recovery or genuine visual understanding.

## Controlled acceptance evidence refresh — run `47668336301`

A subsequent rerun after the ledger/test update passed on the same authorized GitHub macOS 15 arm64 route. Raw evidence is preserved at [`docs/real-webllm-evidence/47668336301/evidence.json`](docs/real-webllm-evidence/47668336301/evidence.json), with the final screenshot beside it.

- Controlled failure/retry remained **PASS**: the deliberate module-discovery request failure was classified as retryable `download`, no provider was activated before retry, and the restored route loaded the exact target model.
- Eight consecutive turns remained **PASS** and genuine, with `maxContextCharacters: 2971` in this rerun.
- The two-tab boundary remained **PASS**: contention was classified as `coordination`/`contention`, both tab memories were present in the final IndexedDB snapshot, and the two runtime session IDs were distinct.
- The browser reported zero page errors. Battery snapshots were available and the run recorded `charging: true`; no controlled discharge period or standardized thermal API was available. The single failed request was the deliberate controlled-failure module request.
- This refresh does not change the remaining open gates: private-mode/quota, browser-killed write recovery, interactive voice, Mobile Safari/iPhone, sustained thermal/battery behavior and genuine visual understanding.

## Controlled acceptance evidence refresh — run `47669683747`

A further rerun on the authorized GitHub macOS 15 arm64 route passed after the evidence refresh commit. Raw evidence is preserved at [`docs/real-webllm-evidence/47669683747/evidence.json`](docs/real-webllm-evidence/47669683747/evidence.json), with the final screenshot beside it.

- Controlled failure/retry remained **PASS**: the deliberate module-discovery request failure was classified as retryable `download`, no provider was activated before retry, and the restored route loaded the exact target model.
- Eight consecutive turns remained **PASS** and genuine, with `maxContextCharacters: 2585` in this rerun.
- The two-tab boundary remained **PASS**: contention was classified as `coordination`/`contention`, both tab memories were present in the final IndexedDB snapshot, and the two runtime session IDs were distinct.
- The browser reported zero page errors. Battery snapshots were available and showed `charging: true`; no controlled discharge period or standardized thermal API was available. The single failed request was the deliberate controlled-failure module request.
- This refresh does not change the remaining open gates: private-mode/quota, browser-killed write recovery, interactive voice, Mobile Safari/iPhone, sustained thermal/battery behavior and genuine visual understanding.

## Controlled acceptance evidence refresh — repaired run `47707574234`

The repaired workflow passed on an authorized GitHub macOS 15 arm64 host with SwiftShader disabled. Raw evidence is committed at [`docs/real-webllm-evidence/47707574234/evidence.json`](docs/real-webllm-evidence/47707574234/evidence.json), with the final screenshot beside it. The matching pull-request browser run `47707578302` also passed; later PR-triggered run `47708548336` is `action_required` with no browser job. At the current skip-CI handoff head, PR #1 is open, its check rollup is empty and GitHub reports merge state `UNKNOWN`; the last non-skip handoff head reported `CLEAN`.

- Real browser/model route: **PASS** — secure context, non-fallback WebGPU adapter/device, `shader-f16`, exact `Llama-3.2-1B-Instruct-q4f16_1-MLC`, streamed structured genuine inference, `fallback: false`, `genuine: true`.
- Controlled failure/retry: **PASS** — the deliberate offline module/artifact condition retained retryable provenance and the restored route loaded the model without mislabeling fallback.
- Continuity and agency: **PASS** — eight genuine turns, bounded context, two-tab contention/session isolation and durable memory merge, approval/rejection, bounded local execution and genuine task-result response.
- Restart recovery: **PASS** — after approval the harness waited for durable `task.started`, verified persisted `running`/`verifying`, reloaded, and observed `task.recovery_required`; model load after reload, unload/reload and post-lifecycle inference also passed.
- Resource boundary: **PARTIALLY VERIFIED** — device memory, JS heap, storage, adapter limits and battery snapshots were captured; the host was charging, no standardized thermal API was exposed and no controlled battery discharge was performed.
- Evidence quality: **PASS** — zero page errors; the failed network request was the deliberate controlled-failure module request.

This run closes the repository-solvable desktop harness race and confirms the exercised genuine desktop route. It does not close physical iPhone/Safari, real microphone/camera, visual understanding, private/quota, browser-killed-write, configured remote inference or sustained battery/thermal acceptance. Phase 3.5 engineering is complete; full external acceptance remains partial.
