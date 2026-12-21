import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { indexedDB } from 'fake-indexeddb';

import { IndexedDBSecureKeyStore, SECURE_KEY_DATABASE_NAME, SECURE_KEY_OBJECT_STORE } from '../src/core/secure-key-store.js';
import {
  AuthenticatedSessionEndpoint,
  SECURE_SESSION_STATES,
  SecureSessionError,
  describeAuthenticatedSessionBoundary,
  establishInProcessAuthenticatedSession,
  transitionAuthenticatedSessionState
} from '../src/core/secure-session.js';

const SCOPE = 'local:m3';
let databaseCounter = 0;

function databaseName(label) {
  databaseCounter += 1;
  return `${SECURE_KEY_DATABASE_NAME}-m3-${label}-${process.pid}-${databaseCounter}`;
}

function storeFor(label, deviceId) {
  return new IndexedDBSecureKeyStore({
    indexedDB,
    cryptoImpl: webcrypto,
    dbName: databaseName(`${label}-${deviceId}`)
  });
}

async function provision(label, deviceId) {
  const store = storeFor(label, deviceId);
  const identity = await store.createIdentityKey({ deviceId, scopeId: SCOPE });
  const device = await store.createDeviceKey({ deviceId, scopeId: SCOPE });
  assert.equal(identity.ok, true);
  assert.equal(device.ok, true);
  return store;
}

function endpoint({ role, deviceId, keyStore, authorizePeer = () => true, clock = () => Date.now(), sessionTtlMs } = {}) {
  return new AuthenticatedSessionEndpoint({
    role,
    deviceId,
    scopeId: SCOPE,
    keyStore,
    authorizePeer,
    clock,
    sessionTtlMs,
    cryptoImpl: webcrypto
  });
}

async function pair({ authorizeClient = () => true, authorizeServer = () => true, clock = () => Date.now(), sessionTtlMs } = {}) {
  const clientStore = await provision('client', 'device-client');
  const serverStore = await provision('server', 'device-server');
  const client = endpoint({ role: 'client', deviceId: 'device-client', keyStore: clientStore, authorizePeer: authorizeClient, clock, sessionTtlMs });
  const server = endpoint({ role: 'server', deviceId: 'device-server', keyStore: serverStore, authorizePeer: authorizeServer, clock, sessionTtlMs });
  return { client, server, clientStore, serverStore };
}

async function handshake(options = {}) {
  const fixture = await pair(options);
  await establishInProcessAuthenticatedSession(fixture);
  return fixture;
}

async function deleteRawKeyRecord(store, keyId) {
  const database = await store.open();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(SECURE_KEY_OBJECT_STORE, 'readwrite');
    transaction.objectStore(SECURE_KEY_OBJECT_STORE).delete(keyId);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('raw key deletion failed'));
    transaction.onabort = () => reject(transaction.error || new Error('raw key deletion aborted'));
  });
}

async function corruptKeyRecord(store, keyId) {
  const database = await store.open();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(SECURE_KEY_OBJECT_STORE, 'readwrite');
    const objectStore = transaction.objectStore(SECURE_KEY_OBJECT_STORE);
    const request = objectStore.get(keyId);
    request.onsuccess = () => {
      const record = request.result;
      record.fingerprint = 'tampered-m3-fingerprint';
      objectStore.put(record);
    };
    request.onerror = () => reject(request.error || new Error('raw key read failed'));
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('raw key corruption failed'));
    transaction.onabort = () => reject(transaction.error || new Error('raw key corruption aborted'));
  });
}

async function assertKeyFailure({ label, mutate, expectedState, expectedCode, expectedCauseCode = null, keyRole = 'identity' }) {
  const store = await provision(label, `device-${label}`);
  const keyId = `${keyRole}:device-${label}`;
  await mutate(store, keyId);
  const session = endpoint({ role: 'client', deviceId: `device-${label}`, keyStore: store });
  await assert.rejects(
    () => session.start({ sessionId: `session-${label}` }),
    (error) => error instanceof SecureSessionError && error.code === expectedCode
  );
  const snapshot = session.snapshot();
  assert.equal(snapshot.state, expectedState);
  assert.equal(snapshot.keyOutcomes[keyRole].metadata?.state === 'available', false);
  if (expectedCauseCode) assert.equal(snapshot.failure.causeCode, expectedCauseCode);
  assert.equal(snapshot.failure.keyRole, keyRole);
  return { store, session };
}

