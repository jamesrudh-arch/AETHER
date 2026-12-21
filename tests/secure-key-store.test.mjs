import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { indexedDB } from 'fake-indexeddb';

import {
  DATABASE_NAME,
  createBackupEnvelope,
  createSnapshotEnvelope
} from '../src/core/persistence.js';
import {
  createDefaultSyncPolicy
} from '../src/core/sync.js';
import {
  IndexedDBSecureKeyStore,
  SECURE_KEY_DATABASE_NAME,
  SECURE_KEY_DATABASE_VERSION,
  SECURE_KEY_LIFECYCLE_STORE,
  SECURE_KEY_OBJECT_STORE,
  SECURE_KEY_RECORD_SCHEMA,
  SECURE_KEY_RECORD_VERSION,
  reconcileSyncKeyLifecycle,
  serializeKeyMetadata
} from '../src/core/secure-key-store.js';

const FIXED_TIME = '2026-12-05T00:00:00.000Z';
let databaseCounter = 0;

function databaseName(label) {
  databaseCounter += 1;
  return `${SECURE_KEY_DATABASE_NAME}-test-${label}-${process.pid}-${databaseCounter}`;
}

function storeFor(label, options = {}) {
  return new IndexedDBSecureKeyStore({
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: databaseName(label),
    clock: () => FIXED_TIME,
    ...options
  });
}

function transaction(database, stores, mode, executor) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(stores, mode);
    try {
      executor(tx);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('test transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('test transaction aborted'));
  });
}

async function createLegacyKeyDatabase(dbName) {
  await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SECURE_KEY_OBJECT_STORE, { keyPath: 'keyId' });
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error || new Error('legacy database setup failed'));
  });
}

async function deleteKeyRecord(store, keyId) {
  const database = await store.open();
  await transaction(database, SECURE_KEY_OBJECT_STORE, 'readwrite', (tx) => {
    tx.objectStore(SECURE_KEY_OBJECT_STORE).delete(keyId);
  });
}

async function corruptKeyRecord(store, keyId, mutate) {
  const database = await store.open();
  await transaction(database, SECURE_KEY_OBJECT_STORE, 'readwrite', (tx) => {
    const objectStore = tx.objectStore(SECURE_KEY_OBJECT_STORE);
    const request = objectStore.get(keyId);
    request.onsuccess = () => {
      const record = request.result;
      mutate(record);
      objectStore.put(record);
    };
    request.onerror = () => { throw request.error; };
  });
}

async function readRawRecord(store, objectStoreName, keyId) {
  const database = await store.open();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(objectStoreName, 'readonly');
    const request = tx.objectStore(objectStoreName).get(keyId);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('test read failed'));
  });
}

test('initial identity and device generation uses the dedicated store and public-only metadata', async () => {
  const store = storeFor('initial');
  const identity = await store.createIdentityKey({ deviceId: 'device-initial', scopeId: 'local:test' });
  const device = await store.createDeviceKey({ deviceId: 'device-initial', scopeId: 'local:test' });

  assert.equal(identity.ok, true);
  assert.equal(identity.status, 'created');
  assert.equal(identity.metadata.role, 'identity');
  assert.equal(identity.metadata.algorithm, 'ECDSA-P256-SHA256');
  assert.equal(identity.metadata.scopeId, 'local:test');
  assert.equal(identity.metadata.generation, 1);
  assert.equal(identity.metadata.state, 'available');
  assert.equal(identity.metadata.privateKeyExtractable, false);
  assert.equal(Object.hasOwn(identity.metadata, 'privateKey'), false);
  assert.equal(device.ok, true);
  assert.equal(device.metadata.role, 'device');
  assert.equal(device.metadata.algorithm, 'ECDH-P256');
  assert.equal(device.metadata.privateKeyExtractable, false);

  const database = await store.open();
  assert.equal(database.objectStoreNames.contains(SECURE_KEY_OBJECT_STORE), true);
  assert.equal(database.objectStoreNames.contains(SECURE_KEY_LIFECYCLE_STORE), true);
  assert.equal(database.objectStoreNames.contains('snapshots'), false);
  assert.notEqual(store.dbName, DATABASE_NAME);
  assert.notEqual(store.dbName, SECURE_KEY_DATABASE_NAME);
  store.close();
});

