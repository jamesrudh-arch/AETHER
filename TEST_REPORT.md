# AETHER test report and M4 verification addendum

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Scope: Historical Phase 3.2 evidence plus the current M1–M4 local authenticated-sync contracts on top of the working Phase 1–3.1 runtime.

## Evidence categories

- **Automated** means executed in this Node sandbox and repeatable from the repository.
- **Simulator** means an iOS/browser simulator run; none was available.
- **Physical device** means a real iPhone or other target device; none was available.
- **Unverified** means code exists but this environment did not execute the browser/device path. It is not a pass.

## Current authenticated sync and persistent-key addendum

Date: 5 December 2026 (UTC). The M0 design package, M1 pure cryptographic contract, M2 dedicated persistent key-store contract, M3 in-process authenticated session contract and M4 durable local encrypted-outbox contract are complete at the repository-local contract boundary for internal review. `src/core/secure-sync.js` uses platform Web Crypto ECDSA P-256 identity proofs, ECDH P-256 ephemeral agreement, HKDF-SHA-256 directional derivation, AES-256-GCM authenticated frames and bounded replay windows. `src/core/secure-key-store.js` uses the separate `aether-secure-keyring-v1` IndexedDB database for non-extractable identity/device keys, public SPKI/fingerprints and redacted lifecycle markers; `src/core/secure-session.js` consumes those outcomes, confirms both roles with encrypted `handshake.finished` messages and enforces an in-process lifecycle without enabling synchronization or repurposing ordinary persistence. `src/core/encrypted-outbox.js` uses a separate IndexedDB namespace, M1 AES-GCM encrypted frames, M2-derived non-extractable local keys, authenticated metadata, corruption checks, bounded capacity and explicit local-only states without using M3 session secrets.

- `npm test`: **PASS — 167 passed, 0 failed**.
- `npm run check`: **PASS**, including `src/core/secure-sync.js`, `src/core/secure-key-store.js`, `src/core/secure-session.js` and `src/core/encrypted-outbox.js`.
- `npm run build`: **PASS — 32 deployable shell/module files**, with the secure key-store, in-process session and encrypted-outbox modules included in the deployable-module check.
- `npm run requirements`: **PASS**, 408 canon requirements synchronized.
- `npm run phase35:package`: **PASS**, 408 reviewed rows; 50 verified, 222 partially verified, 34 externally blocked, 102 not tested, 0 failed.
- `npm audit --omit=dev --audit-level=high`: **PASS**, 0 vulnerabilities.
- `node --test tests/secure-sync.test.mjs`: **PASS — 8 passed, 0 failed**.
- `node --test tests/secure-key-store.test.mjs`: **PASS — 13 passed, 0 failed**.
- `node --test tests/secure-session.test.mjs`: **PASS — 13 passed, 0 failed**.

M2 local evidence covers creation, fake IndexedDB restart/retrieval, non-extractability, fingerprint consistency, v1-to-v2 schema upgrade, missing/corrupt records, transaction/quota/connection/permission failure categories, local generation rotation, invalidation, revocation, deletion tombstones, recovery-required reconciliation, exposure attempts and concurrency. M3 local evidence covers both-role transcript authentication, M2 outcome mapping, explicit authorization, fresh ephemeral agreement, encrypted finished confirmation, sequence/replay ownership, malformed/downgraded/tampered/replayed input, expiration, suspension/resume, invalidation, revocation, failure and redacted snapshots. M4 local evidence covers encrypted-before-persist, authenticated metadata, ciphertext/AAD and cross-record substitution rejection, M2 key lifecycle closure, duplicate/concurrent IDs, corruption, interrupted-write recovery, resource bounds, guarded local states, restart/reload and idempotent deletion. This is repository-local Node Web Crypto/fake-IndexedDB evidence only. It does not establish target-browser restart/quota/private-mode behavior, browser process termination, hardware-backed security, M5 offline/reconnection recovery, M6 TLS/WSS transport/enrollment/authorization, interoperability, deployment security, physical-device behavior or independent cryptographic review. Phase 3.5 external rows remain unchanged.

## M2 key-store acceptance matrix

