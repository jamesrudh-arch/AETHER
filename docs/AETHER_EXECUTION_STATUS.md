# AETHER execution status

Date: 5 December 2026 (UTC)
Canon: [`AETHER_MASTER_CANON.html`](../AETHER_MASTER_CANON.html)
Requirement inventory: [`AETHER_REQUIREMENTS.json`](AETHER_REQUIREMENTS.json) — 408 canon-derived requirements
Branch: `arena/525782f8-aether`
Base: `900e1bb`
Latest genuine AETHER source commit before cleanup: `d6f571c` (Phase 4A contract-helper tidy; milestone implementation at `48cc282`)
AETHER-only cleanup commits: `89634a8` removed the contaminated slice; `c15e1f5` restored legitimate safety boundaries; final execution-ledger update: `02afcb5`
Authenticated sync design/crypto milestone: `aad4be3` (`Add authenticated sync crypto foundation and security design`); M2 persistent key-store implementation and lifecycle completion: `afe0145` (`Complete M2 local key lifecycle boundary`); M3 in-process authenticated session and M4 durable local encrypted-outbox implementation are on the current working branch. The M4 implementation is committed at `784ff3d`; this branch also carries the refreshed verification and traceability metadata.
Latest genuine acceptance evidence commit: `c2f11cf` (`Record real WebLLM acceptance evidence 47773449283`)
AETHER contamination audit and cleanup report: [`AETHER_CONTAMINATION_REMOVAL_REPORT.md`](AETHER_CONTAMINATION_REMOVAL_REPORT.md)
Reviewed Phase 3.5 matrix: `docs/PHASE3_5_REQUIREMENT_MATRIX.json` — 408 rows; 50 `VERIFIED`, 222 `PARTIALLY VERIFIED`, 34 `BLOCKED BY EXTERNAL REQUIREMENT`, 102 `NOT TESTED`, 0 `FAILED`.
External handoff: `docs/PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md`.
External register: `docs/PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md`.
Phase 4 handoff: `docs/PHASE4_READINESS.md`.
Phase 4A ADR: `docs/PHASE4A_SYNC_ADR.md`; verification: `docs/PHASE4A_VERIFICATION.md`.
Authenticated transport/E2EE design: `docs/AUTHENTICATED_TRANSPORT_ADR.md`, `docs/END_TO_END_ENCRYPTION_ADR.md`, `docs/AUTHENTICATED_SYNC_PROTOCOL.md`, `docs/AUTHENTICATED_SYNC_THREAT_MODEL.md` and `docs/AUTHENTICATED_SYNC_IMPLEMENTATION_PLAN.md`.
M4 traceability/blocker register: `docs/M4_TRACEABILITY.md`.
M1/M2/M3/M4 authenticated-sync milestones: `src/core/secure-sync.js` with `tests/secure-sync.test.mjs`, `src/core/secure-key-store.js` with `tests/secure-key-store.test.mjs`, `src/core/secure-session.js` with `tests/secure-session.test.mjs` and `src/core/encrypted-outbox.js` with `tests/encrypted-outbox.test.mjs`; no production transport, remote delivery or production E2EE deployment is claimed.
PR #1 remains open against `main`; this work does not merge the PR or modify `main`. Current CI metadata is not treated as AETHER acceptance evidence.

## Current state

Phase 3.5 engineering implementation is **COMPLETE**: repository-solvable work and the durable restart-recovery harness repair are committed, local gates pass, and the repaired genuine desktop workflow passed. Full external acceptance is **PARTIALLY VERIFIED**, not complete: the successful desktop route does not establish physical iPhone/Safari, real microphone/camera, visual understanding, private/quota, browser-process termination, sustained battery/thermal or configured remote-inference acceptance. The exact candidate `Llama-3.2-1B-Instruct-q4f16_1-MLC` loaded and generated on an authorized macOS 15 arm64 host; the local-first architecture, approval boundary and fallback honesty remain intact.

