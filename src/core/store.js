import { createId, monotonicMs, nowIso } from './id.js';
import { buildCorrection, createMemoryRecord, findDuplicateMemory, normalizeMemoryRecord, searchMemories } from './memory.js';
import { editPlan, updatePlanStep, validatePlan } from './planner.js';
import { createResearchSource } from './research.js';
import { createBackupEnvelope, createPersistence, getDefaultStorage, LEGACY_STORAGE_KEY, validateBackupEnvelope } from './persistence.js';

export const STORAGE_KEY = LEGACY_STORAGE_KEY;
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
      speechRate: 0.98,
      sharePrivateContext: false,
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
      inferenceLatencies: [],
      modelLoadLatencies: [],
      startupMs: null,
      hydrationMs: null,
      memoryRetrievals: 0,
      cameraSamples: 0,
      speechSessions: 0,
      resourceSamples: []
    },
    diagnostics: {
      lastExportAt: null,
      lastImportAt: null,
      lastResetAt: null,
      cameraPermission: 'not-requested',
      microphonePermission: 'not-requested',
      visionStatus: 'capture-only',
      lastVisionTask: null,
      storageBackend: 'pending',
      storageStatus: 'starting',
      storageIntegrity: 'not-checked',
      storageError: null,
      storageRecovery: null,
      storageLastSavedAt: null
    }
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function recordIdentity(record, collection) {
  if (!record || typeof record !== 'object') return null;
  if (collection === 'events') return record.event_id || record.id || null;
  if (collection === 'researchSources' || collection === 'researchReports') return record.id || null;
  if (collection === 'messages' && record.source === 'local-runtime') return `local-greeting:${record.content}`;
  return record.id || null;
}