| Check | Result | Evidence |
| --- | --- | --- |
| Dedicated namespace | PASS | `aether-secure-keyring-v1` creates `keys` and public-only `lifecycle` stores; ordinary `aether-local-runtime-v2/snapshots` is not used. |
| Schema upgrade | PASS at fake-IndexedDB boundary | Database version 2 creates the missing lifecycle store and migrates public-only markers from a v1 `keys` store in the upgrade transaction. |
| Initial identity/device generation | PASS | M2 fixture creates ECDSA P-256 identity and ECDH P-256 device keys with `extractable === false`, public SPKI, fingerprint, generation, scope and status metadata. |
| Restart/retrieval | PASS at Node/fake-IndexedDB boundary | New adapter instances retrieve the same identity and device capability; identity signs successfully and PKCS8 export rejects. |
| Missing/corrupt/recovery | PASS | Missing records use public lifecycle markers, block silent replacement and transition to `recovery-required`; corrupt fingerprint removes the stored private handle. |
| Local rotation | PASS | Rotation creates a distinct generation atomically, retains the new non-extractable handle and marks the prior record/marker revoked. Protocol enrollment/session rotation remains unimplemented. |
| Invalidation/deletion | PASS | Invalidation removes the private handle and records `invalidated`; deletion removes the key record but retains a `KEY_DELETED` recovery tombstone that blocks replacement. |
| Failure handling | PASS at injected boundary | Transaction-aborted, quota, unavailable connection and permission/private-mode errors are classified and fail closed. Real browser quota/private-mode behavior remains untested. |
| Revocation | PASS | Revocation removes private key material, retains redacted public status and is terminal/non-regenerating. |
| Exposure boundary | PASS | Key handles are non-enumerable; metadata, lifecycle markers, ordinary snapshots, backup envelopes and diagnostics are public-only. |
| Sync lifecycle integration | PASS | `reconcileSyncKeyLifecycle()` uses `sync.js` transitions for available/rotating/invalidated/recovery outcomes and keeps `syncEnabled: false`; it does not add transport or authorization. |
| Concurrent operations | PASS | Eight concurrent creates produce one durable identity and seven `already-exists` results; retrieval fingerprints agree. |

## M3 in-process authenticated-session acceptance matrix

| Check | Result | Evidence |
| --- | --- | --- |
| M2 key consumption | PASS | Both endpoint roles call the authoritative M2 `loadKey()` path for identity and device keys; available handles must remain non-extractable and metadata must match device/scope. |
| Key outcome closure | PASS | Invalidated, revoked, recovery-required, missing, corrupted, unavailable and deleted-tombstone outcomes never establish; source codes remain redacted failure metadata. |
| Two-role authentication | PASS | Client/server ECDSA proofs verify the complete transcript, role, identity fingerprint and session binding; each side invokes an explicit authorization callback. |
| Ephemeral agreement | PASS | Fresh non-extractable ECDH P-256 ephemeral pairs feed the existing HKDF-SHA-256/AES-256-GCM directional derivation; both directions exchange authenticated frames. |
| Finished confirmation | PASS | Both roles exchange encrypted `handshake.finished` sequence-zero frames before entering `established`; tampering is terminal. |
| Lifecycle | PASS | Required states, guarded transitions, expiration, suspension/resume, M2 revalidation, invalidation, revocation, failure and terminal idempotency are covered. |
| Adversarial input | PASS | Downgrade, malformed, scope, proof, signature, nonce, replay, direction, sequence and unauthorized-peer fixtures fail closed without plaintext release. |
| Authority separation | PASS | M3 snapshots report `synchronizationReady: false` and `syncEnabled: false`; no Phase 4A consent, conflict, tombstone, correction or export path is changed. |
| Evidence boundary | PASS locally | Node 22 Web Crypto and fake IndexedDB only; no network, browser/device, hardware-backed, interoperability, deployment or independent-review claim is made. |

## M4 durable local encrypted-outbox acceptance matrix

| Check | Result | Evidence |
| --- | --- | --- |
| Dedicated namespace and schema | PASS | `aether-encrypted-outbox-v1` version 1 creates only the `records` store; ordinary snapshots and fallback backends are not used. |
| Stable structured records | PASS | Bounded stable IDs, record type, scope, schema version, M2 key ID/generation, timestamps, bounded metadata, state and digest are validated. |
| Encryption before persistence | PASS | Payload JSON is encrypted with the existing M1 AES-GCM secure-frame primitive before `records.add()`; raw records contain no payload/plaintext field. |
| Authenticated metadata binding | PASS | M1 additional authenticated data binds record ID/type/scope/schema/key ID/generation/creation time/metadata; modified AAD, metadata and cross-record ciphertext substitution fail closed. |
| M2 key lifecycle | PASS | Every encrypt/decrypt boundary calls M2 `loadKey()`; missing, invalidated, revoked, recovery-required and deleted-tombstone outcomes do not regenerate or substitute a key. |
| M3 separation | PASS | M4 imports M1/M2-compatible crypto only; M3 session code/secrets are not persisted or used as storage keys. |
| State machine | PASS | State history is `created → encrypted → persisted → ready`; guarded reserve, local acknowledgement, failure, retry, release and deleted-tombstone transitions are tested. |
| Local/remote distinction | PASS | `acknowledged-locally` returns `remoteDelivered: false`; there is no transport, receipt, operation-acceptance or remote-delivery path. |
| Integrity/corruption | PASS | SHA-256 canonical envelope digest, structural validation, frame authentication and AAD checks detect malformed/corrupt records. |
| Atomic/interruption-safe writes | PASS at fake-IndexedDB boundary | Encrypted insertion is transactional; an injected interruption leaves only an encrypted `persisted` record, and restart recovery promotes it only after authentication. Browser-killed transactions remain external. |
| Bounds and exhaustion | PASS | Payload, metadata, active-record and total-byte limits reject exhaustion without local fallback; IndexedDB quota/errors are fail-closed. |
| Restart/concurrency/idempotency | PASS | New adapter reloads records, concurrent distinct inserts commit safely, duplicate IDs reject, and deletion tombstones are idempotent and prevent reuse. |
| AetherStore composition | PASS | Explicit delegation methods keep outbox plaintext out of ordinary messages, events, snapshots and exports; Phase 4A authority is unchanged. |
| Evidence boundary | PASS locally / external unverified | Node Web Crypto and fake IndexedDB only; no browser/device, M5/M6 transport, deployment, interoperability, hardware-backed or production E2EE claim. |

