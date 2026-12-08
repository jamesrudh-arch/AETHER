import { createId, nowIso } from './id.js';
import {
  SECURE_SYNC_FRAME_TYPE,
  SECURE_SYNC_PROTOCOL,
  SECURE_SYNC_VERSION,
  decryptSecureJsonFrame,
  deriveDeviceBoundOutboxKey,
  encryptSecureJsonFrame
} from './secure-sync.js';
import { deterministicSerialize } from './sync.js';

/**
 * M4 durable local record boundary.
 *
 * This adapter is intentionally separate from persistence.js and the ordinary
 * AetherStore snapshot. It never falls back to an unsafe secondary backend and it
 * never opens a transport. Only an encrypted M1 frame plus non-sensitive
 * envelope metadata is written to its dedicated IndexedDB database.
 */
export const AETHER_OUTBOX_DATABASE_NAME = 'aether-encrypted-outbox-v1';
// Keep the v1 database name so supported installations can upgrade in place.
export const AETHER_OUTBOX_DATABASE_VERSION = 2;
export const AETHER_OUTBOX_OBJECT_STORE = 'records';
export const AETHER_OUTBOX_META_OBJECT_STORE = 'meta';
export const AETHER_OUTBOX_MIGRATION_KEY = 'schema';
export const AETHER_OUTBOX_RECORD_SCHEMA = 'aether.encrypted-outbox.record';
export const AETHER_OUTBOX_LEGACY_RECORD_VERSION = 1;
export const AETHER_OUTBOX_RECORD_VERSION = 2;
export const AETHER_OUTBOX_DURABILITY_MODES = Object.freeze([
  'persistent-profile',
  'ephemeral-only',
  'unknown'
]);
export const AETHER_OUTBOX_DURABILITY_POLICY = 'persistent-profiles-only';
export const AETHER_OUTBOX_STATES = Object.freeze([
  'created',
  'encrypted',
  'persisted',
  'ready',
  'reserved',
  'acknowledged-locally',
  'failed',
  'deleted'
]);
export const AETHER_OUTBOX_TERMINAL_STATES = Object.freeze(['acknowledged-locally', 'deleted']);
export const AETHER_OUTBOX_DEFAULT_LIMITS = Object.freeze({
  maxRecords: 256,
  maxPayloadBytes: 256 * 1024,
  maxMetadataBytes: 16 * 1024,
  maxTotalBytes: 8 * 1024 * 1024
});

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const RECORD_ID_MAX_LENGTH = 96;
const RECORD_TYPE_MAX_LENGTH = 64;
const MAX_ERROR_CODE_LENGTH = 120;
const MAX_FAILURE_CATEGORY_LENGTH = 80;
const RECORD_DIGEST_LENGTH = 43;
const OUTBOX_SESSION_PREFIX = 'outbox:';
const OUTBOX_CONTENT_TYPE = 'application/json';
const SENSITIVE_FIELD = /(?:access|api|auth|bearer|credential|key|password|payload|private|raw|secret|session|token)/iu;
const SENSITIVE_EXACT_FIELD = /^(?:body|content|message|plaintext|text|value)$/iu;

function cryptoFor(cryptoImpl) {
  const implementation = cryptoImpl || globalThis.crypto;
  if (!implementation?.subtle || typeof implementation.getRandomValues !== 'function') {
    throw new EncryptedOutboxError('Web Crypto API is required', 'OUTBOX_CRYPTO_UNAVAILABLE', 'crypto');
  }
  return implementation;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isIdentifier(value, maxLength = 128) {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength && IDENTIFIER_PATTERN.test(value);
}

function isTimestamp(value) {
  return typeof value === 'string'
    && value.length <= 40
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value)
    && !Number.isNaN(Date.parse(value));
}

function boundedString(value, maxLength) {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function safeJsonBytes(value, label) {
  let serialized;
  try {
    serialized = deterministicSerialize(value);
  } catch (error) {
    throw new EncryptedOutboxError(`${label} is not JSON-safe`, 'OUTBOX_JSON_INVALID', 'validation');
  }
  return { serialized, bytes: new TextEncoder().encode(serialized) };
}

function noSensitiveMetadata(value, path = '$', seen = new Set()) {
  if (value === null || typeof value !== 'object') return true;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item, index) => noSensitiveMetadata(item, `${path}[${index}]`, seen));
  return Object.entries(value).every(([key, item]) => {
    if (SENSITIVE_FIELD.test(key) || SENSITIVE_EXACT_FIELD.test(key)) return false;
    return noSensitiveMetadata(item, `${path}.${key}`, seen);
  });
}

function validateMetadata(metadata, maxBytes) {
  if (!isPlainObject(metadata)) throw new EncryptedOutboxError('metadata must be a plain object', 'OUTBOX_METADATA_INVALID', 'validation');
  if (!noSensitiveMetadata(metadata)) throw new EncryptedOutboxError('metadata contains a sensitive field', 'OUTBOX_METADATA_SENSITIVE', 'validation');
  const { bytes } = safeJsonBytes(metadata, 'metadata');
  if (bytes.byteLength > maxBytes) throw new EncryptedOutboxError('metadata exceeds the configured bound', 'OUTBOX_METADATA_TOO_LARGE', 'resource');
  return clone(metadata);
}

function validatePayload(payload, maxBytes) {
  const { serialized, bytes } = safeJsonBytes(payload, 'payload');
  if (bytes.byteLength > maxBytes) throw new EncryptedOutboxError('payload exceeds the configured bound', 'OUTBOX_PAYLOAD_TOO_LARGE', 'resource');
  return { payload: clone(JSON.parse(serialized)), bytes: bytes.byteLength };
}

function classifyStorageError(error) {
  const name = error?.name || '';
  const message = error?.message || String(error || '');
  if (name === 'ConstraintError' || /constraint|duplicate|already exists/i.test(message)) return { code: 'OUTBOX_DUPLICATE_ID', category: 'duplicate' };
  if (name === 'QuotaExceededError' || /quota|exceeded|max.?size/i.test(message)) return { code: 'OUTBOX_QUOTA_EXHAUSTED', category: 'quota' };
  if (name === 'AbortError' || /transaction.*abort|transaction.*inactive/i.test(message)) return { code: 'OUTBOX_TRANSACTION_ABORTED', category: 'interrupted-write' };
  if (name === 'InvalidStateError' || /connection is closing|invalid state/i.test(message)) return { code: 'OUTBOX_STORAGE_CONNECTION', category: 'storage-connection' };
  if (name === 'NotAllowedError' || name === 'SecurityError' || /permission|private mode|blocked|denied/i.test(message)) return { code: 'OUTBOX_PERMISSION_OR_PRIVATE_MODE', category: 'permission-or-private-mode' };
  if (/indexeddb|database|object.?store|storage/i.test(message)) return { code: 'OUTBOX_STORAGE_FAILURE', category: 'storage' };
  return { code: 'OUTBOX_OPERATION_FAILED', category: 'storage' };
}

function asOutboxError(error, fallbackCode = 'OUTBOX_OPERATION_FAILED', fallbackCategory = 'outbox') {
  if (error instanceof EncryptedOutboxError) return error;
  const classified = classifyStorageError(error);
  return new EncryptedOutboxError('encrypted outbox operation failed', classified.code || fallbackCode, classified.category || fallbackCategory);
}

