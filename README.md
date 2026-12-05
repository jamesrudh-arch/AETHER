# AETHER · Local Runtime

AETHER is a free-first, local-first browser workspace for the PROJECT AETHER blueprint. This first runnable build prioritises a coherent, inspectable core over pretending that browser APIs are equivalent to a full multimodal AI stack.

## What is actually implemented

- Responsive desktop/mobile UI designed for Mobile Safari and an iPhone-sized viewport.
- Event-driven runtime state machine with `IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `INTERRUPTED` and `ERROR` states.
- Deterministic local dialogue adapter with explicit intent handling for greetings, status, memory commands and plan drafts. No hosted model or API key is required.
- Structured intelligence analysis for claims, assumptions, interpretations, unknowns, evidence links, contradictions and self-critique. The analysis is inspectable and does not turn confidence into proof.
- Structured local memory records with class, provenance, confidence, timestamp, edit, deletion, export and restart persistence.
- Bounded typed event trail with timestamp, source, confidence and status.
- Optional browser Speech Recognition and Speech Synthesis integration when exposed by the browser. Permission is requested only after the user presses the microphone button.
- Optional camera capture after an explicit button press. Frames can be sampled locally, but no object-detection model is bundled; the UI says so.
- CSS digital-human prototype with state-based gaze/blink/mouth motion. It is explicitly not phoneme/viseme-driven yet.
- Plan drafting that pauses at an approval boundary instead of executing external actions.
- PWA manifest and service worker for app-shell caching where browser policy allows it.
- JSON export and destructive reset controls.

The Diagnostics view is the source of truth for implemented, partial, blocked and not-connected capabilities.

## Run locally

Requirements: Node.js 18+ (only built-in Node modules are used).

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
src/core/models.js         provider registry and fallback orchestration
src/core/personality.js    response modes and continuity signals
src/core/engine.js         deterministic local dialogue and retrieval adapter
src/core/intelligence.js   claims, evidence, contradictions and self-critique
src/core/sensors.js        opt-in browser microphone, speech and camera APIs
src/core/runtime.js        validated runtime states and transitions
scripts/build.mjs          dependency-free production shell check
server.mjs                 zero-dependency static server
package.json               scripts and project metadata
package-lock.json          reproducible npm lockfile
sw.js                      app-shell service worker
manifest.webmanifest       PWA metadata
tests/core.test.mjs        deterministic unit tests
ARCHITECTURE.md            module and event design
DEPENDENCIES.md            dependency/licence/cost register
TEST_REPORT.md             evidence-based test status
CHANGELOG.md               recoverable delivery notes
```

## Data and privacy

The runtime stores state under the `aether-local-runtime-v1` localStorage key. It does not send conversation, memories or captured frames to a server. Browser Speech Recognition and Speech Synthesis are platform APIs and may have browser-specific processing policies; the Diagnostics view reports availability, and the app does not silently treat them as local inference.

Use **Download JSON backup** before resetting. Camera and microphone are off on load. A closed or backgrounded iPhone session cannot be treated as continuous monitoring.

## Export / backup

Use Settings → Download JSON backup. The generated file contains the current messages, memories, events, tasks, settings and diagnostics. Keep it outside the repository if it contains private information.

## Current boundary

This is a runnable Phase 1–3 core with opt-in browser sensor adapters and an honest avatar prototype. It is not yet a hosted LLM, production ASR/VAD stack, object/pose model, full-duplex echo-cancelled voice agent, phoneme-synchronised human avatar or native iOS application. See [TEST_REPORT.md](TEST_REPORT.md) and [DEPENDENCIES.md](DEPENDENCIES.md) before treating any capability as verified.
