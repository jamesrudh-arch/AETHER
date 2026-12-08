import { deterministicSerialize } from './sync.js';

export const SECURE_SYNC_PROTOCOL = 'aether.secure-sync';
export const SECURE_SYNC_VERSION = 1;
export const SECURE_SYNC_ALGORITHMS = Object.freeze({
  identitySignature: 'ECDSA-P256-SHA256',
  ephemeralAgreement: 'ECDH-P256',
  keyDerivation: 'HKDF-SHA256',
  contentEncryption: 'AES-256-GCM',
  digest: 'SHA-256'
});
export const SECURE_SYNC_DIRECTIONS = Object.freeze(['client-to-server', 'server-to-client']);
export const SECURE_SYNC_ROLES = Object.freeze(['client', 'server']);
export const SECURE_SYNC_FRAME_TYPE = 'sync.frame';
export const SECURE_SYNC_CONTENT_TYPES = Object.freeze(['application/json', 'application/octet-stream']);
export const REPLAY_WINDOW_DEFAULT_SIZE = 64;
export const REPLAY_WINDOW_MAX_SIZE = 256;

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_UINT64 = (1n << 64n) - 1n;
const FRAME_NONCE_BYTES = 12;
const NONCE_PREFIX_BYTES = 4;
const AES_KEY_BITS = 256;
const AES_TAG_BITS = 128;
const ECDH_BITS = 256;

export class SecureSyncError extends Error {
  constructor(message, code = 'SECURE_SYNC_INVALID') {
    super(message);
    this.name = 'SecureSyncError';
    this.code = code;
  }
}

function getCrypto(cryptoImpl) {
  const implementation = cryptoImpl || globalThis.crypto;
  if (!implementation?.subtle || typeof implementation.getRandomValues !== 'function') {
    throw new SecureSyncError('Web Crypto API is required', 'SECURE_SYNC_CRYPTO_UNAVAILABLE');
  }
  return implementation;
}

function asBytes(value, label = 'bytes') {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
  throw new SecureSyncError(`${label} must be a byte array`, 'SECURE_SYNC_BYTES_INVALID');
}

function utf8(value) {
  return new TextEncoder().encode(String(value));
}

function text(bytes) {
  return new TextDecoder().decode(asBytes(bytes));
}

function concatBytes(...parts) {
  const arrays = parts.map((part) => asBytes(part));
  const output = new Uint8Array(arrays.reduce((total, part) => total + part.byteLength, 0));
  let offset = 0;
  for (const part of arrays) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function base64UrlEncode(value) {
  const bytes = asBytes(value);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  const encoded = typeof globalThis.btoa === 'function'
    ? globalThis.btoa(binary)
    : globalThis.Buffer?.from(bytes).toString('base64');
  if (!encoded) throw new SecureSyncError('base64 encoder is unavailable', 'SECURE_SYNC_ENCODING_UNAVAILABLE');
  return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

function base64UrlDecode(value, label = 'base64 value') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]*$/u.test(value)) {
    throw new SecureSyncError(`${label} is invalid`, 'SECURE_SYNC_ENCODING_INVALID');
  }
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(padded);
    const output = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) output[index] = binary.charCodeAt(index);
    return output;
  }
  if (globalThis.Buffer) return new Uint8Array(globalThis.Buffer.from(padded, 'base64'));
  throw new SecureSyncError('base64 decoder is unavailable', 'SECURE_SYNC_ENCODING_UNAVAILABLE');
}

function requireIdentifier(value, label) {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throw new SecureSyncError(`${label} is invalid`, 'SECURE_SYNC_IDENTIFIER_INVALID');
  }
  return value;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function canonicalBytes(value) {
  try {
    return utf8(deterministicSerialize(value));
  } catch (error) {
    throw new SecureSyncError(`canonical value is invalid: ${error.message}`, 'SECURE_SYNC_CANONICAL_INVALID');
  }
}

