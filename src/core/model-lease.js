import { createId, nowIso } from './id.js';

function storageError(error) {
  return error?.message || String(error || 'model lease storage failed');
}

/**
 * Best-effort per-model contention guard. Web Locks is authoritative when
 * present. The localStorage lease is only a compatibility guard for browsers
 * without Web Locks and expires after a crash; it is not presented as a
 * mutual-exclusion proof for hostile or non-cooperating pages.
 */
export function createModelLease({
  modelId,
  locks = null,
  storage = null,
  ownerId = createId('model-owner'),
  now = () => Date.now(),
  ttlMs = 120_000,
  keyPrefix = 'aether-model-lease:'
} = {}) {
  const key = `${keyPrefix}${encodeURIComponent(String(modelId || 'unknown'))}`;
  let acquired = false;
  let mechanism = 'uncoordinated';
  let releaseLock = null;
  let lockTask = null;

  async function acquire({ signal } = {}) {
    if (acquired) return { ok: true, mechanism, ownerId, alreadyHeld: true };
    if (signal?.aborted) return { ok: false, reason: 'lease acquisition cancelled', category: 'user-cancellation' };

    if (locks && typeof locks.request === 'function') {
      let resolveResult;
      const resultPromise = new Promise((resolve) => { resolveResult = resolve; });
      const abort = () => resolveResult({ ok: false, reason: 'lease acquisition cancelled', category: 'user-cancellation' });
      signal?.addEventListener('abort', abort, { once: true });
      try {
        lockTask = Promise.resolve(locks.request(`aether:model:${modelId}`, { ifAvailable: true }, async (lock) => {
          if (!lock) {
            resolveResult({ ok: false, reason: 'model is already in use by another tab', category: 'contention' });
            return;
          }
          acquired = true;
          mechanism = 'navigator-locks';
          resolveResult({ ok: true, mechanism, ownerId });
          await new Promise((resolve) => { releaseLock = resolve; });
        })).catch((error) => {
          if (!acquired) resolveResult({ ok: false, reason: storageError(error), category: 'coordination' });
        });
        const result = await resultPromise;
        signal?.removeEventListener('abort', abort);
        if (!result.ok) {
          // The callback is either already complete or will return immediately
          // when ifAvailable reports contention.
          await lockTask.catch(() => undefined);
        }
        return result;
      } catch (error) {
        signal?.removeEventListener('abort', abort);
        return { ok: false, reason: storageError(error), category: 'coordination' };
      }
    }

    if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
      try {
        const existing = JSON.parse(storage.getItem(key) || 'null');
        if (existing?.ownerId && Number(existing.expiresAt) > now() && existing.ownerId !== ownerId) {
          return { ok: false, reason: 'model is already in use by another tab', category: 'contention' };
        }
        const lease = { ownerId, modelId, acquiredAt: nowIso(), expiresAt: now() + ttlMs };
        storage.setItem(key, JSON.stringify(lease));
        const confirmed = JSON.parse(storage.getItem(key) || 'null');
        if (confirmed?.ownerId !== ownerId) return { ok: false, reason: 'model lease was claimed by another tab', category: 'contention' };
        acquired = true;
        mechanism = 'localstorage-lease';
        return { ok: true, mechanism, ownerId, expiresAt: lease.expiresAt };
      } catch (error) {
        return { ok: false, reason: storageError(error), category: /quota|private|denied|security/i.test(storageError(error)) ? 'storage' : 'coordination' };
      }
    }

    // A browser without Web Locks and without usable storage can still run the
    // provider; the provenance explicitly records that contention was not
    // coordinated instead of implying stronger isolation than exists.
    acquired = true;
    mechanism = 'uncoordinated';
    return { ok: true, mechanism, ownerId, coordinationWarning: 'no browser lock or storage lease is available' };
  }

  function releaseSync() {
    if (!acquired) return false;
    acquired = false;
    if (releaseLock) {
      const release = releaseLock;
      releaseLock = null;
      release();
    }
    if (mechanism === 'localstorage-lease' && storage?.getItem && storage?.removeItem) {
      try {
        const current = JSON.parse(storage.getItem(key) || 'null');
        if (current?.ownerId === ownerId) storage.removeItem(key);
      } catch {
        // Expiry remains the recovery path if the browser storage is lost.
      }
    }
    return true;
  }

  async function release() {
    return releaseSync();
  }

  return {
    modelId,
    ownerId,
    key,
    acquire,
    release,
    releaseSync,
    get acquired() { return acquired; },
    get mechanism() { return mechanism; },
    get task() { return lockTask; }
  };
}