The repository is AETHER-only after the contamination cleanup documented in [`AETHER_CONTAMINATION_REMOVAL_REPORT.md`](AETHER_CONTAMINATION_REMOVAL_REPORT.md). The last genuine AETHER source commit before the removed trading slice was `d6f571c`; no trading implementation or acceptance claim is retained in the current tree.

The authenticated transport/E2EE design is **DESIGN COMPLETE FOR INTERNAL REVIEW**. M1, M2 and M3 remain **AUTOMATED TESTED** at their local contract boundaries. M4 is **AUTOMATED TESTED at the Node/fake-IndexedDB boundary** for the dedicated encrypted outbox and AetherStore composition. The implementation uses Web Crypto P-256 identity/ephemeral keys, transcript-bound proofs, HKDF-SHA-256 directional derivation, AES-256-GCM authenticated frames, bounded replay state, a separate non-extractable identity/device keyring and a separate encrypted record store. M4 derives a non-extractable local key from the M2 device generation, authenticates record metadata, detects corruption/substitution, bounds resources, recovers interrupted encrypted writes and never uses M3 ephemeral session secrets as a storage key. It has no network transport, enrollment, offline/reconnection delivery, remote acknowledgement, authorization service or production E2EE deployment; browser/device storage acceptance, hardware-backed status and external review remain unclaimed.

Phase 4A local-only synchronization contract work is **AUTOMATED TESTED** and repository-solvable complete: `src/core/sync.js` provides versioned schemas and deterministic transitions; `tests/sync.test.mjs` covers consent/key invalidation, unauthorized operations, conflicts, deletion/correction, export, migration and interruption; the module has no transport, connector, credential, trading, wallet or payment path. This is not remote-sync, end-to-end-encryption, physical-device or external-provider evidence.

- Canon requirement inventory: **IMPLEMENTED**
- Bounded local task execution and recovery: **AUTOMATED TESTED + REAL RUNTIME VERIFIED**
- Event correlation/provenance fields: **AUTOMATED TESTED + REAL RUNTIME VERIFIED**
- Project-scoped memory retrieval: **AUTOMATED TESTED**
- Structured model-decision validation and plan handoff: **AUTOMATED TESTED + REAL RUNTIME VERIFIED**
- Agency permission, schema, approval, duplicate, timeout, cancellation and recovery boundaries: **AUTOMATED TESTED + REAL RUNTIME VERIFIED**
- Local static/gateway smoke behavior: **REAL RUNTIME VERIFIED**
- WebLLM catalogue and prerequisite probe: **AUTOMATED TESTED + REAL RUNTIME VERIFIED**
- Genuine WebLLM inference: **REAL RUNTIME VERIFIED** in runs `47662375223`, `47667391104`, `47668336301`, `47669683747`, repaired rerun `47707574234` and latest push run `47773449283`
- Latest completed genuine push result: run `47773449283` **PASS** and committed evidence at `c2f11cf`; matching PR run `47773457531` **PASS** for implementation head `f26443b`. The later PR run `47774119008` for evidence head `c2f11cf` is `action_required` with no browser job. Those historical workflow results are retained for provenance; the current cleanup commit is `89634a8`, and PR #1 remains open and unmerged against `main`.
- Restart recovery: **REAL RUNTIME VERIFIED** in `47707574234` and `47773449283` after the harness waited for durable `task.started`, checked persisted `running`/`verifying` state, reloaded, and observed `task.recovery_required`.
- Browser task/model reload persistence: **REAL RUNTIME VERIFIED** for the exercised desktop single-tab and two-tab paths
- Controlled load-failure recovery: **REAL RUNTIME VERIFIED** in runs `47667391104`, `47668336301`, `47669683747` and `47707574234`
- Eight-turn bounded continuity: **REAL RUNTIME VERIFIED** in runs `47667391104`, `47668336301`, `47669683747` and `47707574234`
- Multi-tab contention/session isolation/durable-memory merge: **REAL RUNTIME VERIFIED** in runs `47667391104`, `47668336301`, `47669683747` and `47707574234`
- Native quota handling: **REAL RUNTIME VERIFIED** only within Chromium run `47967635869` and its constrained persistent profile; private-mode, browser-killed write, voice/mobile acceptance: **BLOCKED BY EXTERNAL REQUIREMENT** or **NOT TESTED**, depending on the row-level minimum proof
- Genuine visual understanding: **BLOCKED BY EXTERNAL REQUIREMENT** — no authorized analyzer is installed or configured
- Reviewed Phase 3.5 matrix: **50 VERIFIED / 222 PARTIALLY VERIFIED / 34 BLOCKED BY EXTERNAL REQUIREMENT / 102 NOT TESTED / 0 FAILED** across 408 rows; every row carries a manual-review basis
- Phase 4A contract fixtures: **14 passed, 0 failed**; versioned schemas, explicit consent/key gates, deterministic conflict/deletion/correction semantics, export integrity and migration/operation recovery are covered.

