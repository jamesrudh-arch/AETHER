import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_STATUSES, check, loadCanonicalRequirements } from '../scripts/aether-continuity.mjs';

test('continuity projection preserves the canonical requirement count and normalizes statuses', async () => {
  const requirements = await loadCanonicalRequirements();
  assert.equal(requirements.requirement_count, 408);
  assert.ok(requirements.requirements.length > 0);
  assert.ok(requirements.requirements.every((requirement) => ALLOWED_STATUSES.includes(requirement.status)));
  assert.ok(requirements.requirements.some((requirement) => requirement.source_status === 'AUTOMATED TESTED' && requirement.status === 'PASS'));
  assert.ok(requirements.requirements.some((requirement) => requirement.source_status === 'NOT TESTED' && requirement.status === 'UNVERIFIED'));
});

test('continuity check validates the persisted projection without treating external blockers as passes', async () => {
  const result = await check();
  assert.equal(result.ok, true);
  assert.equal(result.requirementCount, 408);
  assert.equal(result.completion.fail, 0);
  assert.ok(result.completion.blocked > 0);
  assert.ok(result.completion.unverified > 0);
});
