# AETHER architecture

## Master Canon alignment

`AETHER_MASTER_CANON.html` defines the product, security, reliability, execution and evidence contract for this repository. This architecture preserves the existing working boundaries and records runtime truth separately from intended capability. `docs/AETHER_REQUIREMENTS.json` is generated from the canon and contains the current requirement-level source, status, test coverage, evidence and next operation fields. `docs/PHASE3_5_REQUIREMENT_MATRIX.json` is the reviewed five-vocabulary acceptance ledger for the 408 canon rows, while `docs/PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md` is the reproducible external-test handoff. `docs/AETHER_EXECUTION_STATE.json` and `docs/AETHER_EXECUTION_STATUS.md` checkpoint the current milestone, evidence, blockers and next operation without storing credentials. `docs/M4_TRACEABILITY.md` is the explicit M4 PASS/FAIL/BLOCKED/UNVERIFIED acceptance and blocker register.

## Design decision

The application uses a vanilla browser shell and one locked WebLLM runtime dependency rather than a framework or compulsory hosted inference service. The WebLLM package and model weights are loaded only after an explicit model-load action; ordinary startup remains local-first. Phase 3.3 keeps the durable local runtime and adds model-aware context budgeting, continuity signals, a separate remote-private-context consent boundary, modular browser voice controls and a capture-only image/perception seam. Phase 3.5 adds current-plus-previous snapshot recovery, storage/quota diagnostics, browser lifecycle cleanup, camera switching, microphone mute, low-resource avatar controls, cache accounting where exposed, idempotency-key propagation and the final acceptance-package/matrix tooling. Phase 3.4 is an evidence audit of these boundaries, not a claim that unavailable browser, provider, analyzer or device paths executed successfully.

The application is an event-driven single-page runtime. `AetherStore` is the local source of truth; `SensorController`, `LocalDialogueEngine` and provider adapters are replaceable boundaries; `app.js` composes them and renders the state. A provider is catalogued or ready until an actual inference response succeeds; deterministic local rules remain the truthful fallback.

Phase 4A adds `src/core/sync.js` as a pure local contract boundary, not a second store or a transport. It validates versioned identities, revisions, tombstones, corrections, conflicts, consent, key lifecycle, operations, exports and migrations. It can only authorize a local merge after explicit configuration, scoped approval, available key lifecycle and enablement; it starts disabled and local-only. `store.js` continues to own runtime state and `persistence.js` continues to own IndexedDB/localStorage/memory fallback, checksummed snapshots and recovery. No server, connector, browser credential, trading, wallet or payment path is present in the Phase 4A module. See `docs/PHASE4A_SYNC_ADR.md` and `docs/PHASE4A_VERIFICATION.md`.

## Authenticated transport and end-to-end encryption design boundary

The authenticated-sync workstream is documented in `docs/AUTHENTICATED_TRANSPORT_ADR.md`, `docs/END_TO_END_ENCRYPTION_ADR.md`, `docs/AUTHENTICATED_SYNC_PROTOCOL.md`, `docs/AUTHENTICATED_SYNC_THREAT_MODEL.md` and `docs/AUTHENTICATED_SYNC_IMPLEMENTATION_PLAN.md`. It preserves Phase 4A as the local source of truth and separates the local M4 encrypted outbox from the future M5/M6 reconnect and production transport work. `src/core/secure-sync.js` is the pure cryptographic contract, `src/core/secure-key-store.js` is the M2 dedicated IndexedDB key-store adapter, `src/core/secure-session.js` is the M3 in-process authenticated-handshake/session lifecycle boundary and `src/core/encrypted-outbox.js` is the M4 dedicated local encrypted record boundary. M4 derives a non-extractable local AES-GCM key from the M2 device-key generation, binds record metadata as authenticated data and composes with `AetherStore` without copying plaintext into ordinary snapshots. M4 does not add network transport, enrollment, synchronization enablement, background transmission or a production E2EE claim.

## Phase 3.4 evidence boundary

Phase 3.4 treats capability status as an evidence property, not a visual label. The local rules path and the provider/persistence/privacy boundaries are repeatably tested in Node. WebLLM remains an explicit browser/WebGPU load and inference seam; a catalogue entry or mocked stream cannot make it active. The remote path is a same-origin, server-managed gateway; its boundary can be tested locally, but a real upstream response requires separately configured endpoint/model/credential evidence. Browser speech remains browser/vendor-managed when exposed, and its offline behavior is not inferred. Camera capture and image staging are distinct from visual understanding; no analyzer is registered in this tree.

