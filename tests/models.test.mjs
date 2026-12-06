import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelOrchestrator, ModelRegistry, providerCatalog, redactConfig } from '../src/core/models.js';

test('model registry defaults to the local provider under offline policy', () => {
  const registry = new ModelRegistry({ networkAllowed: false });
  const decision = registry.decide('conversation');
  assert.equal(decision.providerId, 'local-rules');
  assert.equal(decision.provider.network, false);
  assert.equal(registry.setActive('remote-openai-compatible').ok, false);
});

test('model registry selects an explicitly registered optional provider', () => {
  const registry = new ModelRegistry({ providers: providerCatalog().filter((provider) => provider.id === 'local-rules') });
  registry.register({ id: 'test-analysis', name: 'Test analysis provider', status: 'available', execution: 'test', capabilities: ['analysis'], cost: 'free', network: false });
  const decision = registry.decide('analysis', { preferredProviderId: 'test-analysis' });
  assert.equal(decision.providerId, 'test-analysis');
});

test('orchestrator falls back when a selected provider fails', async () => {
  const registry = new ModelRegistry({ providers: [
    ...providerCatalog().filter((provider) => provider.id === 'local-rules'),
    { id: 'failing', name: 'Failing provider', status: 'available', execution: 'test', capabilities: ['conversation'], cost: 'free', network: false }
  ] });
  const orchestrator = new ModelOrchestrator({ registry });
  orchestrator.registerImplementation('failing', { generate: async () => { throw new Error('provider offline'); } });
  orchestrator.registerImplementation('local-rules', { generate: async (request) => ({ text: `fallback:${request}` }) });
  const result = await orchestrator.generate('hello', { preferredProviderId: 'failing' });
  assert.equal(result.ok, true);
  assert.equal(result.decision.reason, 'provider-error-fallback');
  assert.equal(result.result.text, 'fallback:hello');
});

test('orchestrator preserves genuine provider provenance and blocks duplicate request IDs', async () => {
  const selected = new ModelRegistry({ providers: [
    ...providerCatalog().filter((provider) => provider.id === 'local-rules'),
    { id: 'genuine-test', name: 'Genuine test provider', status: 'available', execution: 'test', capabilities: ['conversation'], network: false, requiresLoad: true, models: [{ id: 'genuine-v1' }] }
  ] });
  const orchestrator = new ModelOrchestrator({ registry: selected });
  orchestrator.registerImplementation('local-rules', { generate: async () => ({ text: 'fallback' }) });
  let release;
  orchestrator.registerImplementation('genuine-test', {
    load: async ({ modelId }) => ({ modelId }),
    generate: async (_request, { requestId }) => new Promise((resolve) => { release = () => resolve({ text: 'provider output', providerId: 'genuine-test', modelId: 'genuine-v1', executionMode: 'test-runtime', genuine: true, requestId }); })
  });
  await orchestrator.loadProvider('genuine-test', 'genuine-v1');
  const first = orchestrator.generate({ messages: [{ role: 'user', content: 'hello' }] }, { preferredProviderId: 'genuine-test', requestId: 'same-request' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const duplicate = await orchestrator.generate({ messages: [{ role: 'user', content: 'hello again' }] }, { preferredProviderId: 'genuine-test', requestId: 'same-request' });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.duplicate, true);
  release();
  const result = await first;
  assert.equal(result.genuine, true);
  assert.equal(result.result.provenance.providerId, 'genuine-test');
  assert.equal(result.result.provenance.modelId, 'genuine-v1');
  assert.equal(orchestrator.getProviderState('genuine-test').lastProvenance.genuine, true);
});

test('unloading a loaded provider disposes it and returns it to the catalog', async () => {
  const registry = new ModelRegistry({ providers: [
    ...providerCatalog().filter((provider) => provider.id === 'local-rules'),
    { id: 'unload-test', name: 'Unload test provider', status: 'available', execution: 'test', capabilities: ['conversation'], network: false, requiresLoad: true, models: [{ id: 'unload-v1' }] }
  ] });
  const orchestrator = new ModelOrchestrator({ registry });
  let disposed = false;
  orchestrator.registerImplementation('unload-test', {
    load: async ({ modelId }) => ({ modelId }),
    generate: async () => ({ text: 'loaded', providerId: 'unload-test', modelId: 'unload-v1', genuine: true }),
    dispose: async () => { disposed = true; }
  });
  assert.equal((await orchestrator.loadProvider('unload-test', 'unload-v1')).ok, true);
  const result = await orchestrator.unloadProvider('unload-test');
  assert.equal(result.ok, true);
  assert.equal(disposed, true);
  assert.equal(result.runtime.status, 'catalogued');
  assert.equal(orchestrator.checkHealth('unload-test').ok, true);
  assert.equal((await orchestrator.loadProvider('unload-test', 'unload-v1')).ok, true);
});

test('unload aborts active generation before disposing a provider', async () => {
  const selected = new ModelRegistry({ providers: [
    ...providerCatalog().filter((provider) => provider.id === 'local-rules'),
    { id: 'active-unload-test', name: 'Active unload test provider', status: 'available', execution: 'test', capabilities: ['conversation'], network: false, requiresLoad: true, models: [{ id: 'active-v1' }] }
  ] });
  const orchestrator = new ModelOrchestrator({ registry: selected });
  let interrupted = false;
  let disposed = false;
  orchestrator.registerImplementation('active-unload-test', {
    load: async ({ modelId }) => ({ modelId }),
    generate: async (_request, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => { interrupted = true; reject(Object.assign(new Error('cancelled'), { name: 'AbortError' })); }, { once: true });
    }),
    cancel: async () => undefined,
    dispose: async () => { disposed = true; }
  });
  await orchestrator.loadProvider('active-unload-test', 'active-v1');
  const pending = orchestrator.generate('wait', { preferredProviderId: 'active-unload-test', requestId: 'active-unload' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const unloaded = await orchestrator.unloadProvider('active-unload-test');
  const cancelled = await pending;
  assert.equal(unloaded.ok, true);
  assert.equal(cancelled.cancelled, true);
  assert.equal(interrupted, true);
  assert.equal(disposed, true);
});

test('provider config redacts secrets before diagnostics/export', () => {
  const safe = redactConfig({ apiKey: 'secret', nested: { token: 'hidden' }, endpoint: 'https://example.test' });
  assert.equal(safe.apiKey, '[redacted]');
  assert.equal(safe.nested.token, '[redacted]');
  assert.equal(safe.endpoint, 'https://example.test');
});
