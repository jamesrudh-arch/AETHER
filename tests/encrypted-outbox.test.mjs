import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { indexedDB } from 'fake-indexeddb';

import {
  AETHER_OUTBOX_DATABASE_NAME,
  AETHER_OUTBOX_DATABASE_VERSION,
  AETHER_OUTBOX_LEGACY_RECORD_VERSION,
  AETHER_OUTBOX_OBJECT_STORE,
  AETHER_OUTBOX_RECORD_SCHEMA,
  AETHER_OUTBOX_RECORD_VERSION,
  EncryptedAetherOutbox,
  EncryptedOutboxError
} from '../src/core/encrypted-outbox.js';
import { deterministicSerialize } from '../src/core/sync.js';
import {
  deriveDeviceBoundOutboxKey,
  encryptSecureJsonFrame,
  SECURE_SYNC_PROTOCOL,
  SECURE_SYNC_VERSION
} from '../src/core/secure-sync.js';
import {
  IndexedDBSecureKeyStore,
  SECURE_KEY_DATABASE_NAME
} from '../src/core/secure-key-store.js';
import { AetherStore } from '../src/core/store.js';

let databaseCounter = 0;
const FIXED_TIME = '2026-12-05T00:00:00.000Z';

function names(label) {
  databaseCounter += 1;
  const suffix = `${label}-${process.pid}-${databaseCounter}`;
  return {
    key: `${SECURE_KEY_DATABASE_NAME}-m4-${suffix}`,
    outbox: `${AETHER_OUTBOX_DATABASE_NAME}-m4-${suffix}`
  };
}

function keyStoreFor(dbName) {
  return new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: webcrypto, dbName, clock: () => FIXED_TIME });
}

async function createFixture(label, options = {}) {
  const db = names(label);
  const keyStore = options.keyStore || keyStoreFor(db.key);
  const created = options.skipKey ? null : await keyStore.createDeviceKey({ deviceId: `m4-${label}`, scopeId: options.scopeId || 'local:test' });
  const deviceKeyId = options.deviceKeyId || created?.metadata?.keyId || `device:missing-${label}`;
  const outbox = new EncryptedAetherOutbox({
    keyStore,
    deviceKeyId,
    scopeId: options.scopeId || 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: options.outboxDbName || db.outbox,
    clock: () => FIXED_TIME,
    durabilityMode: options.durabilityMode || 'persistent-profile',
    ...options.outbox
  });
  return { db, keyStore, created, outbox, deviceKeyId };
}

function transaction(database, mode, executor) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(AETHER_OUTBOX_OBJECT_STORE, mode);
    try {
      executor(tx);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error('test outbox transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('test outbox transaction aborted'));
  });
}

function digestForRecord(record) {
  const copy = JSON.parse(JSON.stringify(record));
  delete copy.recordDigest;
  return webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(deterministicSerialize(copy))).then((digest) => {
    const bytes = new Uint8Array(digest);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return Buffer.from(binary, 'binary').toString('base64').replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  });
}

