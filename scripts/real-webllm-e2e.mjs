import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

export const TARGET_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
const baseUrl = process.env.AETHER_BASE_URL || 'http://127.0.0.1:4173';
const outputPath = process.env.AETHER_EVIDENCE_PATH || '/tmp/aether-real-webllm-evidence.json';
const screenshotPath = process.env.AETHER_SCREENSHOT_PATH || '/tmp/aether-real-webllm-final.png';
const loadTimeoutMs = Number(process.env.AETHER_MODEL_LOAD_TIMEOUT_MS || 1_200_000);
const inferenceTimeoutMs = Number(process.env.AETHER_INFERENCE_TIMEOUT_MS || 300_000);
const probeOnly = process.env.AETHER_PROBE_ONLY === '1';

const startedAt = new Date().toISOString();
const evidence = {
  schemaVersion: 1,
  targetModel: TARGET_MODEL,
  baseUrl,
  startedAt,
  status: 'started',
  environment: {
    ci: process.env.CI === 'true',
    browserExecutable: process.env.AETHER_BROWSER_EXECUTABLE || null,
    useSwiftShader: process.env.AETHER_USE_SWIFTSHADER === '1',
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    probeOnly
  },
  hostGpuEvidence: null,
  browser: null,
  gpuProbe: null,
  modelLoad: null,
  inference: null,
  agency: null,
  cancellation: null,
  unloadReload: null,
  network: [],
  console: [],
  pageErrors: [],
  failure: null,
  finalState: null
};

let browser = null;
let page = null;

function now() {
  return new Date().toISOString();
}

function errorRecord(error) {
  return { name: error?.name || 'Error', message: error?.message || String(error), stack: error?.stack || null };
}

async function findExecutable() {
  const explicit = process.env.AETHER_BROWSER_EXECUTABLE;
  const candidates = [explicit, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next host-provided browser path.
    }
  }
  throw new Error(`No host browser executable found. Checked: ${candidates.join(', ')}`);
}

async function readPersistedState(currentPage) {
  return currentPage.evaluate(async () => {
    const indexedDbState = await new Promise((resolve) => {
      let request;
      try {
        request = indexedDB.open('aether-local-runtime-v2');
      } catch {
        resolve(null);
        return;
      }
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('snapshots')) {
          database.close();
          resolve(null);
          return;
        }
        const transaction = database.transaction('snapshots', 'readonly');
        const getRequest = transaction.objectStore('snapshots').get('current');
        getRequest.onerror = () => {
          database.close();
          resolve(null);
        };
        getRequest.onsuccess = () => {
          const envelope = getRequest.result || null;
          database.close();
          resolve(envelope?.state || null);
        };
      };
    });
    if (indexedDbState) return { backend: 'indexeddb', state: indexedDbState };
    try {
      const legacy = localStorage.getItem('aether-local-runtime-v1');
      return { backend: 'localstorage-or-memory-fallback', state: legacy ? JSON.parse(legacy) : null };
    } catch {
      return { backend: 'memory-or-unavailable', state: null };
    }
  });
}

async function runtimeResources(currentPage) {
  return currentPage.evaluate(() => ({
    secureContext: window.isSecureContext,
    deviceMemoryGB: Number.isFinite(navigator.deviceMemory) ? navigator.deviceMemory : null,
    jsHeapUsedBytes: Number.isFinite(performance.memory?.usedJSHeapSize) ? performance.memory.usedJSHeapSize : null,
    jsHeapLimitBytes: Number.isFinite(performance.memory?.jsHeapSizeLimit) ? performance.memory.jsHeapSizeLimit : null,
    visibility: document.visibilityState,
    userAgent: navigator.userAgent
  }));
}

function eventsFrom(snapshot) {
  return snapshot?.state?.events || [];
}

async function waitForEvent(currentPage, predicate, label, timeoutMs, { failurePredicate = null, failureLabel = `${label} failure` } = {}) {
  const started = Date.now();
  let latest = null;
  while (Date.now() - started < timeoutMs) {
    latest = await readPersistedState(currentPage);
    const events = eventsFrom(latest);
    const failure = failurePredicate ? [...events].reverse().find(failurePredicate) : null;
    if (failure) throw new Error(`Observed ${failureLabel}: ${JSON.stringify(failure)}`);
    const match = [...events].reverse().find(predicate);
    if (match) return { event: match, snapshot: latest, waitedMs: Date.now() - started };
    await currentPage.waitForTimeout(1_000);
  }
  const recent = eventsFrom(latest).slice(-12).map((event) => ({ type: event.type, status: event.status, payload: event.payload }));
  throw new Error(`Timed out waiting for ${label}; recent events: ${JSON.stringify(recent)}`);
}

