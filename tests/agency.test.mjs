import test from 'node:test';
import assert from 'node:assert/strict';
import { AgencyEngine, actionRequiresApproval, createLocalAgencyTools } from '../src/core/agency.js';

function tool(id, risk, fn = async (input) => ({ ok: true, input })) {
  return { id, name: id, risk, execute: fn, preview: (input) => ({ input }) };
}

test('agency classifies read-only and consequential actions', () => {
  assert.equal(actionRequiresApproval('read-only'), false);
  assert.equal(actionRequiresApproval('reversible'), false);
  assert.equal(actionRequiresApproval('consequential'), true);
  assert.equal(actionRequiresApproval('irreversible'), true);
});

test('tool contracts are recorded and external side effects force approval', () => {
  const agency = new AgencyEngine({ tools: [{ ...tool('contract.test', 'read-only'), purpose: 'Test a declared contract', requiredPermissions: ['test.read'], sideEffects: ['external-state'], timeoutMs: 2_000, verification: 'test result' }] });
  const proposal = agency.propose('contract.test');
  assert.equal(proposal.action.status, 'awaiting-approval');
  assert.equal(proposal.action.requiresApproval, true);
  assert.equal(proposal.action.toolContract.timeoutMs, 2_000);
  assert.deepEqual(proposal.action.toolContract.requiredPermissions, ['test.read']);
  assert.equal(proposal.action.externalSideEffect, true);
});

test('agency refuses execution when a declared permission is missing', async () => {
  let invoked = false;
  const agency = new AgencyEngine({ tools: [{ ...tool('permission.test', 'read-only', async () => { invoked = true; return { ok: true }; }), requiredPermissions: ['files.read'] }] });
  const proposal = agency.propose('permission.test');
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.failureCategory, 'permission');
  assert.equal(result.action.status, 'failed');
  assert.match(result.error, /files.read/);
  assert.equal(invoked, false);
});

test('agency rejects a successful tool result that violates its output schema', async () => {
  const agency = new AgencyEngine({ tools: [{ ...tool('output-schema.test', 'read-only', async () => ({ value: 'wrong' })), outputSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } } }] });
  const proposal = agency.propose('output-schema.test');
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.action.status, 'failed');
  assert.equal(result.action.failureCategory, 'validation');
  assert.match(result.error, /result.ok is required/);
});

test('agency carries a stable idempotency key and deduplicates repeated proposals', async () => {
  const agency = new AgencyEngine({ tools: [tool('idempotency.test', 'consequential')] });
  const first = agency.propose('idempotency.test', { value: 1 }, { idempotencyKey: 'same-operation' });
  const second = agency.propose('idempotency.test', { value: 2 }, { idempotencyKey: 'same-operation' });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.action.id, first.action.id);
  let received;
  const executing = new AgencyEngine({ tools: [{ ...tool('idempotency-context.test', 'read-only', async (_input, context) => { received = context.idempotencyKey; return { ok: true }; }) }] });
  const proposal = executing.propose('idempotency-context.test');
  await executing.execute(proposal.action.id);
  assert.equal(received, proposal.action.idempotencyKey);
});

test('agency prevents duplicate execution of an active action', async () => {
  let release;
  const agency = new AgencyEngine({ tools: [tool('duplicate.test', 'read-only', async () => new Promise((resolve) => { release = () => resolve({ ok: true }); }))] });
  const proposal = agency.propose('duplicate.test');
  const first = agency.execute(proposal.action.id);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const duplicate = await agency.execute(proposal.action.id);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.duplicate, true);
  release();
  assert.equal((await first).ok, true);
});

test('agency validates declared input schemas before invoking a tool', async () => {
  let invoked = false;
  const agency = new AgencyEngine({ tools: [{ ...tool('schema.test', 'read-only', async () => { invoked = true; return { ok: true }; }), inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } }, outputSchema: { type: 'object' } }] });
  const proposal = agency.propose('schema.test');
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.action.status, 'failed');
  assert.equal(result.action.failureCategory, 'validation');
  assert.equal(invoked, false);
});

test('granted approval satisfies the explicit approved-plan permission without granting unrelated permissions', async () => {
  const agency = new AgencyEngine({ tools: [{ ...tool('approved-plan.test', 'consequential'), requiredPermissions: ['user.approved-plan'] }] });
  const proposal = agency.propose('approved-plan.test');
  const approved = agency.approve(proposal.action.id, proposal.action.approval.token);
  const result = await agency.execute(proposal.action.id);
  assert.equal(approved.ok, true);
  assert.equal(result.ok, true);
});

test('agency times out a tool and keeps the timeout failure visible', async () => {
  const agency = new AgencyEngine({ tools: [{ ...tool('timeout.test', 'read-only', async () => new Promise(() => {})), timeoutMs: 1_000 }] });
  const proposal = agency.propose('timeout.test');
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.timeout, true);
  assert.equal(result.action.status, 'failed');
  assert.equal(result.action.failureCategory, 'timeout');
  assert.match(result.error, /timed out/);
});