async function insertLegacyRecord(outbox, { recordId = 'legacy-record', state = 'ready', payload = { legacy: true }, metadata = { source: 'legacy' }, unknownFields = {} } = {}) {
  const context = await outbox.loadStorageKey();
  const createdAt = FIXED_TIME;
  const base = {
    schema: AETHER_OUTBOX_RECORD_SCHEMA,
    schemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
    recordId,
    recordType: 'message',
    scopeId: outbox.scopeId,
    keyId: context.metadata.keyId,
    keyGeneration: context.metadata.generation,
    state,
    createdAt,
    updatedAt: createdAt,
    metadata,
    attemptCount: 0,
    reservationId: null,
    acknowledgedAt: null,
    failedAt: null,
    failureCode: null,
    failureCategory: null,
    deletedAt: state === 'deleted' ? createdAt : null
  };
  let record = base;
  if (state !== 'deleted') {
    const aad = {
      protocol: AETHER_OUTBOX_RECORD_SCHEMA,
      schemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      recordId,
      recordType: base.recordType,
      scopeId: base.scopeId,
      keyId: base.keyId,
      keyGeneration: base.keyGeneration,
      createdAt,
      metadata
    };
    const noncePrefix = new Uint8Array([1, 2, 3, databaseCounter, 0]);
    const frame = await encryptSecureJsonFrame({
      session: {
        protocol: SECURE_SYNC_PROTOCOL,
        version: SECURE_SYNC_VERSION,
        sessionId: `outbox:${recordId}`,
        deviceId: context.metadata.keyId,
        sendDirection: 'client-to-server',
        sendKey: context.key,
        sendNoncePrefix: noncePrefix.subarray(0, 4)
      },
      sequence: '0',
      messageId: recordId,
      scopeId: outbox.scopeId,
      schemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      payload,
      additionalAuthenticatedData: aad,
      cryptoImpl: webcrypto
    });
    record = { ...base, aad, frame };
  }
  record = { ...record, ...unknownFields, persistedBytes: 0, recordDigest: '0'.repeat(43) };
  let previousBytes = -1;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const bytes = new TextEncoder().encode(deterministicSerialize(record)).byteLength;
    if (bytes === previousBytes) break;
    previousBytes = bytes;
    record.persistedBytes = bytes;
  }
  record.recordDigest = await digestForRecord(record);
  assert.equal(record.persistedBytes, new TextEncoder().encode(deterministicSerialize(record)).byteLength);

  await new Promise((resolve, reject) => {
    const request = indexedDB.open(outbox.dbName, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(AETHER_OUTBOX_OBJECT_STORE, { keyPath: 'recordId' });
      store.createIndex('by-state', 'state', { unique: false });
      store.createIndex('by-created-at', 'createdAt', { unique: false });
    };
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction(AETHER_OUTBOX_OBJECT_STORE, 'readwrite');
      tx.objectStore(AETHER_OUTBOX_OBJECT_STORE).put(record);
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onerror = () => reject(tx.error || new Error('legacy fixture insert failed'));
      tx.onabort = () => reject(tx.error || new Error('legacy fixture insert aborted'));
    };
    request.onerror = () => reject(request.error || new Error('legacy fixture database open failed'));
  });
  return record;
}

async function mutateRaw(outbox, recordId, mutate, { refreshDigest = false } = {}) {
  const record = await outbox.inspectStoredRecord(recordId);
  mutate(record);
  if (refreshDigest) {
    record.persistedBytes = new TextEncoder().encode(deterministicSerialize(record)).byteLength;
    const copy = JSON.parse(JSON.stringify(record));
    delete copy.recordDigest;
    const serialized = deterministicSerialize(copy);
    const digest = new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized)));
    let binary = '';
    for (const byte of digest) binary += String.fromCharCode(byte);
    record.recordDigest = Buffer.from(binary, 'binary').toString('base64').replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  }
  const database = await outbox.open();
  await transaction(database, 'readwrite', (tx) => {
    tx.objectStore(AETHER_OUTBOX_OBJECT_STORE).put(record);
  });
}

async function expectOutboxCode(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.equal(error instanceof EncryptedOutboxError, true);
    assert.equal(error.code, code);
    return true;
  });
}

test('M4 refuses unknown and ephemeral profiles before durable outbox use without a fallback', async () => {
  const ephemeral = await createFixture('ephemeral-policy', { durabilityMode: 'ephemeral-only' });
  assert.equal(ephemeral.outbox.diagnostics().durableStorageAvailable, false);
  assert.equal(ephemeral.outbox.diagnostics().ordinaryPersistenceFallback, false);
  await expectOutboxCode(ephemeral.outbox.enqueue({ recordId: 'ephemeral-record', payload: { mustNotPersist: true } }), 'OUTBOX_DURABILITY_UNAVAILABLE');
  assert.throws(() => ephemeral.outbox.assertDurableProfile(), (error) => error.code === 'OUTBOX_DURABILITY_UNAVAILABLE');

  const unknown = await createFixture('unknown-policy', { durabilityMode: 'unknown' });
  assert.equal(unknown.outbox.diagnostics().durabilityMode, 'unknown');
  await expectOutboxCode(unknown.outbox.enqueue({ recordId: 'unknown-record', payload: { mustNotPersist: true } }), 'OUTBOX_DURABILITY_UNAVAILABLE');

  const persistent = await createFixture('persistent-policy', { durabilityMode: 'persistent-profile' });
  assert.equal(persistent.outbox.assertDurableProfile().ok, true);
  const ready = await persistent.outbox.enqueue({ recordId: 'persistent-record', payload: { durable: true } });
  assert.equal(ready.code, 'OUTBOX_RECORD_READY');
});

