import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeContext, detectContradictions, evaluateResponse, extractClaims, selfCritique } from '../src/core/intelligence.js';

const memory = {
  id: 'mem-focus',
  content: 'My focus window is morning',
  type: 'procedural',
  source: 'user-approved form',
  confidence: 1,
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z'
};

test('intelligence classifies facts, assumptions, questions and unknowns', () => {
  const claims = extractClaims('I think the launch may slip. What is the cause? I do not know the owner.');
  assert.deepEqual(claims.map((claim) => claim.type), ['assumption', 'question', 'unknown']);
  assert.equal(claims[0].evidenceStatus, 'assumption');
});

test('intelligence detects structured contradictions without inventing one', () => {
  const claims = extractClaims('My focus window is morning. My focus window is evening.');
  const conflicts = detectContradictions(claims);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].status, 'unresolved');
  assert.match(conflicts[0].explanation, /focus window/);
  assert.equal(detectContradictions(extractClaims('The sky is blue. I like concise notes.')).length, 0);
});

test('context analysis links a relevant memory as evidence and flags conflict', () => {
  const analysis = analyzeContext({ userText: 'My focus window is evening.', memories: [memory] });
  assert.equal(analysis.evidence[0].id, 'memory:mem-focus');
  assert.equal(analysis.contradictions.length, 1);
  assert.equal(analysis.evaluations[0].verdict, 'supported-by-record');
  assert.ok(analysis.uncertainty.length >= 0);
});

test('self-evaluation distinguishes grounded output from unsupported output', () => {
  const grounded = evaluateResponse({
    request: 'What is my focus window?',
    response: 'Your focus window is morning.',
    analysis: analyzeContext({ userText: 'What is my focus window?', memories: [memory] })
  });
  assert.notEqual(grounded.selfCritique.verdict, 'needs-clarification');
  assert.ok(grounded.selfCritique.confidence > 0.4);

  const critique = selfCritique({ request: 'What is my focus window?', response: 'The answer is definitely Tuesday.' });
  assert.equal(critique.verdict, 'needs-review');
  assert.ok(critique.warnings.length > 0);
});
