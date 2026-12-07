import {
  SecureSyncError,
  fingerprintPublicKey,
  generateEphemeralKeyPair,
  generateIdentityKeyPair,
  importEphemeralPublicKey,
  importIdentityPublicKey
} from './secure-sync.js';
import {
  updateSyncKeyLifecycle,
  validateSyncPolicy
} from './sync.js';
import { nowIso } from './id.js';

export const SECURE_KEY_DATABASE_NAME = 'aether-secure-keyring-v1';
export const SECURE_KEY_DATABASE_VERSION = 1;
export const SECURE_KEY_OBJECT_STORE = 'keys';
export const SECURE_KEY_LIFECYCLE_STORE = 'lifecycle';
export const SECURE_KEY_RECORD_SCHEMA = 'aether.secure.key-record';
export const SECURE_KEY_LIFECYCLE_SCHEMA = 'aether.secure.key-lifecycle';
export const SECURE_KEY_RECORD_VERSION = 1;
export const SECURE_KEY_ROLES = Object.freeze(['identity', 'device']);
export const SECURE_KEY_STATES = Object.freeze(['available', 'revoked', 'recovery-required']);

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const IDENTITY_ALGORITHM = 'ECDSA-P256-SHA256';
const DEVICE_ALGORITHM = 'ECDH-P256';

export class SecureKeyStoreError extends Error {
  constructor(message, code = 'SECURE_KEY_STORE_INVALID', category = 'key-store') {
    super(message);
    this.name = 'SecureKeyStoreError';
    this.code = code;
    this.category = category;
  }
}

function requireIdentifier(value, label) {
  if (typeof value !== 'string' || !IDENTIFIER_PATTERN.test(value)) {
    throw new SecureKeyStoreError(`${label} is invalid`, 'SECURE_KEY_IDENTIFIER_INVALID');
  }
  return value;
}

function requireRole(role) {
  if (!SECURE_KEY_ROLES.includes(role)) throw new SecureKeyStoreError('key role is invalid', 'SECURE_KEY_ROLE_INVALID');
  return role;
}

function expectedAlgorithm(role) {
  return role === 'identity' ? IDENTITY_ALGORITHM : DEVICE_ALGORITHM;
}

function defaultKeyId(role, deviceId) {
  return `${role}:${deviceId}`;
}

function defaultScopeId(scopeId) {
  return scopeId || 'local:aether';
}

function cryptoFor(cryptoImpl) {
  const implementation = cryptoImpl || globalThis.crypto;
  if (!implementation?.subtle || typeof implementation.getRandomValues !== 'function') {
    throw new SecureKeyStoreError('Web Crypto API is required', 'SECURE_KEY_CRYPTO_UNAVAILABLE', 'crypto');
  }
  return implementation;
}

function isCryptoKey(value) {
  return Boolean(value && typeof value === 'object' && typeof value.type === 'string' && typeof value.algorithm === 'object');
}

function classifyKeyStorageError(error) {
  const message = error?.message || String(error || 'secure key storage operation failed');
  if (/quota|exceeded|max.?size/i.test(message) || error?.name === 'QuotaExceededError') return 'quota';
  if (/private|security|permission|denied|blocked/i.test(message) || ['NotAllowedError', 'SecurityError'].includes(error?.name)) return 'permission-or-private-mode';
  if (error?.name === 'AbortError' || /transaction.*abort|transaction.*inactive/i.test(message)) return 'transaction-aborted';
  if (error?.name === 'InvalidStateError' || /invalid state|connection is closing/i.test(message)) return 'storage-connection';
  if (/unavailable|not supported/i.test(message)) return 'unavailable';
  return 'storage';
}

function safeError(error) {
  if (error instanceof SecureKeyStoreError) return error;
  if (error instanceof SecureSyncError) return new SecureKeyStoreError('cryptographic key operation failed', error.code, 'crypto');
  const category = classifyKeyStorageError(error);
  return new SecureKeyStoreError('secure key storage operation failed', `SECURE_KEY_${category.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}`, category);
}

function failureResult(error) {
  const safe = safeError(error);
  if (safe.category === 'crypto') {
    return { ok: false, status: 'error', code: safe.code, category: safe.category, recoveryRequired: false };
  }
  return { ok: false, status: 'unavailable', code: safe.code, category: safe.category, recoveryRequired: true };
}

function lifecycleMarkerFromRecord(record, state = record.state) {
  return {
    schema: SECURE_KEY_LIFECYCLE_SCHEMA,
    schemaVersion: SECURE_KEY_RECORD_VERSION,
    keyId: record.keyId,
    role: record.role,
    deviceId: record.deviceId,
    scopeId: record.scopeId,
    algorithm: record.algorithm,
    state,
    generation: record.generation,
    publicKeySpki: record.publicKeySpki || null,
    fingerprint: record.fingerprint || null,
    privateKeyExtractable: false,
    createdAt: record.createdAt || null,
    updatedAt: record.updatedAt || null,
    revokedAt: record.revokedAt || null,
    recoveryRequiredAt: record.recoveryRequiredAt || null,
    failureCode: record.failureCode || null,
    failureCategory: record.failureCategory || null
  };
}

