import { createId, monotonicMs, nowIso } from './id.js';
import { buildCorrection, createMemoryRecord, findDuplicateMemory, normalizeMemoryRecord, searchMemories } from './memory.js';
import { editPlan, updatePlanStep, validatePlan } from './planner.js';
import { createResearchSource } from './research.js';
import { createBackupEnvelope, createPersistence, getDefaultStorage, getStorageEstimate, LEGACY_STORAGE_KEY, validateBackupEnvelope } from './persistence.js';
import { createRuntimeCoordinator } from './coordinator.js';
import { normalizeSpeechRate, normalizeSpeechVolume } from './voice.js';

export const STORAGE_KEY = LEGACY_STORAGE_KEY;
export const MAX_EVENTS = 320;
export const MAX_MESSAGES = 120;

export const MEMORY_TYPES = [
  ['working', 'Working', 'Current turn and temporary bounded context'],
  ['episodic', 'Episodic', 'Dated interactions and events'],
  ['semantic', 'Semantic', 'Stable facts and concepts'],
  ['project', 'Project', 'Scoped decisions, constraints and milestones'],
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
      projectId: 'aether',
      autoSpeak: false,
      lowResource: false,
      saveConversation: false,
      voiceName: '',
      speechRate: 0.98,
      speechVolume: 1,
      sharePrivateContext: false,
      activeProviderId: 'local-rules',
      activeModelId: 'rules-v1',
      networkAllowed: false,
      fallbackAllowed: true,
      theme: 'dark'
    },
    session: {
      id: sessionId,
      startedAt: createdAt,
      state: 'IDLE',
      currentTopic: 'first contact',
      activeGoal: 'Be useful without overstating capability',
      interrupted: false,
      lastResponseAt: createdAt,
      resumedFromSessionId: null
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
      storageFailureCategory: null,
      storageRecovery: null,
      storageUsageBytes: null,
      storageQuotaBytes: null,
      storagePersisted: null,
      storageLastSavedAt: null,
      storageRevision: 0,
      storageWriterId: null,
      crossTabStatus: 'unavailable'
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
  merged.identity.speechRate = normalizeSpeechRate(merged.identity.speechRate);
  merged.identity.speechVolume = normalizeSpeechVolume(merged.identity.speechVolume);
  merged.tasks = merged.tasks.map((task) => ({
    ...task,
    executionMode: task.executionMode || 'local-plan-runner',
    externalSideEffect: task.externalSideEffect === true,
    createdAt: task.createdAt || base.session.startedAt,
    startedAt: task.startedAt || null,
    completedAt: task.completedAt || null,
    cancelledAt: task.cancelledAt || null,
    failure: task.failure || null,
    checkpoint: {
      runId: task.checkpoint?.runId || null,
      currentStepId: task.checkpoint?.currentStepId || null,
      outputs: Array.isArray(task.checkpoint?.outputs) ? task.checkpoint.outputs : [],
      verification: task.checkpoint?.verification || null,
      updatedAt: task.checkpoint?.updatedAt || task.createdAt || base.session.startedAt
    },
    goal: task.goal || task.title || '',
    constraints: Array.isArray(task.constraints) ? task.constraints : [],
    planVersion: task.planVersion || null,
    toolCalls: Array.isArray(task.toolCalls) ? task.toolCalls : [],
    approvals: Array.isArray(task.approvals) ? task.approvals : [],
    outputs: Array.isArray(task.outputs) ? task.outputs : [],
    verification: task.verification || null,
    failureCategory: task.failureCategory || null,
    cancellationReason: task.cancellationReason || null,
    recoveryReason: task.recoveryReason || null,
    updatedAt: task.updatedAt || task.createdAt || base.session.startedAt,
    steps: Array.isArray(task.steps) ? task.steps.map((step, index) => ({
      ...step,
      id: step.id || createId('step'),
      index: Number.isInteger(step.index) ? step.index : index,
      order: Number.isInteger(step.order) ? step.order : index + 1,
      title: step.title || step.label || `Step ${index + 1}`,
      label: step.label || step.title || `Step ${index + 1}`,
      dependencies: Array.isArray(step.dependencies) ? step.dependencies : [],
      completionCriteria: step.completionCriteria || null,
      status: step.status || 'pending',
      result: step.result || null,
      failure: step.failure || null
    })) : []
  }));
  merged.memories = merged.memories.map((memory) => {
    try { return normalizeMemoryRecord(memory); } catch { return null; }
  }).filter(Boolean);
  merged.schemaVersion = 2;
  return merged;
}

