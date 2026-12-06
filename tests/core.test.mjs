import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalDialogueEngine, detectIntent, retrieveMemories } from '../src/core/engine.js';
import { AetherStore, createDefaultState, STORAGE_KEY } from '../src/core/store.js';
import { canTransition, transitionRuntimeState } from '../src/core/runtime.js';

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
  assert.equal(detectIntent('Plan a local checklist. Do not delete anything outside this browser.'), 'agency.plan');
  assert.equal(detectIntent('forget that preference'), 'memory.delete');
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
  assert.equal(event.event_name, 'dialogue.user_turn');
  assert.equal(event.correlation_id, store.state.session.id);
  assert.equal(event.environment, 'node');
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
  const snapshot = restored.exportSnapshot();
  assert.equal(snapshot.app, 'AETHER local runtime');
  assert.equal(snapshot.format, 'aether-backup');
  assert.equal(typeof snapshot.exportedAt, 'string');
  assert.equal(typeof snapshot.checksum, 'string');
});

test('conversation retention is opt-in while explicit export still includes the current session', () => {
  const storage = new MemoryStorage();
  const store = new AetherStore(storage);
  store.addMessage('user', 'private turn', { source: 'user' });
  const restoredWithoutRetention = new AetherStore(storage);
  assert.equal(restoredWithoutRetention.state.messages.some((message) => message.content === 'private turn'), false);
  store.update((state) => { state.identity.saveConversation = true; }, 'privacy.conversation_retention_enabled');
  store.addMessage('user', 'retained turn', { source: 'user' });
  const restoredWithRetention = new AetherStore(storage);
  assert.equal(restoredWithRetention.state.messages.some((message) => message.content === 'retained turn'), true);
  assert.equal(store.exportSnapshot().messages.some((message) => message.content === 'private turn'), true);
});

test('runtime state machine allows interruption and blocks unknown states', () => {
  assert.equal(canTransition('SPEAKING', 'INTERRUPTED'), true);
  assert.equal(canTransition('INTERRUPTED', 'THINKING'), true);
  assert.equal(transitionRuntimeState('IDLE', 'THINKING').ok, true);
  assert.equal(transitionRuntimeState('IDLE', 'NOT_A_STATE').ok, false);
});

test('agency plans are held at an approval boundary', () => {
  const store = new AetherStore(new MemoryStorage());
  const task = store.createTask('Plan a local review', ['Clarify outcome', 'Review result'], 'plan_1', null, { goal: 'prepare a local review', constraints: ['no network'], planVersion: 'v1', approvals: [{ status: 'requested' }] });
  assert.equal(task.status, 'awaiting-approval');
  assert.equal(task.steps.length, 2);
  assert.equal(task.goal, 'prepare a local review');
  assert.deepEqual(task.constraints, ['no network']);
  assert.equal(task.planVersion, 'v1');
  assert.equal(task.approvals[0].status, 'requested');
  store.updateTask(task.id, { status: 'approved' });
  assert.equal(store.state.tasks[0].status, 'approved');
});

test('active task checkpoints reconcile safely after a runtime restart', () => {
  const store = new AetherStore(new MemoryStorage());
  const task = store.createTask('Resume a local review', [{ id: 'step_1', title: 'Inspect inputs', dependencies: [] }]);
  store.updateTask(task.id, { status: 'running' });
  store.checkpointTask(task.id, { runId: 'run_1', currentStepId: 'step_1' });
  const reconciled = store.reconcileTask(task.id, { reason: 'runtime restarted during local preparation' });
  assert.equal(reconciled.status, 'needs-recovery');
  assert.equal(reconciled.failure, 'runtime restarted during local preparation');
  assert.equal(reconciled.recoveryReason, 'runtime restarted during local preparation');
  assert.equal(reconciled.checkpoint.runId, 'run_1');
  assert.equal(reconciled.checkpoint.currentStepId, 'step_1');
});