function metadataFromRecord(record, fallbackKeyId = null) {
  if (!record || typeof record !== 'object') return null;
  const keyId = typeof record.keyId === 'string' ? record.keyId : fallbackKeyId;
  if (!keyId) return null;
  return {
    schema: SECURE_KEY_RECORD_SCHEMA,
    schemaVersion: SECURE_KEY_RECORD_VERSION,
    keyId,
    role: SECURE_KEY_ROLES.includes(record.role) ? record.role : 'unknown',
    deviceId: typeof record.deviceId === 'string' ? record.deviceId : null,
    scopeId: typeof record.scopeId === 'string' ? record.scopeId : null,
    algorithm: typeof record.algorithm === 'string' ? record.algorithm : null,
    state: SECURE_KEY_STATES.includes(record.state) ? record.state : 'recovery-required',
    generation: Number.isInteger(record.generation) && record.generation > 0 ? record.generation : null,
    publicKeySpki: typeof record.publicKeySpki === 'string' ? record.publicKeySpki : null,
    fingerprint: typeof record.fingerprint === 'string' ? record.fingerprint : null,
    privateKeyExtractable: record.privateKeyExtractable === false ? false : null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
    revokedAt: typeof record.revokedAt === 'string' ? record.revokedAt : null,
    recoveryRequiredAt: typeof record.recoveryRequiredAt === 'string' ? record.recoveryRequiredAt : null,
    failureCode: typeof record.failureCode === 'string' ? record.failureCode : null,
    failureCategory: typeof record.failureCategory === 'string' ? record.failureCategory : null,
    lifecycleMetadata: 'redacted; no reason, payload, credential or secret retained',
    storageSecurity: 'non-extractable-CryptoKey; hardware-backed status not asserted'
  };
}

function recordShapeValid(record, expectedKeyId = null) {
  if (!record || typeof record !== 'object') return { valid: false, code: 'KEY_RECORD_CORRUPT' };
  if (record.schema !== SECURE_KEY_RECORD_SCHEMA || record.schemaVersion !== SECURE_KEY_RECORD_VERSION) return { valid: false, code: 'KEY_RECORD_SCHEMA_INVALID' };
  if (typeof record.keyId !== 'string' || !IDENTIFIER_PATTERN.test(record.keyId) || (expectedKeyId && record.keyId !== expectedKeyId)) return { valid: false, code: 'KEY_RECORD_IDENTIFIER_INVALID' };
  if (!SECURE_KEY_ROLES.includes(record.role)) return { valid: false, code: 'KEY_RECORD_ROLE_INVALID' };
  if (!SECURE_KEY_STATES.includes(record.state)) return { valid: false, code: 'KEY_RECORD_STATE_INVALID' };
  if (typeof record.deviceId !== 'string' || !IDENTIFIER_PATTERN.test(record.deviceId)) return { valid: false, code: 'KEY_RECORD_DEVICE_INVALID' };
  if (typeof record.scopeId !== 'string' || !IDENTIFIER_PATTERN.test(record.scopeId)) return { valid: false, code: 'KEY_RECORD_SCOPE_INVALID' };
  if (record.algorithm !== expectedAlgorithm(record.role)) return { valid: false, code: 'KEY_RECORD_ALGORITHM_INVALID' };
  if (!Number.isInteger(record.generation) || record.generation < 1) return { valid: false, code: 'KEY_RECORD_GENERATION_INVALID' };
  if (record.state !== 'recovery-required' && (typeof record.publicKeySpki !== 'string' || !record.publicKeySpki)) return { valid: false, code: 'KEY_RECORD_PUBLIC_KEY_MISSING' };
  if (record.state !== 'recovery-required' && (typeof record.fingerprint !== 'string' || !record.fingerprint)) return { valid: false, code: 'KEY_RECORD_FINGERPRINT_MISSING' };
  if (record.state === 'available' && (!isCryptoKey(record.privateKey) || record.privateKey.type !== 'private')) return { valid: false, code: 'KEY_PRIVATE_KEY_MISSING' };
  if (record.state === 'available' && record.privateKey.extractable !== false) return { valid: false, code: 'KEY_PRIVATE_KEY_EXTRACTABLE' };
  if (record.state === 'revoked' && record.privateKey) return { valid: false, code: 'KEY_REVOKED_PRIVATE_KEY_PRESENT' };
  if (record.state === 'recovery-required' && record.privateKey) return { valid: false, code: 'KEY_RECOVERY_PRIVATE_KEY_PRESENT' };
  return { valid: true };
}

function lifecycleMarkerValid(marker, expectedKeyId) {
  if (!marker || typeof marker !== 'object') return false;
  if (marker.schema !== SECURE_KEY_LIFECYCLE_SCHEMA || marker.schemaVersion !== SECURE_KEY_RECORD_VERSION) return false;
  if (marker.keyId !== expectedKeyId || !SECURE_KEY_ROLES.includes(marker.role) || !SECURE_KEY_STATES.includes(marker.state)) return false;
  if (typeof marker.deviceId !== 'string' || !IDENTIFIER_PATTERN.test(marker.deviceId)) return false;
  if (typeof marker.scopeId !== 'string' || !IDENTIFIER_PATTERN.test(marker.scopeId)) return false;
  if (marker.algorithm !== expectedAlgorithm(marker.role) || !Number.isInteger(marker.generation) || marker.generation < 1) return false;
  if (marker.state !== 'recovery-required' && (typeof marker.publicKeySpki !== 'string' || typeof marker.fingerprint !== 'string')) return false;
  if (Object.hasOwn(marker, 'privateKey')) return false;
  return true;
}