test('M4 persists only an authenticated encrypted envelope and reloads through the M2 device key', async () => {
  const fixture = await createFixture('happy');
  const result = await fixture.outbox.enqueue({
    recordId: 'stable-message-1',
    recordType: 'message',
    payload: { message: 'sensitive local payload', nested: { count: 2 } },
    metadata: { source: 'local-test', priority: 1 }
  });

  assert.deepEqual(result.stateHistory, ['created', 'encrypted', 'persisted', 'ready']);
  assert.equal(result.record.state, 'ready');
  assert.equal(result.record.encrypted, true);
  const raw = await fixture.outbox.inspectStoredRecord('stable-message-1');
  const serialized = JSON.stringify(raw);
  assert.equal(serialized.includes('sensitive local payload'), false);
  assert.equal(Object.hasOwn(raw, 'payload'), false);
  assert.equal(Object.hasOwn(raw, 'plaintext'), false);
  assert.equal(raw.frame.header.messageId, 'stable-message-1');
  assert.equal(raw.frame.header.scopeId, 'local:test');
  assert.equal(raw.persistedBytes, new TextEncoder().encode(deterministicSerialize(raw)).byteLength);

  const loadedKey = await fixture.keyStore.loadKey(fixture.deviceKeyId);
  const derivedKey = await deriveDeviceBoundOutboxKey({
    privateKey: loadedKey.privateKey,
    publicKey: loadedKey.publicKey,
    keyId: loadedKey.metadata.keyId,
    generation: loadedKey.metadata.generation,
    scopeId: loadedKey.metadata.scopeId,
    cryptoImpl: webcrypto
  });
  assert.equal(derivedKey.extractable, false);
  await assert.rejects(() => webcrypto.subtle.exportKey('raw', derivedKey));
  const iv = new Uint8Array(12);
  const plaintext = new TextEncoder().encode('domain-bound probe');
  const ciphertext = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, derivedKey, plaintext);
  for (const context of [
    { keyId: loadedKey.metadata.keyId, generation: loadedKey.metadata.generation + 1, scopeId: loadedKey.metadata.scopeId },
    { keyId: loadedKey.metadata.keyId, generation: loadedKey.metadata.generation, scopeId: 'local:other-scope' },
    { keyId: `${loadedKey.metadata.keyId}:other`, generation: loadedKey.metadata.generation, scopeId: loadedKey.metadata.scopeId }
  ]) {
    const separatedKey = await deriveDeviceBoundOutboxKey({
      privateKey: loadedKey.privateKey,
      publicKey: loadedKey.publicKey,
      ...context,
      cryptoImpl: webcrypto
    });
    assert.equal(separatedKey.extractable, false);
    await assert.rejects(() => webcrypto.subtle.decrypt({ name: 'AES-GCM', iv }, separatedKey, ciphertext));
  }

  fixture.outbox.close();
  fixture.keyStore.close();
  const restartedKeyStore = keyStoreFor(fixture.db.key);
  const restarted = new EncryptedAetherOutbox({
    keyStore: restartedKeyStore,
    deviceKeyId: fixture.deviceKeyId,
    scopeId: 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: fixture.db.outbox,
    clock: () => FIXED_TIME,
    durabilityMode: 'persistent-profile'
  });
  const read = await restarted.read('stable-message-1');
  assert.deepEqual(read.payload, { message: 'sensitive local payload', nested: { count: 2 } });
  assert.equal(read.record.keyGeneration, 1);
  assert.equal(restarted.diagnostics().networkEnabled, false);
  restarted.close();
  restartedKeyStore.close();
});

