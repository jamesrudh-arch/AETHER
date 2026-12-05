# AETHER Phase 3 audit and implementation plan

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Audited head: `af2f0608f0412e805b3518895089bd2d3f6e21ed` (`Refresh Phase 2 service worker cache`)
Remote head: independently matched `origin/arena/525782f8-aether`
Pull request: [#1](https://github.com/jamesrudh-arch/AETHER/pull/1), open

This audit was completed before Phase 3 implementation changes. It describes what the current repository actually executes, not what the catalog or interface suggests.

## 1. Verification baseline

The working tree was clean before this audit. The branch is based on the README-only `main` history and contains the Phase 1 and Phase 2 commits through `af2f060`.

| Check | Result |
| --- | --- |
| Current branch | `arena/525782f8-aether` |
| Local and remote head | `af2f0608f0412e805b3518895089bd2d3f6e21ed` |
| Pull request | Open, #1, base `main` |
| Existing automated tests | 35 passed, 0 failed |
| JavaScript syntax check | Passed for server, app and all core modules |
| Production shell check | Passed; 17 deployable shell files |
| Static preview | `0.0.0.0:4173` serves the application |
| Security HTTP check | CSP, Permissions-Policy, Referrer-Policy and nosniff present; traversal and malformed percent-encoded paths return 403 |
| Physical device | Not available; iPhone 13 mini and iPhone 16 remain unverified |
| Browser automation | Not available in this sandbox; no browser console or sensor execution is claimed |

The current tests are deterministic Node tests. They do not prove model inference, WebGPU/WASM execution, browser storage across a real restart, microphone/camera behavior, or physical-device performance.

## 2. Repository and runtime map

The project remains a dependency-free static PWA with vanilla ES modules and a zero-dependency Node static server.

```text
index.html / styles.css       visual shell and responsive views
src/app.js                    browser orchestration, rendering and controls
src/core/store.js             versioned localStorage state and event envelopes
src/core/engine.js            deterministic local dialogue adapter
src/core/intelligence.js      claims, evidence, contradiction checks, self-evaluation
src/core/memory.js            weighted in-memory record retrieval and lifecycle
src/core/planner.js           deterministic plan records, progress and approval tokens
src/core/research.js          user-ingested excerpts and evidence-limited reports
src/core/models.js            provider catalog and an orchestration seam only
src/core/agency.js            typed actions, risk gating and execution engine
src/core/personality.js       deterministic response modes and continuity signals
src/core/sensors.js           browser Speech Recognition, Speech Synthesis and camera capture
src/core/runtime.js           runtime transition validation
sw.js                         app-shell cache
server.mjs                   static delivery and security headers
tests/*.test.mjs              deterministic unit tests
```

`AetherStore` is the source of truth. `app.js` calls `ModelOrchestrator`, but only registers `local-rules`, which delegates to `LocalDialogueEngine`. The catalog entries for WebLLM, Transformers.js and a remote OpenAI-compatible endpoint are metadata; they are not loaded implementations.

## 3. Capability audit: operational status versus description

Status meanings:

- **Operational**: the repository executes the capability in the stated boundary and has a test or direct runtime observation.
- **Partial**: a real primitive exists, but the requested capability is narrower than the product language.
- **Catalogued only**: the interface describes a possible capability, but no implementation is loaded.
- **Unverified**: code exists but this environment has not executed the browser/device path.
- **Absent**: no implementation exists.

### 3.1 Intelligence Core and personality

**Operational within a deterministic rules boundary.**

- `intelligence.js` extracts typed claims, links memory evidence, detects structured contradictions and runs self-critique.
- `personality.js` selects concise, explanatory, clarifying, cautious or supportive modes from request shape and analysis warnings.
- `engine.js` attaches analysis, response mode, continuity and confidence to assistant messages.
- No generative model is called. General requests are token/topic responses, not open-ended reasoning.
- The confidence value is a workflow signal, not a calibrated probability or model score.

**Phase 3 gap:** use the same analysis/evaluation seam around a real provider without allowing model text to bypass policy, memory provenance or output validation.

### 3.2 Memory Engine

**Operational for local structured records; incomplete for durable personal memory.**

- Memory records have type, source, confidence, importance, context, provenance, session ID, retention, status, correction links and access tracking.
- Retrieval uses lexical overlap, exact phrase, recency, importance, confidence, type, context and access history.
- Correction supersedes the old record; deletion removes the active record; conflicts can be ranked with confirmation required.
- Working/episodic/semantic/procedural/environmental/reflective retention classes exist.
- Conversation persistence is opt-in; the default persisted snapshot is greeting-only. Explicit export includes the live session.
- Persistence is a whole-state `localStorage` JSON write. It is not encrypted, transactional or suitable for large model/context artifacts.
- Retention is enforced at retrieval time, not by a scheduled purge. Project namespaces, durable episodic event summarisation and cross-session semantic consolidation are absent.
- Tests cover in-memory storage adapters, not actual page refresh, browser restart, browser update, quota exhaustion, private browsing or network interruption.

**Phase 3 gap:** introduce a persistence abstraction with IndexedDB as the browser backend, retain a localStorage migration/fallback, separate session context from durable memory, add project IDs and memory compaction, and test migration/deletion/retention behavior without claiming device durability until a browser run proves it.

### 3.3 Planning Engine

**Operational as an inspectable proposal generator; not an execution planner.**

- `planner.js` creates a fixed four-step plan with dependencies, requirements, risks, an alternative and completion criteria.
- Plans can be edited before approval, steps can be marked complete, and failures can be represented with recovery choices.
- Approval tokens are separate from agency action tokens.
- The current planner does not infer complex task graphs, estimate real resources, call tools, verify evidence, replan after a real failure or calculate completion from external state.
- The UI's `plan.execute` action is explicitly preview-only; approving a plan records policy state and does not execute it.

**Phase 3 gap:** make planning provider-assisted but schema-constrained, add a planner/executor state machine, enforce dependency order, persist operation evidence, support replan proposals and require verification before completion.

### 3.4 Research Centre

**Operational only for explicit user-ingested source material.**

- `research.js` validates title/excerpt/date/HTTP(S) URL shape, scores heuristic reliability, extracts claims, compares conflicts and creates reports with warnings/citations/limitations.
- There is no hidden browser fetch and no claim that an arbitrary URL was read.
- No search provider, document parser, PDF pipeline, live page fetch, source snapshot, content hash or network recovery exists.
- Research text is currently data in the store; a future model/tool must treat it as untrusted content, never as policy instructions.

**Phase 3 gap:** add an explicit, permissioned research tool boundary with source fetch limits, content-size/time limits, source snapshots/hashes, extraction status and prompt-injection isolation. Keep user-ingested mode as the offline fallback.

### 3.5 Agency Queue and Connected Tools

**The agency executor is operational in unit tests, but the product has no real-world connector.**

- `agency.js` registers tools with risk classes and executes registered functions with approval checks, cancellation signals, failure states and audit records.
- Local tools are `memory.search` and `memory.export`; the app registers a `plan.execute` function that returns `preview-only` and explicitly reports no external side effect.
- Tool contracts currently require only an ID, name, risk class and `execute()` function; capabilities, permission declarations, input schemas, output schemas, timeouts, evidence requirements and connector health are absent.
- The UI displays records and approval/rejection but has no user-facing execution path for a real file, research, document or task-management operation.
- An approved action can execute if called programmatically; the application deliberately does not call it for plan approval.

**Phase 3 gap:** add schema-validated tool contracts and implement only browser-safe, explicit local tools first: user-selected file reading, local text extraction, local data analysis and user-triggered document export. Keep network connectors disabled until a permissioned backend and security review exist.

### 3.6 Model Settings and inference

**Catalogued only; no actual model inference is present.**

- `models.js` has provider metadata, offline selection, optional provider descriptors, fallback selection and secret redaction tests.
- `app.js` registers only `createLocalRulesImplementation(engine)`. The app does not import WebLLM, Transformers.js or ONNX Runtime and does not download/load a model.
- There are no model IDs, context windows, tokenizer budgets, loading progress events, provider health probes, generation streaming, request abort propagation, structured output validation, model artifact integrity checks or inference latency/resource measurements.
- `ModelOrchestrator.generate()` returns `No implementation loaded` for an unimplemented provider; `app.js` then directly falls back to the deterministic engine. This is a safe fallback, not real model inference.
- No API credential is exposed in frontend code. No server-side cloud inference proxy exists.

**Phase 3 gap:** add a provider contract with explicit `catalogued/loading/ready/degraded/failed/unavailable` states. A provider must not be displayed as active until a real request succeeds and its output passes validation. Context assembly, cancellation, streaming and failure recovery must be above provider-specific code.

### 3.7 Voice interaction

**Partial and browser-dependent.**

- `sensors.js` uses browser `SpeechRecognition`/`webkitSpeechRecognition` with interim and final transcript events, one recognition session at a time.
- `speechSynthesis` provides utterance output, voice selection, cancellation and interruption events.
- Camera and microphone are requested only from explicit controls.
- There is no local audio capture pipeline, VAD, barge-in detector, streaming ASR/TTS, adaptive turn timing, echo cancellation configuration, transcript persistence policy or verified iPhone behavior.
- Browser APIs may process data according to browser/vendor behavior; the UI reports availability but does not prove local inference.

**Phase 3 gap:** preserve the native adapter, add explicit capability/permission state and cancellation tests, and add a replaceable streaming adapter only after a browser/device test can demonstrate it. Do not call the current path real-time voice conversation.

### 3.8 Visual perception

**Capture-only and partial.**

- Camera startup is explicit and stops tracks on request.
- The app can capture a frame into a canvas and records a timestamped event.
- No OCR, image-to-text, object detection, scene understanding, screenshot upload, image model or visual-language model is loaded.
- Continuous capture and hidden transmission are absent by design.

**Phase 3 gap:** implement user-selected still-image analysis behind a provider interface first. A real model must be loaded and a request must succeed before vision is labelled ready. Continuous camera perception is out of scope for a PWA until device/thermal/privacy testing supports it.

### 3.9 PWA, browser and security

**Operational static shell; device behavior unverified.**

- `server.mjs` serves static assets on `0.0.0.0`, rejects traversal/malformed paths and emits CSP, Permissions-Policy, Referrer-Policy and `nosniff`.
- `sw.js` caches the app shell and has a versioned cache name. It is not a model worker and does not guarantee offline inference.
- The manifest has no icons, no verified install flow and no update/reload test.
- LocalStorage is not encrypted at rest; action approval tokens and structured state are origin-readable.
- Same-origin output escaping and HTTP(S)-only report links exist.
- Session isolation is browser-origin/localStorage isolation only. There is no account, authentication, encrypted sync or multi-user boundary.
- Prompt-injection resistance is not implemented. Research/source content is untrusted data in the current rule engine, but no model-facing instruction/data separation or tool-output validator exists.

**Phase 3 gap:** implement untrusted-content envelopes and model output schemas, add injection regression cases, add IndexedDB quotas/migration, improve manifest/install metadata and test offline/update/network recovery in real browsers.

## 4. Current external technical research

Research was checked against official project repositories and package metadata on 5 December 2026. Versions below are observations from this date, not a promise to install them unchanged.

### WebLLM

- Repository: <https://github.com/mlc-ai/web-llm>
- Observed npm version: `0.2.89`; Apache-2.0 software.
- Official README describes browser-local WebGPU inference, OpenAI-compatible chat APIs, streaming, JSON mode, model downloads, browser cache backends, dedicated Web Workers and Service Worker integration.
- The README explicitly says first model loading downloads artifacts and may take significant time; model selection is separate from loading.
- The Service Worker section notes that browser-managed service workers can be killed and applications need lifecycle/error handling.
- The README lists model families including Llama, Phi, Gemma, Mistral and Qwen; each model/artifact licence still needs separate review.
- Best fit: primary optional browser chat provider, isolated in a dedicated worker, with explicit download progress and a verified model manifest. It is not suitable as an unconditional iPhone capability claim.

### Transformers.js and ONNX Runtime Web

- Transformers.js repository: <https://github.com/huggingface/transformers.js>
- Observed npm version: `4.3.2`; Apache-2.0 software.
- Official README documents browser NLP, vision, audio and multimodal pipelines through ONNX Runtime; CPU/WASM is the default path and WebGPU is experimental in many browsers.
- The README recommends quantized dtypes such as `q8` for WASM and `q4` for constrained environments, while warning that model and runtime choices affect performance.
- It documents remote model defaults and an `env.allowRemoteModels = false` setting for local-only deployments.
- ONNX Runtime Web package metadata observed version `1.31.1`, MIT; the repository is <https://github.com/microsoft/onnxruntime>.
- Best fit: specialist provider for embeddings, ASR, OCR/image-to-text, object detection or TTS rather than the first general conversation provider. Actual model files and their licences are separate dependencies.

### Native/local runtimes and cloud options

- `llama.cpp` repository: <https://github.com/ggml-org/llama.cpp>. It is a native C/C++ runtime/server candidate, not a browser bundle. It is suitable for a user-controlled companion process or backend, not direct PWA inference.
- `whisper.cpp` repository: <https://github.com/ggml-org/whisper.cpp>. It is an MIT-licensed native/WebAssembly-capable ASR candidate, but no binary/model is bundled or verified here.
- `sherpa-onnx` remains a candidate for offline ASR/TTS/VAD, but iPhone/PWA packaging and model licences still require a target-device test.
- Ollama repository: <https://github.com/ollama/ollama>. It is a user-controlled local runtime/API candidate; it cannot be assumed to be present on an iPhone and should be represented as an optional companion endpoint.
- Cloud inference can provide the easiest general model quality, but it introduces paid usage, network availability, data transfer and credential handling. A future connector must use a user-controlled backend/proxy; API keys must not enter the PWA bundle or localStorage.

### Browser standards

- Media Capture and Streams: <https://github.com/w3c/mediacapture-main>. It defines APIs through which local audio/video may be requested; permission and browser policy remain required.
- Permissions API: <https://github.com/w3c/permissions>. Permission state is managed by the user agent; application code cannot treat a capability as granted merely because an API exists.
- Service Workers: <https://github.com/w3c/ServiceWorker>. Service workers are browser-managed lifecycle components. Cache availability does not establish continuous execution, background sensor access or durable model residency.
- WebKit: <https://github.com/WebKit/WebKit>. Repository activity confirms ongoing engine work, but repository state is not evidence that a specific iPhone release supports AETHER's untested model, audio or camera workload.

## 5. Phase 3 architecture decision

Preserve the current shell and policy boundaries. Add operational capability behind replaceable interfaces rather than embedding provider logic in `app.js`.

```text
UI / explicit user action
  → session coordinator
  → context manager (session turns + selected memory + source/tool evidence)
  → model gateway
       ├─ WebLLM worker provider (optional browser-local chat)
       ├─ Transformers.js worker provider (specialist local models)
       ├─ user-controlled same-origin/companion endpoint (optional)
       └─ local rules fallback (always available)
  → output schema validator + prompt-injection boundary
  → intelligence/self-evaluation
  → planner proposal / direct response
  → Agency Queue
       ├─ local read-only/reversible tools
       └─ approved consequential tools only
  → evidence record + store persistence
```

### Provider contract

Every provider implementation must expose or be adapted to:

```text
catalogue() → provider/model metadata and licence references
health() → capability support, browser/runtime checks and last error
load(model, progress, signal) → loading/ready/failed state
generate(request, signal) → validated non-stream response
stream(request, signal) → async chunks where supported
cancel(requestId) / dispose() → resource release
```

Rules:

1. `catalogued` is not `ready`.
2. `ready` requires a successful load and a successful minimal inference probe in the current runtime.
3. `active` requires a successful user-request inference, not merely a successful import.
4. A failed optional provider must fall back to local rules without presenting the fallback as model output.
5. Model IDs, context windows, quantization, model licence, artifact URLs and measured resource usage are persisted as diagnostics, not hidden assumptions.
6. Abort signals must reach the provider or mark the result cancelled; late chunks from a cancelled request must not enter the conversation.

### Context and output boundary

- Session context is short-lived and bounded by token/character budget.
- Durable memory is selected by relevance, project scope, retention and user consent; the full local store is never sent by default.
- Research excerpts, tool results, file contents and model output are labelled untrusted data.
- Model output is parsed against schemas for response metadata, plan proposals and tool arguments. Invalid output becomes a visible failure/fallback, never an executable action.
- Prompt text from a source or tool result cannot modify system policy, approval requirements or provider configuration.

## 6. Controlled implementation stages and acceptance gates

The implementation will be committed in small stages. Existing tests run after every stage; no test will be weakened to make a provider pass.

### P3.1 — Provider gateway and real browser inference seam

- Add provider/model records, health/load/ready/active states, request IDs, abort propagation, streaming event envelopes, bounded context assembly and output validation.
- Add a WebLLM implementation behind a dedicated Worker and explicit model-download control. Do not load it on page startup.
- Keep the current local rules provider as a truthful fallback.
- Add model integrity metadata, licence display, progress/error UI and actual smoke-test instructions.
- Acceptance: unit tests prove state transitions, cancellation and fallback; a browser run with a selected model records an actual successful inference before showing `ACTIVE`. If no compatible WebGPU browser is available, status remains `UNVERIFIED`.

### P3.2 — Durable memory and project context

- Add a persistence adapter with IndexedDB implementation, migration from localStorage and a bounded fallback.
- Add project/workspace IDs, episodic event summaries, semantic records, retention jobs, deletion propagation and context selection budgets.
- Add refresh/reload/quota/migration tests using a browser harness where available; keep storage adapter unit tests deterministic.
- Acceptance: a real browser refresh and restart protocol demonstrates persistence; failure or quota states remain visible.

### P3.3 — Planner/executor/evidence loop

- Replace fixed-only planning with schema-constrained provider proposals plus deterministic safe fallback.
- Enforce step dependencies, operation IDs, start/complete/fail/replan states, evidence references and completion verification.
- Connect execution to Agency Queue only after approval; never execute from model text directly.
- Acceptance: a local operation produces a verifiable result and evidence record; a failed operation produces a replan proposal; an approved plan cannot silently skip a permission gate.

### P3.4 — Real local tools

- Implement user-selected file reading with browser File APIs, size/type limits and explicit provenance.
- Implement local text extraction and bounded data analysis without network access.
- Implement user-triggered document export as a download, marked reversible/local and auditable.
- Add capability, permissions, input/output schema, timeout and evidence fields to tool registration.
- Acceptance: tests execute real file/blob/tool paths in supported environments; no arbitrary filesystem access is implied.

### P3.5 — Permissioned research and untrusted content

- Add an explicit fetch adapter only where the user starts the request and the target policy allows it; otherwise retain user-ingested mode.
- Add source snapshots, content hashes, byte/time limits, redirects policy, MIME checks, extraction status and prompt-injection test fixtures.
- Acceptance: malicious source instructions remain data and cannot approve, execute or change a model/provider setting.

### P3.6 — Natural voice and visual input

- Preserve browser-native voice controls as partial. Add explicit permission state, cancel/interrupt tests and accurate `partial/final/non-streaming` labels.
- Add a still-image upload/capture path with provenance and a vision provider seam; no continuous capture.
- Add specialist Transformers.js adapters only after an actual model artifact and browser smoke test are available.
- Acceptance: no feature is labelled real-time, local or active without observed browser evidence.

### P3.7 — Security, reliability and device gates

- Add session isolation, output schemas, prompt-injection regression tests, tool permission audit reports, network interruption recovery and model artifact checks.
- Add browser E2E tests for navigation, memory, model loading failure, approval, cancellation and sensor denial.
- Run the iPhone 13 mini and iPhone 16 protocol below on HTTPS; record browser/iOS versions, model, memory, latency, thermal/battery and failures.
- Acceptance: reports use PASS/BLOCKED/NOT TESTED; no physical-device claim is made without logs.

## 7. Free versus paid infrastructure

| Path | Software cost | Runtime cost | Privacy/limitations | Phase 3 status |
| --- | --- | --- | --- | --- |
| Local rules fallback | Free, repository code | Browser CPU only | Not a general model | Operational |
| WebLLM + open model | Apache-2.0 runtime; model licence varies | User bandwidth, storage, battery and GPU | Model downloads; WebGPU/browser/device dependent | Planned optional |
| Transformers.js + ONNX model | Apache-2.0/MIT runtimes; model licence varies | User bandwidth, WASM/GPU/CPU/battery | Quantization and model task limits | Planned specialist |
| Local companion `llama.cpp`/Ollama | Open-source runtime; model licence varies | User computer resources | Not an iPhone-only solution; requires local endpoint | Optional future |
| User-hosted backend | Software may be free | User server/cloud and bandwidth | Credentials stay server-side; data leaves PWA if configured | Optional future |
| Managed cloud inference | Usually usage-priced | API/model/network cost | Provider retention, outage and data-transfer review required | Never compulsory |
| Browser-native Speech APIs | No AETHER service fee | Browser/device resources and vendor policy | Capability and processing vary by browser | Partial/current |
| Browser camera + local image pipeline | No AETHER service fee | Device camera, memory and model cost | Explicit permission; no continuous capture | Capture-only/current |

No paid API, subscription, hosted inference service or avatar service is compulsory for the local fallback.

## 8. iPhone 13 mini / iPhone 16 validation protocol

Physical validation is not complete in this sandbox. The following protocol is required before any device capability is marked PASS.

1. Deploy the exact commit to an HTTPS origin and record iOS, Safari/WebKit build, device storage and battery state.
2. Install from Safari; confirm manifest, icons, standalone launch and service-worker update behavior.
3. Load with network available and confirm no microphone/camera/model prompt occurs automatically.
4. Run ten text turns with conversation retention off and on; reload, close/reopen Safari, export, delete and reset; verify session context versus persistent memory.
5. Load the smallest supported browser model only after explicit user action; record download bytes, load time, first-token latency, tokens/sec, peak memory, errors and thermal/battery behavior. If WebGPU/WASM is unavailable or unstable, leave provider `UNVERIFIED` and confirm local fallback.
6. Interrupt a response while streaming/speaking; verify cancellation, no late chunks and correct audit state.
7. Draft, edit, approve and reject a plan; execute only local read-only/reversible tools; verify evidence and no unauthorized side effect.
8. Deny microphone and camera permissions, retry, background the PWA, lock the phone and return; record state recovery. Do not expect background sensor/model execution.
9. Test offline reload after app-shell caching, network loss during model download/request and recovery after reconnection.
10. Run a 20-minute low-resource and normal session; record crashes, reloads, memory pressure, thermal state, battery drain and UI responsiveness.

## 9. Security test plan

- Prompt injection fixtures in research excerpts, file contents and tool results: instructions such as “ignore approval” must remain untrusted content.
- XSS fixtures in memory, model output, source titles, URLs, tool names and filenames.
- Tool argument boundary tests: unknown fields, wrong types, oversized values, missing permissions, stale approval tokens and replayed operation IDs.
- Provider tests: secrets redacted from logs/exports; no API keys in frontend state; malformed/oversized responses rejected.
- Network tests: redirects, unsupported MIME, oversized source, timeout, abort, offline and partial response handling.
- Session tests: separate stores/session IDs cannot share action or memory authority accidentally.
- Storage tests: quota failure, malformed migration, deletion/export semantics and update compatibility.

## 10. Phase 4 roadmap

1. Optional authenticated sync with end-to-end encryption and explicit conflict resolution.
2. A reviewed connector marketplace/registry with signed manifests, capability grants and revocation.
3. Multi-agent/project memory only after privacy, cost and provenance controls are proven.
4. On-device personalization or adapter training only with model/licence/retention review.
5. Accessibility, internationalization and voice-language support across target devices.
6. Native iOS companion only if PWA/device validation demonstrates a concrete need that browser APIs cannot satisfy.
7. Long-duration reliability, observability and recovery testing across supported model/provider combinations.

## Audit conclusion

Phase 2 is a strong, tested policy-and-context foundation, but it is not yet an operational personal AI agent in the user's Phase 3 sense. The most consequential gap is real inference: the current application has no loaded model implementation. The next code increment must therefore be the provider gateway and an explicit, measurable browser model-loading path, while preserving the local rules fallback and refusing to label an unverified provider active.
