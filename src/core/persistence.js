import { nowIso } from './id.js';

export const LEGACY_STORAGE_KEY = 'aether-local-runtime-v1';
export const DATABASE_NAME = 'aether-local-runtime-v2';
export const DATABASE_VERSION = 1;
export const SNAPSHOT_STORE = 'snapshots';
export const SNAPSHOT_KEY = 'current';
export const SNAPSHOT_BACKUP_KEY = 'previous';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function checksum(value) {
  const input = typeof value === 'string' ? value : JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createSnapshotEnvelope(state, { key = SNAPSHOT_KEY, savedAt = nowIso(), revision = 0, writerId = null } = {}) {
  const snapshot = clone(state);
  return {
    key,
    version: 1,
    schemaVersion: snapshot.schemaVersion || 1,
    savedAt,
    revision: Number.isFinite(Number(revision)) ? Number(revision) : 0,
    writerId: writerId || snapshot.diagnostics?.storageWriterId || null,
    checksum: checksum(snapshot),
    state: snapshot
  };
}

export function createBackupEnvelope(state, { exportedAt = nowIso() } = {}) {
  const snapshot = clone(state);
  return {
    format: 'aether-backup',
    version: 1,
    app: 'AETHER local runtime',
    exportedAt,
    checksum: checksum(snapshot),
    state: snapshot
  };
}

export function validateBackupEnvelope(envelope) {
  if (!envelope || envelope.format !== 'aether-backup' || envelope.version !== 1 || typeof envelope.state !== 'object' || !envelope.state) {
    return { valid: false, error: 'backup must be a checksummed AETHER v1 envelope' };
  }
  if (envelope.checksum !== checksum(envelope.state)) {
    return { valid: false, error: 'backup integrity checksum mismatch' };
  }
  for (const key of ['schemaVersion', 'identity', 'session', 'messages', 'memories', 'events', 'tasks', 'plans', 'research', 'actions', 'metrics', 'diagnostics']) {
    if (Object.prototype.hasOwnProperty.call(envelope, key) && JSON.stringify(envelope[key]) !== JSON.stringify(envelope.state[key])) {
      return { valid: false, error: `backup integrity checksum mirror mismatch for ${key}` };
    }
  }
  return { valid: true, state: clone(envelope.state), exportedAt: envelope.exportedAt || null };
}

export function validateSnapshotEnvelope(envelope, { expectedKey = null } = {}) {
  const allowedKeys = new Set([SNAPSHOT_KEY, SNAPSHOT_BACKUP_KEY]);
  if (!envelope || !allowedKeys.has(envelope.key) || (expectedKey && envelope.key !== expectedKey) || typeof envelope.state !== 'object' || !envelope.state) {
    return { valid: false, error: 'snapshot envelope is malformed' };
  }
  if (envelope.checksum !== checksum(envelope.state)) {
    return { valid: false, error: 'snapshot integrity checksum mismatch' };
  }
  return { valid: true, key: envelope.key, state: clone(envelope.state), savedAt: envelope.savedAt || null, revision: Number(envelope.revision) || 0, writerId: envelope.writerId || null, schemaVersion: envelope.schemaVersion || 1 };
}

function storageError(error) {
  return error?.message || String(error || 'storage operation failed');
}

export function classifyStorageError(error) {
  const message = storageError(error);
  if (/quota|exceeded|max.?size/i.test(message) || error?.name === 'QuotaExceededError') return 'quota';
  if (/private|security|permission|denied|blocked/i.test(message) || ['NotAllowedError', 'SecurityError'].includes(error?.name)) return 'permission-or-private-mode';
  if (/checksum|integrity|corrupt|JSON|malformed/i.test(message)) return 'integrity';
  if (error?.name === 'AbortError' || /transaction.*abort|transaction.*inactive/i.test(message)) return 'transaction-aborted';
  if (error?.name === 'InvalidStateError' || /invalid state|connection is closing/i.test(message)) return 'storage-connection';
  if (/unavailable|not supported/i.test(message)) return 'unavailable';
  return 'storage';
}

export class LocalStoragePersistence {
  constructor(storage = getDefaultStorage(), { key = LEGACY_STORAGE_KEY } = {}) {
    this.storage = storage;
    this.key = key;
    this.backend = 'localstorage';
    this.lastError = null;
  }

  loadSync() {
    try {
      this.lastError = null;
      if (!this.storage || typeof this.storage.getItem !== 'function') throw new Error('localStorage is unavailable');
      const raw = this.storage.getItem(this.key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      this.lastError = storageError(error);
      return null;
    }
  }

  async load() {
    const state = this.loadSync();
    if (this.lastError) return { state: null, backend: this.backend, status: 'corrupt-or-unavailable', integrity: 'failed', degraded: true, failureCategory: classifyStorageError(new Error(this.lastError)), error: this.lastError };
    return { state, backend: this.backend, status: state ? 'loaded' : 'empty', integrity: state ? 'legacy-unverified' : 'empty' };
  }

  saveSync(state, options = {}) {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function') throw new Error('localStorage is unavailable');
      let persistedState = state;
      if (typeof options.mergeState === 'function') {
        const current = this.loadSync();
        if (current) persistedState = options.mergeState(current) || state;
      }
      this.storage.setItem(this.key, JSON.stringify(persistedState));
      this.lastError = null;
      return { backend: this.backend, status: 'saved', integrity: 'legacy-unverified', savedAt: nowIso(), persistedState };
    } catch (error) {
      this.lastError = storageError(error);
      return { backend: 'memory', status: 'fallback', integrity: 'unavailable', failureCategory: classifyStorageError(error), error: this.lastError };
    }
  }

  async save(state, options = {}) {
    return this.saveSync(state, options);
  }

  async clear() {
    try {
      if (!this.storage || typeof this.storage.removeItem !== 'function') throw new Error('localStorage is unavailable');
      this.storage.removeItem(this.key);
      return { backend: this.backend, status: 'cleared', integrity: 'legacy-unverified' };
    } catch (error) {
      return { backend: this.backend, status: 'error', integrity: 'unavailable', failureCategory: classifyStorageError(error), error: storageError(error) };
    }
  }

  health() {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function' || typeof this.storage.removeItem !== 'function') throw new Error('localStorage is unavailable');
      const testKey = `${this.key}:health`;
      this.storage.setItem(testKey, '1');
      this.storage.removeItem(testKey);
      return { available: true, backend: this.backend, status: 'ready' };
    } catch (error) {
      return { available: false, backend: this.backend, status: 'unavailable', failureCategory: classifyStorageError(error), error: storageError(error) };
    }
  }
}

