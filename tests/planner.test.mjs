import test from 'node:test';
import assert from 'node:assert/strict';
import { approvePlan, createPlan, editPlan, planProgress, recoverPlan, requestPlanApproval, updatePlanStep, validatePlan } from '../src/core/planner.js';

test('planner creates an inspectable multi-step plan with dependencies and criteria', () => {
  const plan = createPlan({ objective: 'Plan a weekly review without sending anything externally' });
  assert.equal(plan.status, 'draft');
  assert.equal(plan.steps.length, 4);
  assert.equal(plan.steps[1].dependencies[0], plan.steps[0].id);
  assert.ok(plan.completionCriteria.length >= 2);
  assert.equal(validatePlan(plan).valid, true);
});

test('planner supports editing and step progress', () => {
  const original = createPlan({ objective: 'Plan a local document review' });
  const edited = editPlan(original, { requirements: ['Keep the original file unchanged'] });
  assert.equal(edited.validation.valid, true);
  assert.match(edited.plan.requirements[0], /original file/);
  const progressed = updatePlanStep(edited.plan, edited.plan.steps[0].id, { status: 'completed', result: 'Inputs clarified' });
  assert.equal(progressed.plan.steps[0].status, 'completed');
  assert.equal(planProgress(progressed.plan).completed, 1);
});

test('planner records failure recovery rather than hiding a failed step', () => {
  const plan = createPlan({ objective: 'Plan a local analysis' });
  const failed = recoverPlan(plan, plan.steps[1].id, 'The input file was unavailable');
  assert.equal(failed.ok, true);
  assert.equal(failed.plan.status, 'needs-recovery');
  assert.equal(failed.plan.steps[1].status, 'pending');
  assert.match(failed.plan.steps[1].failure.message, /unavailable/);
});

test('plan approval tokens reject mismatches and accept the issued token', () => {
  const requested = requestPlanApproval(createPlan({ objective: 'Plan a reversible local action' }));
  assert.equal(requested.status, 'awaiting-approval');
  const rejected = approvePlan(requested, 'wrong-token');
  assert.equal(rejected.ok, false);
  const approved = approvePlan(requested, requested.approval.token, { by: 'test-user' });
  assert.equal(approved.ok, true);
  assert.equal(approved.plan.status, 'approved');
  assert.equal(approved.plan.approval.grantedBy, 'test-user');
});