function sequenceValue(sequence) {
  if (typeof sequence !== 'string' || !/^(?:0|[1-9]\d*)$/u.test(sequence)) {
    throw new SecureSyncError('sequence must be a canonical unsigned decimal string', 'SECURE_SYNC_SEQUENCE_INVALID');
  }
  let value;
  try {
    value = BigInt(sequence);
  } catch {
    throw new SecureSyncError('sequence is not an unsigned integer', 'SECURE_SYNC_SEQUENCE_INVALID');
  }
  if (value < 0n || value > MAX_UINT64) throw new SecureSyncError('sequence exceeds uint64', 'SECURE_SYNC_SEQUENCE_INVALID');
  return value;
}

function sequenceString(sequence) {
  return sequenceValue(typeof sequence === 'bigint' ? sequence.toString() : sequence).toString();
}

function uint64Bytes(sequence) {
  let value = sequenceValue(sequence);
  const output = new Uint8Array(8);
  for (let index = 7; index >= 0; index -= 1) {
    output[index] = Number(value & 0xffn);
    value >>= 8n;
  }
  return output;
}

function requireRole(role) {
  if (!SECURE_SYNC_ROLES.includes(role)) throw new SecureSyncError('role is invalid', 'SECURE_SYNC_ROLE_INVALID');
  return role;
}

function roleDirections(role) {
  requireRole(role);
  return role === 'client'
    ? { send: 'client-to-server', receive: 'server-to-client' }
    : { send: 'server-to-client', receive: 'client-to-server' };
}

function requireDirection(direction) {
  if (!SECURE_SYNC_DIRECTIONS.includes(direction)) throw new SecureSyncError('direction is invalid', 'SECURE_SYNC_DIRECTION_INVALID');
  return direction;
}

function requireContentType(contentType) {
  if (!SECURE_SYNC_CONTENT_TYPES.includes(contentType)) throw new SecureSyncError('content type is invalid', 'SECURE_SYNC_CONTENT_TYPE_INVALID');
  return contentType;
}

function requireCryptoKey(key, label) {
  if (!key || typeof key !== 'object' || typeof key.algorithm !== 'object') {
    throw new SecureSyncError(`${label} is not a CryptoKey`, 'SECURE_SYNC_KEY_INVALID');
  }
  return key;
}

async function digestBytes(value, cryptoImpl) {
  const crypto = getCrypto(cryptoImpl);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', asBytes(value)));
}

async function digestBase64Url(value, cryptoImpl) {
  return base64UrlEncode(await digestBytes(value, cryptoImpl));
}

async function exportSpki(publicKey, cryptoImpl) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(publicKey, 'public key');
  try {
    return new Uint8Array(await crypto.subtle.exportKey('spki', publicKey));
  } catch (error) {
    throw new SecureSyncError(`public key export failed: ${error.message}`, 'SECURE_SYNC_PUBLIC_KEY_EXPORT_FAILED');
  }
}

export async function exportPublicKey(publicKey, { cryptoImpl } = {}) {
  return base64UrlEncode(await exportSpki(publicKey, cryptoImpl));
}

export async function fingerprintPublicKey(publicKeyOrSpki, { cryptoImpl } = {}) {
  const spki = typeof publicKeyOrSpki === 'string' ? base64UrlDecode(publicKeyOrSpki, 'public key') : await exportSpki(publicKeyOrSpki, cryptoImpl);
  return digestBase64Url(spki, cryptoImpl);
}

export async function generateIdentityKeyPair({ cryptoImpl } = {}) {
  const crypto = getCrypto(cryptoImpl);
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign', 'verify']
  );
  const publicKeySpki = await exportPublicKey(keyPair.publicKey, { cryptoImpl: crypto });
  return Object.freeze({
    algorithm: SECURE_SYNC_ALGORITHMS.identitySignature,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeySpki,
    fingerprint: await fingerprintPublicKey(publicKeySpki, { cryptoImpl: crypto }),
    privateKeyExtractable: keyPair.privateKey.extractable
  });
}

export async function generateEphemeralKeyPair({ cryptoImpl } = {}) {
  const crypto = getCrypto(cryptoImpl);
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const publicKeySpki = await exportPublicKey(keyPair.publicKey, { cryptoImpl: crypto });
  return Object.freeze({
    algorithm: SECURE_SYNC_ALGORITHMS.ephemeralAgreement,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeySpki,
    privateKeyExtractable: keyPair.privateKey.extractable
  });
}