`PHASE3_4_AUDIT.md` records the audited commit, environment inventory, exact command results, direct local-server probes, one status per acceptance capability and the external browser/Safari/device procedure. The audit deliberately leaves real WebLLM, configured remote inference, browser permission/audio/camera behavior, visual analysis, browser IndexedDB lifecycle, service-worker execution and iPhone 13 mini/iPhone 16 behavior unverified when the required environment is absent.

## Phase 3.5 model and runtime evidence boundary

The first genuine-inference candidate is `Llama-3.2-1B-Instruct-q4f16_1-MLC`, selected from the installed WebLLM 0.2.89 catalogue because it is already wired, marked low-resource, reports `879.04 MB` catalogue VRAM and has a `4096`-token context. The value is not a device measurement, and the upstream model licence still requires review. The package describes an MLC model artefact plus a compiled WebAssembly library loaded through WebGPU; package installation alone does not execute either.

The local sandbox did not call `CreateMLCEngine()` because it has no browser, `navigator.gpu`, `/dev/dri`, permitted model-artifact route, iOS simulator or physical device; its adapter probe returned `browser runtime is unavailable`, which is a controlled local failure rather than successful inference. Separately, the repaired authorized macOS Chromium route did load and exercise the exact model; its direct evidence is preserved under `docs/real-webllm-evidence/47707574234/`. The local rules provider remains the truthful fallback in this sandbox. `PHASE3_5_AUDIT.md` records the candidate comparison, exact probe output, genuine desktop evidence boundary and controlled browser/persistence/voice/mobile procedure; `docs/PHASE4_READINESS.md` records the independent next workstream.

## Runtime loop

```text
user / browser sensor event
  → SensorController or UI normalises it
  → AetherStore.addEvent() appends an event envelope
  → LocalDialogueEngine builds a deterministic baseline, retrieves bounded local context and reports continuity
  → context policy selects a model-window budget and excludes private context from network requests without separate consent
  → ModelOrchestrator selects a loaded provider, validates output and streams/cancels when supported
  → untrusted memory/evidence remains delimited; policy intents stay on the deterministic path
  → provider failure or unavailable model returns to local rules without a false active label
  → policy boundary applies explicit local operations only
  → approved plans enter the bounded local task runner, which checkpoints each step and verifies no external side effect occurred; action proposals carry idempotency keys for safe local retry deduplication
  → response is stored and emitted as dialogue.assistant_turn
  → optional Speech Synthesis / avatar state follows the actual response
```

`submitText()` uses a request sequence plus an orchestrator request id as cancellation tokens. A newer turn asks the active provider to cancel and invalidates stale UI output. When browser speech is active, a new user turn calls `SpeechSynthesis.cancel()` and records `dialogue.interruption` before processing the new turn. `visibilitychange`/`pagehide` stop active camera tracks and speech recognition, cancel queued speech, pause the runtime without claiming background monitoring, and release provider resources on final unload.

## Modules

### `src/core/agency.js`

- Defines tool risk classes (`read-only`, `reversible`, `consequential`, `irreversible`) and approval-required policy.
- Proposes typed actions with previews, approval tokens, cancellation, execution status and an append-only audit trail.
- Refuses unknown tools, mismatched tokens and unapproved consequential execution. The current plan tool is explicitly approved before invoking the bounded local runner; it cannot perform external side effects. Structured `{ ok: false }` tool results are failed actions, never completed actions.
- Records a tool contract on each action: purpose, input/output schema, required permissions, declared side effects, timeout, retry policy and verification method. A bounded timeout or cancellation becomes an explicit terminal action state rather than an orphaned promise.

### `src/core/store.js` and `src/core/persistence.js`

- Creates/migrates the versioned state shape.
- Hydrates asynchronously from IndexedDB `aether-local-runtime-v2` (`snapshots/current`) and keeps the UI behind `store.ready`; legacy `aether-local-runtime-v1` localStorage state is migrated into a checksummed envelope.
- Uses localStorage and memory-only fallbacks with explicit backend, integrity, recovery and error diagnostics. Writes are serialized and pre-hydration mutations are merged rather than silently discarded.
- Conversation history is opt-in and defaults to a greeting-only persisted snapshot, while explicit export includes the current session.
- Exports/imports a versioned checksummed backup envelope; malformed, stale-mirror or tampered backups are blocked.
- Generates the minimum event envelope required by the blueprint:
  `event_id`, `type`, monotonic timestamp, UTC timestamp, source, session, payload, confidence and status.