## Automated checks

| Check | Result | Evidence |
| --- | --- | --- |
| Clean install from lockfile | PASS | `npm ci` added 12 packages and reported 0 vulnerabilities. The lockfile includes WebLLM and the dev-only IndexedDB shim. |
| Unit/integration/boundary tests | PASS | `npm test`: 167 passed, 0 failed on the latest M4 run; `node --test tests/encrypted-outbox.test.mjs`: 9 passed, 0 failed. |
| JavaScript syntax | PASS | Final `npm run check` passed for server, build script, service worker, app, persistence, provider adapters and all core modules, including `src/core/encrypted-outbox.js`. |
| Production shell check | PASS | Final `npm run build` reported 32 deployable shell/module files present, including `src/core/persistence.js`, `src/core/secure-key-store.js`, `src/core/secure-session.js` and `src/core/encrypted-outbox.js`. |
| Whitespace | PASS | Final `git diff --check` passed. |
| Static HTTP server | PASS | Node server tests start the server, exercise the API health/validation path and confirm security headers/traversal rejection. |
| Server-managed gateway | PASS | Tests confirm safe health output, invalid request rejection, explicit 503 when unconfigured, bounded OpenAI-compatible response boundary and no frontend credential header. |
| Remote SSE boundary | PASS | The remote adapter test parses two SSE deltas and confirms the frontend request contains no authorization header. |
| WebLLM catalogue discovery | PASS | Node test imports the installed package catalogue and finds the selected Llama 3.2 1B model id. |
| WebLLM browser/WebGPU probe | REAL RUNTIME VERIFIED for controlled route | The local Node probe remains unavailable, but repaired push run `47707574234` and the preserved earlier runs observed a non-fallback browser adapter/device and `shader-f16`. |
| IndexedDB migration | PASS | `fake-indexeddb` test migrates a legacy localStorage state, writes a checksummed IndexedDB snapshot and reloads it with verified integrity. |
| IndexedDB restart continuity | PASS | A second store instance reads retained messages and approved memory from the same fake IndexedDB database. |
| Async hydration/write race | PASS | A mutation made before the second store finishes hydration is merged with the persisted state and survives the next write. |
| Corruption recovery | PASS | A stored envelope is tampered with; checksum validation rejects it, the live state remains usable, the previous committed snapshot can recover it, and the diagnostics surface recovery. |
| Unavailable storage recovery | PASS | A throwing IndexedDB implementation degrades to an explicit memory-only backend without losing the live record. |
| Storage estimate/error classification | PASS | Usage/quota/persisted-state signals are reported when the browser exposes them; quota, permission/private-mode, transaction-abort and connection failures remain classified rather than presented as durable success. |
| Backup integrity | PASS | Exported backup carries a checksum; changed canonical state or compatibility mirrors are rejected before import. |
| Opt-in retention | PASS | Existing core and persistence tests confirm non-retained messages are omitted from persisted snapshots while explicit export contains the live session. |
| Duplicate memory handling | PASS | Duplicate lexical content returns one authoritative active record and emits the deduplication signal. |
| Contradiction/correction/expiration | PASS | Existing intelligence and memory tests surface conflicts, supersede corrections and exclude expired records. |
| Bounded context and summary | PASS | Tests enforce a character budget, bounded summary and untrusted summary/memory/evidence delimiters. |
| Provider lifecycle | PASS | Providers start catalogued; load can be cancelled; a loaded model remains `LOADED / UNVERIFIED`; `active` follows validated inference; failure returns deterministic local fallback. |
| Contextual streaming/cancellation | REAL RUNTIME VERIFIED for controlled route | Repaired run `47707574234` and the preserved earlier runs captured streamed genuine inference, pre-inference cancellation, active-task cancellation and streaming provider interruption; boundary tests remain separate. |
| PWA shell reference | PASS static | Build checks required files and the service worker precaches `src/core/persistence.js`; service-worker execution was not run in a browser. Manifest scope/start URL, iOS metadata and lifecycle cleanup are present; physical Safari/PWA behavior remains open. |

## Measured runtime fields

The browser writes these observations into bounded `state.metrics`/event records:

- `startupMs` and `hydrationMs` after the initial `store.ready` barrier.
- Recent turn/response latency values.
- Recent provider `inferenceLatencies`.
- Recent `modelLoadLatencies`, including failed/cancelled loads.
- Context character count, truncation and summary inclusion in each model decision event.
- WebLLM probe resources where exposed: `navigator.deviceMemory`, JS heap metrics, GPU limits, adapter metadata and load progress.
- Bounded `resourceSamples` for startup, model-load, inference and camera-capture observations when the browser exposes the relevant metrics.
- Storage backend, status, integrity, failure category, last save/recovery error, usage/quota estimate and persisted-state signal in Diagnostics.
- WebLLM cache backend and Cache Storage entry/content-length accounting when Cache Storage is exposed; this is partial accounting, not artifact hash verification.
- Page lifecycle pause/cleanup events, microphone mute state, camera facing mode/switching and bounded session resource samples.