export async function importIdentityPublicKey(publicKeySpki, { cryptoImpl } = {}) {
  const crypto = getCrypto(cryptoImpl);
  const bytes = base64UrlDecode(publicKeySpki, 'identity public key');
  try {
    return await crypto.subtle.importKey(
      'spki',
      bytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  } catch (error) {
    throw new SecureSyncError(`identity public key import failed: ${error.message}`, 'SECURE_SYNC_PUBLIC_KEY_IMPORT_FAILED');
  }
}

export async function importEphemeralPublicKey(publicKeySpki, { cryptoImpl } = {}) {
  const crypto = getCrypto(cryptoImpl);
  const bytes = base64UrlDecode(publicKeySpki, 'ephemeral public key');
  try {
    return await crypto.subtle.importKey(
      'spki',
      bytes,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
  } catch (error) {
    throw new SecureSyncError(`ephemeral public key import failed: ${error.message}`, 'SECURE_SYNC_PUBLIC_KEY_IMPORT_FAILED');
  }
}

async function signCanonical(privateKey, value, cryptoImpl) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(privateKey, 'identity private key');
  try {
    return new Uint8Array(await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      canonicalBytes(value)
    ));
  } catch (error) {
    throw new SecureSyncError(`signature generation failed: ${error.message}`, 'SECURE_SYNC_SIGNATURE_FAILED');
  }
}

async function verifyCanonical(publicKey, signature, value, cryptoImpl) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(publicKey, 'identity public key');
  try {
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      asBytes(signature, 'signature'),
      canonicalBytes(value)
    );
  } catch {
    return false;
  }
}

function validateHandshakeHello(hello, expectedType, sessionId) {
  if (!hello || typeof hello !== 'object' || Array.isArray(hello)) throw new SecureSyncError(`${expectedType} is invalid`, 'SECURE_SYNC_HANDSHAKE_INVALID');
  if (hello.type !== expectedType || hello.protocol !== SECURE_SYNC_PROTOCOL || hello.version !== SECURE_SYNC_VERSION || hello.sessionId !== sessionId) {
    throw new SecureSyncError(`${expectedType} protocol binding is invalid`, 'SECURE_SYNC_HANDSHAKE_INVALID');
  }
  requireIdentifier(hello.deviceId, `${expectedType} deviceId`);
  if (typeof hello.nonce !== 'string' || base64UrlDecode(hello.nonce, `${expectedType} nonce`).byteLength < 12) {
    throw new SecureSyncError(`${expectedType} nonce is invalid`, 'SECURE_SYNC_HANDSHAKE_INVALID');
  }
  if (typeof hello.ephemeralPublicKey !== 'string' || base64UrlDecode(hello.ephemeralPublicKey, `${expectedType} ephemeral public key`).byteLength < 32) {
    throw new SecureSyncError(`${expectedType} ephemeral public key is invalid`, 'SECURE_SYNC_HANDSHAKE_INVALID');
  }
  if (deterministicSerialize(hello.algorithms) !== deterministicSerialize(SECURE_SYNC_ALGORITHMS)) {
    throw new SecureSyncError(`${expectedType} algorithm suite is unsupported`, 'SECURE_SYNC_ALGORITHM_INVALID');
  }
}

export function createHandshakeTranscript({ sessionId, clientHello, serverHello } = {}) {
  requireIdentifier(sessionId, 'sessionId');
  validateHandshakeHello(clientHello, 'client.hello', sessionId);
  validateHandshakeHello(serverHello, 'server.hello', sessionId);
  const transcript = {
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    sessionId,
    clientHello: cloneJson(clientHello),
    serverHello: cloneJson(serverHello)
  };
  canonicalBytes(transcript);
  return transcript;
}

