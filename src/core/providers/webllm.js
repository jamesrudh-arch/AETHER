import { createAbortError } from '../context.js';
import { createModelLease } from '../model-lease.js';
import { nowIso } from '../id.js';
import { appUrl } from '../paths.js';

export const DEFAULT_WEBLLM_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
export const WEBLLM_MODULE_URL = appUrl('node_modules/@mlc-ai/web-llm/lib/index.js');
// WebLLM's Cache API backend is the most-tested artifact store in the installed runtime.
// AETHER's own application state remains checksummed in IndexedDB separately.
export const WEBLLM_CACHE_BACKEND = 'cache';

function clone(value) {
  return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
}

function runtimeResources(adapter = null) {
  const memory = globalThis.navigator?.deviceMemory;
  const performanceMemory = globalThis.performance?.memory;
  return {
    deviceMemoryGB: Number.isFinite(memory) ? memory : null,
    jsHeapLimitBytes: Number.isFinite(performanceMemory?.jsHeapSizeLimit) ? performanceMemory.jsHeapSizeLimit : null,
    jsHeapUsedBytes: Number.isFinite(performanceMemory?.usedJSHeapSize) ? performanceMemory.usedJSHeapSize : null,
    gpuLimits: adapter?.limits ? {
      maxBufferSize: adapter.limits.maxBufferSize,
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxComputeWorkgroupsPerDimension: adapter.limits.maxComputeWorkgroupsPerDimension
    } : null
  };
}

async function cacheDiagnostics() {
  if (!globalThis.caches?.keys) return { available: false, reason: 'Cache Storage API is unavailable' };
  try {
    const cacheNames = await globalThis.caches.keys();
    let entries = 0;
    let contentLengthBytes = 0;
    let unknownContentLength = 0;
    for (const name of cacheNames) {
      const cache = await globalThis.caches.open(name);
      const requests = await cache.keys();
      entries += requests.length;
      for (const request of requests) {
        const response = await cache.match(request);
        const length = Number(response?.headers?.get?.('content-length'));
        if (Number.isFinite(length)) contentLengthBytes += length;
        else unknownContentLength += 1;
      }
    }
    return { available: true, cacheNames, entries, contentLengthBytes, unknownContentLength, accounting: unknownContentLength ? 'content-length-partial' : 'content-length' };
  } catch (error) {
    return { available: false, reason: error?.message || String(error) };
  }
}

function contentFromChunk(chunk) {
  return chunk?.choices?.[0]?.delta?.content || '';
}

function modelRecordFor(runtime, modelId) {
  return runtime?.prebuiltAppConfig?.model_list?.find((model) => model.model_id === modelId) || null;
}

function artifactIntegrity(record) {
  const declared = record?.integrity && typeof record.integrity === 'object' ? clone(record.integrity) : null;
  return declared
    ? { declared: true, validated: false, source: 'installed-catalogue', metadata: declared }
    : { declared: false, validated: false, source: 'installed-catalogue', reason: 'catalogue exposes no artifact digest; Cache Storage presence is not an integrity proof' };
}

function artifactSources(record) {
  return record ? {
    model: record.model || null,
    modelLib: record.model_lib || null,
    cacheBackend: WEBLLM_CACHE_BACKEND,
    integrity: artifactIntegrity(record)
  } : null;
}

export function classifyWebLLMError(error, { phase = null } = {}) {
  if (error?.name === 'AbortError' || error?.category === 'user-cancellation') return 'user-cancellation';
  if (error?.category === 'contention') return 'contention';
  if (/integrity|hash|checksum/i.test(error?.message || '')) return 'integrity';
  if (/webgpu|gpu|adapter|device|shader/i.test(error?.message || '')) return 'webgpu';
  if (/out of memory|memory|allocation/i.test(error?.message || '')) return 'resource';
  if (phase === 'download' || phase === 'module-discovery' || /fetch|network|download|http|404|403|timeout/i.test(error?.message || '')) return 'download';
  return error?.category || 'provider';
}

function failureRecord(error, { phase, modelId = null, artifactSources = null } = {}) {
  return {
    at: nowIso(),
    phase,
    category: classifyWebLLMError(error, { phase }),
    message: error?.message || String(error),
    modelId,
    artifactSources,
    retryable: !['user-cancellation', 'validation'].includes(classifyWebLLMError(error, { phase }))
  };
}

function cancellationError(message = 'model operation cancelled') {
  return Object.assign(createAbortError(message), { category: 'user-cancellation' });
}