## Current finalization pass

Phase 3.5 engineering implementation is complete after the browser restart-recovery harness repair; full external acceptance remains open. The current implementation pass closes repository-solvable boundary gaps without converting unavailable external evidence into a pass. IndexedDB now retains a checksummed current and previous snapshot, recovers and repairs a corrupt current record, classifies quota/permission/transaction/connection failures, and exposes storage usage/quota/persisted-state telemetry. WebLLM reports Cache Storage accounting where exposed and explicitly reports when catalogue artifact digests are absent. Agency proposals carry stable idempotency keys. Browser sensors expose microphone mute, speech volume, front/rear camera switching, page-visibility/pagehide cleanup and explicit lifecycle events. The PWA manifest/shell has explicit scope/start URL/iOS metadata, and the avatar has a low-resource mode while documenting that browser speech exposes no visemes.

The external handoff is [`PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md`](PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md), the actionable register is [`PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md`](PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md), the Phase 4 handoff is [`PHASE4_READINESS.md`](PHASE4_READINESS.md), and the row ledger is [`PHASE3_5_REQUIREMENT_MATRIX.json`](PHASE3_5_REQUIREMENT_MATRIX.json). The authenticated sync handoff is [`AUTHENTICATED_SYNC_VERIFICATION.md`](AUTHENTICATED_SYNC_VERIFICATION.md). The 167-test regression baseline remains green; the owner-approved M4 closure adds two focused fixtures, for 169 total tests and 11 focused M4 outbox fixtures. The closure covers required v1-to-v2 migration and both-success concurrent deletion at the Node Web Crypto/fake-IndexedDB boundary; syntax/check/build/requirements/package gates and a zero high-severity production audit remain green. The latest repaired genuine desktop route is confirmed by push run `47773449283` with evidence commit `c2f11cf`; physical iPhone/Safari, real interactive voice/camera, visual-analyzer, browser key-store/private-mode/quota/termination, sustained battery/thermal, configured remote-provider and authenticated transport/E2EE deployment gates remain open.

The Phase 4A local-only sync ADR and conflict-state-machine fixture set is complete. The authenticated transport/E2EE design, pure crypto contract, M2 dedicated non-exportable IndexedDB key-store adapter and M3 in-process authenticated session state machine are implemented at the local contract boundary. No server, connector, credential or external side-effect path was added here. The external register remains active; M4 local encrypted persistence is implemented, while M5 offline/reconnection and M6 production transport/authorization are not started.

## Authenticated sync design milestone

The design package establishes a layered boundary: TLS/HTTPS or WSS is the future outer transport; device identities are authorized separately; fresh P-256 ECDH sessions derive direction-separated HKDF-SHA-256 keys; AES-256-GCM authenticates ciphertext and the canonical frame header; sequence-derived nonces and a bounded replay window reject duplicate/stale frames; reconnect creates a new session; decrypted operations return to the Phase 4A conflict state machine. The relay is not trusted with plaintext content, but metadata exposure and endpoint compromise remain explicit residual risks.

