# Changelog

## 0.7.0 · 2026-12-05 · Persistent cryptographic key storage

- Added `IndexedDBSecureKeyStore` in the separate `aether-secure-keyring-v1` database with `keys` and public-only `lifecycle` object stores.
- Persisted non-extractable ECDSA P-256 identity and ECDH P-256 device `CryptoKey` objects with public SPKI, SHA-256 fingerprints, generation, scope, status and redacted lifecycle metadata.
- Added fail-closed handling for missing/corrupt/inaccessible/revoked keys, transaction abort, quota, connection and permission/private-mode categories, explicit `recovery-required` states and a no-silent-regeneration lifecycle marker.
- Kept key handles out of enumerable load results, ordinary AETHER persistence, backups, diagnostics and metadata serialization; no extractability downgrade or hardware-backed claim was added.
- Added `sync.js` lifecycle reconciliation that never enables synchronization, plus 9 deterministic M2 fixtures for restart retrieval, non-extractability, fingerprint consistency, failures, revocation, recovery and concurrency.
- Preserved Phase 3.5 classifications, Phase 4A conflict/consent/tombstone/recovery behavior, DY-TRADES separation and the no-network/no-financial-capability boundary. The next milestone is the in-process authenticated-handshake state machine.

## 0.6.0 · 2026-12-05 · Authenticated sync design and crypto contract

- Added authenticated transport and end-to-end-encryption ADRs, a normative protocol, threat model, implementation sequence and evidence boundary.
- Added a pure Web Crypto contract for non-extractable P-256 identity/ephemeral keys, transcript-bound proofs, HKDF-SHA-256 direction separation, AES-256-GCM frames and bounded replay protection.
- Added negative fixtures for transcript, identity, scope, peer, session, header, authentication and replay failures.
- Kept transport, persistent key storage, enrollment, rotation/recovery, encrypted outbox, deployment and independent security review explicitly incomplete.
- Preserved the Phase 4A local conflict state machine and all existing financial/trading separation safeguards.

## 0.1.0 · 2026-12-05

- Created the first runnable AETHER local runtime from the supplied independent build blueprint.
- Added responsive conversation, memory, timeline, diagnostics and settings workspaces.
- Added a bounded event envelope, local structured memory, export/reset controls and session management.
- Added deterministic offline dialogue intents and explicit plan/approval boundaries.
- Added feature-detected browser speech and camera adapters with graceful failure reporting.
- Added a CSS digital-human state prototype and capability register.
- Added a zero-dependency Node static server, PWA shell and automated core tests.
- Documented architecture, dependency/cost boundaries, test evidence and iPhone 13 mini test instructions.

## 0.1.1 · 2026-12-05

- Audited GitHub and confirmed the original application was on `arena/525782f8-aether`, while `main` still pointed at the README-only base commit.
- Added the npm lockfile, ignored generated files, and a production shell check.
- Added validated runtime transition rules and tests.
- Added a visible policy-gated agency queue with explicit approval/rejection events and no external side effects.
- Expanded the audit and acceptance report with repository evidence and actual verification status.

## 0.2.0 · 2026-12-05

- Added the staged Intelligence Core with claims, evidence links, contradictions, self-evaluation, response modes and conversation continuity.
- Added schema-v2 memory lifecycle, inspectable plans, source-provenance research reports and replaceable model/provider orchestration.
- Added auditable agency tools with risk classes, previews, approval tokens, cancellation and failure audit states.
- Added responsive Intelligence, Planner, Research, Agency, Connected Tools and Model Settings workspaces while keeping all policy logic in core modules.
- Added 35 deterministic tests across core intelligence, memory, planner, research, providers, agency, personality and privacy retention.
- Documented the free/open boundary, unverified provider/model status, security limitations and Phase 3 roadmap.

## 0.2.1 · 2026-12-05 · Phase 3.1 provider gateway

