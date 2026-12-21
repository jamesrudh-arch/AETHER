# AETHER · Local Runtime

AETHER is a free-first, local-first browser workspace for the PROJECT AETHER blueprint. The [AETHER Master Canon](AETHER_MASTER_CANON.html) is the product and execution specification; existing code and evidence remain authoritative for what is actually implemented. Phase 3.3 provides explicit continuity signals, model-aware context budgets, a separate consent boundary for remote private context, modular browser voice controls, and a capture-only image/perception seam. Phase 3.4 audits those paths for real-runtime reliability, and Phase 3.5 investigates the first genuine WebLLM session through controlled browser acceptance. The UI does not label an unvalidated provider or unsupported sensor capability as active.

## What is actually implemented

- Responsive desktop/mobile UI designed for Mobile Safari and an iPhone-sized viewport.
- Event-driven runtime state machine with `IDLE`, `LISTENING`, `THINKING`, `SPEAKING`, `OBSERVING`, `PROCESSING`, `INTERRUPTED`, `UNAVAILABLE` and `ERROR` states.
- Deterministic local dialogue adapter with explicit intent handling for greetings, status, memory commands and plan drafts. No hosted model or API key is required for the fallback.
- A provider gateway with bounded context, bounded conversation summaries, untrusted memory/evidence delimiters, response validation, runtime health states, streaming callbacks, cancellation and deterministic fallback.
- A real WebLLM/WebGPU adapter behind an explicit Settings → Model Settings → Load control. It lazy-loads the locked `@mlc-ai/web-llm` package, discovers its installed model catalogue, reports WebGPU/resource probes, downloads a selected model only after that action, supports streamed chat and interruption, and is marked active only after validated inference.
- An optional same-origin server-managed OpenAI-compatible gateway at `/api/inference`. The browser sends no API key; the server keeps credentials in environment variables, validates bounds, rate-limits requests, supports SSE pass-through and falls back locally when the gateway is unavailable. Network history transfer remains off until the user enables the policy.
- Structured intelligence analysis for claims, assumptions, interpretations, unknowns, evidence links, contradictions and self-critique. Confidence is a workflow signal, not proof.
- IndexedDB-first structured local state under `aether-local-runtime-v2`, with legacy `localStorage` migration, explicit quota/private-mode/error classification, usage/quota diagnostics, in-memory recovery and checksummed current-plus-previous snapshots for repair after corruption or interrupted lifecycle.
- Opt-in conversation retention. Working, episodic, semantic, procedural, environmental and reflective memory records include evidence class, project ID, provenance, confidence, correction/supersession, retention and access metadata.
- Weighted relevant-memory retrieval, duplicate detection with one authoritative record, contradiction surfacing, correction, expiration and deletion.
- Checksummed JSON backup export/import with structural validation; tampered or legacy-unverified imports are blocked rather than silently trusted.
- Phase 4A local-only synchronization contracts in `src/core/sync.js`: versioned identities/revisions/tombstones/corrections/conflicts, consent and key lifecycle gates, deterministic merge/resolution, interrupted-operation recovery and key-free export/migration fixtures. This is not a sync server or a remote-provider claim.
- Authenticated sync design plus a pure Web Crypto contract in `src/core/secure-sync.js`: P-256 identity/proof and ephemeral agreement, HKDF-SHA-256 directional keys, AES-256-GCM frames, authenticated headers and bounded replay protection.
- M2 dedicated persistent key store in `src/core/secure-key-store.js`: separate IndexedDB `keys`/`lifecycle` stores for non-extractable identity/device keys, public SPKI/fingerprints, scoped lifecycle metadata, versioned upgrade migration, local rotation, invalidation, deletion tombstones, fail-closed recovery and no silent regeneration. It does not enable synchronization, encrypt ordinary snapshots or claim hardware-backed security; browser/device acceptance remains unverified. See the authenticated sync ADRs and threat model.
- M3 in-process authenticated session state in `src/core/secure-session.js`: consumes M2 identity/device outcomes, authenticates client/server roles with existing Web Crypto transcript proofs, confirms fresh ephemeral session material with encrypted `handshake.finished`, enforces the required lifecycle states, authorization boundary, expiration, suspension/resume, replay and failure handling, and keeps `syncEnabled` false. This is local Node/fake-IndexedDB evidence only; it is not network authentication, enrollment, interoperability or production E2EE readiness.
- M4 durable local encrypted outbox in `src/core/encrypted-outbox.js`: a separate versioned IndexedDB record store encrypts payloads before persistence with the M1 AES-GCM frame primitive, binds stable IDs/scope/schema/M2 key generation/metadata as authenticated data, derives a non-extractable local key from the M2 device generation, detects corruption/substitution, bounds resources and recovers interrupted writes. It exposes guarded `created`, `encrypted`, `persisted`, `ready`, `reserved`, `acknowledged-locally`, `failed` and `deleted` states; local acknowledgement is never remote delivery, and M3 session secrets are never storage keys. `AetherStore` delegates explicitly without copying outbox plaintext into ordinary snapshots. M5 covers offline/reconnection recovery and M6 covers production transport/authorization; neither is enabled here.
- Bounded typed event trail with timestamp, source, confidence and status.
- Optional browser Speech Recognition and Speech Synthesis integration when exposed by the browser, with explicit rate/volume/error/cancellation, mute, page-lifecycle pause and interruption state. Permission is requested only after the user presses the microphone button; browser/vendor processing and offline behavior remain unverified.
- Optional camera capture, front/rear switching and image staging after explicit user actions. Frames are bounded and capture-only by default; when both network providers and bounded private-context sharing are explicitly enabled, the server-managed OpenAI-compatible vision path sends a bounded base64 data image to the configured vision-capable endpoint. No remote or local visual result is claimed until the endpoint returns verifiable image-understanding provenance.
- A model-aware context boundary that excludes conversation, memory and retrieved evidence from network requests unless the user separately enables bounded private-context sharing. Retrieved records remain untrusted data.
- CSS digital-human prototype with layered state-based gaze/blink/mouth motion and a low-resource animation mode. Speech motion is approximate amplitude only; the browser Speech Synthesis API does not expose audio visemes, so it is explicitly not phoneme/viseme-driven.
- Plan drafting that pauses at an approval boundary, then runs a bounded local preparation/verification task after approval without crossing an external side-effect boundary. Task checkpoints, step outputs, cancellation and recovery status are persisted; the runner is capped at 32 steps/30 seconds and reconciles active work after restart.
- Auditable agency tool registry with read-only, reversible, consequential and irreversible risk classes; every registered tool exposes a purpose, schemas, permissions, declared side effects, timeout, retry and verification contract. Connected tools remain local and preview-safe in this phase. A visible Stop response control cancels active inference and discards stale output instead of appending a fallback response.
- Evidence-limited Research Centre for explicit source ingestion, reliability heuristics, conflict comparison and insufficient-evidence reports.
- PWA manifest and service worker for app-shell caching, including the ordinary persistence, M1/M2 crypto and M4 outbox modules. Optional model weights are not bundled.
- Diagnostics measurements for startup/hydration, response, model load, inference, storage backend/integrity/usage/quota and session behavior; WebLLM cache accounting is reported when Cache Storage is exposed.