These are session observations, not claims about iPhone performance. No performance numbers should be copied from one browser/device to another without a new run.

## Acceptance matrix

| Capability | Current status | Boundary/evidence |
| --- | --- | --- |
| Local text conversation | OPERATIONAL | Deterministic rules adapter, existing tests and UI path. It is not a general language model. |
| Real WebGPU/model discovery | REAL RUNTIME VERIFIED for controlled route | Repaired run `47707574234` and the preserved earlier runs loaded the exact model from the real artifact/cache path on macOS 15 arm64; the local sandbox remains unable to run WebGPU. |
| Model load progress/cancellation | REAL RUNTIME VERIFIED for controlled route | Explicit load/progress and real inference cancellation passed; repaired run `47707574234` and the preserved earlier runs also proved controlled module-discovery/download failure provenance and successful retry. |
| Validated provider activation | OPERATIONAL | Runtime remains catalogued/loaded/degraded until validated inference; only successful validated output sets active. |
| Deterministic fallback | OPERATIONAL | Provider-not-ready, load failure and inference failure tests return local rules without changing the selected provider label. |
| IndexedDB persistence | REAL RUNTIME VERIFIED for exercised desktop route | Browser reload and a two-tab concurrent-write run persisted durable state in IndexedDB; private-mode/quota and browser-killed-write cases remain open. |
| Long-term/working memory | PARTIAL | Typed records, retention, provenance, evidence class, project ID, ranking, correction, expiry, deletion and deduplication exist. No embeddings/vector store or automatic semantic consolidation is claimed. |
| Conversation continuity | REAL RUNTIME VERIFIED for exercised desktop route | Repaired run `47707574234` and the preserved earlier runs completed eight genuine turns with bounded context evidence; a full externally reviewed follow-up/topic-shift transcript and retained conversation across reload remain open. |
| Backup/export/import | OPERATIONAL AT STORE BOUNDARY | Checksummed versioned envelope, mirror/collection validation and tamper rejection tested. Not encrypted. |
| Remote OpenAI-compatible provider | OPERATIONAL BOUNDARY / NOT CONFIGURED | Same-origin server route, server-managed secret, HTTPS upstream requirement, rate/context limits, timeout, disconnect cancellation and SSE support exist. No remote service was configured or called in this sandbox. |
| Privacy/credential boundary | PASS AT CODE BOUNDARY | No frontend credential input/path; remote policy and private-context sharing are separate opt-ins; server does not return its endpoint/key. Without the second consent, only the current turn is sent. |
| Browser/mobile/PWA | PARTIALLY VERIFIED | Controlled desktop browser/PWA shell and reload lifecycle passed; Mobile Safari, iOS permissions and physical-device behavior remain untested. |
| Safari iPhone 13 mini | NOT TESTED | No physical device. |
| Safari iPhone 16 | NOT TESTED | No physical device. |
| 20-minute resource/thermal session | NOT TESTED | Requires sustained browser/device run; no false result is recorded. |
| Camera/microphone/speech | PARTIALLY VERIFIED / NOT TESTED INTERACTIVELY | Feature detection, mute, camera switching, lifecycle stop, permission/error boundaries and browser/vendor disclosure are coded and deterministically covered; real permission/denial/audio behavior was not available. |
| Agency external side effects | NOT CONNECTED BY DESIGN | Approval/audit boundaries are tested; no external tool execution is claimed. |

## Manual Safari/iPhone protocol

Run separately on HTTPS and record the result as **automated**, **simulator** or **physical-device** evidence:

1. Open the PWA on iPhone 13 mini and iPhone 16 in Mobile Safari; record OS/browser/build, viewport, orientation and first-paint/startup/hydration metrics.
2. Confirm no camera/microphone prompt occurs on first load. Inspect the Diagnostics storage backend and integrity status.
3. Send ten turns covering a topic reference; enable retention, reload, retrieve, edit, deduplicate, correct, delete and export/import a backup. Tamper a copy and confirm import is blocked.
4. In Model Settings, inspect WebGPU/catalogue status. Load only with explicit consent; record model-download duration, progress, memory pressure, battery/thermal change, successful inference latency and cancellation behavior.
5. Enable network policy only with a deliberately configured test gateway. Keep **Share bounded private context remotely** off and confirm the request contains only the current turn/policy context; confirm same-origin routing, no API key and no upstream secret exposure. Only run a second deliberate consent case if the privacy review permits it.
6. Draft a plan; confirm it remains `awaiting-approval`. Approve/reject and confirm no real-world side effect occurred.
7. Exercise speech recognition/synthesis, barge-in interruption, camera permission/denial, capture/stop, image staging and the no-analyzer response. Record whether processing is browser-local or browser-vendor mediated; do not call a capture a visual result.
8. Background and foreground the PWA, then perform an offline reload. Record cache misses, storage behavior and any crash/thermal/battery pressure. Do not claim closed/locked monitoring.

