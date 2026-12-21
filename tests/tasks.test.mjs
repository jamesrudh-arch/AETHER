import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlan } from '../src/core/planner.js';
import { executePlanLocally } from '../src/core/tasks.js';

function plan() {
  return createPlan({
    objective: 'prepare a local release checklist',
    requirements: ['record the observed test result'],
    context: { source: 'test' }
  });
}

test('local task runner executes bounded preparation steps and verifies the result', async () => {
  const phases = [];
  const result = await executePlanLocally(plan(), {
    taskId: 'task-test',
    context: { branch: 'test' },
    onStep: (progress) => phases.push(progress.phase)
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'completed');
  assert.equal(result.executionMode, 'local-plan-runner');
  assert.equal(result.externalSideEffect, false);
  assert.equal(result.outputs.length, 4);
  assert.equal(result.verification.status, 'verified');
  assert.ok(phases.includes('started'));
  assert.ok(phases.includes('completed'));
  assert.ok(phases.includes('verifying'));
  assert.ok(result.outputs.every((output) => output.result.externalSideEffect === false));
});

test('local task runner stops at a cancelled step without reporting completion', async () => {
  const controller = new AbortController();
  const result = await executePlanLocally(plan(), {
    signal: controller.signal,
    yieldBetweenSteps: false,
    stepExecutor: async (step) => {
      if (step.order === 1) controller.abort();
      return { externalSideEffect: false, step: step.order };
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.cancelled, true);
  assert.equal(result.outputs.length, 0);
});

test('local task runner exposes a bounded cancellation window between active steps', async () => {
  const controller = new AbortController();
  const phases = [];
  const result = await executePlanLocally(plan(), {
    signal: controller.signal,
    yieldBetweenSteps: 20,
    onStep: (progress) => {
      phases.push(progress.phase);
      if (progress.phase === 'completed' && progress.step?.order === 1) controller.abort();
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.cancelled, true);
  assert.equal(result.outputs.length, 1);
  assert.equal(phases.includes('completed'), true);
  assert.equal(phases.includes('verifying'), false);
});

test('local task runner records a recoverable failure and never hides it', async () => {
  const result = await executePlanLocally(plan(), {
    yieldBetweenSteps: false,
    stepExecutor: async (step) => {
      if (step.order === 2) throw new Error('input inspection failed');
      return { externalSideEffect: false };
    }
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'needs-recovery');
  assert.match(result.error, /input inspection failed/);
  assert.equal(result.failureCategory, 'internal');
  assert.equal(result.outputs.length, 1);
  assert.equal(result.nextStepId !== null, true);
});

test('local task runner rejects side effects and enforces its step budget', async () => {
  const sideEffect = await executePlanLocally(plan(), {
    yieldBetweenSteps: false,
    stepExecutor: async () => ({ externalSideEffect: true })
  });
  assert.equal(sideEffect.ok, false);
  assert.equal(sideEffect.status, 'needs-recovery');
  assert.equal(sideEffect.failureCategory, 'security');
  assert.equal(sideEffect.outputs.length, 0);

  const basePlan = plan();
  const oversizedPlan = { ...basePlan, steps: [...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps, ...basePlan.steps] };
  const bounded = await executePlanLocally(oversizedPlan);
  assert.equal(bounded.ok, false);
  assert.equal(bounded.failureCategory, 'resource');
  assert.match(bounded.error, /step safety budget/);
});