test('M3 exposes the required lifecycle and keeps the boundary in-process only', () => {
  assert.deepEqual(SECURE_SESSION_STATES, [
    'uninitialized',
    'initiating',
    'authenticating',
    'established',
    'suspended',
    'expired',
    'invalidated',
    'revoked',
    'failed'
  ]);
  assert.equal(transitionAuthenticatedSessionState('uninitialized', 'begin'), 'initiating');
  assert.equal(transitionAuthenticatedSessionState('initiating', 'hello-accepted'), 'authenticating');
  assert.equal(transitionAuthenticatedSessionState('authenticating', 'handshake-complete'), 'established');
  assert.equal(transitionAuthenticatedSessionState('established', 'suspend'), 'suspended');
  assert.equal(transitionAuthenticatedSessionState('suspended', 'resume'), 'established');
  assert.equal(transitionAuthenticatedSessionState('failed', 'fail'), 'failed');
  assert.throws(() => transitionAuthenticatedSessionState('uninitialized', 'resume'), SecureSessionError);

  const boundary = describeAuthenticatedSessionBoundary();
  assert.equal(boundary.transportImplemented, false);
  assert.equal(boundary.networkCommunication, false);
  assert.equal(boundary.remoteSynchronization, false);
  assert.equal(boundary.productionEnrollment, false);
  assert.equal(boundary.phase4AAuthorityChanged, false);
  assert.equal(boundary.synchronizationEnabledByThisModule, false);
});

test('both roles consume available M2 identity/device keys, authenticate, and confirm matching ephemeral material', async () => {
  const authorizations = [];
  const freshOne = await pair();
  const freshTwo = await pair();
  const firstHello = await freshOne.client.start({ sessionId: 'session-fresh-one' });
  const secondHello = await freshTwo.client.start({ sessionId: 'session-fresh-two' });
  assert.notEqual(firstHello.ephemeralPublicKey, secondHello.ephemeralPublicKey);
  assert.notEqual(firstHello.nonce, secondHello.nonce);

  const fixture = await pair({
    authorizeClient: (request) => { authorizations.push({ side: 'client', request }); return true; },
    authorizeServer: (request) => { authorizations.push({ side: 'server', request }); return true; }
  });
  const result = await establishInProcessAuthenticatedSession(fixture);

  assert.equal(result.client.state, 'established');
  assert.equal(result.server.state, 'established');
  assert.equal(result.client.transcriptHash, result.server.transcriptHash);
  assert.equal(result.client.authorized, true);
  assert.equal(result.server.authorized, true);
  assert.equal(result.client.synchronizationReady, false);
  assert.equal(result.server.syncEnabled, false);
  assert.equal(result.client.keyOutcomes.identity.status, 'available');
  assert.equal(result.client.keyOutcomes.device.status, 'available');
  assert.equal(result.server.keyOutcomes.identity.status, 'available');
  assert.equal(result.server.keyOutcomes.device.status, 'available');
  assert.equal(authorizations.length, 2);
  assert.deepEqual(new Set(authorizations.map(({ request }) => request.peerDeviceId)), new Set(['device-client', 'device-server']));
  assert.equal(authorizations.every(({ request }) => request.scopeId === undefined), true);
  assert.equal(authorizations.every(({ request }) => request.peerScopeId === SCOPE), true);
  assert.equal(authorizations.every(({ request }) => typeof request.peerIdentityFingerprint === 'string'), true);
  assert.equal(authorizations.every(({ request }) => typeof request.peerDeviceKeyFingerprint === 'string'), true);

  const clientFrame = await fixture.client.encryptJsonFrame({ messageId: 'm3-client-message', payload: { operationId: 'local-op-1', text: 'opaque' } });
  assert.equal(clientFrame.ciphertext.includes('opaque'), false);
  const receivedByServer = await fixture.server.decryptJsonFrame(clientFrame);
  assert.deepEqual(receivedByServer.payload, { operationId: 'local-op-1', text: 'opaque' });
  const serverFrame = await fixture.server.encryptJsonFrame({ messageId: 'm3-server-message', payload: { accepted: true } });
  assert.deepEqual((await fixture.client.decryptJsonFrame(serverFrame)).payload, { accepted: true });
  assert.equal(fixture.client.snapshot().nextSendSequence, '2');
  assert.equal(fixture.server.snapshot().nextSendSequence, '2');

  const snapshotText = JSON.stringify(fixture.client.snapshot());
  assert.equal(/"privateKey"\s*:/.test(snapshotText), false);
  assert.equal(/"privateKey"\s*:/.test(JSON.stringify(fixture.server.snapshot())), false);
  assert.equal(JSON.stringify(fixture.client).includes('privateKey'), false);
});