M2 extends the pure crypto contract with `src/core/secure-key-store.js`. It persists non-extractable identity/device `CryptoKey` handles only in the separate `aether-secure-keyring-v1` IndexedDB `keys` store, upgrades v1 with public-only lifecycle markers, validates fingerprints/pairs on retrieval, supports local generation rotation, removes handles on corruption/invalidation/revocation, retains deletion recovery tombstones, classifies storage failures and blocks silent regeneration. `reconcileSyncKeyLifecycle()` maps outcomes through the existing `sync.js` lifecycle while keeping synchronization disabled. M2 does not implement enrollment or authenticated protocol rotation/remote recovery, and it does not claim browser/device interoperability. M4 owns the separate encrypted outbox rather than extending the key store. See [`AUTHENTICATED_SYNC_VERIFICATION.md`](AUTHENTICATED_SYNC_VERIFICATION.md) for the exact evidence boundary.

M3 adds `src/core/secure-session.js` without duplicating either M1 primitives or M2 storage. It loads both key roles through `loadKey()`, rejects every non-available outcome, verifies both transcript proofs, invokes an explicit authorization callback, establishes matching ephemeral material, exchanges encrypted finished confirmations and owns the required in-process state/replay/expiration lifecycle. Snapshots expose only redacted public metadata; `synchronizationReady` and `syncEnabled` remain false and Phase 4A remains authoritative. M3 is local Node/fake-IndexedDB evidence, not network authentication or production E2EE readiness.

## M4 durable local encrypted-outbox result

M4 is **AUTOMATED TESTED — LOCAL CONTRACT ONLY**. `src/core/encrypted-outbox.js` uses a dedicated `aether-encrypted-outbox-v1` IndexedDB store and the existing M1 AES-GCM frame primitive. It derives a non-extractable AES-GCM key on demand from an available M2 ECDH device generation through domain-separated HKDF; it never persists that key and never imports M3 ephemeral session material. Stored records contain only bounded non-sensitive envelope metadata, authenticated ciphertext/frame values and a SHA-256 corruption digest. Stable IDs, schema version, scope, record type, key ID/generation, creation time and metadata are authenticated; modified ciphertext/AAD, cross-record substitution and malformed/corrupt records fail closed.

The local state history is `created → encrypted → persisted → ready` with guarded `reserved`, `acknowledged-locally`, `failed` and `deleted` tombstone states. Duplicate IDs, missing/invalidated/revoked/recovery-required/deleted-tombstone keys, interruption after encrypted persistence, restart/reload, concurrency, resource limits and idempotent deletion are covered by `tests/encrypted-outbox.test.mjs` (**11 passed, 0 failed**). `AetherStore` exposes explicit delegation methods without putting outbox plaintext into ordinary snapshots or exports. Local acknowledgement returns `remoteDelivered: false`; it is not transport receipt, operation acceptance or remote delivery.

M4 local contract evidence is Node Web Crypto plus fake IndexedDB. Aggregate genuine Chromium run `47996905042` verified B1 reload/restart persistence, the owner-approved persistent-profile-only B2 policy, B3 native quota exhaustion and fail-closed encrypted-outbox behavior, and the committed B5 post-persist interruption/recovery harness boundary. B2 rejects ephemeral/private outbox use before key/record persistence with `OUTBOX_DURABILITY_UNAVAILABLE` and no ordinary-storage/plaintext fallback. Disk-backed B4 run `48009200106` on large-root ext4 captured filesystem pressure, web/CDP quota data and fresh-context recovery; the encrypted record survived and no browser diagnostic attributed eviction, so B4 remains blocked. Loopback-ext4 setup runs `48031962525` and `48032519696` both failed before the server or B4 harness and produced no acceptance artifact; no failure cause is inferred because runner logs were inaccessible. The Browser/OS environment owner must diagnose setup or provide a materially different approved environment before any further route attempt; the request is tracked in GitHub issue #4. The software-verifiable Canon requirement `CANON-20-361` is now PASS at commit `e7baf5947c94bb67983c9fb462fc1c5bb08a074b`: `npm test` ran all 24 test files and passed 179/179, with evidence at `docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/e7baf5947c94bb67983c9fb462fc1c5bb08a074b/npm-test.json` (SHA-256 `d240a7249a0a3083a2b356b272d17822a5f7dbea4b832cd115be71109b5ec35a`). This closes only the local regression criterion, not browser/device/reviewer acceptance. A focused agency boundary suite at exact commit `4e0a033e33863396f06db07471dfc6bc946b17b3` also passed 5/5 and closes five repository-local criteria: risk/side-effect classification, modular tool registration, untrusted tool-output validation, idempotency propagation/deduplication and exact human approval. Its evidence is `docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/4e0a033e33863396f06db07471dfc6bc946b17b3/agency-boundaries.json` (SHA-256 `7d65e22d919d63d2c1c0ea71cf058557dfe20cb794d70d7205dbd1ac26206642`). These local closures do not close B4, B6 or C1-C4. B6 still requires signed bundles from physical iPhone 13 mini and iPhone 16 Safari/PWA runs, and C1-C4 still require an independent signed report against the exact `a5932715908f658f7619af21f22c65866c87e268` artifact manifest. No hardware-backed protection, M5 offline/reconnection recovery, M6 production HTTPS/WSS transport or authorization, interoperability or production E2EE claim is made.