function base64UrlEncode(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let index = 0; index < input.length; index += 1) binary += String.fromCharCode(input[index]);
  const encoded = typeof globalThis.btoa === 'function'
    ? globalThis.btoa(binary)
    : globalThis.Buffer?.from(input).toString('base64');
  if (!encoded) throw new EncryptedOutboxError('base64 encoding is unavailable', 'OUTBOX_ENCODING_UNAVAILABLE', 'crypto');
  return encoded.replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

function base64UrlDecode(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(value)) throw new EncryptedOutboxError('stored nonce is malformed', 'OUTBOX_NONCE_INVALID', 'integrity');
  const padded = value.replace(/-/gu, '+').replace(/_/gu, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(padded);
    const output = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) output[index] = binary.charCodeAt(index);
    return output;
  }
  if (globalThis.Buffer) return new Uint8Array(globalThis.Buffer.from(padded, 'base64'));
  throw new EncryptedOutboxError('base64 decoding is unavailable', 'OUTBOX_ENCODING_UNAVAILABLE', 'crypto');
}

function noncePrefixFromFrame(frame) {
  const nonce = base64UrlDecode(frame?.nonce);
  if (nonce.byteLength !== 12) throw new EncryptedOutboxError('stored nonce length is invalid', 'OUTBOX_NONCE_INVALID', 'integrity');
  return nonce.subarray(0, 4);
}

function sessionIdFor(recordId) {
  return `${OUTBOX_SESSION_PREFIX}${recordId}`;
}

function authenticatedMetadata(record, schemaVersion = AETHER_OUTBOX_RECORD_VERSION) {
  return {
    protocol: AETHER_OUTBOX_RECORD_SCHEMA,
    schemaVersion,
    recordId: record.recordId,
    recordType: record.recordType,
    scopeId: record.scopeId,
    keyId: record.keyId,
    keyGeneration: record.keyGeneration,
    createdAt: record.createdAt,
    metadata: record.metadata
  };
}

function digestInput(record) {
  const copy = clone(record);
  delete copy.recordDigest;
  return copy;
}

async function digestRecord(record, cryptoImpl) {
  const crypto = cryptoFor(cryptoImpl);
  const { serialized } = safeJsonBytes(digestInput(record), 'record');
  return base64UrlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized))));
}

function digestMatches(record, digest) {
  return typeof digest === 'string' && digest === record.recordDigest;
}

function persistedSizeMatches(record) {
  try {
    return safeJsonBytes(record, 'stored record').bytes.byteLength === record.persistedBytes;
  } catch {
    return false;
  }
}

async function finalizeRecord(record, cryptoImpl) {
  // The digest is part of the stored envelope, so reserve its fixed SHA-256
  // base64url length while measuring the byte bound. The digest value itself is
  // excluded from digestInput(), which avoids a self-referential checksum.
  record.recordDigest = '0'.repeat(RECORD_DIGEST_LENGTH);
  let previousBytes = -1;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { bytes } = safeJsonBytes(record, 'encrypted record');
    if (bytes.byteLength === previousBytes) break;
    previousBytes = bytes.byteLength;
    record.persistedBytes = bytes.byteLength;
  }
  record.recordDigest = await digestRecord(record, cryptoImpl);
  const finalBytes = safeJsonBytes(record, 'encrypted record').bytes.byteLength;
  if (finalBytes !== record.persistedBytes) {
    throw new EncryptedOutboxError('encrypted record size could not be finalized', 'OUTBOX_SIZE_INVALID', 'integrity');
  }
  return record;
}

function ensureState(value) {
  if (!AETHER_OUTBOX_STATES.includes(value)) throw new EncryptedOutboxError('record state is invalid', 'OUTBOX_STATE_INVALID', 'validation');
}

function ensureRecordId(recordId) {
  if (!isIdentifier(recordId, RECORD_ID_MAX_LENGTH)) throw new EncryptedOutboxError('recordId is invalid or too long', 'OUTBOX_RECORD_ID_INVALID', 'validation');
  return recordId;
}

function ensureTransition(from, to) {
  const allowed = {
    persisted: ['ready', 'failed', 'deleted'],
    ready: ['reserved', 'acknowledged-locally', 'failed', 'deleted'],
    reserved: ['ready', 'acknowledged-locally', 'failed', 'deleted'],
    failed: ['ready', 'deleted'],
    'acknowledged-locally': ['acknowledged-locally', 'deleted'],
    deleted: ['deleted']
  };
  if (!allowed[from]?.includes(to)) {
    throw new EncryptedOutboxError(`record transition ${from} to ${to} is not allowed`, 'OUTBOX_TRANSITION_INVALID', 'state');
  }
}

function publicRecord(record) {
  if (!record) return null;
  const output = {
    schema: record.schema,
    schemaVersion: record.schemaVersion,
    recordId: record.recordId,
    recordType: record.recordType,
    scopeId: record.scopeId,
    keyId: record.keyId,
    keyGeneration: record.keyGeneration,
    state: record.state,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    metadata: clone(record.metadata),
    attemptCount: record.attemptCount,
    reservationId: record.reservationId || null,
    acknowledgedAt: record.acknowledgedAt || null,
    failedAt: record.failedAt || null,
    failureCode: record.failureCode || null,
    failureCategory: record.failureCategory || null,
    deletedAt: record.deletedAt || null,
    encrypted: record.state !== 'deleted',
    persistedBytes: record.persistedBytes || 0
  };
  return output;
}

function isSupportedRecordVersion(version) {
  return version === AETHER_OUTBOX_LEGACY_RECORD_VERSION || version === AETHER_OUTBOX_RECORD_VERSION;
}

