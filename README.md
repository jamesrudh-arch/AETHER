# AETHER · Local Runtime

AETHER is a free-first, local-first browser workspace for the PROJECT AETHER blueprint. The application keeps the working Phase 1/2 shell and adds Phase 3 provider plumbing without presenting catalogued or preview-only capability as operational.

## What is actually implemented

- Responsive desktop/mobile UI designed for Mobile Safari and an iPhone-sized viewport.
- Event-driven runtime state machine with `IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `INTERRUPTED` and `ERROR` states.
- Deterministic local dialogue adapter with explicit intent handling for greetings, status, memory commands and plan drafts. No hosted model or API key is required for the fallback.
- A provider gateway with bounded context assembly, untrusted memory/evidence delimiters, response validation, provider runtime states, health checks, streaming callbacks, cancellation and safe fallback.
- A real WebLLM/WebGPU adapter behind an explicit Settings → Model Settings → Load control. It lazy-loads `@mlc-ai/web-llm`, downloads a selected model only after that action, and is marked active only after an actual inference request succeeds. This environment has not verified a browser WebGPU load or inference.
- A server-managed OpenAI-compatible adapter seam that deliberately accepts no frontend API key. It is not connected to the static server; use a user-controlled same-origin gateway/backend when this boundary is enabled.
- Structured intelligence analysis for claims, assumptions, interpretations, unknowns, evidence links, contradictions and self-critique. The analysis is inspectable and does not turn confidence into proof.
- Structured local memory records with class, provenance, confidence, timestamp, edit, deletion, export and restart persistence.
- Bounded typed event trail with timestamp, source, confidence and status.
- Optional browser Speech Recognition and Speech Synthesis integration when exposed by the browser. Permission is requested only after the user presses the microphone button.
- Optional camera capture after an explicit button press. Frames can be sampled locally, but no object-detection model is bundled; the UI says so.
- CSS digital-human prototype with state-based gaze/blink/mouth motion. It is explicitly not phoneme/viseme-driven yet.
- Plan drafting that pauses at an approval boundary instead of executing external actions.
- Auditable agency tool registry with read-only, reversible, consequential and irreversible risk classes; Phase 2 only connects local preview-safe tools.
- Evidence-limited Research Centre for explicit source ingestion, reliability heuristics, conflict comparison and insufficient-evidence reports.
- Intelligence Activity workspace exposing claims, evidence, contradictions, response mode, continuity and self-evaluation.
- Task Planner, Research Centre, Agency Queue, Connected Tools and Model Settings are integrated into the same responsive shell.
- PWA manifest and service worker for app-shell caching where browser policy allows it.
- JSON export and destructive reset controls.

The Diagnostics view and the Intelligence/Agency/Research/Model Settings workspaces are the source of truth for implemented, partial, blocked and not-connected capabilities.

## Run locally

Requirements: Node.js 18+. `npm ci` installs the locked optional WebLLM runtime used by the explicit browser-model adapter; no model weights are bundled and no paid service is required.

```bash
npm ci
npm run build
npm test
npm run check
npm run dev
```

Then open `http://localhost:4173`. The server binds to `0.0.0.0` so it can be surfaced by a preview proxy:

```bash
PORT=4173 npm run dev
```

For an iPhone, use an HTTPS deployment or the Arena live preview URL. Mobile Safari will not grant microphone/camera access to an insecure remote origin. The development server itself does not terminate HTTPS.

WebLLM model loading is deliberately separate from ordinary startup. It requires a browser with WebGPU, a compatible device budget, access to the model artifact hosts allowed by the deployment CSP, and a user click. A failed load leaves the deterministic local provider available and does not mark WebLLM active.

## Project map

