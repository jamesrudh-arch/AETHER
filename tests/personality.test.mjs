import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConversationContext, chooseResponseMode, continuitySignals, shapeResponse } from '../src/core/personality.js';
import { analyzeContext } from '../src/core/intelligence.js';

test('conversation context keeps recent turns and topic signals', () => {
  const messages = [
    { role: 'user', content: 'I am exploring memory', id: 'one' },
    { role: 'assistant', content: 'We can inspect it', id: 'two' },
    { role: 'user', content: 'Show me the current topic', id: 'three' }
  ];
  assert.equal(buildConversationContext(messages, 2).length, 2);
  const signals = continuitySignals(messages, 'memory');
  assert.equal(signals.currentTopic, 'memory');
  assert.equal(signals.userTurnCount, 2);
});

test('response mode adapts to uncertainty, conflict and depth without changing facts', () => {
  const uncertain = analyzeContext({ userText: 'I think the meeting may move.' });
  assert.equal(chooseResponseMode({ input: 'I think the meeting may move.', analysis: uncertain }), 'cautious');
  const conflict = analyzeContext({ userText: 'My focus window is evening.', memories: [{ id: 'm', content: 'My focus window is morning', type: 'semantic', source: 'user-approved form', confidence: 1, status: 'active' }] });
  assert.equal(chooseResponseMode({ input: 'My focus window is evening.', analysis: conflict }), 'clarifying');
  assert.equal(chooseResponseMode({ input: 'Explain the alternatives in detail.', analysis: { claims: [], contradictions: [] } }), 'explanatory');
});

test('shaping adds uncertainty labels only when the evaluator requests them', () => {
  const cautious = shapeResponse('The meeting is tomorrow.', { mode: 'cautious', analysis: { selfCritique: { warnings: ['unsupported'] } } });
  assert.match(cautious, /Uncertainty note/);
  assert.equal(shapeResponse('Ready.', { mode: 'concise', analysis: {} }), 'Ready.');
});