function validateRawShape(record, {
  allowDeleted = true,
  checkSize = true,
  recordVersion = AETHER_OUTBOX_RECORD_VERSION,
  aadSchemaVersion = recordVersion,
  frameSchemaVersion = recordVersion
} = {}) {
  if (!isSupportedRecordVersion(recordVersion)) return { valid: false, code: 'OUTBOX_SCHEMA_UNSUPPORTED' };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { valid: false, code: 'OUTBOX_RECORD_MALFORMED' };
  if (record.schema !== AETHER_OUTBOX_RECORD_SCHEMA || record.schemaVersion !== recordVersion) return { valid: false, code: 'OUTBOX_SCHEMA_UNSUPPORTED' };
  if (!isIdentifier(record.recordId, RECORD_ID_MAX_LENGTH)) return { valid: false, code: 'OUTBOX_RECORD_ID_INVALID' };
  if (!isIdentifier(record.recordType, RECORD_TYPE_MAX_LENGTH)) return { valid: false, code: 'OUTBOX_RECORD_TYPE_INVALID' };
  if (!isIdentifier(record.scopeId) || !isIdentifier(record.keyId)) return { valid: false, code: 'OUTBOX_RECORD_SCOPE_OR_KEY_INVALID' };
  if (!Number.isInteger(record.keyGeneration) || record.keyGeneration < 1) return { valid: false, code: 'OUTBOX_KEY_GENERATION_INVALID' };
  if (!AETHER_OUTBOX_STATES.includes(record.state)) return { valid: false, code: 'OUTBOX_STATE_INVALID' };
  if (!isTimestamp(record.createdAt) || !isTimestamp(record.updatedAt)) return { valid: false, code: 'OUTBOX_TIMESTAMP_INVALID' };
  if (!isPlainObject(record.metadata)) return { valid: false, code: 'OUTBOX_METADATA_INVALID' };
  if (!noSensitiveMetadata(record.metadata)) return { valid: false, code: 'OUTBOX_METADATA_SENSITIVE' };
  try { deterministicSerialize(record.metadata); } catch { return { valid: false, code: 'OUTBOX_METADATA_INVALID' }; }
  if (!Number.isInteger(record.attemptCount) || record.attemptCount < 0) return { valid: false, code: 'OUTBOX_ATTEMPT_INVALID' };
  if (record.reservationId !== null && !isIdentifier(record.reservationId)) return { valid: false, code: 'OUTBOX_RESERVATION_INVALID' };
  if (!boundedString(record.recordDigest, 128)) return { valid: false, code: 'OUTBOX_RECORD_DIGEST_MISSING' };
  if (record.state === 'deleted') {
    if (!allowDeleted) return { valid: false, code: 'OUTBOX_RECORD_DELETED' };
    if (!isTimestamp(record.deletedAt)) return { valid: false, code: 'OUTBOX_DELETED_TIMESTAMP_INVALID' };
    if (Object.hasOwn(record, 'frame') || Object.hasOwn(record, 'aad')) return { valid: false, code: 'OUTBOX_DELETED_CIPHERTEXT_PRESENT' };
    if (!Number.isInteger(record.persistedBytes) || record.persistedBytes < 1 || (checkSize && !persistedSizeMatches(record))) return { valid: false, code: 'OUTBOX_SIZE_INVALID' };
    return { valid: true };
  }
  if (!isPlainObject(record.aad) || !isPlainObject(record.frame)) return { valid: false, code: 'OUTBOX_ENCRYPTED_ENVELOPE_MISSING' };
  if (record.aad.recordId !== record.recordId || record.aad.keyId !== record.keyId || record.aad.keyGeneration !== record.keyGeneration || record.aad.scopeId !== record.scopeId || record.aad.recordType !== record.recordType || record.aad.createdAt !== record.createdAt) return { valid: false, code: 'OUTBOX_AAD_METADATA_MISMATCH' };
  if (record.aad.schemaVersion !== aadSchemaVersion || record.aad.protocol !== AETHER_OUTBOX_RECORD_SCHEMA) return { valid: false, code: 'OUTBOX_AAD_SCHEMA_INVALID' };
  try {
    if (deterministicSerialize(record.aad.metadata) !== deterministicSerialize(record.metadata)) return { valid: false, code: 'OUTBOX_AAD_METADATA_MISMATCH' };
  } catch {
    return { valid: false, code: 'OUTBOX_AAD_METADATA_MISMATCH' };
  }
  if (record.frame.header?.type !== SECURE_SYNC_FRAME_TYPE || record.frame.header?.messageId !== record.recordId || record.frame.header?.scopeId !== record.scopeId || record.frame.header?.schemaVersion !== frameSchemaVersion || record.frame.header?.contentType !== OUTBOX_CONTENT_TYPE) return { valid: false, code: 'OUTBOX_FRAME_METADATA_MISMATCH' };
  if (record.frame.header?.sessionId !== sessionIdFor(record.recordId) || record.frame.header?.senderDeviceId !== record.keyId || record.frame.header?.direction !== 'client-to-server') return { valid: false, code: 'OUTBOX_FRAME_BINDING_INVALID' };
  try {
    const nonce = base64UrlDecode(record.frame.nonce);
    const ciphertext = base64UrlDecode(record.frame.ciphertext);
    if (nonce.byteLength !== 12 || ciphertext.byteLength < 16) return { valid: false, code: 'OUTBOX_FRAME_BYTES_INVALID' };
  } catch {
    return { valid: false, code: 'OUTBOX_FRAME_BYTES_INVALID' };
  }
  if (!Number.isInteger(record.persistedBytes) || record.persistedBytes < 1 || (checkSize && !persistedSizeMatches(record))) return { valid: false, code: 'OUTBOX_SIZE_INVALID' };
  return { valid: true };
}

export class EncryptedOutboxError extends Error {
  constructor(message, code = 'OUTBOX_OPERATION_FAILED', category = 'outbox') {
    super(message);
    this.name = 'EncryptedOutboxError';
    this.code = code;
    this.category = category;
  }
}

export class EncryptedAetherOutbox {
  constructor({
    keyStore,
    deviceKeyId,
    scopeId = 'local:aether',
    indexedDB = globalThis.indexedDB,
    cryptoImpl = globalThis.crypto,
    dbName = AETHER_OUTBOX_DATABASE_NAME,
    dbVersion = AETHER_OUTBOX_DATABASE_VERSION,
    clock = nowIso,
    idFactory = () => createId('outbox'),
    maxRecords = AETHER_OUTBOX_DEFAULT_LIMITS.maxRecords,
    maxPayloadBytes = AETHER_OUTBOX_DEFAULT_LIMITS.maxPayloadBytes,
    maxMetadataBytes = AETHER_OUTBOX_DEFAULT_LIMITS.maxMetadataBytes,
    maxTotalBytes = AETHER_OUTBOX_DEFAULT_LIMITS.maxTotalBytes,
    durabilityMode = 'unknown',
    faultInjector = null
  } = {}) {
    if (!keyStore || typeof keyStore.loadKey !== 'function') throw new EncryptedOutboxError('M2 keyStore.loadKey is required', 'OUTBOX_KEY_STORE_REQUIRED', 'configuration');
    if (!isIdentifier(deviceKeyId)) throw new EncryptedOutboxError('deviceKeyId is invalid', 'OUTBOX_KEY_ID_INVALID', 'configuration');
    if (!isIdentifier(scopeId)) throw new EncryptedOutboxError('scopeId is invalid', 'OUTBOX_SCOPE_INVALID', 'configuration');
    for (const [name, value] of Object.entries({ maxRecords, maxPayloadBytes, maxMetadataBytes, maxTotalBytes })) {
      if (!Number.isInteger(value) || value < 1) throw new EncryptedOutboxError(`${name} must be a positive integer`, 'OUTBOX_LIMIT_INVALID', 'configuration');
    }
    if (!AETHER_OUTBOX_DURABILITY_MODES.includes(durabilityMode)) throw new EncryptedOutboxError('durabilityMode is invalid', 'OUTBOX_DURABILITY_MODE_INVALID', 'configuration');
    this.keyStore = keyStore;
    this.deviceKeyId = deviceKeyId;
    this.scopeId = scopeId;
    this.indexedDB = indexedDB;
    this.crypto = cryptoImpl;
    this.dbName = dbName;
    this.dbVersion = dbVersion;
    this.clock = clock;
    this.idFactory = idFactory;
    this.maxRecords = maxRecords;
    this.maxPayloadBytes = maxPayloadBytes;
    this.maxMetadataBytes = maxMetadataBytes;
    this.maxTotalBytes = maxTotalBytes;
    this.durabilityMode = durabilityMode;
    this.faultInjector = faultInjector;
    this.db = null;
    this.openPromise = null;
    this.lastFailure = null;
  }

  assertDurableProfile() {
    if (this.durabilityMode !== 'persistent-profile') {
      const detail = this.durabilityMode === 'ephemeral-only'
        ? 'private or ephemeral profiles are unsupported for durable M4 outbox use'
        : 'the caller did not establish a persistent browser profile';
      throw new EncryptedOutboxError(`${detail}; no plaintext or ordinary-storage fallback is available`, 'OUTBOX_DURABILITY_UNAVAILABLE', 'durability');
    }
    return { ok: true, policy: AETHER_OUTBOX_DURABILITY_POLICY, mode: this.durabilityMode };
  }