export class AetherStore {
  constructor(storage, { persistence, coordinator = null, tabId = null, encryptedOutbox = null } = {}) {
    const explicitStorage = arguments.length > 0 && storage !== undefined;
    this.persistence = persistence || createPersistence({
      storage: explicitStorage ? storage : getDefaultStorage(),
      preferIndexedDB: !explicitStorage
    });
    this.listeners = new Set();
    // The encrypted outbox is a separate durable boundary. It is deliberately
    // not copied into ordinary snapshots, messages, events or Phase 4A state.
    this.encryptedOutbox = encryptedOutbox;
    this.writeQueue = Promise.resolve();
    this.storageRecovery = null;
    this.hydrated = false;
    this.tabId = tabId || createId('tab');
    this.crossTabMergeInProgress = false;
    this.bootstrapState = this.persistence.loadSync?.() || null;
    this.state = this.bootstrapState ? migrate(this.bootstrapState) : createDefaultState();
    const previousSessionId = this.state.session?.id || null;
    const sessionStartedAt = nowIso();
    this.state.session = {
      ...this.state.session,
      id: createId('session'),
      startedAt: sessionStartedAt,
      state: 'IDLE',
      interrupted: false,
      lastResponseAt: sessionStartedAt,
      resumedFromSessionId: previousSessionId
    };
    this.state.diagnostics.storageBackend = this.persistence.backend || 'unknown';
    this.state.diagnostics.storageStatus = 'hydrating';
    this.state.diagnostics.storageWriterId = this.tabId;
    this.state.diagnostics.crossTabStatus = 'starting';
    this.hydrationBaseline = clone(this.state);
    this.hydrationMutationCount = 0;
    this.coordinator = coordinator || createRuntimeCoordinator({
      autoCreate: typeof window !== 'undefined',
      tabId: this.tabId,
      onMessage: (message) => this.handleCoordinatorMessage(message)
    });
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
      const runtimeSession = clone(this.state.session);
      this.state = this.hydrationMutationCount
        ? mergeHydratedChanges(result.state, this.hydrationBaseline, this.state)
        : migrate(result.state);
      this.state.session = runtimeSession;
    }
    if (result.degraded && result.error) this.storageRecovery = result.error;
    this.updateStorageDiagnostics(result);
    this.state.diagnostics.crossTabStatus = this.coordinator?.enabled ? 'ready' : 'unavailable';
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
    this.state.diagnostics.storageFailureCategory = result.failureCategory || null;
    if (result.recovery) this.state.diagnostics.storageRecovery = result.recovery;
    if (result.savedAt) this.state.diagnostics.storageLastSavedAt = result.savedAt;
    if (result.revision !== undefined) this.state.diagnostics.storageRevision = Number(result.revision) || 0;
    if (result.writerId) this.state.diagnostics.storageWriterId = result.writerId;
  }

  handleCoordinatorMessage(message = {}) {
    if (message.type !== 'state-committed' || !message.payload?.state || this.crossTabMergeInProgress) return;
    const incoming = migrate(message.payload.state);
    const localSession = clone(this.state.session);
    const merged = mergeHydratedChanges(incoming, this.hydrationBaseline, this.state);
    // A tab may share the durable conversation/memory collections, but its
    // active runtime session remains isolated for correlation and recovery.
    merged.session = localSession;
    const changed = JSON.stringify(merged) !== JSON.stringify(this.state);
    if (!changed) return;
    this.crossTabMergeInProgress = true;
    try {
      this.state = merged;
      this.state.diagnostics.crossTabStatus = 'synchronized';
      this.state.diagnostics.storageWriterId = message.tabId || this.state.diagnostics.storageWriterId;
      this.hydrationBaseline = clone(this.state);
      this.emitListeners('state.remote-synchronized');
    } finally {
      this.crossTabMergeInProgress = false;
    }
  }

  emitListeners(reason = 'state.updated') {
    for (const listener of this.listeners) listener(this.state, reason);
  }

  async commit(mutator, reason = 'state.updated', { broadcast = true } = {}) {
    if (typeof mutator !== 'function') throw new Error('A state commit requires a mutator function');
    mutator(this.state);
    const result = await this.persistNow({ broadcast });
    // Do not expose a durable state transition to UI listeners until the
    // snapshot containing the complete mutation has been written. This is
    // important for task completion: a page can be restarted immediately
    // after the UI reports success.
    this.emitListeners(reason);
    return result;
  }

  persistNow({ broadcast = true } = {}) {
    const revision = Number(this.state.diagnostics.storageRevision || 0) + 1;
    const snapshot = this.persistenceSnapshot();
    const baselineAtCall = clone(this.hydrationBaseline);
    snapshot.diagnostics = {
      ...(snapshot.diagnostics || {}),
      storageRevision: revision,
      storageWriterId: this.tabId
    };
    const mergeState = (latest) => {
      const merged = latest
        ? mergeHydratedChanges(latest, baselineAtCall, snapshot)
        : clone(snapshot);
      merged.session = clone(snapshot.session);
      return merged;
    };
    if (typeof this.persistence.saveSync === 'function' && !this.coordinator?.enabled) this.updateStorageDiagnostics(this.persistence.saveSync(snapshot, { revision, writerId: this.tabId, mergeState }));
    this.writeQueue = this.writeQueue.then(async () => {
      if (!this.hydrated) await this.hydrationComplete;
      let result = await this.persistence.save(snapshot, { revision, writerId: this.tabId, mergeState });
      if (this.storageRecovery && result.status === 'saved') result = { ...result, status: 'recovered', recovery: this.storageRecovery };
      if (result.recovery && result.status === 'saved') result = { ...result, status: 'recovered' };
      this.updateStorageDiagnostics({ ...result, revision, writerId: this.tabId });
      if (result.status === 'saved' || result.status === 'recovered') {
        const persistedState = result.persistedState || snapshot;
        const mergedCurrent = mergeHydratedChanges(persistedState, baselineAtCall, this.state);
        mergedCurrent.session = clone(this.state.session);
        this.state = mergedCurrent;
        this.updateStorageDiagnostics({ ...result, revision, writerId: this.tabId });
        this.hydrationBaseline = clone(persistedState);
        this.state.diagnostics.crossTabStatus = this.coordinator?.enabled ? 'ready' : 'unavailable';
        if (broadcast && !this.crossTabMergeInProgress) this.coordinator?.publish('state-committed', { state: persistedState, revision, writerId: this.tabId });
      }
      return result;
    }).catch((error) => {
      const result = { backend: 'memory-fallback', status: 'fallback', integrity: 'unavailable', failureCategory: 'unknown', error: error?.message || String(error) };
      this.updateStorageDiagnostics(result);
      return result;
    });
    return this.writeQueue;
  }

  async flush() {
    return this.writeQueue;
  }

  attachEncryptedOutbox(outbox) {
    if (!outbox || typeof outbox.enqueue !== 'function') throw new Error('An encrypted outbox adapter is required');
    this.encryptedOutbox = outbox;
    return outbox;
  }

  async enqueueEncryptedRecord(input) {
    if (!this.encryptedOutbox?.enqueue) throw new Error('Encrypted outbox is not configured');
    // This composition path intentionally does not call addMessage(), addEvent()
    // or persistNow(); sensitive payload bytes remain outside ordinary state.
    return this.encryptedOutbox.enqueue(input);
  }

  async readEncryptedRecord(recordId) {
    if (!this.encryptedOutbox?.read) throw new Error('Encrypted outbox is not configured');
    return this.encryptedOutbox.read(recordId);
  }

  async listEncryptedRecords(options = {}) {
    if (!this.encryptedOutbox?.list) throw new Error('Encrypted outbox is not configured');
    return this.encryptedOutbox.list(options);
  }

  async deleteEncryptedRecord(recordId) {
    if (!this.encryptedOutbox?.delete) throw new Error('Encrypted outbox is not configured');
    return this.encryptedOutbox.delete(recordId);
  }

  destroy() {
    this.coordinator?.close?.();
    this.listeners.clear();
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
    const source = options.source || 'runtime';
    const requestId = options.requestId || payload?.request_id || payload?.requestId || null;
    const taskId = options.taskId || payload?.task_id || payload?.taskId || null;
    const correlationId = options.correlationId || payload?.correlation_id || requestId || taskId || this.state.session.id;
    const event = {
      event_id: createId('evt'),
      event_name: type,
      type,
      timestamp_monotonic_ms: monotonicMs(),
      timestamp_utc: nowIso(),
      source,
      component: options.component || source,
      environment: options.environment || (typeof window === 'undefined' ? 'node' : 'browser'),
      session_id: this.state.session.id,
      correlation_id: correlationId,
      request_id: requestId,
      task_id: taskId,
      duration_ms: Number.isFinite(options.durationMs) ? options.durationMs : (Number.isFinite(payload?.duration_ms) ? payload.duration_ms : null),
      payload,
      confidence: typeof options.confidence === 'number' ? options.confidence : 1,
      status: options.status || 'observed'
    };
    this.state.events.push(event);
    if (this.state.events.length > MAX_EVENTS) this.state.events.splice(0, this.state.events.length - MAX_EVENTS);
    if (options.deferNotify !== true) this.notify(`event:${type}`);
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
      modelDecision: meta.modelDecision || null,
      kind: meta.kind || 'conversation'
    };
    this.state.messages.push(message);
    if (this.state.messages.length > MAX_MESSAGES) this.state.messages.splice(0, this.state.messages.length - MAX_MESSAGES);
    if (meta.deferNotify !== true) this.notify(`message:${role}`);
    return message;
  }

  addMemory(input = {}) {
    const projectId = input.projectId || (input.type === 'project' ? this.state.identity.projectId : null);
    const duplicate = findDuplicateMemory(this.state.memories, input, { projectId });
    if (duplicate) {
      const existing = duplicate.memory;
      existing.lastAccessedAt = nowIso();
      existing.accessCount = (existing.accessCount || 0) + 1;
      const result = { ...existing, duplicate: true, duplicateOf: existing.id, duplicateScore: duplicate.score };
      this.notify('memory.duplicate_detected');
      return result;
    }
    const memory = createMemoryRecord({
      ...input,
      sessionId: input.sessionId || this.state.session.id,
      projectId
    });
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
    return searchMemories(this.state.memories, query, { ...options, currentSessionId: options.currentSessionId || this.state.session.id, projectId: options.projectId || this.state.identity.projectId || '' });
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

  createTask(title, steps = [], planId = null, actionId = null, metadata = {}) {
    const createdAt = nowIso();
    const task = {
      id: createId('task'),
      title,
      goal: String(metadata.goal || title || '').trim(),
      constraints: Array.isArray(metadata.constraints) ? [...metadata.constraints] : [],
      planVersion: metadata.planVersion || null,
      planId,
      actionId,
      status: 'awaiting-approval',
      executionMode: 'local-plan-runner',
      externalSideEffect: false,
      createdAt,
      updatedAt: createdAt,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      failure: null,
      failureCategory: null,
      cancellationReason: null,
      recoveryReason: null,
      toolCalls: Array.isArray(metadata.toolCalls) ? [...metadata.toolCalls] : [],
      approvals: Array.isArray(metadata.approvals) ? [...metadata.approvals] : [],
      outputs: [],
      verification: null,
      checkpoint: { runId: null, currentStepId: null, outputs: [], verification: null, updatedAt: createdAt },
      steps: steps.map((item, index) => {
        const step = item && typeof item === 'object' ? item : {};
        const titleValue = step.label || step.title || (typeof item === 'string' ? item : `Step ${index + 1}`);
        return {
          ...step,
          id: step.id || createId('step'),
          title: titleValue,
          label: titleValue,
          order: Number.isInteger(step.order) ? step.order : index + 1,
          index,
          dependencies: Array.isArray(step.dependencies) ? [...step.dependencies] : [],
          completionCriteria: step.completionCriteria || null,
          status: 'pending',
          result: null,
          failure: null
        };
      })
    };
    this.state.tasks.unshift(task);
    this.notify('task.created');
    return task;
  }

  checkpointTask(id, patch = {}) {
    const task = this.state.tasks.find((item) => item.id === id);
    if (!task) return null;
    const updatedAt = nowIso();
    task.checkpoint = { ...(task.checkpoint || {}), ...patch, updatedAt };
    task.updatedAt = updatedAt;
    this.notify('task.checkpointed');
    return task;
  }

  updateTaskStep(id, stepId, patch = {}) {
    const task = this.state.tasks.find((item) => item.id === id);
    const step = task?.steps?.find((item) => item.id === stepId);
    if (!step) return null;
    Object.assign(step, patch);
    task.updatedAt = nowIso();
    this.notify('task.step.updated');
    return step;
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
    Object.assign(task, patch, { updatedAt: nowIso() });
    this.notify('task.updated');
    return task;
  }

  reconcileTask(id, { reason = 'runtime restarted while task was active', status = 'needs-recovery' } = {}) {
    const task = this.state.tasks.find((item) => item.id === id);
    if (!task) return null;
    if (!['running', 'verifying'].includes(task.status)) return task;
    const at = nowIso();
    Object.assign(task, {
      status,
      failure: reason,
      failureCategory: 'runtime-restart',
      recoveryReason: reason,
      updatedAt: at,
      checkpoint: { ...(task.checkpoint || {}), currentStepId: task.checkpoint?.currentStepId || null, updatedAt: at }
    });
    this.notify('task.recovery_required');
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
      failureCategory: this.state.diagnostics.storageFailureCategory || null,
      stateRecovery: this.state.diagnostics.storageRecovery
    };
  }

  async storageEstimate() {
    return getStorageEstimate();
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
