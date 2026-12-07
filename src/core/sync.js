import { createId, nowIso } from './id.js';

/**
 * Phase 4A local synchronization contracts.
 *
 * This module is deliberately a local ledger and merge boundary. It does not
 * create a transport, open a socket, read browser credentials or send data.
 * A caller must explicitly configure, consent to and enable a local sync
 * policy before an incoming revision or conflict resolution can be applied.
 */

export const SYNC_SCHEMA_VERSION = 1;
export const SYNC_SCHEMA_NAMES = Object.freeze({
  identity: 'aether.sync.identity',
  revision: 'aether.sync.revision',
  record: 'aether.sync.record',
  tombstone: 'aether.sync.tombstone',
  correction: 'aether.sync.correction',
  conflict: 'aether.sync.conflict',
  consent: 'aether.sync.consent',
  keyLifecycle: 'aether.sync.key-lifecycle',
  policy: 'aether.sync.policy',
  operation: 'aether.sync.operation',
  export: 'aether.sync.export',
  migration: 'aether.sync.migration'
});

export const SUPPORTED_SYNC_SCHEMA_VERSIONS = Object.freeze([SYNC_SCHEMA_VERSION]);
export const SYNC_RECORD_TYPES = Object.freeze(['memory', 'message', 'task', 'event', 'plan', 'research', 'setting']);
export const SYNC_RECORD_STATES = Object.freeze(['active', 'deleted', 'conflicted']);
export const REVISION_OPERATIONS = Object.freeze(['create', 'update', 'correct', 'delete', 'restore', 'resolve']);
export const CONFLICT_KINDS = Object.freeze(['creation-conflict', 'concurrent-update', 'stale-revision', 'deletion-conflict', 'correction-conflict']);
export const CONFLICT_STATUSES = Object.freeze(['open', 'resolved']);
export const CONFLICT_DECISIONS = Object.freeze(['accept-incoming', 'keep-current']);
export const SYNC_CONSENT_STATES = Object.freeze(['not-granted', 'requested', 'approved', 'revoked', 'expired']);
export const KEY_LIFECYCLE_STATES = Object.freeze(['absent', 'creating', 'available', 'rotating', 'revoked', 'invalidated', 'recovery-required']);
export const SYNC_OPERATION_STATES = Object.freeze(['prepared', 'applying', 'committed', 'interrupted', 'failed', 'recovery-required', 'aborted']);
export const MIGRATION_STATES = Object.freeze(['not-started', 'prepared', 'running', 'interrupted', 'failed', 'recovery-required', 'completed', 'rolled-back']);
export const LOCAL_SYNC_OPERATION_TYPES = Object.freeze(['local-merge', 'conflict-resolution']);

const KEY_MATERIAL_FIELD = /^(?:raw(?:key|material)?|secret(?:key|material)?|private(?:key|material)?|encryption(?:key|material)|key[_-]?material|access[_-]?token|api[_-]?key|password|credential|credentials|token|tokens)$/i;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isIsoTimestamp(value) {
  return typeof value === 'string'
    && value.length <= 40
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
    && !Number.isNaN(Date.parse(value));
}

function validIdentifier(value, { allowNull = false } = {}) {
  return (allowNull && value === null) || (typeof value === 'string' && IDENTIFIER_PATTERN.test(value));
}

function result(valid, errors = [], value = null) {
  return valid ? { valid: true, errors: [], value: value ?? null } : { valid: false, errors, value: null };
}

export class SyncContractError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'SyncContractError';
    this.code = 'SYNC_CONTRACT_INVALID';
    this.errors = errors.length ? [...errors] : [message];
  }
}

export function assertValid(validation, label = 'sync contract') {
  if (!validation?.valid) throw new SyncContractError(`${label} is invalid`, validation?.errors || ['unknown validation error']);
  return validation.value;
}

/** Stable JSON for hashes, manifests and reproducible fixtures. Object keys are sorted; array order is semantic. */
export function deterministicSerialize(value) {
  const seen = new Set();
  const canonicalize = (input, path = '$') => {
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number') {
      if (!Number.isFinite(input)) throw new SyncContractError(`non-finite number at ${path}`);
      return input;
    }
    if (typeof input === 'undefined' || typeof input === 'function' || typeof input === 'symbol' || typeof input === 'bigint') {
      throw new SyncContractError(`unsupported value at ${path}`);
    }
    if (seen.has(input)) throw new SyncContractError(`cyclic value at ${path}`);
    seen.add(input);
    let output;
    if (Array.isArray(input)) output = input.map((item, index) => canonicalize(item, `${path}[${index}]`));
    else if (isPlainObject(input)) output = Object.fromEntries(Object.keys(input).sort().map((key) => [key, canonicalize(input[key], `${path}.${key}`)]));
    else throw new SyncContractError(`non-plain object at ${path}`);
    seen.delete(input);
    return output;
  };
  return JSON.stringify(canonicalize(value));
}

/** FNV-1a is used only for deterministic local corruption detection, not authenticity or encryption. */
export function deterministicHash(value) {
  const input = typeof value === 'string' ? value : deterministicSerialize(value);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function safeDeterministicHash(value) {
  try {
    return deterministicHash(value);
  } catch {
    return null;
  }
}

function isSupportedVersion(value) {
  return Number.isInteger(value) && SUPPORTED_SYNC_SCHEMA_VERSIONS.includes(value);
}

function noKeyMaterial(value, path = '$', seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return true;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item, index) => noKeyMaterial(item, `${path}[${index}]`, seen));
  return Object.entries(value).every(([key, item]) => !KEY_MATERIAL_FIELD.test(key) && noKeyMaterial(item, `${path}.${key}`, seen));
}

function validateHeader(value, schema) {
  return [
    value?.schema !== schema ? `schema must be ${schema}` : '',
    !isSupportedVersion(value?.schemaVersion) ? `schemaVersion must be one of ${SUPPORTED_SYNC_SCHEMA_VERSIONS.join(', ')}` : ''
  ].filter(Boolean);
}

function validatePayload(payload, { allowNull = false } = {}) {
  if (payload === null && allowNull) return [];
  return !isPlainObject(payload) ? ['payload must be a plain object or explicitly allowed null'] : [];
}

export function createSyncIdentity({ recordId = createId('record'), recordType = 'memory', scopeId = 'local:aether' } = {}) {
  const identity = { schema: SYNC_SCHEMA_NAMES.identity, schemaVersion: SYNC_SCHEMA_VERSION, recordId, recordType, scopeId };
  assertValid(validateSyncIdentity(identity), 'sync identity');
  return identity;
}

export function validateSyncIdentity(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.identity),
    !validIdentifier(value?.recordId) ? 'recordId is required and must be a bounded identifier' : '',
    !SYNC_RECORD_TYPES.includes(value?.recordType) ? 'recordType is unsupported' : '',
    !validIdentifier(value?.scopeId) ? 'scopeId is required and must be a bounded identifier' : '',
    !noKeyMaterial(value) ? 'identity cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function createSyncRevision({
  recordId,
  revisionId = createId('revision'),
  parentRevisionId = null,
  baseRevisionId = null,
  revisionNumber = 1,
  writerId = 'local',
  operation = 'create',
  payload = {},
  createdAt = nowIso(),
  correctionOf = null,
  restoresTombstoneId = null,
  metadata = {}
} = {}) {
  const revision = {
    schema: SYNC_SCHEMA_NAMES.revision,
    schemaVersion: SYNC_SCHEMA_VERSION,
    revisionId,
    recordId,
    parentRevisionId,
    baseRevisionId,
    revisionNumber,
    writerId,
    operation,
    payload: payload === null ? null : clone(payload),
    payloadHash: deterministicHash(payload),
    createdAt,
    correctionOf,
    restoresTombstoneId,
    metadata: clone(metadata)
  };
  assertValid(validateSyncRevision(revision), 'sync revision');
  return revision;
}