## Earlier implementation milestone (retained for provenance)

- `src/core/providers/webllm.js` now uses the installed WebLLM engine API, exact target-model catalogue lookup, WebGPU adapter/device probing, artifact/cache/model metadata, progress reporting, streaming, structured response formats, abort/interrupt propagation and best-effort load/unload cleanup.
- `src/core/models.js` now keeps catalogued/loading/loaded/active/degraded state separate from provider identity, preserves genuine/fallback provenance, rejects duplicate request IDs, supports load cancellation and waits for active generation cleanup during unload.
- `src/core/cognition.js` validates model JSON decisions, enforces the `agency.plan` approval boundary, bounds steps/dependencies, rejects unsafe direct-execution text and converts valid decisions through the existing planner schema.
- `src/core/planner.js` records model provenance and produces approval-bound, dependency-aware plans. `src/app.js` requests structured JSON only from an explicitly loaded WebLLM provider, persists `cognition.model_decision` evidence, and never labels deterministic fallback as genuine.
- `src/core/agency.js` enforces declared permissions before tool invocation, preserves structured unsuccessful tool results, prevents duplicate active action execution and forwards the bounded permission set to tools.
- The approved local task path still performs preparation/verification only. It does not connect arbitrary external side effects; user approval remains required before it runs.
- The service worker cache version and app shell include the cognition module; the static server serves WebAssembly and binary artifact MIME types.

## Verification performed at `d116ea2` (implementation at `44552db`)

- `npm test` — **106 passed, 0 failed**.
- `npm run check` — **PASS**.
- `npm run build` — **PASS**, 27 deployable shell/module files; 408 canon requirements synchronized.
- `npm audit --omit=dev --audit-level=high` — **PASS**, 0 vulnerabilities.
- `npm run requirements` — **PASS**, 408 requirements synchronized.
- `git diff --check` — **PASS**.
- Persistence regression repair: concurrent durable writes now merge against the latest IndexedDB snapshot while preserving each runtime tab session; corrupt-envelope recovery overwrites the invalid snapshot instead of remaining on fallback.
- The acceptance workflow now fails closed when its multi-tab isolation boundary reports `FAIL`.

The following older checkpoint is retained for historical provenance:

## Verification performed at `e347d62`

- `npm run requirements` — passed; 408 requirements generated and canon hash synchronized.
- `npm test` — **94 passed, 0 failed**.
- `npm run check` — passed, including cognition, provider and task modules.
- `npm run build` — passed; **25 deployable shell/module files** and synchronized canon inventory.
- `npm audit --omit=dev --audit-level=high` — passed; 0 vulnerabilities.
- `git diff --check` — passed before commit.
- Fresh local server process bound to `0.0.0.0:4173` — root 200, cognition module 200, health 200 with `configured:false`, unconfigured inference POST 503, traversal probe 403; CSP, Permissions-Policy, Referrer-Policy and nosniff headers were present.

The WebLLM lifecycle tests inject a fake engine-shaped adapter. They validate adapter contracts only and are **not** genuine model evidence.