function mergeHydratedChanges(loaded, baseline, current) {
  const merged = migrate(loaded);
  for (const section of ['identity', 'session']) {
    for (const [key, value] of Object.entries(current[section] || {})) {
      if (JSON.stringify(value) !== JSON.stringify(baseline[section]?.[key])) merged[section][key] = value;
    }
  }
  const collections = ['messages', 'memories', 'events', 'tasks', 'plans', 'actions'];
  for (const collection of collections) {
    const baseRecords = Array.isArray(baseline[collection]) ? baseline[collection] : [];
    const currentRecords = Array.isArray(current[collection]) ? current[collection] : [];
    const baseById = new Map(baseRecords.map((record) => [recordIdentity(record, collection), record]).filter(([id]) => id));
    const currentById = new Map(currentRecords.map((record) => [recordIdentity(record, collection), record]).filter(([id]) => id));
    const loadedRecords = Array.isArray(merged[collection]) ? merged[collection] : [];
    const loadedById = new Map(loadedRecords.map((record) => [recordIdentity(record, collection), record]).filter(([id]) => id));
    for (const [id] of baseById) if (!currentById.has(id)) loadedById.delete(id);
    for (const [id, record] of currentById) {
      const before = baseById.get(id);
      if (!before || JSON.stringify(before) !== JSON.stringify(record)) loadedById.set(id, record);
    }
    merged[collection] = [...loadedById.values()];
  }
  for (const collection of ['sources', 'reports']) {
    const baseRecords = Array.isArray(baseline.research?.[collection]) ? baseline.research[collection] : [];
    const currentRecords = Array.isArray(current.research?.[collection]) ? current.research[collection] : [];
    const loadedRecords = Array.isArray(merged.research?.[collection]) ? merged.research[collection] : [];
    const researchCollection = `research${collection[0].toUpperCase()}${collection.slice(1)}`;
    const baseById = new Map(baseRecords.map((record) => [recordIdentity(record, researchCollection)]).filter(([id]) => id));
    const currentById = new Map(currentRecords.map((record) => [recordIdentity(record, researchCollection)]).filter(([id]) => id));
    const loadedById = new Map(loadedRecords.map((record) => [recordIdentity(record, researchCollection)]).filter(([id]) => id));
    for (const [id] of baseById) if (!currentById.has(id)) loadedById.delete(id);
    for (const [id, record] of currentById) {
      const before = baseById.get(id);
      if (!before || JSON.stringify(before) !== JSON.stringify(record)) loadedById.set(id, record);
    }
    merged.research[collection] = [...loadedById.values()];
  }
  for (const [key, value] of Object.entries(current.metrics || {})) {
    if (JSON.stringify(value) !== JSON.stringify(baseline.metrics?.[key])) merged.metrics[key] = value;
  }
  return merged;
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
  constructor(storage, { persistence } = {}) {
    const explicitStorage = arguments.length > 0 && storage !== undefined;
    this.persistence = persistence || createPersistence({
      storage: explicitStorage ? storage : getDefaultStorage(),
      preferIndexedDB: !explicitStorage
    });
    this.listeners = new Set();
    this.writeQueue = Promise.resolve();
    this.storageRecovery = null;
    this.hydrated = false;
    this.bootstrapState = this.persistence.loadSync?.() || null;
    this.state = this.bootstrapState ? migrate(this.bootstrapState) : createDefaultState();
    this.state.diagnostics.storageBackend = this.persistence.backend || 'unknown';
    this.state.diagnostics.storageStatus = 'hydrating';
    this.hydrationBaseline = clone(this.state);
    this.hydrationMutationCount = 0;
    this.hydrationComplete = new Promise((resolve) => { this.resolveHydration = resolve; });
    this.ready = this.hydrate();
  }

  load() {
    const raw = this.persistence.loadSync?.();
    return raw ? migrate(raw) : createDefaultState();
  }

  persistenceSnapshot() {
    const persisted = clone(this.state);
    if (persisted.identity.saveConversation !== true) {
      const greeting = persisted.messages.find((message) => message.source === 'local-runtime') || createDefaultState().messages[0];
      persisted.messages = [greeting];
    }
    return persisted;
  }

  async hydrate() {
    let result;
    try {
      result = await this.persistence.load();
    } catch (error) {
      result = { state: this.bootstrapState, backend: 'memory-fallback', status: 'fallback', integrity: 'unavailable', degraded: true, error: error?.message || String(error) };
    }
    if (result.state) {
      this.state = this.hydrationMutationCount
        ? mergeHydratedChanges(result.state, this.hydrationBaseline, this.state)
        : migrate(result.state);
    }
    if (result.degraded && result.error) this.storageRecovery = result.error;
    this.updateStorageDiagnostics(result);
    this.hydrated = true;
    this.resolveHydration?.();
    if (result.needsMigration || result.degraded || !result.state || this.hydrationMutationCount) await this.persistNow();
    else await this.flush();
    this.emitListeners('state.hydrated');
    return { ...result, state: this.state };
  }

  updateStorageDiagnostics(result = {}) {
    this.state.diagnostics.storageBackend = result.backend || this.persistence.backend || 'unknown';
    this.state.diagnostics.storageStatus = result.status || 'unknown';
    this.state.diagnostics.storageIntegrity = result.integrity || 'unknown';
    this.state.diagnostics.storageError = result.error || null;
    if (result.recovery) this.state.diagnostics.storageRecovery = result.recovery;
    if (result.savedAt) this.state.diagnostics.storageLastSavedAt = result.savedAt;
  }

  emitListeners(reason = 'state.updated') {
    for (const listener of this.listeners) listener(this.state, reason);
  }

  persistNow() {
    const snapshot = this.persistenceSnapshot();
    if (typeof this.persistence.saveSync === 'function') this.updateStorageDiagnostics(this.persistence.saveSync(snapshot));
    this.writeQueue = this.writeQueue.then(async () => {
      if (!this.hydrated) await this.hydrationComplete;
      let result = await this.persistence.save(snapshot);
      if (this.storageRecovery && result.status === 'saved') result = { ...result, status: 'recovered', recovery: this.storageRecovery };
      this.updateStorageDiagnostics(result);
      return result;
    }).catch((error) => {
      const result = { backend: 'memory-fallback', status: 'fallback', integrity: 'unavailable', error: error?.message || String(error) };
      this.updateStorageDiagnostics(result);
      return result;
    });
    return this.writeQueue;
  }

  async flush() {
    return this.writeQueue;
  }

  save() {
    return this.persistNow();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(reason = 'state.updated') {
    if (!this.hydrated) this.hydrationMutationCount += 1;
    this.persistNow();
    this.emitListeners(reason);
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
    const duplicate = findDuplicateMemory(this.state.memories, input);
    if (duplicate) {
      const existing = duplicate.memory;
      existing.lastAccessedAt = nowIso();
      existing.accessCount = (existing.accessCount || 0) + 1;
      const result = { ...existing, duplicate: true, duplicateOf: existing.id, duplicateScore: duplicate.score };
      this.notify('memory.duplicate_detected');
      return result;
    }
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

  storageHealth() {
    return {
      ...(this.persistence.health?.() || { backend: 'unknown', status: 'unknown', available: false }),
      stateBackend: this.state.diagnostics.storageBackend,
      stateStatus: this.state.diagnostics.storageStatus,
      integrity: this.state.diagnostics.storageIntegrity,
      error: this.state.diagnostics.storageError,
      stateRecovery: this.state.diagnostics.storageRecovery
    };
  }

  importSnapshot(snapshot, { replace = true } = {}) {
    let envelopeSize;
    try { envelopeSize = JSON.stringify(snapshot)?.length || 0; } catch { throw new Error('Backup must be JSON-serializable'); }
    if (envelopeSize > 8_000_000) throw new Error('Backup is larger than the 8 MB safety limit');
    const validation = validateBackupEnvelope(snapshot);
    if (!validation.valid) throw new Error(validation.error);
    const candidate = validation.state;
    const serialized = JSON.stringify(candidate);
    if (serialized.length > 8_000_000) throw new Error('Backup is larger than the 8 MB safety limit');
    if (!Array.isArray(candidate.memories) || !Array.isArray(candidate.events) || !Array.isArray(candidate.messages)) throw new Error('Backup is missing required record collections');
    const imported = migrate(candidate);
    if (imported.memories.length !== candidate.memories.length) throw new Error('Backup contains an invalid memory record');
    this.state = replace ? imported : migrate({ ...this.state, ...imported, memories: [...imported.memories, ...this.state.memories] });
    this.state.diagnostics.lastImportAt = nowIso();
    this.notify('state.imported');
    return this.state;
  }

  exportSnapshot() {
    const envelope = createBackupEnvelope(this.state);
    // Keep the prior flat read shape for callers while the nested state/checksum is canonical for import.
    return { ...envelope, ...clone(this.state) };
  }

  reset() {
    this.state = createDefaultState();
    this.state.diagnostics.lastResetAt = nowIso();
    this.notify('state.reset');
  }
}