export class MemoryPersistence {
  constructor() {
    this.state = null;
    this.backend = 'memory';
  }

  loadSync() {
    return this.state ? clone(this.state) : null;
  }

  async load() {
    return { state: this.loadSync(), backend: this.backend, status: this.state ? 'loaded' : 'empty', integrity: 'memory-only' };
  }

  saveSync(state, options = {}) {
    const persistedState = typeof options.mergeState === 'function' && this.state
      ? (options.mergeState(this.state) || state)
      : state;
    this.state = clone(persistedState);
    return { backend: this.backend, status: 'saved', integrity: 'memory-only', savedAt: nowIso(), persistedState: clone(persistedState) };
  }

  async save(state, options = {}) {
    return this.saveSync(state, options);
  }

  async clear() {
    this.state = null;
    return { backend: this.backend, status: 'cleared', integrity: 'memory-only' };
  }

  health() {
    return { available: true, backend: this.backend, status: 'memory-only' };
  }
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionComplete(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
  });
}

export class IndexedDBPersistence {
  constructor({ indexedDB = getDefaultIndexedDB(), fallback, dbName = DATABASE_NAME, dbVersion = DATABASE_VERSION } = {}) {
    this.indexedDB = indexedDB;
    this.fallback = fallback || (getDefaultStorage() ? new LocalStoragePersistence() : new MemoryPersistence());
    this.dbName = dbName;
    this.dbVersion = dbVersion;
    this.backend = 'indexeddb';
    this.db = null;
    this.lastError = null;
    this.openPromise = null;
  }

  loadSync() {
    return this.fallback.loadSync?.() || null;
  }