function lifecycleMarkerMatchesRecord(marker, record) {
  if (marker.state !== 'available') return true;
  return marker.role === record.role
    && marker.deviceId === record.deviceId
    && marker.scopeId === record.scopeId
    && marker.algorithm === record.algorithm
    && marker.generation === record.generation
    && marker.publicKeySpki === record.publicKeySpki
    && marker.fingerprint === record.fingerprint;
}

function compareBytes(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) if (left[index] !== right[index]) return false;
  return true;
}

function transactionError(transaction, fallback = 'IndexedDB transaction failed') {
  return transaction.error || new Error(fallback);
}

export function serializeKeyMetadata(metadata) {
  const safe = metadataFromRecord(metadata, metadata?.keyId);
  return safe ? { ...safe } : null;
}

export class IndexedDBSecureKeyStore {
  constructor({
    indexedDB = globalThis.indexedDB,
    cryptoImpl = globalThis.crypto,
    dbName = SECURE_KEY_DATABASE_NAME,
    dbVersion = SECURE_KEY_DATABASE_VERSION,
    transactionFactory = null,
    clock = nowIso
  } = {}) {
    this.indexedDB = indexedDB;
    this.crypto = cryptoImpl;
    this.dbName = dbName;
    this.dbVersion = dbVersion;
    this.transactionFactory = transactionFactory;
    this.clock = clock;
    this.db = null;
    this.openPromise = null;
    this.lastFailure = null;
  }

