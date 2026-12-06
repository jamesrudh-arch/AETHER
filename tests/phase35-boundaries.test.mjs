import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProviderContext } from '../src/core/context.js';
import { ModelOrchestrator, ModelRegistry } from '../src/core/models.js';
import { createWebLLMImplementation } from '../src/core/providers/webllm.js';
import { createModelLease } from '../src/core/model-lease.js';
import { RuntimeCoordinator } from '../src/core/coordinator.js';
import { BrowserVoiceController } from '../src/core/voice.js';
import { VisionController, describeVisionCapabilities } from '../src/core/vision.js';
import { AetherStore, createDefaultState } from '../src/core/store.js';
import { LocalStoragePersistence, getStorageEstimate } from '../src/core/persistence.js';

function testRegistry() {
  return new ModelRegistry({
    providers: [
      { id: 'local-rules', name: 'Local', status: 'enabled', execution: 'test', capabilities: ['conversation'], network: false, models: [{ id: 'rules-v1' }] },
      { id: 'test-model', name: 'Test model', status: 'optional', execution: 'test', capabilities: ['conversation'], network: false, requiresLoad: true, models: [{ id: 'test-v1' }] }
    ],
    activeProviderId: 'test-model'
  });
}

class SharedStorage {
  #data = new Map();
  getItem(key) { return this.#data.get(key) ?? null; }
  setItem(key, value) { this.#data.set(key, value); }
  removeItem(key) { this.#data.delete(key); }
}

class QuotaStorage extends SharedStorage {
  setItem() { throw Object.assign(new Error('storage quota exceeded'), { name: 'QuotaExceededError' }); }
}

class ChannelPair {
  constructor() { this.peers = new Set(); }
  make() {
    const listeners = new Set();
    const channel = {
      onmessage: null,
      addEventListener(type, listener) { if (type === 'message') listeners.add(listener); },
      removeEventListener(type, listener) { if (type === 'message') listeners.delete(listener); },
      postMessage: (data) => {
        for (const peer of this.peers) {
          if (peer === channel) continue;
          queueMicrotask(() => {
            peer.onmessage?.({ data });
            for (const listener of peer.listeners) listener({ data });
          });
        }
      },
      close: () => this.peers.delete(channel),
      listeners
    };
    this.peers.add(channel);
    return channel;
  }
}

test('controlled model initialization failure has provenance, does not activate, and recovers on retry', async () => {
  const registry = testRegistry();
  const orchestrator = new ModelOrchestrator({ registry });
  orchestrator.registerImplementation('local-rules', { generate: async () => ({ text: 'local' }) });
  let attempts = 0;
  orchestrator.registerImplementation('test-model', {
    load: async ({ modelId }) => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error('WebGPU device lost during initialization'), { category: 'webgpu', phase: 'initialization' });
      return { modelId, resources: { test: true } };
    },
    generate: async (_request, { requestId }) => ({ text: 'genuine retry output', providerId: 'test-model', modelId: 'test-v1', executionMode: 'test-runtime', genuine: true, fallback: false, requestId })
  });

  const failed = await orchestrator.loadProvider('test-model', 'test-v1');
  assert.equal(failed.ok, false);
  assert.equal(failed.failureCategory, 'webgpu');
  assert.equal(failed.failurePhase, 'initialization');
  assert.equal(failed.runtime.status, 'failed');
  assert.equal(failed.runtime.lastFailure.retryable, true);
  assert.equal(orchestrator.getProviderState('test-model').status, 'failed');

  const recovered = await orchestrator.loadProvider('test-model', 'test-v1');
  assert.equal(recovered.ok, true);
  assert.equal(recovered.runtime.status, 'loaded');
  assert.equal(recovered.runtime.lastFailure, null);
  const generated = await orchestrator.generate('retry', { preferredProviderId: 'test-model', requestId: 'retry-after-load-failure' });
  assert.equal(generated.genuine, true);
  assert.equal(generated.fallback, false);
  assert.equal(generated.result.providerId, 'test-model');
  assert.equal(attempts, 2);
});

test('WebLLM probe failure and recovery preserve real failure origin without a fallback claim', async () => {
  const modelId = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
  let gpuReady = false;
  class FakeEngine {
    constructor() { this.chat = { completions: { create: async () => ({ choices: [{ message: { content: 'real-shaped response' } }] }) } }; }
    async reload() {}
    async unload() {}
  }
  const provider = createWebLLMImplementation({
    environment: {
      browser: true,
      navigator: { gpu: { requestAdapter: async () => gpuReady ? { requestDevice: async () => ({ destroy() {} }) } : null } }
    },
    loadModule: async () => ({ prebuiltAppConfig: { model_list: [{ model_id: modelId, model: 'model', model_lib: 'library' }] }, MLCEngine: FakeEngine })
  });

  await assert.rejects(() => provider.load({ modelId }), /adapter could not be requested/);
  assert.equal(provider.health().ready, false);
  assert.equal(provider.health().lastFailure.category, 'webgpu');
  assert.equal(provider.health().lastFailure.phase, 'webgpu-probe');
  gpuReady = true;
  const recovered = await provider.load({ modelId });
  assert.equal(recovered.modelId, modelId);
  assert.equal(provider.health().ready, true);
  await provider.dispose();
});

test('interrupted model artifact initialization remains failed until a genuine retry completes', async () => {
  const modelId = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
  let attempt = 0;
  const progress = [];
  class DownloadEngine {
    constructor({ initProgressCallback }) { this.initProgressCallback = initProgressCallback; this.chat = { completions: { create: async () => ({ choices: [{ message: { content: 'retry output' } }] }) } }; }
    async reload() {
      attempt += 1;
      this.initProgressCallback({ progress: 0.42, text: 'downloading model artifacts' });
      if (attempt === 1) throw Object.assign(new Error('network connection interrupted while downloading model artifacts'), { category: 'download', phase: 'download' });
    }
    async unload() {}
  }
  const provider = createWebLLMImplementation({
    environment: { browser: true, navigator: { gpu: { requestAdapter: async () => ({ requestDevice: async () => ({ destroy() {} }) }) } } },
    loadModule: async () => ({ prebuiltAppConfig: { model_list: [{ model_id: modelId, model: 'model', model_lib: 'library' }] }, MLCEngine: DownloadEngine })
  });
  await assert.rejects(() => provider.load({ modelId, onProgress: (report) => progress.push(report) }), /interrupted/);
  assert.equal(progress.some((report) => report.progress === 0.42), true);
  assert.equal(provider.health().lastFailure.category, 'download');
  assert.equal(provider.health().lastFailure.retryable, true);
  assert.equal((await provider.load({ modelId })).modelId, modelId);
  await provider.dispose();
});

test('model lease records contention and releases for retry', async () => {
  const storage = new SharedStorage();
  const first = createModelLease({ modelId: 'model-a', storage, ownerId: 'tab-a' });
  const second = createModelLease({ modelId: 'model-a', storage, ownerId: 'tab-b' });
  assert.equal((await first.acquire()).ok, true);
  const blocked = await second.acquire();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.category, 'contention');
  await first.release();
  assert.equal((await second.acquire()).ok, true);
  await second.release();
});

