import { createHash } from 'node:crypto';
import { stateDigest } from './paper-engine.js';

export const PAPER_BACKUP_SCHEMA = 'aether.paper-engine.backup';
export const PAPER_BACKUP_SCHEMA_VERSION = 1;

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function canonical(value) { return JSON.stringify(value); }
function digest(value) { return createHash('sha256').update(canonical(value)).digest('hex'); }
function isSafeEpoch(value) { return Number.isSafeInteger(value) && value >= 0; }

export class BackupError extends Error {
  constructor(message, code = 'BACKUP_INVALID') { super(message); this.name = 'BackupError'; this.code = code; }
}

export function createPaperBackup({ state, createdAtMs, source = 'local-paper-engine' } = {}) {
  if (!state || state.mode !== 'paper-only') throw new BackupError('only paper-only state can be backed up');
  if (!isSafeEpoch(createdAtMs)) throw new BackupError('createdAtMs is invalid');
  const payload = { schema: PAPER_BACKUP_SCHEMA, schemaVersion: PAPER_BACKUP_SCHEMA_VERSION, source, createdAtMs, state: clone(state), stateDigest: stateDigest(state) };
  return { ...payload, backupDigest: digest(payload) };
}

export function validatePaperBackup(backup) {
  const errors = [];
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) return { valid: false, errors: ['backup must be an object'], value: null };
  if (backup.schema !== PAPER_BACKUP_SCHEMA) errors.push('backup schema is unsupported');
  if (backup.schemaVersion !== PAPER_BACKUP_SCHEMA_VERSION) errors.push('backup schema version is unsupported');
  if (typeof backup.source !== 'string' || backup.source.length < 1 || backup.source.length > 120) errors.push('backup source is invalid');
  if (!isSafeEpoch(backup.createdAtMs)) errors.push('backup createdAtMs is invalid');
  if (typeof backup.stateDigest !== 'string' || backup.stateDigest !== stateDigestSafe(backup.state)) errors.push('state digest is invalid');
  const { backupDigest, ...payload } = backup;
  if (typeof backupDigest !== 'string' || backupDigest !== digest(payload)) errors.push('backup digest is invalid');
  if (errors.length) return { valid: false, errors, value: null };
  return { valid: true, errors: [], value: clone(backup) };
}

function stateDigestSafe(state) {
  try { return stateDigest(state); } catch { return null; }
}

export function createOffHostBackupVerifier({ target, localIdentity = 'local-paper-engine', now = () => Date.now() } = {}) {
  if (!target || typeof target.put !== 'function' || typeof target.get !== 'function') throw new BackupError('off-host target requires put() and get()', 'BACKUP_TARGET_INVALID');
  if (typeof target.targetId !== 'string' || target.targetId.length < 1 || target.targetId === localIdentity) throw new BackupError('backup target must declare a distinct targetId', 'BACKUP_TARGET_NOT_INDEPENDENT');
  return {
    async verify({ state, authorization = null } = {}) {
      if (!authorization || authorization.allowWrite !== true) return { status: 'blocked', reason: 'explicit backup authorization is required', evidenceClass: 'none', targetId: target.targetId };
      const createdAtMs = now();
      if (!isSafeEpoch(createdAtMs)) throw new BackupError('now must return a safe epoch millisecond integer');
      const backup = createPaperBackup({ state, createdAtMs });
      try {
        await target.put(backup);
        const fetched = await target.get(backup.backupDigest);
        const validation = validatePaperBackup(fetched);
        if (!validation.valid) return { status: 'failed', reason: 'off-host backup round-trip returned invalid data', errors: validation.errors, evidenceClass: 'observed-target-response', targetId: target.targetId };
        return {
          status: 'round-trip-ok',
          evidenceClass: 'observed-target-response',
          targetId: target.targetId,
          backupDigest: backup.backupDigest,
          stateDigest: backup.stateDigest,
          createdAtMs,
          independence: 'target-declared-distinct; host independence requires external verification'
        };
      } catch (error) {
        return { status: 'failed', reason: 'off-host backup target operation failed', error: error.message, evidenceClass: 'target-error', targetId: target.targetId };
      }
    }
  };
}