- Added an explicit bounded context builder that isolates memory/evidence as untrusted content and validates provider output before display.
- Added provider runtime states, health checks, explicit model loading, streaming callbacks, cancellation and truthful fallback telemetry.
- Added a real lazy WebLLM/WebGPU adapter using the locked `@mlc-ai/web-llm` package. It is never marked active until a successful inference request.
- Added a server-managed OpenAI-compatible adapter seam that accepts no frontend API key and parses streaming SSE.
- Added explicit Settings model loading UI, model progress/status events and a streaming response preview.
- Added provider boundary, context budget, output validation, cancellation, fallback and remote credential-boundary tests.
- Updated CSP, dependency/cost analysis, architecture, build output and capability limitations. Browser WebGPU/model inference and physical iPhone behavior remain unverified.

## 0.3.0 · 2026-12-05 · Phase 3.2 durable local runtime

- Added IndexedDB-first snapshot persistence with schema/version metadata, corruption checksums, serialized writes, legacy localStorage migration and explicit memory-only recovery.
- Added asynchronous hydration gating plus a pre-hydration mutation merge so a first user action cannot overwrite or be overwritten by a restored snapshot.
- Added checksummed `aether-backup` JSON export/import, mirror validation, required-collection validation and tamper rejection.
- Added evidence classes, project IDs, duplicate-memory detection, explicit deduplication events, bounded conversation summaries and untrusted summary framing.
- Added an operational same-origin `/api/inference` gateway with server-managed credentials, request/context limits, upstream timeout/disconnect cancellation, rate limiting, safe response validation and SSE support.
- Added WebLLM resource probes, installed catalogue discovery, model-load cancellation and measured startup, hydration, model-load and inference telemetry.
- Added deterministic tests for IndexedDB migration, unavailable/corrupt storage recovery, persistence races, backup integrity, duplicate memories, summaries, same-origin remote routing, gateway validation, traversal rejection and model-load cancellation.
- Updated the PWA shell cache, privacy copy, dependency register, architecture, README and Phase 3.2 evidence audit. Browser WebGPU/model inference, real page reload storage, Safari behavior, physical iPhone 13 mini/iPhone 16 behavior and sustained resource/thermal runs remain unverified in this sandbox.

## 0.4.0 · 2026-12-05 · Phase 3.3 integration seams

- Added model-window-aware context budgeting and continuity signals for follow-up/topic-shift handling.
- Added separate opt-in remote private-context sharing; without it, network requests contain only the current turn and policy instructions.
- Added modular browser voice controls with rate/error/cancellation state and no offline-processing claim.
- Added bounded image staging plus an explicit no-analyzer vision boundary; camera/image capture cannot be mistaken for visual understanding.
- Added `OBSERVING`, `PROCESSING` and `UNAVAILABLE` runtime states and bounded browser resource samples.
- Added 8 Phase 3.3 unit/boundary tests, bringing the automated suite to 66 passing tests.
- Recorded that WebLLM, remote upstream, browser permission, speech, vision, Safari/PWA and physical-device acceptance remain NOT TESTED in this environment.

## 0.5.0 · 2026-12-05 · Canon execution and bounded task runtime

- Added the 408-item machine-readable canon requirement inventory, synchronized to the SHA-256 of `AETHER_MASTER_CANON.html` and enforced by the production build check.
- Added a bounded local task runner with ordered dependencies, structured step outputs, checkpoints, cancellation, recoverable failures and explicit no-external-side-effect verification.
- Integrated approved plan execution through the existing agency approval boundary; structured unsuccessful tool results are now failed actions, never completed actions, and approved failures can be reopened for recovery.
- Added a visible Stop response control that cancels active provider inference and discards stale output rather than appending a local fallback response after cancellation.
- Extended event envelopes with event name, component, environment, correlation/request/task identifiers and duration fields.
- Added working and project-scoped memory classes with project-aware retrieval isolation.
- Added bounded remote-provider timeout handling and regression coverage.
- Added explicit fallback disablement, durable task goal/constraint/approval/output fields, tool-call status, and safe restart reconciliation for interrupted local runs.
- Added declared agency tool contracts, bounded tool timeouts, explicit timeout/security/user-cancellation categories and a 32-step/30-second local-runner budget.
- Updated the service-worker shell, architecture, README and execution evidence. Real browser/WebGPU/model/device acceptance remains NOT TESTED because the required external environment is still unavailable.