test('long bounded context growth keeps the current turn and explicit truncation provenance', () => {
  const conversation = [];
  for (let index = 0; index < 80; index += 1) {
    conversation.push({ role: 'user', content: `User turn ${index}: ${'context '.repeat(30)}` });
    conversation.push({ role: 'assistant', content: `Assistant turn ${index}: ${'answer '.repeat(30)}` });
    const context = buildProviderContext({
      provider: { id: 'test-model', network: false, activeModelId: 'test-v1', models: [{ id: 'test-v1', contextWindow: 4096 }] },
      input: `follow up ${index}`,
      conversation,
      maxCharacters: 12_000,
      outputTokens: 512
    });
    assert.equal(context.messages.at(-1).content, `follow up ${index}`);
    assert.ok(context.characters <= context.budget);
    if (index > 8) assert.equal(context.summaryIncluded, true);
  }
});

test('cross-tab committed snapshots merge durable collections while preserving each runtime session', async () => {
  const channels = new ChannelPair();
  const shared = new SharedStorage();
  let first;
  let second;
  const firstCoordinator = new RuntimeCoordinator({ channel: channels.make(), tabId: 'tab-a', onMessage: (message) => first.handleCoordinatorMessage(message) });
  const secondCoordinator = new RuntimeCoordinator({ channel: channels.make(), tabId: 'tab-b', onMessage: (message) => second.handleCoordinatorMessage(message) });
  first = new AetherStore(shared, { coordinator: firstCoordinator, tabId: 'tab-a' });
  second = new AetherStore(shared, { coordinator: secondCoordinator, tabId: 'tab-b' });
  await Promise.all([first.ready, second.ready]);
  const firstSession = first.state.session.id;
  const secondSession = second.state.session.id;
  first.addMemory({ content: 'first tab approved fact', source: 'user-approved form' });
  await first.flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(second.state.memories.some((memory) => memory.content === 'first tab approved fact'), true);
  assert.equal(second.state.session.id, secondSession);
  second.addMemory({ content: 'second tab approved fact', source: 'user-approved form' });
  await second.flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(first.state.memories.some((memory) => memory.content === 'second tab approved fact'), true);
  assert.equal(first.state.session.id, firstSession);
  assert.equal(first.state.diagnostics.crossTabStatus, 'synchronized');
  first.destroy();
  second.destroy();
});