## Latest genuine acceptance evidence

Workflow rerun `47707574234` passed on an authorized GitHub macOS 15 arm64 host with SwiftShader disabled after the durable restart-recovery harness repair; the earlier genuine runs `47669683747`, `47668336301`, `47667391104` and `47662375223` remain preserved. The latest raw evidence is [`docs/real-webllm-evidence/47707574234/evidence.json`](real-webllm-evidence/47707574234/evidence.json), with the final screenshot beside it.

- The browser reported a secure context, a non-fallback WebGPU adapter, a created device and `shader-f16`.
- The exact target model loaded from the real WebLLM artifact/cache path and produced streamed, structured genuine inference with `provider_id: webllm`, `execution_mode: browser-webgpu`, `fallback: false` and `genuine: true`.
- Unapproved rejection, explicit approval, bounded local execution, verification and genuine task-result reporting passed. The task-result `genuine` field is a boolean.
- Pre-inference, active-task and streaming cancellation passed. Browser reload recovery, model load after reload, unload/reload and post-lifecycle genuine inference passed.
- The latest evidence recorded zero page errors; its one failed network request is the deliberately blocked controlled-failure module request. Device-memory, JS-heap, storage, adapter-limit and battery snapshots were captured; GPU VRAM, thermal telemetry and controlled battery-discharge measurement were not.
- Controlled failure/retry passed with retryable `module-discovery`/`download` provenance and no provider activation before retry. Eight genuine turns passed with bounded context evidence (`maxContextCharacters: 2585`).
- Two-tab contention/session isolation passed: both tab memories were present in the final IndexedDB snapshot, the contention event was classified as `coordination`/`contention`, and the two runtime session IDs were distinct.

## Remaining external acceptance

The local sandbox still has no browser executable, `navigator.gpu`, `/dev/dri`, iOS simulator or physical iPhone, so the local Node probe remains `browser runtime is unavailable`. The following external acceptance items remain open: quota/private mode, browser-killed IndexedDB write recovery, interactive browser speech, Mobile Safari on iPhone 13 mini and iPhone 16, sustained thermal/battery/resource acceptance, genuine visual analysis and configured remote inference. The long-turn, multi-tab and repaired restart-recovery desktop gates are verified for the exercised route. **Phase 3.5 engineering is complete; full external acceptance remains PARTIALLY VERIFIED.**

## Next operation

Keep the remaining external gates in [`PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md`](PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md) actionable and preserve evidence separately; do not promote an untested voice, visual or physical-device capability based on the passed desktop WebLLM runs. M4 local encrypted persistence is complete at its repository contract boundary. Keep the remaining external gates actionable; M5 owns offline/reconnection recovery and M6 owns production transport/authorization. Do not enable network delivery or promote a production E2EE claim from these local fixtures. The machine-readable resume state is [`AETHER_EXECUTION_STATE.json`](AETHER_EXECUTION_STATE.json).

No credentials or private infrastructure details are stored here.


## Controlled acceptance addendum — run `47662375223`

The external acceptance workflow passed after the provenance normalization and lifecycle-harness fixes. The selected genuine route covered model load, structured planning, approval/rejection, bounded local execution, task-result inference, cancellation, browser reload recovery, model unload/reload and post-lifecycle inference. See the raw evidence directory for the complete event, network, console, GPU and resource record.

## Canon continuation update

The repository now has a derived persistent continuity projection under `.aether/`, validated by `scripts/aether-continuity.mjs`; it preserves the canonical 408-row requirement register while normalizing state to `PASS`, `FAIL`, `BLOCKED` and `UNVERIFIED`. It does not override the existing `docs/` source-of-truth records.

The remote provider now exposes an explicit multimodal vision contract. User-selected/camera images remain capture-only unless both network providers and bounded private-context sharing are enabled. Requests use bounded base64 data images, reject arbitrary remote image URLs, and return verifiable vision provenance only after the configured endpoint responds. The contract is focused-tested; no configured endpoint or real visual-understanding acceptance result is claimed.
