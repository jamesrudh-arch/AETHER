# AETHER Phase 3.2 audit

Date: 5 December 2026 (UTC)
Branch: `arena/525782f8-aether`
Pull request: #1 (open)

This audit is an evidence record for the Phase 3.2 implementation. It separates repository behavior from browser/device behavior that could not be executed in the sandbox.

## Delivery summary

Phase 3.2 extends, rather than replaces, the Phase 1–3.1 runtime:

- `src/core/persistence.js` is now the storage boundary. It prefers IndexedDB database `aether-local-runtime-v2`, schema version 1, store `snapshots`, key `current`; migrates the legacy `aether-local-runtime-v1` localStorage JSON state; exposes localStorage/memory fallback; and writes versioned FNV-style corruption checksums.
- `AetherStore.ready` is the hydration barrier used by the app before controls are wired. Writes are serialized, diagnostics expose backend/status/integrity/error/recovery, and pre-hydration mutations are merged into the restored snapshot instead of silently disappearing.
- JSON backups use a checksummed `aether-backup` v1 envelope. Import verifies the canonical state checksum, compatibility mirror fields and required collections before replacement. The checksum is not encryption or authenticity.
- Memory records carry evidence class, project ID, provenance, confidence, retention and lifecycle metadata. New duplicate content is not appended; the existing active record is returned with a deduplication signal. Existing conflict resolution, correction/supersession, expiry and deletion behavior remains in `memory.js`.
- Context assembly keeps recent turns bounded, derives a bounded old-turn summary and wraps summaries, memories and evidence as untrusted context. It does not allow retrieved text to change policy or permissions.
- WebLLM now reports browser/WebGPU adapter discovery, installed package model metadata, load progress/cancellation, resource probes, streamed inference and interruption. Load is explicit; a loaded model remains `LOADED / UNVERIFIED`, and active status follows validated inference only.
- The static server now contains an optional `/api/inference` OpenAI-compatible gateway. It accepts no browser credential, requires server-side HTTPS endpoint/key/model configuration, validates message/context/body limits, applies an in-memory rate limit and upstream timeout, cancels on disconnect, validates non-streamed output and proxies SSE streams.
- Startup, hydration, model-load, inference and storage measurements are surfaced in state metrics/events and Diagnostics. They remain observations for the current browser session, not device performance claims.

## Runtime boundaries

```text
browser app
  ├─ local rules provider (offline default; provider validation after inference)
  ├─ WebLLM/WebGPU (explicit model load; weights not bundled)
  ├─ same-origin /api/inference (network policy off by default)
  └─ IndexedDB snapshots/current
       ├─ legacy localStorage migration
       ├─ localStorage fallback
       └─ memory-only fallback with visible degraded state
```

Private history does not leave the browser during ordinary local operation. The remote branch is an explicit user choice and only receives the bounded request context for that request. Credentials exist only in server process environment variables.

## Automated evidence

Final automated test run on the release tree:

```text
npm test
58 tests passed, 0 failed
```

The suite covers:

- provider runtime lifecycle, output validation, deterministic fallback, active-request cancellation, load cancellation and WebLLM catalogue discovery;
- bounded context, old-turn summary limits and untrusted summary/memory/evidence framing;
- memory ranking, conflict surfacing, correction, expiry and duplicate deduplication;
- IndexedDB migration, verified restart continuity, async hydration/write race, checksum corruption recovery and unavailable-storage memory fallback;
- checksummed backup export/import, mirror mismatch and required-collection validation;
- remote HTTPS/same-origin routing, SSE parsing, absence of frontend authorization, server health/validation/503 behavior, rate/context boundary code and traversal/security headers;
- existing Phase 1–3.1 agency, planner, research, sensor, runtime, privacy and intelligence tests.

Final release command run:

```text
npm ci                 PASS · 12 packages · 0 vulnerabilities
npm test               PASS · 58 passed · 0 failed
npm run check          PASS
npm run build          PASS · 21 deployable shell files
git diff --check      PASS
```

## Measurement contract

| Measurement | Where it is recorded | Boundary |
| --- | --- | --- |
| Startup and IndexedDB hydration | `state.metrics.startupMs`, `hydrationMs` | Browser performance clock; no cross-device claim |
| User-turn/response latency | `state.metrics.responseLatencies` and `dialogue.assistant_turn` | Includes app scheduling and provider/fallback path |
| Provider inference latency | `state.metrics.inferenceLatencies` and `cognition.model_decision` | Current request only |
| Model load latency | `state.metrics.modelLoadLatencies` and load events | Includes download/compile/device initialization when WebLLM runs |
| Context size/truncation | `cognition.model_decision` payload | Character budget, not token count |
| WebLLM resources | load result/events | `deviceMemory`, JS heap if exposed, adapter metadata and selected GPU limits; not a complete VRAM/thermal meter |
| Storage health | `state.diagnostics` and Diagnostics UI | Backend/integrity/status, not encryption or durability guarantee |

## Security/privacy review notes

- CSP retains same-origin default and explicit WebLLM artifact hosts; `object-src 'none'`, `nosniff`, `no-referrer`, Permissions Policy and traversal rejection remain active.
- Remote server errors do not return upstream response bodies or credentials. Health returns only safe booleans/model metadata.
- Request body, message count, message roles/content, context size, temperature and token bounds are validated before upstream access.
- Remote upstream uses `Authorization` only in server code. `src/core/providers/remote.js` sends no browser authorization header.
- Imported state is migrated and structurally checked after checksum verification. User-controlled strings remain escaped by the app renderers.
- Browser data is not encrypted at rest. A local checksum cannot prevent a same-origin script or a user with storage access from modifying data.

## Evidence not available in this environment

The sandbox has no browser automation executable, WebGPU implementation, iOS simulator or physical iPhone. The following remain **NOT TESTED**, not passed by inference:

- real WebGPU adapter request, WebLLM artifact download/compile, inference throughput, streaming interruption and device memory/thermal behavior;
- real browser IndexedDB reload/private browsing/quota/version-upgrade behavior;
- Safari on iPhone 13 mini or iPhone 16, small-screen accessibility and PWA install/update behavior;
- microphone/camera permission prompts, Web Speech vendor processing, audio barge-in timing and speech synthesis playback;
- offline service-worker reload, long sessions, battery/thermal/crash behavior;
- real upstream OpenAI-compatible service request. The gateway is tested with safe unconfigured/error boundaries and mocked provider streams.

## Manual device evidence protocol

A future run must label each row as **automated**, **simulator** or **physical-device**, record date/device/OS/browser/build, and attach the raw observations:

1. Open over HTTPS on iPhone 13 mini and iPhone 16; record first paint, `startupMs`, `hydrationMs` and storage diagnostics.
2. Confirm no sensor prompt on load, then test microphone/camera permission grant, denial, stop and recovery.
3. Send ten topic-linked turns, toggle retention, reload, retrieve, correct, duplicate, delete and export/import a backup. Tamper the checksum and confirm import rejection.
4. Load a low-resource WebLLM model only after user confirmation; record progress, model-load time, successful inference, stream interruption, memory/thermal/battery observations and recovery after failure.
5. Configure a test gateway server-side; enable network policy explicitly and verify the client request is same-origin and has no credential header.
6. Draft/approve/reject a plan and confirm no external side effect is reported as completed.
7. Background/foreground, offline reload and PWA update; record cache/storage behavior. Do not test or claim closed/locked monitoring.

Until that protocol is run, browser/device acceptance remains incomplete even though the code and Node boundaries are present.