test('storage estimates preserve usage, quota and persistence signals without inventing browser support', async () => {
  const estimate = await getStorageEstimate({ estimate: async () => ({ usage: 1024, quota: 8192 }), persisted: async () => true });
  assert.deepEqual(estimate, { available: true, usageBytes: 1024, quotaBytes: 8192, persisted: true });
  const unavailable = await getStorageEstimate({});
  assert.equal(unavailable.available, false);
});

test('quota/private-mode storage failures stay explicit instead of being presented as durable success', async () => {
  const persistence = new LocalStoragePersistence(new QuotaStorage());
  const result = await persistence.save(createDefaultState());
  assert.equal(result.status, 'fallback');
  assert.equal(result.failureCategory, 'quota');
  const store = new AetherStore(new QuotaStorage());
  await store.ready;
  store.addMemory({ content: 'live memory despite quota failure', source: 'user-approved form' });
  await store.flush();
  assert.equal(store.state.memories.length, 1);
  assert.equal(store.storageHealth().stateStatus, 'fallback');
  assert.equal(store.state.diagnostics.storageFailureCategory, 'quota');
  store.destroy();
});

test('voice and visual boundaries require browser evidence and never turn text-only output into image understanding', async () => {
  const originalWindow = globalThis.window;
  class FakeRecognition {
    start() { this.onstart?.(); }
    stop() { this.onend?.(); }
    emitResult(text) { this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] }); }
    emitError(error) { this.onerror?.({ error }); }
  }
  class FakeUtterance {
    constructor(text) { this.text = text; }
  }
  const speechSynthesis = {
    getVoices: () => [],
    addEventListener() {},
    removeEventListener() {},
    speak(utterance) { this.utterance = utterance; utterance.onstart?.(); },
    cancel() { this.utterance?.onend?.(); this.utterance = null; }
  };
  globalThis.window = { SpeechRecognition: FakeRecognition, speechSynthesis, SpeechSynthesisUtterance: FakeUtterance };
  try {
    const events = [];
    const transcripts = [];
    const voice = new BrowserVoiceController({ onEvent: (type, payload, options) => events.push({ type, payload, options }), onTranscript: (text) => transcripts.push(text) });
    assert.equal(voice.startListening().ok, true);
    voice.recognition.emitResult('hello from microphone');
    voice.stopListening();
    assert.equal(voice.setMuted(true, 'test'), true);
    assert.equal(voice.startListening().ok, false);
    assert.equal(voice.startListening().reason, 'muted');
    assert.equal(voice.setMuted(false, 'test'), false);
    assert.equal(voice.startListening().ok, true);
    voice.stopListening();
    assert.deepEqual(transcripts, ['hello from microphone']);
    assert.equal(voice.microphonePermission, 'granted-for-session');
    assert.equal(voice.setSpeechVolume(0.4), 0.4);
    assert.equal(voice.speak('spoken response'), true);
    assert.equal(speechSynthesis.utterance.volume, 0.4);
    assert.equal(voice.cancelSpeech('test-interruption'), true);
    voice.recognition.emitError('not-allowed');
    assert.equal(voice.microphonePermission, 'denied');
    assert.equal(events.some((event) => event.type === 'transcript.final'), true);
    assert.equal(events.some((event) => event.type === 'dialogue.speech_cancelled'), true);
    voice.destroy();

    const textOnlyAnalyzer = { analyze: async () => ({ text: 'caption' }) };
    assert.equal(describeVisionCapabilities({ analyzer: textOnlyAnalyzer }).analyzer, false);
    const vision = new VisionController({ analyzer: textOnlyAnalyzer });
    assert.equal(vision.stage({ type: 'image/png', size: 1024 }).ok, true);
    const blocked = await vision.analyze();
    assert.equal(blocked.status, 'unavailable');
    assert.equal(blocked.visualUnderstanding, false);

    const visualAnalyzer = {
      modality: 'vision',
      analyze: async () => ({ text: 'a verified visual observation', visualUnderstanding: true, inputModality: 'image', genuine: true, fallback: false })
    };
    const verifiedVision = new VisionController({ analyzer: visualAnalyzer });
    verifiedVision.stage({ type: 'image/png', size: 1024 });
    const observed = await verifiedVision.analyze();
    assert.equal(observed.ok, true);
    assert.equal(observed.visualUnderstanding, true);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
