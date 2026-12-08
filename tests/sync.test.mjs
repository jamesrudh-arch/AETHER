import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  SYNC_SCHEMA_VERSION,
  SyncContractError,
  assertValid,
  applySyncOperation,
  authorizeSyncOperation,
  configureLocalSync,
  createDefaultSyncPolicy,
  createKeyLifecycle,
  createMigrationMetadata,
  createSyncExport,
  createSyncIdentity,
  createSyncOperation,
  createSyncRecord,
  createSyncRevision,
  deterministicHash,
  deterministicSerialize,
  disableLocalSync,
  enableLocalSync,
  mergeSyncRevision,
  migrateSyncExport,
  resolveSyncConflict,
  transitionConsent,
  transitionKeyLifecycle,
  transitionMigration,
  transitionSyncOperation,
  updateSyncConsent,
  updateSyncKeyLifecycle,
  validateSyncExport,
  validateSyncPolicy,
  validateSyncRecord
} from '../src/core/sync.js';

const TIMES = Object.freeze({
  one: '2026-01-01T00:00:00.000Z',
  two: '2026-01-01T00:00:01.000Z',
  three: '2026-01-01T00:00:02.000Z',
  four: '2026-01-01T00:00:03.000Z',
  five: '2026-01-01T00:00:04.000Z',
  six: '2026-01-01T00:00:05.000Z',
  seven: '2026-01-01T00:00:06.000Z',
  eight: '2026-01-01T00:00:07.000Z',
  nine: '2026-01-01T00:00:08.000Z'
});

function policyReady() {
  let policy = createDefaultSyncPolicy({ now: TIMES.one });
  policy = configureLocalSync(policy, { scopeId: 'local:test', configurationId: 'config-test', now: TIMES.two });
  policy = updateSyncConsent(policy, { type: 'request', scopeId: 'local:test' }, { now: TIMES.three });
  policy = updateSyncConsent(policy, { type: 'approve', scopeId: 'local:test', approvalId: 'approval-test' }, { now: TIMES.four });
  policy = updateSyncKeyLifecycle(policy, { type: 'create-requested' }, { now: TIMES.five });
  policy = updateSyncKeyLifecycle(policy, { type: 'created', keyId: 'key-test' }, { now: TIMES.six });
  policy = enableLocalSync(policy, { approvalId: 'approval-test', now: TIMES.seven });
  return policy;
}

function recordFixture() {
  return createSyncRecord({
    identity: createSyncIdentity({ recordId: 'record-1', recordType: 'memory', scopeId: 'local:test' }),
    payload: { text: 'first value', tags: ['phase4a'] },
    writerId: 'writer-a',
    now: TIMES.one
  });
}

const READY_POLICY = policyReady();

function mergeOptions(now) {
  return { policy: READY_POLICY, approvalId: 'approval-test', now };
}

function childRevision(record, payload, options = {}) {
  const head = record.revisions.find((revision) => revision.revisionId === record.headRevisionId);
  return createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: options.revisionId || 'revision-child',
    parentRevisionId: head.revisionId,
    baseRevisionId: options.baseRevisionId === undefined ? head.revisionId : options.baseRevisionId,
    revisionNumber: head.revisionNumber + 1,
    writerId: options.writerId || 'writer-b',
    operation: options.operation || 'update',
    payload,
    createdAt: options.createdAt || TIMES.two,
    restoresTombstoneId: options.restoresTombstoneId || null,
    metadata: options.metadata || {}
  });
}

test('default policy is disabled, local-only, and has no key material', () => {
  const policy = createDefaultSyncPolicy({ now: TIMES.one });
  assert.equal(policy.syncEnabled, false);
  assert.equal(policy.localOnly, true);
  assert.equal(policy.consent.state, 'not-granted');
  assert.equal(policy.keyLifecycle.state, 'absent');
  assert.equal(validateSyncPolicy(policy).valid, true);
  const unauthorizedRevision = childRevision(recordFixture(), { text: 'must stay blocked' }, { revisionId: 'revision-default-blocked' });
  assert.equal(mergeSyncRevision(recordFixture(), unauthorizedRevision).code, 'unauthorized-sync-operation');
  assert.equal(JSON.stringify(policy).includes('secret'), false);
  assert.equal(JSON.stringify(policy).includes('rawKey'), false);
});