test('M4 migrates supported v1 records to v2 atomically, idempotently and without plaintext fallback', async () => {
  const fixture = await createFixture('migration');
  await insertLegacyRecord(fixture.outbox, {
    recordId: 'legacy-ready',
    payload: { legacy: 'payload', count: 7 },
    metadata: { source: 'legacy-fixture' },
    unknownFields: { payload: 'must not migrate', futureField: { version: 1 } }
  });
  await insertLegacyRecord(fixture.outbox, {
    recordId: 'legacy-deleted',
    state: 'deleted',
    metadata: { source: 'legacy-tombstone' }
  });

  const read = await fixture.outbox.read('legacy-ready');
  assert.deepEqual(read.payload, { legacy: 'payload', count: 7 });
  assert.equal(read.record.schemaVersion, AETHER_OUTBOX_RECORD_VERSION);
  const migrated = await fixture.outbox.inspectStoredRecord('legacy-ready');
  assert.equal(migrated.schemaVersion, AETHER_OUTBOX_RECORD_VERSION);
  assert.equal(migrated.aad.schemaVersion, AETHER_OUTBOX_RECORD_VERSION);
  assert.equal(migrated.frame.header.schemaVersion, AETHER_OUTBOX_RECORD_VERSION);
  assert.equal(JSON.stringify(migrated).includes('"legacy":"payload"'), false);
  assert.equal(Object.hasOwn(migrated, 'payload'), false);
  assert.equal(Object.hasOwn(migrated, 'futureField'), false);

  const tombstone = await fixture.outbox.inspectStoredRecord('legacy-deleted');
  assert.equal(tombstone.schemaVersion, AETHER_OUTBOX_RECORD_VERSION);
  assert.equal(tombstone.state, 'deleted');
  assert.equal(Object.hasOwn(tombstone, 'frame'), false);
  assert.equal(Object.hasOwn(tombstone, 'aad'), false);
  assert.equal((await fixture.outbox.delete('legacy-deleted')).code, 'OUTBOX_RECORD_ALREADY_DELETED');

  fixture.outbox.close();
  const restarted = new EncryptedAetherOutbox({
    keyStore: keyStoreFor(fixture.db.key),
    deviceKeyId: fixture.deviceKeyId,
    scopeId: 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: fixture.db.outbox,
    clock: () => FIXED_TIME,
    durabilityMode: 'persistent-profile'
  });
  assert.deepEqual((await restarted.read('legacy-ready')).payload, { legacy: 'payload', count: 7 });
  const database = await restarted.open();
  assert.equal(database.version, 2);
  assert.equal(database.objectStoreNames.contains('meta'), true);
  restarted.close();
  fixture.keyStore.close();
});

test('M4 refuses a corrupted v1 record before migration and retains the legacy record for recovery', async () => {
  const fixture = await createFixture('migration-corrupt');
  const legacy = await insertLegacyRecord(fixture.outbox, { recordId: 'legacy-corrupt' });
  legacy.recordDigest = `${legacy.recordDigest.slice(0, -1)}${legacy.recordDigest.endsWith('A') ? 'B' : 'A'}`;
  await new Promise((resolve, reject) => {
    const request = indexedDB.open(fixture.db.outbox, 1);
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction(AETHER_OUTBOX_OBJECT_STORE, 'readwrite');
      tx.objectStore(AETHER_OUTBOX_OBJECT_STORE).put(legacy);
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onerror = () => reject(tx.error || new Error('corrupt legacy fixture update failed'));
    };
    request.onerror = () => reject(request.error || new Error('corrupt legacy fixture reopen failed'));
  });
  await expectOutboxCode(fixture.outbox.open(), 'OUTBOX_RECORD_DIGEST_MISMATCH');

  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(fixture.db.outbox, AETHER_OUTBOX_DATABASE_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('post-failure database reopen failed'));
  });
  const retained = await new Promise((resolve, reject) => {
    const tx = database.transaction(AETHER_OUTBOX_OBJECT_STORE, 'readonly');
    const request = tx.objectStore(AETHER_OUTBOX_OBJECT_STORE).get('legacy-corrupt');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('retained legacy record read failed'));
  });
  assert.equal(retained.schemaVersion, AETHER_OUTBOX_LEGACY_RECORD_VERSION);
  database.close();
  fixture.keyStore.close();
});