export async function createHandshakeProof({ role, identityKeyPair, transcript, cryptoImpl } = {}) {
  requireRole(role);
  if (!transcript || transcript.protocol !== SECURE_SYNC_PROTOCOL || transcript.version !== SECURE_SYNC_VERSION) {
    throw new SecureSyncError('handshake transcript is invalid', 'SECURE_SYNC_HANDSHAKE_INVALID');
  }
  requireIdentifier(transcript.sessionId, 'transcript sessionId');
  if (!identityKeyPair?.privateKey || !identityKeyPair.publicKeySpki || !identityKeyPair.fingerprint) {
    throw new SecureSyncError('identity key pair is incomplete', 'SECURE_SYNC_KEY_INVALID');
  }
  const transcriptHash = await digestBase64Url(canonicalBytes(transcript), cryptoImpl);
  const unsigned = {
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    purpose: 'handshake-authentication',
    role,
    sessionId: transcript.sessionId,
    transcriptHash,
    identityKeyFingerprint: identityKeyPair.fingerprint,
    identityPublicKey: identityKeyPair.publicKeySpki
  };
  const signature = await signCanonical(identityKeyPair.privateKey, unsigned, cryptoImpl);
  return Object.freeze({ ...unsigned, signature: base64UrlEncode(signature) });
}

export async function verifyHandshakeProof({ proof, transcript, expectedRole, expectedFingerprint = null, cryptoImpl } = {}) {
  requireRole(expectedRole);
  if (!proof || proof.protocol !== SECURE_SYNC_PROTOCOL || proof.version !== SECURE_SYNC_VERSION || proof.purpose !== 'handshake-authentication') {
    return { ok: false, code: 'SECURE_SYNC_HANDSHAKE_INVALID' };
  }
  if (proof.role !== expectedRole || proof.sessionId !== transcript?.sessionId) return { ok: false, code: 'SECURE_SYNC_HANDSHAKE_BINDING_FAILED' };
  if (expectedFingerprint && proof.identityKeyFingerprint !== expectedFingerprint) return { ok: false, code: 'SECURE_SYNC_IDENTITY_NOT_AUTHORIZED' };
  let transcriptHash;
  try {
    transcriptHash = await digestBase64Url(canonicalBytes(transcript), cryptoImpl);
    if (proof.transcriptHash !== transcriptHash) return { ok: false, code: 'SECURE_SYNC_TRANSCRIPT_MISMATCH' };
    const publicKey = await importIdentityPublicKey(proof.identityPublicKey, { cryptoImpl });
    const actualFingerprint = await fingerprintPublicKey(proof.identityPublicKey, { cryptoImpl });
    if (actualFingerprint !== proof.identityKeyFingerprint) return { ok: false, code: 'SECURE_SYNC_IDENTITY_BINDING_FAILED' };
    const valid = await verifyCanonical(publicKey, base64UrlDecode(proof.signature, 'handshake signature'), {
      protocol: proof.protocol,
      version: proof.version,
      purpose: proof.purpose,
      role: proof.role,
      sessionId: proof.sessionId,
      transcriptHash: proof.transcriptHash,
      identityKeyFingerprint: proof.identityKeyFingerprint,
      identityPublicKey: proof.identityPublicKey
    }, cryptoImpl);
    return valid
      ? { ok: true, role: proof.role, identityKeyFingerprint: actualFingerprint, transcriptHash }
      : { ok: false, code: 'SECURE_SYNC_SIGNATURE_INVALID' };
  } catch {
    return { ok: false, code: 'SECURE_SYNC_HANDSHAKE_INVALID' };
  }
}

async function deriveDirectionMaterial({ hkdfKey, transcriptHash, sessionId, label, cryptoImpl, length }) {
  const crypto = getCrypto(cryptoImpl);
  const info = canonicalBytes({
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    purpose: 'direction-key-material',
    sessionId,
    transcriptHash,
    label
  });
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: base64UrlDecode(transcriptHash, 'transcript hash'),
    info
  }, hkdfKey, length));
}