test('authorization rejects every operation until configuration, consent, key, and enablement exist', () => {
  const record = recordFixture();
  let policy = createDefaultSyncPolicy({ now: TIMES.one });
  assert.equal(authorizeSyncOperation(policy, { approvalId: 'approval-test' }).ok, false);
  policy = configureLocalSync(policy, { scopeId: 'local:test', configurationId: 'config-test', now: TIMES.two });
  assert.equal(authorizeSyncOperation(policy, { approvalId: 'approval-test', scopeId: 'local:test' }).ok, false);
  policy = updateSyncConsent(policy, { type: 'request', scopeId: 'local:test' }, mergeOptions(TIMES.three));
  policy = updateSyncConsent(policy, { type: 'approve', scopeId: 'local:test', approvalId: 'approval-test' }, mergeOptions(TIMES.four));
  assert.equal(authorizeSyncOperation(policy, { approvalId: 'approval-test', scopeId: 'local:test' }).ok, false);
  const revision = childRevision(record, { text: 'blocked' });
  const operation = createSyncOperation({ recordId: record.identity.recordId, revision, approvalId: 'approval-test', preparedAt: TIMES.five });
  const result = applySyncOperation(record, operation, { policy, now: TIMES.six });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'unauthorized-sync-operation');
});

test('consent and key lifecycle transitions reject invalid ordering and retain only non-secret identifiers', () => {
  const consent = { schema: 'aether.sync.consent', schemaVersion: 1, state: 'not-granted', scopeId: null, approvalId: null, requestedAt: null, approvedAt: null, revokedAt: null, expiredAt: null, updatedAt: TIMES.one };
  assert.throws(() => transitionConsent(consent, { type: 'approve', approvalId: 'approval' }, { now: TIMES.two }), SyncContractError);
  const requested = transitionConsent(consent, { type: 'request', scopeId: 'local:test' }, { now: TIMES.two });
  const approved = transitionConsent(requested, { type: 'approve', scopeId: 'local:test', approvalId: 'approval-test' }, mergeOptions(TIMES.three));
  assert.equal(approved.state, 'approved');
  assert.throws(() => transitionConsent(approved, { type: 'approve', scopeId: 'local:test', approvalId: 'approval-two' }, { now: TIMES.four }), SyncContractError);

  let key = createKeyLifecycle({ now: TIMES.one });
  assert.throws(() => transitionKeyLifecycle(key, { type: 'created', keyId: 'key-test' }, { now: TIMES.two }), SyncContractError);
  key = transitionKeyLifecycle(key, { type: 'create-requested' }, { now: TIMES.two });
  key = transitionKeyLifecycle(key, { type: 'created', keyId: 'key-test' }, mergeOptions(TIMES.three));
  assert.equal(key.state, 'available');
  assert.equal(JSON.stringify(key).includes('material'), false);
  assert.throws(() => transitionKeyLifecycle(key, { type: 'created', keyId: 'raw-secret' }, { now: TIMES.four }), SyncContractError);
});

test('direct revisions apply deterministically and stale revisions cannot silently overwrite', () => {
  const record = recordFixture();
  const revision = childRevision(record, { text: 'second value' }, { revisionId: 'revision-2', createdAt: TIMES.two });
  const applied = mergeSyncRevision(record, revision, mergeOptions(TIMES.three));
  assert.equal(applied.status, 'applied');
  assert.equal(applied.record.headRevisionId, 'revision-2');
  assert.deepEqual(applied.record.revisions.at(-1).payload, { text: 'second value' });

  const duplicateCreation = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-duplicate-create',
    parentRevisionId: null,
    baseRevisionId: null,
    revisionNumber: 1,
    writerId: 'writer-c',
    operation: 'create',
    payload: { text: 'different first value' },
    createdAt: TIMES.four
  });
  const creationConflict = mergeSyncRevision(applied.record, duplicateCreation, mergeOptions(TIMES.five));
  assert.equal(creationConflict.status, 'conflict');
  assert.equal(creationConflict.conflict.kind, 'creation-conflict');
  assert.equal(creationConflict.record.headRevisionId, 'revision-2');

  const stale = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-stale',
    parentRevisionId: record.revisions[0].revisionId,
    baseRevisionId: null,
    revisionNumber: 2,
    writerId: 'writer-c',
    operation: 'update',
    payload: { text: 'stale value' },
    createdAt: TIMES.four
  });
  const conflicted = mergeSyncRevision(applied.record, stale, mergeOptions(TIMES.five));
  assert.equal(conflicted.status, 'conflict');
  assert.equal(conflicted.record.state, 'conflicted');
  assert.equal(conflicted.record.headRevisionId, 'revision-2');
  assert.equal(conflicted.record.revisions.at(-1).revisionId, 'revision-stale');
  assert.equal(conflicted.record.conflicts[0].kind, 'stale-revision');
});

