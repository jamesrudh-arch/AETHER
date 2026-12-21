import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';

import {
  SECURE_SYNC_ALGORITHMS,
  SecureSyncError,
  createHandshakeProof,
  createHandshakeTranscript,
  createReplayWindow,
  decryptSecureJsonFrame,
  deriveFrameNonce,
  deriveSessionKeys,
  encryptSecureJsonFrame,
  evaluateReplaySequence,
  exportPublicKey,
  fingerprintPublicKey,
  generateEphemeralKeyPair,
  generateIdentityKeyPair,
  importEphemeralPublicKey,
  verifyHandshakeProof,
  validateSecureFrame,
  describeSecureSyncBoundary
} from '../src/core/secure-sync.js';

const cryptoImpl = webcrypto;
const ALGORITHMS = Object.freeze({
  identitySignature: SECURE_SYNC_ALGORITHMS.identitySignature,
  ephemeralAgreement: SECURE_SYNC_ALGORITHMS.ephemeralAgreement,
  keyDerivation: SECURE_SYNC_ALGORITHMS.keyDerivation,
  contentEncryption: SECURE_SYNC_ALGORITHMS.contentEncryption,
  digest: SECURE_SYNC_ALGORITHMS.digest
});

async function sessionFixture() {
  const clientIdentity = await generateIdentityKeyPair({ cryptoImpl });
  const serverIdentity = await generateIdentityKeyPair({ cryptoImpl });
  const clientEphemeral = await generateEphemeralKeyPair({ cryptoImpl });
  const serverEphemeral = await generateEphemeralKeyPair({ cryptoImpl });
  const sessionId = 'session-test-1';
  const clientHello = {
    type: 'client.hello',
    protocol: 'aether.secure-sync',
    version: 1,
    sessionId,
    deviceId: 'device-client',
    nonce: 'client-nonce-fixture',
    ephemeralPublicKey: clientEphemeral.publicKeySpki,
    algorithms: ALGORITHMS
  };
  const serverHello = {
    type: 'server.hello',
    protocol: 'aether.secure-sync',
    version: 1,
    sessionId,
    deviceId: 'device-server',
    nonce: 'server-nonce-fixture',
    ephemeralPublicKey: serverEphemeral.publicKeySpki,
    algorithms: ALGORITHMS
  };
  const transcript = createHandshakeTranscript({ sessionId, clientHello, serverHello });
  const [importedClientEphemeral, importedServerEphemeral] = await Promise.all([
    importEphemeralPublicKey(clientEphemeral.publicKeySpki, { cryptoImpl }),
    importEphemeralPublicKey(serverEphemeral.publicKeySpki, { cryptoImpl })
  ]);
  const [clientProof, serverProof] = await Promise.all([
    createHandshakeProof({ role: 'client', identityKeyPair: clientIdentity, transcript, cryptoImpl }),
    createHandshakeProof({ role: 'server', identityKeyPair: serverIdentity, transcript, cryptoImpl })
  ]);
  const [clientSession, serverSession] = await Promise.all([
    deriveSessionKeys({
      role: 'client',
      deviceId: 'device-client',
      peerDeviceId: 'device-server',
      privateKey: clientEphemeral.privateKey,
      peerPublicKey: importedServerEphemeral,
      transcript,
      cryptoImpl
    }),
    deriveSessionKeys({
      role: 'server',
      deviceId: 'device-server',
      peerDeviceId: 'device-client',
      privateKey: serverEphemeral.privateKey,
      peerPublicKey: importedClientEphemeral,
      transcript,
      cryptoImpl
    })
  ]);
  return { clientIdentity, serverIdentity, clientEphemeral, serverEphemeral, transcript, clientProof, serverProof, clientSession, serverSession };
}

test('identity and ephemeral keys use Web Crypto P-256 and keep private keys non-extractable', async () => {
  const identity = await generateIdentityKeyPair({ cryptoImpl });
  const ephemeral = await generateEphemeralKeyPair({ cryptoImpl });
  assert.equal(identity.algorithm, 'ECDSA-P256-SHA256');
  assert.equal(ephemeral.algorithm, 'ECDH-P256');
  assert.equal(identity.privateKey.extractable, false);
  assert.equal(ephemeral.privateKey.extractable, false);
  assert.equal(identity.publicKeySpki, await exportPublicKey(identity.publicKey, { cryptoImpl }));
  assert.equal(identity.fingerprint, await fingerprintPublicKey(identity.publicKeySpki, { cryptoImpl }));
  await assert.rejects(() => cryptoImpl.subtle.exportKey('pkcs8', identity.privateKey));
  await assert.rejects(() => cryptoImpl.subtle.exportKey('pkcs8', ephemeral.privateKey));
});

