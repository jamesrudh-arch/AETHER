# Dependency, licence and cost register

Checked for this delivery on 6 December 2026. The runtime has no compulsory paid service. The browser shell remains vanilla JavaScript, while the locked WebLLM package is an optional real-inference adapter that must be installed from `package-lock.json`.

| Component | Role | Source / licence | Model or asset licence | Network / cost | Status and limitation |
| --- | --- | --- | --- | --- | --- |
| Browser DOM, IndexedDB, Web Storage, Cache Storage, StorageManager, MediaDevices, Speech Recognition, Speech Synthesis | UI, durable local persistence, cache/storage diagnostics and opt-in browser sensors | Platform APIs; browser/vendor terms apply | None bundled | No AETHER service cost; browser may apply its own processing/privacy policy | IndexedDB is the primary current-plus-previous snapshot backend; quota/private-mode/error classification, storage estimates, camera switching, microphone mute and page-lifecycle cleanup are implemented, while physical browser/device behavior remains evidence-gated |
| Node.js built-ins (`node:http`, `node:fs/promises`, `node:test`) | Static server and tests | Node.js distributed under Node.js licence / bundled third-party notices | None | Local only | Used for the developer server and deterministic tests |
| Browser/Node Web Crypto API (`crypto.subtle`, `crypto.getRandomValues`) | Authenticated-sync identity proofs, P-256 ephemeral agreement, HKDF-SHA-256, AES-256-GCM and SHA-256 contract; M2 non-extractable identity/device key generation/validation; M3 in-process handshake/session confirmation; M4 device-bound outbox-key derivation and encrypted local records | Platform implementation; browser/vendor security and compatibility terms apply | None bundled | No AETHER service cost; secure-context and supported-browser requirements apply to deployment | M1/M2/M3/M4 use established primitives; M4 adds no custom cipher and does not claim transport, server authorization, hardware-backed status or production E2EE acceptance |
| `src/core/secure-key-store.js` | Dedicated `aether-secure-keyring-v1` IndexedDB adapter (schema v2) for non-extractable identity/device keys, public-only lifecycle markers, local rotation/invalidation/deletion handling and fail-closed recovery | Project source; Web Platform APIs | None | Local only | Separate from `src/core/persistence.js`; no localStorage/memory fallback for private keys, no hardware-backed claim, no network or sync enablement; browser/device behavior remains unverified |
| `src/core/secure-session.js` | In-process M3 client/server authenticated handshake, M2 outcome mapping, authorization callback, encrypted finished confirmation, lifecycle, sequence and replay state | Project source; existing Web Crypto helpers | None | Local only | No network, IndexedDB ownership, connector, enrollment, Phase 4A mutation or production transport; private handles remain in non-enumerable/private session context |
| `src/core/encrypted-outbox.js` | M4 separate durable local record/outbox boundary with M1 AES-GCM encryption, M2 device-generation-derived non-extractable key, authenticated metadata, corruption detection, bounds and interruption recovery | Project source; existing Web Crypto helpers and IndexedDB | None | Local only | No ordinary-state fallback, M3 session-secret persistence, fetch/WebSocket/enrollment, remote receipt or synchronization enablement; browser/device quota/termination evidence remains unverified |
| `fake-indexeddb@6.2.9` | Deterministic Node tests for ordinary snapshot persistence, M2 secure keyring and M4 encrypted-outbox restart/corruption/failure/recovery fixtures | Apache-2.0 | None | Dev-only, local | Does not claim real browser key/outbox persistence, quota/private-mode behavior, hardware-backed security or device behavior; browser evidence remains separate |
| CSS / vanilla ES modules | UI, state wiring, intelligence workspaces and avatar prototype | Project source; no third-party package | No external avatar asset | Local only | Implemented in this repository |
| `@mlc-ai/web-llm@0.2.89` and its locked dependency tree | Real browser-local WebGPU LLM loading, chat completion streaming and interruption | Apache-2.0 package; dependency licences must be reviewed from package metadata | No weights bundled; each selected model has a separate model licence | Free/open software; model download bandwidth, browser cache, VRAM, thermal and battery costs remain | Installed and adapter-wired; repaired genuine authorized desktop evidence is preserved under `docs/real-webllm-evidence/47707574234/`; this sandbox cannot reproduce it; explicit user action required |
| WebLLM model artifacts | Selected browser-local model weights and runtime assets | Hosted by the model distribution repositories | Model licence must be checked before use | Downloaded on explicit load; network/data cost may apply | Phase 3.5 candidate: Llama 3.2 1B q4f16; catalogue reports 879.04 MB VRAM and 4096 context; repaired genuine authorized desktop download/load/inference evidence is preserved under `docs/real-webllm-evidence/47707574234/`, but the artifacts are not bundled or reproducibly loaded in this sandbox |
| Local rules/provider registry | Offline conversation fallback and replaceable model boundary | Project source; no third-party package | No model weights | Local only | Active after validated deterministic requests; not a general language model |
| Server-managed OpenAI-compatible adapter | Optional same-origin `/api/inference` gateway to a configured upstream | Project source; endpoint/model protocol varies | User/server model licence applies | User-hosted infrastructure may be free or paid; no frontend credential path | Registered in the shell but network policy is off by default; server validation, timeout, rate-limit and SSE boundary tests exist; server configuration is still required |
| WebLLM/Transformers.js catalogue entries | Candidate browser-local task providers | Apache-2.0 software repositories; each model licence must be checked | No Transformers.js weights bundled | Free software; model download/storage cost and device limits remain | Transformers.js remains catalogue-only; WebLLM is the only real adapter in this increment |
| Research source ledger | User-ingested provenance and evidence comparison | Project source; no third-party package | User supplies source excerpts | Local only; no hidden fetch | Active and tested; reliability is heuristic, not verification |
| Agency tool boundary | Local tool registry, previews, approvals and audit trail | Project source; no third-party package | No external connector assets | Local only; no side-effect connector | Active and tested; approval is not execution |
| PWA Service Worker / Web Manifest | App-shell caching and install metadata | Web platform APIs | None | Cache is local; HTTPS/browser policy required for production use | Implemented, including the persistence module; optional WebLLM package/model artifacts are not guaranteed offline |