export function validateSyncRevision(value, { recordId = null, parentRevision = null } = {}) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.revision),
    !validIdentifier(value?.revisionId) ? 'revisionId is required' : '',
    !validIdentifier(value?.recordId) ? 'recordId is required' : '',
    recordId && value?.recordId !== recordId ? 'revision recordId does not match its record' : '',
    !validIdentifier(value?.parentRevisionId, { allowNull: true }) ? 'parentRevisionId is invalid' : '',
    !validIdentifier(value?.baseRevisionId, { allowNull: true }) ? 'baseRevisionId is invalid' : '',
    !Number.isInteger(value?.revisionNumber) || value.revisionNumber < 1 ? 'revisionNumber must be a positive integer' : '',
    !validIdentifier(value?.writerId) ? 'writerId is required' : '',
    !REVISION_OPERATIONS.includes(value?.operation) ? 'revision operation is unsupported' : '',
    !isIsoTimestamp(value?.createdAt) ? 'createdAt must be an ISO timestamp' : '',
    !isPlainObject(value?.metadata) ? 'metadata must be a plain object' : '',
    ...validatePayload(value?.payload, { allowNull: value?.operation === 'delete' || (value?.operation === 'resolve' && value?.metadata?.resolvedOperation === 'delete') }),
    value?.operation !== 'delete' && !(value?.operation === 'resolve' && value?.metadata?.resolvedOperation === 'delete') && value?.payload === null ? 'only delete or delete-resolution revisions may have a null payload' : '',
    !safeDeterministicHash(value?.payload) || value?.payloadHash !== safeDeterministicHash(value?.payload) ? 'payloadHash does not match a canonical payload' : '',
    !validIdentifier(value?.correctionOf, { allowNull: true }) ? 'correctionOf is invalid' : '',
    !validIdentifier(value?.restoresTombstoneId, { allowNull: true }) ? 'restoresTombstoneId is invalid' : '',
    parentRevision && value?.parentRevisionId !== parentRevision.revisionId ? 'parentRevisionId does not match supplied parent' : '',
    !noKeyMaterial(value) ? 'revision cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function createTombstone({ recordId, deletionRevisionId, parentRevisionId, deletedAt = nowIso(), reason = 'user-requested-deletion' } = {}) {
  const tombstone = {
    schema: SYNC_SCHEMA_NAMES.tombstone,
    schemaVersion: SYNC_SCHEMA_VERSION,
    tombstoneId: createId('tombstone'),
    recordId,
    deletionRevisionId,
    parentRevisionId,
    deletedAt,
    reason,
    propagation: 'local-ledger-only'
  };
  assertValid(validateTombstone(tombstone), 'tombstone');
  return tombstone;
}

export function validateTombstone(value, { recordId = null } = {}) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.tombstone),
    !validIdentifier(value?.tombstoneId) ? 'tombstoneId is required' : '',
    !validIdentifier(value?.recordId) ? 'tombstone recordId is required' : '',
    recordId && value?.recordId !== recordId ? 'tombstone recordId does not match its record' : '',
    !validIdentifier(value?.deletionRevisionId) ? 'deletionRevisionId is required' : '',
    !validIdentifier(value?.parentRevisionId, { allowNull: true }) ? 'tombstone parentRevisionId is invalid' : '',
    !isIsoTimestamp(value?.deletedAt) ? 'deletedAt must be an ISO timestamp' : '',
    typeof value?.reason !== 'string' || value.reason.length < 1 || value.reason.length > 240 ? 'tombstone reason is required and bounded' : '',
    value?.propagation !== 'local-ledger-only' ? 'tombstone propagation must remain local-ledger-only' : '',
    !noKeyMaterial(value) ? 'tombstone cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function createCorrection({ recordId, correctionRevisionId, supersedesRevisionId, createdAt = nowIso(), rationale = '' } = {}) {
  const correction = {
    schema: SYNC_SCHEMA_NAMES.correction,
    schemaVersion: SYNC_SCHEMA_VERSION,
    correctionId: createId('correction'),
    recordId,
    correctionRevisionId,
    supersedesRevisionId,
    createdAt,
    actor: 'user-approved',
    rationale: String(rationale || '').slice(0, 500)
  };
  assertValid(validateCorrection(correction), 'correction');
  return correction;
}

export function validateCorrection(value, { recordId = null } = {}) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.correction),
    !validIdentifier(value?.correctionId) ? 'correctionId is required' : '',
    !validIdentifier(value?.recordId) ? 'correction recordId is required' : '',
    recordId && value?.recordId !== recordId ? 'correction recordId does not match its record' : '',
    !validIdentifier(value?.correctionRevisionId) ? 'correctionRevisionId is required' : '',
    !validIdentifier(value?.supersedesRevisionId) ? 'supersedesRevisionId is required' : '',
    !isIsoTimestamp(value?.createdAt) ? 'correction createdAt must be an ISO timestamp' : '',
    value?.actor !== 'user-approved' ? 'correction actor must be user-approved' : '',
    typeof value?.rationale !== 'string' || value.rationale.length > 500 ? 'correction rationale is bounded' : '',
    !noKeyMaterial(value) ? 'correction cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function createConflictRecord({ recordId, kind, baseRevisionId = null, currentRevisionId, incomingRevisionId, openedAt = nowIso(), reason = '' } = {}) {
  const conflict = {
    schema: SYNC_SCHEMA_NAMES.conflict,
    schemaVersion: SYNC_SCHEMA_VERSION,
    conflictId: createId('conflict'),
    recordId,
    kind,
    status: 'open',
    baseRevisionId,
    currentRevisionId,
    incomingRevisionId,
    openedAt,
    resolvedAt: null,
    resolution: null,
    reason: String(reason || '').slice(0, 500)
  };
  assertValid(validateConflictRecord(conflict), 'conflict record');
  return conflict;
}

export function validateConflictRecord(value, { recordId = null } = {}) {
  const resolution = value?.resolution;
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.conflict),
    !validIdentifier(value?.conflictId) ? 'conflictId is required' : '',
    !validIdentifier(value?.recordId) ? 'conflict recordId is required' : '',
    recordId && value?.recordId !== recordId ? 'conflict recordId does not match its record' : '',
    !CONFLICT_KINDS.includes(value?.kind) ? 'conflict kind is unsupported' : '',
    !CONFLICT_STATUSES.includes(value?.status) ? 'conflict status is unsupported' : '',
    !validIdentifier(value?.baseRevisionId, { allowNull: true }) ? 'conflict baseRevisionId is invalid' : '',
    !validIdentifier(value?.currentRevisionId) ? 'conflict currentRevisionId is required' : '',
    !validIdentifier(value?.incomingRevisionId) ? 'conflict incomingRevisionId is required' : '',
    !isIsoTimestamp(value?.openedAt) ? 'conflict openedAt must be an ISO timestamp' : '',
    value?.resolvedAt !== null && !isIsoTimestamp(value?.resolvedAt) ? 'conflict resolvedAt must be null or an ISO timestamp' : '',
    value?.status === 'open' && (value?.resolvedAt !== null || resolution !== null) ? 'open conflicts cannot contain a resolution' : '',
    value?.status === 'resolved' && (!isIsoTimestamp(value?.resolvedAt) || !isPlainObject(resolution)) ? 'resolved conflicts require resolution metadata' : '',
    resolution && !CONFLICT_DECISIONS.includes(resolution.decision) ? 'resolution decision is unsupported' : '',
    resolution && resolution.approved !== true ? 'conflict resolution must record explicit approval' : '',
    resolution && !validIdentifier(resolution.approvalId) ? 'resolution approvalId is required' : '',
    resolution && !validIdentifier(resolution.resolutionRevisionId) ? 'resolution revision is required' : '',
    typeof value?.reason !== 'string' || value.reason.length > 500 ? 'conflict reason is bounded' : '',
    !noKeyMaterial(value) ? 'conflict cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