async function importAesKey(raw, cryptoImpl) {
  const crypto = getCrypto(cryptoImpl);
  return crypto.subtle.importKey('raw', asBytes(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function deriveSessionKeys({
  role,
  deviceId,
  peerDeviceId,
  privateKey,
  peerPublicKey,
  transcript,
  cryptoImpl
} = {}) {
  const crypto = getCrypto(cryptoImpl);
  const directions = roleDirections(role);
  requireIdentifier(deviceId, 'deviceId');
  requireIdentifier(peerDeviceId, 'peerDeviceId');
  if (!transcript || transcript.protocol !== SECURE_SYNC_PROTOCOL || transcript.version !== SECURE_SYNC_VERSION) {
    throw new SecureSyncError('handshake transcript is invalid', 'SECURE_SYNC_HANDSHAKE_INVALID');
  }
  requireCryptoKey(privateKey, 'ephemeral private key');
  requireCryptoKey(peerPublicKey, 'peer ephemeral public key');
  const transcriptHash = await digestBase64Url(canonicalBytes(transcript), crypto);
  let sharedSecret;
  try {
    sharedSecret = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerPublicKey }, privateKey, ECDH_BITS);
  } catch (error) {
    throw new SecureSyncError(`ephemeral key agreement failed: ${error.message}`, 'SECURE_SYNC_KEY_AGREEMENT_FAILED');
  }
  const hkdfKey = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveBits']);
  const sendMaterial = await deriveDirectionMaterial({ hkdfKey, transcriptHash, sessionId: transcript.sessionId, label: directions.send, cryptoImpl: crypto, length: AES_KEY_BITS + 32 });
  const receiveMaterial = await deriveDirectionMaterial({ hkdfKey, transcriptHash, sessionId: transcript.sessionId, label: directions.receive, cryptoImpl: crypto, length: AES_KEY_BITS + 32 });
  return Object.freeze({
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    sessionId: transcript.sessionId,
    role,
    deviceId,
    peerDeviceId,
    sendDirection: directions.send,
    receiveDirection: directions.receive,
    sendKey: await importAesKey(sendMaterial.subarray(0, 32), crypto),
    receiveKey: await importAesKey(receiveMaterial.subarray(0, 32), crypto),
    sendNoncePrefix: sendMaterial.subarray(32, 36),
    receiveNoncePrefix: receiveMaterial.subarray(32, 36),
    transcriptHash
  });
}

/**
 * Derive the durable local outbox key from the authoritative M2 device key.
 * The ECDH operation never exports the private CryptoKey; HKDF is domain
 * separated from session derivation and the resulting AES key is non-extractable.
 * This helper is intentionally independent of M3 session material.
 */
export async function deriveDeviceBoundOutboxKey({
  privateKey,
  publicKey,
  keyId,
  generation,
  scopeId,
  cryptoImpl
} = {}) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(privateKey, 'device private key');
  requireCryptoKey(publicKey, 'device public key');
  requireIdentifier(keyId, 'storage key id');
  requireIdentifier(scopeId, 'storage scope id');
  if (!Number.isInteger(generation) || generation < 1) {
    throw new SecureSyncError('storage key generation is invalid', 'SECURE_SYNC_STORAGE_GENERATION_INVALID');
  }
  let sharedSecret;
  try {
    // ECDH with the device key and its matching public key gives a stable,
    // generation-bound secret without making the non-extractable private key
    // serializable or usable as an ordinary storage record.
    sharedSecret = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, ECDH_BITS);
  } catch (error) {
    throw new SecureSyncError(`local storage key agreement failed: ${error.message}`, 'SECURE_SYNC_STORAGE_KEY_AGREEMENT_FAILED');
  }
  const hkdfKey = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveKey']);
  try {
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: utf8(`${SECURE_SYNC_PROTOCOL}:local-outbox:v1`),
        info: canonicalBytes({
          protocol: SECURE_SYNC_PROTOCOL,
          version: SECURE_SYNC_VERSION,
          purpose: 'durable-local-outbox-key',
          keyId,
          generation,
          scopeId
        })
      },
      hkdfKey,
      { name: 'AES-GCM', length: AES_KEY_BITS },
      false,
      ['encrypt', 'decrypt']
    );
  } catch (error) {
    throw new SecureSyncError(`local storage key derivation failed: ${error.message}`, 'SECURE_SYNC_STORAGE_KEY_DERIVATION_FAILED');
  }
}

