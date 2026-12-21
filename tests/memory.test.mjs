import test from 'node:test';
import assert from 'node:assert/strict';
import { findMemoryConflicts, resolveMemoryConflict, searchMemories } from '../src/core/memory.js';
import { AetherStore } from '../src/core/store.js';

class MemoryStorage {
  #data = new Map();
  getItem(key) { return this.#data.get(key) ?? null; }
  setItem(key, value) { this.#data.set(key, value); }
}

const now = Date.parse('2026-12-05T00:00:00.000Z');

function record(id, content, overrides = {}) {
  return {
    id,
    content,
    type: 'semantic',
    source: 'user-approved form',
    confidence: 1,
    importance: .8,
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    accessCount: 0,
    ...overrides
  };
}

test('memory search returns weighted relevance reasons and excludes unrelated records', () => {
  const result = searchMemories([
    record('morning', 'My focus window is early morning', { importance: .9 }),
    record('evening', 'My focus window is evening', { importance: .2, updatedAt: '2026-11-01T00:00:00.000Z' }),
    record('unrelated', 'I prefer concise project updates')
  ], 'focus window', { now });
  assert.deepEqual(result.records.map((memory) => memory.id), ['morning', 'evening']);
  assert.ok(result.matches[0].score > result.matches[1].score);
  assert.ok(result.matches[0].reasons.length > 0);
});

test('memory conflict resolution surfaces competing values instead of silently overwriting', () => {
  const memories = [
    record('morning', 'My focus window is morning'),
    record('evening', 'My focus window is evening')
  ];
  const conflicts = findMemoryConflicts(memories);
  assert.equal(conflicts.length, 1);
  const resolution = resolveMemoryConflict(memories, conflicts[0]);
  assert.equal(resolution.candidates.length, 2);
  assert.equal(resolution.requiresConfirmation, true);
  assert.ok(['morning', 'evening'].includes(resolution.winner.id));
});

test('memory correction supersedes the old record and keeps retrieval current', () => {
  const store = new AetherStore(new MemoryStorage());
  const original = store.addMemory({ content: 'My focus window is morning', source: 'user-approved form' });
  const correction = store.correctMemory(original.id, 'My focus window is evening');
  assert.equal(correction.previous.status, 'superseded');
  assert.equal(correction.replacement.correctionOf, original.id);
  assert.equal(store.searchMemories('focus window').records.length, 1);
  assert.equal(store.searchMemories('focus window').records[0].content, 'My focus window is evening');
});

test('duplicate memory writes return one authoritative record with a deduplication signal', () => {
  const store = new AetherStore(new MemoryStorage());
  const first = store.addMemory({ content: 'I prefer concise project updates', source: 'user-approved form' });
  const duplicate = store.addMemory({ content: 'I prefer concise project updates.', source: 'user-approved form' });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.duplicateOf, first.id);
  assert.equal(store.state.memories.length, 1);
});

test('project-scoped memories do not leak across project searches', () => {
  const store = new AetherStore(new MemoryStorage());
  const a = store.addMemory({ content: 'AETHER uses a local-first provider', type: 'project', projectId: 'aether', source: 'user-approved form' });
  store.addMemory({ content: 'Other project uses a different provider', type: 'project', projectId: 'other', source: 'user-approved form' });
  const sameTextOtherScope = store.addMemory({ content: 'AETHER uses a local-first provider', type: 'project', projectId: 'other', source: 'user-approved form' });
  assert.equal(a.projectId, 'aether');
  assert.equal(sameTextOtherScope.duplicate, undefined);
  const result = store.searchMemories('provider');
  assert.deepEqual(result.records.map((memory) => memory.projectId), ['aether']);
});

test('expired retention records are not returned', () => {
  const result = searchMemories([
    record('old-episode', 'My old project decision', { type: 'episodic', updatedAt: '2025-01-01T00:00:00.000Z' }),
    record('current', 'My current project decision')
  ], 'project decision', { now });
  assert.deepEqual(result.records.map((memory) => memory.id), ['current']);
});
