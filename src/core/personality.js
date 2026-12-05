import { tokenize } from './intelligence.js';

export const RESPONSE_MODES = Object.freeze(['concise', 'explanatory', 'clarifying', 'cautious', 'supportive']);

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function buildConversationContext(messages = [], limit = 8) {
  return messages.slice(-limit).map((message) => ({
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
    source: message.source
  }));
}

export function chooseResponseMode({ input = '', analysis = {}, identity = {} } = {}) {
  const value = clean(input).toLowerCase();
  if (analysis.contradictions?.length) return 'clarifying';
  if (analysis.claims?.some((claim) => claim.type === 'unknown' || claim.type === 'assumption' || claim.type === 'prediction')) return 'cautious';
  if (/^(hello|hi|hey|thanks|thank you)\b/.test(value)) return 'concise';
  if (value.length > 180 || /\b(explain|compare|deep|detailed|why|how)\b/.test(value)) return 'explanatory';
  if (String(identity.personality || '').toLowerCase().includes('warm')) return 'supportive';
  return 'concise';
}

export function continuitySignals(messages = [], currentTopic = '', input = '') {
  const recent = buildConversationContext(messages, 6);
  const userTurns = recent.filter((message) => message.role === 'user');
  const recentTokens = [...new Set(tokenize(userTurns.map((message) => message.content).join(' ')))].slice(-12);
  const previousUser = userTurns.at(-1)?.content || '';
  const inputTokens = new Set(tokenize(input));
  const previousTokens = new Set(tokenize(previousUser));
  const sharedTokens = [...inputTokens].filter((token) => previousTokens.has(token));
  const followUp = Boolean(previousUser && /^(and|also|what about|how about|why|then|that|it|they|those|so)\b/i.test(String(input).trim())) || Boolean(previousUser && sharedTokens.length >= 1 && String(input).trim().length < 90);
  const topicShift = Boolean(previousUser && !followUp && inputTokens.size >= 2 && sharedTokens.length === 0);
  return {
    currentTopic: currentTopic || recentTokens.slice(0, 4).join(' ') || 'new conversation',
    previousTopic: [...new Set(tokenize(previousUser))].slice(0, 4).join(' ') || currentTopic || 'the previous turn',
    previousUserTurn: previousUser || null,
    recentTurnCount: recent.length,
    userTurnCount: userTurns.length,
    recentKeywords: recentTokens,
    followUp,
    topicShift,
    topicOverlap: previousTokens.size ? sharedTokens.length / previousTokens.size : 0
  };
}

export function shapeResponse(text, { mode = 'concise', analysis = {}, identity = {} } = {}) {
  const base = clean(text);
  if (!base) return 'I do not have a response yet.';
  if (mode === 'clarifying' && analysis.contradictions?.length) {
    return `${base}\n\nI found ${analysis.contradictions.length} conflicting record${analysis.contradictions.length === 1 ? '' : 's'} in context. I will not choose between them silently; clarify which value is current.`;
  }
  if (mode === 'cautious' && analysis.selfCritique?.warnings?.length && !/uncertain|evidence|not verified|cannot/i.test(base)) {
    return `${base}\n\nUncertainty note: this needs confirmation before it should be treated as a fact.`;
  }
  if (mode === 'explanatory' && !/[.!?]\s/.test(base) && base.length < 140) {
    return `${base} I can expand the reasoning, evidence and alternatives if you want a deeper pass.`;
  }
  if (mode === 'supportive' && !/\b(can|ready|help|next)\b/i.test(base)) {
    return `${base} I can help with the next concrete step.`;
  }
  return base;
}

export function personalitySummary(identity = {}) {
  return {
    name: clean(identity.name || 'AETHER'),
    style: clean(identity.personality || 'calm, precise, curious'),
    configured: Boolean(identity.personality)
  };
}