  async open() {
    this.assertDurableProfile();
    if (this.db) return this.db;
    if (this.openPromise) return this.openPromise;
    if (!this.indexedDB || typeof this.indexedDB.open !== 'function') throw new EncryptedOutboxError('IndexedDB is unavailable', 'OUTBOX_INDEXEDDB_UNAVAILABLE', 'unavailable');
    this.openPromise = new Promise((resolve, reject) => {
      let request;
      try {
        // Always request the current schema version so a caller cannot reopen a
        // supported installation below the version required for migration.
        request = this.indexedDB.open(this.dbName, Math.max(this.dbVersion, AETHER_OUTBOX_DATABASE_VERSION));
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = (event) => {
        const database = request.result;
        const oldVersion = event.oldVersion || 0;
        let records;
        if (!database.objectStoreNames.contains(AETHER_OUTBOX_OBJECT_STORE)) {
          records = database.createObjectStore(AETHER_OUTBOX_OBJECT_STORE, { keyPath: 'recordId' });
        } else {
          records = event.target.transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE);
        }
        if (!records.indexNames.contains('by-state')) records.createIndex('by-state', 'state', { unique: false });
        if (!records.indexNames.contains('by-created-at')) records.createIndex('by-created-at', 'createdAt', { unique: false });
        const meta = database.objectStoreNames.contains(AETHER_OUTBOX_META_OBJECT_STORE)
          ? event.target.transaction.objectStore(AETHER_OUTBOX_META_OBJECT_STORE)
          : database.createObjectStore(AETHER_OUTBOX_META_OBJECT_STORE, { keyPath: 'key' });
        meta.put({
          key: AETHER_OUTBOX_MIGRATION_KEY,
          schema: AETHER_OUTBOX_RECORD_SCHEMA,
          targetVersion: AETHER_OUTBOX_RECORD_VERSION,
          state: oldVersion >= 1 ? 'pending' : 'complete',
          updatedAt: this.clock()
        });
      };
      request.onsuccess = () => {
        this.db = request.result;
        this.db.onversionchange = () => {
          this.db?.close();
          this.db = null;
          this.openPromise = null;
        };
        this.finishMigrations().then(() => resolve(this.db)).catch((error) => {
          this.db?.close();
          this.db = null;
          reject(error);
        });
      };
      request.onerror = () => reject(request.error || new Error('encrypted outbox database could not be opened'));
      request.onblocked = () => reject(new Error('encrypted outbox database upgrade is blocked'));
    }).catch((error) => {
      this.openPromise = null;
      const safe = asOutboxError(error, 'OUTBOX_OPEN_FAILED', 'storage');
      this.lastFailure = { code: safe.code, category: safe.category };
      throw safe;
    });
    return this.openPromise;
  }