function createInitialKeyLifecycle({ now = nowIso() } = {}) {
  return {
    schema: SYNC_SCHEMA_NAMES.keyLifecycle,
    schemaVersion: SYNC_SCHEMA_VERSION,
    state: 'absent',
    keyId: null,
    pendingKeyId: null,
    generation: 0,
    createdAt: null,
    rotatedAt: null,
    revokedAt: null,
    invalidatedAt: null,
    updatedAt: now
  };
}

export function createKeyLifecycle(options = {}) {
  const lifecycle = createInitialKeyLifecycle(options);
  assertValid(validateKeyLifecycle(lifecycle), 'key lifecycle');
  return lifecycle;
}

export function validateKeyLifecycle(value) {
  const errors = [
    value?.schema !== SYNC_SCHEMA_NAMES.keyLifecycle ? 'key lifecycle schema is invalid' : '',
    !isSupportedVersion(value?.schemaVersion) ? 'key lifecycle schemaVersion is unsupported' : '',
    !KEY_LIFECYCLE_STATES.includes(value?.state) ? 'key lifecycle state is unsupported' : '',
    value?.keyId !== null && !validIdentifier(value?.keyId) ? 'keyId is invalid' : '',
    value?.pendingKeyId !== null && !validIdentifier(value?.pendingKeyId) ? 'pendingKeyId is invalid' : '',
    !Number.isInteger(value?.generation) || value.generation < 0 ? 'key generation must be a non-negative integer' : '',
    value?.state === 'available' && !value?.keyId ? 'available lifecycle must name a key identifier' : '',
    ['absent', 'creating', 'recovery-required', 'revoked', 'invalidated'].includes(value?.state) && value?.keyId !== null ? 'non-available lifecycle cannot expose a current key identifier' : '',
    value?.state === 'rotating' && (!value?.keyId || !value?.pendingKeyId) ? 'rotating lifecycle requires current and pending key identifiers' : '',
    value?.state !== 'rotating' && value?.pendingKeyId !== null ? 'only rotating lifecycle may expose a pending key identifier' : '',
    ['available', 'rotating'].includes(value?.state) && !value?.createdAt ? 'active key lifecycle requires createdAt' : '',
    value?.state === 'revoked' && !value?.revokedAt ? 'revoked lifecycle requires revokedAt' : '',
    value?.state === 'invalidated' && !value?.invalidatedAt ? 'invalidated lifecycle requires invalidatedAt' : '',
    !isIsoTimestamp(value?.updatedAt) ? 'key lifecycle updatedAt must be an ISO timestamp' : '',
    value?.createdAt !== null && !isIsoTimestamp(value?.createdAt) ? 'key lifecycle createdAt is invalid' : '',
    value?.rotatedAt !== null && !isIsoTimestamp(value?.rotatedAt) ? 'key lifecycle rotatedAt is invalid' : '',
    value?.revokedAt !== null && !isIsoTimestamp(value?.revokedAt) ? 'key lifecycle revokedAt is invalid' : '',
    value?.invalidatedAt !== null && !isIsoTimestamp(value?.invalidatedAt) ? 'key lifecycle invalidatedAt is invalid' : '',
    !noKeyMaterial(value) ? 'key lifecycle cannot contain encryption key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function transitionKeyLifecycle(current, event, { now = nowIso() } = {}) {
  assertValid(validateKeyLifecycle(current), 'key lifecycle');
  if (!isPlainObject(event) || typeof event.type !== 'string') throw new SyncContractError('key lifecycle event type is required');
  const next = clone(current);
  switch (`${current.state}:${event.type}`) {
    case 'absent:create-requested':
      next.state = 'creating';
      next.updatedAt = now;
      break;
    case 'creating:created':
      if (!validIdentifier(event.keyId)) throw new SyncContractError('created key lifecycle requires a non-secret key identifier');
      next.state = 'available';
      next.keyId = event.keyId;
      next.pendingKeyId = null;
      next.generation = Math.max(1, current.generation + 1);
      next.createdAt = now;
      next.updatedAt = now;
      break;
    case 'available:rotate-requested':
      if (!validIdentifier(event.keyId) || event.keyId === current.keyId) throw new SyncContractError('rotation requires a distinct pending key identifier');
      next.state = 'rotating';
      next.pendingKeyId = event.keyId;
      next.updatedAt = now;
      break;
    case 'rotating:rotated':
      if (event.keyId && event.keyId !== current.pendingKeyId) throw new SyncContractError('rotation completion key does not match pending key');
      next.state = 'available';
      next.keyId = current.pendingKeyId;
      next.pendingKeyId = null;
      next.generation += 1;
      next.rotatedAt = now;
      next.updatedAt = now;
      break;
    case 'available:revoke':
    case 'rotating:revoke':
      next.state = 'revoked';
      next.keyId = null;
      next.pendingKeyId = null;
      next.revokedAt = now;
      next.updatedAt = now;
      break;
    case 'available:invalidate':
    case 'rotating:invalidate':
      next.state = 'invalidated';
      next.keyId = null;
      next.pendingKeyId = null;
      next.invalidatedAt = now;
      next.updatedAt = now;
      break;
    case 'revoked:recover-requested':
    case 'invalidated:recover-requested':
      next.state = 'recovery-required';
      next.updatedAt = now;
      break;
    case 'recovery-required:rekey-requested':
      next.state = 'creating';
      next.keyId = null;
      next.pendingKeyId = null;
      next.updatedAt = now;
      break;
    default:
      throw new SyncContractError(`invalid key lifecycle transition ${current.state}:${event.type}`);
  }
  return assertValid(validateKeyLifecycle(next), 'key lifecycle transition');
}

function initialConsent({ now = nowIso() } = {}) {
  return {
    schema: SYNC_SCHEMA_NAMES.consent,
    schemaVersion: SYNC_SCHEMA_VERSION,
    state: 'not-granted',
    scopeId: null,
    approvalId: null,
    requestedAt: null,
    approvedAt: null,
    revokedAt: null,
    expiredAt: null,
    updatedAt: now
  };
}

export function createDefaultSyncPolicy({ now = nowIso() } = {}) {
  const policy = {
    schema: SYNC_SCHEMA_NAMES.policy,
    schemaVersion: SYNC_SCHEMA_VERSION,
    localOnly: true,
    syncEnabled: false,
    encryptionRequired: true,
    configuration: { configured: false, configurationId: null, scopeId: null, configuredAt: null },
    consent: initialConsent({ now }),
    keyLifecycle: createKeyLifecycle({ now }),
    updatedAt: now
  };
  assertValid(validateSyncPolicy(policy), 'sync policy');
  return policy;
}

export function validateSyncConsent(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.consent),
    !SYNC_CONSENT_STATES.includes(value?.state) ? 'consent state is unsupported' : '',
    value?.scopeId !== null && !validIdentifier(value?.scopeId) ? 'consent scopeId is invalid' : '',
    value?.approvalId !== null && !validIdentifier(value?.approvalId) ? 'consent approvalId is invalid' : '',
    !isIsoTimestamp(value?.updatedAt) ? 'consent updatedAt must be an ISO timestamp' : '',
    value?.requestedAt !== null && !isIsoTimestamp(value?.requestedAt) ? 'consent requestedAt is invalid' : '',
    value?.approvedAt !== null && !isIsoTimestamp(value?.approvedAt) ? 'consent approvedAt is invalid' : '',
    value?.revokedAt !== null && !isIsoTimestamp(value?.revokedAt) ? 'consent revokedAt is invalid' : '',
    value?.expiredAt !== null && !isIsoTimestamp(value?.expiredAt) ? 'consent expiredAt is invalid' : '',
    value?.state === 'approved' && (!value?.scopeId || !value?.approvalId || !value?.approvedAt) ? 'approved consent requires scope, approval and timestamp' : '',
    value?.state !== 'approved' && value?.approvalId !== null ? 'non-approved consent cannot retain an approval identifier' : '',
    !noKeyMaterial(value) ? 'consent cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function transitionConsent(current, event, { now = nowIso() } = {}) {
  assertValid(validateSyncConsent(current), 'sync consent');
  if (!isPlainObject(event) || typeof event.type !== 'string') throw new SyncContractError('consent event type is required');
  const next = clone(current);
  switch (`${current.state}:${event.type}`) {
    case 'not-granted:request':
    case 'revoked:request':
    case 'expired:request':
      next.state = 'requested';
      next.scopeId = event.scopeId || current.scopeId || null;
      next.requestedAt = now;
      next.approvalId = null;
      next.approvedAt = null;
      next.revokedAt = null;
      next.expiredAt = null;
      next.updatedAt = now;
      break;
    case 'requested:approve':
      if (!validIdentifier(event.scopeId || current.scopeId) || !validIdentifier(event.approvalId)) throw new SyncContractError('consent approval requires bounded scopeId and approvalId');
      next.state = 'approved';
      next.scopeId = event.scopeId || current.scopeId;
      next.approvalId = event.approvalId;
      next.approvedAt = now;
      next.updatedAt = now;
      break;
    case 'requested:revoke':
    case 'approved:revoke':
    case 'expired:revoke':
      next.state = 'revoked';
      next.approvalId = null;
      next.revokedAt = now;
      next.updatedAt = now;
      break;
    case 'approved:expire':
      next.state = 'expired';
      next.approvalId = null;
      next.expiredAt = now;
      next.updatedAt = now;
      break;
    case 'revoked:reset':
    case 'expired:reset':
      next.state = 'not-granted';
      next.scopeId = null;
      next.approvalId = null;
      next.requestedAt = null;
      next.approvedAt = null;
      next.revokedAt = null;
      next.expiredAt = null;
      next.updatedAt = now;
      break;
    default:
      throw new SyncContractError(`invalid consent transition ${current.state}:${event.type}`);
  }
  return assertValid(validateSyncConsent(next), 'consent transition');
}

