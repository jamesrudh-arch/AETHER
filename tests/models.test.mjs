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

test('provider config redacts secrets before diagnostics/export', () => {
  const safe = redactConfig({ apiKey: 'secret', nested: { token: 'hidden' }, endpoint: 'https://example.test' });
  assert.equal(safe.apiKey, '[redacted]');
  assert.equal(safe.nested.token, '[redacted]');
  assert.equal(safe.endpoint, 'https://example.test');
});