  async readMigrationMarker() {
    if (!this.db?.objectStoreNames.contains(AETHER_OUTBOX_META_OBJECT_STORE)) return null;
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_META_OBJECT_STORE], 'readonly');
        const request = transaction.objectStore(AETHER_OUTBOX_META_OBJECT_STORE).get(AETHER_OUTBOX_MIGRATION_KEY);
        let value = null;
        request.onsuccess = () => { value = request.result || null; };
        request.onerror = () => reject(request.error || new Error('outbox migration marker read failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error || new Error('outbox migration marker read failed'));
        transaction.onabort = () => reject(transaction.error || new Error('outbox migration marker read aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async readAllRawWithoutOpen() {
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_OBJECT_STORE], 'readonly');
        const request = transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE).getAll();
        let value = [];
        request.onsuccess = () => { value = Array.isArray(request.result) ? request.result : []; };
        request.onerror = () => reject(request.error || new Error('outbox migration record read failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error || new Error('outbox migration record read failed'));
        transaction.onabort = () => reject(transaction.error || new Error('outbox migration record read aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async migrateLegacyRecord(record, keyContext = null) {
    await this.validateRaw(record, {
      recordVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      aadSchemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      frameSchemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION
    });
    const safeMetadata = validateMetadata(record.metadata, this.maxMetadataBytes);
    const base = {
      schema: AETHER_OUTBOX_RECORD_SCHEMA,
      schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
      recordId: record.recordId,
      recordType: record.recordType,
      scopeId: record.scopeId,
      keyId: record.keyId,
      keyGeneration: record.keyGeneration,
      state: record.state,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      metadata: safeMetadata,
      attemptCount: record.attemptCount,
      reservationId: record.reservationId,
      acknowledgedAt: record.acknowledgedAt || null,
      failedAt: record.failedAt || null,
      failureCode: record.failureCode || null,
      failureCategory: record.failureCategory || null,
      deletedAt: record.deletedAt || null,
      persistedBytes: 0
    };
    if (record.state === 'deleted') {
      await finalizeRecord(base, this.crypto);
      await this.validateRawShapeForWrite(base);
      return base;
    }
    const context = keyContext || await this.loadStorageKey();
    const payload = await this.decryptRecordPayload(record, context, {
      recordVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      aadSchemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      frameSchemaVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION
    });
    const safePayload = validatePayload(payload, this.maxPayloadBytes);
    const noncePrefix = new Uint8Array(4);
    cryptoFor(this.crypto).getRandomValues(noncePrefix);
    const aad = authenticatedMetadata(base);
    const frame = await encryptSecureJsonFrame({
      session: {
        protocol: SECURE_SYNC_PROTOCOL,
        version: SECURE_SYNC_VERSION,
        sessionId: sessionIdFor(record.recordId),
        deviceId: context.metadata.keyId,
        sendDirection: 'client-to-server',
        sendKey: context.key,
        sendNoncePrefix: noncePrefix
      },
      sequence: '0',
      messageId: record.recordId,
      scopeId: record.scopeId,
      schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
      payload: safePayload.payload,
      additionalAuthenticatedData: aad,
      cryptoImpl: this.crypto
    });
    const next = { ...base, aad, frame };
    await finalizeRecord(next, this.crypto);
    await this.validateRawShapeForWrite(next);
    return next;
  }

  async writeMigration(records, migratedById) {
    return new Promise((resolve, reject) => {
      let transaction;
      let failed = false;
      const fail = (error) => {
        if (failed) return;
        failed = true;
        try { transaction?.abort(); } catch { /* transaction is already closed */ }
        reject(error);
      };
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_OBJECT_STORE, AETHER_OUTBOX_META_OBJECT_STORE], 'readwrite');
        const recordStore = transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE);
        const metaStore = transaction.objectStore(AETHER_OUTBOX_META_OBJECT_STORE);
        const request = recordStore.getAll();
        request.onsuccess = () => {
          const currentRecords = Array.isArray(request.result) ? request.result : [];
          for (const current of currentRecords) {
            const migrated = migratedById.get(current.recordId);
            if (!migrated || current.schemaVersion !== AETHER_OUTBOX_LEGACY_RECORD_VERSION) continue;
            const original = records.find((record) => record.recordId === current.recordId);
            if (!original || current.recordDigest !== original.recordDigest) {
              fail(new EncryptedOutboxError('outbox migration found a concurrent update', 'OUTBOX_MIGRATION_CONCURRENT_UPDATE', 'concurrency'));
              return;
            }
            const put = recordStore.put(migrated);
            put.onerror = () => fail(put.error || new Error('outbox migration record write failed'));
          }
          const markerPut = metaStore.put({
            key: AETHER_OUTBOX_MIGRATION_KEY,
            schema: AETHER_OUTBOX_RECORD_SCHEMA,
            targetVersion: AETHER_OUTBOX_RECORD_VERSION,
            state: 'complete',
            updatedAt: this.clock()
          });
          markerPut.onerror = () => fail(markerPut.error || new Error('outbox migration marker write failed'));
        };
        request.onerror = () => fail(request.error || new Error('outbox migration record lookup failed'));
        transaction.oncomplete = () => { if (!failed) resolve(); };
        transaction.onerror = () => fail(transaction.error || new Error('outbox migration transaction failed'));
        transaction.onabort = () => fail(transaction.error || new Error('outbox migration transaction aborted'));
      } catch (error) {
        fail(error);
      }
    });
  }

  async finishMigrations() {
    const marker = await this.readMigrationMarker();
    const records = await this.readAllRawWithoutOpen();
    const legacyRecords = records.filter((record) => record?.schemaVersion === AETHER_OUTBOX_LEGACY_RECORD_VERSION);
    const currentRecords = records.filter((record) => record?.schemaVersion === AETHER_OUTBOX_RECORD_VERSION);
    const unsupported = records.find((record) => !isSupportedRecordVersion(record?.schemaVersion));
    if (unsupported) throw new EncryptedOutboxError('stored outbox record schema is unsupported', 'OUTBOX_SCHEMA_UNSUPPORTED', 'integrity');
    for (const record of currentRecords) await this.validateRaw(record);
    if (!legacyRecords.length && marker?.state === 'complete' && marker.targetVersion === AETHER_OUTBOX_RECORD_VERSION) return;
    if (!legacyRecords.length) {
      await this.writeMigration([], new Map());
      return;
    }
    let keyContext = null;
    const migrated = [];
    for (const record of legacyRecords) {
      if (record.state !== 'deleted' && !keyContext) keyContext = await this.loadStorageKey();
      migrated.push(await this.migrateLegacyRecord(record, keyContext));
    }
    const migratedById = new Map(migrated.map((record) => [record.recordId, record]));
    const allRecords = [...currentRecords, ...migrated];
    const activeCount = allRecords.filter((record) => record.state !== 'deleted').length;
    const totalBytes = allRecords.reduce((sum, record) => sum + (Number.isInteger(record.persistedBytes) ? record.persistedBytes : 0), 0);
    if (activeCount > this.maxRecords) throw new EncryptedOutboxError('outbox migration exceeds the record limit', 'OUTBOX_CAPACITY_EXHAUSTED', 'resource');
    if (totalBytes > this.maxTotalBytes) throw new EncryptedOutboxError('outbox migration exceeds the byte limit', 'OUTBOX_QUOTA_EXHAUSTED', 'quota');
    await this.writeMigration(legacyRecords, migratedById);
  }

  close() {
    this.db?.close();
    this.db = null;
    this.openPromise = null;
  }

  async withTransaction(mode, executor) {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      let result;
      let failed = false;
      const fail = (error) => {
        if (failed) return;
        failed = true;
        try { transaction?.abort(); } catch { /* transaction is already closed */ }
        reject(error);
      };
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_OBJECT_STORE], mode);
        transaction.onerror = () => fail(transaction.error || new Error('encrypted outbox transaction failed'));
        transaction.onabort = () => fail(transaction.error || new Error('encrypted outbox transaction aborted'));
        transaction.oncomplete = () => {
          if (!failed) resolve(result);
        };
        executor(transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE), {
          setResult: (value) => { result = value; },
          fail
        });
      } catch (error) {
        fail(error);
      }
    });
  }

  async loadStorageKey() {
    let outcome;
    try {
      outcome = await this.keyStore.loadKey(this.deviceKeyId);
    } catch {
      throw new EncryptedOutboxError('M2 storage key is unavailable', 'OUTBOX_KEY_UNAVAILABLE', 'key-lifecycle');
    }
    if (!outcome?.ok || outcome.status !== 'available' || outcome.metadata?.state !== 'available' || outcome.metadata?.role !== 'device' || outcome.metadata?.keyId !== this.deviceKeyId || !outcome.privateKey || !outcome.publicKey) {
      const sourceCode = typeof outcome?.code === 'string' && /^[A-Z0-9_:-]{1,120}$/u.test(outcome.code) ? outcome.code : 'KEY_UNAVAILABLE';
      const category = outcome?.status === 'revoked' ? 'revoked' : outcome?.status === 'invalidated' ? 'invalidated' : outcome?.status === 'recovery-required' ? 'recovery-required' : outcome?.status === 'missing' ? 'missing' : 'key-lifecycle';
      const publicCode = category === 'missing'
        ? 'OUTBOX_KEY_MISSING'
        : category === 'recovery-required'
          ? 'OUTBOX_KEY_RECOVERY_REQUIRED'
          : category === 'key-lifecycle'
            ? 'OUTBOX_KEY_UNAVAILABLE'
            : `OUTBOX_KEY_${category.replace(/[^a-z0-9]+/giu, '_').toUpperCase()}`;
      throw new EncryptedOutboxError('M2 storage key is not available', publicCode, category);
    }
    if (outcome.metadata.scopeId !== this.scopeId) throw new EncryptedOutboxError('M2 storage key scope does not match the outbox', 'OUTBOX_KEY_SCOPE_MISMATCH', 'authorization');
    try {
      const storageKey = await deriveDeviceBoundOutboxKey({
        privateKey: outcome.privateKey,
        publicKey: outcome.publicKey,
        keyId: outcome.metadata.keyId,
        generation: outcome.metadata.generation,
        scopeId: this.scopeId,
        cryptoImpl: this.crypto
      });
      if (storageKey.extractable !== false) throw new EncryptedOutboxError('derived storage key must be non-extractable', 'OUTBOX_KEY_EXTRACTABLE', 'crypto');
      return { key: storageKey, metadata: outcome.metadata };
    } catch (error) {
      if (error instanceof EncryptedOutboxError) throw error;
      throw new EncryptedOutboxError('M2 storage key derivation failed', 'OUTBOX_KEY_DERIVATION_FAILED', 'crypto');
    }
  }

  async readRaw(recordId) {
    ensureRecordId(recordId);
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_OBJECT_STORE], 'readonly');
        const request = transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE).get(recordId);
        let value = null;
        request.onsuccess = () => { value = request.result || null; };
        request.onerror = () => reject(request.error || new Error('outbox record read failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error || new Error('outbox record read failed'));
        transaction.onabort = () => reject(transaction.error || new Error('outbox record read aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async readAllRaw() {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.db.transaction([AETHER_OUTBOX_OBJECT_STORE], 'readonly');
        const request = transaction.objectStore(AETHER_OUTBOX_OBJECT_STORE).getAll();
        let value = [];
        request.onsuccess = () => { value = Array.isArray(request.result) ? request.result : []; };
        request.onerror = () => reject(request.error || new Error('outbox record listing failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error || new Error('outbox record listing failed'));
        transaction.onabort = () => reject(transaction.error || new Error('outbox record listing aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async validateRaw(record, options = {}) {
    const shape = validateRawShape(record, options);
    if (!shape.valid) throw new EncryptedOutboxError('stored outbox record is malformed', shape.code, 'integrity');
    if (record.scopeId !== this.scopeId) throw new EncryptedOutboxError('stored outbox record scope is not authorized', 'OUTBOX_RECORD_SCOPE_MISMATCH', 'authorization');
    const expectedDigest = await digestRecord(record, this.crypto);
    if (!digestMatches(record, expectedDigest)) throw new EncryptedOutboxError('stored outbox record integrity check failed', 'OUTBOX_RECORD_DIGEST_MISMATCH', 'integrity');
    return record;
  }

  async updateRaw(recordId, mutator, { retries = 3 } = {}) {
    ensureRecordId(recordId);
    let lastError = null;
    for (let attempt = 0; attempt < retries; attempt += 1) {
      const current = await this.readRaw(recordId);
      if (!current) throw new EncryptedOutboxError('outbox record was not found', 'OUTBOX_RECORD_NOT_FOUND', 'not-found');
      await this.validateRaw(current);
      const candidate = clone(current);
      let mutation;
      try {
        mutation = mutator(candidate, current);
      } catch (error) {
        throw error instanceof EncryptedOutboxError ? error : asOutboxError(error, 'OUTBOX_MUTATION_FAILED', 'state');
      }
      const next = mutation || candidate;
      await this.validateRawShapeForWrite(next, { checkSize: false });
      next.updatedAt = this.clock();
      await finalizeRecord(next, this.crypto);
      await this.validateRawShapeForWrite(next);
      try {
        return await this.withTransaction('readwrite', (store, control) => {
          const request = store.get(recordId);
          request.onsuccess = () => {
            const latest = request.result;
            if (!latest) {
              control.fail(new EncryptedOutboxError('outbox record was not found', 'OUTBOX_RECORD_NOT_FOUND', 'not-found'));
              return;
            }
            if (latest.recordDigest !== current.recordDigest) {
              control.fail(new EncryptedOutboxError('concurrent outbox update detected', 'OUTBOX_CONCURRENT_UPDATE', 'concurrency'));
              return;
            }
            const put = store.put(next);
            put.onerror = () => control.fail(put.error || new Error('outbox record update failed'));
            control.setResult(next);
          };
          request.onerror = () => control.fail(request.error || new Error('outbox record update lookup failed'));
        });
      } catch (error) {
        lastError = error;
        if (error?.code === 'OUTBOX_CONCURRENT_UPDATE') continue;
        throw asOutboxError(error);
      }
    }
    throw lastError || new EncryptedOutboxError('concurrent outbox update could not be committed', 'OUTBOX_CONCURRENT_UPDATE', 'concurrency');
  }

  async validateRawShapeForWrite(record, options = {}) {
    const shape = validateRawShape(record, options);
    if (!shape.valid) throw new EncryptedOutboxError('outbox record mutation is invalid', shape.code, 'integrity');
    return record;
  }

  async addRaw(record) {
    await this.validateRawShapeForWrite(record);
    try {
      return await this.withTransaction('readwrite', (store, control) => {
        const capacityRequest = store.getAll();
        capacityRequest.onsuccess = () => {
          const existingRecords = Array.isArray(capacityRequest.result) ? capacityRequest.result : [];
          const activeCount = existingRecords.filter((item) => item?.state !== 'deleted').length;
          const totalBytes = existingRecords.reduce((sum, item) => sum + (Number.isInteger(item?.persistedBytes) ? item.persistedBytes : 0), 0);
          if (activeCount >= this.maxRecords) {
            control.fail(new EncryptedOutboxError('outbox record limit is exhausted', 'OUTBOX_CAPACITY_EXHAUSTED', 'resource'));
            return;
          }
          if (totalBytes + record.persistedBytes > this.maxTotalBytes) {
            control.fail(new EncryptedOutboxError('outbox byte limit is exhausted', 'OUTBOX_QUOTA_EXHAUSTED', 'quota'));
            return;
          }
          const request = store.add(record);
          request.onerror = () => control.fail(request.error || new Error('outbox record insertion failed'));
          control.setResult(record);
        };
        capacityRequest.onerror = () => control.fail(capacityRequest.error || new Error('outbox capacity read failed'));
      });
    } catch (error) {
      throw asOutboxError(error);
    }
  }

  async buildRecord({ recordId, recordType, payload, metadata, createdAt, key, keyMetadata }) {
    const sessionId = sessionIdFor(recordId);
    if (!isIdentifier(sessionId, 128)) throw new EncryptedOutboxError('recordId cannot form a bounded local frame session', 'OUTBOX_RECORD_ID_INVALID', 'validation');
    const noncePrefix = new Uint8Array(4);
    cryptoFor(this.crypto).getRandomValues(noncePrefix);
    const base = {
      schema: AETHER_OUTBOX_RECORD_SCHEMA,
      schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
      recordId,
      recordType,
      scopeId: this.scopeId,
      keyId: keyMetadata.keyId,
      keyGeneration: keyMetadata.generation,
      state: 'persisted',
      createdAt,
      updatedAt: createdAt,
      metadata,
      attemptCount: 0,
      reservationId: null,
      acknowledgedAt: null,
      failedAt: null,
      failureCode: null,
      failureCategory: null,
      deletedAt: null
    };
    const aad = authenticatedMetadata(base);
    const frame = await encryptSecureJsonFrame({
      session: {
        protocol: SECURE_SYNC_PROTOCOL,
        version: SECURE_SYNC_VERSION,
        sessionId,
        deviceId: keyMetadata.keyId,
        sendDirection: 'client-to-server',
        sendKey: key,
        sendNoncePrefix: noncePrefix
      },
      sequence: '0',
      messageId: recordId,
      scopeId: this.scopeId,
      schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
      payload,
      additionalAuthenticatedData: aad,
      cryptoImpl: this.crypto
    });
    const record = { ...base, aad, frame, persistedBytes: 0 };
    await finalizeRecord(record, this.crypto);
    return record;
  }

  async enqueue({
    recordId = null,
    recordType = 'message',
    payload,
    metadata = {},
    createdAt = this.clock()
  } = {}) {
    this.assertDurableProfile();
    const resolvedRecordId = ensureRecordId(recordId || this.idFactory());
    if (!isIdentifier(recordType, RECORD_TYPE_MAX_LENGTH)) throw new EncryptedOutboxError('recordType is invalid', 'OUTBOX_RECORD_TYPE_INVALID', 'validation');
    if (!isTimestamp(createdAt)) throw new EncryptedOutboxError('createdAt is invalid', 'OUTBOX_TIMESTAMP_INVALID', 'validation');
    const safeMetadata = validateMetadata(metadata, this.maxMetadataBytes);
    const safePayload = validatePayload(payload, this.maxPayloadBytes);
    const stateHistory = ['created'];
    const { key, metadata: keyMetadata } = await this.loadStorageKey();
    stateHistory.push('encrypted');
    const record = await this.buildRecord({ recordId: resolvedRecordId, recordType, payload: safePayload.payload, metadata: safeMetadata, createdAt, key, keyMetadata });
    try {
      await this.addRaw(record);
      stateHistory.push('persisted');
      if (typeof this.faultInjector === 'function') await this.faultInjector('after-persist', publicRecord(record));
      const ready = await this.updateRaw(resolvedRecordId, (candidate) => {
        ensureTransition(candidate.state, 'ready');
        candidate.state = 'ready';
        return candidate;
      });
      stateHistory.push('ready');
      return { ok: true, status: 'ready', code: 'OUTBOX_RECORD_READY', state: ready.state, stateHistory, record: publicRecord(ready) };
    } catch (error) {
      const safe = asOutboxError(error);
      this.lastFailure = { code: safe.code, category: safe.category };
      if (safe.code === 'OUTBOX_DUPLICATE_ID') throw new EncryptedOutboxError('recordId already exists', 'OUTBOX_DUPLICATE_ID', 'duplicate');
      throw safe;
    }
  }

  async recoverPending() {
    const pending = (await this.readAllRaw()).filter((record) => record?.state === 'persisted');
    if (!pending.length) return { ok: true, status: 'unchanged', code: 'OUTBOX_NO_PENDING_RECORDS', recovered: [], failed: [] };
    const keyContext = await this.loadStorageKey();
    const recovered = [];
    const failed = [];
    for (const record of pending) {
      try {
        await this.validateRaw(record);
        await this.decryptRecordPayload(record, keyContext);
        const next = await this.updateRaw(record.recordId, (candidate) => {
          ensureTransition(candidate.state, 'ready');
          candidate.state = 'ready';
          return candidate;
        });
        recovered.push(publicRecord(next));
      } catch (error) {
        const safe = asOutboxError(error, 'OUTBOX_RECOVERY_FAILED', 'recovery');
        if (safe.category === 'key-lifecycle' || safe.category === 'revoked' || safe.category === 'invalidated' || safe.category === 'recovery-required' || safe.category === 'authorization') throw safe;
        failed.push({ recordId: record.recordId, code: safe.code, category: safe.category });
      }
    }
    return { ok: failed.length === 0, status: failed.length ? 'partial' : 'recovered', code: failed.length ? 'OUTBOX_RECOVERY_PARTIAL' : 'OUTBOX_RECOVERED', recovered, failed };
  }

  async requireCurrentKeyForRecord(record) {
    if (!record || record.state === 'deleted') return null;
    const current = await this.loadStorageKey();
    if (record.keyId !== current.metadata.keyId || record.keyGeneration !== current.metadata.generation) {
      throw new EncryptedOutboxError('record key generation is not currently authorized', 'OUTBOX_KEY_GENERATION_UNAVAILABLE', 'key-lifecycle');
    }
    return current;
  }

  async decryptRecordPayload(record, keyContext = null, {
    recordVersion = AETHER_OUTBOX_RECORD_VERSION,
    aadSchemaVersion = recordVersion,
    frameSchemaVersion = recordVersion
  } = {}) {
    await this.validateRaw(record, { allowDeleted: false, recordVersion, aadSchemaVersion, frameSchemaVersion });
    const { key, metadata } = keyContext && keyContext.key ? keyContext : await this.requireCurrentKeyForRecord(record);
    if (record.keyId !== metadata.keyId || record.keyGeneration !== metadata.generation) throw new EncryptedOutboxError('record key generation is not currently authorized', 'OUTBOX_KEY_GENERATION_UNAVAILABLE', 'key-lifecycle');
    try {
      const payload = await decryptSecureJsonFrame({
        session: {
          protocol: SECURE_SYNC_PROTOCOL,
          version: SECURE_SYNC_VERSION,
          sessionId: sessionIdFor(record.recordId),
          deviceId: `reader:${record.keyId}`,
          peerDeviceId: record.keyId,
          receiveDirection: 'client-to-server',
          receiveKey: key,
          receiveNoncePrefix: noncePrefixFromFrame(record.frame)
        },
        frame: record.frame,
        expectedScopeId: record.scopeId,
        expectedSchemaVersion: frameSchemaVersion,
        additionalAuthenticatedData: record.aad,
        cryptoImpl: this.crypto
      });
      return payload.payload;
    } catch (error) {
      if (error instanceof EncryptedOutboxError) throw error;
      throw new EncryptedOutboxError('encrypted payload authentication failed', 'OUTBOX_AUTHENTICATION_FAILED', 'integrity');
    }
  }

  async get(recordId, { decrypt = false, includePayload = false, recover = true } = {}) {
    ensureRecordId(recordId);
    let record = await this.readRaw(recordId);
    if (!record) return { ok: true, status: 'missing', code: 'OUTBOX_RECORD_NOT_FOUND', record: null };
    await this.validateRaw(record);
    if (record.state === 'persisted' && recover) {
      await this.recoverPending();
      record = await this.readRaw(recordId);
      await this.validateRaw(record);
    }
    const output = { ok: true, status: record.state, code: 'OUTBOX_RECORD_READ', record: publicRecord(record) };
    if (decrypt || includePayload) output.payload = await this.decryptRecordPayload(record);
    return output;
  }

  async read(recordId) {
    return this.get(recordId, { decrypt: true });
  }

  async list({ states = null, includeDeleted = false, decrypt = false, includePayload = false, recover = true } = {}) {
    if (recover) await this.recoverPending();
    const rawRecords = await this.readAllRaw();
    const wantedStates = states === null ? null : new Set(Array.isArray(states) ? states : [states]);
    const output = [];
    for (const raw of rawRecords) {
      await this.validateRaw(raw);
      if (!includeDeleted && raw.state === 'deleted') continue;
      if (wantedStates && !wantedStates.has(raw.state)) continue;
      const item = { ok: true, status: raw.state, record: publicRecord(raw) };
      if (decrypt || includePayload) item.payload = await this.decryptRecordPayload(raw);
      output.push(item);
    }
    output.sort((left, right) => left.record.createdAt.localeCompare(right.record.createdAt) || left.record.recordId.localeCompare(right.record.recordId));
    return { ok: true, status: 'available', code: 'OUTBOX_RECORDS_LISTED', records: output };
  }

  async reserve(recordId, { reservationId = null } = {}) {
    ensureRecordId(recordId);
    const resolvedReservationId = ensureRecordId(reservationId || this.idFactory());
    const next = await this.updateRaw(recordId, (candidate) => {
      if (candidate.state === 'reserved' && candidate.reservationId === resolvedReservationId) return candidate;
      ensureTransition(candidate.state, 'reserved');
      candidate.state = 'reserved';
      candidate.reservationId = resolvedReservationId;
      candidate.attemptCount += 1;
      candidate.failureCode = null;
      candidate.failureCategory = null;
      return candidate;
    });
    return { ok: true, status: 'reserved', code: 'OUTBOX_RECORD_RESERVED', record: publicRecord(next) };
  }

  async release(recordId, { reservationId = null } = {}) {
    ensureRecordId(recordId);
    const next = await this.updateRaw(recordId, (candidate) => {
      if (candidate.state === 'ready' && reservationId === null) return candidate;
      if (candidate.state !== 'reserved') throw new EncryptedOutboxError('only a reserved record can be released', 'OUTBOX_TRANSITION_INVALID', 'state');
      if (reservationId !== null && candidate.reservationId !== reservationId) throw new EncryptedOutboxError('reservation does not match', 'OUTBOX_RESERVATION_MISMATCH', 'state');
      ensureTransition(candidate.state, 'ready');
      candidate.state = 'ready';
      candidate.reservationId = null;
      return candidate;
    });
    return { ok: true, status: 'ready', code: 'OUTBOX_RECORD_RELEASED', record: publicRecord(next) };
  }

  async acknowledgeLocally(recordId, { reservationId = null } = {}) {
    ensureRecordId(recordId);
    const next = await this.updateRaw(recordId, (candidate) => {
      if (candidate.state === 'acknowledged-locally') return candidate;
      if (candidate.state !== 'ready' && candidate.state !== 'reserved') throw new EncryptedOutboxError('record is not ready for local acknowledgement', 'OUTBOX_TRANSITION_INVALID', 'state');
      if (reservationId !== null && candidate.reservationId !== reservationId) throw new EncryptedOutboxError('reservation does not match', 'OUTBOX_RESERVATION_MISMATCH', 'state');
      ensureTransition(candidate.state, 'acknowledged-locally');
      candidate.state = 'acknowledged-locally';
      candidate.acknowledgedAt = this.clock();
      candidate.reservationId = null;
      return candidate;
    });
    return { ok: true, status: 'acknowledged-locally', code: 'OUTBOX_LOCAL_ACKNOWLEDGED', record: publicRecord(next), remoteDelivered: false };
  }

  async fail(recordId, { code = 'OUTBOX_RECORD_FAILED', category = 'operation' } = {}) {
    ensureRecordId(recordId);
    if (!boundedString(code, MAX_ERROR_CODE_LENGTH) || !/^[A-Za-z0-9_.:-]+$/u.test(code)) throw new EncryptedOutboxError('failure code is invalid', 'OUTBOX_FAILURE_CODE_INVALID', 'validation');
    if (!boundedString(category, MAX_FAILURE_CATEGORY_LENGTH) || !/^[A-Za-z0-9_.:-]+$/u.test(category)) throw new EncryptedOutboxError('failure category is invalid', 'OUTBOX_FAILURE_CATEGORY_INVALID', 'validation');
    const next = await this.updateRaw(recordId, (candidate) => {
      if (candidate.state === 'failed' && candidate.failureCode === code && candidate.failureCategory === category) return candidate;
      ensureTransition(candidate.state, 'failed');
      candidate.state = 'failed';
      candidate.failedAt = this.clock();
      candidate.failureCode = code;
      candidate.failureCategory = category;
      candidate.reservationId = null;
      return candidate;
    });
    return { ok: true, status: 'failed', code: 'OUTBOX_RECORD_FAILED', record: publicRecord(next) };
  }

  async retry(recordId) {
    ensureRecordId(recordId);
    const keyContext = await this.loadStorageKey();
    const current = await this.readRaw(recordId);
    if (!current) throw new EncryptedOutboxError('outbox record was not found', 'OUTBOX_RECORD_NOT_FOUND', 'not-found');
    await this.decryptRecordPayload(current, keyContext);
    const next = await this.updateRaw(recordId, (candidate) => {
      ensureTransition(candidate.state, 'ready');
      candidate.state = 'ready';
      candidate.failedAt = null;
      candidate.failureCode = null;
      candidate.failureCategory = null;
      return candidate;
    });
    return { ok: true, status: 'ready', code: 'OUTBOX_RECORD_RETRY_READY', record: publicRecord(next) };
  }

  async delete(recordId) {
    ensureRecordId(recordId);
    const existing = await this.readRaw(recordId);
    if (!existing) return { ok: true, status: 'missing', code: 'OUTBOX_RECORD_ALREADY_ABSENT', state: 'deleted', record: null };
    await this.validateRaw(existing);
    if (existing.state === 'deleted') return { ok: true, status: 'deleted', code: 'OUTBOX_RECORD_ALREADY_DELETED', record: publicRecord(existing) };
    const tombstone = {
      schema: AETHER_OUTBOX_RECORD_SCHEMA,
      schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
      recordId: existing.recordId,
      recordType: existing.recordType,
      scopeId: existing.scopeId,
      keyId: existing.keyId,
      keyGeneration: existing.keyGeneration,
      state: 'deleted',
      createdAt: existing.createdAt,
      updatedAt: this.clock(),
      metadata: clone(existing.metadata),
      attemptCount: existing.attemptCount,
      reservationId: null,
      acknowledgedAt: existing.acknowledgedAt || null,
      failedAt: existing.failedAt || null,
      failureCode: null,
      failureCategory: null,
      deletedAt: this.clock(),
      persistedBytes: 0
    };
    await finalizeRecord(tombstone, this.crypto);
    try {
      const next = await this.withTransaction('readwrite', (store, control) => {
        const request = store.get(recordId);
        request.onsuccess = () => {
          const latest = request.result;
          if (!latest) {
            control.setResult(null);
            return;
          }
          // A racing delete is a successful idempotent outcome. The tombstone
          // is the winning final state, so the loser must not surface a
          // spurious concurrency failure to its caller.
          if (latest.state === 'deleted') {
            control.setResult(latest);
            return;
          }
          if (latest.recordDigest !== existing.recordDigest) {
            control.fail(new EncryptedOutboxError('concurrent outbox update detected', 'OUTBOX_CONCURRENT_UPDATE', 'concurrency'));
            return;
          }
          const put = store.put(tombstone);
          put.onerror = () => control.fail(put.error || new Error('outbox tombstone write failed'));
          control.setResult(tombstone);
        };
        request.onerror = () => control.fail(request.error || new Error('outbox deletion lookup failed'));
      });
      if (!next) return { ok: true, status: 'missing', code: 'OUTBOX_RECORD_ALREADY_ABSENT', state: 'deleted', record: null };
      await this.validateRaw(next);
      return {
        ok: true,
        status: 'deleted',
        code: next.state === 'deleted' && next.recordDigest !== tombstone.recordDigest
          ? 'OUTBOX_RECORD_ALREADY_DELETED'
          : 'OUTBOX_RECORD_DELETED',
        record: publicRecord(next)
      };
    } catch (error) {
      throw asOutboxError(error);
    }
  }

  async inspectStoredRecord(recordId) {
    const record = await this.readRaw(recordId);
    return record ? clone(record) : null;
  }

  diagnostics() {
    return {
      ok: true,
      backend: 'indexeddb',
      databaseName: this.dbName,
      databaseVersion: AETHER_OUTBOX_DATABASE_VERSION,
      objectStore: AETHER_OUTBOX_OBJECT_STORE,
      recordVersion: AETHER_OUTBOX_RECORD_VERSION,
      legacyRecordVersion: AETHER_OUTBOX_LEGACY_RECORD_VERSION,
      migration: 'v1-to-v2-required-on-open',
      durabilityPolicy: AETHER_OUTBOX_DURABILITY_POLICY,
      durabilityMode: this.durabilityMode,
      durableStorageAvailable: this.durabilityMode === 'persistent-profile',
      hardwareBacked: 'not-asserted',
      encryptedPayloadsOnly: true,
      ordinaryPersistenceFallback: false,
      networkEnabled: false,
      remoteDeliveryClaim: false,
      maxRecords: this.maxRecords,
      maxPayloadBytes: this.maxPayloadBytes,
      maxMetadataBytes: this.maxMetadataBytes,
      maxTotalBytes: this.maxTotalBytes,
      lastFailure: this.lastFailure
    };
  }
}

export function describeEncryptedOutboxBoundary() {
  return Object.freeze({
    schema: AETHER_OUTBOX_RECORD_SCHEMA,
    schemaVersion: AETHER_OUTBOX_RECORD_VERSION,
    databaseVersion: AETHER_OUTBOX_DATABASE_VERSION,
    database: AETHER_OUTBOX_DATABASE_NAME,
    objectStore: AETHER_OUTBOX_OBJECT_STORE,
    migration: 'v1-to-v2-required-on-open; decrypt-and-re-encrypt under v2 bindings',
    durabilityPolicy: AETHER_OUTBOX_DURABILITY_POLICY,
    callerRequirement: 'declare persistent-profile before any durable operation; ephemeral-only and unknown modes fail closed',
    hardwareBacked: 'not-asserted',
    states: [...AETHER_OUTBOX_STATES],
    encryption: 'M1 AES-GCM secure frame with authenticated envelope metadata',
    keyLifecycle: 'M2 device CryptoKey generation through deriveDeviceBoundOutboxKey; M3 session secrets are never persisted',
    fallback: 'none; IndexedDB and key availability failures are fail-closed',
    delivery: 'local persistence only; no remote acknowledgement or delivery claim',
    transport: 'disabled'
  });
}