## Limitations

- The sandbox has no Chrome/Chromium/Firefox/Playwright executable, iOS simulator or physical iPhone. Automated Node evidence cannot prove WebGPU, Safari layout, browser permission prompts, IndexedDB quota behavior, audio timing or device thermal behavior.
- The checksum is a corruption detector, not encryption, authenticity or an anti-tamper signature. Browser storage is readable by same-origin scripts and is not encrypted at rest.
- WebLLM model weights are not bundled. WebLLM may require additional artifact hosts/caches and a device-specific memory budget.
- The deterministic local adapter is not a general model; the remote gateway is optional and has not made a real external request in this sandbox.
- Speech, camera, vision understanding, VAD, ASR, TTS, viseme synchronization and background monitoring remain partial or unverified.

## Phase 3.3 integration update

Date: 5 December 2026 (UTC)

Phase 3.3 added and tested the integration seams without upgrading unavailable runtime evidence:

- Context budgets now reserve output capacity against a provider model window, keep the current turn, bound recent turns and mark memory/evidence as untrusted.
- Network requests default to current-turn-only. Conversation, memories and retrieved evidence require the separate `sharePrivateContext` consent in addition to the network policy; network-bound memory records are reduced to content/confidence and capped at two records.
- Continuity now reports the prior user turn, topic overlap, follow-up and topic-shift signals. The app keeps the current topic across short follow-ups rather than replacing it on every turn.
- Browser speech has explicit rate normalization, queued/speaking cancellation, capability/error status and an explicit `offline: unverified` label. This is not evidence that browser speech recognition or synthesis works offline.
- Vision has a bounded image MIME/size validator, in-memory staging and a real analyzer interface. With no analyzer registered, analysis returns `unavailable`; capture/staging never becomes a visual-understanding claim.
- Runtime states now distinguish `OBSERVING`, `PROCESSING` and `UNAVAILABLE`; camera/image controls use those states rather than presenting capture as understanding.
- Resource samples are bounded in local metrics for startup, model load, inference and camera capture. They remain session observations and are not iPhone performance claims.

### Phase 3.3 automated evidence

| Check | Result | Evidence |
| --- | --- | --- |
| Unit/integration/boundary tests | PASS | `npm test`: **66 passed, 0 failed**. Added `tests/phase33.test.mjs` with context/privacy, continuity, runtime, voice, vision and non-browser sensor cases. |
| JavaScript syntax | PASS | `npm run check` passed, including the new voice and vision modules. |
| Production shell check | PASS | `npm run build` reported **23 deployable shell/module files**. |
| Whitespace | PASS | `git diff --check` passed after the Phase 3.3 edits. |
| Remote privacy boundary | PASS at code/unit boundary | Tests prove that remote context is empty without separate consent and that unrelated memory fields are stripped when consent is enabled. No real remote endpoint was configured. |
| Real WebLLM/WebGPU inference | NOT TESTED | No browser executable or WebGPU runtime is available. The provider remains unverified until explicit browser load and validated inference. |
| Real server-managed remote inference | NOT TESTED | No upstream endpoint, model configuration or credential is available. Gateway boundary tests are not real-provider evidence. |
| Browser speech/camera/image | NOT TESTED | No browser permission prompt, transcript, synthesis playback, camera frame or visual analyzer run was available. |
| Safari/PWA/iPhone 13 mini/iPhone 16 | NOT TESTED | No Safari runtime, simulator or physical devices are available. |
| Sustained memory/thermal/long-session behavior | NOT TESTED | Node unit tests cannot establish browser resource, battery, thermal, quota or 20-minute behavior. |

The historical Phase 3.3 classification is **implementation audited; automated boundaries PASS; critical runtime/provider/browser/device acceptance NOT TESTED**. It is retained as historical evidence and is superseded for current Phase 3.5 scope by the reviewed matrix and current addenda below.

## Phase 3.4 audit addendum

The full current audit is in [PHASE3_4_AUDIT.md](PHASE3_4_AUDIT.md). It supersedes no historical result; it adds a dated acceptance record for the current tree.

- `npm ci`: **PASS**, 12 packages installed, 0 vulnerabilities.
- `npm audit --omit=dev --audit-level=high`: **PASS**, 0 vulnerabilities.
- `npm test`: **PASS**, 66 passed, 0 failed.
- `npm run check`: **PASS**.
- `npm run build`: **PASS**, 23 deployable shell/module files.
- `git diff --check`: **PASS**.
- Direct local Node server probes: **REAL RUNTIME VERIFIED** only for safe unconfigured gateway/static behavior (`/api/inference/health` 200, unconfigured POST 503, traversal probes 403 and security headers present). This is not upstream-provider evidence.
- No browser executable, WebGPU runtime, configured remote provider, visual analyzer, iOS simulator or physical iPhone was available. Real WebLLM inference, real remote inference, browser voice/camera permissions and behavior, image understanding, browser IndexedDB lifecycle, service-worker execution, PWA/Safari behavior, and iPhone 13 mini/iPhone 16 acceptance remain **NOT TESTED** or **UNAVAILABLE**.
- No new feature integration or simulated test was added. The existing 66 tests were sufficient to cover the audited regression boundaries; the report provides the external/manual procedure needed to collect missing evidence.

