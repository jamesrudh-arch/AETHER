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
  controlledLoadFailure: null,
  inference: null,
  continuity: null,
  agency: null,
  cancellation: null,
  multiTab: null,
  resourceSustained: null,
  sensorProbe: null,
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
  return currentPage.evaluate(async () => {
    const storage = await navigator.storage?.estimate?.().catch(() => null) || null;
    const persisted = await navigator.storage?.persisted?.().catch(() => null) ?? null;
    let battery = { available: false, reason: 'navigator.getBattery is unavailable' };
    if (typeof navigator.getBattery === 'function') {
      try {
        const value = await navigator.getBattery();
        battery = { available: true, level: value.level ?? null, charging: value.charging ?? null, chargingTimeSeconds: value.chargingTime ?? null, dischargingTimeSeconds: value.dischargingTime ?? null };
      } catch (error) {
        battery = { available: false, reason: error?.message || String(error) };
      }
    }
    const thermal = navigator.thermal && typeof navigator.thermal === 'object'
      ? { available: true, state: navigator.thermal.state || null, source: 'browser-experimental-api' }
      : { available: false, reason: 'no standardized browser thermal API' };
    return {
      secureContext: window.isSecureContext,
      deviceMemoryGB: Number.isFinite(navigator.deviceMemory) ? navigator.deviceMemory : null,
      jsHeapUsedBytes: Number.isFinite(performance.memory?.usedJSHeapSize) ? performance.memory.usedJSHeapSize : null,
      jsHeapLimitBytes: Number.isFinite(performance.memory?.jsHeapSizeLimit) ? performance.memory.jsHeapSizeLimit : null,
      storageUsageBytes: Number.isFinite(storage?.usage) ? storage.usage : null,
      storageQuotaBytes: Number.isFinite(storage?.quota) ? storage.quota : null,
      storagePersisted: persisted,
      battery,
      thermal,
      visibility: document.visibilityState,
      userAgent: navigator.userAgent
    };
  });
}

function eventsFrom(snapshot) {
  return snapshot?.state?.events || [];
}

async function latestEventId(currentPage) {
  const snapshot = await readPersistedState(currentPage);
  return eventsFrom(snapshot).at(-1)?.event_id || null;
}