The Diagnostics view and the Intelligence/Agency/Research/Model Settings workspaces are the source of truth for implemented, partial, blocked and unverified capabilities. M4 acceptance rows and blockers are recorded in [`docs/M4_TRACEABILITY.md`](docs/M4_TRACEABILITY.md); the current release gate is summarized in [`docs/RELEASE_ACCEPTANCE_REGISTER.md`](docs/RELEASE_ACCEPTANCE_REGISTER.md). Local PASS does not promote browser/device, Pages, independent-review or future transport UNVERIFIED/BLOCKED rows.

## Run locally

Requirements: Node.js 18+. `npm ci` installs the locked WebLLM runtime and test-only IndexedDB shim; no model weights are bundled and no paid service is required.

```bash
npm ci
npm run requirements
npm run continuity:check
npm run phase35:matrix
npm run phase35:package
npm run build
npm test
npm run check
npm run dev
```

Then open `http://localhost:4173`. The server binds to `0.0.0.0` so it can be surfaced by a preview proxy. The static GitHub Pages build and its backend boundary are documented in [`docs/GITHUB_PAGES_DEPLOYMENT.md`](docs/GITHUB_PAGES_DEPLOYMENT.md):

```bash
PORT=4173 npm run dev
```

For an iPhone, use an HTTPS deployment or the Arena live preview URL. Mobile Safari will not grant microphone/camera access to an insecure remote origin. The development server itself does not terminate HTTPS.