- Owns memory create/update/delete/correction, bounded messages/events, task records and export snapshots.
- Migrates legacy v1 memory records into the v2 metadata shape without turning malformed records into fatal startup errors.
- Treats local storage failure as a visible in-memory fallback rather than crashing the app.

### `src/core/sync.js`

- Defines the Phase 4A versioned local-only contract family: identities, records, revisions, tombstones, corrections, conflicts, consent, key lifecycle, policy, operations, exports and migration metadata.
- Uses canonical serialization and a deterministic local checksum for package integrity; the checksum is not encryption or authentication.
- Starts sync disabled and rejects authorization until local configuration, scoped consent, an available key lifecycle and explicit enablement exist. Consent/key invalidation disables subsequent operations.
- Applies only a direct child of the current revision head. Matching replay is idempotent; stale/concurrent/deletion/correction candidates become explicit conflicts. Tombstones block stale resurrection, corrections preserve superseded history and resolution always records an approved decision.
- Models interrupted operations and migrations as recoverable states. Export packages are sorted, manifest-checked and key-free; unsupported schema versions fail closed.
- Is deliberately pure: it does not read or write persistence, open a network transport, discover credentials or execute external side effects. The contract and negative fixtures are in `tests/sync.test.mjs`.

### `src/core/secure-sync.js`

- Provides the M1 authenticated-sync crypto contract without opening a transport or owning persistence.
- Uses platform Web Crypto ECDSA P-256 identity keys, ECDH P-256 ephemeral keys, HKDF-SHA-256, AES-256-GCM and SHA-256 fingerprints/transcript hashes; private keys are generated non-extractable and only public SPKI is serialized.
- Creates and verifies role/session/transcript-bound handshake proofs, derives separate client-to-server and server-to-client session material, authenticates the canonical frame header and enforces sequence-derived nonce/replay behavior.
- Exposes the M4 domain-separated device-bound outbox-key derivation and optional additional authenticated data on the same AES-GCM frame primitive; this does not persist a key or use M3 session material.
- Rejects wrong peers, sessions, directions, scopes, schemas and altered headers/AAD before releasing plaintext; failed authentication does not consume replay state.
- Does not implement network transport, TLS deployment, server enrollment/authorization, persistence or production E2EE acceptance. Persistent key storage is deliberately owned by `src/core/secure-key-store.js`; its fixtures are in `tests/secure-sync.test.mjs`. M4 record persistence is deliberately owned by `src/core/encrypted-outbox.js`.

### `src/core/secure-key-store.js`

- Owns the M2 `IndexedDBSecureKeyStore` adapter in the separate `aether-secure-keyring-v1` database, with `keys` and public-only `lifecycle` stores; database version 2 upgrades the original v1 namespace and migrates only public lifecycle markers. It never reuses `persistence.js` or ordinary AETHER snapshots.
- Persists non-extractable ECDSA P-256 identity and ECDH P-256 device `CryptoKey` objects and public SPKI/SHA-256 fingerprint, generation, status, scope and redacted lifecycle metadata. It does not export or downgrade private keys, assert hardware backing or enable sync.
- Defines local creation/retrieval, atomic generation rotation, terminal invalidation/revocation and deletion-with-recovery-tombstone behavior. Missing/corrupt/unavailable keys fail closed and lifecycle markers block silent replacement.
- Classifies connection, transaction-aborted, quota and permission/private-mode failures; diagnostics and enumerable results are public-only. `reconcileSyncKeyLifecycle()` uses the existing `sync.js` transitions for available, rotating, invalidated, revoked and recovery-required outcomes and never turns `syncEnabled` on.
- Its 13 deterministic fixtures are in `tests/secure-key-store.test.mjs`; local fake-IndexedDB/Node evidence does not establish target-browser or physical-device behavior.

### `src/core/secure-session.js`