export function validateSyncPolicy(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.policy),
    value?.localOnly !== true ? 'Phase 4A policy must remain localOnly' : '',
    value?.syncEnabled !== true && value?.syncEnabled !== false ? 'syncEnabled must be boolean' : '',
    value?.encryptionRequired !== true && value?.encryptionRequired !== false ? 'encryptionRequired must be boolean' : '',
    !isPlainObject(value?.configuration) ? 'configuration must be a plain object' : '',
    value?.configuration?.configured !== true && value?.configuration?.configured !== false ? 'configuration.configured must be boolean' : '',
    value?.configuration?.configurationId !== null && !validIdentifier(value?.configuration?.configurationId) ? 'configurationId is invalid' : '',
    value?.configuration?.scopeId !== null && !validIdentifier(value?.configuration?.scopeId) ? 'configuration scopeId is invalid' : '',
    value?.configuration?.configuredAt !== null && !isIsoTimestamp(value?.configuration?.configuredAt) ? 'configuredAt is invalid' : '',
    value?.configuration?.configured === false && (value?.configuration?.configurationId !== null || value?.configuration?.scopeId !== null || value?.configuration?.configuredAt !== null) ? 'unconfigured policy cannot retain configuration identifiers' : '',
    !validateSyncConsent(value?.consent).valid ? 'consent is invalid' : '',
    !validateKeyLifecycle(value?.keyLifecycle).valid ? 'keyLifecycle is invalid' : '',
    value?.configuration?.configured === true && value?.consent?.state === 'approved' && value?.consent?.scopeId !== value?.configuration?.scopeId ? 'approved consent scope must match configuration scope' : '',
    value?.syncEnabled === true && value?.configuration?.configured !== true ? 'sync cannot be enabled without explicit configuration' : '',
    value?.syncEnabled === true && value?.consent?.state !== 'approved' ? 'sync cannot be enabled without approved consent' : '',
    value?.syncEnabled === true && value?.encryptionRequired === true && value?.keyLifecycle?.state !== 'available' ? 'sync cannot be enabled without an available key lifecycle' : '',
    !isIsoTimestamp(value?.updatedAt) ? 'policy updatedAt must be an ISO timestamp' : '',
    !noKeyMaterial(value) ? 'sync policy cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

function policyUpdate(policy, patch, now) {
  const next = { ...clone(policy), ...patch, updatedAt: now };
  return assertValid(validateSyncPolicy(next), 'sync policy');
}

export function configureLocalSync(policy, { scopeId = 'local:aether', configurationId = createId('sync-config'), now = nowIso() } = {}) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  if (!validIdentifier(scopeId) || !validIdentifier(configurationId)) throw new SyncContractError('local sync configuration requires bounded identifiers');
  const configuration = { configured: true, configurationId, scopeId, configuredAt: now };
  // Reconfiguration invalidates any prior approval; the caller must request and approve the new scope again.
  const consent = initialConsent({ now });
  return policyUpdate(policy, { configuration, consent, syncEnabled: false }, now);
}

export function updateSyncConsent(policy, event, options = {}) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  const consent = transitionConsent(policy.consent, event, options);
  return policyUpdate(policy, { consent, syncEnabled: false }, options.now || nowIso());
}

export function updateSyncKeyLifecycle(policy, event, options = {}) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  const keyLifecycle = transitionKeyLifecycle(policy.keyLifecycle, event, options);
  return policyUpdate(policy, { keyLifecycle, syncEnabled: false }, options.now || nowIso());
}

export function enableLocalSync(policy, { approvalId, now = nowIso() } = {}) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  if (policy.configuration.configured !== true) throw new SyncContractError('sync enable requires explicit configuration');
  if (policy.consent.state !== 'approved' || policy.consent.approvalId !== approvalId) throw new SyncContractError('sync enable requires the exact approved consent identifier');
  if (policy.encryptionRequired && policy.keyLifecycle.state !== 'available') throw new SyncContractError('sync enable requires an available key lifecycle');
  return policyUpdate(policy, { syncEnabled: true }, now);
}

export function disableLocalSync(policy, { now = nowIso() } = {}) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  return policyUpdate(policy, { syncEnabled: false }, now);
}

export function redactSyncPolicy(policy) {
  assertValid(validateSyncPolicy(policy), 'sync policy');
  return {
    schema: 'aether.sync.security-summary',
    schemaVersion: SYNC_SCHEMA_VERSION,
    localOnly: policy.localOnly,
    syncEnabled: policy.syncEnabled,
    encryptionRequired: policy.encryptionRequired,
    consentState: policy.consent.state,
    consentScope: policy.consent.scopeId,
    keyState: policy.keyLifecycle.state,
    keyGeneration: policy.keyLifecycle.generation,
    updatedAt: policy.updatedAt
  };
}

