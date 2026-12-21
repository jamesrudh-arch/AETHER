# AETHER release acceptance register

Updated for the current branch after the genuine browser run `50906111357` and the Pages attempt `50898300317`.

This is an evidence register, not an authorization override. A row is `PASS` only for the exact scope and artifact named in its evidence. Desktop browser evidence never closes physical-device criteria, and implementation/tests never close independent-review criteria.

## Register

| Gate | Status | Exact evidence and boundary |
| --- | --- | --- |
| Canon inventory | PASS | `docs/AETHER_REQUIREMENTS.json` matches `AETHER_MASTER_CANON.html`; 408 requirements. `npm run build` validates this hash. |
| Phase 3.5 acceptance package | PASS | `npm run phase35:package` validates 408 manually reviewed rows, 12 required artifacts, 14 evidence paths and 38 mapped source/test paths; no matrix row is stale or unaudited. |
| Syntax/check | PASS | `npm run check` passed on the implementation branch before the acceptance evidence commit. |
| Automated regression | PASS | `npm test`: 184 passed, 0 failed. `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities. |
| Local production shell | PASS | `npm run build` passed with 33 deployable shell/module files. `AETHER_BUILD_DIR=... npm run build` emitted the static artifact, `404.html`, `.nojekyll`, deployment commit marker and the locked WebLLM module. |
| Root/subpath browser shell | PASS | Local Chromium smoke covered `/` and a repository-style `/AETHER/` static subpath: module/style/manifest delivery, service-worker activation, memory persistence, approval-bound local task completion and reload persistence. This is desktop smoke evidence, not B6. |
| WebLLM target integration | PASS | Run `50906111357`, tested source commit `4bfc1b70f397f6b5496c64cf9d83da5dda3a8d4b`; raw evidence is [`docs/real-webllm-evidence/50906111357/evidence.json`](real-webllm-evidence/50906111357/evidence.json). Genuine macOS 15 arm64 Chromium/WebGPU loaded `Llama-3.2-1B-Instruct-q4f16_1-MLC`, exposed `shader-f16`, streamed genuine output, passed controlled load-failure/retry, eight-turn continuity, approval-bound task execution with genuine task-result output, cancellation and multi-tab contention/isolation. `fallback:false` and `genuine:true` are present in the raw events. |
| WebLLM harness defect found during revalidation | FAIL → remediated | Run `50904265539` loaded and genuinely used the target model but failed because the harness waited for `cognition.task_result_response` only after `task.completed`, while the runtime legitimately emits the response before completion. `scripts/real-webllm-e2e.mjs` now lower-bounds that wait at the approval event; run `50906111357` passed afterward. The failed artifact remains preserved for provenance. |
| M4 B1 | PASS, bounded | Genuine Chromium run `50898299754`, tested commit `6a7e0a793ea377caad9a54b937764b4e27a99ec9`; evidence under `docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/50898299754/`. Persistent-profile reload/restart scope only. |
| M4 B2 | PASS, bounded | Same run and evidence: private/ephemeral use rejected before durable key/record persistence, with no ordinary-persistence fallback. Other browser/device boundaries remain unverified. |
| M4 B3 | PASS, bounded | Same run and evidence: real Chromium `QuotaExceededError` path failed closed transactionally without plaintext or false durability. This is not eviction evidence. |
| M4 B4 | BLOCKED | The same run recorded B4 as blocked. A qualifying browser/OS eviction and attributable raw diagnostic are absent; quota pressure, clearing, deletion and record survival are not substitutes. Do not promote. |
| M4 B5 | PASS, bounded | Same run and evidence: deterministic interruption after the persisted boundary recovered after persistent-context close/reopen. This is not an OS-kill claim. |
| M4 B6 | BLOCKED | Requires genuine physical iPhone 13 mini and iPhone 16 Safari/PWA bundles. Desktop Chromium cannot close it. |
| C1–C4 independent review | UNVERIFIED | Requires a named qualified independent reviewer, conflict disclosure, exact-commit/hash binding, signed report, remediation and retest. No such report exists. Internal tests and analysis are not a substitute. |
| GitHub Pages publication | BLOCKED | Workflow `50898300317` built and validated the artifact but `actions/configure-pages@v5` returned `404 Not Found` because Pages is not enabled. The direct enablement attempt returned `403 Resource not accessible by integration`. No public URL is claimed. See [`GITHUB_PAGES_DEPLOYMENT.md`](GITHUB_PAGES_DEPLOYMENT.md). |
| Release authorization | BLOCKED / false | `.aether/PROJECT_STATE.json` and continuity output retain `release_authorized: false`; B4, B6, C1–C4 and Pages configuration remain open. |

## Provenance rules

- The WebLLM `PASS` is bound to tested commit `4bfc1b7`, while the evidence-recording commit is `e311a6c`; it is not silently promoted to later runtime changes.
- The M4 evidence is bound to tested commit `6a7e0a7`; it does not establish the Pages deployment, iOS behavior or independent review.
- The static Pages artifact contains the browser-local product and optional WebLLM JavaScript runtime. Model weights are downloaded from WebLLM's configured remote artifact sources after explicit load; the Node gateway and server-managed remote provider are not deployed by Pages.
- Historical genuine WebLLM evidence in earlier `docs/real-webllm-evidence/*` directories remains valid only for its recorded implementation commit and browser boundary. The current acceptance result above is the fresh run after the subpath changes and harness repair.
