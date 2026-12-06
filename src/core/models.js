import { createId, nowIso } from './id.js';
import { validateModelResponse } from './context.js';

export const PROVIDER_STATUS = Object.freeze(['enabled', 'available', 'optional', 'unavailable', 'error', 'disabled']);
export const TASK_CAPABILITIES = Object.freeze(['conversation', 'analysis', 'planning', 'memory', 'research', 'speech-to-text', 'text-to-speech', 'vision', 'embeddings']);
export const PROVIDER_RUNTIME_STATES = Object.freeze(['catalogued', 'loading', 'loaded', 'ready', 'active', 'degraded', 'failed', 'unavailable']);

export function providerCatalog() {
  return [
    {
      id: 'local-rules',
      name: 'Local rules adapter',
      status: 'enabled',
      execution: 'browser-local',
      capabilities: ['conversation', 'analysis', 'planning', 'memory'],
      cost: 'free',
      network: false,
      privacy: 'workspace data stays in the browser',
      licence: 'AETHER project source',
      models: [{ id: 'rules-v1', name: 'Deterministic rules v1', contextWindow: null, quantization: 'none', licence: 'AETHER project source' }],
      note: 'Deterministic fallback; not a general language model.'
    },
    {
      id: 'webllm',
      name: 'WebLLM / WebGPU',
      status: 'optional',
      execution: 'browser-local',
      capabilities: ['conversation', 'analysis', 'planning'],
      cost: 'free software; model licence varies',
      network: false,
      modelDownloadRequired: true,
      privacy: 'inference can remain in browser after model download',
      licence: 'Apache-2.0 software; verify each model',
      requiresLoad: true,
      packagePath: '/node_modules/@mlc-ai/web-llm/lib/index.js',
      models: [
        { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', name: 'Llama 3.2 1B Instruct q4f16', contextWindow: 4096, quantization: 'q4f16', licence: 'model licence must be reviewed' },
        { id: 'Llama-3.2-1B-Instruct-q4f32_1-MLC', name: 'Llama 3.2 1B Instruct q4f32', contextWindow: 4096, quantization: 'q4f32', licence: 'model licence must be reviewed' }
      ],
      note: 'Not loaded by default. Requires explicit model download, WebGPU, model artifacts and memory profiling.'
    },
    {
      id: 'transformers-js',
      name: 'Transformers.js / ONNX',
      status: 'optional',
      execution: 'browser-local',
      capabilities: ['analysis', 'research', 'vision', 'embeddings', 'speech-to-text'],
      cost: 'free software; model licence varies',
      network: false,
      modelDownloadRequired: true,
      privacy: 'inference can remain in browser after model download',
      licence: 'Apache-2.0 software; verify each model',
      requiresLoad: true,
      packagePath: '/node_modules/@huggingface/transformers/dist/transformers.min.js',
      models: [],
      note: 'Not installed in this stage. Specialist WASM CPU and experimental WebGPU paths require feature detection and task-specific model artefacts.'
    },
    {
      id: 'remote-openai-compatible',
      name: 'Server-managed OpenAI-compatible endpoint',
      status: 'optional',
      execution: 'user-controlled server',
      capabilities: ['conversation', 'analysis', 'planning', 'research', 'vision'],
      cost: 'variable; may be paid',
      network: true,
      privacy: 'data leaves the browser to a server-managed endpoint only after network policy is enabled',
      licence: 'depends on server and model',
      models: [{ id: 'server-configured', name: 'Server-configured model', contextWindow: null, quantization: 'server-managed', licence: 'server policy' }],
      note: 'Optional same-origin gateway. The browser never receives a provider credential; the server must be configured separately.'
    }
  ];
}

export function redactConfig(config = {}) {
  const redacted = {};
  for (const [key, value] of Object.entries(config)) {
    if (/key|token|secret|password|credential/i.test(key)) redacted[key] = '[redacted]';
    else if (value && typeof value === 'object' && !Array.isArray(value)) redacted[key] = redactConfig(value);
    else redacted[key] = value;
  }
  return redacted;
}

export function validateProvider(provider) {
  const errors = [];
  if (!provider?.id) errors.push('provider id is required');
  if (!provider?.name) errors.push('provider name is required');
  if (!PROVIDER_STATUS.includes(provider?.status)) errors.push(`invalid provider status ${provider?.status}`);
  if (!Array.isArray(provider?.capabilities) || !provider.capabilities.length) errors.push('at least one capability is required');
  if (provider?.capabilities?.some((capability) => !TASK_CAPABILITIES.includes(capability))) errors.push('provider includes an unknown capability');
  return { valid: errors.length === 0, errors };
}

export class ModelRegistry {
  constructor({ providers = providerCatalog(), activeProviderId = 'local-rules', activeModelId = null, networkAllowed = false, lowResource = false, fallbackAllowed = true } = {}) {
    this.providers = new Map();
    this.activeProviderId = activeProviderId;
    this.activeModelId = activeModelId;
    this.networkAllowed = networkAllowed;
    this.lowResource = lowResource;
    this.fallbackAllowed = fallbackAllowed !== false;
    for (const provider of providers) this.register(provider);
  }

  register(provider) {
    const validation = validateProvider(provider);
    if (!validation.valid) throw new Error(`Invalid model provider: ${validation.errors.join('; ')}`);
    this.providers.set(provider.id, { ...provider, updatedAt: nowIso() });
    return this.providers.get(provider.id);
  }

  get(providerId) {
    return this.providers.get(providerId) || null;
  }

  setActive(providerId) {
    const provider = this.get(providerId);
    if (!provider) return { ok: false, error: 'unknown provider' };
    if (provider.status === 'disabled' || provider.status === 'unavailable') return { ok: false, error: `provider is ${provider.status}` };
    if (provider.network && !this.networkAllowed) return { ok: false, error: 'network providers are disabled by privacy policy' };
    this.activeProviderId = providerId;
    return { ok: true, provider };
  }

  decide(capability = 'conversation', { preferredProviderId = this.activeProviderId, allowNetwork = this.networkAllowed } = {}) {
    const preferred = this.get(preferredProviderId);
    const candidates = [...this.providers.values()]
      .filter((provider) => provider.capabilities.includes(capability))
      .filter((provider) => !['disabled', 'unavailable', 'error'].includes(provider.status))
      .filter((provider) => allowNetwork || !provider.network)
      .sort((a, b) => (a.id === preferredProviderId ? -1 : 0) - (b.id === preferredProviderId ? -1 : 0));
    const provider = candidates[0] || this.get('local-rules');
    return {
      id: createId('model-decision'),
      capability,
      providerId: provider?.id || null,
      provider: provider || null,
      fallback: Boolean(preferred && provider && preferred.id !== provider.id),
      reason: provider ? (preferred?.id === provider.id ? 'preferred-provider' : 'safe-fallback') : 'no-provider',
      networkAllowed: allowNetwork,
      lowResource: this.lowResource,
      fallbackAllowed: this.fallbackAllowed,
      createdAt: nowIso()
    };
  }

  snapshot() {
    return [...this.providers.values()].map((provider) => ({ ...provider, config: provider.config ? redactConfig(provider.config) : undefined }));
  }
}

export class ModelOrchestrator {
  constructor({ registry = new ModelRegistry(), providers = {} } = {}) {
    this.registry = registry;
    this.providers = new Map(Object.entries(providers));
    this.runtime = new Map();
    this.activeRequests = new Map();
    this.activeLoads = new Map();
  }

  registerImplementation(providerId, implementation) {
    if (!implementation || typeof implementation.generate !== 'function') throw new Error('Provider implementation must expose generate()');
    this.providers.set(providerId, implementation);
    const provider = this.registry.get(providerId);
    this.runtime.set(providerId, {
      providerId,
      status: 'catalogued',
      modelId: providerId === this.registry.activeProviderId && this.registry.activeModelId
        ? this.registry.activeModelId
        : provider?.models?.[0]?.id || null,
      updatedAt: nowIso(),
      lastError: null,
      lastInferenceAt: null,
      requests: 0
    });
    return implementation;
  }

  getProviderState(providerId) {
    if (this.runtime.has(providerId)) return this.runtime.get(providerId);
    const provider = this.registry.get(providerId);
    return {
      providerId,
      status: provider && this.providers.has(providerId) ? 'catalogued' : 'unavailable',
      modelId: provider?.id === this.registry.activeProviderId && this.registry.activeModelId
        ? this.registry.activeModelId
        : provider?.models?.[0]?.id || null,
      updatedAt: nowIso(),
      lastError: provider ? (this.providers.has(providerId) ? null : 'provider implementation is not loaded') : 'unknown provider',
      lastInferenceAt: null,
      requests: 0
    };
  }

  checkHealth(providerId) {
    const provider = this.registry.get(providerId);
    const implementation = this.providers.get(providerId);
    if (!provider || !implementation) {
      return { ok: false, providerId, status: 'unavailable', reason: 'provider implementation is not loaded' };
    }
    try {
      const details = typeof implementation.health === 'function' ? implementation.health() : { registered: true };
      const supported = details.browser !== false && details.webgpu !== false && details.configured !== false;
      return { ok: supported, providerId, status: this.getProviderState(providerId).status, ...(supported ? {} : { reason: 'runtime prerequisites are unavailable' }), ...details };
    } catch (error) {
      return { ok: false, providerId, status: 'failed', reason: error?.message || String(error) };
    }
  }

  snapshot() {
    return [...this.registry.providers.values()].map((provider) => ({
      ...provider,
      runtime: this.getProviderState(provider.id)
    }));
  }

  async loadProvider(providerId, modelId, { signal, onProgress } = {}) {
    const implementation = this.providers.get(providerId);
    const provider = this.registry.get(providerId);
    if (!implementation || !provider) return { ok: false, error: 'provider implementation is not loaded' };
    if (['disabled', 'unavailable', 'error'].includes(provider.status)) return { ok: false, error: `provider is ${provider.status}` };
    if (signal?.aborted) return { ok: false, error: 'load cancelled' };
    if (this.activeLoads.has(providerId)) return { ok: false, error: `provider ${providerId} is already loading` };
    const current = this.getProviderState(providerId);
    const controller = new AbortController();
    const relayAbort = () => controller.abort();
    signal?.addEventListener('abort', relayAbort, { once: true });
    this.runtime.set(providerId, { ...current, status: 'loading', modelId: modelId || current.modelId, lastError: null, updatedAt: nowIso() });
    const loadPromise = (async () => {
      const result = implementation.load ? await implementation.load({ modelId: modelId || current.modelId, signal: controller.signal, onProgress }) : { modelId: modelId || current.modelId };
      if (controller.signal.aborted) throw Object.assign(new Error('load cancelled'), { name: 'AbortError' });
      const next = { ...this.getProviderState(providerId), status: current.status === 'active' && result?.reused ? 'active' : 'loaded', modelId: result?.modelId || modelId || current.modelId, updatedAt: nowIso(), lastError: null, loadResult: result || null };
      this.runtime.set(providerId, next);
      return { ok: true, provider, runtime: next, result };
    })();
    this.activeLoads.set(providerId, { controller, implementation, promise: loadPromise });
    try {
      const cancellation = new Promise((_, reject) => {
        if (controller.signal.aborted) reject(Object.assign(new Error('load cancelled'), { name: 'AbortError' }));
        else controller.signal.addEventListener('abort', () => reject(Object.assign(new Error('load cancelled'), { name: 'AbortError' })), { once: true });
      });
      loadPromise.catch(() => undefined);
      return await Promise.race([loadPromise, cancellation]);
    } catch (error) {
      const next = { ...this.getProviderState(providerId), status: error?.name === 'AbortError' ? 'catalogued' : 'failed', updatedAt: nowIso(), lastError: error?.message || String(error) };
      this.runtime.set(providerId, next);
      return { ok: false, provider, runtime: next, error: next.lastError, cancelled: error?.name === 'AbortError' };
    } finally {
      signal?.removeEventListener('abort', relayAbort);
      this.activeLoads.delete(providerId);
    }
  }

  async cancelLoad(providerId) {
    const load = this.activeLoads.get(providerId);
    if (!load) return { ok: false, error: 'unknown model load' };
    load.controller.abort();
    try { await load.implementation.cancelLoad?.(); } catch { /* provider cleanup remains best-effort */ }
    return { ok: true, providerId };
  }

  async fallback(request, decision, capability, requestId, error, signal) {
    if (signal?.aborted) return { ok: false, requestId, decision, error: 'inference cancelled', cancelled: true };
    if (this.registry.fallbackAllowed === false) return { ok: false, requestId, decision: { ...decision, fallback: false, fallbackBlocked: true }, error: error?.message || String(error), fallback: false };
    const fallback = this.registry.decide(capability, { preferredProviderId: 'local-rules', allowNetwork: false });
    const fallbackImplementation = this.providers.get(fallback.providerId);
    if (!fallbackImplementation || fallback.providerId === decision.providerId) return { ok: false, requestId, decision: { ...decision, error: error?.message || String(error) }, error: error?.message || String(error) };
    try {
      const fallbackResult = await fallbackImplementation.generate(request, { signal, stream: false });
      const validation = validateModelResponse(fallbackResult);
      if (!validation.valid) throw new Error(validation.errors.join('; '));
      const normalizedFallback = typeof fallbackResult === 'string' ? { text: validation.text } : { ...fallbackResult, text: validation.text };
      const current = this.getProviderState(fallback.providerId);
      const activeFallback = { ...current, status: 'active', updatedAt: nowIso(), lastInferenceAt: nowIso(), lastError: null, requests: current.requests + 1 };
      this.runtime.set(fallback.providerId, activeFallback);
      return { ok: true, requestId, decision: { ...decision, fallback: true, reason: error?.reason || 'provider-error-fallback', error: error?.message || String(error) }, runtime: this.getProviderState(decision.providerId), result: normalizedFallback, fallback: true };
    } catch (fallbackError) {
      return { ok: false, requestId, decision, error: `${error?.message || String(error)}; fallback failed: ${fallbackError.message}` };
    }
  }

  async generate(request, { capability = 'conversation', preferredProviderId, requestId = createId('inference'), stream = false, onChunk, signal, autoLoad = false } = {}) {
    const decision = this.registry.decide(capability, { preferredProviderId });
    const implementation = this.providers.get(decision.providerId);
    if (!implementation) return { ok: false, requestId, decision, error: `No implementation loaded for ${decision.providerId}` };
    const runtime = this.getProviderState(decision.providerId);
    if (implementation.load && runtime.status !== 'loaded' && runtime.status !== 'active') {
      if (!autoLoad) {
        return this.fallback(request, decision, capability, requestId, { reason: 'provider-not-ready-fallback', message: `Provider ${decision.providerId} is not ready; load a model explicitly first` }, signal);
      }
      const loaded = await this.loadProvider(decision.providerId, runtime.modelId, { signal });
      if (!loaded.ok) return this.fallback(request, decision, capability, requestId, { reason: 'provider-load-fallback', message: loaded.error }, signal);
    }
    if (signal?.aborted) return { ok: false, requestId, decision, error: 'inference cancelled' };
    const controller = new AbortController();
    const relayAbort = () => controller.abort();
    signal?.addEventListener('abort', relayAbort, { once: true });
    this.activeRequests.set(requestId, { providerId: decision.providerId, implementation, controller });
    try {
      const result = await implementation.generate(request, { modelId: this.getProviderState(decision.providerId).modelId, stream, onChunk, signal: controller.signal });
      const validation = validateModelResponse(result);
      if (!validation.valid) throw new Error(validation.errors.join('; '));
      const normalizedResult = typeof result === 'string' ? { text: validation.text } : { ...result, text: validation.text };
      const next = { ...this.getProviderState(decision.providerId), status: 'active', updatedAt: nowIso(), lastInferenceAt: nowIso(), lastError: null, requests: this.getProviderState(decision.providerId).requests + 1 };
      this.runtime.set(decision.providerId, next);
      return { ok: true, requestId, decision, runtime: next, result: normalizedResult };
    } catch (error) {
      const isCancelled = error?.name === 'AbortError' || controller.signal.aborted;
      if (!isCancelled) this.runtime.set(decision.providerId, { ...this.getProviderState(decision.providerId), status: 'degraded', lastError: error?.message || String(error), updatedAt: nowIso() });
      if (isCancelled) return { ok: false, requestId, decision, error: 'inference cancelled', cancelled: true };
      return this.fallback(request, decision, capability, requestId, error, controller.signal);
    } finally {
      signal?.removeEventListener('abort', relayAbort);
      this.activeRequests.delete(requestId);
    }
  }

  async cancel(requestId) {
    const request = this.activeRequests.get(requestId);
    if (!request) return { ok: false, error: 'unknown inference request' };
    request.controller.abort();
    try { await request.implementation.cancel?.(); } catch { /* cancellation remains best-effort */ }
    return { ok: true, requestId };
  }
}

export function createLocalRulesImplementation(engine) {
  return {
    id: 'local-rules',
    async generate(request) {
      const input = typeof request === 'string' ? request : request?.input || request?.messages?.at(-1)?.content || '';
      return engine.respond(input);
    }
  };
}