### Optional server-managed provider

The default is offline/local. To configure the optional gateway, set these variables on the server process only; never put them in frontend state or a static file:

```bash
AETHER_REMOTE_ENDPOINT=https://your-compatible-service.example \
AETHER_REMOTE_API_KEY='server-only-secret' \
AETHER_REMOTE_MODEL='your-model-id' \
AETHER_REMOTE_RATE_LIMIT=20 \
npm run dev
```

The browser uses the same-origin `/api/inference` route after **Allow network providers** and **Use server gateway** are explicitly selected. `/api/inference/health` reports only safe configuration booleans and the configured model; it never returns the endpoint or credential. `/api/health` reports safe service readiness, uptime and browser-managed persistence boundaries without secrets. If the gateway is unconfigured, the request returns an explicit error and the orchestrator uses deterministic local rules only when **Allow deterministic fallback** remains enabled; disabling it preserves the provider error.

### Optional WebLLM provider

WebLLM model loading is separate from startup. It requires a browser with WebGPU, a compatible device budget, access to the model artifact hosts allowed by the deployment CSP, and a user click. Progress, cancellation, resource probes and failure status are visible. A failed or cancelled load leaves the local provider available and does not mark WebLLM active. Model artifacts may consume significant bandwidth, storage, memory, battery and thermal budget.

The Phase 3.5 initial candidate is `Llama-3.2-1B-Instruct-q4f16_1-MLC`: the installed WebLLM 0.2.89 catalogue reports a 4,096-token context, `low_resource_required: true` and an estimated 879.04 MB VRAM requirement. These are catalogue values, not iPhone measurements. The model artefact licence must be reviewed separately before commercial use. Genuine desktop WebLLM evidence is preserved under `docs/real-webllm-evidence/47707574234/`; this local Debian sandbox still cannot reproduce that browser/WebGPU run.

## Phase 3.5 controlled acceptance boundary

The WebLLM package and model catalogue can be inspected in Node, but genuine download, initialization, generation, streaming, cancellation and resource evidence require a compatible browser/WebGPU runtime. The repaired authorized desktop route has genuine evidence in `docs/real-webllm-evidence/47707574234/`; the current local sandbox has no browser executable, WebGPU implementation, permitted model-artifact route, iOS simulator or physical iPhone and cannot reproduce that result. Phase 3.5 engineering is complete, while real browser persistence/voice/camera, private/quota/termination recovery, visual understanding, configured remote inference and iPhone acceptance remain open. See [PHASE3_5_AUDIT.md](PHASE3_5_AUDIT.md), [docs/PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md](docs/PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md) and [docs/PHASE4_READINESS.md](docs/PHASE4_READINESS.md) for the evidence boundary and handoff.

## Project map