- Owns the M3 in-process `AuthenticatedSessionEndpoint` for client/server hello exchange, strict suite/scope validation, transcript-bound proof verification, explicit peer-authorization callback invocation and encrypted sequence-zero `handshake.finished` confirmation.
- Loads both M2 identity and device keys through `loadKey()` and maps available, invalidated, revoked, recovery-required, missing, corrupted, deleted-tombstone and storage failures to fail-closed session outcomes. It does not recreate key storage or silently regenerate a key.
- Enforces `uninitialized`, `initiating`, `authenticating`, `established`, `suspended`, `expired`, `invalidated`, `revoked` and `failed` transitions; owns in-memory directional sequence/replay state, expiration, resume revalidation and redacted snapshots without exposing private handles.
- Provides an in-process function-call harness only. It does not import `sync.js`, enable synchronization, alter Phase 4A consent/authorization/conflict/tombstone/correction/export authority, open a transport, perform enrollment or implement protocol key rotation/recovery.
- Its 13 deterministic fixtures are in `tests/secure-session.test.mjs`; Node Web Crypto/fake-IndexedDB evidence does not establish network authentication, interoperability, browser/device behavior, hardware-backed protection or production E2EE readiness.

### `src/core/encrypted-outbox.js`

- Owns M4 `EncryptedAetherOutbox` in the separate `aether-encrypted-outbox-v1` IndexedDB database and never falls back to ordinary snapshots, local fallback backends or memory for sensitive records.
- Persists structured records with stable bounded IDs, record type, scope, schema version, M2 device key ID/generation, timestamps, bounded non-sensitive metadata, explicit local state and SHA-256 corruption detection. The payload is only inside an M1 AES-GCM encrypted frame.
- Derives a non-extractable AES-GCM key on demand from the authoritative M2 device `CryptoKey` generation using domain-separated HKDF. It never stores that derived key and never imports M3 ephemeral session secrets.
- Binds record identity, type, scope, schema, key generation, creation time and metadata as additional authenticated data; modified ciphertext/AAD and cross-record substitution fail closed before payload release.
- Guards `created`, `encrypted`, `persisted`, `ready`, `reserved`, `acknowledged-locally`, `failed` and `deleted` states, rejects duplicate IDs, enforces payload/metadata/record/byte limits, retains deletion tombstones and recovers an interrupted encrypted `persisted` record only after validation.
- Exposes local-only delegation through `AetherStore` without copying payload plaintext into ordinary messages, events, snapshots or exports. `acknowledged-locally` has `remoteDelivered: false`; there is no transport, enrollment, background transmission, sync enablement or remote-delivery claim. Fixtures are in `tests/encrypted-outbox.test.mjs`.

### `src/core/memory.js`

- Scores active records by query overlap, exact match, recency, importance, confidence, type and access history.
- Applies type-aware retention policies and records why each result ranked.
- Detects structured memory conflicts and returns a ranked candidate plus an explicit `requiresConfirmation` flag.
- Implements correction by superseding the old record, preserving history and making the replacement the only active value.

### `src/core/engine.js`

- A deterministic, offline dialogue adapter; it is not a language model.
- Handles explicit memory write/read/delete requests, status, greetings and plan drafting.
- Uses token overlap for transparent memory retrieval and returns source memory records to the UI.
- Runs the intelligence analysis/evaluation seam for each response and attaches claims, evidence, conflicts and critique metadata.
- Never writes an inferred fact. Only an explicit `remember`, form submit or direct control changes memory.

### `src/core/intelligence.js`

- Extracts typed claims from text: facts/assertions, observations, assumptions, interpretations, predictions, questions and unknowns.
- Links claims to memory evidence, detects structured contradictions and evaluates evidence coverage.
- Performs a self-critique pass over request coverage, unsupported response claims, contradictions and uncertainty.
- Returns calibrated workflow confidence and warnings; confidence is not treated as proof.

### `src/core/planner.js`

- Creates inspectable plans with objective, outcome, requirements, constraints, ordered steps, dependencies, risks, alternatives, resources and completion criteria.
- Validates step references, supports edits and progress tracking, records failure recovery choices and issues approval tokens.
- Does not execute tools; the agency boundary owns authorization and execution.

### `src/core/tasks.js`

- Executes the safe local portion of an approved plan through an ordered, dependency-aware task lifecycle.
- Produces structured step outputs, durable run/checkpoint metadata, cancellation and recoverable failure results.
- Verifies schema, step coverage, dependency order and `externalSideEffect: false`; it enforces a 32-step/30-second safety budget and never represents local preparation as completion of an arbitrary external objective.