## Phase 3.5 model investigation

The installed `@mlc-ai/web-llm@0.2.89` catalogue was inspected without downloading model artefacts. The selected initial candidate is `Llama-3.2-1B-Instruct-q4f16_1-MLC`: `low_resource_required: true`, catalogue VRAM estimate `879.04 MB`, context window `4096`. The q4f32 sibling reports `1128.82 MB`; `SmolLM2-360M-Instruct-q4f16_1-MLC` reports `376.06 MB` but is not wired into the existing provider descriptor and has no device/quality/licence evidence in this audit. These are catalogue values, not iPhone or desktop measurements. The upstream model licence must be reviewed before commercial use; no commercial-use permission is inferred from the Apache-2.0 WebLLM package licence.

This local Debian sandbox has no browser/WebGPU runtime available to download or execute the selected model. Authorized external macOS evidence did load and validate the selected model; model artefacts remain unbundled locally, and the provider remains catalogued until a real model load and validated response occurs in the current browser runtime.

## Free versus paid infrastructure

- **Free-first path:** local rules, browser storage, the vanilla shell, WebLLM software and a user-owned compatible device. The selected model artefacts can be downloaded without an AETHER subscription, but bandwidth, storage, battery and device limits are real costs.
- **Optional self-hosted path:** a user-owned OpenAI-compatible gateway and local model runtime. The adapter keeps credentials server-side, but the user pays hardware, electricity, hosting, bandwidth and maintenance costs.
- **Paid hosted path:** a future connector could use a commercial inference provider, but it would require a server-side secret boundary, explicit privacy consent, cost controls, rate limits and provider-specific terms. No such provider is connected here.
- **No hidden paid fallback:** when WebLLM is unavailable or fails, AETHER returns to deterministic local rules rather than silently calling a paid service.

## Not included by design

- No frontend OpenAI, Anthropic, Google, Z.ai, Arena or other hosted language-model API key.
- No upstream remote service is bundled or mandatory; the optional same-origin gateway requires explicit server configuration and network policy.
- No hosted vector database.
- No downloaded Whisper, sherpa-onnx, Core ML, MLX, llama.cpp, object detection, pose, face recognition or TTS model.
- No third-party avatar, voice, face, dataset or stock image asset.
- No analytics, tracking, remote logging or background sensor service.

## Free-first follow-up candidates

These are investigation targets only, not silently adopted dependencies:

- `sherpa-onnx` or WhisperKit for on-device ASR after iPhone/browser compatibility and model licences are verified.
- Core ML / Vision for a native iOS perception phase, subject to an actual Mac/Xcode or verified remote build environment.
- SQLite or IndexedDB for larger structured memory workloads.
- A separately licensed open-weight TTS model for local speech output where model size and latency fit the target device.
- A separately evaluated avatar stack only after its model, asset and commercial-use licences are reviewed.

Every follow-up requires a licence check for the software, model weights, voice, dataset and assets separately. “Open source” alone is not sufficient evidence that all parts are free for every use.