export function createWebLLMImplementation({ moduleUrl = WEBLLM_MODULE_URL, loadModule = null, cacheBackend = WEBLLM_CACHE_BACKEND, environment = null, coordination = null } = {}) {
  let webllm = null;
  let engine = null;
  let loadedModelId = null;
  let loadedModelRecord = null;
  let currentRequest = null;
  let currentLoad = null;
  let activeLease = null;
  let lastProbe = null;
  let lastError = null;
  let lastFailure = null;
  let lastProgress = null;
  let lastCacheDiagnostics = null;
  const browserAvailable = () => environment ? environment.browser !== false : typeof window !== 'undefined';
  const gpuApi = () => environment?.navigator?.gpu || globalThis.navigator?.gpu;

  async function discoverModule() {
    if (loadModule) {
      webllm ||= await loadModule();
    } else {
      webllm ||= await import(moduleUrl);
    }
    return webllm;
  }

  function health() {
    return {
      browser: browserAvailable(),
      webgpu: Boolean(gpuApi()),
      loadedModelId,
      loadedModelRecord: loadedModelRecord ? clone(loadedModelRecord) : null,
      ready: Boolean(engine && loadedModelId),
      cacheBackend,
      lastProbe,
      lastError,
      lastFailure,
      lastProgress,
      cacheDiagnostics: lastCacheDiagnostics,
      coordination: activeLease ? { mechanism: activeLease.mechanism, ownerId: activeLease.ownerId } : null
    };
  }

  async function probe({ requestDevice = true } = {}) {
    if (!browserAvailable()) {
      lastProbe = { ok: false, reason: 'browser runtime is unavailable' };
      return lastProbe;
    }
    const gpu = gpuApi();
    if (!gpu) {
      lastProbe = { ok: false, reason: 'WebGPU API is unavailable', resources: runtimeResources() };
      return lastProbe;
    }
    let adapter;
    let device;
    try {
      adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) {
        lastProbe = { ok: false, reason: 'WebGPU adapter could not be requested', resources: runtimeResources() };
        return lastProbe;
      }
      if (requestDevice && typeof adapter.requestDevice === 'function') {
        device = await adapter.requestDevice();
        if (!device) throw new Error('WebGPU device could not be created');
      }
      lastProbe = {
        ok: true,
        adapterName: adapter.name || adapter.info?.device || 'unknown adapter',
        vendor: adapter.info?.vendor || null,
        architecture: adapter.info?.architecture || null,
        description: adapter.info?.description || null,
        isFallbackAdapter: adapter.isFallbackAdapter === true,
        resources: runtimeResources(adapter)
      };
      return lastProbe;
    } catch (error) {
      lastProbe = { ok: false, reason: error?.message || String(error), category: classifyWebLLMError(error, { phase: 'webgpu-probe' }), resources: runtimeResources(adapter) };
      return lastProbe;
    } finally {
      try { device?.destroy?.(); } catch { /* capability probe cleanup is best effort */ }
    }
  }

  async function listModels() {
    const runtime = await discoverModule();
    return (runtime.prebuiltAppConfig?.model_list || []).map((model) => ({
      id: model.model_id,
      model: model.model,
      modelLib: model.model_lib,
      vramRequiredMB: model.vram_required_MB ?? null,
      lowResource: model.low_resource_required === true,
      contextWindow: model.overrides?.context_window_size ?? null,
      integrity: artifactIntegrity(model)
    }));
  }

  async function load({ modelId = DEFAULT_WEBLLM_MODEL, signal, onProgress } = {}) {
    if (currentLoad) throw Object.assign(new Error('WebLLM model load is already in progress'), { category: 'resource', phase: 'coordination' });
    if (signal?.aborted) throw cancellationError('model load cancelled before start');
    let phase = 'webgpu-probe';
    let operation = null;
    let sources = null;
    let probeResult = null;
    let sourceRecord = null;
    try {
      probeResult = await probe();
      if (!probeResult.ok) throw Object.assign(new Error(probeResult.reason), { category: probeResult.category || 'webgpu', phase, probe: probeResult });
      phase = 'module-discovery';
      const runtime = await discoverModule();
      sourceRecord = modelRecordFor(runtime, modelId);
      if (!sourceRecord) throw Object.assign(new Error(`WebLLM model is not in the installed prebuilt catalogue: ${modelId}`), { category: 'validation', phase });
      sources = artifactSources(sourceRecord);
      if (engine && loadedModelId === modelId) {
        return {
          modelId,
          provider: 'webllm',
          executionMode: 'browser-webgpu',
          cacheBackend,
          modelRecord: clone(sourceRecord),
          artifactSources: sources,
          health: health(),
          probe: probeResult,
          resources: probeResult.resources,
          reused: true
        };
      }
      if (engine && loadedModelId !== modelId) await dispose();

      operation = { modelId, cancelled: false, candidate: null };
      currentLoad = operation;
      const abortLoad = () => {
        operation.cancelled = true;
        try { void Promise.resolve(operation.candidate?.unload?.()).catch(() => undefined); } catch { /* unload remains best effort during cancellation */ }
      };
      signal?.addEventListener('abort', abortLoad, { once: true });
      const reportProgress = (report = {}) => {
        lastProgress = { ...report, modelId, artifactSources: sources, cacheBackend };
        onProgress?.({ phase: report.progress >= 1 ? 'ready' : 'downloading', modelId, artifactSources: sources, cacheBackend, resources: runtimeResources(), ...report });
      };
      try {
        phase = 'coordination';
        let storage = null;
        try { storage = coordination?.storage ?? environment?.storage ?? globalThis.localStorage ?? null; } catch { storage = null; }
        activeLease = createModelLease({
          modelId,
          locks: coordination?.locks || environment?.navigator?.locks || globalThis.navigator?.locks || null,
          storage,
          ownerId: coordination?.ownerId || undefined
        });
        const leaseResult = await activeLease.acquire({ signal });
        if (!leaseResult.ok) throw Object.assign(new Error(leaseResult.reason), { category: leaseResult.category || 'contention', phase, lease: leaseResult });
        operation.lease = leaseResult;
        if (operation.cancelled || signal?.aborted) throw cancellationError('model load cancelled');

        phase = 'initialization';
        onProgress?.({ phase: 'initialising', progress: 0, modelId, artifactSources: sources, cacheBackend, resources: runtimeResources(), coordination: leaseResult });
        const appConfig = {
          ...runtime.prebuiltAppConfig,
          cacheBackend,
          model_list: [clone(sourceRecord)]
        };
        const Engine = runtime.MLCEngine;
        let candidate;
        if (typeof Engine === 'function') {
          candidate = new Engine({ appConfig, initProgressCallback: reportProgress });
          operation.candidate = candidate;
          await candidate.reload(modelId);
        } else if (typeof runtime.CreateMLCEngine === 'function') {
          candidate = await runtime.CreateMLCEngine(modelId, { appConfig, initProgressCallback: reportProgress });
          operation.candidate = candidate;
        } else {
          throw new Error('Installed WebLLM package exposes neither MLCEngine nor CreateMLCEngine');
        }
        if (operation.cancelled || signal?.aborted) {
          await candidate?.unload?.();
          throw cancellationError('model load cancelled');
        }
        engine = candidate;
        loadedModelId = modelId;
        loadedModelRecord = clone(sourceRecord);
        lastError = null;
        lastFailure = null;
        lastCacheDiagnostics = await cacheDiagnostics();
        const resources = { ...(probeResult.resources || {}), ...(runtimeResources()), cache: lastCacheDiagnostics };
        onProgress?.({ phase: 'ready', progress: 1, modelId, artifactSources: sources, cacheBackend, resources, coordination: leaseResult });
        return {
          modelId,
          provider: 'webllm',
          executionMode: 'browser-webgpu',
          cacheBackend,
          modelRecord: clone(sourceRecord),
          artifactSources: sources,
          health: health(),
          probe: probeResult,
          resources,
          coordination: leaseResult
        };
      } finally {
        signal?.removeEventListener('abort', abortLoad);
      }
    } catch (error) {
      const failure = operation?.cancelled || signal?.aborted ? cancellationError('model load cancelled') : error;
      const category = classifyWebLLMError(failure, { phase: failure?.phase || phase });
      if (failure && typeof failure === 'object') {
        if (!failure.category) failure.category = category;
        failure.phase = failure.phase || phase;
        failure.failure = failureRecord(failure, { phase: failure.phase, modelId, artifactSources: sources });
      }
      lastError = failure?.message || String(failure);
      lastFailure = failureRecord(failure, { phase: failure?.phase || phase, modelId, artifactSources: sources });
      if (operation?.candidate && operation.candidate !== engine) {
        try { await operation.candidate.unload?.(); } catch { /* release after failed initialization is best effort */ }
      }
      if (activeLease && engine !== operation?.candidate) {
        try { await activeLease.release(); } catch { /* lease expiry remains the recovery path */ }
        activeLease = null;
      }
      throw failure;
    } finally {
      if (currentLoad === operation) currentLoad = null;
    }
  }

  async function generate(request = {}, { modelId = loadedModelId, stream = false, onChunk, signal, requestId = null, responseFormat = null } = {}) {
    if (!engine || !loadedModelId) throw Object.assign(new Error('WebLLM model has not been loaded'), { category: 'provider' });
    if (modelId !== loadedModelId) throw Object.assign(new Error(`WebLLM model ${modelId} is not loaded`), { category: 'validation' });
    if (currentRequest) throw Object.assign(new Error('WebLLM already has an active inference request'), { category: 'resource' });
    if (signal?.aborted) throw cancellationError();

    const operation = { requestId, cancelled: false };
    currentRequest = operation;
    let rejectAbort;
    const abortPromise = new Promise((_, reject) => { rejectAbort = reject; });
    const interrupt = () => {
      operation.cancelled = true;
      try { void Promise.resolve(engine?.interruptGenerate?.()).catch(() => undefined); } catch { /* cancellation remains visible even if the engine is already lost */ }
      rejectAbort(cancellationError());
    };
    signal?.addEventListener('abort', interrupt, { once: true });
    const payload = {
      model: loadedModelId,
      messages: request.messages,
      temperature: request.temperature ?? 0.4,
      top_p: request.topP ?? request.top_p ?? 0.9,
      max_tokens: request.maxTokens ?? request.max_tokens ?? 512,
      ...(request.seed !== undefined && request.seed !== null ? { seed: request.seed } : {}),
      stream: Boolean(stream),
      ...(stream ? { stream_options: { include_usage: true } } : {}),
      ...((responseFormat || request.responseFormat || request.response_format) ? { response_format: responseFormat || request.responseFormat || request.response_format } : {})
    };
    const generation = (async () => {
      const startedAt = performance.now();
      let completion;
      const completionPromise = engine.chat.completions.create(payload);
      completionPromise.catch(() => undefined);
      completion = await Promise.race([completionPromise, abortPromise]);
      let text = '';
      let usage = null;
      let finishReason = null;
      if (stream) {
        for await (const chunk of completion) {
          if (operation.cancelled || signal?.aborted) throw cancellationError();
          const delta = contentFromChunk(chunk);
          if (delta) {
            text += delta;
            onChunk?.(delta, chunk);
          }
          if (chunk?.usage) usage = chunk.usage;
          finishReason ||= chunk?.choices?.[0]?.finish_reason || null;
        }
        try {
          const finalMessage = await engine.getMessage?.(loadedModelId);
          if (typeof finalMessage === 'string' && finalMessage.trim()) text = finalMessage;
        } catch { /* streamed deltas remain authoritative when getMessage is unavailable */ }
      } else {
        text = completion?.choices?.[0]?.message?.content || '';
        usage = completion?.usage || null;
        finishReason = completion?.choices?.[0]?.finish_reason || null;
      }
      let runtimeStats = null;
      try { runtimeStats = await engine.runtimeStatsText?.(loadedModelId) || null; } catch { /* stats are diagnostic-only */ }
      return {
        text,
        usage,
        finishReason,
        provider: 'webllm',
        providerId: 'webllm',
        modelId: loadedModelId,
        executionMode: 'browser-webgpu',
        genuine: true,
        fallback: false,
        streamed: Boolean(stream),
        requestId,
        durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        modelRecord: clone(loadedModelRecord),
        artifactSources: artifactSources(loadedModelRecord),
        resources: { ...(lastProbe?.resources || {}), ...runtimeResources(), cache: lastCacheDiagnostics },
        runtimeStats
      };
    })();
    generation.catch(() => undefined);
    try {
      return await Promise.race([generation, abortPromise]);
    } catch (error) {
      const failure = operation.cancelled || signal?.aborted ? cancellationError() : error;
      if (failure && typeof failure === 'object' && !failure.category) failure.category = classifyWebLLMError(failure, { phase: 'inference' });
      lastError = failure?.message || String(failure);
      lastFailure = failureRecord(failure, { phase: 'inference', modelId: loadedModelId, artifactSources: artifactSources(loadedModelRecord) });
      throw failure;
    } finally {
      signal?.removeEventListener('abort', interrupt);
      if (currentRequest === operation) currentRequest = null;
    }
  }

  async function cancel() {
    if (!currentRequest) return false;
    currentRequest.cancelled = true;
    try { await engine?.interruptGenerate?.(); } catch { /* the abort path still reports cancellation */ }
    return true;
  }

  async function cancelLoad() {
    if (!currentLoad) return false;
    currentLoad.cancelled = true;
    try { await currentLoad.candidate?.unload?.(); } catch { /* WebLLM may still be in reload; cleanup remains best effort */ }
    return true;
  }

  async function dispose() {
    const lease = activeLease;
    try { await engine?.unload?.(); } finally {
      engine = null;
      loadedModelId = null;
      loadedModelRecord = null;
      currentRequest = null;
      try { await lease?.release?.(); } catch { /* lease cleanup remains best effort */ }
      if (activeLease === lease) activeLease = null;
    }
  }

  function releaseLease() {
    return activeLease?.releaseSync?.() || false;
  }

  return {
    id: 'webllm',
    health,
    probe,
    listModels,
    load,
    generate,
    cancel,
    cancelLoad,
    dispose,
    releaseLease
  };
}