test('agency executes a read-only tool and keeps an audit trail', async () => {
  const agency = new AgencyEngine({ tools: [tool('read.test', 'read-only')] });
  const proposal = agency.propose('read.test', { query: 'hello' });
  assert.equal(proposal.ok, true);
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, true);
  assert.equal(result.action.status, 'completed');
  assert.ok(result.action.audit.some((entry) => entry.event === 'started'));
});

test('agency blocks consequential execution until exact approval token is supplied', async () => {
  const agency = new AgencyEngine({ tools: [tool('send.test', 'consequential')] });
  const proposal = agency.propose('send.test', { message: 'hello' });
  assert.equal(proposal.action.status, 'awaiting-approval');
  assert.equal((await agency.execute(proposal.action.id)).error, 'approval required');
  assert.equal(agency.approve(proposal.action.id, 'wrong').ok, false);
  assert.equal(agency.approve(proposal.action.id, proposal.action.approval.token).ok, true);
  assert.equal((await agency.execute(proposal.action.id)).ok, true);
});

test('agency records cancellation before a tool starts', async () => {
  const agency = new AgencyEngine({ tools: [tool('pre-cancel.test', 'read-only')] });
  const proposal = agency.propose('pre-cancel.test');
  const controller = new AbortController();
  controller.abort();
  const result = await agency.execute(proposal.action.id, { signal: controller.signal });
  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(result.action.status, 'cancelled');
  assert.equal(agency.getAction(proposal.action.id).status, 'cancelled');
});

test('a structured unsuccessful tool result becomes a failed action', async () => {
  const agency = new AgencyEngine({ tools: [tool('verify.test', 'read-only', async () => ({ ok: false, error: 'verification failed', details: { checked: 2 } }))] });
  const proposal = agency.propose('verify.test');
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.action.status, 'failed');
  assert.equal(result.result.details.checked, 2);
});

test('a structured cancellation remains cancelled for recovery instead of becoming a failure', async () => {
  const agency = new AgencyEngine({ tools: [tool('cancel.test', 'consequential', async () => ({ ok: false, cancelled: true, error: 'stopped by user' }))] });
  const proposal = agency.propose('cancel.test');
  agency.approve(proposal.action.id, proposal.action.approval.token);
  const result = await agency.execute(proposal.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(result.action.status, 'cancelled');
});

test('an approved failed action can be reopened for bounded recovery', async () => {
  const agency = new AgencyEngine({ tools: [tool('recover.test', 'consequential', async () => { throw new Error('transient'); })] });
  const proposal = agency.propose('recover.test');
  agency.approve(proposal.action.id, proposal.action.approval.token);
  const failed = await agency.execute(proposal.action.id);
  assert.equal(failed.action.status, 'failed');
  const reopened = agency.reopen(proposal.action.id);
  assert.equal(reopened.ok, true);
  assert.equal(reopened.action.status, 'approved');
  assert.equal(reopened.action.audit.at(-1).recovery, true);
});

test('started actions reconcile to a recoverable failure after a runtime restart', () => {
  const agency = new AgencyEngine({ tools: [tool('restart.test', 'consequential')] });
  const proposal = agency.propose('restart.test');
  agency.approve(proposal.action.id, proposal.action.approval.token);
  agency.actions.set(proposal.action.id, { ...proposal.action, status: 'started' });
  const result = agency.reconcileStarted(proposal.action.id, 'runtime restarted');
  assert.equal(result.ok, true);
  assert.equal(result.action.status, 'failed');
  assert.equal(result.action.error, 'runtime restarted');
  assert.equal(result.action.audit.at(-1).recovery, true);
});

test('rejected actions and tool failures cannot be presented as completed', async () => {
  const agency = new AgencyEngine({ tools: [tool('danger.test', 'irreversible'), tool('fail.test', 'read-only', async () => { throw new Error('tool failed'); })] });
  const rejected = agency.propose('danger.test');
  assert.equal(agency.reject(rejected.action.id).action.status, 'rejected');
  assert.equal((await agency.execute(rejected.action.id)).ok, false);
  const failed = agency.propose('fail.test');
  const result = await agency.execute(failed.action.id);
  assert.equal(result.ok, false);
  assert.equal(result.action.status, 'failed');
  assert.match(result.error, /tool failed/);
});

test('local agency tools remain inside the store boundary', async () => {
  const store = { searchMemories: () => ({ records: ['local'] }), exportSnapshot: () => ({ local: true }) };
  const agency = new AgencyEngine({ tools: createLocalAgencyTools({ store }) });
  const search = agency.propose('memory.search', { query: 'local' });
  const result = await agency.execute(search.action.id, { permissions: ['memory.read'] });
  assert.deepEqual(result.result.records, ['local']);
});
