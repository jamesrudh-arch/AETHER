import test from 'node:test';
import assert from 'node:assert/strict';
import { indexedDB } from 'fake-indexeddb';
import { AetherStore, createDefaultState } from '../src/core/store.js';
import { checksum, DATABASE_NAME, IndexedDBPersistence, LocalStoragePersistence, MemoryPersistence, createSnapshotEnvelope, validateSnapshotEnvelope } from '../src/core/persistence.js';

class MemoryStorage {
  #data = new Map();
  getItem(key) { return this.#data.get(key) ?? null; }
  setItem(key, value) { this.#data.set(key, value); }
  removeItem(key) { this.#data.delete(key); }
}

function persistence(name, fallback = { loadSync: () => null, load: async () => ({ state: null, backend: 'memory', status: 'empty', integrity: 'memory-only' }), save: async () => ({ backend: 'memory', status: 'fallback', integrity: 'memory-only' }), clear: async () => ({ backend: 'memory', status: 'cleared', integrity: 'memory-only' }) }) {
  return new IndexedDBPersistence({ indexedDB, dbName: `${DATABASE_NAME}-${name}`, fallback });
}

test('corrupt legacy localStorage is surfaced and recovered instead of silently trusted', async () => {
  const storage = new MemoryStorage();
  storage.setItem('aether-local-runtime-v1', '{not-json');
  const store = new AetherStore(storage);
  const result = await store.ready;
  assert.equal(result.degraded, true);
  assert.equal(store.state.diagnostics.storageStatus, 'recovered');
  assert.match(store.state.diagnostics.storageRecovery, /Unexpected token|JSON/);
});

test('legacy localStorage state migrates into a verified IndexedDB snapshot', async () => {
  const legacyStorage = new MemoryStorage();
  const legacyState = createDefaultState();
  legacyState.memories.push({ content: 'Legacy migration fact', source: 'user-approved form', type: 'semantic', confidence: 1, status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  legacyStorage.setItem('aether-local-runtime-v1', JSON.stringify(legacyState));
  const name = `migration-${Date.now()}`;
  const migrated = new AetherStore(undefined, { persistence: persistence(name, {
    loadSync: () => JSON.parse(legacyStorage.getItem('aether-local-runtime-v1')),
    load: async () => ({ state: JSON.parse(legacyStorage.getItem('aether-local-runtime-v1')), backend: 'localstorage', status: 'loaded', integrity: 'legacy-unverified' }),
    save: async () => ({ backend: 'localstorage', status: 'saved', integrity: 'legacy-unverified' }),
    clear: async () => ({ backend: 'localstorage', status: 'cleared', integrity: 'legacy-unverified' })
  }) });
  const result = await migrated.ready;
  assert.equal(result.integrity, 'legacy-unverified');
  assert.equal(migrated.state.memories[0].content, 'Legacy migration fact');
  const restored = new AetherStore(undefined, { persistence: persistence(name) });
  const restoredResult = await restored.ready;
  assert.equal(migrated.storageHealth().stateBackend, 'indexeddb');
  assert.equal(migrated.state.diagnostics.storageIntegrity, 'verified');
  assert.equal(restoredResult.integrity, 'verified');
  assert.equal(restored.state.memories[0].content, 'Legacy migration fact');
});

test('unavailable IndexedDB degrades to an explicit memory-only backend without losing the live state', async () => {
  const fallback = new MemoryPersistence();
  const unavailable = new IndexedDBPersistence({ indexedDB: { open: () => { throw new Error('blocked by test'); } }, fallback, dbName: `unavailable-${Date.now()}` });
  const store = new AetherStore(undefined, { persistence: unavailable });
  const hydration = await store.ready;
  assert.equal(hydration.degraded, true);
  store.addMemory({ content: 'Memory fallback remains usable', source: 'user-approved form' });
  await store.flush();
  assert.equal(store.state.memories.length, 1);
  assert.equal(store.storageHealth().stateBackend, 'memory-fallback');
  assert.equal(store.storageHealth().integrity, 'memory-only');
});

test('IndexedDB envelope detects corruption before hydration', async () => {
  const name = `corrupt-${Date.now()}`;
  const firstPersistence = persistence(name);
  const first = new AetherStore(undefined, { persistence: firstPersistence });
  await first.ready;
  first.update((state) => { state.identity.saveConversation = true; }, 'test.enable-retention');
  first.addMemory({ content: 'IndexedDB integrity fact', source: 'user-approved form' });
  await first.flush();
  const database = await firstPersistence.open();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction('snapshots', 'readwrite');
    const request = transaction.objectStore('snapshots').get('current');
    request.onsuccess = () => {
      const envelope = request.result;
      envelope.state.memories[0].content = 'tampered';
      transaction.objectStore('snapshots').put(envelope);
    };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  const restored = new AetherStore(undefined, { persistence: persistence(name) });
  const hydration = await restored.ready;
  assert.equal(hydration.degraded, true);
  assert.equal(restored.state.diagnostics.storageStatus, 'recovered');
  assert.match(restored.state.diagnostics.storageRecovery, /checksum mismatch/);
  assert.equal(restored.state.memories.length, 0);
});

test('a previous committed snapshot recovers a corrupt current record and the next write repairs it', async () => {
  const name = `previous-recovery-${Date.now()}`;
  const firstPersistence = persistence(name);
  const first = new AetherStore(undefined, { persistence: firstPersistence });
  await first.ready;
  first.update((state) => { state.identity.saveConversation = true; }, 'test.enable-retention');
  first.addMemory({ content: 'recoverable durable fact', source: 'user-approved form' });
  await first.flush();

  const database = await firstPersistence.open();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction('snapshots', 'readwrite');
    const request = transaction.objectStore('snapshots').get('current');
    request.onsuccess = () => {
      const envelope = request.result;
      envelope.state.identity.userName = 'tampered';
      transaction.objectStore('snapshots').put(envelope);
    };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });

  const recovered = new AetherStore(undefined, { persistence: persistence(name) });
  const hydration = await recovered.ready;
  assert.equal(hydration.status, 'recovered');
  assert.equal(recovered.state.memories.length, 0);
  assert.equal(recovered.state.identity.userName, 'there');

  recovered.addMemory({ content: 'repaired durable fact', source: 'user-approved form' });
  await recovered.flush();
  const repaired = new AetherStore(undefined, { persistence: persistence(name) });
  const repairedHydration = await repaired.ready;
  assert.equal(repairedHydration.status, 'loaded');
  assert.equal(repaired.state.memories[0].content, 'repaired durable fact');
  first.destroy();
  recovered.destroy();
  repaired.destroy();
});

test('a write made before asynchronous hydration is merged with the persisted snapshot', async () => {
  const name = `race-${Date.now()}`;
  const first = new AetherStore(undefined, { persistence: persistence(name) });
  await first.ready;
  first.addMemory({ content: 'Persisted before second hydration', source: 'user-approved form' });
  await first.flush();

  const second = new AetherStore(undefined, { persistence: persistence(name) });
  const pending = second.addMemory({ content: 'Written before hydration completed', source: 'user-approved form' });
  assert.equal(pending.content, 'Written before hydration completed');
  await second.ready;
  assert.deepEqual(new Set(second.state.memories.map((memory) => memory.content)), new Set(['Persisted before second hydration', 'Written before hydration completed']));
});

test('concurrent IndexedDB writers merge durable records while preserving runtime sessions', async () => {
  const name = `concurrent-tabs-${Date.now()}`;
  const first = new AetherStore(undefined, { persistence: persistence(name) });
  const second = new AetherStore(undefined, { persistence: persistence(name) });
  await Promise.all([first.ready, second.ready]);
  const firstSession = first.state.session.id;
  const secondSession = second.state.session.id;
  assert.notEqual(firstSession, secondSession);

  first.addMemory({ content: 'first concurrent durable memory', source: 'user-approved form' });
  second.addMemory({ content: 'second concurrent durable memory', source: 'user-approved form' });
  await Promise.all([first.flush(), second.flush()]);

  const restored = new AetherStore(undefined, { persistence: persistence(name) });
  await restored.ready;
  assert.deepEqual(
    new Set(restored.state.memories.map((memory) => memory.content)),
    new Set(['first concurrent durable memory', 'second concurrent durable memory'])
  );
  assert.equal(first.state.session.id, firstSession);
  assert.equal(second.state.session.id, secondSession);
  first.destroy();
  second.destroy();
  restored.destroy();
});

test('conversation retention and approved memory survive a new store instance', async () => {
  const name = `restart-${Date.now()}`;
  const first = new AetherStore(undefined, { persistence: persistence(name) });
  await first.ready;
  first.update((state) => { state.identity.saveConversation = true; }, 'test.enable-retention');
  first.addMessage('user', 'Persistent conversation turn', { source: 'user' });
  first.addMemory({ content: 'Persistent approved preference', source: 'user-approved form', evidenceClass: 'user-approved-fact' });
  await first.flush();

  const second = new AetherStore(undefined, { persistence: persistence(name) });
  const result = await second.ready;
  assert.equal(result.integrity, 'verified');
  assert.equal(second.state.messages.some((message) => message.content === 'Persistent conversation turn'), true);
  assert.equal(second.state.memories[0].content, 'Persistent approved preference');
  assert.equal(second.state.memories[0].evidenceClass, 'user-approved-fact');
  assert.equal(second.storageHealth().backend, 'indexeddb');
});

test('backup import validates integrity and required collections before restoring data', async () => {
  const store = new AetherStore(new Map());
  assert.throws(() => store.importSnapshot({ identity: {} }), /checksummed AETHER/);
  const snapshot = store.exportSnapshot();
  snapshot.state.messages.push({ role: 'user', content: 'Imported turn', createdAt: new Date().toISOString() });
  assert.throws(() => store.importSnapshot(snapshot), /checksum/);
  const validSnapshot = store.exportSnapshot();
  validSnapshot.state.messages.push({ role: 'user', content: 'Imported turn', createdAt: new Date().toISOString() });
  validSnapshot.messages = validSnapshot.state.messages;
  validSnapshot.checksum = checksum(validSnapshot.state);
  store.importSnapshot(validSnapshot);
  assert.equal(store.state.messages.some((message) => message.content === 'Imported turn'), true);
});

test('snapshot checksum validation accepts an untampered envelope and rejects changed state', () => {
  const state = { schemaVersion: 2, memories: [], messages: [], events: [] };
  const envelope = createSnapshotEnvelope(state);
  assert.equal(validateSnapshotEnvelope(envelope).valid, true);
  envelope.state.events.push({ type: 'tampered' });
  assert.equal(validateSnapshotEnvelope(envelope).valid, false);
});