export function deriveFrameNonce(noncePrefix, sequence) {
  const prefix = asBytes(noncePrefix, 'nonce prefix');
  if (prefix.byteLength !== NONCE_PREFIX_BYTES) throw new SecureSyncError('nonce prefix must be four bytes', 'SECURE_SYNC_NONCE_INVALID');
  return concatBytes(prefix, uint64Bytes(sequence));
}

export function createReplayWindow({ windowSize = REPLAY_WINDOW_DEFAULT_SIZE } = {}) {
  if (!Number.isInteger(windowSize) || windowSize < 8 || windowSize > REPLAY_WINDOW_MAX_SIZE) {
    throw new SecureSyncError('replay window size is invalid', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  }
  return { windowSize, highestSequence: null, seenSequences: [] };
}

function normalizeReplayWindow(window) {
  if (!window || !Number.isInteger(window.windowSize) || window.windowSize < 8 || window.windowSize > REPLAY_WINDOW_MAX_SIZE) {
    throw new SecureSyncError('replay window is invalid', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  }
  const highest = window.highestSequence === null ? null : sequenceValue(window.highestSequence);
  if (!Array.isArray(window.seenSequences)) throw new SecureSyncError('replay sequence set is invalid', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  const seen = window.seenSequences.map((entry) => sequenceValue(entry));
  if (new Set(seen.map((entry) => entry.toString())).size !== seen.length) throw new SecureSyncError('replay sequence set contains duplicates', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  if (highest === null && seen.length) throw new SecureSyncError('replay window has seen sequences without a high-water mark', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  if (highest !== null && seen.some((entry) => entry > highest || entry < highest - BigInt(window.windowSize - 1))) {
    throw new SecureSyncError('replay window contains an out-of-window sequence', 'SECURE_SYNC_REPLAY_WINDOW_INVALID');
  }
  return { windowSize: window.windowSize, highest, seen };
}

export function evaluateReplaySequence(window, sequence) {
  const normalized = normalizeReplayWindow(window);
  const candidate = sequenceValue(sequence);
  if (normalized.highest === null) {
    return {
      accepted: true,
      reason: 'initial-sequence',
      nextWindow: { windowSize: normalized.windowSize, highestSequence: candidate.toString(), seenSequences: [candidate.toString()] }
    };
  }
  const highest = normalized.highest;
  const lowerBound = highest - BigInt(normalized.windowSize - 1);
  if (candidate < lowerBound) return { accepted: false, reason: 'stale-sequence', nextWindow: cloneJson(window) };
  if (normalized.seen.some((entry) => entry === candidate)) return { accepted: false, reason: 'replay', nextWindow: cloneJson(window) };
  const nextHighest = candidate > highest ? candidate : highest;
  const nextLowerBound = nextHighest - BigInt(normalized.windowSize - 1);
  const nextSeen = [...normalized.seen, candidate]
    .filter((entry) => entry >= nextLowerBound && entry <= nextHighest)
    .map((entry) => entry.toString())
    .sort((left, right) => (BigInt(left) < BigInt(right) ? -1 : 1));
  return {
    accepted: true,
    reason: candidate > highest ? 'advanced' : 'out-of-order',
    nextWindow: { windowSize: normalized.windowSize, highestSequence: nextHighest.toString(), seenSequences: nextSeen }
  };
}

export function validateSecureFrame(frame) {
  const errors = [];
  const header = frame?.header;
  if (!header || typeof header !== 'object') errors.push('header is required');
  if (header?.protocol !== SECURE_SYNC_PROTOCOL) errors.push('protocol is invalid');
  if (header?.version !== SECURE_SYNC_VERSION) errors.push('version is unsupported');
  if (header?.type !== SECURE_SYNC_FRAME_TYPE) errors.push('frame type is invalid');
  for (const [key, label] of [['sessionId', 'sessionId'], ['senderDeviceId', 'senderDeviceId'], ['messageId', 'messageId'], ['scopeId', 'scopeId']]) {
    if (typeof header?.[key] !== 'string' || !IDENTIFIER_PATTERN.test(header[key])) errors.push(`${label} is invalid`);
  }
  try { requireDirection(header?.direction); } catch { errors.push('direction is invalid'); }
  try { sequenceValue(header?.sequence); } catch { errors.push('sequence is invalid'); }
  try { requireContentType(header?.contentType); } catch { errors.push('contentType is invalid'); }
  if (!Number.isInteger(header?.schemaVersion) || header.schemaVersion < 1 || header.schemaVersion > 100) errors.push('schemaVersion is invalid');
  try {
    const nonce = base64UrlDecode(frame?.nonce, 'nonce');
    if (nonce.byteLength !== FRAME_NONCE_BYTES) errors.push('nonce length is invalid');
  } catch { errors.push('nonce is invalid'); }
  try {
    const ciphertext = base64UrlDecode(frame?.ciphertext, 'ciphertext');
    if (ciphertext.byteLength < AES_TAG_BITS / 8) errors.push('ciphertext is too short');
  } catch { errors.push('ciphertext is invalid'); }
  return errors.length ? { valid: false, errors } : { valid: true, errors: [], value: frame };
}

function frameHeader({ session, sequence, messageId, scopeId, schemaVersion, contentType }) {
  if (!session || session.protocol !== SECURE_SYNC_PROTOCOL || session.version !== SECURE_SYNC_VERSION) {
    throw new SecureSyncError('session is invalid', 'SECURE_SYNC_SESSION_INVALID');
  }
  requireIdentifier(session.sessionId, 'sessionId');
  requireIdentifier(session.deviceId, 'deviceId');
  requireDirection(session.sendDirection);
  requireIdentifier(messageId, 'messageId');
  requireIdentifier(scopeId, 'scopeId');
  requireContentType(contentType);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > 100) throw new SecureSyncError('schemaVersion is invalid', 'SECURE_SYNC_SCHEMA_INVALID');
  return {
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    type: SECURE_SYNC_FRAME_TYPE,
    sessionId: session.sessionId,
    senderDeviceId: session.deviceId,
    direction: session.sendDirection,
    sequence: sequenceString(sequence),
    messageId,
    scopeId,
    schemaVersion,
    contentType
  };
}

function frameAuthenticatedBytes(header, additionalAuthenticatedData = null) {
  return canonicalBytes(additionalAuthenticatedData === null || additionalAuthenticatedData === undefined
    ? header
    : { header, additionalAuthenticatedData });
}

export async function encryptSecureFrame({
  session,
  sequence,
  messageId,
  scopeId,
  schemaVersion = 1,
  contentType = 'application/octet-stream',
  plaintext,
  additionalAuthenticatedData = null,
  cryptoImpl
} = {}) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(session?.sendKey, 'session send key');
  const header = frameHeader({ session, sequence, messageId, scopeId, schemaVersion, contentType });
  const nonce = deriveFrameNonce(session.sendNoncePrefix, header.sequence);
  try {
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: frameAuthenticatedBytes(header, additionalAuthenticatedData), tagLength: AES_TAG_BITS },
      session.sendKey,
      asBytes(plaintext, 'plaintext')
    );
    return { header, nonce: base64UrlEncode(nonce), ciphertext: base64UrlEncode(ciphertext) };
  } catch (error) {
    throw new SecureSyncError(`frame encryption failed: ${error.message}`, 'SECURE_SYNC_ENCRYPTION_FAILED');
  }
}

export async function encryptSecureJsonFrame({ session, sequence, messageId, scopeId, schemaVersion = 1, payload, additionalAuthenticatedData = null, cryptoImpl } = {}) {
  return encryptSecureFrame({
    session,
    sequence,
    messageId,
    scopeId,
    schemaVersion,
    contentType: 'application/json',
    plaintext: canonicalBytes(payload),
    additionalAuthenticatedData,
    cryptoImpl
  });
}

function assertFrameSession(frame, session, { expectedScopeId = null, expectedSchemaVersion = null } = {}) {
  const validation = validateSecureFrame(frame);
  if (!validation.valid) throw new SecureSyncError(`secure frame is invalid: ${validation.errors.join('; ')}`, 'SECURE_SYNC_FRAME_INVALID');
  if (session?.protocol !== SECURE_SYNC_PROTOCOL || session?.version !== SECURE_SYNC_VERSION) throw new SecureSyncError('session is invalid', 'SECURE_SYNC_SESSION_INVALID');
  if (frame.header.sessionId !== session.sessionId) throw new SecureSyncError('frame session binding failed', 'SECURE_SYNC_SESSION_BINDING_FAILED');
  if (frame.header.senderDeviceId !== session.peerDeviceId) throw new SecureSyncError('frame sender is not the authenticated peer', 'SECURE_SYNC_PEER_INVALID');
  if (frame.header.direction !== session.receiveDirection) throw new SecureSyncError('frame direction is invalid', 'SECURE_SYNC_DIRECTION_INVALID');
  if (expectedScopeId !== null && frame.header.scopeId !== expectedScopeId) throw new SecureSyncError('frame scope is not authorized', 'SECURE_SYNC_SCOPE_INVALID');
  if (expectedSchemaVersion !== null && frame.header.schemaVersion !== expectedSchemaVersion) throw new SecureSyncError('frame schema version is not supported', 'SECURE_SYNC_SCHEMA_INVALID');
  return frame;
}

export async function decryptSecureFrame({
  session,
  frame,
  replayWindow = createReplayWindow(),
  expectedScopeId = null,
  expectedSchemaVersion = null,
  additionalAuthenticatedData = null,
  cryptoImpl
} = {}) {
  const crypto = getCrypto(cryptoImpl);
  requireCryptoKey(session?.receiveKey, 'session receive key');
  assertFrameSession(frame, session, { expectedScopeId, expectedSchemaVersion });
  const replay = evaluateReplaySequence(replayWindow, frame.header.sequence);
  if (!replay.accepted) throw new SecureSyncError(`frame rejected: ${replay.reason}`, `SECURE_SYNC_${replay.reason.toUpperCase().replace(/-/g, '_')}`);
  const expectedNonce = deriveFrameNonce(session.receiveNoncePrefix, frame.header.sequence);
  const suppliedNonce = base64UrlDecode(frame.nonce, 'nonce');
  if (base64UrlEncode(expectedNonce) !== base64UrlEncode(suppliedNonce)) throw new SecureSyncError('frame nonce does not match its sequence', 'SECURE_SYNC_NONCE_INVALID');
  try {
    const plaintext = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: suppliedNonce, additionalData: frameAuthenticatedBytes(frame.header, additionalAuthenticatedData), tagLength: AES_TAG_BITS },
      session.receiveKey,
      base64UrlDecode(frame.ciphertext, 'ciphertext')
    ));
    return {
      plaintext,
      text: text(plaintext),
      header: cloneJson(frame.header),
      replayWindow: replay.nextWindow
    };
  } catch {
    throw new SecureSyncError('frame authentication failed', 'SECURE_SYNC_AUTHENTICATION_FAILED');
  }
}

export async function decryptSecureJsonFrame(options = {}) {
  const result = await decryptSecureFrame(options);
  if (result.header.contentType !== 'application/json') throw new SecureSyncError('frame is not JSON', 'SECURE_SYNC_CONTENT_TYPE_INVALID');
  try {
    return { ...result, payload: JSON.parse(result.text) };
  } catch {
    throw new SecureSyncError('decrypted JSON payload is invalid', 'SECURE_SYNC_PAYLOAD_INVALID');
  }
}

export function describeSecureSyncBoundary() {
  return Object.freeze({
    protocol: SECURE_SYNC_PROTOCOL,
    version: SECURE_SYNC_VERSION,
    algorithms: { ...SECURE_SYNC_ALGORITHMS },
    transportImplemented: false,
    persistentKeyStoreImplemented: true,
    persistentKeyStoreModule: 'src/core/secure-key-store.js',
    persistentKeyStoreEvidence: 'LOCAL_CONTRACT_ONLY',
    networkAcceptance: 'NOT_TESTED',
    externalSecurityReview: 'NOT_PERFORMED'
  });
}