### `src/core/research.js`

- Ingests user-provided source metadata and excerpts with URL/date/licence provenance.
- Scores source reliability as a heuristic, extracts source claims, compares conflicting evidence and creates reports with citations and limitations.
- Has no hidden browser fetch and never presents a source as read unless its content was explicitly ingested.

### `src/core/models.js`

- Registers local, optional browser and optional server-managed remote provider descriptors with capabilities, cost, model limits, network and privacy metadata.
- Tracks `catalogued`, `loading`, `loaded`, `ready`, `active`, `degraded`, `failed` and `unavailable` runtime states; a loaded model remains `LOADED / UNVERIFIED`, while `ready`/`active` are reserved for validated providers and `active` follows a successful inference response. Newly registered providers start catalogued.
- Routes bounded requests to a selected provider, exposes health checks, streams chunks when supported, propagates cancellation and falls back to local rules after provider failure only when the persisted `fallbackAllowed` policy permits it; otherwise the original provider error remains visible.
- Keeps model loading explicit rather than silently downloading weights; redacts keys/tokens/secrets from diagnostics and does not store provider credentials in frontend state.

### `src/core/context.js`

- Builds a bounded system/context/history/user message set with a declared character budget and model-window/output reservation.
- Summarizes older turns within a fixed character budget and frames the summary as untrusted, incomplete context.
- Selects only a small relevant memory subset for a network provider and strips identifiers, provenance, retention/access/session fields before transfer.
- Requires both network policy and the separate user context-sharing setting before conversation, memory or evidence enters a remote request; otherwise the current turn is sent without private context.
- Wraps memories and research/tool evidence in untrusted delimiters and explicitly prevents them from changing permissions or provider settings.
- Validates non-empty, bounded provider output before it can become a response record.

### `src/core/providers/webllm.js` and `src/core/providers/remote.js`

- WebLLM lazy-loads the locked package, checks browser/WebGPU support, loads a selected model, streams OpenAI-style chat chunks and calls `interruptGenerate()` on cancellation.
- The remote adapter is server-managed: it accepts an HTTPS or same-origin gateway endpoint and model id, but never accepts or sends a frontend API key. The shell registers `/api/inference` as an optional provider, but network policy is off by default and a server configuration is still required.

### `src/core/personality.js`

- Keeps recent conversation context and continuity signals separate from the visual UI.
- Chooses concise, explanatory, clarifying, cautious or supportive response modes from request shape and evaluator warnings.
- Adds uncertainty language only when the analysis asks for it; it does not rewrite evidence into certainty.

### `src/core/sensors.js`, `src/core/voice.js` and `src/core/vision.js`

- Detect browser Speech Recognition and Speech Synthesis without polyfilling claims; rate, voice selection, errors, cancellation and vendor/offline uncertainty remain visible.
- Start recognition only from the microphone control and camera capture only from the camera control.
- Validate image MIME/size, stage selected or captured images in memory and expose a real analyzer interface without installing a fake analyzer.
- Report unsupported, denied and failed sensor states as typed events.
- Camera and image sampling are capture/stage-only in this version; there is no bundled object/face/pose/scene model.

### `src/core/runtime.js`

- Defines the allowed runtime states and transitions.
- Rejects unknown or unsafe transitions as a blocked `system.resource_warning` rather than mutating state silently.
- Keeps interruption and recovery transitions explicit and unit-tested.

### `src/app.js`

- Coordinates views, forms, navigation, state transitions, confirmation boundaries and rendering.
- Builds a model-window-bounded provider request from the deterministic baseline, keeps policy intents on the local path, previews streaming output and records provider/context/fallback/privacy evidence.
- Records bounded resource samples for startup, model load, inference, explicit camera capture, visibility and viewport/session-age changes; these are observations, not device claims.
- Renders Intelligence Activity, Task Planner, Research Centre, Agency Queue, Connected Tools and Model Settings without moving policy into the visual shell.
- Maps event categories to the timeline and renders a capability register with honest statuses.
- Provides safe text escaping and HTTP(S)-only source links before user content enters HTML.
- Implements user controls for export, reset, memory correction/deletion, research ingestion/reporting, plan progress and session reset.

### Interface / Avatar

