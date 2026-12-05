import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalDialogueEngine, detectIntent, retrieveMemories } from '../src/core/engine.js';
import { AetherStore, createDefaultState, STORAGE_KEY } from '../src/core/store.js';

class MemoryStorage {
  #data = new Map();
  getItem(key) { return this.#data.get(key) ?? null; }
  setItem(key, value) { this.#data.set(key, value); }
  removeItem(key) { this.#data.delete(key); }
}

test('intent detection keeps explicit memory commands distinct', () => {
  assert.equal(detectIntent('remember that I prefer short updates'), 'memory.write');
  assert.equal(detectIntent('what do you remember about me?'), 'memory.read');
  assert.equal(detectIntent('plan a morning review'), 'agency.plan');
  assert.equal(detectIntent('hello there'), 'social.greeting');
});

test('local dialogue engine writes and retrieves user-approved memory', () => {
  const state = createDefaultState();
  const engine = new LocalDialogueEngine({ getState: () => state });
  const write = engine.respond('remember that I prefer concise summaries');
  assert.equal(write.intent, 'memory.write');
  assert.equal(write.memory.content, 'I prefer concise summaries');
  state.memories.push({ id: 'mem_1', content: write.memory.content, type: 'semantic', source: 'user-approved command', confidence: 1, status: 'active', updatedAt: new Date().toISOString() });
  const result = engine.respond('What do you know about concise summaries?');
  assert.equal(result.intent, 'conversation.general');
  assert.equal(result.memories[0].id, 'mem_1');
  assert.match(result.text, /concise summaries/);
});

test('memory retrieval scores overlapping records and ignores deleted records', () => {
  const memories = [
    { id: 'one', content: 'I work best in the early morning', status: 'active', updatedAt: '2026-12-01T00:00:00.000Z' },
    { id: 'two', content: 'The old morning preference', status: 'deleted', updatedAt: '2026-12-02T00:00:00.000Z' },
    { id: 'three', content: 'I like concise project updates', status: 'active', updatedAt: '2026-12-03T00:00:00.000Z' }
  ];
  const result = retrieveMemories(memories, 'morning preference');
  assert.deepEqual(result.map((memory) => memory.id), ['one']);
});

test('store persists typed event envelopes and supports memory lifecycle', () => {
  const storage = new MemoryStorage();
  const store = new AetherStore(storage);
  const event = store.addEvent('dialogue.user_turn', { text: 'hello' }, { source: 'test', confidence: .9 });
  assert.equal(event.type, 'dialogue.user_turn');
  assert.equal(event.source, 'test');
  assert.equal(event.session_id, store.state.session.id);
  assert.equal(event.confidence, .9);
  const memory = store.addMemory({ content: 'Test fact', source: 'user-approved form' });
  assert.equal(store.state.memories.length, 1);
  store.updateMemory(memory.id, { content: 'Corrected test fact' });
  assert.equal(store.state.memories[0].content, 'Corrected test fact');
  assert.equal(store.deleteMemory(memory.id), true);
  assert.equal(store.state.memories.length, 0);
  const restored = new AetherStore(storage);
  assert.equal(restored.state.events.length, 1);
  assert.equal(storage.getItem(STORAGE_KEY) !== null, true);
});