test('non-extractable identity keys persist across a new adapter instance and retain signing capability', async () => {
  const dbName = databaseName('restart');
  const first = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: webcrypto, dbName, clock: () => FIXED_TIME });
  const created = await first.createIdentityKey({ deviceId: 'device-restart', scopeId: 'local:test' });
  first.close();

  const restarted = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: webcrypto, dbName, clock: () => FIXED_TIME });
  const loaded = await restarted.loadKey(created.metadata.keyId);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.status, 'available');
  assert.equal(loaded.metadata.fingerprint, created.metadata.fingerprint);
  assert.equal(loaded.metadata.publicKeySpki, created.metadata.publicKeySpki);
  assert.equal(loaded.privateKey.extractable, false);
  assert.equal(Object.keys(loaded).includes('privateKey'), false);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(loaded)), 'privateKey'), false);

  const challenge = new TextEncoder().encode('m2-restart-signing-probe');
  const signature = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, loaded.privateKey, challenge);
  assert.equal(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, loaded.publicKey, signature, challenge), true);
  await assert.rejects(webcrypto.subtle.exportKey('pkcs8', loaded.privateKey));
  restarted.close();
});

test('fingerprints are stable and metadata serialization cannot carry private key handles', async () => {
  const store = storeFor('fingerprint');
  const created = await store.createIdentityKey({ deviceId: 'device-fingerprint', scopeId: 'scope-fingerprint' });
  const loaded = await store.loadKey(created.metadata.keyId);
  const { fingerprintPublicKey } = await import('../src/core/secure-sync.js');

  assert.equal(await fingerprintPublicKey(created.metadata.publicKeySpki, { cryptoImpl: webcrypto }), created.metadata.fingerprint);
  assert.equal(await fingerprintPublicKey(loaded.metadata.publicKeySpki, { cryptoImpl: webcrypto }), loaded.metadata.fingerprint);
  assert.deepEqual(serializeKeyMetadata(loaded.metadata), loaded.metadata);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(serializeKeyMetadata(loaded.metadata))), 'privateKey'), false);

  const backup = createBackupEnvelope({ schemaVersion: 1, secureKeyMetadata: loaded.metadata });
  const snapshot = createSnapshotEnvelope({ schemaVersion: 1, secureKeyMetadata: loaded.metadata });
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(backup)), 'privateKey'), false);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(snapshot)), 'privateKey'), false);
  const diagnostics = await store.diagnostics();
  assert.equal(/"privateKey"\s*:/.test(JSON.stringify(diagnostics)), false);
  const source = await readFile(new URL('../src/core/secure-key-store.js', import.meta.url), 'utf8');
  assert.equal(/localStorage|console\.|JSON\.stringify|fetch\s*\(|WebSocket/.test(source), false);
  const lifecycle = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(Object.hasOwn(lifecycle, 'privateKey'), false);
  store.close();
});

test('missing identity records become recovery-required and cannot be silently regenerated', async () => {
  const store = storeFor('missing');
  const created = await store.createIdentityKey({ deviceId: 'device-missing', scopeId: 'local:test' });
  await deleteKeyRecord(store, created.metadata.keyId);

  const missing = await store.loadKey(created.metadata.keyId);
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'recovery-required');
  assert.equal(missing.code, 'KEY_RECORD_MISSING');
  assert.equal(missing.recoveryRequired, true);
  assert.equal(missing.canRegenerate, false);
  assert.equal(missing.metadata.fingerprint, created.metadata.fingerprint);
  assert.equal(missing.privateKey, undefined);

  const attemptedReplacement = await store.createIdentityKey({ deviceId: 'device-missing', scopeId: 'local:test' });
  assert.equal(attemptedReplacement.ok, false);
  assert.equal(attemptedReplacement.status, 'recovery-required');
  assert.equal(attemptedReplacement.code, 'KEY_MISSING_CREATION_BLOCKED');
  store.close();
});

test('corrupt public metadata invalidates the key, removes the private handle, and preserves an explicit state', async () => {
  const store = storeFor('corrupt');
  const created = await store.createIdentityKey({ deviceId: 'device-corrupt', scopeId: 'local:test' });
  await corruptKeyRecord(store, created.metadata.keyId, (record) => { record.fingerprint = 'tampered-fingerprint'; });

  const corrupt = await store.loadKey(created.metadata.keyId);
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.status, 'recovery-required');
  assert.equal(corrupt.code, 'KEY_FINGERPRINT_MISMATCH');
  assert.equal(corrupt.canRegenerate, false);
  assert.equal(corrupt.metadata.state, 'recovery-required');
  const raw = await readRawRecord(store, SECURE_KEY_OBJECT_STORE, created.metadata.keyId);
  assert.equal(Object.hasOwn(raw, 'privateKey'), false);
  const marker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(marker.state, 'recovery-required');
  store.close();
});