```text
index.html                 responsive application shell
styles.css                 visual system and responsive layout
src/app.js                 UI orchestration and runtime wiring
src/core/id.js             IDs, timestamps and display helpers
src/core/agency.js         typed tools, risk classes and audit records
src/core/store.js          local persistence and typed record lifecycle
src/core/memory.js         weighted retrieval, retention and conflict resolution
src/core/planner.js        inspectable plans, dependencies and recovery
src/core/research.js       source ingestion, comparison and evidence reports
src/core/models.js         provider registry, runtime state and fallback gateway
src/core/context.js        bounded context assembly and output validation
src/core/providers/webllm.js real WebLLM/WebGPU lazy-load and streaming adapter
src/core/providers/remote.js server-managed remote adapter without frontend secrets
src/core/personality.js    response modes and continuity signals
src/core/engine.js         deterministic local dialogue and retrieval adapter
src/core/intelligence.js   claims, evidence, contradictions and self-critique
src/core/sensors.js        opt-in browser microphone, speech and camera APIs
src/core/runtime.js        validated runtime states and transitions
scripts/build.mjs          production shell/module validation
server.mjs                 hardened static server
package.json               scripts and locked runtime dependency metadata
package-lock.json          reproducible npm lockfile
sw.js                      app-shell service worker
manifest.webmanifest       PWA metadata
tests/*.test.mjs           deterministic unit and boundary tests
ARCHITECTURE.md            module and event design
DEPENDENCIES.md            dependency/licence/cost register
TEST_REPORT.md             evidence-based test status
CHANGELOG.md               recoverable delivery notes
PHASE3_AUDIT.md            capability audit and staged acceptance gates
```

## Data and privacy

The runtime stores state under the `aether-local-runtime-v1` localStorage key. It does not send conversation, memories or captured frames to a server during ordinary local operation. The static server emits a same-origin Content Security Policy, `nosniff`, `Permissions-Policy` and `no-referrer` headers, but LocalStorage is not encrypted at rest and HTTPS is still required for a production deployment. Browser Speech Recognition and Speech Synthesis are platform APIs and may have browser-specific processing policies; the Diagnostics view reports availability, and the app does not silently treat them as local inference.

WebLLM model artefacts are fetched only after the explicit model-load action and may be cached by the browser. A model provider is not labelled active until a real inference response passes validation. The default local rules provider remains available if WebGPU, model download, model memory, CSP, network or inference fails. External provider credentials are not accepted into AETHER frontend state; the remote adapter expects authentication to be handled by a user-controlled server-side gateway.

Conversation retention is off by default: current turns are usable in the live session but are not written to the persisted browser snapshot unless **Retain conversation history** is enabled. An explicit **Download JSON backup** includes the current session by user request. Camera and microphone are off on load. A closed or backgrounded iPhone session cannot be treated as continuous monitoring.

## Export / backup

Use Settings → Download JSON backup. The generated file contains the current messages, memories, events, tasks, settings and diagnostics. Keep it outside the repository if it contains private information.

## Current boundary and Phase 3 roadmap

Phase 3.1 now has an operational provider gateway and a real browser model adapter implementation, but browser WebGPU/model inference is not verified in this development environment. The default provider remains deterministic local rules until a user explicitly loads WebLLM and a successful inference is observed. The memory store is still browser-local LocalStorage, research is user-ingested only, agency approval records policy decisions without executing external side effects, and browser-native speech/camera remain primitives rather than full ASR/TTS/vision understanding.

It is not yet a production ASR/VAD stack, object/pose model, full-duplex echo-cancelled voice agent, phoneme-synchronised human avatar, native iOS application or connected external tool suite. See [TEST_REPORT.md](TEST_REPORT.md), [DEPENDENCIES.md](DEPENDENCIES.md) and [PHASE3_AUDIT.md](PHASE3_AUDIT.md) before treating any capability as verified.

Remaining Phase 3 priorities:

1. Add persistent semantic/episodic/project memory on an IndexedDB boundary with migration, export/deletion and browser restart/network-interruption tests.
2. Connect planner steps to real modular tools with dependency scheduling, verifiable completion evidence, recovery and replanning; retain plan and agency approvals.
3. Add reviewed research/files/documents/task/application connectors with isolation and prompt-injection tests.
4. Add local/offline ASR, VAD and TTS adapters behind the existing sensor/provider seams, then test them on target iPhone hardware.
5. Add a reviewed connector backend for selected tools; keep credentials server-side and preserve previews, approval tokens, cancellation and audit records.
6. Add browser automation and physical-device regression gates for offline reload, permission denial, backgrounding, resource use and accessibility.

No simulated capability should be promoted to operational status without direct evidence and a corresponding test or device report.