test('matching revision is idempotent and open conflicts block additional writes', () => {
  const record = recordFixture();
  const revision = childRevision(record, { text: 'second value' }, { revisionId: 'revision-2' });
  const once = mergeSyncRevision(record, revision, mergeOptions(TIMES.three));
  const twice = mergeSyncRevision(once.record, revision, mergeOptions(TIMES.four));
  assert.equal(twice.status, 'matching');
  assert.equal(twice.record.revisions.length, once.record.revisions.length);

  const concurrent = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-concurrent',
    parentRevisionId: record.headRevisionId,
    baseRevisionId: record.headRevisionId,
    revisionNumber: 2,
    writerId: 'writer-c',
    operation: 'update',
    payload: { text: 'other value' },
    createdAt: TIMES.five
  });
  const conflict = mergeSyncRevision(once.record, concurrent, mergeOptions(TIMES.six));
  const blocked = mergeSyncRevision(conflict.record, childRevision(conflict.record, { text: 'blocked' }, { revisionId: 'revision-blocked', createdAt: TIMES.seven }), mergeOptions(TIMES.eight));
  assert.equal(blocked.status, 'rejected');
  assert.equal(blocked.code, 'conflict-open');
});

test('deletion creates a tombstone and stale updates cannot resurrect the record', () => {
  const record = recordFixture();
  const deletion = childRevision(record, null, { revisionId: 'revision-delete', operation: 'delete', createdAt: TIMES.two, metadata: { deletionReason: 'user-requested-deletion' } });
  const deleted = mergeSyncRevision(record, deletion, mergeOptions(TIMES.three));
  assert.equal(deleted.status, 'applied');
  assert.equal(deleted.record.state, 'deleted');
  assert.equal(deleted.record.tombstone.deletionRevisionId, 'revision-delete');

  const staleUpdate = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-old-update',
    parentRevisionId: record.headRevisionId,
    baseRevisionId: record.headRevisionId,
    revisionNumber: 2,
    writerId: 'writer-b',
    operation: 'update',
    payload: { text: 'resurrected without approval' },
    createdAt: TIMES.four
  });
  const conflict = mergeSyncRevision(deleted.record, staleUpdate, mergeOptions(TIMES.five));
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.conflict.kind, 'deletion-conflict');
  assert.equal(conflict.record.state, 'conflicted');
  assert.equal(conflict.record.tombstone.deletionRevisionId, 'revision-delete');

  const directUpdate = childRevision(deleted.record, { text: 'resurrected without restore' }, { revisionId: 'revision-direct-update', createdAt: TIMES.six });
  const rejected = mergeSyncRevision(deleted.record, directUpdate, mergeOptions(TIMES.seven));
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.code, 'restore-required');
  assert.equal(rejected.record.state, 'deleted');
});