## Phase 3.5 controlled acceptance addendum

The full current report is in [PHASE3_5_AUDIT.md](PHASE3_5_AUDIT.md). It records model investigation and does not overwrite the historical Phase 3.4 result.

- `npm ci`: **PASS**, 12 packages installed, 0 vulnerabilities.
- Installed WebLLM catalogue inspection: **AUTOMATED TESTED**. `@mlc-ai/web-llm@0.2.89` exposes `Llama-3.2-1B-Instruct-q4f16_1-MLC` with catalogue VRAM `879.04 MB`, `low_resource_required: true` and a `4096`-token context.
- WebLLM prerequisite probe: **AUTOMATED TESTED**. The adapter returned `ok: false, reason: "browser runtime is unavailable"`; Node exposed neither `window` nor `navigator.gpu`, and `/dev/dri` was absent.
- Fresh local static/gateway sanity probe: **REAL RUNTIME VERIFIED** only for non-model behavior. `/` returned 200, health returned 200 with `configured:false`, unconfigured POST returned 503, traversal probes returned 403 and security headers were present.
- Selected candidate: `Llama-3.2-1B-Instruct-q4f16_1-MLC`. It remains a candidate only; the model artefact licence requires separate review.
- Actual model download, initialization, prompt, generated response, streaming, cancellation, recovery and resource measurement: **NOT TESTED**. `CreateMLCEngine()` was not reached.
- Real multi-turn model continuity, real browser IndexedDB lifecycle, voice permissions/playback, visual analysis, PWA/Safari and iPhone 13 mini/iPhone 16: **NOT TESTED** or **UNAVAILABLE**.
- The deterministic local adapter and existing provider/persistence/privacy boundaries remain automated evidence only; no mock is counted as genuine inference.

## Canon execution milestone addendum

The repository now executes the next independent workstream without overstating external capability:

- `npm run requirements`: **PASS**, 408 canon requirements extracted into `docs/AETHER_REQUIREMENTS.json`; the SHA-256 source hash is checked by `npm run build`.
- `npm test`: **PASS**, 82 passed, 0 failed. New coverage includes bounded local task execution/cancellation/recovery, structured failed agency results, approval reopening, declared tool contracts/timeouts, project-memory isolation and remote-provider timeout.
- `npm run check`: **PASS**, including `src/core/tasks.js`.
- `npm run build`: **PASS**, 24 deployable shell/module files and synchronized canon inventory.
- `npm audit --omit=dev --audit-level=high`: **PASS**, 0 vulnerabilities.
- `git diff --check`: **PASS**.
- Local server smoke test: **REAL RUNTIME VERIFIED** for the static shell, `/src/core/tasks.js`, canon inventory delivery, CSP/Permissions-Policy/security headers, unconfigured gateway health/503 behavior and traversal denial. This does not establish model or browser acceptance.
- The approved plan path now runs a real bounded local preparation/verification workflow and records checkpoints; durable task records retain goal, constraints, plan version, approvals, tool-call status, outputs, verification and restart-recovery reasons; tool contracts, timeout categories and the 32-step/30-second runner budget are explicit; it does not claim to complete arbitrary external work.

External Chromium/WebGPU/model artifact, physical-device, voice-permission, camera, genuine visual analyzer and real browser IndexedDB evidence remain **NOT TESTED** or **UNAVAILABLE**.

## Phase 3.5 implementation follow-up — commit `e347d62` (historical)

This addendum records the implementation and automated regression evidence available before the later controlled browser run. Its statements that browser/model evidence was missing are historical for that checkpoint; the current controlled acceptance is recorded below.

- Exact model path: `Llama-3.2-1B-Instruct-q4f16_1-MLC` is the only model exposed by the AETHER WebLLM provider descriptor for this phase. The installed WebLLM catalogue remains the source of artifact URLs and metadata.
- Direct adapter: WebLLM now receives the selected app configuration, uses the installed `MLCEngine`/`CreateMLCEngine` lifecycle, reports WebGPU/device/artifact/cache/model provenance, forwards JSON response formats, streams deltas, propagates abort/interrupt, and supports cancellation plus unload cleanup.
- Cognition boundary: genuine WebLLM output is parsed as a bounded JSON decision only for an explicitly loaded WebLLM provider. Invalid JSON, unsafe direct-execution text, missing approval, oversized plans, invalid dependencies and cycles are rejected. Valid model decisions become approval-bound planner records; they do not directly invoke tools.
- Agency boundary: declared permissions are checked before invocation; missing permissions prevent invocation; external side effects remain approval-bound; output schemas are checked; structured `{ ok: false }` results remain failures/cancellations; active duplicate execution is rejected; timeout and restart recovery remain visible.
- Provenance: provider id, exact model id, request id, execution mode, fallback/genuine flag and model/artifact metadata are persisted in runtime state/messages/events. Deterministic fallback remains `genuine: false` and is never accepted as model cognition.
- Automated evidence: `npm test` **PASS — 94 passed, 0 failed**; `npm run check` **PASS**; `npm run build` **PASS — 25 deployable shell/module files, 408 requirements synchronized**; `npm audit --omit=dev --audit-level=high` **PASS — 0 vulnerabilities**; `npm run requirements` **PASS — 408 requirements**; `git diff --check` **PASS**.
- Local runtime evidence: a fresh `0.0.0.0:4173` server returned root/module/health 200, unconfigured inference 503, traversal 403 and security headers. This is shell/gateway evidence only, not browser or model evidence.
- Unit tests include an injected fake WebLLM engine to verify adapter contracts. They are explicitly not a genuine browser/model run.