test('transaction abort, quota, connection and permission failures are explicit and fail closed', async () => {
  const aborted = storeFor('abort', { transactionFactory: () => { throw Object.assign(new Error('transaction aborted by test'), { name: 'AbortError' }); } });
  const abortedResult = await aborted.createIdentityKey({ deviceId: 'device-abort' });
  assert.equal(abortedResult.ok, false);
  assert.equal(abortedResult.status, 'unavailable');
  assert.equal(abortedResult.category, 'transaction-aborted');
  assert.match(abortedResult.code, /TRANSACTION_ABORTED/);

  const quota = storeFor('quota', { transactionFactory: () => { throw Object.assign(new Error('quota exceeded by test'), { name: 'QuotaExceededError' }); } });
  const quotaResult = await quota.createIdentityKey({ deviceId: 'device-quota' });
  assert.equal(quotaResult.ok, false);
  assert.equal(quotaResult.status, 'unavailable');
  assert.equal(quotaResult.category, 'quota');
  assert.match(quotaResult.code, /QUOTA/);

  const unavailable = new IndexedDBSecureKeyStore({ indexedDB: null, cryptoImpl: webcrypto, dbName: databaseName('unavailable'), clock: () => FIXED_TIME });
  const unavailableResult = await unavailable.createIdentityKey({ deviceId: 'device-unavailable' });
  assert.equal(unavailableResult.ok, false);
  assert.equal(unavailableResult.status, 'unavailable');
  assert.equal(unavailableResult.category, 'unavailable');

  const permission = new IndexedDBSecureKeyStore({
    indexedDB: { open: () => { throw Object.assign(new Error('private mode denied'), { name: 'SecurityError' }); } },
    cryptoImpl: webcrypto,
    dbName: databaseName('permission'),
    clock: () => FIXED_TIME
  });
  const permissionResult = await permission.createIdentityKey({ deviceId: 'device-permission' });
  assert.equal(permissionResult.ok, false);
  assert.equal(permissionResult.status, 'unavailable');
  assert.equal(permissionResult.category, 'permission-or-private-mode');
});

test('revocation is terminal, deletes the private handle, and is retained in lifecycle metadata', async () => {
  const store = storeFor('revocation');
  const created = await store.createIdentityKey({ deviceId: 'device-revocation', scopeId: 'local:test' });
  const revoked = await store.revokeKey(created.metadata.keyId, { reason: 'approved test revocation' });
  assert.equal(revoked.ok, true);
  assert.equal(revoked.status, 'revoked');
  assert.equal(revoked.metadata.state, 'revoked');
  assert.equal(revoked.metadata.revokedAt, FIXED_TIME);
  assert.equal(JSON.stringify(revoked.metadata).includes('approved test revocation'), false);

  const loaded = await store.loadKey(created.metadata.keyId);
  assert.equal(loaded.ok, false);
  assert.equal(loaded.status, 'revoked');
  assert.equal(loaded.recoveryRequired, false);
  assert.equal(loaded.canRegenerate, false);
  const repeated = await store.revokeKey(created.metadata.keyId);
  assert.equal(repeated.status, 'revoked');
  const raw = await readRawRecord(store, SECURE_KEY_OBJECT_STORE, created.metadata.keyId);
  assert.equal(Object.hasOwn(raw, 'privateKey'), false);
  const marker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(marker.state, 'revoked');
  store.close();
});

test('database upgrade adds the lifecycle store without using ordinary AETHER persistence', async () => {
  assert.equal(SECURE_KEY_DATABASE_VERSION, 2);
  const dbName = databaseName('schema-upgrade');
  await createLegacyKeyDatabase(dbName);
  const legacyDatabase = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('legacy database reopen failed'));
  });
  await transaction(legacyDatabase, SECURE_KEY_OBJECT_STORE, 'readwrite', (tx) => {
    tx.objectStore(SECURE_KEY_OBJECT_STORE).put({
      schema: SECURE_KEY_RECORD_SCHEMA,
      schemaVersion: SECURE_KEY_RECORD_VERSION,
      keyId: 'legacy:device-upgrade',
      role: 'identity',
      deviceId: 'device-upgrade',
      scopeId: 'local:test',
      algorithm: 'ECDSA-P256-SHA256',
      state: 'recovery-required',
      generation: 1,
      publicKeySpki: null,
      fingerprint: null,
      privateKeyExtractable: false,
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
      revokedAt: null,
      recoveryRequiredAt: FIXED_TIME,
      failureCode: 'LEGACY_RECORD',
      failureCategory: 'integrity'
    });
  });
  legacyDatabase.close();

  const store = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: webcrypto, dbName, clock: () => FIXED_TIME });
  const created = await store.createIdentityKey({ deviceId: 'device-upgrade', scopeId: 'local:test' });
  assert.equal(created.ok, true);
  const database = await store.open();
  assert.equal(database.version, SECURE_KEY_DATABASE_VERSION);
  assert.equal(database.objectStoreNames.contains(SECURE_KEY_OBJECT_STORE), true);
  assert.equal(database.objectStoreNames.contains(SECURE_KEY_LIFECYCLE_STORE), true);
  assert.equal(database.objectStoreNames.contains('snapshots'), false);
  const migratedMarker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, 'legacy:device-upgrade');
  assert.equal(migratedMarker.state, 'recovery-required');
  assert.equal(migratedMarker.failureCode, 'LEGACY_RECORD');
  assert.equal(Object.hasOwn(migratedMarker, 'privateKey'), false);
  store.close();
});