test('ciphertext substitution, modified AAD and record metadata substitution fail closed', async () => {
  const fixture = await createFixture('tamper');
  await fixture.outbox.enqueue({ recordId: 'tamper-a', payload: { value: 'alpha' }, metadata: { source: 'a' } });
  await fixture.outbox.enqueue({ recordId: 'tamper-b', payload: { value: 'bravo' }, metadata: { source: 'b' } });
  const first = await fixture.outbox.inspectStoredRecord('tamper-a');
  const second = await fixture.outbox.inspectStoredRecord('tamper-b');
  assert.notEqual(first.frame.nonce, second.frame.nonce);

  await mutateRaw(fixture.outbox, 'tamper-a', (record) => { record.frame.ciphertext = second.frame.ciphertext; }, { refreshDigest: true });
  await expectOutboxCode(fixture.outbox.read('tamper-a'), 'OUTBOX_AUTHENTICATION_FAILED');

  await mutateRaw(fixture.outbox, 'tamper-b', (record) => { record.aad.metadata.source = 'altered'; }, { refreshDigest: true });
  await expectOutboxCode(fixture.outbox.read('tamper-b'), 'OUTBOX_AAD_METADATA_MISMATCH');

  await mutateRaw(fixture.outbox, 'tamper-b', (record) => { record.metadata.source = 'altered'; }, { refreshDigest: true });
  await expectOutboxCode(fixture.outbox.read('tamper-b'), 'OUTBOX_AUTHENTICATION_FAILED');
});