```text
index.html                 responsive application shell
styles.css                 visual system and responsive layout
src/app.js                 UI orchestration, measurements and controls
src/core/id.js             IDs, timestamps and display helpers
src/core/agency.js         typed tools, risk classes and audit records
src/core/store.js          hydration, retention, memory lifecycle and backup boundary
src/core/persistence.js    IndexedDB/localStorage/memory backends and checksums
src/core/sync.js            versioned local-only sync contracts and conflict state machine
src/core/secure-sync.js     pure Web Crypto identity, session and encrypted-frame contract
src/core/secure-key-store.js dedicated IndexedDB non-extractable key/lifecycle adapter
src/core/secure-session.js   in-process authenticated handshake and session lifecycle boundary
src/core/encrypted-outbox.js durable local encrypted record/outbox boundary
src/core/memory.js         weighted retrieval, retention, evidence and deduplication
src/core/planner.js        inspectable plans, dependencies and recovery
src/core/research.js       source ingestion, comparison and evidence reports
src/core/models.js         provider registry, validation state and fallback gateway
src/core/context.js        bounded context, summaries and output validation
src/core/providers/webllm.js real WebLLM/WebGPU lazy-load and streaming adapter
src/core/providers/remote.js server-managed remote adapter without frontend secrets
src/core/personality.js    response modes and continuity signals
src/core/engine.js         deterministic local dialogue and retrieval adapter
src/core/intelligence.js   claims, evidence, contradictions and self-critique
src/core/sensors.js        opt-in browser microphone, speech and camera APIs
src/core/voice.js           speech-rate/volume normalization, mute/interruption controls and honest browser capability labels
src/core/vision.js          bounded image staging and explicit no-analyzer boundary
src/core/runtime.js        validated runtime states and transitions
src/core/tasks.js          bounded local task execution, checkpoints and verification
scripts/build.mjs          production shell/module and canon-inventory validation
scripts/generate-requirements.mjs extracts the 408-item canon requirement inventory
server.mjs                 hardened static server and optional inference gateway
package.json               scripts and locked runtime dependency metadata
package-lock.json          reproducible npm lockfile
sw.js                      app-shell service worker
manifest.webmanifest       PWA metadata
tests/*.test.mjs           deterministic unit, persistence and boundary tests
ARCHITECTURE.md            module and event design
DEPENDENCIES.md            dependency/licence/cost register
TEST_REPORT.md             evidence-based test status
CHANGELOG.md               recoverable delivery notes
PHASE3_AUDIT.md            earlier Phase 3 capability audit
PHASE3_2_AUDIT.md          Phase 3.2 implementation/evidence audit
PHASE3_3_AUDIT.md          Phase 3.3 continuity/capability audit
PHASE3_4_AUDIT.md          Phase 3.4 real-runtime acceptance/reliability audit
PHASE3_5_AUDIT.md          current controlled browser/genuine inference audit
AETHER_MASTER_CANON.html    master product and autonomous execution specification
docs/AETHER_REQUIREMENTS.json machine-readable inventory synchronized to the canon, with Phase 4A traceability
docs/PHASE4A_SYNC_ADR.md       local-only synchronization architecture decision record
docs/PHASE4A_VERIFICATION.md    deterministic contract fixture and evidence record
docs/AUTHENTICATED_TRANSPORT_ADR.md    authenticated transport architecture decision
docs/END_TO_END_ENCRYPTION_ADR.md     end-to-end encryption and key lifecycle decision
docs/AUTHENTICATED_SYNC_PROTOCOL.md   normative handshake/frame/reconnect protocol
docs/AUTHENTICATED_SYNC_THREAT_MODEL.md threat model and security acceptance criteria
docs/AUTHENTICATED_SYNC_IMPLEMENTATION_PLAN.md milestone sequence and measurable gates
docs/AUTHENTICATED_SYNC_VERIFICATION.md M0/M1/M2/M3/M4 local evidence boundary
docs/AETHER_EXECUTION_STATE.json machine-readable execution checkpoint
docs/AETHER_EXECUTION_STATUS.md human-readable execution checkpoint
```

## Data and privacy

Ordinary local operation keeps conversation, memories and captured frames in the browser. IndexedDB is preferred; legacy `aether-local-runtime-v1` localStorage state is migrated into the `aether-local-runtime-v2` current snapshot and a previous committed snapshot is retained for checksum-verified recovery. If IndexedDB is unavailable or quota/private-mode restrictions reject it, the UI exposes the classified localStorage or memory-only fallback, storage usage/quota when available, and an export path instead of claiming durable success. Browser persistence is not encrypted at rest. The checksum detects accidental/corrupt snapshots; it is not authentication or encryption. Physical browser termination recovery remains an external acceptance gate.

M2 identity/device private keys are not part of this ordinary state. `IndexedDBSecureKeyStore` uses the separate `aether-secure-keyring-v1` database (schema version 2) and retains non-extractable Web Crypto `CryptoKey` handles only in its dedicated `keys` store. Public SPKI, fingerprints, generation, scope, status and redacted lifecycle metadata are exposed; private handles are non-enumerable in load results and excluded from ordinary backups, diagnostics and JSON metadata. Local rotation creates a new generation and revokes the old handle; explicit invalidation removes the handle and records `invalidated`; deletion removes the key record but retains a public `recovery-required` tombstone (`KEY_DELETED`) to block silent replacement. Missing/corrupt/unavailable keys produce explicit recovery-required or storage-failure outcomes, never a replacement identity. This local Node/fake-IndexedDB evidence does not prove browser restart, private-mode/quota, hardware-backed security or physical-device behavior.