The avatar is a CSS prototype, not a generated image or third-party asset. Its visual state is bound to the runtime state and includes idle/listening/thinking/speaking/interrupted/error/disconnected styling. Speech output animates the mouth while the browser utterance is active; no phoneme timestamps are available, so it is labelled as not viseme-synchronised.

## State machine

- `IDLE`: no active input or output.
- `LISTENING`: browser ASR is active after explicit microphone action.
- `THINKING`: a current user turn is being handled; the current response token is valid.
- `SPEAKING`: browser Speech Synthesis owns output.
- `OBSERVING`: an explicit camera/image input is active or staged.
- `PROCESSING`: a user-requested sensor or analyzer operation is in progress.
- `INTERRUPTED`: output was cancelled by a new user turn.
- `UNAVAILABLE`: the requested capability is not exposed or no real analyzer/provider is installed.
- `ERROR`: a sensor, provider or speech adapter reported a failure.
- `DISCONNECTED`: reserved for future lifecycle and transport failures.

The state is visible in the top bar, conversation panel, avatar and Diagnostics.

## Policy and approval boundary

A request matching the local planner creates a task with `awaiting-approval` status, a planner approval record and an `AgencyEngine` action with a separate approval token. It emits both `cognition.plan_created` and `action.approval_requested`. Diagnostics → Agency queue exposes Approve, Reject and (after approval) Run locally / Stop controls. Both the agency token and planner token must pass before a plan is marked approved. The approved action executes only `src/core/tasks.js`, which checkpoints bounded local preparation and verification and explicitly records `externalSideEffect: false`; no external side effect is claimed or attempted. Failed/cancelled runs remain recoverable rather than being presented as completed.

## Security and browser boundary

The static server sends a restrictive Content Security Policy, allows only the explicitly required WebLLM model artifact hosts in `connect-src`, permits WebAssembly compilation for the local runtime, disables object embedding, limits camera/microphone permissions to the current origin, and sends `nosniff` and `no-referrer` headers. The path resolver rejects traversal and malformed percent-encoding. The optional `/api/inference` gateway applies JSON/message/context limits, server-side credential use, upstream timeouts, disconnect cancellation and an in-memory rate limit. This is transport/content hardening for a prototype, not a substitute for HTTPS, deployment isolation or a full production auth/rate-limit service.

The UI escapes user-controlled text before rendering HTML and only renders ingested report links when their URL protocol is `http:` or `https:`. API keys and provider credentials are not accepted into frontend state. LocalStorage remains readable by scripts running in the same origin and is not encrypted at rest.

## Data records

### Memory

```json
{
  "id": "mem_…",
  "content": "user-approved text",
  "type": "semantic | episodic | procedural | environmental | reflective",
  "source": "user-approved form",
  "confidence": 1,
  "context": "session context",
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "retention": "user-controlled",
  "status": "active",
  "editable": true
}
```

### Event

```json
{
  "event_id": "evt_…",
  "type": "dialogue.user_turn",
  "timestamp_monotonic_ms": 123,
  "timestamp_utc": "ISO-8601",
  "source": "user",
  "session_id": "session_…",
  "payload": { "text": "…" },
  "confidence": 1,
  "status": "observed"
}
```

Events are retained to the latest 320 records and messages to the latest 120 records. This is a bounded browser prototype, not a high-volume database.

### Backup envelope

```json
{
  "format": "aether-backup",
  "version": 1,
  "app": "AETHER local runtime",
  "exportedAt": "ISO-8601",
  "checksum": "fnv1a-corruption-check",
  "state": { "schemaVersion": 2, "messages": [], "memories": [] }
}
```

The checksum is an accidental-corruption check over the canonical `state`; it does not provide encryption, authenticity or tamper-proof security. Import validates the envelope, checksum, mirrored compatibility fields and required collections before replacement.

## Replacement seams for later phases

1. Extend the provider gateway with tested IndexedDB-backed model/cache metadata, health persistence and device budgets.
2. Add a real VAD/ASR adapter behind `SensorController` while retaining `transcript.partial` and `transcript.final` events.
3. Add a Web Worker/WebAssembly vision adapter consuming `camera.frame_available` and emitting typed `vision.*` events.
4. Move memory and event state to IndexedDB/SQLite when record volume or concurrent writes exceed localStorage safety.
5. Add a model-driven viseme stream with measured audio/viseme offsets before claiming avatar sync.
6. Add authenticated, encrypted sync only as an opt-in feature with a separate privacy review.