test('duplicate stable IDs are guarded, including concurrent insertion attempts', async () => {
  const fixture = await createFixture('duplicate', { outbox: { maxRecords: 10 } });
  const first = await fixture.outbox.enqueue({ recordId: 'duplicate-id', payload: { n: 1 } });
  assert.equal(first.ok, true);
  await expectOutboxCode(fixture.outbox.enqueue({ recordId: 'duplicate-id', payload: { n: 2 } }), 'OUTBOX_DUPLICATE_ID');

  const results = await Promise.allSettled([
    fixture.outbox.enqueue({ recordId: 'concurrent-a', payload: { n: 'a' } }),
    fixture.outbox.enqueue({ recordId: 'concurrent-b', payload: { n: 'b' } }),
    fixture.outbox.enqueue({ recordId: 'concurrent-c', payload: { n: 'c' } })
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 3);
  assert.equal((await fixture.outbox.list()).records.length, 4);
});

test('missing, invalidated, revoked and deleted-tombstoned M2 keys fail closed', async () => {
  const missing = await createFixture('missing', { skipKey: true });
  await expectOutboxCode(missing.outbox.enqueue({ recordId: 'missing-key', payload: { x: 1 } }), 'OUTBOX_KEY_MISSING');

  const invalidated = await createFixture('invalidated');
  await invalidated.outbox.enqueue({ recordId: 'invalidated-record', payload: { x: 1 } });
  await invalidated.keyStore.invalidateKey(invalidated.deviceKeyId);
  await expectOutboxCode(invalidated.outbox.read('invalidated-record'), 'OUTBOX_KEY_INVALIDATED');
  await expectOutboxCode(invalidated.outbox.enqueue({ recordId: 'invalidated-new', payload: { x: 2 } }), 'OUTBOX_KEY_INVALIDATED');

  const revoked = await createFixture('revoked');
  await revoked.outbox.enqueue({ recordId: 'revoked-record', payload: { x: 1 } });
  await revoked.keyStore.revokeKey(revoked.deviceKeyId);
  await expectOutboxCode(revoked.outbox.read('revoked-record'), 'OUTBOX_KEY_REVOKED');

  const deleted = await createFixture('deleted-key');
  await deleted.outbox.enqueue({ recordId: 'deleted-key-record', payload: { x: 1 } });
  await deleted.keyStore.deleteKey(deleted.deviceKeyId);
  await expectOutboxCode(deleted.outbox.read('deleted-key-record'), 'OUTBOX_KEY_RECOVERY_REQUIRED');

  const rotated = await createFixture('rotated-key');
  await rotated.outbox.enqueue({ recordId: 'generation-one-record', payload: { x: 1 } });
  const rotation = await rotated.keyStore.rotateKey(rotated.deviceKeyId);
  assert.equal(rotation.metadata.generation, 2);
  const generationTwoOutbox = new EncryptedAetherOutbox({
    keyStore: rotated.keyStore,
    deviceKeyId: rotation.metadata.keyId,
    scopeId: 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: rotated.db.outbox,
    clock: () => FIXED_TIME,
    durabilityMode: 'persistent-profile'
  });
  await expectOutboxCode(generationTwoOutbox.read('generation-one-record'), 'OUTBOX_KEY_GENERATION_UNAVAILABLE');
  await generationTwoOutbox.enqueue({ recordId: 'generation-two-record', payload: { x: 2 } });
  assert.equal((await generationTwoOutbox.inspectStoredRecord('generation-two-record')).keyGeneration, 2);
  generationTwoOutbox.close();
});

test('malformed records and interrupted persistence are detected and recoverable without plaintext fallback', async () => {
  const corrupt = await createFixture('corrupt');
  await corrupt.outbox.enqueue({ recordId: 'corrupt-record', payload: { value: 'detect me' } });
  const beforeAbort = await corrupt.outbox.inspectStoredRecord('corrupt-record');
  await assert.rejects(
    corrupt.outbox.withTransaction('readwrite', (store, control) => {
      const put = store.put({ ...beforeAbort, state: 'deleted' });
      put.onerror = () => control.fail(put.error || new Error('forced transaction failure'));
      control.fail(new EncryptedOutboxError('forced transaction abort', 'OUTBOX_TRANSACTION_ABORTED', 'interrupted-write'));
    }),
    (error) => error instanceof EncryptedOutboxError && error.code === 'OUTBOX_TRANSACTION_ABORTED'
  );
  const afterAbort = await corrupt.outbox.inspectStoredRecord('corrupt-record');
  assert.equal(afterAbort.state, 'ready');
  assert.equal(afterAbort.recordDigest, beforeAbort.recordDigest);
  await mutateRaw(corrupt.outbox, 'corrupt-record', (record) => { record.state = 'not-a-state'; });
  await expectOutboxCode(corrupt.outbox.get('corrupt-record'), 'OUTBOX_STATE_INVALID');
  await mutateRaw(corrupt.outbox, 'corrupt-record', (record) => {
    record.state = 'ready';
    record.updatedAt = '2026-12-05T00:00:01.000Z';
  });
  await expectOutboxCode(corrupt.outbox.get('corrupt-record'), 'OUTBOX_RECORD_DIGEST_MISMATCH');
  await mutateRaw(corrupt.outbox, 'corrupt-record', (record) => { record.schemaVersion = 999; });
  await expectOutboxCode(corrupt.outbox.get('corrupt-record'), 'OUTBOX_SCHEMA_UNSUPPORTED');

  const interrupted = await createFixture('interrupted', {
    outbox: {
      faultInjector: async (point) => {
        if (point === 'after-persist') throw new Error('simulated browser termination');
      }
    }
  });
  await expectOutboxCode(interrupted.outbox.enqueue({ recordId: 'interrupted-record', payload: { value: 'recover me' } }), 'OUTBOX_OPERATION_FAILED');
  const pending = await interrupted.outbox.inspectStoredRecord('interrupted-record');
  assert.equal(pending.state, 'persisted');
  const restarted = new EncryptedAetherOutbox({
    keyStore: keyStoreFor(interrupted.db.key),
    deviceKeyId: interrupted.deviceKeyId,
    scopeId: 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: interrupted.db.outbox,
    clock: () => FIXED_TIME,
    durabilityMode: 'persistent-profile'
  });
  const recovered = await restarted.list();
  assert.equal(recovered.records[0].record.state, 'ready');
  assert.deepEqual((await restarted.read('interrupted-record')).payload, { value: 'recover me' });
});

test('bounded resource usage rejects exhaustion without an unsafe fallback', async () => {
  const fixture = await createFixture('limits', { outbox: { maxRecords: 2, maxPayloadBytes: 20 } });
  await fixture.outbox.enqueue({ recordId: 'limit-a', payload: { n: 1 } });
  await fixture.outbox.enqueue({ recordId: 'limit-b', payload: { n: 2 } });
  await expectOutboxCode(fixture.outbox.enqueue({ recordId: 'limit-c', payload: { n: 3 } }), 'OUTBOX_CAPACITY_EXHAUSTED');
  await expectOutboxCode(fixture.outbox.enqueue({ recordId: 'limit-large', payload: { long: 'this is larger than twenty bytes' } }), 'OUTBOX_PAYLOAD_TOO_LARGE');
  await expectOutboxCode(fixture.outbox.enqueue({ recordId: 'limit-sensitive-metadata', payload: { n: 4 }, metadata: { token: 'must stay encrypted' } }), 'OUTBOX_METADATA_SENSITIVE');

  const byteLimited = await createFixture('total-byte-limit', { outbox: { maxTotalBytes: 1 } });
  await expectOutboxCode(byteLimited.outbox.enqueue({ recordId: 'limit-total-bytes', payload: { n: 1 } }), 'OUTBOX_QUOTA_EXHAUSTED');
  const metadataLimited = await createFixture('metadata-byte-limit', { outbox: { maxMetadataBytes: 8 } });
  await expectOutboxCode(metadataLimited.outbox.enqueue({ recordId: 'limit-metadata-bytes', payload: { n: 1 }, metadata: { source: 'too large' } }), 'OUTBOX_METADATA_TOO_LARGE');
  assert.equal(fixture.outbox.diagnostics().ordinaryPersistenceFallback, false);
});

test('guarded state transitions, local acknowledgement semantics and idempotent tombstone deletion', async () => {
  const fixture = await createFixture('states');
  await fixture.outbox.enqueue({ recordId: 'state-record', payload: { state: true } });
  await fixture.outbox.enqueue({ recordId: 'retry-record', payload: { retry: true } });
  const failed = await fixture.outbox.fail('retry-record', { code: 'REMOTE_NOT_CONFIGURED', category: 'transport-disabled' });
  assert.equal(failed.record.state, 'failed');
  const retried = await fixture.outbox.retry('retry-record');
  assert.equal(retried.record.state, 'ready');
  const reserved = await fixture.outbox.reserve('state-record', { reservationId: 'lease-1' });
  assert.equal(reserved.record.state, 'reserved');
  const released = await fixture.outbox.release('state-record', { reservationId: 'lease-1' });
  assert.equal(released.record.state, 'ready');
  const acknowledged = await fixture.outbox.acknowledgeLocally('state-record');
  assert.equal(acknowledged.remoteDelivered, false);
  assert.equal((await fixture.outbox.acknowledgeLocally('state-record')).status, 'acknowledged-locally');
  await expectOutboxCode(fixture.outbox.reserve('state-record', { reservationId: 'lease-2' }), 'OUTBOX_TRANSITION_INVALID');

  await fixture.outbox.enqueue({ recordId: 'reservation-race', payload: { state: 'race' } });
  const reservationRace = await Promise.allSettled([
    fixture.outbox.reserve('reservation-race', { reservationId: 'lease-a' }),
    fixture.outbox.reserve('reservation-race', { reservationId: 'lease-b' })
  ]);
  assert.equal(reservationRace.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(reservationRace.filter((result) => result.status === 'rejected')[0].reason.code, 'OUTBOX_TRANSITION_INVALID');
  const raceRecord = await fixture.outbox.inspectStoredRecord('reservation-race');
  assert.equal(raceRecord.state, 'reserved');
  await fixture.outbox.release('reservation-race', { reservationId: raceRecord.reservationId });

  await fixture.outbox.enqueue({ recordId: 'delete-race', payload: { state: 'delete-race' } });
  const racingOutbox = new EncryptedAetherOutbox({
    keyStore: fixture.keyStore,
    deviceKeyId: fixture.deviceKeyId,
    scopeId: 'local:test',
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: fixture.db.outbox,
    clock: () => '2026-12-05T00:00:00.001Z',
    durabilityMode: 'persistent-profile'
  });
  const deletionRace = await Promise.allSettled([
    fixture.outbox.delete('delete-race'),
    racingOutbox.delete('delete-race')
  ]);
  assert.equal(deletionRace.every((result) => result.status === 'fulfilled'), true);
  assert.equal(deletionRace.every((result) => result.value.ok && result.value.status === 'deleted'), true);
  assert.equal(deletionRace.every((result) => ['OUTBOX_RECORD_DELETED', 'OUTBOX_RECORD_ALREADY_DELETED'].includes(result.value.code)), true);
  const deletedRaceRecord = await fixture.outbox.inspectStoredRecord('delete-race');
  assert.equal(deletedRaceRecord.state, 'deleted');
  assert.equal(Object.hasOwn(deletedRaceRecord, 'frame'), false);
  assert.equal(Object.hasOwn(deletedRaceRecord, 'aad'), false);
  racingOutbox.close();

  const deleted = await fixture.outbox.delete('state-record');
  assert.equal(deleted.record.state, 'deleted');
  const tombstone = await fixture.outbox.inspectStoredRecord('state-record');
  assert.equal(tombstone.state, 'deleted');
  assert.equal(Object.hasOwn(tombstone, 'frame'), false);
  assert.equal(Object.hasOwn(tombstone, 'aad'), false);
  assert.equal((await fixture.outbox.delete('state-record')).code, 'OUTBOX_RECORD_ALREADY_DELETED');
  await expectOutboxCode(fixture.outbox.enqueue({ recordId: 'state-record', payload: { reused: true } }), 'OUTBOX_DUPLICATE_ID');
});

test('concurrent durable records survive reload and remain outside ordinary AetherStore snapshots', async () => {
  const fixture = await createFixture('concurrent');
  const outboxResults = await Promise.all(Array.from({ length: 12 }, (_, index) => fixture.outbox.enqueue({
    recordId: `concurrent-${index}`,
    payload: { index, privateValue: `secret-${index}` },
    metadata: { source: 'parallel', index }
  })));
  assert.equal(outboxResults.length, 12);
  const listed = await fixture.outbox.list();
  assert.equal(listed.records.length, 12);

  const store = new AetherStore(undefined, { encryptedOutbox: fixture.outbox });
  await store.ready;
  const queued = await store.enqueueEncryptedRecord({ recordId: 'composed-record', payload: { composed: 'not ordinary state' } });
  assert.equal(queued.record.state, 'ready');
  assert.equal(store.state.messages.some((message) => message.content.includes('not ordinary state')), false);
  const snapshot = JSON.stringify(store.exportSnapshot());
  assert.equal(snapshot.includes('not ordinary state'), false);
  const listedPublic = JSON.stringify(await store.listEncryptedRecords());
  assert.equal(listedPublic.includes('not ordinary state'), false);
  const read = await store.readEncryptedRecord('composed-record');
  assert.deepEqual(read.payload, { composed: 'not ordinary state' });
  store.destroy();
});

test('M4 source boundary has no network, session-secret persistence or Phase 4A authority replacement', async () => {
  const [source, serviceWorker] = await Promise.all([
    readFile(new URL('../src/core/encrypted-outbox.js', import.meta.url), 'utf8'),
    readFile(new URL('../sw.js', import.meta.url), 'utf8')
  ]);
  assert.equal(/fetch\s*\(|WebSocket|secure-session\.js|navigator\.sendBeacon/iu.test(source), false);
  assert.equal(/localStorage|sessionStorage|ordinary snapshot fallback|console\.(?:log|error|warn)/iu.test(source), false);
  assert.match(serviceWorker, /\/src\/core\/encrypted-outbox\.js/iu);
  assert.equal(/aether-encrypted-outbox-v1|indexedDB|plaintext|payload/iu.test(serviceWorker), false);
  const fixture = await createFixture('boundary');
  const description = fixture.outbox.diagnostics();
  assert.equal(description.networkEnabled, false);
  assert.equal(description.remoteDeliveryClaim, false);
  assert.equal(description.hardwareBacked, 'not-asserted');
});