export function authorizeSyncOperation(policy, { operationType = 'local-merge', approvalId, scopeId = null } = {}) {
  const errors = [];
  const validation = validateSyncPolicy(policy);
  if (!validation.valid) errors.push(...validation.errors);
  if (!LOCAL_SYNC_OPERATION_TYPES.includes(operationType)) errors.push('operation type is not permitted by the local-only boundary');
  if (policy?.localOnly !== true) errors.push('only local-only synchronization is permitted');
  if (policy?.syncEnabled !== true) errors.push('synchronization is disabled by default until explicitly enabled');
  if (policy?.configuration?.configured !== true) errors.push('explicit synchronization configuration is required');
  if (policy?.consent?.state !== 'approved' || policy?.consent?.approvalId !== approvalId) errors.push('explicit approved consent is required');
  if (scopeId !== null && scopeId !== policy?.configuration?.scopeId) errors.push('operation scope does not match configured scope');
  if (policy?.encryptionRequired === true && policy?.keyLifecycle?.state !== 'available') errors.push('an available key lifecycle is required');
  return errors.length ? { ok: false, errors } : { ok: true, scopeId: policy.configuration.scopeId, operationType };
}

function currentRevision(record) {
  return record.revisions.find((revision) => revision.revisionId === record.headRevisionId) || null;
}

function knownRevision(record, revisionId) {
  return record.revisions.find((revision) => revision.revisionId === revisionId) || null;
}

function matchingRevision(record, revision) {
  return record.revisions.find((candidate) => candidate.baseRevisionId === revision.baseRevisionId
    && candidate.payloadHash === revision.payloadHash
    && candidate.operation === revision.operation);
}

function appendRevision(record, revision, { now = revision.createdAt } = {}) {
  const next = clone(record);
  const previous = currentRevision(next);
  next.revisions.push(clone(revision));
  next.headRevisionId = revision.revisionId;
  next.updatedAt = now;
  const resolvedOperation = revision.operation === 'resolve' ? revision.metadata?.resolvedOperation : revision.operation;
  const effectiveOperation = resolvedOperation || revision.operation;
  if (effectiveOperation === 'delete') {
    const tombstone = createTombstone({ recordId: next.identity.recordId, deletionRevisionId: revision.revisionId, parentRevisionId: previous?.revisionId || null, deletedAt: now, reason: revision.metadata?.deletionReason || 'user-requested-deletion' });
    next.tombstones.push(tombstone);
    next.tombstone = tombstone;
    next.state = 'deleted';
  } else if (effectiveOperation === 'restore' || effectiveOperation === 'create' || effectiveOperation === 'update' || effectiveOperation === 'correct' || effectiveOperation === 'resolve') {
    next.tombstone = null;
    next.state = 'active';
  }
  if (revision.correctionOf) {
    next.corrections.push(createCorrection({ recordId: next.identity.recordId, correctionRevisionId: revision.revisionId, supersedesRevisionId: revision.correctionOf, createdAt: now, rationale: revision.metadata?.correctionRationale || '' }));
  }
  return next;
}

export function createSyncRecord({ identity = createSyncIdentity(), payload = {}, writerId = 'local', now = nowIso() } = {}) {
  assertValid(validateSyncIdentity(identity), 'sync identity');
  const revision = createSyncRevision({ recordId: identity.recordId, writerId, operation: 'create', payload, revisionNumber: 1, createdAt: now });
  const record = {
    schema: SYNC_SCHEMA_NAMES.record,
    schemaVersion: SYNC_SCHEMA_VERSION,
    identity: clone(identity),
    state: 'active',
    headRevisionId: revision.revisionId,
    revisions: [revision],
    tombstone: null,
    tombstones: [],
    corrections: [],
    conflicts: [],
    createdAt: now,
    updatedAt: now
  };
  return assertValid(validateSyncRecord(record), 'sync record');
}

export function validateSyncRecord(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.record),
    !validateSyncIdentity(value?.identity).valid ? 'record identity is invalid' : '',
    !SYNC_RECORD_STATES.includes(value?.state) ? 'record state is unsupported' : '',
    !validIdentifier(value?.headRevisionId) ? 'headRevisionId is required' : '',
    !Array.isArray(value?.revisions) || value.revisions.length < 1 ? 'record revisions are required' : '',
    !Array.isArray(value?.tombstones) ? 'record tombstones must be an array' : '',
    !Array.isArray(value?.corrections) ? 'record corrections must be an array' : '',
    !Array.isArray(value?.conflicts) ? 'record conflicts must be an array' : '',
    !isIsoTimestamp(value?.createdAt) ? 'record createdAt must be an ISO timestamp' : '',
    !isIsoTimestamp(value?.updatedAt) ? 'record updatedAt must be an ISO timestamp' : '',
    !noKeyMaterial({ ...value, revisions: value?.revisions?.map((revision) => ({ ...revision, payload: undefined })) }) ? 'record metadata cannot contain key material' : ''
  ];
  if (Array.isArray(value?.revisions)) {
    const ids = new Set();
    for (const revision of value.revisions) {
      const validation = validateSyncRevision(revision, { recordId: value.identity?.recordId });
      if (!validation.valid) errors.push(...validation.errors.map((error) => `revision ${revision?.revisionId || '?'}: ${error}`));
      if (ids.has(revision?.revisionId)) errors.push(`duplicate revision ${revision?.revisionId}`);
      ids.add(revision?.revisionId);
    }
    const head = value.revisions.find((revision) => revision.revisionId === value.headRevisionId);
    if (!head) errors.push('headRevisionId must reference a revision');
    for (const revision of value.revisions) {
      if (revision.parentRevisionId && !ids.has(revision.parentRevisionId)) errors.push(`revision ${revision.revisionId} has an unknown parent`);
      if (revision.baseRevisionId && !ids.has(revision.baseRevisionId)) errors.push(`revision ${revision.revisionId} has an unknown base`);
      const parent = revision.parentRevisionId ? value.revisions.find((candidate) => candidate.revisionId === revision.parentRevisionId) : null;
      if (parent && revision.revisionNumber !== parent.revisionNumber + 1) errors.push(`revision ${revision.revisionId} is not one step after its parent`);
      if (!parent && revision.revisionNumber !== 1) errors.push(`root revision ${revision.revisionId} must be revision 1`);
    }
  }
  if (Array.isArray(value?.tombstones)) for (const tombstone of value.tombstones) if (!validateTombstone(tombstone, { recordId: value.identity?.recordId }).valid) errors.push(`invalid tombstone ${tombstone?.tombstoneId || '?'}`);
  if (value?.tombstone && !validateTombstone(value.tombstone, { recordId: value.identity?.recordId }).valid) errors.push('current tombstone is invalid');
  if (Array.isArray(value?.corrections)) for (const correction of value.corrections) if (!validateCorrection(correction, { recordId: value.identity?.recordId }).valid) errors.push(`invalid correction ${correction?.correctionId || '?'}`);
  if (Array.isArray(value?.conflicts)) for (const conflict of value.conflicts) if (!validateConflictRecord(conflict, { recordId: value.identity?.recordId }).valid) errors.push(`invalid conflict ${conflict?.conflictId || '?'}`);
  const openConflicts = (value?.conflicts || []).filter((conflict) => conflict.status === 'open');
  if (value?.state === 'conflicted' && !openConflicts.length) errors.push('conflicted record must retain an open conflict');
  if (value?.state === 'deleted' && !value?.tombstone) errors.push('deleted record must retain a current tombstone');
  if (value?.state === 'active' && value?.tombstone) errors.push('active record cannot retain a current tombstone');
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

function conflictKind(record, revision) {
  if (record.state === 'deleted' || revision.operation === 'delete') return 'deletion-conflict';
  if (revision.operation === 'create') return 'creation-conflict';
  if (revision.correctionOf) return 'correction-conflict';
  const base = knownRevision(record, revision.baseRevisionId);
  return base && revision.revisionNumber > (currentRevision(record)?.revisionNumber || 0) ? 'concurrent-update' : 'stale-revision';
}

