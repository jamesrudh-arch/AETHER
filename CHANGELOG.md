# Changelog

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
- Added a server-managed OpenAI-compatible adapter seam that accepts no frontend API key and parses streaming SSE; it is not connected to the static shell.
- Added explicit Settings model loading UI, model progress/status events and a streaming response preview.
- Added provider boundary, context budget, output validation, cancellation, fallback and remote credential-boundary tests.
- Updated CSP, dependency/cost analysis, architecture, build output and capability limitations. Browser WebGPU/model inference and physical iPhone behavior remain unverified.