  async open() {
    if (!this.indexedDB) throw new Error('IndexedDB is unavailable');
    if (this.db) return this.db;
    if (this.openPromise) return this.openPromise;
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
        if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) database.createObjectStore(SNAPSHOT_STORE, { keyPath: 'key' });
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
      request.onblocked = () => reject(new Error('IndexedDB upgrade is blocked by another tab'));
    }).catch((error) => {
      this.openPromise = null;
      this.lastError = storageError(error);
      throw error;
    });
    return this.openPromise;
  }

  async load() {
    try {
      const database = await this.open();
      const transaction = database.transaction(SNAPSHOT_STORE, 'readonly');
      const objectStore = transaction.objectStore(SNAPSHOT_STORE);
      const [envelope, backupEnvelope] = await Promise.all([
        requestResult(objectStore.get(SNAPSHOT_KEY)),
        requestResult(objectStore.get(SNAPSHOT_BACKUP_KEY))
      ]);
      if (!envelope && !backupEnvelope) {
        const legacy = await this.fallback.load();
        return {
          ...legacy,
          backend: legacy.state ? 'indexeddb-migration' : this.backend,
          status: legacy.state ? 'migration-required' : 'empty',
          needsMigration: Boolean(legacy.state),
          integrity: legacy.state ? legacy.integrity : 'empty'
        };
      }
      const validation = envelope ? validateSnapshotEnvelope(envelope, { expectedKey: SNAPSHOT_KEY }) : { valid: false, error: 'current snapshot is missing' };
      if (validation.valid) {
        this.lastError = null;
        return { state: validation.state, backend: this.backend, status: 'loaded', integrity: 'verified', savedAt: validation.savedAt, revision: validation.revision, writerId: validation.writerId };
      }
      // A previous committed snapshot is retained as a recovery point. This
      // covers a corrupt current record and the observable half of a browser
      // termination/reload around a persistence write without claiming that a
      // killed browser transaction itself was observed in this environment.
      const backupValidation = backupEnvelope ? validateSnapshotEnvelope(backupEnvelope, { expectedKey: SNAPSHOT_BACKUP_KEY }) : { valid: false, error: 'previous snapshot is missing' };
      if (backupValidation.valid) {
        const recovery = {
          kind: 'previous-snapshot',
          currentError: validation.error,
          recoveredAt: nowIso(),
          sourceRevision: backupValidation.revision
        };
        this.lastError = validation.error;
        return {
          state: backupValidation.state,
          backend: this.backend,
          status: 'recovered',
          degraded: true,
          recovered: true,
          recovery,
          integrity: 'verified',
          savedAt: backupValidation.savedAt,
          revision: backupValidation.revision,
          writerId: backupValidation.writerId,
          failureCategory: 'integrity',
          error: validation.error
        };
      }
      throw new Error(`${validation.error}; ${backupValidation.error}`);
    } catch (error) {
      this.lastError = storageError(error);
      const legacy = await this.fallback.load();
      return {
        ...legacy,
        backend: legacy.state ? 'localstorage-fallback' : 'memory-fallback',
        status: 'fallback',
        degraded: true,
        integrity: legacy.state ? legacy.integrity : 'unavailable',
        failureCategory: classifyStorageError(error),
        error: this.lastError
      };
    }
  }

  async save(state, options = {}) {
    try {
      const database = await this.open();
      const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite');
      const objectStore = transaction.objectStore(SNAPSHOT_STORE);
      let persistedState = state;
      let recovery = null;
      let previousEnvelope = null;
      await new Promise((resolve, reject) => {
        let existingEnvelope;
        let existingBackup;
        let currentReady = false;
        let backupReady = false;
        let settled = false;
        const fail = (error) => {
          if (settled) return;
          settled = true;
          reject(error || new Error('IndexedDB snapshot write failed'));
        };
        const maybeWrite = () => {
          if (!currentReady || !backupReady || settled) return;
          try {
            if (existingEnvelope) {
              const validation = validateSnapshotEnvelope(existingEnvelope, { expectedKey: SNAPSHOT_KEY });
              if (validation.valid) {
                previousEnvelope = createSnapshotEnvelope(validation.state, { ...options, key: SNAPSHOT_BACKUP_KEY, savedAt: existingEnvelope.savedAt || nowIso(), revision: validation.revision, writerId: validation.writerId });
                if (typeof options.mergeState === 'function') persistedState = options.mergeState(validation.state) || state;
              } else {
                recovery = { kind: 'replace-corrupt-current', error: validation.error, recoveredAt: nowIso() };
                const backupValidation = existingBackup ? validateSnapshotEnvelope(existingBackup, { expectedKey: SNAPSHOT_BACKUP_KEY }) : { valid: false };
                if (backupValidation.valid) previousEnvelope = existingBackup;
              }
            } else if (existingBackup && validateSnapshotEnvelope(existingBackup, { expectedKey: SNAPSHOT_BACKUP_KEY }).valid) {
              previousEnvelope = existingBackup;
            }
            if (previousEnvelope) objectStore.put({ ...previousEnvelope, key: SNAPSHOT_BACKUP_KEY });
            objectStore.put(createSnapshotEnvelope(persistedState, options));
          } catch (error) {
            fail(error);
          }
        };
        const currentRequest = objectStore.get(SNAPSHOT_KEY);
        const backupRequest = objectStore.get(SNAPSHOT_BACKUP_KEY);
        currentRequest.onsuccess = () => { existingEnvelope = currentRequest.result || null; currentReady = true; maybeWrite(); };
        backupRequest.onsuccess = () => { existingBackup = backupRequest.result || null; backupReady = true; maybeWrite(); };
        currentRequest.onerror = () => fail(currentRequest.error);
        backupRequest.onerror = () => fail(backupRequest.error);
        transaction.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        transaction.onerror = () => fail(transaction.error);
        transaction.onabort = () => fail(transaction.error || new Error('IndexedDB snapshot transaction aborted'));
      });
      this.lastError = null;
      return { backend: this.backend, status: 'saved', integrity: 'verified', savedAt: nowIso(), revision: options.revision || 0, writerId: options.writerId || null, persistedState, recovery };
    } catch (error) {
      this.lastError = storageError(error);
      const fallback = await this.fallback.save(state, options);
      return { ...fallback, backend: `${fallback.backend || 'memory'}-fallback`, status: 'fallback', degraded: true, integrity: fallback.integrity, failureCategory: classifyStorageError(error), error: this.lastError };
    }
  }

  async clear() {
    let primary;
    try {
      const database = await this.open();
      const transaction = database.transaction(SNAPSHOT_STORE, 'readwrite');
      const objectStore = transaction.objectStore(SNAPSHOT_STORE);
      objectStore.delete(SNAPSHOT_KEY);
      objectStore.delete(SNAPSHOT_BACKUP_KEY);
      await transactionComplete(transaction);
      primary = { backend: this.backend, status: 'cleared', integrity: 'verified' };
    } catch (error) {
      this.lastError = storageError(error);
      primary = { backend: 'indexeddb', status: 'fallback', integrity: 'unavailable', failureCategory: classifyStorageError(error), error: this.lastError };
    }
    const legacy = await this.fallback.clear();
    return primary.status === 'cleared' ? primary : { ...legacy, ...primary };
  }

  health() {
    return {
      available: Boolean(this.indexedDB),
      backend: this.backend,
      status: this.lastError ? 'degraded' : this.db ? 'ready' : 'not-opened',
      failureCategory: this.lastError ? classifyStorageError(new Error(this.lastError)) : null,
      error: this.lastError
    };
  }
}

export function getDefaultStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function getDefaultIndexedDB() {
  try { return globalThis.indexedDB || null; } catch { return null; }
}

export async function getStorageEstimate(storageManager = globalThis.navigator?.storage) {
  if (!storageManager || typeof storageManager.estimate !== 'function') return { available: false, reason: 'StorageManager.estimate is unavailable' };
  try {
    const estimate = await storageManager.estimate();
    const persisted = typeof storageManager.persisted === 'function' ? await storageManager.persisted().catch(() => null) : null;
    return {
      available: true,
      usageBytes: Number.isFinite(estimate?.usage) ? estimate.usage : null,
      quotaBytes: Number.isFinite(estimate?.quota) ? estimate.quota : null,
      persisted
    };
  } catch (error) {
    return { available: false, reason: storageError(error), failureCategory: classifyStorageError(error) };
  }
}

export function createPersistence({ storage = getDefaultStorage(), indexedDB = getDefaultIndexedDB(), preferIndexedDB = true } = {}) {
  const fallback = storage ? new LocalStoragePersistence(storage) : new MemoryPersistence();
  if (preferIndexedDB && indexedDB) return new IndexedDBPersistence({ indexedDB, fallback });
  return fallback;
}
