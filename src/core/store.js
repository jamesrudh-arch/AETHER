import { createId, monotonicMs, nowIso } from './id.js';
import { buildCorrection, createMemoryRecord, normalizeMemoryRecord, searchMemories } from './memory.js';
import { editPlan, updatePlanStep, validatePlan } from './planner.js';
import { createResearchSource } from './research.js';

export const STORAGE_KEY = 'aether-local-runtime-v1';
export const MAX_EVENTS = 320;
export const MAX_MESSAGES = 120;

export const MEMORY_TYPES = [
  ['semantic', 'Semantic', 'Stable facts and concepts'],
  ['episodic', 'Episodic', 'Dated interactions and events'],
  ['procedural', 'Procedural', 'Approved ways of doing things'],
  ['environmental', 'Environmental', 'User-approved place or object context'],
  ['reflective', 'Reflective', 'Errors, outcomes and improvement notes']
];

export function createDefaultState() {
  const sessionId = createId('session');
  const createdAt = nowIso();
  return {
    schemaVersion: 2,
    identity: {
      name: 'AETHER',
      userName: 'there',
      personality: 'calm, precise, curious',
      autoSpeak: false,
      lowResource: false,
      saveConversation: false,
      voiceName: '',
      activeProviderId: 'local-rules',
      activeModelId: 'rules-v1',
      networkAllowed: false,
      theme: 'dark'
    },
    session: {
      id: sessionId,
      startedAt: createdAt,
      state: 'IDLE',
      currentTopic: 'first contact',
      activeGoal: 'Be useful without overstating capability',
      interrupted: false,
      lastResponseAt: createdAt
    },
    messages: [
      {
        id: createId('msg'),
        role: 'assistant',
        content: 'I’m online in local mode. I can hold a conversation, keep user-approved memories, expose my event trail, and use browser sensors when you explicitly enable them. What should we explore first?',
        createdAt,
        confidence: 0.98,
        source: 'local-runtime'
      }
    ],
    memories: [],
    events: [],
    tasks: [],
    plans: [],
    research: { sources: [], reports: [] },
    actions: [],
    metrics: {
      turns: 0,
      responseLatencies: [],
      memoryRetrievals: 0,
      cameraSamples: 0,
      speechSessions: 0
    },
    diagnostics: {
      lastExportAt: null,
      lastResetAt: null,
      cameraPermission: 'not-requested',
      microphonePermission: 'not-requested'
    }
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function migrate(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;
  const merged = {
    ...base,
    ...raw,
    identity: { ...base.identity, ...(raw.identity || {}) },
    session: { ...base.session, ...(raw.session || {}) },
    metrics: { ...base.metrics, ...(raw.metrics || {}) },
    diagnostics: { ...base.diagnostics, ...(raw.diagnostics || {}) },
    messages: Array.isArray(raw.messages) ? raw.messages : base.messages,
    memories: Array.isArray(raw.memories) ? raw.memories : [],
    events: Array.isArray(raw.events) ? raw.events : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    plans: Array.isArray(raw.plans) ? raw.plans : [],
    research: {
      sources: Array.isArray(raw.research?.sources) ? raw.research.sources : [],
      reports: Array.isArray(raw.research?.reports) ? raw.research.reports : []
    },
    actions: Array.isArray(raw.actions) ? raw.actions : []
  };
  merged.memories = merged.memories.map((memory) => {
    try { return normalizeMemoryRecord(memory); } catch { return null; }
  }).filter(Boolean);
  merged.schemaVersion = 2;
  return merged;
}

export class AetherStore {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    this.state = this.load();
  }

  load() {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      return raw ? migrate(JSON.parse(raw)) : createDefaultState();
    } catch {
      return createDefaultState();
    }
  }

  save() {
    try {
      const persisted = clone(this.state);
      if (persisted.identity.saveConversation !== true) {
        const greeting = persisted.messages.find((message) => message.source === 'local-runtime') || createDefaultState().messages[0];
        persisted.messages = [greeting];
      }
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Storage can be disabled or full; the in-memory runtime remains usable.
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(reason = 'state.updated') {
    this.save();
    for (const listener of this.listeners) listener(this.state, reason);
  }

  update(mutator, reason = 'state.updated') {
    mutator(this.state);
    this.notify(reason);
    return this.state;
  }

  addEvent(type, payload = {}, options = {}) {
    const event = {
      event_id: createId('evt'),
      type,
      timestamp_monotonic_ms: monotonicMs(),
      timestamp_utc: nowIso(),
      source: options.source || 'runtime',
      session_id: this.state.session.id,
      payload,
      confidence: typeof options.confidence === 'number' ? options.confidence : 1,
      status: options.status || 'observed'
    };
    this.state.events.push(event);
    if (this.state.events.length > MAX_EVENTS) this.state.events.splice(0, this.state.events.length - MAX_EVENTS);
    this.notify(`event:${type}`);
    return event;
  }

  addMessage(role, content, meta = {}) {
    const message = {
      id: createId('msg'),
      role,
      content: String(content).trim(),
      createdAt: nowIso(),
      confidence: meta.confidence ?? (role === 'assistant' ? 0.86 : 1),
      source: meta.source || (role === 'assistant' ? 'local-dialogue-engine' : 'user'),
      citations: meta.citations || [],
      analysis: meta.analysis || null,
      responseMode: meta.responseMode || null,
      continuity: meta.continuity || null,
      kind: meta.kind || 'conversation'
    };
    this.state.messages.push(message);
    if (this.state.messages.length > MAX_MESSAGES) this.state.messages.splice(0, this.state.messages.length - MAX_MESSAGES);
    this.notify(`message:${role}`);
    return message;
  }

  addMemory(input = {}) {
    const memory = createMemoryRecord({ ...input, sessionId: input.sessionId || this.state.session.id });
    this.state.memories.unshift(memory);
    this.notify('memory.created');
    return memory;
  }

  updateMemory(id, patch) {
    const memory = this.state.memories.find((item) => item.id === id);
    if (!memory) return null;
    Object.assign(memory, patch, { updatedAt: nowIso() });
    this.notify('memory.updated');
    return memory;
  }

  correctMemory(id, content, options = {}) {
    const previous = this.state.memories.find((item) => item.id === id);
    if (!previous) return null;
    const replacement = buildCorrection(previous, content, options);
    previous.status = 'superseded';
    previous.supersededAt = nowIso();
    previous.supersededBy = replacement.id;
    this.state.memories.unshift(replacement);
    this.notify('memory.corrected');
    return { previous, replacement };
  }

  searchMemories(query, options = {}) {
    return searchMemories(this.state.memories, query, { ...options, currentSessionId: options.currentSessionId || this.state.session.id });
  }

  markMemoriesAccessed(ids = []) {
    const now = nowIso();
    const idSet = new Set(ids);
    let changed = 0;
    for (const memory of this.state.memories) {
      if (!idSet.has(memory.id) || memory.status !== 'active') continue;
      memory.lastAccessedAt = now;
      memory.accessCount = (memory.accessCount || 0) + 1;
      changed += 1;
    }
    if (changed) this.notify('memory.accessed');
    return changed;
  }

  deleteMemory(id) {
    const index = this.state.memories.findIndex((item) => item.id === id);
    if (index === -1) return false;
    this.state.memories.splice(index, 1);
    this.notify('memory.deleted');
    return true;
  }

  createTask(title, steps = [], planId = null, actionId = null) {
    const task = {
      id: createId('task'),
      title,
      planId,
      actionId,
      status: 'awaiting-approval',
      createdAt: nowIso(),
      steps: steps.map((label, index) => ({ id: createId('step'), label, index, status: 'pending' }))
    };
    this.state.tasks.unshift(task);
    this.notify('task.created');
    return task;
  }

  createPlan(plan) {
    const validation = validatePlan(plan);
    if (!validation.valid) throw new Error(`Invalid plan: ${validation.errors.join('; ')}`);
    this.state.plans.unshift(plan);
    this.notify('plan.created');
    return plan;
  }

  updatePlan(id, patch) {
    const current = this.state.plans.find((plan) => plan.id === id);
    if (!current) return { plan: null, validation: { valid: false, errors: ['unknown plan'] } };
    const result = editPlan(current, patch);
    if (!result.validation.valid) return result;
    const index = this.state.plans.findIndex((plan) => plan.id === id);
    this.state.plans[index] = result.plan;
    this.notify('plan.updated');
    return result;
  }

  updatePlanStep(planId, stepId, patch) {
    const current = this.state.plans.find((plan) => plan.id === planId);
    if (!current) return { plan: null, validation: { valid: false, errors: ['unknown plan'] } };
    const result = updatePlanStep(current, stepId, patch);
    if (!result.validation.valid) return result;
    const index = this.state.plans.findIndex((plan) => plan.id === planId);
    this.state.plans[index] = result.plan;
    this.notify('plan.step.updated');
    return result;
  }

  updateTask(id, patch) {
    const task = this.state.tasks.find((item) => item.id === id);
    if (!task) return null;
    Object.assign(task, patch);
    this.notify('task.updated');
    return task;
  }

  updateAction(id, patch) {
    const action = this.state.actions.find((item) => item.id === id);
    if (!action) return null;
    Object.assign(action, patch, { updatedAt: nowIso() });
    this.notify('action.updated');
    return action;
  }

  addAction(action) {
    this.state.actions.unshift(action);
    this.notify('action.proposed');
    return action;
  }

  addResearchSource(input) {
    const source = createResearchSource(input, { now: nowIso() });
    this.state.research.sources.unshift(source);
    this.notify('research.source.created');
    return source;
  }

  addResearchReport(report) {
    this.state.research.reports.unshift(report);
    this.notify('research.report.created');
    return report;
  }

  exportSnapshot() {
    return clone({ exportedAt: nowIso(), app: 'AETHER local runtime', ...this.state });
  }

  reset() {
    this.state = createDefaultState();
    this.state.diagnostics.lastResetAt = nowIso();
    this.notify('state.reset');
  }
}
