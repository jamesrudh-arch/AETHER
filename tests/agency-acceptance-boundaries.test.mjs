import test from 'node:test';
import assert from 'node:assert/strict';
import { AgencyEngine, actionRequiresApproval } from '../src/core/agency.js';

function tool(id, risk = 'read-only', execute = async () => ({ ok: true }), extra = {}) {
  return { id, name: id, risk, execute, ...extra };
}

test('agency exposes a validated modular tool registry instead of prompt-coupled dispatch', () => {
  const agency = new AgencyEngine();
  const registered = agency.registerTool(tool('registry.acceptance'));
  assert.equal(registered.id, 'registry.acceptance');
  assert.equal(agency.getTool('registry.acceptance').id, 'registry.acceptance');
  assert.equal(agency.propose('unregistered-tool').ok, false);
});

test('agency validates untrusted tool output and rejects undeclared side effects', async () => {
  const invalidOutput = new AgencyEngine({ tools: [tool('invalid-output', 'read-only', async () => ({ value: 'not-valid' }), { outputSchema: { type: 'object', required: ['ok'] } })] });
  const invalidProposal = invalidOutput.propose('invalid-output');
  const invalidResult = await invalidOutput.execute(invalidProposal.action.id);
  assert.equal(invalidResult.ok, false);
  assert.equal(invalidResult.action.failureCategory, 'validation');

  const undeclaredEffect = new AgencyEngine({ tools: [tool('undeclared-effect', 'read-only', async () => ({ ok: true, externalSideEffect: true }))] });
  const effectProposal = undeclaredEffect.propose('undeclared-effect');
  const effectResult = await undeclaredEffect.execute(effectProposal.action.id);
  assert.equal(effectResult.ok, false);
  assert.equal(effectResult.action.failureCategory, 'security');
});

test('agency assigns and propagates stable idempotency keys', async () => {
  let receivedKey;
  const agency = new AgencyEngine({ tools: [tool('idempotent-acceptance', 'read-only', async (_input, context) => { receivedKey = context.idempotencyKey; return { ok: true }; })] });
  const first = agency.propose('idempotent-acceptance', { value: 1 }, { idempotencyKey: 'acceptance-operation' });
  const duplicate = agency.propose('idempotent-acceptance', { value: 2 }, { idempotencyKey: 'acceptance-operation' });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.action.id, first.action.id);
  const result = await agency.execute(first.action.id);
  assert.equal(result.ok, true);
  assert.equal(receivedKey, 'acceptance-operation');
});

test('agency requires exact human approval for consequential actions', async () => {
  assert.equal(actionRequiresApproval('consequential'), true);
  assert.equal(actionRequiresApproval('irreversible'), true);
  const agency = new AgencyEngine({ tools: [tool('approval-acceptance', 'consequential')] });
  const proposal = agency.propose('approval-acceptance');
  assert.equal(proposal.action.status, 'awaiting-approval');
  assert.equal((await agency.execute(proposal.action.id)).error, 'approval required');
  assert.equal(agency.approve(proposal.action.id, 'wrong-token').ok, false);
  assert.equal(agency.approve(proposal.action.id, proposal.action.approval.token).ok, true);
  assert.equal((await agency.execute(proposal.action.id)).ok, true);
});

test('declared external side effects force approval even for a read-only risk label', () => {
  const agency = new AgencyEngine();
  const proposal = agency.propose('external-boundary', {}, {});
  assert.equal(proposal.ok, false);
  const registered = agency.registerTool(tool('external-boundary', 'read-only', async () => ({ ok: true }), { sideEffects: ['external-state'] }));
  assert.equal(registered.externalSideEffect, true);
  const gated = agency.propose('external-boundary');
  assert.equal(gated.action.requiresApproval, true);
  assert.equal(gated.action.status, 'awaiting-approval');
});
