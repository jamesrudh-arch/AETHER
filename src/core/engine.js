import { analyzeContext, evaluateResponse, tokenize } from './intelligence.js';
import { searchMemories } from './memory.js';
import { createPlan } from './planner.js';
import { buildConversationContext, chooseResponseMode, continuitySignals, shapeResponse } from './personality.js';

const STOP_WORDS = new Set('a an and are as at be but by can could did do for from how i if in is it me my of on or please tell that the their there this to was we what when where which with you your'.split(' '));

function clamp(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function cleanMemoryText(value) {
  return String(value).replace(/^(that|to)\s+/i, '').replace(/[.!?]+$/, '').trim();
}

function includesAny(value, list) {
  const lower = value.toLowerCase();
  return list.some((item) => lower.includes(item));
}

export function retrieveMemories(memories, query, limit = 4) {
  return searchMemories(memories, query, { limit }).records;
}

export function detectIntent(input) {
  const value = String(input).trim();
  const lower = value.toLowerCase();
  if (/^(remember|save|store)\b/i.test(value) || lower.includes('remember that')) return 'memory.write';
  if (includesAny(lower, ['what do you remember', 'show my memories', 'list memories', 'what have you saved'])) return 'memory.read';
  const explicitMemoryDeletion = /\b(?:memory|memories|fact|preference|note|record)\b/.test(lower)
    || /^(?:forget|delete|remove)\s+(?:that|this|it)\b/.test(lower);
  if (/\b(forget|delete|remove)\b/.test(lower) && explicitMemoryDeletion) return 'memory.delete';
  if (/\b(plan|help me do|steps for|break down)\b/.test(lower)) return 'agency.plan';
  if (includesAny(lower, ['status', 'what can you do', 'capabilities', 'diagnostic'])) return 'system.status';
  if (/^(hello|hi|hey)\b/i.test(value) || includesAny(lower, ['good morning', 'good evening'])) return 'social.greeting';
  if (includesAny(lower, ['thank', 'thanks'])) return 'social.thanks';
  return 'conversation.general';
}

export function reviewExternalResponse({ input = '', text = '', baseResult = {}, state = {} } = {}) {
  const analysis = evaluateResponse({ request: input, response: text, analysis: baseResult.analysis });
  const shapedText = shapeResponse(text, { mode: baseResult.responseMode || 'concise', analysis, identity: state.identity || {} });
  return {
    ...baseResult,
    text: shapedText,
    source: 'model-provider',
    confidence: clamp((baseResult.confidence ?? 0.5) * 0.4 + analysis.selfCritique.confidence * 0.6),
    analysis
  };
}

export class LocalDialogueEngine {
  constructor({ getState }) {
    this.getState = getState;
  }

  respond(input) {
    const state = this.getState();
    const value = String(input).trim();
    const intent = detectIntent(value);
    const memorySearch = searchMemories(state.memories, value, { limit: 4, currentSessionId: state.session.id, projectId: state.identity.projectId || '' });
    const memories = memorySearch.records;
    const conversation = buildConversationContext(state.messages, 8);
    const conversationEvidence = conversation.filter((message) => message.role === 'user').map((message) => ({ id: `message:${message.id}`, kind: 'conversation', content: message.content, source: message.source || 'conversation', confidence: 0.55, reliability: 0.55 }));
    const contextAnalysis = analyzeContext({ userText: value, memories, evidence: conversationEvidence, context: `session:${state.session.id}` });
    const responseMode = chooseResponseMode({ input: value, analysis: contextAnalysis, identity: state.identity });
    const priorMessages = state.messages.at(-1)?.role === 'user' && state.messages.at(-1)?.content === value ? state.messages.slice(0, -1) : state.messages;
    const continuity = continuitySignals(priorMessages, state.session.currentTopic, value);
    const name = state.identity.name || 'AETHER';
    const userName = state.identity.userName || 'there';
    const finish = (result) => {
      const analysis = evaluateResponse({ request: value, response: result.text, analysis: contextAnalysis });
      const shapedText = shapeResponse(result.text, { mode: responseMode, analysis, identity: state.identity });
      const responseConfidence = clamp((result.confidence ?? 0.5) * 0.7 + analysis.selfCritique.confidence * 0.3);
      return { ...result, text: shapedText, responseMode, continuity, memoryMatches: result.memoryMatches || memorySearch.matches, conversation, confidence: responseConfidence, analysis };
    };

    if (intent === 'memory.write') {
      const content = cleanMemoryText(value.replace(/^(remember|save|store)\s*/i, ''));
      if (!content) return finish({ intent, text: 'Tell me the fact or preference you want me to save. I will label it as user-approved and keep it editable.', confidence: 0.95 });
      return finish({
        intent,
        memory: { content, type: 'semantic', source: 'user-approved command', evidenceClass: 'user-approved-fact', confidence: 1, context: `Saved from the conversation: “${value}”` },
        text: `I saved “${content}” as a user-approved semantic memory. You can edit or delete it from Memory at any time.`,
        confidence: 0.98
      });
    }

    if (intent === 'memory.read') {
      const activeMemories = state.memories.filter((memory) => memory.status === 'active');
      if (!activeMemories.length) return finish({ intent, text: 'Your memory store is empty. Say “remember that …” when you want to save something explicitly.', confidence: 0.98 });
      const lines = activeMemories.slice(0, 5).map((memory) => `• ${memory.content} (${memory.type})`);
      return finish({ intent, text: `I have ${activeMemories.length} active ${activeMemories.length === 1 ? 'memory' : 'memories'} in the local store:\n${lines.join('\n')}`, memories: activeMemories.slice(0, 5), confidence: 0.98 });
    }

    if (intent === 'memory.delete') {
      const candidate = retrieveMemories(state.memories, value.replace(/\b(forget|delete|remove|memory|that|it)\b/gi, ''), 1)[0];
      if (!candidate) return finish({ intent, text: 'I could not identify a matching memory. Open Memory to choose an item directly, or say “forget [distinct words from the memory]”.', confidence: 0.9 });
      return finish({ intent, deleteMemoryId: candidate.id, text: `I found “${candidate.content}”. I can remove it from the local store now because you explicitly asked me to forget it.`, confidence: 0.97 });
    }

    if (intent === 'agency.plan') {
      const plan = createPlan({ objective: value, context: { sessionId: state.session.id, currentTopic: state.session.currentTopic } });
      const stepText = plan.steps.map((step) => `${step.order}. ${step.title}`).join('\n');
      return finish({ intent, plan, text: `I drafted an inspectable plan for “${plan.outcome}”. It is paused for approval because planning is not the same as permission to act:\n${stepText}\n\nCompletion criteria: ${plan.completionCriteria.join(' · ')}`, confidence: 0.91 });
    }

    if (intent === 'system.status') {
      return finish({ intent, text: `${name} is running as a local-first browser runtime for ${userName}. Text dialogue and structured memory are available without a network model. Microphone, speech output and camera depend on browser permissions and support. I will label sensor limits instead of pretending they are active.`, confidence: 0.99 });
    }

    if (intent === 'social.greeting') {
      return finish({ intent, text: `Hello, ${userName}. I’m ${name}, ready in local mode. You can ask a question, say “remember that …”, open Diagnostics, or enable a browser sensor when you are ready.`, confidence: 0.98 });
    }

    if (intent === 'social.thanks') {
      return finish({ intent, text: 'You’re welcome. I’m keeping the interaction concise and observable; ask if you want to inspect the event trail or change how I respond.', confidence: 0.96 });
    }

    if (memories.length) {
      const references = memories.slice(0, 2).map((memory) => `“${memory.content}”`).join(' and ');
      return finish({ intent, memories, text: `I found ${memories.length} relevant local ${memories.length === 1 ? 'memory' : 'memories'}: ${references}. Based on that context, I would treat your message as a continuation of the current topic. What outcome do you want next?`, confidence: 0.78 });
    }

    const topic = [...new Set(tokenize(value))].filter((word) => !STOP_WORDS.has(word)).slice(0, 5).join(' ');
    const text = topic
      ? `I’m tracking this as “${topic}”. I can reason over the text currently in this session, but I do not have a hosted language model connected. Give me a concrete goal or enable a supported sensor and I’ll keep the next step explicit.`
      : 'I’m listening. Give me a concrete question, goal or memory instruction and I’ll keep the next step explicit.';
    return finish({ intent, text, confidence: 0.72 });
  }
}
