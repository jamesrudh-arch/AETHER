# GitHub Pages deployment boundary

## Architecture decision

AETHER can run its local-first product path on GitHub Pages because the core application is a static browser runtime:

- IndexedDB/localStorage/memory persistence runs in the browser.
- The deterministic local dialogue adapter, planner, approval boundary, bounded local task runner, recovery state and audit trail run in the browser.
- The WebLLM adapter is lazy-loaded from the locked `@mlc-ai/web-llm@0.2.89` runtime copied into the Pages artifact. The selected `Llama-3.2-1B-Instruct-q4f16_1-MLC` weights and WebAssembly model library remain remote artifacts and are downloaded only after the explicit model-load action.
- The PWA shell, service worker, IndexedDB state and hash navigation use repository-relative URLs, so the same artifact works at `/` and at the project-site subpath `/AETHER/`.

The optional server-managed OpenAI-compatible provider and remote vision adapter **do not run on GitHub Pages**. They require the existing same-origin Node gateway at `/api/inference`, with server-held credentials and the explicit network/private-context policies. On Pages the gateway is expected to be unavailable; the UI must keep that provider unavailable rather than silently using a remote or simulated path.

GitHub Pages therefore publishes the real local/browser product, not a landing page and not a claim that the backend-dependent features are deployed.

## Build contract

```sh
npm ci
AETHER_BUILD_DIR=dist npm run build
```

The build validates the canonical 408-requirement inventory, copies the browser source and the locked WebLLM browser runtime, emits `404.html` for static-host navigation resilience, and writes `DEPLOYMENT_COMMIT.txt`. Model weights are not bundled.

The deployment workflow is `.github/workflows/deploy-pages.yml`. It runs `npm run check`, the production build, artifact assertions, `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`.

## Online feature boundary

| Capability | GitHub Pages status | Evidence/limitation |
| --- | --- | --- |
| Static shell, navigation and responsive UI | Supported by artifact | Must be verified by the Pages workflow and live URL smoke test. |
| Local dialogue fallback | Supported | Browser-local deterministic adapter; not genuine general-model inference. |
| Local memory and audit state | Supported | IndexedDB remains browser-managed and origin-scoped. |
| Approval-bound local plans/tasks | Supported | No external side effect is connected in this build. |
| WebLLM/WebGPU target model | Supported where the browser exposes WebGPU and model artifact hosts are reachable | Explicit load is required; weights are not bundled. Real model acceptance remains bound to the genuine browser evidence bundle, not to a catalogue or Pages build alone. |
| PWA shell caching | Supported where the browser permits service workers | iOS lifecycle/background limitations remain. |
| Server-managed remote LLM/vision | Not deployed | Requires the Node gateway and configured server credentials; Pages must report it unavailable. |
| Physical iPhone/Safari acceptance | Not established by deployment | Requires the named physical-device bundles in B6. |
| B4 eviction acceptance | Not established by deployment | Requires attributable browser/OS eviction evidence. |
| C1-C4 independent review | Not established by deployment | Requires the signed, hash-bound independent report. |

## Current deployment status

The first workflow run for commit `6a7e0a793ea377caad9a54b937764b4e27a99ec9` was `50898300317`. Its build, locked install, syntax check and static artifact validation passed; `actions/configure-pages@v5` then stopped with `404 Not Found` because the repository has no configured Pages site. A direct attempt to create the site through the repository API was denied with `403 Resource not accessible by integration`. No Pages URL was published or verified.

An owner with repository administration/Pages permission must enable **GitHub Pages → Source: GitHub Actions** (or provide an authorized token to perform that one-time enablement). Re-running the existing workflow after that prerequisite should configure, upload and deploy the already-validated artifact. Until then, this remains `BLOCKED` at deployment configuration, not a product-runtime failure.

## Verification rule

A successful Pages deployment proves artifact publication and live static delivery only. It does not promote B4, B6 or C1-C4, does not establish hardware-backed protection or production E2EE, and does not authorize release while `release_authorized` is `false`.

After the workflow completes, record the exact deployment URL, workflow run, deployed commit and a browser smoke result in the execution ledger. If Pages is disabled or the repository integration lacks `pages:write`, preserve that as a deployment-infrastructure blocker rather than publishing a misleading URL.