test('invalidation is terminal for the local key, removes the private handle, and maps to Phase 4A without enabling sync', async () => {
  const store = storeFor('invalidation');
  const created = await store.createIdentityKey({ deviceId: 'device-invalidation', scopeId: 'local:test' });
  const invalidated = await store.invalidateKey(created.metadata.keyId, { code: 'KEY_TEST_INVALIDATED', category: 'integrity' });
  assert.equal(invalidated.ok, false);
  assert.equal(invalidated.status, 'invalidated');
  assert.equal(invalidated.code, 'KEY_TEST_INVALIDATED');
  assert.equal(invalidated.recoveryRequired, true);
  assert.equal(invalidated.canRegenerate, false);
  assert.equal(invalidated.metadata.state, 'invalidated');
  assert.equal(invalidated.metadata.invalidatedAt, FIXED_TIME);

  const raw = await readRawRecord(store, SECURE_KEY_OBJECT_STORE, created.metadata.keyId);
  assert.equal(raw.state, 'invalidated');
  assert.equal(raw.invalidatedAt, FIXED_TIME);
  assert.equal(Object.hasOwn(raw, 'privateKey'), false);
  const marker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(marker.state, 'invalidated');
  assert.equal(Object.hasOwn(marker, 'privateKey'), false);

  const loaded = await store.loadKey(created.metadata.keyId);
  assert.equal(loaded.status, 'invalidated');
  assert.equal(loaded.code, 'KEY_TEST_INVALIDATED');
  const replacement = await store.createIdentityKey({ deviceId: 'device-invalidation', scopeId: 'local:test' });
  assert.equal(replacement.status, 'invalidated');
  assert.equal(replacement.code, 'KEY_TEST_INVALIDATED');

  const initialPolicy = createDefaultSyncPolicy({ now: FIXED_TIME });
  const available = reconcileSyncKeyLifecycle(initialPolicy, created, { now: FIXED_TIME });
  const blocked = reconcileSyncKeyLifecycle(available.policy, invalidated, { now: FIXED_TIME });
  assert.equal(blocked.ok, true);
  assert.equal(blocked.policy.keyLifecycle.state, 'invalidated');
  assert.equal(blocked.policy.syncEnabled, false);
  store.close();
});

test('rotation creates a fresh non-extractable generation atomically and revokes the prior local key', async () => {
  const store = storeFor('rotation');
  const created = await store.createDeviceKey({ deviceId: 'device-rotation', scopeId: 'local:test' });
  const loaded = await store.loadKey(created.metadata.keyId);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.privateKey.extractable, false);

  const rotated = await store.rotateKey(created.metadata.keyId);
  assert.equal(rotated.ok, true);
  assert.equal(rotated.status, 'rotated');
  assert.equal(rotated.code, 'KEY_ROTATED');
  assert.equal(rotated.previousKeyId, created.metadata.keyId);
  assert.equal(rotated.previousMetadata.state, 'revoked');
  assert.equal(rotated.metadata.state, 'available');
  assert.equal(rotated.metadata.generation, 2);
  assert.notEqual(rotated.metadata.keyId, created.metadata.keyId);

  const oldLoaded = await store.loadKey(created.metadata.keyId);
  assert.equal(oldLoaded.ok, false);
  assert.equal(oldLoaded.status, 'revoked');
  const newLoaded = await store.loadKey(rotated.metadata.keyId);
  assert.equal(newLoaded.ok, true);
  assert.equal(newLoaded.privateKey.extractable, false);
  const oldRaw = await readRawRecord(store, SECURE_KEY_OBJECT_STORE, created.metadata.keyId);
  assert.equal(Object.hasOwn(oldRaw, 'privateKey'), false);
  const oldMarker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(oldMarker.state, 'revoked');

  const initialPolicy = createDefaultSyncPolicy({ now: FIXED_TIME });
  const available = reconcileSyncKeyLifecycle(initialPolicy, created, { now: FIXED_TIME });
  const reconciled = reconcileSyncKeyLifecycle(available.policy, rotated, { now: FIXED_TIME });
  assert.equal(reconciled.ok, true);
  assert.equal(reconciled.policy.keyLifecycle.state, 'available');
  assert.equal(reconciled.policy.keyLifecycle.keyId, rotated.metadata.keyId);
  assert.equal(reconciled.policy.keyLifecycle.generation, 2);
  assert.equal(reconciled.policy.syncEnabled, false);
  store.close();
});