test('restore must explicitly name the current tombstone and correction records supersession', () => {
  const record = recordFixture();
  const deletion = childRevision(record, null, { revisionId: 'revision-delete', operation: 'delete', createdAt: TIMES.two });
  const deleted = mergeSyncRevision(record, deletion, mergeOptions(TIMES.three));
  const invalidRestore = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-invalid-restore',
    parentRevisionId: 'revision-delete',
    baseRevisionId: 'revision-delete',
    revisionNumber: 3,
    writerId: 'writer-b',
    operation: 'restore',
    payload: { text: 'restored' },
    createdAt: TIMES.four,
    restoresTombstoneId: 'tombstone-wrong'
  });
  assert.equal(mergeSyncRevision(deleted.record, invalidRestore, mergeOptions(TIMES.five)).code, 'invalid-restore');
  const restore = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-restore',
    parentRevisionId: 'revision-delete',
    baseRevisionId: 'revision-delete',
    revisionNumber: 3,
    writerId: 'writer-b',
    operation: 'restore',
    payload: { text: 'restored' },
    createdAt: TIMES.six,
    restoresTombstoneId: deleted.record.tombstone.tombstoneId
  });
  const restored = mergeSyncRevision(deleted.record, restore, mergeOptions(TIMES.seven));
  assert.equal(restored.status, 'applied');
  assert.equal(restored.record.state, 'active');

  const correction = createSyncRevision({
    recordId: restored.record.identity.recordId,
    revisionId: 'revision-correction',
    parentRevisionId: restored.record.headRevisionId,
    baseRevisionId: restored.record.headRevisionId,
    revisionNumber: 4,
    writerId: 'writer-b',
    operation: 'correct',
    payload: { text: 'corrected' },
    createdAt: TIMES.eight,
    correctionOf: 'revision-restore',
    metadata: { correctionRationale: 'user approved factual correction' }
  });
  const corrected = mergeSyncRevision(restored.record, correction, mergeOptions(TIMES.nine));
  assert.equal(corrected.status, 'applied');
  assert.equal(corrected.record.corrections[0].supersedesRevisionId, 'revision-restore');
});

test('approved conflict resolution is explicit, deterministic, and cannot silently choose a branch', () => {
  const record = recordFixture();
  const direct = childRevision(record, { text: 'current' }, { revisionId: 'revision-current', createdAt: TIMES.two });
  const current = mergeSyncRevision(record, direct, mergeOptions(TIMES.three));
  const incoming = createSyncRevision({
    recordId: record.identity.recordId,
    revisionId: 'revision-incoming',
    parentRevisionId: record.revisions[0].revisionId,
    baseRevisionId: record.revisions[0].revisionId,
    revisionNumber: 2,
    writerId: 'writer-c',
    operation: 'update',
    payload: { text: 'incoming' },
    createdAt: TIMES.four
  });
  const conflict = mergeSyncRevision(current.record, incoming, mergeOptions(TIMES.five));
  const policy = policyReady();
  const denied = resolveSyncConflict(conflict.record, conflict.conflict.conflictId, { decision: 'accept-incoming', policy, approvalId: 'approval-test', approved: false, now: TIMES.six });
  assert.equal(denied.code, 'approval-required');
  const resolved = resolveSyncConflict(conflict.record, conflict.conflict.conflictId, { decision: 'accept-incoming', policy, approvalId: 'approval-test', approved: true, now: TIMES.seven });
  assert.equal(resolved.status, 'resolved');
  assert.equal(resolved.record.state, 'active');
  assert.equal(resolved.record.revisions.at(-1).metadata.chosenRevisionId, 'revision-incoming');
  assert.equal(resolved.record.conflicts[0].resolution.approved, true);
  assert.equal(resolved.record.revisions.at(-1).payload.text, 'incoming');
});

test('operation and migration state machines make interruption and recovery explicit', () => {
  const record = recordFixture();
  const policy = policyReady();
  const revision = childRevision(record, { text: 'operation value' }, { revisionId: 'revision-operation' });
  const operation = createSyncOperation({ recordId: record.identity.recordId, revision, approvalId: 'approval-test', preparedAt: TIMES.one });
  const applying = transitionSyncOperation(operation, { type: 'apply' }, { now: TIMES.two });
  const interrupted = transitionSyncOperation(applying, { type: 'interrupt', error: 'process stopped' }, mergeOptions(TIMES.three));
  const recoveryRequired = transitionSyncOperation(interrupted, { type: 'recover' }, mergeOptions(TIMES.four));
  const resumed = transitionSyncOperation(recoveryRequired, { type: 'resume' }, mergeOptions(TIMES.five));
  assert.equal(resumed.phase, 'prepared');
  assert.throws(() => transitionSyncOperation(operation, { type: 'commit' }, { now: TIMES.two }), SyncContractError);
  const applied = applySyncOperation(record, operation, { policy, now: TIMES.six });
  assert.equal(applied.status, 'applied');
  assert.equal(applied.operation.phase, 'committed');

  let migration = createMigrationMetadata({ now: TIMES.one });
  migration = transitionMigration(migration, { type: 'prepare' }, { now: TIMES.two });
  migration = transitionMigration(migration, { type: 'start' }, mergeOptions(TIMES.three));
  migration = transitionMigration(migration, { type: 'interrupt', error: 'reload' }, mergeOptions(TIMES.four));
  migration = transitionMigration(migration, { type: 'recover' }, mergeOptions(TIMES.five));
  migration = transitionMigration(migration, { type: 'rollback' }, mergeOptions(TIMES.six));
  assert.equal(migration.status, 'rolled-back');
  assert.throws(() => transitionMigration(migration, { type: 'complete' }, { now: TIMES.seven }), SyncContractError);
});