  async open() {
    if (this.db) return this.db;
    if (this.openPromise) return this.openPromise;
    if (!this.indexedDB || typeof this.indexedDB.open !== 'function') throw new SecureKeyStoreError('IndexedDB is unavailable', 'SECURE_KEY_INDEXEDDB_UNAVAILABLE', 'unavailable');
    this.openPromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = this.indexedDB.open(this.dbName, this.dbVersion);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(SECURE_KEY_OBJECT_STORE)) database.createObjectStore(SECURE_KEY_OBJECT_STORE, { keyPath: 'keyId' });
        if (!database.objectStoreNames.contains(SECURE_KEY_LIFECYCLE_STORE)) database.createObjectStore(SECURE_KEY_LIFECYCLE_STORE, { keyPath: 'keyId' });
      };
      request.onsuccess = () => {
        this.db = request.result;
        this.db.onversionchange = () => {
          this.db?.close();
          this.db = null;
          this.openPromise = null;
        };
        resolve(this.db);
      };
      request.onerror = () => reject(request.error || new Error('IndexedDB could not be opened'));
      request.onblocked = () => reject(new Error('IndexedDB key-store upgrade is blocked'));
    }).catch((error) => {
      this.openPromise = null;
      throw error;
    });
    return this.openPromise;
  }

  close() {
    this.db?.close();
    this.db = null;
    this.openPromise = null;
  }

  failure(error) {
    const result = failureResult(error);
    this.lastFailure = { code: result.code, category: result.category };
    return result;
  }

  createTransaction(mode) {
    if (this.transactionFactory) return this.transactionFactory(this.db, [SECURE_KEY_OBJECT_STORE, SECURE_KEY_LIFECYCLE_STORE], mode);
    return this.db.transaction([SECURE_KEY_OBJECT_STORE, SECURE_KEY_LIFECYCLE_STORE], mode);
  }

  async readLifecycleRecord(keyId) {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.createTransaction('readonly');
        const request = transaction.objectStore(SECURE_KEY_LIFECYCLE_STORE).get(keyId);
        let value;
        request.onsuccess = () => { value = request.result || null; };
        request.onerror = () => reject(request.error || new Error('IndexedDB key lifecycle read failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transactionError(transaction));
        transaction.onabort = () => reject(transactionError(transaction, 'IndexedDB transaction aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async readRecord(keyId) {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.createTransaction('readonly');
        const request = transaction.objectStore(SECURE_KEY_OBJECT_STORE).get(keyId);
        let value;
        request.onsuccess = () => { value = request.result || null; };
        request.onerror = () => reject(request.error || new Error('IndexedDB key read failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transactionError(transaction));
        transaction.onabort = () => reject(transactionError(transaction, 'IndexedDB transaction aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async readAllRecords() {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.createTransaction('readonly');
        const request = transaction.objectStore(SECURE_KEY_OBJECT_STORE).getAll();
        let value = [];
        request.onsuccess = () => { value = Array.isArray(request.result) ? request.result : []; };
        request.onerror = () => reject(request.error || new Error('IndexedDB key listing failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transactionError(transaction));
        transaction.onabort = () => reject(transactionError(transaction, 'IndexedDB transaction aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async readAllLifecycleRecords() {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = this.createTransaction('readonly');
        const request = transaction.objectStore(SECURE_KEY_LIFECYCLE_STORE).getAll();
        let value = [];
        request.onsuccess = () => { value = Array.isArray(request.result) ? request.result : []; };
        request.onerror = () => reject(request.error || new Error('IndexedDB key lifecycle listing failed'));
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transactionError(transaction));
        transaction.onabort = () => reject(transactionError(transaction, 'IndexedDB transaction aborted'));
      } catch (error) {
        reject(error);
      }
    });
  }

  async writeTransaction(executor) {
    await this.open();
    return new Promise((resolve, reject) => {
      let transaction;
      let result;
      let failed = false;
      const fail = (error) => {
        if (failed) return;
        failed = true;
        try { transaction?.abort(); } catch { /* the transaction already failed */ }
        reject(error);
      };
      try {
        transaction = this.createTransaction('readwrite');
        const store = transaction.objectStore(SECURE_KEY_OBJECT_STORE);
        const lifecycleStore = transaction.objectStore(SECURE_KEY_LIFECYCLE_STORE);
        executor(store, {
          setResult: (value) => { result = value; },
          fail
        }, lifecycleStore);
        transaction.oncomplete = () => {
          if (!failed) resolve(result);
        };
        transaction.onerror = () => fail(transactionError(transaction));
        transaction.onabort = () => fail(transactionError(transaction, 'IndexedDB transaction aborted'));
      } catch (error) {
        fail(error);
      }
    });
  }

  async markRecoveryRequiredInternal(keyId, code, category = 'integrity') {
    try {
      return await this.writeTransaction((store, control, lifecycleStore) => {
        const request = store.get(keyId);
        request.onsuccess = () => {
          const record = request.result;
          const markerRequest = lifecycleStore.get(keyId);
          markerRequest.onsuccess = () => {
            const marker = markerRequest.result;
            if (!record) {
              if (!marker) {
                control.setResult({ ok: false, status: 'missing', code: 'KEY_NOT_FOUND', recoveryRequired: true, canRegenerate: false, metadata: null });
                return;
              }
              const now = this.clock();
              marker.state = marker.state === 'revoked' ? 'revoked' : 'recovery-required';
              marker.updatedAt = now;
              marker.recoveryRequiredAt = marker.state === 'revoked' ? marker.recoveryRequiredAt || null : marker.recoveryRequiredAt || now;
              marker.failureCode = marker.state === 'revoked' ? 'KEY_REVOKED' : code;
              marker.failureCategory = marker.state === 'revoked' ? 'revocation' : category;
              const markerPut = lifecycleStore.put(marker);
              markerPut.onerror = () => control.fail(markerPut.error || new Error('missing key lifecycle marker write failed'));
              control.setResult(marker.state === 'revoked'
                ? { ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(marker, keyId) }
                : { ok: false, status: 'recovery-required', code, recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(marker, keyId) });
              return;
            }
            if (record.state === 'revoked') {
              const now = this.clock();
              delete record.privateKey;
              record.updatedAt = now;
              record.privateKeyExtractable = false;
              const put = store.put(record);
              put.onerror = () => control.fail(put.error || new Error('revoked key cleanup failed'));
              const markerValue = { ...lifecycleMarkerFromRecord(record, 'revoked'), ...(marker || {}) };
              markerValue.state = 'revoked';
              markerValue.updatedAt = now;
              markerValue.failureCode = 'KEY_REVOKED';
              markerValue.failureCategory = 'revocation';
              const markerPut = lifecycleStore.put(markerValue);
              markerPut.onerror = () => control.fail(markerPut.error || new Error('revoked key lifecycle cleanup failed'));
              control.setResult({ ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(record, keyId) });
              return;
            }
            const now = this.clock();
            delete record.privateKey;
            record.state = 'recovery-required';
            record.updatedAt = now;
            record.recoveryRequiredAt = record.recoveryRequiredAt || now;
            record.failureCode = code;
            record.failureCategory = category;
            record.privateKeyExtractable = false;
            const put = store.put(record);
            put.onerror = () => control.fail(put.error || new Error('key recovery marker write failed'));
            const markerValue = { ...lifecycleMarkerFromRecord(record, 'recovery-required'), ...(marker || {}) };
            markerValue.state = 'recovery-required';
            markerValue.updatedAt = now;
            markerValue.recoveryRequiredAt = markerValue.recoveryRequiredAt || now;
            markerValue.failureCode = code;
            markerValue.failureCategory = category;
            const markerPut = lifecycleStore.put(markerValue);
            markerPut.onerror = () => control.fail(markerPut.error || new Error('key lifecycle recovery marker write failed'));
            control.setResult({ ok: false, status: 'recovery-required', code, recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(record, keyId) });
          };
          markerRequest.onerror = () => control.fail(markerRequest.error || new Error('key lifecycle marker read failed'));
        };
        request.onerror = () => control.fail(request.error || new Error('key recovery marker read failed'));
      });
    } catch (error) {
      return this.failure(error);
    }
  }

  async validateLoadedRecord(record, keyId) {
    const shape = recordShapeValid(record, keyId);
    if (!shape.valid) return { valid: false, code: shape.code };
    if (record.state !== 'available') return { valid: true, state: record.state };
    const crypto = cryptoFor(this.crypto);
    let publicKey;
    try {
      publicKey = record.role === 'identity'
        ? await importIdentityPublicKey(record.publicKeySpki, { cryptoImpl: crypto })
        : await importEphemeralPublicKey(record.publicKeySpki, { cryptoImpl: crypto });
      const fingerprint = await fingerprintPublicKey(record.publicKeySpki, { cryptoImpl: crypto });
      if (fingerprint !== record.fingerprint) return { valid: false, code: 'KEY_FINGERPRINT_MISMATCH' };
      if (record.role === 'identity') {
        const challenge = new TextEncoder().encode(`aether-key-check:${record.keyId}:${record.generation}`);
        const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, record.privateKey, challenge);
        const verified = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signature, challenge);
        if (!verified) return { valid: false, code: 'KEY_PAIR_MISMATCH' };
      } else {
        const probe = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
        const left = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, record.privateKey, 256));
        const right = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: probe.publicKey }, probe.privateKey, 256));
        if (!compareBytes(left, right)) return { valid: false, code: 'KEY_PAIR_MISMATCH' };
      }
      return { valid: true, state: 'available', publicKey };
    } catch {
      return { valid: false, code: 'KEY_CRYPTO_INVALID' };
    }
  }

  async createKey({ role, deviceId, scopeId = 'local:aether', keyId = null } = {}) {
    requireRole(role);
    requireIdentifier(deviceId, 'deviceId');
    const resolvedScopeId = requireIdentifier(defaultScopeId(scopeId), 'scopeId');
    const resolvedKeyId = requireIdentifier(keyId || defaultKeyId(role, deviceId), 'keyId');
    try {
      const crypto = cryptoFor(this.crypto);
      const keyPair = role === 'identity'
        ? await generateIdentityKeyPair({ cryptoImpl: crypto })
        : await generateEphemeralKeyPair({ cryptoImpl: crypto });
      if (keyPair.privateKeyExtractable !== false) throw new SecureKeyStoreError('private key must be non-extractable', 'SECURE_KEY_EXTRACTABILITY_INVALID', 'crypto');
      const now = this.clock();
      const record = {
        schema: SECURE_KEY_RECORD_SCHEMA,
        schemaVersion: SECURE_KEY_RECORD_VERSION,
        keyId: resolvedKeyId,
        role,
        deviceId,
        scopeId: resolvedScopeId,
        algorithm: expectedAlgorithm(role),
        state: 'available',
        generation: 1,
        publicKeySpki: keyPair.publicKeySpki,
        fingerprint: keyPair.fingerprint || await fingerprintPublicKey(keyPair.publicKeySpki, { cryptoImpl: crypto }),
        privateKeyExtractable: keyPair.privateKeyExtractable,
        privateKey: keyPair.privateKey,
        createdAt: now,
        updatedAt: now,
        revokedAt: null,
        recoveryRequiredAt: null,
        failureCode: null,
        failureCategory: null
      };
      return await this.writeTransaction((store, control, lifecycleStore) => {
        const request = store.get(resolvedKeyId);
        request.onsuccess = () => {
          const existing = request.result;
          const markerRequest = lifecycleStore.get(resolvedKeyId);
          markerRequest.onsuccess = () => {
            const marker = markerRequest.result;
            if (existing) {
              const metadataMismatch = existing.role !== role || existing.deviceId !== deviceId || existing.scopeId !== resolvedScopeId;
              const markerState = marker?.state || existing.state;
              if (metadataMismatch) {
                control.setResult({ ok: false, status: 'recovery-required', code: 'KEY_IDENTITY_METADATA_MISMATCH', recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(existing, resolvedKeyId) });
              } else if (markerState === 'revoked') {
                const now = this.clock();
                delete existing.privateKey;
                existing.state = 'revoked';
                existing.updatedAt = now;
                existing.revokedAt = existing.revokedAt || now;
                existing.failureCode = 'KEY_REVOKED';
                existing.failureCategory = 'revocation';
                existing.privateKeyExtractable = false;
                const put = store.put(existing);
                put.onerror = () => control.fail(put.error || new Error('revoked key cleanup failed'));
                const markerPut = lifecycleStore.put({ ...lifecycleMarkerFromRecord(existing, 'revoked'), ...(marker || {}), state: 'revoked', updatedAt: now, failureCode: 'KEY_REVOKED', failureCategory: 'revocation' });
                markerPut.onerror = () => control.fail(markerPut.error || new Error('revoked lifecycle cleanup failed'));
                control.setResult({ ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(existing, resolvedKeyId) });
              } else if (markerState === 'recovery-required') {
                const now = this.clock();
                delete existing.privateKey;
                existing.state = 'recovery-required';
                existing.updatedAt = now;
                existing.recoveryRequiredAt = existing.recoveryRequiredAt || now;
                existing.failureCode = marker?.failureCode || existing.failureCode || 'KEY_RECOVERY_REQUIRED';
                existing.failureCategory = marker?.failureCategory || existing.failureCategory || 'integrity';
                existing.privateKeyExtractable = false;
                const put = store.put(existing);
                put.onerror = () => control.fail(put.error || new Error('recovery key cleanup failed'));
                const markerPut = lifecycleStore.put({ ...lifecycleMarkerFromRecord(existing, 'recovery-required'), ...(marker || {}), state: 'recovery-required', updatedAt: now, recoveryRequiredAt: marker?.recoveryRequiredAt || now, failureCode: existing.failureCode, failureCategory: existing.failureCategory });
                markerPut.onerror = () => control.fail(markerPut.error || new Error('recovery lifecycle cleanup failed'));
                control.setResult({ ok: false, status: 'recovery-required', code: existing.failureCode, recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(existing, resolvedKeyId) });
              } else if (!marker || !lifecycleMarkerValid(marker, resolvedKeyId)) {
                const now = this.clock();
                delete existing.privateKey;
                existing.state = 'recovery-required';
                existing.updatedAt = now;
                existing.recoveryRequiredAt = now;
                existing.failureCode = marker ? 'KEY_LIFECYCLE_MARKER_CORRUPT' : 'KEY_LIFECYCLE_MARKER_MISSING';
                existing.failureCategory = 'integrity';
                existing.privateKeyExtractable = false;
                const put = store.put(existing);
                put.onerror = () => control.fail(put.error || new Error('missing lifecycle marker cleanup failed'));
                const markerPut = lifecycleStore.put(lifecycleMarkerFromRecord(existing, 'recovery-required'));
                markerPut.onerror = () => control.fail(markerPut.error || new Error('missing lifecycle marker repair failed'));
                control.setResult({ ok: false, status: 'recovery-required', code: existing.failureCode, recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(existing, resolvedKeyId) });
              } else {
                control.setResult({ ok: true, status: 'already-exists', code: 'KEY_ALREADY_EXISTS', created: false, metadata: metadataFromRecord(existing, resolvedKeyId) });
              }
              return;
            }
            if (marker) {
              const now = this.clock();
              if (marker.state !== 'revoked') {
                marker.state = 'recovery-required';
                marker.updatedAt = now;
                marker.recoveryRequiredAt = marker.recoveryRequiredAt || now;
                marker.failureCode = 'KEY_RECORD_MISSING';
                marker.failureCategory = 'integrity';
                const markerPut = lifecycleStore.put(marker);
                markerPut.onerror = () => control.fail(markerPut.error || new Error('missing key lifecycle marker write failed'));
              }
              control.setResult(marker.state === 'revoked'
                ? { ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(marker, resolvedKeyId) }
                : { ok: false, status: 'recovery-required', code: 'KEY_MISSING_CREATION_BLOCKED', recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(marker, resolvedKeyId) });
              return;
            }
            const add = store.add(record);
            add.onerror = () => control.fail(add.error || new Error('key record write failed'));
            const markerAdd = lifecycleStore.add(lifecycleMarkerFromRecord(record, 'available'));
            markerAdd.onerror = () => control.fail(markerAdd.error || new Error('key lifecycle marker write failed'));
            control.setResult({ ok: true, status: 'created', code: 'KEY_CREATED', created: true, metadata: metadataFromRecord(record, resolvedKeyId) });
          };
          markerRequest.onerror = () => control.fail(markerRequest.error || new Error('key lifecycle marker lookup failed'));
        };
        request.onerror = () => control.fail(request.error || new Error('key record lookup failed'));
      });
    } catch (error) {
      return this.failure(error);
    }
  }

  async createIdentityKey({ deviceId, scopeId = 'local:aether', keyId = null } = {}) {
    return this.createKey({ role: 'identity', deviceId, scopeId, keyId });
  }

  async createDeviceKey({ deviceId, scopeId = 'local:aether', keyId = null } = {}) {
    return this.createKey({ role: 'device', deviceId, scopeId, keyId });
  }

  async loadKey(keyId) {
    requireIdentifier(keyId, 'keyId');
    try {
      const record = await this.readRecord(keyId);
      if (!record) return this.markRecoveryRequiredInternal(keyId, 'KEY_RECORD_MISSING', 'integrity');
      const marker = await this.readLifecycleRecord(keyId);
      if (!marker) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_MISSING', 'integrity');
      if (!lifecycleMarkerValid(marker, keyId)) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_CORRUPT', 'integrity');
      if (marker.state === 'revoked') {
        const revoked = await this.revokeKey(keyId);
        return { ...revoked, ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false };
      }
      if (marker.state === 'recovery-required') return this.markRecoveryRequiredInternal(keyId, marker.failureCode || 'KEY_RECOVERY_REQUIRED', marker.failureCategory || 'integrity');
      const shape = await this.validateLoadedRecord(record, keyId);
      if (!shape.valid) return this.markRecoveryRequiredInternal(keyId, shape.code, 'integrity');
      if (!lifecycleMarkerMatchesRecord(marker, record)) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_MISMATCH', 'integrity');
      if (record.state === 'revoked') return { ok: false, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(record, keyId) };
      if (record.state === 'recovery-required') return { ok: false, status: 'recovery-required', code: record.failureCode || 'KEY_RECOVERY_REQUIRED', recoveryRequired: true, canRegenerate: false, metadata: metadataFromRecord(record, keyId) };
      const available = {
        ok: true,
        status: 'available',
        code: 'KEY_AVAILABLE',
        recoveryRequired: false,
        metadata: metadataFromRecord(record, keyId)
      };
      // The CryptoKey handles are usable by callers but deliberately omitted from
      // enumerable result fields so accidental JSON logging/export cannot carry them.
      Object.defineProperty(available, 'privateKey', { value: record.privateKey, enumerable: false });
      Object.defineProperty(available, 'publicKey', { value: shape.publicKey, enumerable: false });
      return available;
    } catch (error) {
      return this.failure(error);
    }
  }

  async getKeyMetadata(keyId) {
    requireIdentifier(keyId, 'keyId');
    try {
      const record = await this.readRecord(keyId);
      if (!record) return this.markRecoveryRequiredInternal(keyId, 'KEY_RECORD_MISSING', 'integrity');
      const marker = await this.readLifecycleRecord(keyId);
      if (!marker) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_MISSING', 'integrity');
      if (!lifecycleMarkerValid(marker, keyId)) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_CORRUPT', 'integrity');
      if (!lifecycleMarkerMatchesRecord(marker, record)) return this.markRecoveryRequiredInternal(keyId, 'KEY_LIFECYCLE_MARKER_MISMATCH', 'integrity');
      if (marker.state === 'revoked') {
        const revoked = await this.revokeKey(keyId);
        return { ...revoked, ok: true, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false };
      }
      if (marker.state === 'recovery-required') return { ok: false, status: 'recovery-required', code: marker.failureCode || 'KEY_RECOVERY_REQUIRED', recoveryRequired: true, metadata: metadataFromRecord(marker, keyId) };
      const shape = recordShapeValid(record, keyId);
      if (!shape.valid && record.state !== 'revoked') return this.markRecoveryRequiredInternal(keyId, shape.code, 'integrity');
      if (record.state === 'revoked') return { ok: true, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, metadata: metadataFromRecord(record, keyId) };
      if (record.state === 'recovery-required' || !shape.valid) return { ok: false, status: 'recovery-required', code: record.failureCode || shape.code || 'KEY_RECOVERY_REQUIRED', recoveryRequired: true, metadata: metadataFromRecord(record, keyId) };
      return { ok: true, status: 'available', code: 'KEY_METADATA_AVAILABLE', recoveryRequired: false, metadata: metadataFromRecord(record, keyId) };
    } catch (error) {
      return this.failure(error);
    }
  }

  async listKeyMetadata() {
    try {
      const [records, lifecycleRecords] = await Promise.all([this.readAllRecords(), this.readAllLifecycleRecords()]);
      const byKeyId = new Map(records.map((record) => [record.keyId, record]));
      for (const marker of lifecycleRecords) if (!byKeyId.has(marker.keyId) || marker.state !== 'available') byKeyId.set(marker.keyId, marker);
      return { ok: true, status: 'available', code: 'KEY_METADATA_LISTED', metadata: [...byKeyId.values()].map((record) => metadataFromRecord(record)).filter(Boolean) };
    } catch (error) {
      return { ...this.failure(error), metadata: [] };
    }
  }

  async revokeKey(keyId, { reason = 'user-requested-revocation' } = {}) {
    requireIdentifier(keyId, 'keyId');
    if (typeof reason !== 'string' || reason.length < 1 || reason.length > 160) throw new SecureKeyStoreError('revocation reason is invalid', 'SECURE_KEY_REASON_INVALID');
    try {
      return await this.writeTransaction((store, control, lifecycleStore) => {
        const request = store.get(keyId);
        request.onsuccess = () => {
          const record = request.result;
          if (!record) {
            const markerRequest = lifecycleStore.get(keyId);
            markerRequest.onsuccess = () => {
              const marker = markerRequest.result;
              if (!marker) {
                control.setResult({ ok: false, status: 'missing', code: 'KEY_NOT_FOUND', recoveryRequired: true, canRegenerate: false, metadata: null });
                return;
              }
              if (marker.state === 'revoked') {
                control.setResult({ ok: true, status: 'revoked', code: 'KEY_ALREADY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(marker, keyId) });
                return;
              }
              const now = this.clock();
              marker.state = 'revoked';
              marker.updatedAt = now;
              marker.revokedAt = marker.revokedAt || now;
              marker.failureCode = 'KEY_REVOKED';
              marker.failureCategory = 'revocation';
              const markerPut = lifecycleStore.put(marker);
              markerPut.onerror = () => control.fail(markerPut.error || new Error('key lifecycle revocation write failed'));
              control.setResult({ ok: true, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(marker, keyId) });
            };
            markerRequest.onerror = () => control.fail(markerRequest.error || new Error('key lifecycle lookup failed'));
            return;
          }
          if (record.state === 'revoked') {
            const now = this.clock();
            delete record.privateKey;
            record.updatedAt = now;
            record.privateKeyExtractable = false;
            const put = store.put(record);
            put.onerror = () => control.fail(put.error || new Error('revoked key cleanup failed'));
            const markerPut = lifecycleStore.put({ ...lifecycleMarkerFromRecord(record, 'revoked'), state: 'revoked', updatedAt: now, failureCode: 'KEY_REVOKED', failureCategory: 'revocation' });
            markerPut.onerror = () => control.fail(markerPut.error || new Error('revoked key lifecycle cleanup failed'));
            control.setResult({ ok: true, status: 'revoked', code: 'KEY_ALREADY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(record, keyId) });
            return;
          }
          const now = this.clock();
          delete record.privateKey;
          record.state = 'revoked';
          record.updatedAt = now;
          record.revokedAt = record.revokedAt || now;
          record.failureCode = 'KEY_REVOKED';
          record.failureCategory = 'revocation';
          record.privateKeyExtractable = false;
          const put = store.put(record);
          put.onerror = () => control.fail(put.error || new Error('key revocation write failed'));
          const markerPut = lifecycleStore.put(lifecycleMarkerFromRecord(record, 'revoked'));
          markerPut.onerror = () => control.fail(markerPut.error || new Error('key lifecycle revocation write failed'));
          control.setResult({ ok: true, status: 'revoked', code: 'KEY_REVOKED', recoveryRequired: false, canRegenerate: false, metadata: metadataFromRecord(record, keyId) });
        };
        request.onerror = () => control.fail(request.error || new Error('key revocation lookup failed'));
      });
    } catch (error) {
      return this.failure(error);
    }
  }

  async markRecoveryRequired(keyId, { code = 'KEY_RECOVERY_REQUIRED', category = 'recovery-required' } = {}) {
    requireIdentifier(keyId, 'keyId');
    return this.markRecoveryRequiredInternal(keyId, code, category);
  }

  async diagnostics() {
    try {
      const listed = await this.listKeyMetadata();
      return {
        ok: listed.ok,
        backend: 'indexeddb',
        databaseName: this.dbName,
        objectStore: SECURE_KEY_OBJECT_STORE,
        lifecycleStore: SECURE_KEY_LIFECYCLE_STORE,
        available: listed.ok,
        keyCount: listed.ok ? listed.metadata.length : 0,
        keys: listed.ok ? listed.metadata : [],
        privateKeysSerialized: false,
        privateKeysInOrdinaryState: false,
        hardwareBacked: 'not-asserted',
        lastFailure: this.lastFailure
      };
    } catch (error) {
      const failure = this.failure(error);
      this.lastFailure = { code: failure.code, category: failure.category };
      return { ok: false, backend: 'indexeddb', databaseName: this.dbName, objectStore: SECURE_KEY_OBJECT_STORE, available: false, keyCount: 0, keys: [], privateKeysSerialized: false, privateKeysInOrdinaryState: false, hardwareBacked: 'not-asserted', lastFailure: this.lastFailure };
    }
  }
}

/**
 * Translate a key-store outcome into the existing local sync lifecycle without
 * enabling synchronization. Every transition goes through sync.js, and any
 * transition that changes lifecycle state also forces syncEnabled to false.
 */
export function reconcileSyncKeyLifecycle(policy, outcome, { now = nowIso() } = {}) {
  const validation = validateSyncPolicy(policy);
  if (!validation.valid) throw new SecureKeyStoreError('sync policy is invalid', 'SECURE_KEY_SYNC_POLICY_INVALID');
  const metadata = outcome?.metadata || null;
  const keyId = metadata?.keyId || null;
  if (policy.configuration?.configured === true && metadata?.scopeId && metadata.scopeId !== policy.configuration.scopeId) {
    return { ok: false, status: 'rejected', code: 'KEY_SCOPE_MISMATCH', policy };
  }

  let next = policy;
  const transition = (event) => {
    next = updateSyncKeyLifecycle(next, event, { now });
  };
  const available = ['created', 'already-exists', 'available'].includes(outcome?.status) && metadata?.state === 'available' && typeof keyId === 'string';
  if (available) {
    const current = next.keyLifecycle;
    if (current.state === 'absent') {
      transition({ type: 'create-requested' });
      transition({ type: 'created', keyId });
    } else if (current.state === 'creating') {
      transition({ type: 'created', keyId });
    } else if (current.state === 'recovery-required') {
      transition({ type: 'rekey-requested' });
      transition({ type: 'created', keyId });
    } else if (current.state === 'rotating' && current.pendingKeyId === keyId) {
      transition({ type: 'rotated', keyId });
    } else if (current.state === 'available' && current.keyId === keyId) {
      return { ok: true, status: 'unchanged', code: 'SYNC_KEY_LIFECYCLE_CURRENT', policy: next };
    } else {
      return { ok: false, status: 'rejected', code: 'KEY_LIFECYCLE_MISMATCH', policy: next };
    }
    return { ok: true, status: 'updated', code: 'SYNC_KEY_LIFECYCLE_UPDATED', policy: next };
  }

  if (outcome?.status === 'revoked' && (next.keyLifecycle.state === 'available' || next.keyLifecycle.state === 'rotating')) {
    if (keyId && next.keyLifecycle.state === 'available' && next.keyLifecycle.keyId !== keyId) return { ok: false, status: 'rejected', code: 'KEY_LIFECYCLE_MISMATCH', policy: next };
    transition({ type: 'revoke' });
    return { ok: true, status: 'updated', code: 'SYNC_KEY_LIFECYCLE_REVOKED', policy: next };
  }
  if (outcome?.status === 'revoked' && next.keyLifecycle.state === 'revoked') return { ok: true, status: 'unchanged', code: 'SYNC_KEY_LIFECYCLE_REVOKED', policy: next };

  const requiresRecovery = outcome?.recoveryRequired === true
    || ['missing', 'recovery-required', 'unavailable'].includes(outcome?.status);
  if (requiresRecovery) {
    if (next.keyLifecycle.state === 'available' || next.keyLifecycle.state === 'rotating') transition({ type: 'invalidate' });
    if (next.keyLifecycle.state === 'invalidated' || next.keyLifecycle.state === 'revoked') transition({ type: 'recover-requested' });
    if (next.keyLifecycle.state === 'recovery-required') return { ok: true, status: 'updated', code: 'SYNC_KEY_RECOVERY_REQUIRED', policy: next };
    return { ok: false, status: 'rejected', code: 'SYNC_KEY_RECOVERY_STATE_UNAVAILABLE', policy: next };
  }

  return { ok: false, status: 'rejected', code: 'SYNC_KEY_OUTCOME_UNRECOGNIZED', policy: next };
}
