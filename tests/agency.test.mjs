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
  const result = await agency.execute(search.action.id);
  assert.deepEqual(result.result.records, ['local']);
});