test('exports are deterministic, integrity checked, version checked, and key-free', () => {
  const record = recordFixture();
  const first = createSyncExport([record], { policy: policyReady(), exportId: 'export-1', exportedAt: TIMES.one });
  const second = createSyncExport([record], { policy: policyReady(), exportId: 'export-1', exportedAt: TIMES.one });
  assert.equal(deterministicSerialize(first), deterministicSerialize(second));
  const unsigned = structuredClone(first);
  delete unsigned.integrity;
  assert.equal(first.integrity.checksum, deterministicHash(unsigned));
  assert.equal(validateSyncExport(first).valid, true);
  assert.equal(JSON.stringify(first).includes('approval-test'), false);
  assert.equal(JSON.stringify(first).includes('key-test'), false);

  const tampered = structuredClone(first);
  tampered.records[0].revisions[0].payload.text = 'tampered';
  assert.equal(validateSyncExport(tampered).valid, false);
  const unsupported = structuredClone(first);
  unsupported.schemaVersion = SYNC_SCHEMA_VERSION + 1;
  assert.equal(migrateSyncExport(unsupported).ok, false);
  assert.equal(migrateSyncExport(first).status, 'completed');
});

test('negative schema fixtures reject unknown versions, cycles, key material, and malformed records', () => {
  const record = recordFixture();
  assert.equal(validateSyncRecord({ ...record, schemaVersion: 999 }).valid, false);
  assert.equal(validateSyncRecord({ ...record, identity: { ...record.identity, recordId: 'not valid spaces' } }).valid, false);
  const withSecret = structuredClone(record);
  withSecret.identity.secret = 'must-not-exist';
  assert.equal(validateSyncRecord(withSecret).valid, false);
  assert.throws(() => createSyncRevision({ recordId: record.identity.recordId, revisionId: 'revision-secret', writerId: 'writer-a', operation: 'update', payload: { apiKey: 'must-not-exist' }, createdAt: TIMES.two }), SyncContractError);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => deterministicSerialize(cyclic), SyncContractError);
  assert.throws(() => assertValid({ valid: false, errors: ['fixture failure'] }, 'fixture'), SyncContractError);
});

test('the Phase 4A module contains no transport, connector, credential, trading, wallet, or payment path', async () => {
  const source = await readFile(new URL('../src/core/sync.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(?:fetch|WebSocket|EventSource|XMLHttpRequest)\s*\(/);
  assert.doesNotMatch(source, /navigator\.credentials|localStorage|indexedDB|wallet|broker|payment/iu);
});

test('consent revocation and key invalidation immediately close authorization', () => {
  const policy = policyReady();
  const revokedConsent = updateSyncConsent(policy, { type: 'revoke' }, { now: TIMES.eight });
  assert.equal(authorizeSyncOperation(revokedConsent, { approvalId: 'approval-test', scopeId: 'local:test' }).ok, false);
  const invalidatedKey = updateSyncKeyLifecycle(policy, { type: 'invalidate' }, { now: TIMES.nine });
  assert.equal(authorizeSyncOperation(invalidatedKey, { approvalId: 'approval-test', scopeId: 'local:test' }).ok, false);
});

test('disabling sync immediately makes the same prepared operation unauthorized', () => {
  const record = recordFixture();
  const policy = policyReady();
  const disabled = disableLocalSync(policy, mergeOptions(TIMES.nine));
  const authorization = authorizeSyncOperation(disabled, { approvalId: 'approval-test', scopeId: 'local:test' });
  assert.equal(authorization.ok, false);
  const revision = childRevision(record, { text: 'must not apply' }, { revisionId: 'revision-disabled' });
  const operation = createSyncOperation({ recordId: record.identity.recordId, revision, approvalId: 'approval-test' });
  const result = applySyncOperation(record, operation, { policy: disabled, now: TIMES.nine });
  assert.equal(result.code, 'unauthorized-sync-operation');
});
