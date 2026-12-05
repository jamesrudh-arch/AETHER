# AETHER Phase 2 technical audit and implementation plan

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Audited commit: `f94c3b6e477d34b752b97abfaf9dcac64c521f5f`
Repository: https://github.com/jamesrudh-arch/AETHER

This audit was completed before Phase 2 implementation. The existing application is preserved; Phase 2 extends its adapters and state model instead of replacing the runtime.

## 1. Existing system inventory

| Area | Current implementation | Evidence | Phase 2 decision |
| --- | --- | --- | --- |
| Application shell | Dependency-free static ES-module SPA served by `server.mjs`; responsive desktop/mobile CSS | `index.html`, `styles.css`, `server.mjs` | Keep the shell and add views incrementally |
| Runtime state | `IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `INTERRUPTED`, `REACTING`, `ERROR`, `DISCONNECTED` with transition validation | `src/core/runtime.js`, `src/app.js` | Keep; add intelligence lifecycle and recovery events without hiding the current state |
| Conversation | `LocalDialogueEngine` uses keyword intent matching and deterministic templates | `src/core/engine.js` | Keep as the no-network fallback; wrap it behind a model/provider interface and add structured analysis |
| Memory | JSON state persisted in localStorage; semantic/episodic/procedural/environmental/reflective records; basic token-overlap retrieval | `src/core/store.js`, `src/core/engine.js` | Add relevance, recency, importance, retention, provenance, conflict links and search diagnostics |
| Planning | Four fixed steps generated from a phrase; task status begins at `awaiting-approval` | `src/core/engine.js`, `src/core/store.js`, Diagnostics agency queue | Replace fixed steps with inspectable plans, dependencies, criteria, risks, editing and failure recovery |
| Agency | Approval/rejection records exist; approval intentionally has no side effect; no tool registry or executor | `src/app.js`, `index.html` | Add typed tool/action registry and auditable local execution boundary; keep external actions unavailable by default |
| Research | Not implemented; no sources, citations, fetch provider, comparison or report model | No research module or view | Add source records, reliability assessment, conflict comparison and manual/paste-first report generation; no fabricated web results |
| Self-evaluation | Confidence is a numeric field; no evidence ledger, contradiction detector or critique pass | `src/core/store.js`, `src/core/engine.js` | Add pure claim/evidence evaluation and attach an evaluation object to important outputs |
| Model orchestration | No model/provider abstraction; no model dependency or API key | `package.json`, `src/core/engine.js` | Add provider contract and model registry. Local rules is the only enabled provider; optional models remain opt-in descriptors |
| Personality | A few fixed greetings/status responses; personality setting is stored but not used for response planning | `src/core/engine.js`, `src/core/store.js` | Add response mode/verbosity and continuity signals without pretending the local rules engine is a general LLM |
| Sensors | Browser Web Speech Recognition/Speech Synthesis and explicit camera capture; no VAD, local ASR, vision model or background capture | `src/core/sensors.js` | Keep adapters; add capability reporting and provider seams rather than claiming unsupported inference |
| PWA | Manifest and service worker cache app shell; cache versioned; no offline data migration or model cache | `manifest.webmanifest`, `sw.js` | Keep; add model/data cache policy documentation and network interruption state |
| Security/privacy | No server or API key; state is cleartext localStorage; no encryption or credentials | `src/core/store.js`, `DEPENDENCIES.md` | Add privacy classification, export/delete controls and never accept secrets in frontend state. Encryption requires a separately designed key lifecycle |
| Tests | Six Node tests for intent, retrieval, store lifecycle, export, state transitions and approval status | `tests/core.test.mjs` | Preserve and expand pure module tests plus server smoke checks; UI/sensor tests remain environment-dependent |

## 2. Defects and constraints found

### Intelligence

The current dialogue engine is transparent but shallow: it can recognise a few phrases, retrieve overlapping memory tokens and draft one fixed plan. It cannot represent facts versus assumptions, explain evidence, detect contradictions, critique an answer, or recover from an incomplete task. The replacement must keep the deterministic fallback and make its uncertainty explicit.

### Memory

Memory records have timestamps and confidence, but retrieval is only token overlap. There is no relevance/importance/recency weighting, retention expiry, source hierarchy, conflict set, access tracking, correction history or distinction between a user statement and a model inference. `localStorage` is synchronous, quota-limited, and not encrypted. Phase 2 will keep it as the source of truth for this PWA while exposing the migration seam for IndexedDB/SQLite WASM.

### Agency

The current approval queue is safe because it executes nothing, but it is not yet an agency system. There is no typed tool contract, action risk class, dry-run result, cancellation token, undo record or execution audit. Phase 2 will implement local, reversible tools only and reject unregistered/consequential operations before execution.

### Research

A browser-only PWA cannot assume arbitrary cross-origin web fetching will work. The research centre will therefore accept user-provided URLs, titles, excerpts and notes, preserve provenance, compare source claims, and expose a provider interface for a future same-origin/server proxy. It will never invent a fetched result or claim a URL was read when it was not.

### Browser and iPhone constraints

- Camera and microphone require a secure origin and explicit permission through browser APIs; permission state is controlled by the user agent.
- Mobile Safari may suspend or terminate pages, workers and media tracks when backgrounded, closed, locked or under resource pressure. A service worker is event-driven and may be shut down; it is not a continuous sensor process.
- Web Speech Recognition and Speech Synthesis availability/behaviour varies by browser and may involve browser-managed processing. They are not equivalent to an on-device model.
- WebGPU/WASM model loading requires downloading model artifacts, can consume substantial storage/memory, and needs feature detection plus a low-resource fallback. A PWA should not load an LLM, ASR, TTS and vision model simultaneously without device profiling.
- A physical iPhone 13 mini, Mobile Safari sensor permissions and sustained thermal/battery behaviour are not available in this environment; those results remain unverified.

## 3. Current free/open model investigation

The following official repositories and package registries were inspected on 5 December 2026. Software licences do not automatically cover downloaded model weights, voices or datasets.

| Candidate | Current observed reference | Licence observed | Feasible role | Decision |
| --- | --- | --- | --- | --- |
| WebLLM | https://github.com/mlc-ai/web-llm, npm `@mlc-ai/web-llm` `0.2.89` | Apache-2.0 package/repository | Browser WebGPU LLM with streaming, JSON generation and worker/service-worker examples | Add as an optional provider seam later; do not bundle model artifacts into Phase 2 |
| Transformers.js | https://github.com/huggingface/transformers.js, npm `@xenova/transformers` `2.17.2` | Apache-2.0 | Browser ONNX tasks: embeddings, classification, vision and audio; WASM CPU or experimental WebGPU | Good optional specialist adapter; quantization and model licence must be selected per task |
| ONNX Runtime Web | https://github.com/microsoft/onnxruntime, npm `onnxruntime-web` `1.31.1` | MIT package | Low-level browser ONNX runtime for specialist models | Keep behind a future perception adapter, not a direct Phase 2 dependency |
| sherpa-onnx | https://github.com/k2-fsa/sherpa-onnx, release `v2.0.3` | Apache-2.0 repository | Offline ASR, TTS, VAD, diarisation and WebAssembly/iOS targets | Strongest speech investigation candidate; model files and iOS packaging still need separate checks |
| whisper.cpp | https://github.com/ggml-org/whisper.cpp, release `v1.9.6` | MIT repository | Quantized ASR, VAD, iOS/Core ML and WebAssembly examples | Strong native/iOS candidate; browser integration needs WASM packaging and model downloads |
| llama.cpp | https://github.com/ggml-org/llama.cpp, release `v1.1.1` | MIT repository | Quantized local LLM runtime, including mobile/native paths and an OpenAI-compatible server | Native/companion-runtime candidate; not directly added to a browser-only PWA |
| Qwen3 family | https://github.com/QwenLM/Qwen3 | Model card/weight licence must be checked per Hugging Face artifact | Candidate small instruct/reasoning models for an optional local or server provider | No weights bundled; do not infer model licence from the code repository |
| SQLite WASM | https://github.com/sqlite/sqlite-wasm, npm `@sqlite.org/sqlite-wasm` `3.54.1-build1` | Package reports `Apache-2.0`; SQLite licensing/notice must be reviewed separately | Larger structured memory source of truth in a future phase | Keep localStorage for Phase 2 compatibility; document IndexedDB/SQLite migration |

### Research basis consulted

- W3C Media Capture and Streams: https://github.com/w3c/mediacapture-main
- W3C Permissions API: https://github.com/w3c/permissions
- W3C Service Workers: https://github.com/w3c/ServiceWorker
- WebKit project: https://github.com/WebKit/WebKit
- WebLLM README and cache/worker documentation: https://github.com/mlc-ai/web-llm
- Transformers.js README and WebGPU/quantization guidance: https://github.com/huggingface/transformers.js
- sherpa-onnx platform/model documentation: https://github.com/k2-fsa/sherpa-onnx
- whisper.cpp iOS, WebAssembly, VAD and Core ML documentation: https://github.com/ggml-org/whisper.cpp
- llama.cpp model/runtime documentation: https://github.com/ggml-org/llama.cpp

## 4. Phase 2 implementation plan

Each stage has a separate checkpoint and test gate. No stage may silently remove the existing fallback.

### Stage 1 — audit and contracts

- Record this audit and plan.
- Freeze current behaviour with regression tests.
- Define common interfaces: evidence, claims, memories, plans, research sources, providers and actions.

**Gate:** existing six tests still pass; repository remains runnable.

### Stage 2 — Intelligence Core

- Add pure claim/evidence representation.
- Classify user statements as fact, assumption, interpretation, question or unknown.
- Add contradiction detection for structured claims and memory candidates.
- Add self-critique/evaluation: evidence coverage, unsupported assumptions, conflicts and calibrated confidence.
- Attach an inspectable analysis record to important local responses.

**Gate:** fixtures for facts/assumptions/unknowns, contradictions, evidence coverage and critique.

### Stage 3 — Memory Engine

- Add weighted contextual retrieval using lexical overlap, recency, importance, confidence, type and access history.
- Add retention policy, provenance, source strength and conflict groups.
- Add correction/supersession instead of destructive silent replacement.
- Keep edit/delete/export controls and migration from existing v1 records.

**Gate:** retrieval ranking, conflict resolution, correction history, retention and persistence tests.

### Stage 4 — Planning Engine

- Generate inspectable objective, requirements, alternatives, risks, dependencies, resources and completion criteria.
- Add editable plan/step status, pause/cancel/retry and failure recovery.
- Preserve approval status and connect plan validation to self-evaluation.

**Gate:** complex task fixture, dependency ordering, plan modification, failure recovery and approval tests.

### Stage 5 — Knowledge and Research Engine

- Add source records and provider contract.
- Implement paste/manual-source ingestion and structured extraction without claiming network access.
- Compare claims across sources, score reliability heuristically, flag conflicts and generate a cited local report.
- Add a future same-origin fetch adapter seam; no arbitrary client-side CORS promise.

**Gate:** source validation, conflicting evidence, stale/unknown dates and insufficient-evidence tests.

### Stage 6 — Model Orchestration

- Add model/provider registry and capability descriptors.
- Keep `local-rules` enabled; allow optional adapters to report unavailable until installed/configured.
- Store no API keys in the frontend. Remote providers must use a user-controlled same-origin backend or explicit server configuration.
- Route tasks by capability/cost/privacy and expose the choice in Diagnostics/Settings.

**Gate:** provider switching, unavailable-provider fallback, timeout/error recovery and no-secret-in-bundle tests.

### Stage 7 — Agency integration

- Add read-only/reversible/consequential/irreversible action classes.
- Add typed tool registry, dry-run previews, approval tokens, cancellation and audit records.
- Implement only local reversible tools in this PWA: memory operations, export and plan state changes.
- Reject unknown or consequential actions without approval.

**Gate:** rejected actions, approval expiry/mismatch, tool failure recovery and audit completeness.

### Stage 8 — Personality and conversation

- Use structured context and evaluation results to select concise/explanatory/clarifying response modes.
- Preserve user-configured style without changing factual status or evidence labels.
- Improve continuity and avoid repetitive templates while keeping local fallback honest.

**Gate:** context retention, uncertainty wording and personality regression tests.

### Stage 9 — Interface integration

- Add Intelligence Activity, Task Planner, Research Centre, Connected Tools and Model Settings areas.
- Expand existing Memory, Agency, Diagnostics, Privacy and Conversation areas rather than duplicating state.
- Keep mobile layout usable; heavy model work must be optional and worker-backed.

**Gate:** route smoke checks, keyboard/accessibility checks and state-to-UI rendering tests where possible.

### Stage 10 — security and regression

- Validate input limits, safe rendering, export/delete semantics, cache versioning and error recovery.
- Run all automated checks and static HTTP checks.
- Update `TEST_REPORT.md` with measured results and explicitly unverified device/browser tests.

**Gate:** `npm ci`, `npm run build`, `npm test`, `npm run check`, live server and remote GitHub verification.

## 5. Phase 2 success definition

Phase 2 is complete when AETHER can demonstrate, using deterministic fixtures and an inspectable UI:

1. A request is represented as context, claims, assumptions and unknowns rather than a template-only reply.
2. Relevant memories are retrieved with reasons, provenance and retention status.
3. Conflicting memories/evidence are surfaced instead of silently resolved.
4. A multi-step plan includes dependencies, risks and completion criteria and can be edited.
5. A research report contains only ingested source material, source references, reliability notes and explicit uncertainty.
6. Every important output has a self-evaluation record that distinguishes confidence from verification.
7. Every proposed action is classified and either safely executed locally or stopped at approval.
8. The local fallback remains usable without a network, paid provider or model download.
