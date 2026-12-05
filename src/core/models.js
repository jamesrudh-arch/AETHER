import { createId, nowIso } from './id.js';

export const PROVIDER_STATUS = Object.freeze(['enabled', 'available', 'optional', 'unavailable', 'error', 'disabled']);
export const TASK_CAPABILITIES = Object.freeze(['conversation', 'analysis', 'planning', 'memory', 'research', 'speech-to-text', 'text-to-speech', 'vision', 'embeddings']);

function clean(value) {
  return String(value ?? '').trim();
}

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
      note: 'Deterministic fallback; not a general language model.'
    },
    {
      id: 'webllm',
      name: 'WebLLM / WebGPU',
      status: 'optional',
      execution: 'browser-local',
      capabilities: ['conversation', 'analysis', 'planning'],
      cost: 'free software; model licence varies',
      network: 'model download required on first use',
      privacy: 'inference can remain in browser after model download',
      licence: 'Apache-2.0 software; verify each model',
      note: 'Not bundled. Requires WebGPU, model artifacts and memory profiling.'
    },
    {
      id: 'transformers-js',
      name: 'Transformers.js / ONNX',
      status: 'optional',
      execution: 'browser-local',
      capabilities: ['analysis', 'research', 'vision', 'embeddings', 'speech-to-text'],
      cost: 'free software; model licence varies',
      network: 'model download required on first use',
      privacy: 'inference can remain in browser after model download',
      licence: 'Apache-2.0 software; verify each model',
      note: 'Not bundled. WASM CPU and experimental WebGPU paths require feature detection.'
    },
    {
      id: 'remote-openai-compatible',
      name: 'User-hosted OpenAI-compatible endpoint',
      status: 'disabled',
      execution: 'user-controlled server',
      capabilities: ['conversation', 'analysis', 'planning', 'research', 'vision'],
      cost: 'variable; may be paid',
      network: true,
      privacy: 'data leaves the browser to a user-configured endpoint',
      licence: 'depends on server and model',
      note: 'No frontend API key path. Requires an explicit server-side configuration.'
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
  constructor({ providers = providerCatalog(), activeProviderId = 'local-rules', networkAllowed = false, lowResource = false } = {}) {
    this.providers = new Map();
    this.activeProviderId = activeProviderId;
    this.networkAllowed = networkAllowed;
    this.lowResource = lowResource;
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
  }

  registerImplementation(providerId, implementation) {
    if (!implementation || typeof implementation.generate !== 'function') throw new Error('Provider implementation must expose generate()');
    this.providers.set(providerId, implementation);
  }

  async generate(request, { capability = 'conversation', preferredProviderId } = {}) {
    const decision = this.registry.decide(capability, { preferredProviderId });
    const implementation = this.providers.get(decision.providerId);
    if (!implementation) return { ok: false, decision, error: `No implementation loaded for ${decision.providerId}` };
    try {
      const result = await implementation.generate(request);
      return { ok: true, decision, result };
    } catch (error) {
      const fallback = this.registry.decide(capability, { preferredProviderId: 'local-rules', allowNetwork: false });
      const fallbackImplementation = this.providers.get(fallback.providerId);
      if (fallbackImplementation && fallback.providerId !== decision.providerId) {
        try {
          return { ok: true, decision: { ...decision, fallback: true, reason: 'provider-error-fallback', error: error.message }, result: await fallbackImplementation.generate(request) };
        } catch (fallbackError) {
          return { ok: false, decision, error: `${error.message}; fallback failed: ${fallbackError.message}` };
        }
      }
      return { ok: false, decision: { ...decision, error: error.message }, error: error.message };
    }
  }
}

export function createLocalRulesImplementation(engine) {
  return {
    id: 'local-rules',
    async generate(request) {
      return engine.respond(request);
    }
  };
}