test('handshake proofs bind the authenticated identity to the complete transcript and role', async () => {
  const fixture = await sessionFixture();
  assert.deepEqual(
    (await verifyHandshakeProof({
      proof: fixture.clientProof,
      transcript: fixture.transcript,
      expectedRole: 'client',
      expectedFingerprint: fixture.clientIdentity.fingerprint,
      cryptoImpl
    })).ok,
    true
  );
  assert.deepEqual(
    (await verifyHandshakeProof({
      proof: fixture.serverProof,
      transcript: fixture.transcript,
      expectedRole: 'server',
      expectedFingerprint: fixture.serverIdentity.fingerprint,
      cryptoImpl
    })).ok,
    true
  );
  const alteredTranscript = createHandshakeTranscript({
    sessionId: fixture.transcript.sessionId,
    clientHello: { ...fixture.transcript.clientHello, nonce: 'different-nonce-12' },
    serverHello: fixture.transcript.serverHello
  });
  assert.equal((await verifyHandshakeProof({ proof: fixture.clientProof, transcript: alteredTranscript, expectedRole: 'client', cryptoImpl })).ok, false);
  assert.equal((await verifyHandshakeProof({ proof: fixture.clientProof, transcript: fixture.transcript, expectedRole: 'server', cryptoImpl })).code, 'SECURE_SYNC_HANDSHAKE_BINDING_FAILED');
  assert.equal((await verifyHandshakeProof({ proof: fixture.clientProof, transcript: fixture.transcript, expectedRole: 'client', expectedFingerprint: fixture.serverIdentity.fingerprint, cryptoImpl })).code, 'SECURE_SYNC_IDENTITY_NOT_AUTHORIZED');
  assert.throws(
    () => createHandshakeTranscript({
      sessionId: fixture.transcript.sessionId,
      clientHello: { ...fixture.transcript.clientHello, algorithms: { ...ALGORITHMS, contentEncryption: 'AES-128-GCM' } },
      serverHello: fixture.transcript.serverHello
    }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_ALGORITHM_INVALID'
  );
});

test('both authenticated roles derive interoperable directional session keys', async () => {
  const fixture = await sessionFixture();
  const clientFrame = await encryptSecureJsonFrame({
    session: fixture.clientSession,
    sequence: '0',
    messageId: 'message-client-0',
    scopeId: 'scope-test',
    payload: { operationId: 'operation-1', text: 'encrypted sync payload' },
    cryptoImpl
  });
  const result = await decryptSecureJsonFrame({
    session: fixture.serverSession,
    frame: clientFrame,
    replayWindow: createReplayWindow(),
    expectedScopeId: 'scope-test',
    expectedSchemaVersion: 1,
    cryptoImpl
  });
  assert.deepEqual(result.payload, { operationId: 'operation-1', text: 'encrypted sync payload' });
  assert.equal(result.header.senderDeviceId, 'device-client');
  assert.equal(result.replayWindow.highestSequence, '0');

  const serverFrame = await encryptSecureJsonFrame({
    session: fixture.serverSession,
    sequence: '0',
    messageId: 'message-server-0',
    scopeId: 'scope-test',
    payload: { acknowledged: 'operation-1' },
    cryptoImpl
  });
  const serverResult = await decryptSecureJsonFrame({
    session: fixture.clientSession,
    frame: serverFrame,
    replayWindow: createReplayWindow(),
    expectedScopeId: 'scope-test',
    cryptoImpl
  });
  assert.deepEqual(serverResult.payload, { acknowledged: 'operation-1' });
});

test('frame encryption binds scope, direction, sequence and schema as authenticated metadata', async () => {
  const fixture = await sessionFixture();
  const frame = await encryptSecureJsonFrame({
    session: fixture.clientSession,
    sequence: '4',
    messageId: 'message-bind-4',
    scopeId: 'scope-test',
    schemaVersion: 1,
    payload: { safe: true },
    cryptoImpl
  });
  assert.equal(validateSecureFrame(frame).valid, true);
  assert.equal(frame.ciphertext.includes('safe'), false);
  assert.notDeepEqual(deriveFrameNonce(fixture.clientSession.sendNoncePrefix, '4'), deriveFrameNonce(fixture.clientSession.sendNoncePrefix, '5'));

  const alteredScope = { ...frame, header: { ...frame.header, scopeId: 'scope-other' } };
  await assert.rejects(
    () => decryptSecureJsonFrame({ session: fixture.serverSession, frame: alteredScope, replayWindow: createReplayWindow(), cryptoImpl }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_AUTHENTICATION_FAILED'
  );
  const alteredDirection = { ...frame, header: { ...frame.header, direction: 'server-to-client' } };
  await assert.rejects(
    () => decryptSecureJsonFrame({ session: fixture.serverSession, frame: alteredDirection, replayWindow: createReplayWindow(), cryptoImpl }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_DIRECTION_INVALID'
  );
});

test('failed authentication does not consume a replay sequence, while a valid frame does', async () => {
  const fixture = await sessionFixture();
  const frame = await encryptSecureJsonFrame({
    session: fixture.clientSession,
    sequence: '7',
    messageId: 'message-auth-7',
    scopeId: 'scope-test',
    payload: { retryable: true },
    cryptoImpl
  });
  const tampered = { ...frame, header: { ...frame.header, messageId: 'message-auth-tampered' } };
  const initialWindow = createReplayWindow();
  await assert.rejects(
    () => decryptSecureJsonFrame({ session: fixture.serverSession, frame: tampered, replayWindow: initialWindow, cryptoImpl }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_AUTHENTICATION_FAILED'
  );
  const result = await decryptSecureJsonFrame({ session: fixture.serverSession, frame, replayWindow: initialWindow, cryptoImpl });
  assert.equal(result.replayWindow.highestSequence, '7');
});

test('replay protection accepts bounded out-of-order delivery and rejects duplicates and stale frames', async () => {
  let window = createReplayWindow({ windowSize: 8 });
  let result = evaluateReplaySequence(window, '2');
  assert.equal(result.accepted, true);
  window = result.nextWindow;
  result = evaluateReplaySequence(window, '5');
  assert.equal(result.reason, 'advanced');
  window = result.nextWindow;
  result = evaluateReplaySequence(window, '3');
  assert.equal(result.reason, 'out-of-order');
  window = result.nextWindow;
  assert.equal(evaluateReplaySequence(window, '3').reason, 'replay');
  result = evaluateReplaySequence(window, '12');
  assert.equal(result.accepted, true);
  assert.equal(evaluateReplaySequence(result.nextWindow, '4').reason, 'stale-sequence');
});

test('peer and session bindings reject unauthorized devices before plaintext release', async () => {
  const fixture = await sessionFixture();
  const frame = await encryptSecureJsonFrame({
    session: fixture.clientSession,
    sequence: '0',
    messageId: 'message-peer-0',
    scopeId: 'scope-test',
    payload: { secret: 'never released' },
    cryptoImpl
  });
  const alteredSender = { ...frame, header: { ...frame.header, senderDeviceId: 'device-unknown' } };
  await assert.rejects(
    () => decryptSecureJsonFrame({ session: fixture.serverSession, frame: alteredSender, replayWindow: createReplayWindow(), cryptoImpl }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_PEER_INVALID'
  );
  const alteredSession = { ...frame, header: { ...frame.header, sessionId: 'session-other' } };
  await assert.rejects(
    () => decryptSecureJsonFrame({ session: fixture.serverSession, frame: alteredSession, replayWindow: createReplayWindow(), cryptoImpl }),
    (error) => error instanceof SecureSyncError && error.code === 'SECURE_SYNC_SESSION_BINDING_FAILED'
  );
});

test('secure-sync crypto core has no network, browser-storage or logging capability', async () => {
  const source = await readFile(new URL('../src/core/secure-sync.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(?:fetch|WebSocket|EventSource|XMLHttpRequest)\s*\(/iu);
  assert.doesNotMatch(source, /localStorage|indexedDB|console\.(?:log|error|warn)/iu);
  assert.equal(describeSecureSyncBoundary().transportImplemented, false);
  assert.equal(describeSecureSyncBoundary().persistentKeyStoreImplemented, true);
  assert.equal(describeSecureSyncBoundary().persistentKeyStoreEvidence, 'LOCAL_CONTRACT_ONLY');
});
