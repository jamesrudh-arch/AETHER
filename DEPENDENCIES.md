# Dependency, licence and cost register

Checked for this delivery on 5 December 2026. The runtime intentionally has no npm runtime dependency and no compulsory paid service.

| Component | Role | Source / licence | Model or asset licence | Network / cost | Status and limitation |
| --- | --- | --- | --- | --- | --- |
| Browser DOM, Web Storage, MediaDevices, Speech Recognition, Speech Synthesis | UI, persistence and opt-in browser sensors | Platform APIs; browser/vendor terms apply | None bundled | No AETHER service cost; browser may apply its own processing/privacy policy | Used when exposed by the current browser; feature detection and status reporting are implemented |
| Node.js built-ins (`node:http`, `node:fs/promises`, `node:test`) | Static server and tests | Node.js distributed under Node.js licence / bundled third-party notices | None | Local only | Used for the zero-dependency developer server and deterministic tests |
| CSS / vanilla ES modules | UI, state wiring, intelligence workspaces and avatar prototype | Project source; no third-party package | No external avatar asset | Local only | Implemented in this repository |
| Local rules/provider registry | Offline conversation fallback and replaceable model boundary | Project source; no third-party package | No model weights | Local only | Active and tested; not a general language model |
| WebLLM / Transformers.js descriptors | Candidate browser-local model providers | Apache-2.0 software repositories; each model licence must be checked | No weights bundled | Free software; model download/storage cost and device limits remain | Catalogued only; not loaded or benchmarked in this build |
| Research source ledger | User-ingested provenance and evidence comparison | Project source; no third-party package | User supplies source excerpts | Local only; no hidden fetch | Active and tested; reliability is heuristic, not verification |
| Agency tool boundary | Local tool registry, previews, approvals and audit trail | Project source; no third-party package | No external connector assets | Local only; no side-effect connector | Active and tested; approval is not execution |
| PWA Service Worker / Web Manifest | App-shell caching and install metadata | Web platform APIs | None | Cache is local; HTTPS/browser policy required for production use | Implemented as an enhancement, not a requirement for first launch |

## Not included by design

- No OpenAI, Anthropic, Google, Z.ai, Arena or other hosted language-model API.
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
