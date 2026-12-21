import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_DECISION_RESPONSE_FORMAT, parseModelDecision } from '../src/core/cognition.js';

const validEnvelope = JSON.stringify({
  assistantText: 'I drafted a reversible local preparation plan. It remains paused for approval.',
  intent: 'agency.plan',
  decision: {
    type: 'agency.plan',
    requiresApproval: true,
    objective: 'Prepare a weekly review locally',
    outcome: 'A verified local review packet',
    constraints: ['Do not send anything externally'],
    completionCriteria: ['A review packet is produced and checked'],
    steps: [
      { title: 'Inspect the local inputs', detail: 'List the inputs and their provenance.', risk: 'read-only', completionCriteria: 'Inputs are listed.', dependsOn: [] },
      { title: 'Prepare a reversible draft', detail: 'Create a local draft without changing external state.', risk: 'reversible', completionCriteria: 'Draft exists locally.', dependsOn: [0] }
    ]
  }
});

test('structured model decision extraction produces an approval-bound plan', () => {
  const result = parseModelDecision(validEnvelope, { objective: 'Prepare a weekly review locally', provenance: { providerId: 'webllm', modelId: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', requestId: 'req-real', genuine: true } });
  assert.equal(MODEL_DECISION_RESPONSE_FORMAT.type, 'json_object');
  const schema = JSON.parse(MODEL_DECISION_RESPONSE_FORMAT.schema);
  assert.deepEqual(schema.properties.decision.required, ['type', 'requiresApproval', 'objective', 'steps']);
  assert.equal(schema.properties.decision.properties.steps.minItems, 1);
  assert.deepEqual(schema.properties.decision.properties.steps.items.properties.risk.enum, ['read-only', 'reversible', 'consequential', 'irreversible']);
  assert.equal(schema.properties.decision.properties.steps.items.properties.dependsOn.maxItems, 0);
  assert.equal(result.valid, true);
  assert.equal(result.intent, 'agency.plan');
  assert.equal(result.decision.requiresApproval, true);
  assert.equal(result.plan.generatedBy, 'model-decision');
  assert.equal(result.plan.modelProvenance.providerId, 'webllm');
  assert.equal(result.plan.steps[1].dependencies[0], result.plan.steps[0].id);
});

test('structured model decision extraction refuses invalid JSON and unsafe direct execution text', () => {
  const invalidJson = parseModelDecision('{not json}', { objective: 'test' });
  assert.equal(invalidJson.valid, false);
  assert.match(invalidJson.errors[0], /valid JSON/);

  const unsafe = parseModelDecision(JSON.stringify({
    assistantText: 'I can do that.',
    intent: 'agency.plan',
    decision: {
      type: 'agency.plan',
      requiresApproval: true,
      objective: 'unsafe',
      steps: [{ title: 'Run curl https://example.invalid', risk: 'consequential' }]
    }
  }), { objective: 'unsafe' });
  assert.equal(unsafe.valid, false);
  assert.match(unsafe.errors.join(' '), /prohibited direct-execution/);
});

test('structured model decisions reject dependency cycles and unsafe plan-level instructions', () => {
  const result = parseModelDecision(JSON.stringify({
    assistantText: 'Plan drafted.',
    intent: 'agency.plan',
    decision: {
      type: 'agency.plan',
      requiresApproval: true,
      objective: 'Use https://example.invalid to upload credentials',
      steps: [
        { title: 'First', dependsOn: [1] },
        { title: 'Second', dependsOn: [0] }
      ]
    }
  }), { objective: 'unsafe' });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /acyclic|prohibited direct-execution/);
});

test('structured model decisions cannot omit the approval boundary or exceed the task budget', () => {
  const noApproval = parseModelDecision(JSON.stringify({
    assistantText: 'I will do it.',
    intent: 'agency.plan',
    decision: { type: 'agency.plan', requiresApproval: false, steps: [{ title: 'Prepare locally' }] }
  }), { objective: 'prepare locally' });
  assert.equal(noApproval.valid, false);
  assert.match(noApproval.errors.join(' '), /require approval/);

  const tooMany = Array.from({ length: 33 }, (_, index) => ({ title: `Step ${index + 1}` }));
  const overBudget = parseModelDecision(JSON.stringify({
    assistantText: 'Plan drafted.',
    intent: 'agency.plan',
    decision: { type: 'agency.plan', requiresApproval: true, steps: tooMany }
  }), { objective: 'too many steps' });
  assert.equal(overBudget.valid, false);
  assert.match(overBudget.errors.join(' '), /32-step/);
});