At the `e347d62` checkpoint the environment still had no browser executable, WebGPU implementation, `/dev/dri`, permitted model-artifact route, configured remote provider or physical device, so the listed real-runtime capabilities were **NOT TESTED** or **UNAVAILABLE** at that time. Phase 3.5 remained incomplete at that checkpoint.


## Phase 3.5 controlled acceptance addendum — run `47662375223`

The genuine acceptance workflow passed on an authorized GitHub macOS 15 arm64 host with SwiftShader disabled. Raw browser/model evidence is preserved at [`docs/real-webllm-evidence/47662375223/evidence.json`](docs/real-webllm-evidence/47662375223/evidence.json).

- `npm test`: **PASS**, 106 passed, 0 failed; `npm run check`, `npm run build` and `git diff --check`: **PASS**. (The earlier report's `97` was a count typo; the authoritative run record is 106.)
- WebGPU prerequisite: **REAL RUNTIME VERIFIED** — secure context, non-fallback adapter, device creation and `shader-f16`.
- Exact model load/inference: **REAL RUNTIME VERIFIED** — `Llama-3.2-1B-Instruct-q4f16_1-MLC`, `webllm`, `browser-webgpu`, streamed output, structured decision valid, `fallback: false`, `genuine: true`.
- Agency path: unapproved rejection, explicit approval, bounded three-step local execution, all verification checks, and a genuine task-result response with boolean `genuine: true`.
- Cancellation/lifecycle: pre-inference, active-task and streaming cancellation; browser reload task recovery; model load after reload; model unload/reload; and post-lifecycle genuine inference all passed.
- Evidence quality: zero page errors and zero failed network requests; browser resource/storage/adapter telemetry was captured. No physical-device, interactive voice, visual-analyzer, long-continuity, multi-tab/quota or controlled load-failure recovery claim is made.

This addendum upgrades only the exercised desktop WebLLM route. Phase 3.5 remains incomplete because the remaining acceptance scope is still open or unavailable.

## Phase 3.5 controlled acceptance addendum — run `47667391104`

The follow-up genuine acceptance workflow passed on an authorized GitHub macOS 15 arm64 host. Raw evidence is preserved at [`docs/real-webllm-evidence/47667391104/evidence.json`](docs/real-webllm-evidence/47667391104/evidence.json).

- Controlled failure/retry: **PASS** — blocking the WebLLM module request recorded retryable `failure_phase: module-discovery` and `failure_category: download`; the provider was not activated, and the restored route loaded the exact model on retry.
- Long continuity: **PASS** — eight consecutive turns were genuine, with bounded context evidence and `maxContextCharacters: 2710`.
- Multi-tab/concurrent writes: **PASS** — two tabs recorded model contention with `failure_phase: coordination`/`failure_category: contention`, persisted both tab memories to IndexedDB, and reported distinct runtime session IDs. The workflow now fails closed if this boundary regresses.
- Resource boundary: **PARTIALLY VERIFIED** — browser resource samples and battery snapshots were captured; no controlled battery-discharge period or standardized thermal API was available.
- Page errors: **PASS** — zero page errors. The single failed request was the deliberately blocked controlled-failure module request and is expected evidence.
- Latest local regression suite: **PASS** — 106 tests, including concurrent IndexedDB writers merging both durable records while preserving each runtime session.

The run does not close private-mode/quota, browser-killed write recovery, interactive voice, Mobile Safari/iPhone, sustained thermal/battery discharge or genuine visual understanding. Phase 3.5 remains incomplete.

## Phase 3.5 controlled acceptance evidence refresh — run `47668336301`

A subsequent rerun after the ledger/test update passed on the authorized GitHub macOS 15 arm64 host. Raw evidence is preserved at [`docs/real-webllm-evidence/47668336301/evidence.json`](docs/real-webllm-evidence/47668336301/evidence.json).

- Controlled failure/retry: **PASS** — retryable `module-discovery`/`download` provenance was recorded, the provider was not activated before retry, and the restored route loaded the exact target model.
- Long continuity: **PASS** — eight genuine turns completed with `maxContextCharacters: 2971`.
- Multi-tab/concurrent writes: **PASS** — contention remained classified as `coordination`/`contention`, both tab memories were in the final IndexedDB snapshot, and the two runtime session IDs were distinct.
- Resource boundary: **PARTIALLY VERIFIED** — battery snapshots were available and showed `charging: true`; no controlled discharge period or standardized thermal API was available.
- Evidence quality: **PASS** — zero page errors; the single failed request was the deliberate controlled-failure module request.
- Local regression suite after the persistence repair: **PASS** — 106 tests, including concurrent IndexedDB writers merging both durable records while preserving each runtime session.

This refresh does not close private-mode/quota, browser-killed write recovery, interactive voice, Mobile Safari/iPhone, sustained thermal/battery behavior or genuine visual understanding. Phase 3.5 remains incomplete.

## Phase 3.5 controlled acceptance evidence refresh — run `47669683747`

A further rerun on the authorized GitHub macOS 15 arm64 host passed after the evidence refresh commit. Raw evidence is preserved at [`docs/real-webllm-evidence/47669683747/evidence.json`](docs/real-webllm-evidence/47669683747/evidence.json).

- Controlled failure/retry: **PASS** — retryable `module-discovery`/`download` provenance was recorded, the provider was not activated before retry, and the restored route loaded the exact target model.
- Long continuity: **PASS** — eight genuine turns completed with `maxContextCharacters: 2585`.
- Multi-tab/concurrent writes: **PASS** — contention remained classified as `coordination`/`contention`, both tab memories were in the final IndexedDB snapshot, and the two runtime session IDs were distinct.
- Resource boundary: **PARTIALLY VERIFIED** — battery snapshots were available and showed `charging: true`; no controlled discharge period or standardized thermal API was available.
- Evidence quality: **PASS** — zero page errors; the single failed request was the deliberate controlled-failure module request.

This refresh does not close private-mode/quota, browser-killed write recovery, interactive voice, Mobile Safari/iPhone, sustained thermal/battery behavior or genuine visual understanding. Phase 3.5 remains incomplete.

## Phase 3.5 engineering closure addendum — repaired workflow confirmed

This addendum records the final repository-solvable implementation state and the reviewed acceptance-matrix operation. **Phase 3.5 engineering is complete; full external acceptance remains PARTIALLY VERIFIED.**

- `npm test`: **PASS — 110 passed, 0 failed**.
- `npm run check`: **PASS**.
- `npm run build`: **PASS — 27 deployable shell/module files; 408 canon requirements synchronized**.
- `npm run requirements`: **PASS — 408 requirements; canon SHA `a60aa342da6e18a97cc88e5d6758123177e47b803632ea7cdae2409d11895ef2`**.
- `npm audit --omit=dev --audit-level=high`: **PASS — 0 vulnerabilities**.
- `git diff --check`: **PASS**.
- `npm run phase35:matrix`: **PASS — 408 manually reviewed rows; `VERIFIED: 50`, `PARTIALLY VERIFIED: 222`, `BLOCKED BY EXTERNAL REQUIREMENT: 34`, `NOT TESTED: 102`, `FAILED: 0`**.
- `npm run phase35:package`: **PASS — 12 required handoff artifacts, 14 referenced evidence paths and 38 mapped source/test paths validated**.
- Static/gateway smoke on `PORT=4174`: **PASS** — root 200 with CSP/Permissions-Policy/nosniff, health 200 configured false, unconfigured inference POST 503, traversal 403.
- GitHub WebLLM repair confirmation: push run `47707574234` **PASS** and committed genuine evidence at `e03589f`; matching PR run `47707578302` **PASS**. Later PR-triggered run `47708548336` is **ACTION_REQUIRED** with no browser job; at the current skip-CI handoff head, PR #1 is open, its check rollup is empty and GitHub reports merge state **UNKNOWN**; the last non-skip handoff head reported **CLEAN**. This workflow state is not a failure of the repaired desktop browser job.
- Restart-recovery evidence: the repaired harness waited for durable `task.started`, verified persisted `running`/`verifying`, reloaded, and observed `task.recovery_required` in [`docs/real-webllm-evidence/47707574234/evidence.json`](docs/real-webllm-evidence/47707574234/evidence.json).

Repository-solvable work in this pass includes current/previous checksummed IndexedDB snapshots and recovery, transaction/error classification, storage usage/quota/persisted-state telemetry, WebLLM Cache Storage accounting where exposed, explicit unvalidated artifact-integrity metadata when the installed catalogue exposes no digest, stable agency idempotency keys, camera facing-mode switching, microphone mute and speech volume persistence, page visibility/pagehide cleanup, iOS/PWA metadata, low-resource avatar animation suppression, the durable restart-recovery harness repair and the separate external acceptance package. Deterministic tests and the genuine desktop workflow prove these boundaries; they do not prove physical microphone/camera, Mobile Safari/iPhone, private-mode/quota, browser-killed writes, visual-analyzer, thermal or controlled battery results.

The reviewed matrix is the definitive Phase 3.5 row ledger for this pass. Its `manualReview.basis` field distinguishes automated repository evidence, genuine desktop evidence, repository boundaries with open acceptance, external prerequisites and no qualifying evidence. The latest genuine desktop WebLLM evidence is the repaired run `47707574234`; no voice, visual, physical-device or full-external-acceptance claim is made. The exact next implementation task is the Phase 4 local-only sync ADR and conflict-state-machine fixtures, as defined in `docs/PHASE4_READINESS.md`.