test('deletion removes the private record but keeps a recovery tombstone that blocks silent replacement', async () => {
  const store = storeFor('deletion');
  const created = await store.createIdentityKey({ deviceId: 'device-deletion', scopeId: 'local:test' });
  const deleted = await store.deleteKey(created.metadata.keyId);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.status, 'deleted');
  assert.equal(deleted.code, 'KEY_DELETED');
  assert.equal(deleted.recoveryRequired, true);
  assert.equal(deleted.canRegenerate, false);
  assert.equal(await readRawRecord(store, SECURE_KEY_OBJECT_STORE, created.metadata.keyId), null);
  const marker = await readRawRecord(store, SECURE_KEY_LIFECYCLE_STORE, created.metadata.keyId);
  assert.equal(marker.state, 'recovery-required');
  assert.equal(marker.failureCode, 'KEY_DELETED');
  assert.equal(Object.hasOwn(marker, 'privateKey'), false);

  const loaded = await store.loadKey(created.metadata.keyId);
  assert.equal(loaded.status, 'recovery-required');
  assert.equal(loaded.code, 'KEY_DELETED');
  const replacement = await store.createIdentityKey({ deviceId: 'device-deletion', scopeId: 'local:test' });
  assert.equal(replacement.status, 'recovery-required');
  assert.equal(replacement.code, 'KEY_DELETED');
  const repeated = await store.deleteKey(created.metadata.keyId);
  assert.equal(repeated.status, 'deleted');
  store.close();
});

test('recovery-required outcomes integrate with sync lifecycle without enabling synchronization', async () => {
  const store = storeFor('lifecycle');
  const created = await store.createIdentityKey({ deviceId: 'device-lifecycle', scopeId: 'local:test' });
  const initialPolicy = createDefaultSyncPolicy({ now: FIXED_TIME });
  const available = reconcileSyncKeyLifecycle(initialPolicy, created, { now: FIXED_TIME });
  assert.equal(available.ok, true);
  assert.equal(available.policy.keyLifecycle.state, 'available');
  assert.equal(available.policy.syncEnabled, false);

  const recovery = await store.markRecoveryRequired(created.metadata.keyId, { code: 'KEY_TEST_RECOVERY', category: 'integrity' });
  const blocked = reconcileSyncKeyLifecycle(available.policy, recovery, { now: FIXED_TIME });
  assert.equal(blocked.ok, true);
  assert.equal(blocked.policy.keyLifecycle.state, 'recovery-required');
  assert.equal(blocked.policy.syncEnabled, false);
  assert.equal(blocked.policy.keyLifecycle.keyId, null);
  assert.equal((await store.createIdentityKey({ deviceId: 'device-lifecycle', scopeId: 'local:test' })).code, 'KEY_TEST_RECOVERY');
  store.close();
});

test('concurrent create and retrieval operations are deterministic and never replace an identity', async () => {
  const store = storeFor('concurrency');
  const results = await Promise.all(Array.from({ length: 8 }, () => store.createIdentityKey({ deviceId: 'device-concurrent', scopeId: 'local:test' })));
  assert.equal(results.filter((result) => result.status === 'created').length, 1);
  assert.equal(results.filter((result) => result.status === 'already-exists').length, 7);
  const fingerprints = new Set(results.filter((result) => result.metadata).map((result) => result.metadata.fingerprint));
  assert.equal(fingerprints.size, 1);

  const keyId = results.find((result) => result.status === 'created').metadata.keyId;
  const loaded = await Promise.all(Array.from({ length: 8 }, () => store.loadKey(keyId)));
  assert.equal(loaded.every((result) => result.ok && result.status === 'available'), true);
  assert.equal(new Set(loaded.map((result) => result.metadata.fingerprint)).size, 1);
  store.close();
});