Conversation retention is off by default: current turns are usable in the live session but are not written to the durable snapshot unless **Retain conversation history** is enabled. An explicit **Download JSON backup** includes the current session by user request. Backups carry a checksum and are rejected if the envelope, mirror fields or required collections are invalid. Camera and microphone are off on load. A closed or backgrounded iPhone session cannot be treated as continuous monitoring.

WebLLM artifacts are fetched only after the explicit model-load action and may be cached by the browser. The adapter reports artifact source, cache backend and Cache Storage accounting when exposed. It also reports declared catalogue integrity metadata as unvalidated; the installed catalogue exposes no digest for the selected model, and browser cache presence is not a model-integrity proof. A provider remains catalogued until prerequisites and a real inference response pass validation; `ACTIVE / VERIFIED` means that validation occurred in the current runtime. The local rules provider remains available if WebGPU, model download, model memory, CSP, network or inference fails.

The optional remote provider is a deliberate privacy boundary: selecting it requires network policy, and the default request contains only the current user turn plus policy instructions. Conversation history, memories and retrieved evidence are excluded unless **Share bounded private context remotely** is separately enabled; when enabled, only a small selected subset is sent and it remains untrusted data. No frontend API key/token/password path exists. The server’s upstream credential is never returned to the browser. Do not enable either network policy or context sharing if private history must remain local. Consequential agency proposals carry stable idempotency keys so a retry can be deduplicated by the local action ledger; an external tool must still enforce idempotency at its own side-effect boundary.

## Export / backup

Use Settings → Download JSON backup. The generated file is a versioned `aether-backup` envelope containing the current messages, memories, events, tasks, settings and diagnostics plus a checksum. Import accepts only a valid, checksummed envelope. Keep backups outside the repository if they contain private information.

## Phase 4A local-only synchronization boundary

`src/core/sync.js` is a pure local contract/state-machine module. It does not transmit data or own IndexedDB; `store.js` remains the runtime state owner and `persistence.js` remains the durable snapshot/recovery owner. New synchronization policy is unconfigured and disabled by default. An operation requires explicit local configuration, approved scoped consent, an available key lifecycle and the exact approval identifier. Consent or key invalidation disables future operations.

A revision can advance only from the current head. Stale, concurrent and deletion-related revisions are retained as explicit conflict candidates rather than silently overwriting data. Deletes create tombstones; stale revisions cannot resurrect them. Corrections link to the superseded revision. Resolutions append an approved decision and never erase the losing history. Exports are deterministic, integrity-checked and omit approval/key identifiers and key material. The Phase 4A module does not implement a server, connector, browser credential path, authenticated remote sync or end-to-end encryption; see [the ADR](docs/PHASE4A_SYNC_ADR.md) and [verification record](docs/PHASE4A_VERIFICATION.md).

## Current boundary and evidence

Phase 3.5 investigated the first genuine WebLLM path without changing the working architecture. Repaired genuine desktop evidence for the exact WebLLM route is preserved under `docs/real-webllm-evidence/47707574234/`; this local sandbox still has no browser executable, WebGPU runtime, permitted model-artifact route, configured remote provider, visual analyzer, iOS simulator or physical iPhone and cannot reproduce that run. Phase 3.5 engineering is complete, while real browser persistence in private/quota/termination modes, interactive voice/camera behavior, PWA/Safari lifecycle, visual understanding, configured remote inference and iPhone 13 mini/iPhone 16 evidence remain explicitly **PARTIALLY VERIFIED**, **BLOCKED BY EXTERNAL REQUIREMENT** or **NOT TESTED** in the reviewed matrix. Deterministic local responses and mocked provider boundaries are not model evidence.

See [PHASE3_5_AUDIT.md](PHASE3_5_AUDIT.md) for the selected model, exact prerequisite probe, status matrix and controlled browser acceptance procedure. See [PHASE3_4_AUDIT.md](PHASE3_4_AUDIT.md), [PHASE3_3_AUDIT.md](PHASE3_3_AUDIT.md) and [PHASE3_2_AUDIT.md](PHASE3_2_AUDIT.md) for historical evidence. See [TEST_REPORT.md](TEST_REPORT.md) for the automated matrix. No simulated capability should be promoted to operational status without direct evidence and a corresponding test or device report.