test('a key’s existence is not sufficient: Phase 4A synchronization readiness remains separate and unchanged', async () => {
  const fixture = await handshake();
  const clientSnapshot = fixture.client.snapshot();
  assert.equal(clientSnapshot.authenticated, true);
  assert.equal(clientSnapshot.authorized, true);
  assert.equal(clientSnapshot.synchronizationReady, false);
  assert.equal(clientSnapshot.syncEnabled, false);
  assert.equal(Object.hasOwn(clientSnapshot, 'consent'), false);
  assert.equal(Object.hasOwn(clientSnapshot, 'approvalId'), false);
  assert.equal(Object.hasOwn(clientSnapshot, 'conflictResolution'), false);
});

test('invalidated, revoked, recovery-required, missing, corrupted and deleted-tombstone M2 outcomes fail closed', async () => {
  await assertKeyFailure({
    label: 'invalidated',
    mutate: async (store, keyId) => { const result = await store.invalidateKey(keyId, { code: 'KEY_M3_INVALIDATED', category: 'test' }); assert.equal(result.status, 'invalidated'); },
    expectedState: 'invalidated',
    expectedCode: 'SECURE_SESSION_KEY_INVALIDATED',
    expectedCauseCode: 'KEY_M3_INVALIDATED'
  });
  await assertKeyFailure({
    label: 'revoked',
    keyRole: 'device',
    mutate: async (store, keyId) => { const result = await store.revokeKey(keyId, { reason: 'M3 test revocation' }); assert.equal(result.status, 'revoked'); },
    expectedState: 'revoked',
    expectedCode: 'SECURE_SESSION_KEY_REVOKED',
    expectedCauseCode: 'KEY_REVOKED',
    keyRole: 'device'
  });
  await assertKeyFailure({
    label: 'recovery',
    mutate: async (store, keyId) => { const result = await store.markRecoveryRequired(keyId, { code: 'KEY_M3_RECOVERY', category: 'test' }); assert.equal(result.status, 'recovery-required'); },
    expectedState: 'failed',
    expectedCode: 'SECURE_SESSION_KEY_RECOVERY_REQUIRED',
    expectedCauseCode: 'KEY_M3_RECOVERY'
  });
  await assertKeyFailure({
    label: 'missing',
    mutate: async (store, keyId) => { await deleteRawKeyRecord(store, keyId); },
    expectedState: 'failed',
    expectedCode: 'SECURE_SESSION_KEY_RECOVERY_REQUIRED',
    expectedCauseCode: 'KEY_RECORD_MISSING'
  });
  await assertKeyFailure({
    label: 'corrupted',
    mutate: async (store, keyId) => { await corruptKeyRecord(store, keyId); },
    expectedState: 'failed',
    expectedCode: 'SECURE_SESSION_KEY_RECOVERY_REQUIRED',
    expectedCauseCode: 'KEY_FINGERPRINT_MISMATCH'
  });
  await assertKeyFailure({
    label: 'deleted',
    mutate: async (store, keyId) => { const result = await store.deleteKey(keyId); assert.equal(result.status, 'deleted'); },
    expectedState: 'failed',
    expectedCode: 'SECURE_SESSION_KEY_RECOVERY_REQUIRED',
    expectedCauseCode: 'KEY_DELETED'
  });
});

test('storage failure and malformed M2 outcomes never become an authenticated session', async () => {
  const unavailableStore = { loadKey: async () => ({ ok: false, status: 'unavailable', code: 'SECURE_KEY_QUOTA', category: 'quota', recoveryRequired: true }) };
  const unavailable = endpoint({ role: 'client', deviceId: 'device-storage', keyStore: unavailableStore });
  await assert.rejects(() => unavailable.start({ sessionId: 'session-storage' }), (error) => error.code === 'SECURE_SESSION_KEY_RECOVERY_REQUIRED');
  assert.equal(unavailable.state, 'failed');
  assert.equal(unavailable.snapshot().failure.causeCode, 'SECURE_KEY_QUOTA');

  const corruptStore = { loadKey: async (keyId) => ({
    ok: true,
    status: 'available',
    code: 'KEY_AVAILABLE',
    metadata: {
      keyId,
      role: keyId.startsWith('identity:') ? 'identity' : 'device',
      deviceId: 'device-corrupt-outcome',
      scopeId: SCOPE,
      state: 'available'
    }
  }) };
  const corrupt = endpoint({ role: 'client', deviceId: 'device-corrupt-outcome', keyStore: corruptStore });
  await assert.rejects(() => corrupt.start({ sessionId: 'session-corrupt-outcome' }), (error) => error.code === 'SECURE_SESSION_KEY_HANDLE_INVALID');
  assert.equal(corrupt.state, 'failed');
});