export function mergeSyncRevision(record, revision, { policy = null, approvalId = null, now = nowIso() } = {}) {
  assertValid(validateSyncRecord(record), 'sync record');
  assertValid(validateSyncRevision(revision, { recordId: record.identity.recordId }), 'incoming revision');
  const authorization = authorizeSyncOperation(policy, { operationType: 'local-merge', approvalId, scopeId: record.identity.scopeId });
  if (!authorization.ok) return { ok: false, status: 'rejected', code: 'unauthorized-sync-operation', errors: authorization.errors, record: clone(record) };
  const current = currentRevision(record);
  if (knownRevision(record, revision.revisionId)) return { ok: true, status: 'matching', record: clone(record), existingRevisionId: revision.revisionId };
  const equivalent = matchingRevision(record, revision);
  if (equivalent) return { ok: true, status: 'matching', record: clone(record), existingRevisionId: equivalent.revisionId };
  if (record.state === 'conflicted') return { ok: false, status: 'rejected', code: 'conflict-open', errors: ['resolve the existing conflict before applying another revision'], record: clone(record) };
  if (revision.operation === 'resolve') return { ok: false, status: 'rejected', code: 'resolution-required', errors: ['resolve revisions can only be created by an approved conflict resolution'], record: clone(record) };
  if (revision.baseRevisionId === current.revisionId) {
    if (revision.revisionNumber !== current.revisionNumber + 1) return { ok: false, status: 'rejected', code: 'invalid-revision-order', errors: ['a direct child revision must increment revisionNumber by one'], record: clone(record) };
    if (revision.operation === 'create') return { ok: false, status: 'rejected', code: 'invalid-create', errors: ['create is only valid for a new record'], record: clone(record) };
    if (record.state === 'deleted' && revision.operation === 'delete') return { ok: false, status: 'rejected', code: 'already-deleted', errors: ['a deleted record cannot be deleted again without an explicit restore'], record: clone(record) };
    if (record.state === 'deleted' && revision.operation !== 'restore' && revision.operation !== 'resolve') return { ok: false, status: 'rejected', code: 'restore-required', errors: ['a deleted record cannot be updated without an explicit restore operation'], record: clone(record) };
    if (revision.operation === 'restore' && (record.state !== 'deleted' || !record.tombstone || revision.restoresTombstoneId !== record.tombstone.tombstoneId)) return { ok: false, status: 'rejected', code: 'invalid-restore', errors: ['restore must name the current tombstone and use it as the base'], record: clone(record) };
    const next = appendRevision(record, revision, { now });
    return { ok: true, status: 'applied', record: assertValid(validateSyncRecord(next), 'merged sync record'), revisionId: revision.revisionId };
  }
  const conflict = createConflictRecord({
    recordId: record.identity.recordId,
    kind: conflictKind(record, revision),
    baseRevisionId: revision.baseRevisionId,
    currentRevisionId: current.revisionId,
    incomingRevisionId: revision.revisionId,
    openedAt: now,
    reason: revision.baseRevisionId ? 'incoming revision was based on a non-current or stale head' : 'incoming revision omitted the current base'
  });
  const next = clone(record);
  next.revisions.push(clone(revision));
  next.conflicts.push(conflict);
  next.state = 'conflicted';
  next.updatedAt = now;
  return { ok: true, status: 'conflict', record: assertValid(validateSyncRecord(next), 'conflicted sync record'), conflict };
}

export function createSyncOperation({ recordId, revision, approvalId, operationType = 'local-merge', operationId = createId('sync-op'), requestedBy = 'user', preparedAt = nowIso() } = {}) {
  assertValid(validateSyncRevision(revision, { recordId }), 'operation revision');
  if (!LOCAL_SYNC_OPERATION_TYPES.includes(operationType)) throw new SyncContractError('unsupported local sync operation type');
  if (operationType === 'conflict-resolution' && revision.operation !== 'resolve') throw new SyncContractError('conflict-resolution operations require a resolve revision');
  if (operationType === 'local-merge' && revision.operation === 'resolve') throw new SyncContractError('local-merge operations cannot carry a resolve revision');
  if (!validIdentifier(approvalId)) throw new SyncContractError('sync operation requires an explicit approvalId');
  const operation = {
    schema: SYNC_SCHEMA_NAMES.operation,
    schemaVersion: SYNC_SCHEMA_VERSION,
    operationId,
    operationType,
    recordId,
    revision: clone(revision),
    approvalId,
    requestedBy,
    phase: 'prepared',
    attempt: 0,
    preparedAt,
    updatedAt: preparedAt,
    operationHash: deterministicHash({ operationType, recordId, revision, approvalId }),
    outcome: null,
    error: null
  };
  return assertValid(validateSyncOperation(operation), 'sync operation');
}

export function validateSyncOperation(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.operation),
    !validIdentifier(value?.operationId) ? 'operationId is required' : '',
    !LOCAL_SYNC_OPERATION_TYPES.includes(value?.operationType) ? 'operationType is not permitted' : '',
    !validIdentifier(value?.recordId) ? 'operation recordId is required' : '',
    !validateSyncRevision(value?.revision, { recordId: value?.recordId }).valid ? 'operation revision is invalid' : '',
    !validIdentifier(value?.approvalId) ? 'operation approvalId is required' : '',
    !validIdentifier(value?.requestedBy) ? 'operation requestedBy is required' : '',
    !SYNC_OPERATION_STATES.includes(value?.phase) ? 'operation phase is unsupported' : '',
    !Number.isInteger(value?.attempt) || value.attempt < 0 ? 'operation attempt must be a non-negative integer' : '',
    !isIsoTimestamp(value?.preparedAt) || !isIsoTimestamp(value?.updatedAt) ? 'operation timestamps are invalid' : '',
    !safeDeterministicHash({ operationType: value?.operationType, recordId: value?.recordId, revision: value?.revision, approvalId: value?.approvalId })
      || value?.operationHash !== safeDeterministicHash({ operationType: value?.operationType, recordId: value?.recordId, revision: value?.revision, approvalId: value?.approvalId }) ? 'operationHash mismatch' : '',
    value?.outcome !== null && !isPlainObject(value?.outcome) ? 'operation outcome must be null or an object' : '',
    value?.error !== null && (typeof value?.error !== 'string' || value.error.length > 500) ? 'operation error is bounded' : '',
    !noKeyMaterial({ ...value, revision: { ...value?.revision, payload: undefined } }) ? 'operation cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function transitionSyncOperation(current, event, { now = nowIso() } = {}) {
  assertValid(validateSyncOperation(current), 'sync operation');
  if (!isPlainObject(event) || typeof event.type !== 'string') throw new SyncContractError('sync operation event type is required');
  const next = clone(current);
  const transition = `${current.phase}:${event.type}`;
  if (transition === 'prepared:apply') next.phase = 'applying';
  else if (transition === 'applying:commit') { next.phase = 'committed'; next.outcome = clone(event.outcome || {}); next.error = null; }
  else if (transition === 'applying:interrupt') { next.phase = 'interrupted'; next.error = String(event.error || 'operation interrupted').slice(0, 500); }
  else if (transition === 'applying:fail') { next.phase = 'failed'; next.error = String(event.error || 'operation failed').slice(0, 500); }
  else if (transition === 'interrupted:recover' || transition === 'failed:recover') { next.phase = 'recovery-required'; next.error = next.error || 'operation requires recovery'; }
  else if (transition === 'recovery-required:resume') { next.phase = 'prepared'; next.attempt += 1; next.error = null; }
  else if (transition === 'prepared:abort' || transition === 'recovery-required:abort') { next.phase = 'aborted'; next.error = String(event.error || 'operation aborted').slice(0, 500); }
  else throw new SyncContractError(`invalid sync operation transition ${transition}`);
  next.updatedAt = now;
  return assertValid(validateSyncOperation(next), 'sync operation transition');
}

