import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProviderContext, contextBudgetForModel, selectContextMemories } from '../src/core/context.js';
import { continuitySignals } from '../src/core/personality.js';
import { canTransition, RUNTIME_STATES } from '../src/core/runtime.js';
import { describeSpeechCapabilities, normalizeSpeechRate, normalizeSpeechVolume, speechCapabilityStatus } from '../src/core/voice.js';
import { VisionController, describeVisionCapabilities, validateImageInput } from '../src/core/vision.js';
import { AetherStore, createDefaultState } from '../src/core/store.js';
import { SensorController } from '../src/core/sensors.js';

class MemoryStorage {
  #data = new Map();
  getItem(key) { return this.#data.get(key) ?? null; }
  setItem(key, value) { this.#data.set(key, value); }
  removeItem(key) { this.#data.delete(key); }
}

test('context budgets account for model windows and preserve the current turn', () => {
  assert.equal(contextBudgetForModel({ contextWindow: 4096, maxCharacters: 12000, outputTokens: 512 }), 12000);
  assert.equal(contextBudgetForModel({ contextWindow: 1024, maxCharacters: 12000, outputTokens: 512 }), 2048);
  const context = buildProviderContext({
    provider: { id: 'local-rules', network: false, models: [{ id: 'rules-v1', contextWindow: 2048 }], activeModelId: 'rules-v1' },
    input: 'current question',
    conversation: [{ role: 'user', content: 'previous private turn' }],
    memories: [{ id: 'm1', content: 'private preference', source: 'user-approved', accessCount: 99 }],
    evidence: [{ id: 'e1', content: 'retrieved excerpt' }]
  });
  assert.equal(context.privateContextIncluded, true);
  assert.equal(context.messages.at(-1).content, 'current question');
  assert.equal(context.messages.filter((message) => message.role === 'system').length, 1);
  assert.ok(context.characters <= context.budget);
});

test('remote context requires separate consent and strips unrelated memory fields', () => {
  const provider = { id: 'remote-openai-compatible', network: true, models: [{ id: 'server-configured', contextWindow: 4096 }], activeModelId: 'server-configured' };
  const privateMemory = { id: 'm1', content: 'private preference', source: 'user-approved', sessionId: 'private-session', accessCount: 14, retention: 'long' };
  const excluded = buildProviderContext({ provider, networkAllowed: true, sharePrivateContext: false, input: 'hello', conversation: [{ role: 'user', content: 'old private turn' }], memories: [privateMemory], evidence: [{ id: 'e1', content: 'private evidence' }] });
  assert.equal(excluded.privateContextIncluded, false);
  assert.equal(excluded.memoryCount, 0);
  assert.equal(excluded.evidenceCount, 0);
  assert.doesNotMatch(JSON.stringify(excluded.messages), /private preference|old private turn|private evidence/);

  const included = buildProviderContext({ provider, networkAllowed: true, sharePrivateContext: true, input: 'hello', conversation: [], memories: [{ ...privateMemory, relevanceScore: 0.9 }], evidence: [] });
  assert.equal(included.privateContextIncluded, true);
  assert.match(JSON.stringify(included.messages), /private preference/);
  assert.equal(included.messages.filter((message) => message.role === 'system').length, 1);
  assert.doesNotMatch(JSON.stringify(included.messages), /private-session|accessCount|retention/);
  assert.deepEqual(selectContextMemories([privateMemory], { network: true }), [{ content: 'private preference', confidence: undefined }]);
});

test('continuity distinguishes a follow-up from a topic shift', () => {
  const messages = [{ role: 'user', content: 'I am planning a morning review' }, { role: 'assistant', content: 'We can make a short plan.' }];
  const followUp = continuitySignals(messages, 'morning review', 'What about the checklist?');
  assert.equal(followUp.followUp, true);
  assert.equal(followUp.topicShift, false);
  const shift = continuitySignals(messages, 'morning review', 'Tell me about camera permissions on iPhone');
  assert.equal(shift.topicShift, true);
  assert.equal(shift.followUp, false);
});

test('runtime exposes explicit observation, processing and unavailable states', () => {
  assert.ok(RUNTIME_STATES.includes('OBSERVING'));
  assert.ok(RUNTIME_STATES.includes('PROCESSING'));
  assert.ok(RUNTIME_STATES.includes('UNAVAILABLE'));
  assert.equal(canTransition('IDLE', 'OBSERVING'), true);
  assert.equal(canTransition('OBSERVING', 'PROCESSING'), true);
  assert.equal(canTransition('PROCESSING', 'UNAVAILABLE'), true);
  assert.equal(canTransition('UNAVAILABLE', 'THINKING'), true);
  assert.equal(canTransition('ERROR', 'THINKING'), true);
});

test('voice controls clamp rates and never label browser speech as offline', () => {
  assert.equal(normalizeSpeechRate(0.1), 0.5);
  assert.equal(normalizeSpeechRate(0.98), 0.98);
  assert.equal(normalizeSpeechRate(4), 2);
  assert.equal(normalizeSpeechRate('not-a-rate'), 0.98);
  assert.equal(normalizeSpeechVolume(-1), 0);
  assert.equal(normalizeSpeechVolume(2), 1);
  assert.equal(speechCapabilityStatus({ recognition: false, synthesis: false }), 'unavailable');
  assert.equal(describeSpeechCapabilities({ recognition: true, synthesis: true }).recognition.offline, 'unverified');
});

test('vision boundary validates images and reports capture-only without a real analyzer', async () => {
  assert.equal(validateImageInput({ type: 'image/png', size: 1024 }).valid, true);
  assert.equal(validateImageInput({ type: 'text/plain', size: 1024 }).valid, false);
  assert.equal(validateImageInput({ type: 'image/png', size: 9_000_000 }).valid, false);
  const events = [];
  const vision = new VisionController({ onEvent: (type, payload, options) => events.push({ type, payload, options }) });
  assert.equal(describeVisionCapabilities({ analyzer: null }).status, 'capture-and-stage-only');
  const staged = vision.stage({ name: 'sample.png', type: 'image/png', size: 1024 });
  assert.equal(staged.ok, true);
  const result = await vision.analyze();
  assert.equal(result.ok, false);
  assert.equal(result.status, 'unavailable');
  assert.match(result.error, /no real visual analyzer/i);
  assert.equal(events.some((event) => event.type === 'vision.analysis_completed'), false);
  assert.equal(events.at(-1).type, 'vision.analysis_unavailable');
});

test('sensor capabilities remain explicit in a non-browser runtime', () => {
  const sensors = new SensorController();
  const capabilities = sensors.getCapabilities();
  assert.equal(capabilities.speech.recognition.available, false);
  assert.equal(capabilities.speech.synthesis.available, false);
  assert.equal(capabilities.camera.available, false);
});

test('camera switching and lifecycle cleanup stay explicit at the sensor boundary', async () => {
  const originalNavigator = globalThis.navigator;
  const constraints = [];
  const tracks = [];
  const fakeNavigator = {
    mediaDevices: {
      getUserMedia: async (value) => {
        constraints.push(value);
        const track = { stop: () => { track.stopped = true; }, stopped: false };
        tracks.push(track);
        return { getVideoTracks: () => [track], getTracks: () => [track] };
      }
    }
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: fakeNavigator });
  try {
    const events = [];
    const sensors = new SensorController({ onEvent: (type, payload) => events.push({ type, payload }) });
    const video = { videoWidth: 640, videoHeight: 480, play: async () => {}, srcObject: null };
    assert.equal((await sensors.startCamera(video)).ok, true);
    assert.equal(sensors.cameraFacing, 'user');
    assert.equal((await sensors.switchCamera(video)).ok, true);
    assert.equal(sensors.cameraFacing, 'environment');
    assert.equal(constraints[1].video.facingMode, 'environment');
    sensors.pauseForHiddenPage(video);
    assert.equal(sensors.cameraActive, false);
    assert.equal(tracks.every((track) => track.stopped), true);
    assert.equal(events.some((event) => event.type === 'camera.switched'), true);
    sensors.destroy();
  } finally {
    if (originalNavigator === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNavigator });
  }
});

test('new privacy and speech settings migrate with the local state defaults', async () => {
  const defaults = createDefaultState();
  assert.equal(defaults.identity.sharePrivateContext, false);
  assert.equal(defaults.identity.speechRate, 0.98);
  assert.equal(defaults.identity.speechVolume, 1);
  const sensors = new SensorController({ speechVolume: 0.35 });
  assert.equal(sensors.speechVolume, 0.35);
  sensors.destroy();
  const store = new AetherStore(new MemoryStorage());
  await store.ready;
  assert.equal(store.state.identity.sharePrivateContext, false);
});