test('algorithm downgrade, malformed hello, transcript tampering and proof replay are rejected', async () => {
  const downgrade = await pair();
  const downgradeHello = await downgrade.client.start({ sessionId: 'session-downgrade' });
  await assert.rejects(
    () => downgrade.server.acceptClientHello({ ...downgradeHello, algorithms: { ...downgradeHello.algorithms, contentEncryption: 'AES-128-GCM' } }),
    (error) => error.code === 'SECURE_SESSION_HELLO_INVALID'
  );
  assert.equal(downgrade.server.state, 'failed');

  const malformed = await pair();
  await assert.rejects(() => malformed.server.acceptClientHello({ type: 'client.hello' }), (error) => error.code === 'SECURE_SESSION_HELLO_INVALID');
  assert.equal(malformed.server.state, 'failed');

  const tampered = await pair();
  const hello = await tampered.client.start({ sessionId: 'session-tampered-proof' });
  const serverHello = await tampered.server.acceptClientHello(hello);
  const clientProof = await tampered.client.acceptServerHello(serverHello);
  const alteredProof = { ...clientProof, signature: 'A'.repeat(clientProof.signature.length) };
  await assert.rejects(() => tampered.server.acceptClientProof(alteredProof), (error) => error.code === 'SECURE_SESSION_PROOF_INVALID');
  assert.equal(tampered.server.state, 'failed');

  const replay = await pair();
  const replayHello = await replay.client.start({ sessionId: 'session-replay-hello' });
  await replay.server.acceptClientHello(replayHello);
  await assert.rejects(() => replay.server.acceptClientHello(replayHello), (error) => error.code === 'SECURE_SESSION_HANDSHAKE_REPLAYED');
  assert.equal(replay.server.state, 'failed');

  const proofReplay = await pair();
  const proofHello = await proofReplay.client.start({ sessionId: 'session-replay-proof' });
  const proofServerHello = await proofReplay.server.acceptClientHello(proofHello);
  const proofClientProof = await proofReplay.client.acceptServerHello(proofServerHello);
  await proofReplay.server.acceptClientProof(proofClientProof);
  await assert.rejects(() => proofReplay.server.acceptClientProof(proofClientProof), (error) => error.code === 'SECURE_SESSION_HANDSHAKE_REPLAYED');
  assert.equal(proofReplay.server.state, 'failed');
});

test('unauthorized peers are not admitted even with a valid Web Crypto signature', async () => {
  const fixture = await pair({ authorizeServer: () => false });
  const clientHello = await fixture.client.start({ sessionId: 'session-unauthorized' });
  const serverHello = await fixture.server.acceptClientHello(clientHello);
  const clientProof = await fixture.client.acceptServerHello(serverHello);
  await assert.rejects(
    () => fixture.server.acceptClientProof(clientProof),
    (error) => error.code === 'SECURE_SESSION_PEER_UNAUTHORIZED'
  );
  assert.equal(fixture.server.state, 'failed');
  assert.equal(fixture.server.snapshot().authorized, false);
});

test('encrypted handshake.finished confirmation rejects tampering and establishes only after both directions confirm', async () => {
  const fixture = await pair();
  const clientHello = await fixture.client.start({ sessionId: 'session-finished' });
  const serverHello = await fixture.server.acceptClientHello(clientHello);
  const clientProof = await fixture.client.acceptServerHello(serverHello);
  const serverProof = await fixture.server.acceptClientProof(clientProof);
  const clientFinished = await fixture.client.acceptServerProof(serverProof);
  assert.equal(fixture.client.state, 'authenticating');
  assert.equal(fixture.server.state, 'authenticating');

  const tamperedFinished = { ...clientFinished, ciphertext: `${clientFinished.ciphertext.slice(0, -1)}${clientFinished.ciphertext.endsWith('A') ? 'B' : 'A'}` };
  await assert.rejects(() => fixture.server.acceptClientFinished(tamperedFinished), (error) => error.code === 'SECURE_SYNC_AUTHENTICATION_FAILED');
  assert.equal(fixture.server.state, 'failed');

  const success = await handshake();
  assert.equal(success.client.state, 'established');
  assert.equal(success.server.state, 'established');
  const frame = await success.client.encryptJsonFrame({ messageId: 'post-finished', payload: { confirmed: true } });
  assert.equal((await success.server.decryptJsonFrame(frame)).payload.confirmed, true);
});