async function waitForVisible(currentPage, selector, label, timeoutMs) {
  await currentPage.locator(selector).waitFor({ state: 'visible', timeout: timeoutMs });
  return currentPage.locator(selector);
}

async function sendMessage(currentPage, text) {
  const input = currentPage.locator('#messageInput');
  await input.fill(text);
  await currentPage.locator('#composerForm').evaluate((form) => form.requestSubmit());
}

async function writeEvidence() {
  evidence.finishedAt = now();
  evidence.finalState = page ? await readPersistedState(page).catch(() => null) : null;
  await mkdir(new URL('.', `file://${outputPath}`).pathname, { recursive: true }).catch(() => undefined);
  await writeFile(outputPath, JSON.stringify(evidence, null, 2));
  if (page) await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => undefined);
}

async function main() {
  const hostEvidencePath = process.env.AETHER_HOST_GPU_EVIDENCE_PATH;
  if (hostEvidencePath) {
    evidence.hostGpuEvidence = await readFile(hostEvidencePath, 'utf8').catch((error) => `Could not read host GPU evidence: ${error.message}`);
  }
  const executablePath = await findExecutable();
  evidence.environment.browserExecutable = executablePath;
  const args = [
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--enable-features=Vulkan,UseSkiaRenderer'
  ];
  if (process.env.AETHER_USE_SWIFTSHADER === '1') args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  browser = await chromium.launch({ executablePath, headless: true, args });
  evidence.browser = { version: browser.version(), executablePath, launchArgs: args };
  const context = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
  page = await context.newPage();
  page.on('console', (message) => {
    if (evidence.console.length < 500) evidence.console.push({ at: now(), type: message.type(), text: message.text() });
  });
  page.on('pageerror', (error) => {
    if (evidence.pageErrors.length < 100) evidence.pageErrors.push({ at: now(), ...errorRecord(error) });
  });
  page.on('requestfailed', (request) => {
    if (evidence.network.length < 2_000) evidence.network.push({ at: now(), kind: 'requestfailed', url: request.url(), method: request.method(), error: request.failure()?.errorText || 'unknown' });
  });
  page.on('response', async (response) => {
    const url = response.url();
    if (!/huggingface|hf\.co|raw\.githubusercontent|web-llm|\.wasm(?:\?|$)|tokenizer|mlc-chat-config|model_lib/i.test(url)) return;
    if (evidence.network.length >= 2_000) return;
    const headers = response.headers();
    evidence.network.push({ at: now(), kind: 'response', url, status: response.status(), contentType: headers['content-type'] || null, contentLength: headers['content-length'] || null });
  });

  await page.goto(`${baseUrl}/#conversation`, { waitUntil: 'networkidle', timeout: 120_000 });
  evidence.browser.pageUrl = page.url();
  evidence.browser.resourcesBeforeLoad = await runtimeResources(page);
  evidence.gpuProbe = await page.evaluate(async () => {
    const result = { api: Boolean(navigator.gpu), adapter: null, device: null, error: null };
    if (!navigator.gpu) return result;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return { ...result, error: 'navigator.gpu.requestAdapter returned null' };
      result.adapter = {
        name: adapter.name || null,
        info: adapter.info || null,
        isFallbackAdapter: adapter.isFallbackAdapter === true,
        features: [...adapter.features].sort(),
        limits: {
          maxBufferSize: adapter.limits.maxBufferSize,
          maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
          maxComputeWorkgroupsPerDimension: adapter.limits.maxComputeWorkgroupsPerDimension
        }
      };
      const device = await adapter.requestDevice();
      result.device = Boolean(device);
      device?.destroy?.();
      return result;
    } catch (error) {
      return { ...result, error: error?.message || String(error) };
    }
  });
  if (!evidence.browser.resourcesBeforeLoad.secureContext || !evidence.gpuProbe.api || !evidence.gpuProbe.adapter || !evidence.gpuProbe.device) {
    throw new Error(`Real WebGPU prerequisite failed: ${JSON.stringify({ secureContext: evidence.browser.resourcesBeforeLoad.secureContext, gpuProbe: evidence.gpuProbe })}`);
  }
  if (probeOnly) {
    evidence.status = 'probe-passed';
    return;
  }
  if (evidence.gpuProbe.adapter.isFallbackAdapter) throw new Error('Fallback WebGPU adapters are not accepted for genuine hardware execution');
  if (!evidence.gpuProbe.adapter.features.includes('shader-f16')) {
    throw new Error(`The target q4f16 model requires WebGPU shader-f16, but the adapter does not expose it: ${JSON.stringify(evidence.gpuProbe.adapter.features)}`);
  }

  await page.locator('[data-view-link="settings"]').first().click();
  const modelPicker = await waitForVisible(page, 'select[data-model-picker="webllm"]', 'WebLLM model picker', 30_000);
  await modelPicker.selectOption(TARGET_MODEL);
  const loadButton = page.locator('button[data-action="load-model"][data-provider-id="webllm"]');
  await loadButton.click();
  const loadStarted = Date.now();
  const loaded = await waitForEvent(page, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'genuine WebLLM model load', loadTimeoutMs, {
    failurePredicate: (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL,
    failureLabel: 'genuine WebLLM model load failure'
  });
  evidence.modelLoad = { startedAt: new Date(loadStarted).toISOString(), finishedAt: now(), durationMs: Date.now() - loadStarted, event: loaded.event, resourcesAfterLoad: await runtimeResources(page), artifactResponses: evidence.network.filter((item) => item.kind === 'response') };

  await page.locator('[data-view-link="conversation"]').first().click();
  const planPrompt = 'Plan a local, reversible review of the current AETHER session. Use two or three bounded steps, do not send anything externally, and wait for my approval before any action.';
  await sendMessage(page, planPrompt);
  const decision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'genuine observed model decision', inferenceTimeoutMs);
  evidence.inference = { requestId: decision.event.payload.request_id, event: decision.event, streamed: decision.event.payload.streamed === true, structuredDecisionValid: decision.event.payload.structured_decision_valid === true, resourcesAfterInference: await runtimeResources(page) };
  if (!evidence.inference.streamed) throw new Error('The genuine model decision did not report streamed output');
  if (!evidence.inference.structuredDecisionValid) throw new Error('The genuine model decision was not accepted as a structured decision');

  const planCreated = await waitForEvent(page, (event) => event.type === 'cognition.plan_created' && event.payload?.task_id, 'approval-bound plan creation', 30_000);
  const approveButton = await waitForVisible(page, 'button[data-action="approve-task"]', 'plan approval control', 30_000);
  await approveButton.click();
  const taskCompleted = await waitForEvent(page, (event) => event.type === 'task.completed' && event.payload?.task_id === planCreated.event.payload.task_id, 'validated local agency execution', 120_000);
  const taskResult = await waitForEvent(page, (event) => event.type === 'cognition.task_result_response' && event.payload?.task_id === planCreated.event.payload.task_id, 'model task-result response', 120_000);
  evidence.agency = {
    planCreated: planCreated.event,
    taskCompleted: taskCompleted.event,
    taskResultResponse: taskResult.event,
    taskResultGenuine: taskResult.event.payload?.genuine === true,
    taskResultFallback: taskResult.event.payload?.fallback === true
  };
  if (evidence.agency.taskResultFallback || !evidence.agency.taskResultGenuine) throw new Error(`Task-result response was not genuine: ${JSON.stringify(evidence.agency.taskResultResponse.payload)}`);

  const cancellationPrompt = 'Write a very long, detailed explanation of how to review a local session, with many examples and caveats. Keep generating until stopped.';
  await sendMessage(page, cancellationPrompt);
  await waitForEvent(page, (event) => event.type === 'cognition.inference_started' && event.payload?.provider_id === 'webllm', 'cancellable inference start', 30_000);
  const stopButton = await waitForVisible(page, 'button[data-action="cancel-response"]', 'response cancellation control', 10_000);
  await stopButton.click();
  const interruption = await waitForEvent(page, (event) => event.type === 'dialogue.interruption' && event.payload?.stale_output_discarded === true, 'user-visible inference cancellation', 30_000);
  const cancelledDecision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.status === 'cancelled' && event.payload?.provider_id === 'webllm', 'provider cancellation record', 30_000);
  evidence.cancellation = { interruption: interruption.event, providerDecision: cancelledDecision.event };

  await page.locator('[data-view-link="settings"]').first().click();
  const unloadButton = await waitForVisible(page, 'button[data-action="unload-model"][data-provider-id="webllm"]', 'model unload control', 30_000);
  await unloadButton.click();
  const unloaded = await waitForEvent(page, (event) => event.type === 'cognition.model_unloaded' && event.payload?.provider_id === 'webllm', 'model unload cleanup', 30_000);
  const reloadButton = await waitForVisible(page, 'button[data-action="load-model"][data-provider-id="webllm"]', 'model reload control', 30_000);
  await reloadButton.click();
  const reloaded = await waitForEvent(page, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'model reload', loadTimeoutMs);
  evidence.unloadReload = { unloaded: unloaded.event, reloaded: reloaded.event, resourcesAfterReload: await runtimeResources(page) };
  evidence.status = 'passed';
}

try {
  await main();
} catch (error) {
  evidence.status = 'failed';
  evidence.failure = errorRecord(error);
  process.exitCode = 1;
} finally {
  await writeEvidence().catch((error) => {
    evidence.evidenceWriteFailure = errorRecord(error);
  });
  await browser?.close().catch(() => undefined);
}

console.log(JSON.stringify(evidence, null, 2));