async function waitForEvent(currentPage, predicate, label, timeoutMs, { afterEventId = null, failurePredicate = null, failureLabel = `${label} failure`, pollMs = 1_000 } = {}) {
  const started = Date.now();
  let latest = null;
  while (Date.now() - started < timeoutMs) {
    latest = await readPersistedState(currentPage);
    const allEvents = eventsFrom(latest);
    const baselineIndex = afterEventId ? allEvents.findIndex((event) => event.event_id === afterEventId) : -1;
    const events = afterEventId && baselineIndex >= 0 ? allEvents.slice(baselineIndex + 1) : (afterEventId ? [] : allEvents);
    const failure = failurePredicate ? [...events].reverse().find(failurePredicate) : null;
    if (failure) throw new Error(`Observed ${failureLabel}: ${JSON.stringify(failure)}`);
    const match = [...events].reverse().find(predicate);
    if (match) return { event: match, snapshot: latest, waitedMs: Date.now() - started };
    await currentPage.waitForTimeout(pollMs);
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

async function clickRendered(currentPage, selector, label, timeoutMs = 30_000) {
  await waitForVisible(currentPage, selector, label, timeoutMs);
  await currentPage.evaluate((targetSelector) => {
    const element = document.querySelector(targetSelector);
    if (!element) throw new Error(`Could not click rendered control: ${targetSelector}`);
    element.click();
  }, selector);
}

async function writeEvidence() {
  evidence.finishedAt = now();
  evidence.finalState = page ? await readPersistedState(page).catch(() => null) : null;
  await mkdir(new URL('.', `file://${outputPath}`).pathname, { recursive: true }).catch(() => undefined);
  await writeFile(outputPath, JSON.stringify(evidence, null, 2));
  if (page) await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => undefined);
}

async function clearModelArtifactCaches(currentPage) {
  return currentPage.evaluate(async () => {
    if (!('caches' in window)) return { available: false, deleted: [] };
    const keys = await caches.keys();
    const deleted = [];
    for (const key of keys) {
      // The app shell is already loaded. Removing all Cache API entries here
      // makes the subsequent offline failure a real artifact/network failure,
      // while IndexedDB application state remains untouched.
      if (await caches.delete(key)) deleted.push(key);
    }
    return { available: true, deleted };
  });
}

async function runControlledLoadFailure(currentPage, currentContext, loadControl) {
  const enabled = process.env.AETHER_CONTROLLED_LOAD_FAILURE !== '0';
  if (!enabled) return { status: 'NOT TESTED', reason: 'AETHER_CONTROLLED_LOAD_FAILURE=0' };
  const cacheCleanup = await clearModelArtifactCaches(currentPage);
  const baseline = await latestEventId(currentPage);
  await currentContext.setOffline(true);
  await loadControl.click();
  let failed;
  try {
    failed = await waitForEvent(currentPage, (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'controlled offline model-load failure', Math.min(loadTimeoutMs, 180_000), { afterEventId: baseline });
  } finally {
    await currentContext.setOffline(false);
  }
  const failure = failed.event;
  if (failure.payload?.failure_category === 'user-cancellation') throw new Error(`Controlled offline run was incorrectly classified as cancellation: ${JSON.stringify(failure)}`);
  const retryBaseline = await latestEventId(currentPage);
  const retryControl = await waitForVisible(currentPage, 'button[data-action="load-model"][data-provider-id="webllm"]', 'model retry control', 30_000);
  await retryControl.click();
  const recovered = await waitForEvent(currentPage, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'model-load retry after controlled failure', loadTimeoutMs, { afterEventId: retryBaseline, failurePredicate: (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, failureLabel: 'model-load retry failure' });
  return {
    status: 'PASS',
    condition: 'browser context offline after artifact Cache API cleanup',
    cacheCleanup,
    failureEvent: failure,
    retryEvent: recovered.event,
    failureProvenance: failure.payload?.failure_provenance || null,
    retryResources: await runtimeResources(currentPage)
  };
}

async function runLongContinuity(currentPage, count) {
  if (count <= 0) return { status: 'NOT TESTED', reason: 'AETHER_LONG_TURNS is zero' };
  const turns = [];
  const startedAt = Date.now();
  for (let index = 0; index < count; index += 1) {
    const baseline = await latestEventId(currentPage);
    await sendMessage(currentPage, `Continuity turn ${index + 1} of ${count}. Return a concise answer and include marker AETHER-CONTINUITY-${index + 1}.`);
    const observed = await waitForEvent(currentPage, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', `genuine continuity turn ${index + 1}`, inferenceTimeoutMs, { afterEventId: baseline, failurePredicate: (event) => event.type === 'cognition.model_decision' && event.payload?.status === 'failed', failureLabel: `continuity turn ${index + 1} failure` });
    turns.push({ index: index + 1, event: observed.event, resources: await runtimeResources(currentPage) });
  }
  const contexts = turns.map((turn) => turn.event.payload?.context_characters).filter((value) => Number.isFinite(value));
  return { status: 'PASS', count, durationMs: Date.now() - startedAt, genuine: turns.every((turn) => turn.event.payload?.genuine === true && turn.event.payload?.fallback === false), contextCharacters: contexts, maxContextCharacters: contexts.length ? Math.max(...contexts) : null, turns };
}

async function runMultiTabBoundary(currentPage, currentContext) {
  if (process.env.AETHER_MULTITAB !== '1') return { status: 'NOT TESTED', reason: 'AETHER_MULTITAB is not enabled' };
  const secondPage = await currentContext.newPage();
  try {
    await secondPage.goto(`${baseUrl}/#settings`, { waitUntil: 'networkidle', timeout: 120_000 });
    const contentionBaseline = await latestEventId(secondPage);
    const secondLoad = await waitForVisible(secondPage, 'button[data-action="load-model"][data-provider-id="webllm"]', 'second-tab model load control', 30_000);
    await secondLoad.click();
    const contention = await waitForEvent(secondPage, (event) => event.type === 'cognition.model_load_failed' && event.payload?.failure_category === 'contention', 'second-tab model contention failure', 60_000, { afterEventId: contentionBaseline });

    const firstMemory = `multi-tab first ${Date.now()}`;
    const secondMemory = `multi-tab second ${Date.now()}`;
    await currentPage.locator('[data-view-link="memory"]').first().click();
    await secondPage.locator('[data-view-link="memory"]').first().click();
    await Promise.all([
      currentPage.locator('#memoryContent').fill(firstMemory).then(() => currentPage.locator('#memoryForm').evaluate((form) => form.requestSubmit())),
      secondPage.locator('#memoryContent').fill(secondMemory).then(() => secondPage.locator('#memoryForm').evaluate((form) => form.requestSubmit()))
    ]);
    await currentPage.waitForTimeout(1_000);
    const persisted = await readPersistedState(currentPage);
    const state = persisted.state || {};
    return {
      status: state.memories?.some((memory) => memory.content === firstMemory) && state.memories?.some((memory) => memory.content === secondMemory) ? 'PASS' : 'FAIL',
      contentionEvent: contention.event,
      persistedBackend: persisted.backend,
      firstMemory,
      secondMemory,
      stateIsolation: {
        firstSessionId: state.events?.find((event) => event.payload?.content === firstMemory)?.session_id || null,
        secondSessionId: state.events?.find((event) => event.payload?.content === secondMemory)?.session_id || null,
        distinct: Boolean(state.events?.find((event) => event.payload?.content === firstMemory)?.session_id && state.events?.find((event) => event.payload?.content === secondMemory)?.session_id && state.events.find((event) => event.payload?.content === firstMemory).session_id !== state.events.find((event) => event.payload?.content === secondMemory).session_id)
      }
    };
  } finally {
    await secondPage.close().catch(() => undefined);
  }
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
    '--enable-features=Vulkan,UseSkiaRenderer',
    '--unlimited-storage'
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
  const loadStarted = Date.now();
  let loaded;
  if (process.env.AETHER_CONTROLLED_LOAD_FAILURE !== '0') {
    evidence.controlledLoadFailure = await runControlledLoadFailure(page, context, loadButton);
    loaded = { event: evidence.controlledLoadFailure.retryEvent };
  } else {
    await loadButton.click();
    loaded = await waitForEvent(page, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'genuine WebLLM model load', loadTimeoutMs, {
      failurePredicate: (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL,
      failureLabel: 'genuine WebLLM model load failure'
    });
    evidence.controlledLoadFailure = { status: 'NOT TESTED', reason: 'controlled failure route disabled' };
  }
  evidence.modelLoad = { startedAt: new Date(loadStarted).toISOString(), finishedAt: now(), durationMs: Date.now() - loadStarted, event: loaded.event, resourcesAfterLoad: await runtimeResources(page), artifactResponses: evidence.network.filter((item) => item.kind === 'response') };

  await page.locator('[data-view-link="conversation"]').first().click();

  const beforeInferenceCancellationBaseline = await latestEventId(page);
  await sendMessage(page, 'Prepare a short local status response, but stop this turn before the inference timer begins.');
  const beforeInferenceStop = await waitForVisible(page, 'button[data-action="cancel-response"]', 'pre-inference cancellation control', 10_000);
  await beforeInferenceStop.click();
  const beforeInferenceInterruption = await waitForEvent(page, (event) => event.type === 'dialogue.interruption' && event.payload?.stale_output_discarded === true, 'pre-inference cancellation', 30_000, { afterEventId: beforeInferenceCancellationBaseline });
  await page.waitForTimeout(500);
  const beforeInferenceSnapshot = await readPersistedState(page);
  const beforeInferenceEvents = eventsFrom(beforeInferenceSnapshot);
  const beforeInferenceProviderStarts = beforeInferenceEvents.filter((event) => event.type === 'cognition.inference_started' && event.payload?.provider_id === 'webllm' && event.event_id !== beforeInferenceCancellationBaseline);
  if (beforeInferenceProviderStarts.length) throw new Error(`Inference started despite pre-inference cancellation: ${JSON.stringify(beforeInferenceProviderStarts)}`);

  const planPrompt = 'Plan a local, reversible review of the current AETHER session. Use two or three bounded steps, do not send anything externally, and wait for my approval before any action.';
  const planBaseline = await latestEventId(page);
  await sendMessage(page, planPrompt);
  const decision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'genuine observed model decision', inferenceTimeoutMs, { afterEventId: planBaseline });
  evidence.inference = { requestId: decision.event.payload.request_id, event: decision.event, streamed: decision.event.payload.streamed === true, structuredDecisionValid: decision.event.payload.structured_decision_valid === true, resourcesAfterInference: await runtimeResources(page) };
  if (!evidence.inference.streamed) throw new Error('The genuine model decision did not report streamed output');
  if (!evidence.inference.structuredDecisionValid) throw new Error('The genuine model decision was not accepted as a structured decision');

  evidence.continuity = await runLongContinuity(page, Number(process.env.AETHER_LONG_TURNS || 0));
  if (evidence.continuity.status === 'PASS' && !evidence.continuity.genuine) throw new Error('Long continuity produced a non-genuine or fallback model decision');

  const planCreated = await waitForEvent(page, (event) => event.type === 'cognition.plan_created' && event.payload?.task_id, 'approval-bound plan creation', 30_000, { afterEventId: decision.event.event_id });
  const rejectedTaskId = planCreated.event.payload.task_id;
  const rejectedTaskBaseline = planCreated.event.event_id;
  await page.locator('[data-view-link="agency"]').first().click();
  const rejectButton = await waitForVisible(page, `#agencyTaskList button[data-action="reject-task"][data-id="${rejectedTaskId}"]`, 'unapproved action rejection control', 30_000);
  await rejectButton.click();
  const rejected = await waitForEvent(page, (event) => event.type === 'action.cancelled' && event.payload?.task_id === rejectedTaskId, 'unapproved action rejection', 30_000, { afterEventId: rejectedTaskBaseline });

  await page.locator('[data-view-link="conversation"]').first().click();
  const approvedPlanBaseline = await latestEventId(page);
  await sendMessage(page, 'Plan a local reversible session checklist with bounded preparation and verification only. Do not send, publish, spend, delete, or change anything outside this browser, and require my approval.');
  const approvedDecision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'second genuine observed model decision', inferenceTimeoutMs, { afterEventId: approvedPlanBaseline });
  const approvedPlan = await waitForEvent(page, (event) => event.type === 'cognition.plan_created' && event.payload?.task_id, 'second approval-bound plan', 30_000, { afterEventId: approvedDecision.event.event_id });
  const approvedTaskId = approvedPlan.event.payload.task_id;
  const approvedPlanEventId = approvedPlan.event.event_id;
  await page.locator('[data-view-link="agency"]').first().click();
  const approveButton = await waitForVisible(page, `#agencyTaskList button[data-action="approve-task"][data-id="${approvedTaskId}"]`, 'plan approval control', 30_000);
  await approveButton.click();
  const approvalGranted = await waitForEvent(page, (event) => event.type === 'action.approval_granted' && event.payload?.task_id === approvedTaskId, 'explicit agency approval', 30_000, { afterEventId: approvedPlanEventId });
  const taskCompleted = await waitForEvent(page, (event) => event.type === 'task.completed' && event.payload?.task_id === approvedTaskId, 'validated local agency execution', 120_000, { afterEventId: approvalGranted.event.event_id });
  // The task-result inference is emitted while verification is still in
  // progress and can legitimately precede task.completed. Use the approval
  // boundary as the lower bound instead of assuming an event order that the
  // runtime does not promise.
  const taskResult = await waitForEvent(page, (event) => event.type === 'cognition.task_result_response' && event.payload?.task_id === approvedTaskId, 'model task-result response', 120_000, { afterEventId: approvalGranted.event.event_id });
  evidence.agency = {
    rejectedUnapprovedPlan: rejected.event,
    planCreated: approvedPlan.event,
    approvalGranted: approvalGranted.event,
    taskCompleted: taskCompleted.event,
    taskResultResponse: taskResult.event,
    taskResultGenuine: taskResult.event.payload?.genuine === true,
    taskResultFallback: taskResult.event.payload?.fallback === true
  };
  if (evidence.agency.taskResultFallback || !evidence.agency.taskResultGenuine) throw new Error(`Task-result response was not genuine: ${JSON.stringify(evidence.agency.taskResultResponse.payload)}`);

  await page.locator('[data-view-link="conversation"]').first().click();
  const activeCancellationBaseline = await latestEventId(page);
  await sendMessage(page, 'Plan a local multi-step reversible review with explicit bounded preparation, checkpointing, and verification. Require approval and perform no external side effects.');
  const activeDecision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'active-cancellation model decision', inferenceTimeoutMs, { afterEventId: activeCancellationBaseline });
  const activePlan = await waitForEvent(page, (event) => event.type === 'cognition.plan_created' && event.payload?.task_id, 'active-cancellation plan', 30_000, { afterEventId: activeDecision.event.event_id });
  const activeTaskId = activePlan.event.payload.task_id;
  const activePlanEventId = activePlan.event.event_id;
  await page.locator('[data-view-link="agency"]').first().click();
  const activeApprove = await waitForVisible(page, `#agencyTaskList button[data-action="approve-task"][data-id="${activeTaskId}"]`, 'active task approval control', 30_000);
  await activeApprove.click();
  await clickRendered(page, `#agencyTaskList button[data-action="cancel-task"][data-id="${activeTaskId}"]`, 'active task cancellation control', 10_000);
  const activeCancelled = await waitForEvent(page, (event) => event.type === 'task.cancelled' && event.payload?.task_id === activeTaskId, 'active task cancellation', 30_000, { afterEventId: activePlanEventId });

  await page.locator('[data-view-link="conversation"]').first().click();
  const cancellationPrompt = 'Write a very long, detailed explanation of how to review a local session, with many examples and caveats. Keep generating until stopped.';
  const streamingCancellationBaseline = await latestEventId(page);
  await sendMessage(page, cancellationPrompt);
  const streamingStarted = await waitForEvent(page, (event) => event.type === 'cognition.inference_started' && event.payload?.provider_id === 'webllm', 'streaming cancellation inference start', 30_000, { afterEventId: streamingCancellationBaseline });
  const stopButton = await waitForVisible(page, 'button[data-action="cancel-response"]', 'streaming response cancellation control', 10_000);
  await stopButton.click();
  const interruption = await waitForEvent(page, (event) => event.type === 'dialogue.interruption' && event.payload?.stale_output_discarded === true, 'user-visible streaming cancellation', 30_000, { afterEventId: streamingStarted.event.event_id });
  const cancelledDecision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.status === 'cancelled' && event.payload?.provider_id === 'webllm', 'provider streaming cancellation record', 30_000, { afterEventId: streamingStarted.event.event_id });
  evidence.cancellation = { beforeInference: beforeInferenceInterruption.event, activeExecution: activeCancelled.event, streaming: { started: streamingStarted.event, interruption: interruption.event, providerDecision: cancelledDecision.event } };

  const restartBaseline = await latestEventId(page);
  await sendMessage(page, 'Plan a local reversible review with exactly three bounded steps. Require approval and perform no external actions.');
  const restartDecision = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'restart-recovery model decision', inferenceTimeoutMs, { afterEventId: restartBaseline });
  const restartPlan = await waitForEvent(page, (event) => event.type === 'cognition.plan_created' && event.payload?.task_id, 'restart-recovery plan', 30_000, { afterEventId: restartDecision.event.event_id });
  const restartTaskId = restartPlan.event.payload.task_id;
  await page.locator('[data-view-link="agency"]').first().click();
  const restartApprove = await waitForVisible(page, `#agencyTaskList button[data-action="approve-task"][data-id="${restartTaskId}"]`, 'restart-recovery approval control', 30_000);
  await restartApprove.click();
  const restartStarted = await waitForEvent(page, (event) => event.type === 'task.started' && event.payload?.task_id === restartTaskId, 'runtime restart task start', 30_000, { afterEventId: restartPlan.event.event_id, pollMs: 50 });
  const restartSnapshot = await readPersistedState(page);
  const persistedRestartTask = restartSnapshot?.state?.tasks?.find((task) => task.id === restartTaskId);
  if (!['running', 'verifying'].includes(persistedRestartTask?.status)) {
    throw new Error(`Restart recovery precondition was not durably persisted: ${JSON.stringify({ taskId: restartTaskId, status: persistedRestartTask?.status || null })}`);
  }
  await page.reload({ waitUntil: 'networkidle', timeout: 120_000 });
  const recoveryRequired = await waitForEvent(page, (event) => event.type === 'task.recovery_required' && event.payload?.task_id === restartTaskId, 'runtime restart recovery event', 30_000, { afterEventId: restartStarted.event.event_id });

  await page.locator('[data-view-link="settings"]').first().click();
  let browserReloadLoad = null;
  const loadAfterBrowserReload = page.locator('button[data-action="load-model"][data-provider-id="webllm"]');
  if (await loadAfterBrowserReload.isVisible().catch(() => false)) {
    const browserReloadLoadBaseline = await latestEventId(page);
    await loadAfterBrowserReload.click();
    browserReloadLoad = await waitForEvent(page, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'model reload after browser recovery', loadTimeoutMs, { afterEventId: browserReloadLoadBaseline, failurePredicate: (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, failureLabel: 'model load after browser recovery failure' });
  }
  const unloadBaseline = await latestEventId(page);
  const unloadButton = await waitForVisible(page, 'button[data-action="unload-model"][data-provider-id="webllm"]', 'model unload control', 30_000);
  await unloadButton.click();
  const unloaded = await waitForEvent(page, (event) => event.type === 'cognition.model_unloaded' && event.payload?.provider_id === 'webllm', 'model unload cleanup', 30_000, { afterEventId: unloadBaseline });
  const reloadButton = await waitForVisible(page, 'button[data-action="load-model"][data-provider-id="webllm"]', 'model reload control', 30_000);
  const modelReloadBaseline = unloaded.event.event_id;
  await reloadButton.click();
  const reloaded = await waitForEvent(page, (event) => event.type === 'cognition.model_loaded' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, 'model reload', loadTimeoutMs, { afterEventId: modelReloadBaseline, failurePredicate: (event) => event.type === 'cognition.model_load_failed' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL, failureLabel: 'model reload failure' });
  evidence.unloadReload = { browserReloadLoad: browserReloadLoad?.event || null, restartStarted: restartStarted.event, unloaded: unloaded.event, reloaded: reloaded.event, resourcesAfterReload: await runtimeResources(page), restartRecovery: recoveryRequired.event };

  await page.locator('[data-view-link="conversation"]').first().click();
  const postLifecycleBaseline = await latestEventId(page);
  await sendMessage(page, 'Give a concise local status summary and state one limitation.');
  const postLifecycleInference = await waitForEvent(page, (event) => event.type === 'cognition.model_decision' && event.payload?.provider_id === 'webllm' && event.payload?.model_id === TARGET_MODEL && event.payload?.fallback === false && event.payload?.genuine === true && event.payload?.status === 'observed', 'post-lifecycle genuine inference', inferenceTimeoutMs, { afterEventId: postLifecycleBaseline });
  evidence.postLifecycleInference = { event: postLifecycleInference.event, resources: await runtimeResources(page) };
  evidence.multiTab = await runMultiTabBoundary(page, context);
  if (evidence.multiTab.status === 'FAIL') throw new Error(`Multi-tab acceptance failed: ${JSON.stringify(evidence.multiTab)}`);
  evidence.resourceSustained = {
    status: 'PARTIALLY VERIFIED',
    samples: [evidence.browser.resourcesBeforeLoad, evidence.modelLoad.resourcesAfterLoad, evidence.inference.resourcesAfterInference, evidence.postLifecycleInference.resources],
    measured: ['secure context', 'device memory where exposed', 'JS heap where exposed', 'storage estimate where exposed', 'adapter limits', 'battery where exposed'],
    unavailable: ['GPU VRAM', 'thermal sensor on this browser', 'battery drain over a controlled discharge period']
  };
  evidence.sensorProbe = await page.evaluate(async () => ({
    microphone: { speechRecognition: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition), speechSynthesis: Boolean(window.speechSynthesis), permissionQuery: Boolean(navigator.permissions?.query) },
    camera: { getUserMedia: typeof navigator.mediaDevices?.getUserMedia === 'function' },
    vision: { imageInput: true, analyzer: false, claim: 'capture-only; no visual analyzer is registered' },
    mobile: { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, screen: { width: screen.width, height: screen.height } }
  }));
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