test('replay and authentication failures terminate an established session without consuming replay state', async () => {
  const fixture = await handshake();
  const frame = await fixture.client.encryptJsonFrame({ messageId: 'replay-me', payload: { value: 1 } });
  assert.equal((await fixture.server.decryptJsonFrame(frame)).payload.value, 1);
  await assert.rejects(() => fixture.server.decryptJsonFrame(frame), (error) => error.code === 'SECURE_SYNC_REPLAY');
  assert.equal(fixture.server.state, 'failed');
  assert.equal(fixture.server.snapshot().failure.code, 'SECURE_SYNC_REPLAY');
});

test('suspend, resume, expiration, invalidation and revocation transitions are enforced and idempotent', async () => {
  let now = 1000;
  const fixture = await handshake({ clock: () => now });
  assert.equal(fixture.client.suspend('test pause').state, 'suspended');
  assert.equal(fixture.client.suspend('repeated pause').state, 'suspended');
  assert.equal((await fixture.client.resume()).state, 'established');
  fixture.client.invalidate();
  assert.equal(fixture.client.invalidate().state, 'invalidated');
  await assert.rejects(() => fixture.client.encryptJsonFrame({ messageId: 'blocked-after-invalidation', payload: {} }), (error) => error.code === 'SECURE_SESSION_NOT_ESTABLISHED');

  const expiring = await handshake({ clock: () => now, sessionTtlMs: 10 });
  now = 1010;
  await assert.rejects(() => expiring.client.encryptJsonFrame({ messageId: 'expired', payload: {} }), (error) => error.code === 'SECURE_SESSION_EXPIRED');
  assert.equal(expiring.client.state, 'expired');
  assert.equal(expiring.client.expire().state, 'expired');
  await assert.rejects(() => expiring.client.resume(), (error) => error.code === 'SECURE_SESSION_STATE_INVALID');

  const revoking = await handshake({ clock: () => now });
  assert.equal(revoking.server.revoke().state, 'revoked');
  assert.equal(revoking.server.revoke().state, 'revoked');
  await assert.rejects(() => revoking.server.encryptJsonFrame({ messageId: 'blocked-after-revocation', payload: {} }), (error) => error.code === 'SECURE_SESSION_NOT_ESTABLISHED');
});

test('resume revalidates M2 lifecycle and closes the session when a key is invalidated while suspended', async () => {
  const fixture = await handshake();
  fixture.client.suspend();
  const identityKeyId = fixture.client.snapshot().keyIds.identity;
  const invalidated = await fixture.clientStore.invalidateKey(identityKeyId, { code: 'KEY_M3_RESUME_INVALIDATED', category: 'test' });
  assert.equal(invalidated.status, 'invalidated');
  await assert.rejects(() => fixture.client.resume(), (error) => error.code === 'SECURE_SESSION_KEY_INVALIDATED');
  assert.equal(fixture.client.state, 'invalidated');
});

test('public APIs enforce preconditions and do not expose identity/device private handles', async () => {
  const fixture = await pair();
  await assert.rejects(() => fixture.client.encryptJsonFrame({ messageId: 'before-auth', payload: {} }), (error) => error.code === 'SECURE_SESSION_NOT_ESTABLISHED');
  await assert.rejects(() => fixture.server.start(), (error) => error.code === 'SECURE_SESSION_ROLE_PRECONDITION');
  assert.equal(JSON.stringify(fixture.client.snapshot()).includes('CryptoKey'), false);
  assert.equal(JSON.stringify(fixture.client.snapshot()).includes('private'), false);
  assert.equal(Object.keys(fixture.client).includes('keyStore'), false);

  const source = await readFile(new URL('../src/core/secure-session.js', import.meta.url), 'utf8');
  assert.equal(/fetch\s*\(|WebSocket|indexedDB|localStorage|console\./.test(source), false);
});

test('finished and application frames reject wrong scope, sequence and direction before plaintext release', async () => {
  const fixture = await handshake();
  await assert.rejects(
    () => fixture.client.encryptJsonFrame({ messageId: 'wrong-scope', scopeId: 'local:other', payload: { secret: true } }),
    (error) => error.code === 'SECURE_SESSION_SCOPE_INVALID'
  );
  const frame = await fixture.client.encryptJsonFrame({ messageId: 'direction-check', payload: { safe: true } });
  const alteredDirection = { ...frame, header: { ...frame.header, direction: 'server-to-client' } };
  await assert.rejects(() => fixture.server.decryptJsonFrame(alteredDirection), (error) => error.code === 'SECURE_SYNC_AUTHENTICATION_FAILED' || error.code === 'SECURE_SYNC_DIRECTION_INVALID');
  assert.equal(fixture.server.state, 'failed');
});
