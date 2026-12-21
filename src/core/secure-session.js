import {
  SECURE_SYNC_ALGORITHMS,
  SECURE_SYNC_PROTOCOL,
  SECURE_SYNC_VERSION,
  SecureSyncError,
  createHandshakeProof,
  createHandshakeTranscript,
  createReplayWindow,
  decryptSecureJsonFrame,
  deriveSessionKeys,
  encryptSecureJsonFrame,
  generateEphemeralKeyPair,
  importEphemeralPublicKey,
  verifyHandshakeProof
} from './secure-sync.js';

export const SECURE_SESSION_STATES = Object.freeze([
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

export const SECURE_SESSION_ROLES = Object.freeze(['client', 'server']);
export const SECURE_SESSION_FINISHED_TYPE = 'handshake.finished';
export const SECURE_SESSION_FRAME_SCHEMA_VERSION = 1;
export const SECURE_SESSION_DEFAULT_TTL_MS = 5 * 60 * 1000;
export const SECURE_SESSION_MAX_TTL_MS = 24 * 60 * 60 * 1000;

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/u;
const HANDSHAKE_NONCE_BYTES = 16;
const FINISHED_SEQUENCE = '0';
const FIRST_APPLICATION_SEQUENCE = 1n;
const TERMINAL_STATES = new Set(['expired', 'invalidated', 'revoked', 'failed']);
const ACTIVE_STATES = new Set(['initiating', 'authenticating', 'established', 'suspended']);
const SAFE_KEY_METADATA_FIELDS = Object.freeze([
  'keyId',
  'role',
  'deviceId',
  'scopeId',
  'algorithm',
  'state',
  'generation',
  'publicKeySpki',
  'fingerprint',
  'privateKeyExtractable',
  'createdAt',
  'updatedAt',
  'revokedAt',
  'invalidatedAt',
  'recoveryRequiredAt',
  'failureCode',
  'failureCategory'
]);

const STATE_TRANSITIONS = Object.freeze({
  uninitialized: Object.freeze({
    begin: 'initiating',
    'begin-responder': 'initiating'
  }),
  initiating: Object.freeze({
    'hello-accepted': 'authenticating',
    fail: 'failed',
    expire: 'expired',
    invalidate: 'invalidated',
    revoke: 'revoked'
  }),
  authenticating: Object.freeze({
    'proof-progress': 'authenticating',
    'handshake-complete': 'established',
    fail: 'failed',
    expire: 'expired',
    invalidate: 'invalidated',
    revoke: 'revoked'
  }),
  established: Object.freeze({
    suspend: 'suspended',
    expire: 'expired',
    invalidate: 'invalidated',
    revoke: 'revoked',
    fail: 'failed'
  }),
  suspended: Object.freeze({
    resume: 'established',
    expire: 'expired',
    invalidate: 'invalidated',
    revoke: 'revoked',
    fail: 'failed'
  }),
  expired: Object.freeze({}),
  invalidated: Object.freeze({}),
  revoked: Object.freeze({}),
  failed: Object.freeze({})
});

export class SecureSessionError extends Error {
  constructor(message, code = 'SECURE_SESSION_INVALID', { category = 'session', causeCode = null, state = null, keyRole = null } = {}) {
    super(message);
    this.name = 'SecureSessionError';
    this.code = code;
    this.category = category;
    if (causeCode) this.causeCode = causeCode;
    if (state) this.state = state;
    if (keyRole) this.keyRole = keyRole;
  }
}

function getCrypto(cryptoImpl) {
  const implementation = cryptoImpl || globalThis.crypto;
  if (!implementation?.subtle || typeof implementation.getRandomValues !== 'function') {
    throw new SecureSessionError('Web Crypto API is required', 'SECURE_SESSION_CRYPTO_UNAVAILABLE', { category: 'crypto' });
  }
  return implementation;
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function requireIdentifier(value, label) {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throw new SecureSessionError(`${label} is invalid`, 'SECURE_SESSION_IDENTIFIER_INVALID', { category: 'input' });
  }
  return value;
}

function requireRole(role) {
  if (!SECURE_SESSION_ROLES.includes(role)) {
    throw new SecureSessionError('session role is invalid', 'SECURE_SESSION_ROLE_INVALID', { category: 'input' });
  }
  return role;
}

function requireState(state) {
  if (!SECURE_SESSION_STATES.includes(state)) {
    throw new SecureSessionError('session state is invalid', 'SECURE_SESSION_STATE_INVALID', { category: 'input' });
  }
  return state;
}

function base64UrlEncode(bytes) {
  const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let index = 0; index < value.length; index += 1) binary += String.fromCharCode(value[index]);
  const encoded = typeof globalThis.btoa === 'function'
    ? globalThis.btoa(binary)
    : globalThis.Buffer?.from(value).toString('base64');
  if (!encoded) throw new SecureSessionError('base64 encoder is unavailable', 'SECURE_SESSION_ENCODING_UNAVAILABLE', { category: 'crypto' });
  return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

function base64UrlDecode(value, label) {
  if (typeof value !== 'string' || !BASE64URL_PATTERN.test(value) || value.length % 4 === 1) {
    throw new SecureSessionError(`${label} is invalid`, 'SECURE_SESSION_ENCODING_INVALID', { category: 'protocol' });
  }
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  try {
    if (typeof globalThis.atob === 'function') {
      const binary = globalThis.atob(padded);
      const output = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) output[index] = binary.charCodeAt(index);
      return output;
    }
    if (globalThis.Buffer) return new Uint8Array(globalThis.Buffer.from(padded, 'base64'));
  } catch {
    // Fall through to the stable protocol error below.
  }
  throw new SecureSessionError(`${label} is invalid`, 'SECURE_SESSION_ENCODING_INVALID', { category: 'protocol' });
}

function randomBytes(crypto, length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomSessionId(crypto) {
  if (typeof crypto.randomUUID === 'function') return `session-${crypto.randomUUID()}`;
  return `session-${[...randomBytes(crypto, 16)].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function sameAlgorithms(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === Object.keys(SECURE_SYNC_ALGORITHMS).length
    && Object.entries(SECURE_SYNC_ALGORITHMS).every(([key, expected]) => value[key] === expected);
}

function publicMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return null;
  const safe = {};
  for (const field of SAFE_KEY_METADATA_FIELDS) {
    if (Object.hasOwn(metadata, field)) safe[field] = metadata[field];
  }
  return safe.keyId ? safe : null;
}

function publicKeyOutcome(outcome) {
  if (!outcome || typeof outcome !== 'object') return { status: 'corrupt-outcome', code: 'SECURE_SESSION_KEY_OUTCOME_INVALID' };
  return {
    ok: outcome.ok === true,
    status: typeof outcome.status === 'string' ? outcome.status : 'unknown',
    code: typeof outcome.code === 'string' ? outcome.code : 'SECURE_SESSION_KEY_OUTCOME_INVALID',
    category: typeof outcome.category === 'string' ? outcome.category : null,
    recoveryRequired: outcome.recoveryRequired === true,
    metadata: publicMetadata(outcome.metadata)
  };
}

function timestamp(clock) {
  const value = Number(clock());
  if (!Number.isFinite(value)) throw new SecureSessionError('session clock is invalid', 'SECURE_SESSION_CLOCK_INVALID', { category: 'input' });
  return value;
}

function activeOrThrow(state, code = 'SECURE_SESSION_STATE_INVALID') {
  if (!ACTIVE_STATES.has(state)) {
    throw new SecureSessionError(`session is not active in ${state}`, code, { category: 'state', state });
  }
}

function protocolError(message, code = 'SECURE_SESSION_HANDSHAKE_INVALID') {
  return new SecureSessionError(message, code, { category: 'protocol' });
}

function keyError(message, code, details = {}) {
  return new SecureSessionError(message, code, { category: 'key', ...details });
}

function invalidTransition(current, event) {
  return new SecureSessionError(`session transition ${current}:${event} is not permitted`, 'SECURE_SESSION_TRANSITION_INVALID', { category: 'state', state: current });
}

/**
 * Public transition guard used by the session object and lifecycle fixtures.
 * Terminal states are intentionally not reusable for a new handshake.
 */
export function transitionAuthenticatedSessionState(current, event) {
  requireState(current);
  if (typeof event !== 'string' || !event) throw new SecureSessionError('session transition event is required', 'SECURE_SESSION_EVENT_INVALID', { category: 'input' });
  const next = STATE_TRANSITIONS[current]?.[event];
  if (next) return next;
  if (current === 'expired' && event === 'expire') return current;
  if (current === 'invalidated' && event === 'invalidate') return current;
  if (current === 'revoked' && event === 'revoke') return current;
  if (current === 'failed' && event === 'fail') return current;
  if (current === 'established' && event === 'resume') return current;
  if (current === 'suspended' && event === 'suspend') return current;
  throw invalidTransition(current, event);
}

function validateHello(message, expectedType, expectedSessionId = null) {
  const errors = [];
  if (!message || typeof message !== 'object' || Array.isArray(message)) errors.push('hello must be an object');
  const allowedFields = expectedType === 'client.hello'
    ? ['type', 'protocol', 'version', 'sessionId', 'deviceId', 'nonce', 'ephemeralPublicKey', 'algorithms', 'identityKeyFingerprint', 'deviceKeyFingerprint', 'requestedScope']
    : ['type', 'protocol', 'version', 'sessionId', 'deviceId', 'nonce', 'ephemeralPublicKey', 'algorithms', 'identityKeyFingerprint', 'deviceKeyFingerprint', 'scope'];
  if (message && typeof message === 'object' && Object.keys(message).some((field) => !allowedFields.includes(field))) errors.push('hello contains unsupported fields');
  if (message?.type !== expectedType || message?.protocol !== SECURE_SYNC_PROTOCOL || message?.version !== SECURE_SYNC_VERSION) errors.push('hello protocol binding is invalid');
  if (message?.protocol !== SECURE_SYNC_PROTOCOL) errors.push('hello protocol is invalid');
  if (message?.version !== SECURE_SYNC_VERSION) errors.push('hello version is unsupported');
  if (expectedSessionId !== null && message?.sessionId !== expectedSessionId) errors.push('hello session binding is invalid');
  if (typeof message?.sessionId !== 'string' || !IDENTIFIER_PATTERN.test(message.sessionId)) errors.push('hello sessionId is invalid');
  if (typeof message?.deviceId !== 'string' || !IDENTIFIER_PATTERN.test(message.deviceId)) errors.push('hello deviceId is invalid');
  try {
    const nonce = base64UrlDecode(message?.nonce, 'hello nonce');
    if (nonce.byteLength < HANDSHAKE_NONCE_BYTES) errors.push('hello nonce is too short');
  } catch {
    errors.push('hello nonce is invalid');
  }
  try {
    const ephemeral = base64UrlDecode(message?.ephemeralPublicKey, 'hello ephemeral public key');
    if (ephemeral.byteLength < 32) errors.push('hello ephemeral public key is invalid');
  } catch {
    errors.push('hello ephemeral public key is invalid');
  }
  if (!sameAlgorithms(message?.algorithms)) errors.push('hello algorithm suite is unsupported');
  if (typeof message?.identityKeyFingerprint !== 'string') errors.push('hello identity fingerprint is missing');
  else {
    try {
      if (base64UrlDecode(message.identityKeyFingerprint, 'hello identity fingerprint').byteLength !== 32) errors.push('hello identity fingerprint is invalid');
    } catch {
      errors.push('hello identity fingerprint is invalid');
    }
  }
  if (typeof message?.deviceKeyFingerprint !== 'string') errors.push('hello device fingerprint is missing');
  else {
    try {
      if (base64UrlDecode(message.deviceKeyFingerprint, 'hello device fingerprint').byteLength !== 32) errors.push('hello device fingerprint is invalid');
    } catch {
      errors.push('hello device fingerprint is invalid');
    }
  }
  if (expectedType === 'client.hello') {
    if (typeof message?.requestedScope !== 'string' || !IDENTIFIER_PATTERN.test(message.requestedScope)) errors.push('requested scope is invalid');
    if (Object.hasOwn(message, 'scope')) errors.push('client hello cannot contain server scope');
  } else {
    if (typeof message?.scope !== 'string' || !IDENTIFIER_PATTERN.test(message.scope)) errors.push('server scope is invalid');
    if (Object.hasOwn(message, 'requestedScope')) errors.push('server hello cannot contain requested scope');
  }
  if (errors.length) throw protocolError(`${expectedType} is invalid`, 'SECURE_SESSION_HELLO_INVALID');
  return message;
}

function validateProof(proof, expectedRole, sessionId) {
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) throw protocolError('handshake proof is invalid');
  const allowedFields = ['protocol', 'version', 'purpose', 'role', 'sessionId', 'transcriptHash', 'identityKeyFingerprint', 'identityPublicKey', 'signature'];
  if (Object.keys(proof).some((field) => !allowedFields.includes(field))) throw protocolError('handshake proof contains unsupported fields');
  if (proof.protocol !== SECURE_SYNC_PROTOCOL || proof.version !== SECURE_SYNC_VERSION || proof.purpose !== 'handshake-authentication') throw protocolError('handshake proof protocol binding is invalid');
  if (proof.role !== expectedRole || proof.sessionId !== sessionId) throw protocolError('handshake proof role or session binding is invalid', 'SECURE_SESSION_PROOF_BINDING_FAILED');
  for (const [field, label] of [['identityPublicKey', 'identity public key'], ['identityKeyFingerprint', 'identity fingerprint'], ['transcriptHash', 'transcript hash'], ['signature', 'signature']]) {
    if (typeof proof[field] !== 'string' || proof[field].length < 1 || proof[field].length > 4096) throw protocolError(`${label} is invalid`);
  }
  try {
    if (base64UrlDecode(proof.identityKeyFingerprint, 'identity fingerprint').byteLength !== 32) throw new Error('fingerprint length');
    if (base64UrlDecode(proof.transcriptHash, 'transcript hash').byteLength !== 32) throw new Error('transcript hash length');
    if (base64UrlDecode(proof.signature, 'signature').byteLength < 32) throw new Error('signature length');
    base64UrlDecode(proof.identityPublicKey, 'identity public key');
  } catch {
    throw protocolError('handshake proof encoding is invalid');
  }
  return proof;
}

function keyFailureFor(role, outcome) {
  const safe = publicKeyOutcome(outcome);
  if (safe.status === 'invalidated' || safe.metadata?.state === 'invalidated') {
    return { stateEvent: 'invalidate', error: keyError(`${role} key is invalidated`, 'SECURE_SESSION_KEY_INVALIDATED', { causeCode: safe.code, keyRole: role }) };
  }
  if (safe.status === 'revoked' || safe.metadata?.state === 'revoked') {
    return { stateEvent: 'revoke', error: keyError(`${role} key is revoked`, 'SECURE_SESSION_KEY_REVOKED', { causeCode: safe.code, keyRole: role }) };
  }
  return { stateEvent: 'fail', error: keyError(`${role} key is unavailable or requires recovery`, 'SECURE_SESSION_KEY_RECOVERY_REQUIRED', { causeCode: safe.code, keyRole: role }) };
}

function expectedKeyState(outcome, role, deviceId, scopeId) {
  const safe = publicKeyOutcome(outcome);
  if (safe.status !== 'available' || safe.ok !== true || safe.metadata?.state !== 'available') {
    return keyFailureFor(role, safe);
  }
  if (safe.metadata.role !== role || safe.metadata.deviceId !== deviceId || safe.metadata.scopeId !== scopeId) {
    return { stateEvent: 'fail', error: keyError(`${role} key metadata is not bound to this endpoint`, 'SECURE_SESSION_KEY_BINDING_FAILED', { causeCode: 'KEY_METADATA_BINDING_FAILED', keyRole: role }) };
  }
  if (!outcome.privateKey || outcome.privateKey.type !== 'private' || outcome.privateKey.extractable !== false) {
    return { stateEvent: 'fail', error: keyError(`${role} key handle is not a non-extractable private key`, 'SECURE_SESSION_KEY_HANDLE_INVALID', { causeCode: 'KEY_PRIVATE_KEY_INVALID', keyRole: role }) };
  }
  return null;
}

function finishedPayload({ role, sessionId, transcriptHash, identityKeyFingerprint, deviceId }) {
  return {
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    type: SECURE_SESSION_FINISHED_TYPE,
    sessionId,
    role,
    transcriptHash,
    identityKeyFingerprint,
    deviceId
  };
}

function validateFinishedPayload(payload, { expectedRole, sessionId, transcriptHash, identityKeyFingerprint, deviceId }) {
  const allowedFields = ['protocol', 'version', 'type', 'sessionId', 'role', 'transcriptHash', 'identityKeyFingerprint', 'deviceId'];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || Object.keys(payload).some((field) => !allowedFields.includes(field))
    || payload.protocol !== SECURE_SYNC_PROTOCOL
    || payload.version !== SECURE_SYNC_VERSION
    || payload.type !== SECURE_SESSION_FINISHED_TYPE
    || payload.sessionId !== sessionId
    || payload.role !== expectedRole
    || payload.transcriptHash !== transcriptHash
    || payload.identityKeyFingerprint !== identityKeyFingerprint
    || payload.deviceId !== deviceId) {
    throw protocolError('handshake finished confirmation is invalid', 'SECURE_SESSION_FINISHED_INVALID');
  }
  return payload;
}

function safeFailure(error, fallbackCode, category = 'session') {
  if (error instanceof SecureSessionError) return error;
  if (error instanceof SecureSyncError) return new SecureSessionError('secure protocol operation failed', error.code || fallbackCode, { category, causeCode: error.code || null });
  return new SecureSessionError('secure session operation failed', fallbackCode, { category });
}

/**
 * An in-process authenticated endpoint. It composes the reviewed M1 Web Crypto
 * primitives and consumes M2 key-store outcomes. It deliberately has no
 * transport, persistence, synchronization or enrollment capability.
 */
export class AuthenticatedSessionEndpoint {
  #keyStore;
  #crypto;
  #authorizePeer;
  #clock;
  #ttlMs;
  #identityKeyId;
  #deviceKeyId;
  #state = 'uninitialized';
  #sessionId = null;
  #startedAt = null;
  #expiresAt = null;
  #hello = null;
  #transcript = null;
  #peerHello = null;
  #peerEphemeralPublicKey = null;
  #ephemeralKeyPair = null;
  #ephemeralPrivateKey = null;
  #identityKey = null;
  #deviceKey = null;
  #sessionMaterial = null;
  #transcriptHash = null;
  #localProof = null;
  #peerProof = null;
  #clientProofReceived = false;
  #serverProofReceived = false;
  #localFinishedSent = false;
  #peerFinishedReceived = false;
  #finishedReplayWindow = createReplayWindow();
  #applicationReplayWindow = createReplayWindow();
  #nextSendSequence = FIRST_APPLICATION_SEQUENCE;
  #keyOutcomes = {};
  #lastFailure = null;
  #transitionHistory = [];
  #ownNonce = null;
  #peerNonces = new Set();
  #authorization = false;
  #establishedAt = null;

  constructor({
    role,
    deviceId,
    scopeId = 'local:aether',
    keyStore,
    identityKeyId = null,
    deviceKeyId = null,
    authorizePeer = null,
    cryptoImpl = globalThis.crypto,
    clock = () => Date.now(),
    sessionTtlMs = SECURE_SESSION_DEFAULT_TTL_MS
  } = {}) {
    this.role = requireRole(role);
    this.deviceId = requireIdentifier(deviceId, 'deviceId');
    this.scopeId = requireIdentifier(scopeId, 'scopeId');
    if (!keyStore || typeof keyStore.loadKey !== 'function') throw new SecureSessionError('M2 key store with loadKey is required', 'SECURE_SESSION_KEY_STORE_REQUIRED', { category: 'input' });
    if (authorizePeer !== null && typeof authorizePeer !== 'function') throw new SecureSessionError('peer authorization callback must be a function', 'SECURE_SESSION_AUTHORIZER_INVALID', { category: 'input' });
    if (!Number.isInteger(sessionTtlMs) || sessionTtlMs < 1 || sessionTtlMs > SECURE_SESSION_MAX_TTL_MS) throw new SecureSessionError('session TTL is invalid', 'SECURE_SESSION_TTL_INVALID', { category: 'input' });
    this.#keyStore = keyStore;
    this.#crypto = getCrypto(cryptoImpl);
    this.#authorizePeer = authorizePeer || (async () => false);
    this.#clock = clock;
    this.#ttlMs = sessionTtlMs;
    this.#identityKeyId = identityKeyId || `identity:${this.deviceId}`;
    this.#deviceKeyId = deviceKeyId || `device:${this.deviceId}`;
    requireIdentifier(this.#identityKeyId, 'identityKeyId');
    requireIdentifier(this.#deviceKeyId, 'deviceKeyId');
  }

  get state() {
    return this.#state;
  }

  get sessionId() {
    return this.#sessionId;
  }

  #recordFailure(error) {
    this.#lastFailure = {
      code: error.code || 'SECURE_SESSION_FAILED',
      category: error.category || 'session',
      causeCode: error.causeCode || null,
      keyRole: error.keyRole || null
    };
  }

  #clearSensitiveContext() {
    this.#identityKey = null;
    this.#deviceKey = null;
    this.#ephemeralKeyPair = null;
    this.#ephemeralPrivateKey = null;
    this.#peerEphemeralPublicKey = null;
    this.#sessionMaterial = null;
    this.#finishedReplayWindow = createReplayWindow();
    this.#applicationReplayWindow = createReplayWindow();
  }

  #transition(event) {
    const previous = this.#state;
    const next = transitionAuthenticatedSessionState(previous, event);
    this.#state = next;
    if (TERMINAL_STATES.has(next)) {
      this.#authorization = false;
      this.#clearSensitiveContext();
    }
    if (next !== previous || event === 'proof-progress') {
      this.#transitionHistory.push({ from: previous, event, to: next, at: timestamp(this.#clock) });
      if (this.#transitionHistory.length > 32) this.#transitionHistory.shift();
    }
    return next;
  }

  #fail(error, fallbackCode = 'SECURE_SESSION_FAILED') {
    const safe = safeFailure(error, fallbackCode);
    this.#recordFailure(safe);
    if (ACTIVE_STATES.has(this.#state)) this.#transition('fail');
    throw safe;
  }

  #protocolFailure(error, fallbackCode = 'SECURE_SESSION_HANDSHAKE_INVALID') {
    const safe = safeFailure(error, fallbackCode, 'protocol');
    this.#recordFailure(safe);
    if (ACTIVE_STATES.has(this.#state)) this.#transition('fail');
    throw safe;
  }

  #assertState(expected, label = 'session operation') {
    if (this.#state !== expected) throw new SecureSessionError(`${label} requires ${expected}`, 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: this.#state });
  }

  #checkExpiry() {
    if (ACTIVE_STATES.has(this.#state) && this.#expiresAt !== null && timestamp(this.#clock) >= this.#expiresAt) {
      this.#transition('expire');
      this.#recordFailure(new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: 'expired' }));
      return true;
    }
    return this.#state === 'expired';
  }

  #requireUsableState() {
    if (this.#checkExpiry()) throw new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: this.#state });
    if (this.#state !== 'established') {
      throw new SecureSessionError(`session is not established: ${this.#state}`, 'SECURE_SESSION_NOT_ESTABLISHED', { category: 'state', state: this.#state });
    }
  }

  #begin(sessionId, event) {
    requireIdentifier(sessionId, 'sessionId');
    this.#sessionId = sessionId;
    this.#startedAt = timestamp(this.#clock);
    this.#expiresAt = this.#startedAt + this.#ttlMs;
    this.#transition(event);
  }

  async #loadKeys({ refresh = false } = {}) {
    if (!refresh && this.#identityKey && this.#deviceKey) return;
    const [identityResult, deviceResult] = await Promise.allSettled([
      this.#keyStore.loadKey(this.#identityKeyId),
      this.#keyStore.loadKey(this.#deviceKeyId)
    ]);
    const rejectedOutcome = (result) => ({
      ok: false,
      status: 'unavailable',
      code: typeof result.reason?.code === 'string' ? result.reason.code : 'SECURE_SESSION_KEY_STORE_FAILED',
      category: typeof result.reason?.category === 'string' ? result.reason.category : 'storage',
      recoveryRequired: true
    });
    const outcomes = {
      identity: identityResult.status === 'fulfilled' ? identityResult.value : rejectedOutcome(identityResult),
      device: deviceResult.status === 'fulfilled' ? deviceResult.value : rejectedOutcome(deviceResult)
    };
    this.#keyOutcomes = {
      identity: publicKeyOutcome(outcomes.identity),
      device: publicKeyOutcome(outcomes.device)
    };
    const identityFailure = expectedKeyState(outcomes.identity, 'identity', this.deviceId, this.scopeId);
    const deviceFailure = expectedKeyState(outcomes.device, 'device', this.deviceId, this.scopeId);
    const failure = identityFailure || deviceFailure;
    if (failure) {
      this.#recordFailure(failure.error);
      if (ACTIVE_STATES.has(this.#state)) this.#transition(failure.stateEvent);
      throw failure.error;
    }
    this.#identityKey = {
      metadata: publicMetadata(outcomes.identity.metadata),
      privateKey: outcomes.identity.privateKey
    };
    this.#deviceKey = {
      metadata: publicMetadata(outcomes.device.metadata),
      privateKey: outcomes.device.privateKey
    };
  }

  #createHello({ type, ephemeral }) {
    const identity = this.#identityKey.metadata;
    const device = this.#deviceKey.metadata;
    const hello = {
      type,
      protocol: SECURE_SYNC_PROTOCOL,
      version: SECURE_SYNC_VERSION,
      sessionId: this.#sessionId,
      deviceId: this.deviceId,
      nonce: this.#ownNonce,
      ephemeralPublicKey: ephemeral.publicKeySpki,
      algorithms: { ...SECURE_SYNC_ALGORITHMS },
      identityKeyFingerprint: identity.fingerprint,
      deviceKeyFingerprint: device.fingerprint
    };
    if (type === 'client.hello') hello.requestedScope = this.scopeId;
    else hello.scope = this.scopeId;
    validateHello(hello, type, this.#sessionId);
    return Object.freeze(hello);
  }

  #ensurePeerNonce(hello) {
    if (this.#peerNonces.has(hello.nonce) || hello.nonce === this.#ownNonce) {
      throw protocolError('handshake nonce was replayed', 'SECURE_SESSION_HANDSHAKE_REPLAYED');
    }
    this.#peerNonces.add(hello.nonce);
  }

  async #makeTranscriptAndProof(role) {
    this.#transcript = createHandshakeTranscript({
      sessionId: this.#sessionId,
      clientHello: this.role === 'client' ? this.#hello : this.#peerHello,
      serverHello: this.role === 'server' ? this.#hello : this.#peerHello
    });
    this.#localProof = await createHandshakeProof({
      role,
      identityKeyPair: {
        privateKey: this.#identityKey.privateKey,
        publicKeySpki: this.#identityKey.metadata.publicKeySpki,
        fingerprint: this.#identityKey.metadata.fingerprint
      },
      transcript: this.#transcript,
      cryptoImpl: this.#crypto
    });
    return cloneJson(this.#localProof);
  }

  async #deriveSession() {
    if (this.#sessionMaterial) return;
    if (!this.#transcript || !this.#peerEphemeralPublicKey) throw protocolError('session transcript or peer ephemeral key is missing');
    const ephemeralPrivateKey = this.#ephemeralPrivateKey;
    if (!ephemeralPrivateKey) throw keyError('ephemeral private key is missing', 'SECURE_SESSION_EPHEMERAL_KEY_MISSING', { causeCode: 'EPHEMERAL_KEY_MISSING' });
    this.#sessionMaterial = await deriveSessionKeys({
      role: this.role,
      deviceId: this.deviceId,
      peerDeviceId: this.#peerHello.deviceId,
      privateKey: ephemeralPrivateKey,
      peerPublicKey: this.#peerEphemeralPublicKey,
      transcript: this.#transcript,
      cryptoImpl: this.#crypto
    });
    this.#transcriptHash = this.#sessionMaterial.transcriptHash;
    this.#finishedReplayWindow = createReplayWindow();
    this.#applicationReplayWindow = createReplayWindow();
    this.#nextSendSequence = FIRST_APPLICATION_SEQUENCE;
  }

  async #verifyAndAuthorizePeer(proof, expectedRole) {
    validateProof(proof, expectedRole, this.#sessionId);
    const verification = await verifyHandshakeProof({
      proof,
      transcript: this.#transcript,
      expectedRole,
      cryptoImpl: this.#crypto
    });
    if (!verification.ok) throw protocolError('handshake proof verification failed', verification.code === 'SECURE_SYNC_IDENTITY_NOT_AUTHORIZED' ? 'SECURE_SESSION_IDENTITY_NOT_AUTHORIZED' : 'SECURE_SESSION_PROOF_INVALID');
    if (verification.identityKeyFingerprint !== this.#peerHello.identityKeyFingerprint) {
      throw protocolError('handshake identity does not match the hello binding', 'SECURE_SESSION_IDENTITY_BINDING_FAILED');
    }
    let decision;
    try {
      decision = await this.#authorizePeer({
        protocol: SECURE_SYNC_PROTOCOL,
        version: SECURE_SYNC_VERSION,
        sessionId: this.#sessionId,
        localRole: this.role,
        peerRole: expectedRole,
        localDeviceId: this.deviceId,
        peerDeviceId: this.#peerHello.deviceId,
        localScopeId: this.scopeId,
        peerScopeId: this.role === 'server' ? this.#peerHello.requestedScope : this.#peerHello.scope,
        peerIdentityFingerprint: verification.identityKeyFingerprint,
        peerDeviceKeyFingerprint: this.#peerHello.deviceKeyFingerprint,
        transcriptHash: verification.transcriptHash,
        proof: cloneJson(proof)
      });
    } catch {
      throw protocolError('peer authorization callback failed', 'SECURE_SESSION_AUTHORIZATION_FAILED');
    }
    if (!(decision === true || decision?.authorized === true || decision?.ok === true)) {
      throw protocolError('peer identity is not authorized for this scope', 'SECURE_SESSION_PEER_UNAUTHORIZED');
    }
    this.#authorization = true;
    this.#peerProof = cloneJson(proof);
    return verification;
  }

  async #makeFinished() {
    await this.#deriveSession();
    const payload = finishedPayload({
      role: this.role,
      sessionId: this.#sessionId,
      transcriptHash: this.#sessionMaterial.transcriptHash,
      identityKeyFingerprint: this.#identityKey.metadata.fingerprint,
      deviceId: this.deviceId
    });
    const frame = await encryptSecureJsonFrame({
      session: this.#sessionMaterial,
      sequence: FINISHED_SEQUENCE,
      messageId: `handshake-finished-${this.role}`,
      scopeId: this.scopeId,
      schemaVersion: SECURE_SESSION_FRAME_SCHEMA_VERSION,
      payload,
      cryptoImpl: this.#crypto
    });
    this.#localFinishedSent = true;
    return frame;
  }

  async #acceptFinished(frame, expectedRole) {
    if (!this.#peerProof || !this.#sessionMaterial) throw protocolError('handshake finished arrived before proof authentication', 'SECURE_SESSION_FINISHED_PRECONDITION');
    const result = await decryptSecureJsonFrame({
      session: this.#sessionMaterial,
      frame,
      replayWindow: this.#finishedReplayWindow,
      expectedScopeId: this.scopeId,
      expectedSchemaVersion: SECURE_SESSION_FRAME_SCHEMA_VERSION,
      cryptoImpl: this.#crypto
    });
    if (result.header.messageId !== `handshake-finished-${expectedRole}` || result.header.sequence !== FINISHED_SEQUENCE) {
      throw protocolError('handshake finished frame binding is invalid', 'SECURE_SESSION_FINISHED_INVALID');
    }
    validateFinishedPayload(result.payload, {
      expectedRole,
      sessionId: this.#sessionId,
      transcriptHash: this.#sessionMaterial.transcriptHash,
      identityKeyFingerprint: this.#peerHello.identityKeyFingerprint,
      deviceId: this.#peerHello.deviceId
    });
    this.#finishedReplayWindow = result.replayWindow;
    this.#peerFinishedReceived = true;
  }

  #replayIfWrongStage(current, expected, label) {
    if (this.#checkExpiry()) throw new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: this.#state });
    const actual = this.#state;
    if (actual === expected) return;
    if (actual === 'failed' || TERMINAL_STATES.has(actual)) {
      throw new SecureSessionError(`${label} cannot be processed in ${actual}`, 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: actual });
    }
    this.#protocolFailure(protocolError(`${label} was replayed or arrived out of order`, 'SECURE_SESSION_HANDSHAKE_REPLAYED'));
  }

  async start({ sessionId = null, requestedScope = this.scopeId } = {}) {
    if (this.role !== 'client') throw new SecureSessionError('only the client initiates this handshake', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    if (this.#state === 'initiating' && this.#hello && sessionId === null && requestedScope === this.scopeId) return cloneJson(this.#hello);
    this.#assertState('uninitialized', 'start');
    requireIdentifier(requestedScope, 'requestedScope');
    if (requestedScope !== this.scopeId) throw new SecureSessionError('requested scope is not the endpoint scope', 'SECURE_SESSION_SCOPE_INVALID', { category: 'input' });
    const resolvedSessionId = sessionId || randomSessionId(this.#crypto);
    try {
      this.#begin(resolvedSessionId, 'begin');
      await this.#loadKeys();
      this.#ownNonce = base64UrlEncode(randomBytes(this.#crypto, HANDSHAKE_NONCE_BYTES));
      this.#ephemeralKeyPair = await generateEphemeralKeyPair({ cryptoImpl: this.#crypto });
      this.#ephemeralPrivateKey = this.#ephemeralKeyPair.privateKey;
      this.#hello = this.#createHello({ type: 'client.hello', ephemeral: this.#ephemeralKeyPair });
      return cloneJson(this.#hello);
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_START_FAILED');
    }
  }

  async acceptClientHello(clientHello) {
    if (this.role !== 'server') throw new SecureSessionError('only the server accepts a client hello', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'uninitialized', 'client hello');
    const candidateSessionId = clientHello?.sessionId || null;
    try {
      this.#transition('begin-responder');
      this.#sessionId = typeof candidateSessionId === 'string' && IDENTIFIER_PATTERN.test(candidateSessionId) ? candidateSessionId : null;
      this.#startedAt = timestamp(this.#clock);
      this.#expiresAt = this.#startedAt + this.#ttlMs;
      validateHello(clientHello, 'client.hello', candidateSessionId);
      if (clientHello.requestedScope !== this.scopeId) throw protocolError('requested scope is not authorized', 'SECURE_SESSION_SCOPE_INVALID');
      this.#ensurePeerNonce(clientHello);
      await this.#loadKeys();
      this.#peerHello = cloneJson(clientHello);
      this.#ownNonce = base64UrlEncode(randomBytes(this.#crypto, HANDSHAKE_NONCE_BYTES));
      this.#ephemeralKeyPair = await generateEphemeralKeyPair({ cryptoImpl: this.#crypto });
      this.#ephemeralPrivateKey = this.#ephemeralKeyPair.privateKey;
      this.#peerEphemeralPublicKey = await importEphemeralPublicKey(clientHello.ephemeralPublicKey, { cryptoImpl: this.#crypto });
      this.#hello = this.#createHello({ type: 'server.hello', ephemeral: this.#ephemeralKeyPair });
      this.#transcript = createHandshakeTranscript({ sessionId: this.#sessionId, clientHello: this.#peerHello, serverHello: this.#hello });
      this.#transition('hello-accepted');
      return cloneJson(this.#hello);
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_CLIENT_HELLO_FAILED');
    }
  }

  async acceptServerHello(serverHello) {
    if (this.role !== 'client') throw new SecureSessionError('only the client accepts a server hello', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'initiating', 'server hello');
    try {
      validateHello(serverHello, 'server.hello', this.#sessionId);
      if (serverHello.scope !== this.scopeId) throw protocolError('server scope is not authorized', 'SECURE_SESSION_SCOPE_INVALID');
      this.#ensurePeerNonce(serverHello);
      this.#peerHello = cloneJson(serverHello);
      this.#peerEphemeralPublicKey = await importEphemeralPublicKey(serverHello.ephemeralPublicKey, { cryptoImpl: this.#crypto });
      this.#transcript = createHandshakeTranscript({ sessionId: this.#sessionId, clientHello: this.#hello, serverHello: this.#peerHello });
      this.#transition('hello-accepted');
      await this.#deriveSession();
      return await this.#makeTranscriptAndProof('client');
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_SERVER_HELLO_FAILED');
    }
  }

  async acceptClientProof(clientProof) {
    if (this.role !== 'server') throw new SecureSessionError('only the server accepts a client proof', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'authenticating', 'client proof');
    if (this.#clientProofReceived) return this.#protocolFailure(protocolError('client proof was replayed', 'SECURE_SESSION_HANDSHAKE_REPLAYED'));
    try {
      await this.#verifyAndAuthorizePeer(clientProof, 'client');
      this.#clientProofReceived = true;
      this.#transition('proof-progress');
      await this.#deriveSession();
      return await this.#makeTranscriptAndProof('server');
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_CLIENT_PROOF_FAILED');
    }
  }

  async acceptServerProof(serverProof) {
    if (this.role !== 'client') throw new SecureSessionError('only the client accepts a server proof', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'authenticating', 'server proof');
    if (this.#serverProofReceived) return this.#protocolFailure(protocolError('server proof was replayed', 'SECURE_SESSION_HANDSHAKE_REPLAYED'));
    try {
      await this.#verifyAndAuthorizePeer(serverProof, 'server');
      this.#serverProofReceived = true;
      this.#transition('proof-progress');
      return await this.#makeFinished();
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_SERVER_PROOF_FAILED');
    }
  }

  async acceptClientFinished(clientFinished) {
    if (this.role !== 'server') throw new SecureSessionError('only the server accepts a client finished message', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'authenticating', 'client finished');
    if (this.#peerFinishedReceived) return this.#protocolFailure(protocolError('client finished was replayed', 'SECURE_SESSION_HANDSHAKE_REPLAYED'));
    try {
      await this.#acceptFinished(clientFinished, 'client');
      const serverFinished = await this.#makeFinished();
      this.#establishedAt = timestamp(this.#clock);
      this.#transition('handshake-complete');
      return serverFinished;
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_CLIENT_FINISHED_FAILED');
    }
  }

  async acceptServerFinished(serverFinished) {
    if (this.role !== 'client') throw new SecureSessionError('only the client accepts a server finished message', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'state', state: this.#state });
    this.#replayIfWrongStage(this.#state, 'authenticating', 'server finished');
    if (this.#peerFinishedReceived) return this.#protocolFailure(protocolError('server finished was replayed', 'SECURE_SESSION_HANDSHAKE_REPLAYED'));
    try {
      await this.#acceptFinished(serverFinished, 'server');
      this.#establishedAt = timestamp(this.#clock);
      this.#transition('handshake-complete');
      return this.snapshot();
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_SERVER_FINISHED_FAILED');
    }
  }

  async refreshKeyLifecycle() {
    if (this.#checkExpiry()) throw new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: this.#state });
    if (!['established', 'suspended'].includes(this.#state)) {
      throw new SecureSessionError(`key refresh requires an established or suspended session: ${this.#state}`, 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: this.#state });
    }
    try {
      await this.#loadKeys({ refresh: true });
      return this.snapshot();
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_KEY_REFRESH_FAILED');
    }
  }

  suspend(reason = 'application-suspended') {
    if (this.#checkExpiry()) return this.snapshot();
    if (this.#state === 'suspended') return this.snapshot();
    this.#assertState('established', 'suspend');
    if (typeof reason !== 'string' || reason.length < 1 || reason.length > 120) throw new SecureSessionError('suspension reason is invalid', 'SECURE_SESSION_REASON_INVALID', { category: 'input' });
    this.#transition('suspend');
    return this.snapshot();
  }

  async resume() {
    if (this.#state === 'established') return this.snapshot();
    this.#assertState('suspended', 'resume');
    if (this.#checkExpiry()) throw new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: this.#state });
    await this.refreshKeyLifecycle();
    if (this.#state !== 'suspended') return this.snapshot();
    this.#transition('resume');
    return this.snapshot();
  }

  expire() {
    if (this.#state === 'expired') return this.snapshot();
    if (TERMINAL_STATES.has(this.#state)) return this.snapshot();
    this.#checkExpiry();
    if (this.#state === 'expired') return this.snapshot();
    if (!ACTIVE_STATES.has(this.#state)) throw new SecureSessionError('session cannot expire before it starts', 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: this.#state });
    this.#transition('expire');
    this.#recordFailure(new SecureSessionError('session expired', 'SECURE_SESSION_EXPIRED', { category: 'lifecycle', state: 'expired' }));
    return this.snapshot();
  }

  invalidate(code = 'SECURE_SESSION_INVALIDATED') {
    if (this.#state === 'invalidated') return this.snapshot();
    if (TERMINAL_STATES.has(this.#state)) return this.snapshot();
    if (!ACTIVE_STATES.has(this.#state)) throw new SecureSessionError('session cannot be invalidated before it starts', 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: this.#state });
    this.#transition('invalidate');
    this.#recordFailure(new SecureSessionError('session invalidated by key lifecycle', code, { category: 'lifecycle', state: 'invalidated' }));
    return this.snapshot();
  }

  revoke(code = 'SECURE_SESSION_REVOKED') {
    if (this.#state === 'revoked') return this.snapshot();
    if (TERMINAL_STATES.has(this.#state)) return this.snapshot();
    if (!ACTIVE_STATES.has(this.#state)) throw new SecureSessionError('session cannot be revoked before it starts', 'SECURE_SESSION_STATE_INVALID', { category: 'state', state: this.#state });
    this.#transition('revoke');
    this.#recordFailure(new SecureSessionError('session revoked by key lifecycle', code, { category: 'lifecycle', state: 'revoked' }));
    return this.snapshot();
  }

  async encryptJsonFrame({ messageId, payload, scopeId = this.scopeId, schemaVersion = SECURE_SESSION_FRAME_SCHEMA_VERSION } = {}) {
    this.#requireUsableState();
    if (scopeId !== this.scopeId) throw new SecureSessionError('frame scope is not authorized', 'SECURE_SESSION_SCOPE_INVALID', { category: 'input', state: this.#state });
    try {
      requireIdentifier(messageId, 'messageId');
      const sequence = this.#nextSendSequence.toString();
      this.#nextSendSequence += 1n;
      return await encryptSecureJsonFrame({
        session: this.#sessionMaterial,
        sequence,
        messageId,
        scopeId,
        schemaVersion,
        payload,
        cryptoImpl: this.#crypto
      });
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_FRAME_ENCRYPTION_FAILED');
    }
  }

  async decryptJsonFrame(frame, { expectedScopeId = this.scopeId, expectedSchemaVersion = SECURE_SESSION_FRAME_SCHEMA_VERSION } = {}) {
    this.#requireUsableState();
    if (expectedScopeId !== this.scopeId) throw new SecureSessionError('expected frame scope is not endpoint scope', 'SECURE_SESSION_SCOPE_INVALID', { category: 'input', state: this.#state });
    try {
      const result = await decryptSecureJsonFrame({
        session: this.#sessionMaterial,
        frame,
        replayWindow: this.#applicationReplayWindow,
        expectedScopeId,
        expectedSchemaVersion,
        cryptoImpl: this.#crypto
      });
      this.#applicationReplayWindow = result.replayWindow;
      return result;
    } catch (error) {
      return this.#fail(error, 'SECURE_SESSION_FRAME_DECRYPTION_FAILED');
    }
  }

  snapshot() {
    this.#checkExpiry();
    return {
      protocol: SECURE_SYNC_PROTOCOL,
      version: SECURE_SYNC_VERSION,
      role: this.role,
      state: this.#state,
      sessionId: this.#sessionId,
      deviceId: this.deviceId,
      peerDeviceId: this.#peerHello?.deviceId || null,
      scopeId: this.scopeId,
      peerScopeId: this.#peerHello
        ? (this.role === 'server' ? this.#peerHello.requestedScope : this.#peerHello.scope)
        : null,
      transcriptHash: this.#sessionMaterial?.transcriptHash || this.#transcriptHash || null,
      authenticated: ['established', 'suspended'].includes(this.#state),
      authorized: this.#authorization && !TERMINAL_STATES.has(this.#state),
      synchronizationReady: false,
      syncEnabled: false,
      keyOutcomes: cloneJson(this.#keyOutcomes),
      keyIds: {
        identity: this.#identityKey?.metadata?.keyId || this.#identityKeyId,
        device: this.#deviceKey?.metadata?.keyId || this.#deviceKeyId
      },
      startedAt: this.#startedAt,
      establishedAt: this.#establishedAt,
      expiresAt: this.#expiresAt,
      nextSendSequence: this.#nextSendSequence.toString(),
      peerFinishedReceived: this.#peerFinishedReceived,
      localFinishedSent: this.#localFinishedSent,
      failure: this.#lastFailure ? { ...this.#lastFailure } : null,
      transitions: this.#transitionHistory.map((entry) => ({ ...entry }))
    };
  }
}

export async function establishInProcessAuthenticatedSession({ client, server, sessionId = null, requestedScope = null } = {}) {
  if (!(client instanceof AuthenticatedSessionEndpoint) || !(server instanceof AuthenticatedSessionEndpoint)) {
    throw new SecureSessionError('client and server endpoints are required', 'SECURE_SESSION_ENDPOINT_INVALID', { category: 'input' });
  }
  if (client.role !== 'client' || server.role !== 'server') throw new SecureSessionError('in-process handshake requires client and server roles', 'SECURE_SESSION_ROLE_PRECONDITION', { category: 'input' });
  const clientHello = await client.start({ sessionId, requestedScope: requestedScope || client.scopeId });
  const serverHello = await server.acceptClientHello(clientHello);
  const clientProof = await client.acceptServerHello(serverHello);
  const serverProof = await server.acceptClientProof(clientProof);
  const clientFinished = await client.acceptServerProof(serverProof);
  const serverFinished = await server.acceptClientFinished(clientFinished);
  await client.acceptServerFinished(serverFinished);
  return {
    client: client.snapshot(),
    server: server.snapshot(),
    sessionId: client.sessionId,
    transcriptHash: client.snapshot().transcriptHash
  };
}

export function describeAuthenticatedSessionBoundary() {
  return Object.freeze({
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    states: [...SECURE_SESSION_STATES],
    roles: [...SECURE_SESSION_ROLES],
    transportImplemented: false,
    networkCommunication: false,
    remoteSynchronization: false,
    productionEnrollment: false,
    productionKeyRecoveryOrRotation: false,
    consumesM2KeyStore: true,
    phase4AAuthorityChanged: false,
    synchronizationEnabledByThisModule: false,
    externalSecurityReview: 'NOT_PERFORMED',
    productionE2EEAcceptance: 'NOT_CLAIMED'
  });
}