export function applySyncOperation(record, operation, { policy, now = nowIso() } = {}) {
  assertValid(validateSyncRecord(record), 'sync record');
  assertValid(validateSyncOperation(operation), 'sync operation');
  const authorization = authorizeSyncOperation(policy, { operationType: operation.operationType, approvalId: operation.approvalId, scopeId: record.identity.scopeId });
  if (!authorization.ok) return { ok: false, status: 'rejected', code: 'unauthorized-sync-operation', errors: authorization.errors, record: clone(record), operation: clone(operation) };
  if (operation.recordId !== record.identity.recordId) return { ok: false, status: 'rejected', code: 'record-mismatch', errors: ['operation record does not match target record'], record: clone(record), operation: clone(operation) };
  if (!['prepared'].includes(operation.phase)) return { ok: false, status: 'rejected', code: 'operation-not-prepared', errors: ['only a prepared operation may execute; recover interrupted work first'], record: clone(record), operation: clone(operation) };
  const applying = transitionSyncOperation(operation, { type: 'apply' }, { now });
  const merged = mergeSyncRevision(record, operation.revision, { policy, approvalId: operation.approvalId, now });
  if (!merged.ok) {
    const failed = transitionSyncOperation(applying, { type: 'fail', error: merged.errors.join('; ') }, { now });
    return { ...merged, operation: failed };
  }
  const committed = transitionSyncOperation(applying, { type: 'commit', outcome: { status: merged.status, conflictId: merged.conflict?.conflictId || null, revisionId: operation.revision.revisionId } }, { now });
  return { ...merged, operation: committed };
}

export function resolveSyncConflict(record, conflictId, { decision, policy, approvalId, writerId = 'local', approved = false, now = nowIso() } = {}) {
  assertValid(validateSyncRecord(record), 'sync record');
  if (!approved) return { ok: false, status: 'rejected', code: 'approval-required', errors: ['conflict resolution requires explicit user approval'], record: clone(record) };
  const authorization = authorizeSyncOperation(policy, { operationType: 'conflict-resolution', approvalId, scopeId: record.identity.scopeId });
  if (!authorization.ok) return { ok: false, status: 'rejected', code: 'unauthorized-sync-operation', errors: authorization.errors, record: clone(record) };
  if (!CONFLICT_DECISIONS.includes(decision)) return { ok: false, status: 'rejected', code: 'invalid-decision', errors: ['conflict decision is unsupported'], record: clone(record) };
  const conflict = record.conflicts.find((candidate) => candidate.conflictId === conflictId);
  if (!conflict || conflict.status !== 'open') return { ok: false, status: 'rejected', code: 'conflict-not-open', errors: ['conflict is missing or already resolved'], record: clone(record) };
  const current = currentRevision(record);
  if (current.revisionId !== conflict.currentRevisionId) return { ok: false, status: 'rejected', code: 'conflict-stale', errors: ['conflict head changed; reopen deterministically instead of overwriting'], record: clone(record) };
  const incoming = knownRevision(record, conflict.incomingRevisionId);
  if (!incoming) return { ok: false, status: 'rejected', code: 'conflict-candidate-missing', errors: ['incoming conflict revision is missing'], record: clone(record) };
  const chosen = decision === 'accept-incoming' ? incoming : current;
  const resolutionRevision = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: createId('revision'),
    parentRevisionId: current.revisionId,
    baseRevisionId: current.revisionId,
    revisionNumber: current.revisionNumber + 1,
    writerId,
    operation: 'resolve',
    payload: chosen.payload,
    createdAt: now,
    correctionOf: decision === 'accept-incoming' ? chosen.correctionOf : null,
    metadata: {
      conflictId,
      decision,
      chosenRevisionId: chosen.revisionId,
      rejectedRevisionId: decision === 'accept-incoming' ? current.revisionId : incoming.revisionId,
      resolvedOperation: chosen.operation,
      deletionReason: chosen.metadata?.deletionReason || 'user-approved-conflict-resolution',
      correctionRationale: chosen.metadata?.correctionRationale || ''
    }
  });
  const next = appendRevision(record, resolutionRevision, { now });
  const conflictIndex = next.conflicts.findIndex((candidate) => candidate.conflictId === conflictId);
  next.conflicts[conflictIndex] = {
    ...next.conflicts[conflictIndex],
    status: 'resolved',
    resolvedAt: now,
    resolution: {
      decision,
      approved: true,
      approvalId,
      resolutionRevisionId: resolutionRevision.revisionId,
      chosenRevisionId: chosen.revisionId,
      accepted: decision === 'accept-incoming'
    }
  };
  next.state = next.conflicts.some((candidate) => candidate.status === 'open') ? 'conflicted' : next.state;
  return { ok: true, status: 'resolved', decision, record: assertValid(validateSyncRecord(next), 'resolved sync record'), resolutionRevision, conflict: next.conflicts[conflictIndex] };
}

export function createMigrationMetadata({ sourceVersion = SYNC_SCHEMA_VERSION, targetVersion = SYNC_SCHEMA_VERSION, migrationId = createId('migration'), status = 'not-started', startedAt = null, completedAt = null, interruptedAt = null, error = null, now = nowIso() } = {}) {
  const metadata = { schema: SYNC_SCHEMA_NAMES.migration, schemaVersion: SYNC_SCHEMA_VERSION, migrationId, sourceVersion, targetVersion, status, startedAt, completedAt, interruptedAt, error, updatedAt: now };
  assertValid(validateMigrationMetadata(metadata), 'migration metadata');
  return metadata;
}

export function validateMigrationMetadata(value) {
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.migration),
    !validIdentifier(value?.migrationId) ? 'migrationId is required' : '',
    !Number.isInteger(value?.sourceVersion) || value.sourceVersion < 1 ? 'sourceVersion is invalid' : '',
    !Number.isInteger(value?.targetVersion) || value.targetVersion < 1 ? 'targetVersion is invalid' : '',
    !SUPPORTED_SYNC_SCHEMA_VERSIONS.includes(value?.targetVersion) ? 'targetVersion is unsupported' : '',
    !MIGRATION_STATES.includes(value?.status) ? 'migration status is unsupported' : '',
    value?.startedAt !== null && !isIsoTimestamp(value?.startedAt) ? 'migration startedAt is invalid' : '',
    value?.completedAt !== null && !isIsoTimestamp(value?.completedAt) ? 'migration completedAt is invalid' : '',
    value?.interruptedAt !== null && !isIsoTimestamp(value?.interruptedAt) ? 'migration interruptedAt is invalid' : '',
    value?.error !== null && (typeof value.error !== 'string' || value.error.length > 500) ? 'migration error is bounded' : '',
    ['running', 'interrupted', 'failed', 'recovery-required', 'completed'].includes(value?.status) && !isIsoTimestamp(value?.startedAt) ? 'active migration state requires startedAt' : '',
    value?.status === 'interrupted' && !isIsoTimestamp(value?.interruptedAt) ? 'interrupted migration requires interruptedAt' : '',
    value?.status === 'completed' && !isIsoTimestamp(value?.completedAt) ? 'completed migration requires completedAt' : '',
    !isIsoTimestamp(value?.updatedAt) ? 'migration updatedAt is invalid' : '',
    !noKeyMaterial(value) ? 'migration metadata cannot contain key material' : ''
  ];
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function transitionMigration(current, event, { now = nowIso() } = {}) {
  assertValid(validateMigrationMetadata(current), 'migration metadata');
  if (!isPlainObject(event) || typeof event.type !== 'string') throw new SyncContractError('migration event type is required');
  const next = clone(current);
  const transition = `${current.status}:${event.type}`;
  if (transition === 'not-started:prepare') next.status = 'prepared';
  else if (transition === 'prepared:start') { next.status = 'running'; next.startedAt = now; }
  else if (transition === 'running:complete') { next.status = 'completed'; next.completedAt = now; next.error = null; }
  else if (transition === 'running:interrupt') { next.status = 'interrupted'; next.interruptedAt = now; next.error = String(event.error || 'migration interrupted').slice(0, 500); }
  else if (transition === 'running:fail') { next.status = 'failed'; next.error = String(event.error || 'migration failed').slice(0, 500); }
  else if (transition === 'interrupted:recover' || transition === 'failed:recover') next.status = 'recovery-required';
  else if (transition === 'recovery-required:resume') { next.status = 'running'; next.error = null; next.startedAt = next.startedAt || now; }
  else if (transition === 'prepared:rollback' || transition === 'recovery-required:rollback' || transition === 'failed:rollback') next.status = 'rolled-back';
  else throw new SyncContractError(`invalid migration transition ${transition}`);
  next.updatedAt = now;
  return assertValid(validateMigrationMetadata(next), 'migration transition');
}

function exportSecuritySummary(policy) {
  if (!policy) return { consentState: 'not-granted', keyState: 'absent', keyGeneration: 0, encryptionRequired: true };
  const summary = redactSyncPolicy(policy);
  return { consentState: summary.consentState, keyState: summary.keyState, keyGeneration: summary.keyGeneration, encryptionRequired: summary.encryptionRequired };
}

export function createSyncExport(records = [], { policy = null, exportedAt = nowIso(), exportId = createId('sync-export'), sourceVersion = SYNC_SCHEMA_VERSION } = {}) {
  if (!Array.isArray(records)) throw new SyncContractError('sync export records must be an array');
  const validatedRecords = records.map((record) => assertValid(validateSyncRecord(record), 'sync export record')).sort((left, right) => left.identity.recordId.localeCompare(right.identity.recordId));
  const recordIds = validatedRecords.map((record) => record.identity.recordId);
  if (new Set(recordIds).size !== recordIds.length) throw new SyncContractError('sync export cannot contain duplicate record identities');
  const revisionCount = validatedRecords.reduce((total, record) => total + record.revisions.length, 0);
  const migration = createMigrationMetadata({
    sourceVersion,
    targetVersion: SYNC_SCHEMA_VERSION,
    migrationId: `migration-${deterministicHash({ exportId, exportedAt, sourceVersion, recordIds })}`,
    status: 'completed',
    startedAt: exportedAt,
    completedAt: exportedAt,
    now: exportedAt
  });
  const unsigned = {
    schema: SYNC_SCHEMA_NAMES.export,
    schemaVersion: SYNC_SCHEMA_VERSION,
    format: 'aether-local-sync-export',
    exportId,
    exportedAt,
    localOnly: true,
    records: validatedRecords,
    manifest: { recordCount: validatedRecords.length, revisionCount, recordIds },
    security: exportSecuritySummary(policy),
    migration: { migrationId: migration.migrationId, sourceVersion: migration.sourceVersion, targetVersion: migration.targetVersion, status: migration.status }
  };
  const envelope = { ...unsigned, integrity: { algorithm: 'fnv1a32-canonical-json', checksum: deterministicHash(unsigned) } };
  assertValid(validateSyncExport(envelope), 'sync export');
  return envelope;
}

export function validateSyncExport(value) {
  const unsigned = value ? { ...value } : null;
  if (unsigned) delete unsigned.integrity;
  const errors = [
    ...validateHeader(value, SYNC_SCHEMA_NAMES.export),
    value?.format !== 'aether-local-sync-export' ? 'export format is invalid' : '',
    !validIdentifier(value?.exportId) ? 'exportId is required' : '',
    !isIsoTimestamp(value?.exportedAt) ? 'exportedAt must be an ISO timestamp' : '',
    value?.localOnly !== true ? 'sync export must remain localOnly' : '',
    !Array.isArray(value?.records) ? 'records must be an array' : '',
    !isPlainObject(value?.manifest) ? 'export manifest is required' : '',
    !Number.isInteger(value?.manifest?.recordCount) || value.manifest.recordCount < 0 ? 'manifest recordCount is invalid' : '',
    !Number.isInteger(value?.manifest?.revisionCount) || value.manifest.revisionCount < 0 ? 'manifest revisionCount is invalid' : '',
    !Array.isArray(value?.manifest?.recordIds) ? 'manifest recordIds are required' : '',
    !isPlainObject(value?.security) ? 'export security summary is required' : '',
    value?.security?.consentState && !SYNC_CONSENT_STATES.includes(value.security.consentState) ? 'export consentState is invalid' : '',
    value?.security?.keyState && !KEY_LIFECYCLE_STATES.includes(value.security.keyState) ? 'export keyState is invalid' : '',
    !isPlainObject(value?.migration) ? 'export migration metadata is required' : '',
    !value?.integrity || value.integrity.algorithm !== 'fnv1a32-canonical-json' || value.integrity.checksum !== safeDeterministicHash(unsigned) ? 'export integrity checksum mismatch' : '',
    !noKeyMaterial({ ...value, records: undefined }) ? 'export metadata cannot contain key material' : ''
  ];
  const ids = [];
  if (Array.isArray(value?.records)) for (const record of value.records) {
    const validation = validateSyncRecord(record);
    if (!validation.valid) errors.push(`invalid export record ${record?.identity?.recordId || '?'}`);
    else ids.push(record.identity.recordId);
  }
  if (Array.isArray(value?.records) && value?.manifest?.recordCount !== value.records.length) errors.push('export manifest recordCount mismatch');
  if (Array.isArray(value?.records) && value?.manifest?.revisionCount !== value.records.reduce((sum, record) => sum + record.revisions.length, 0)) errors.push('export manifest revisionCount mismatch');
  if (Array.isArray(value?.manifest?.recordIds) && deterministicSerialize(value.manifest.recordIds) !== deterministicSerialize([...ids].sort())) errors.push('export manifest recordIds mismatch');
  if (value?.security?.approvalId || value?.security?.keyId || value?.security?.keyMaterial) errors.push('export must not contain consent approval or key identifiers/material');
  return result(!errors.filter(Boolean).length, errors.filter(Boolean), value);
}

export function serializeSyncExport(exportPackage) {
  assertValid(validateSyncExport(exportPackage), 'sync export');
  return deterministicSerialize(exportPackage);
}

export function migrateSyncExport(exportPackage, { targetVersion = SYNC_SCHEMA_VERSION, now = nowIso() } = {}) {
  const validation = validateSyncExport(exportPackage);
  if (!validation.valid) return { ok: false, status: 'rejected', errors: validation.errors };
  if (!SUPPORTED_SYNC_SCHEMA_VERSIONS.includes(targetVersion) || exportPackage.schemaVersion !== targetVersion) return { ok: false, status: 'rejected', code: 'unsupported-version', errors: ['source or target schema version is unsupported'] };
  let migration = createMigrationMetadata({ sourceVersion: exportPackage.schemaVersion, targetVersion, status: 'not-started', now });
  migration = transitionMigration(migration, { type: 'prepare' }, { now });
  migration = transitionMigration(migration, { type: 'start' }, { now });
  migration = transitionMigration(migration, { type: 'complete' }, { now });
  return { ok: true, status: 'completed', package: clone(exportPackage), migration };
}
