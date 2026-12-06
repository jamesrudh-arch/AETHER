import { createId, nowIso } from './id.js';

export const ACTION_CLASSES = Object.freeze(['read-only', 'reversible', 'consequential', 'irreversible']);
export const ACTION_STATUSES = Object.freeze(['proposed', 'awaiting-approval', 'approved', 'rejected', 'started', 'completed', 'failed', 'cancelled']);
export const DEFAULT_TOOL_TIMEOUT_MS = 30_000;

function clean(value) {
  return String(value ?? '').trim();
}

function abortError() {
  return Object.assign(new Error('action cancelled'), { name: 'AbortError', category: 'user-cancellation' });
}

function boundedTimeout(value) {
  return Number.isFinite(Number(value)) ? Math.min(120_000, Math.max(1_000, Math.floor(Number(value)))) : DEFAULT_TOOL_TIMEOUT_MS;
}

function normalizeToolContract(tool = {}) {
  const sideEffects = Array.isArray(tool.sideEffects) && tool.sideEffects.length
    ? [...tool.sideEffects].map(clean).filter(Boolean)
    : (tool.externalSideEffect === true ? ['external-state'] : ['none-external']);
  const retryPolicy = tool.retryPolicy && typeof tool.retryPolicy === 'object'
    ? { maxAttempts: Math.max(1, Math.min(3, Number(tool.retryPolicy.maxAttempts) || 1)), retryableErrors: Array.isArray(tool.retryPolicy.retryableErrors) ? [...tool.retryPolicy.retryableErrors].map(clean).filter(Boolean) : [] }
    : { maxAttempts: 1, retryableErrors: [] };
  return {
    purpose: clean(tool.purpose || tool.name),
    inputSchema: tool.inputSchema && typeof tool.inputSchema === 'object' ? tool.inputSchema : { type: 'object' },
    outputSchema: tool.outputSchema && typeof tool.outputSchema === 'object' ? tool.outputSchema : { type: 'object' },
    requiredPermissions: Array.isArray(tool.requiredPermissions) ? [...tool.requiredPermissions].map(clean).filter(Boolean) : [],
    sideEffects,
    externalSideEffect: tool.externalSideEffect === true || sideEffects.some((effect) => effect === 'external-state'),
    timeoutMs: boundedTimeout(tool.timeoutMs),
    retryPolicy,
    verification: clean(tool.verification || 'structured result status')
  };
}

function schemaErrors(value, schema, label) {
  if (!schema || typeof schema !== 'object') return [];
  const errors = [];
  const type = schema.type;
  const validType = type === undefined
    || (type === 'object' && value !== null && typeof value === 'object' && !Array.isArray(value))
    || (type === 'array' && Array.isArray(value))
    || (type === 'string' && typeof value === 'string')
    || (type === 'integer' && Number.isInteger(value))
    || (type === 'number' && Number.isFinite(value))
    || (type === 'boolean' && typeof value === 'boolean');
  if (!validType) errors.push(`${label} must be a ${type}`);
  if (type === 'object' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${label}.${key} is required`);
    for (const [key, propertySchema] of Object.entries(schema.properties || {})) {
      if (key in value) errors.push(...schemaErrors(value[key], propertySchema, `${label}.${key}`));
    }
  }
  if (type === 'array' && Array.isArray(value) && schema.items) for (const [index, item] of value.entries()) errors.push(...schemaErrors(item, schema.items, `${label}[${index}]`));
  return errors;
}

export function actionRequiresApproval(risk) {
  return risk === 'consequential' || risk === 'irreversible';
}

export function validateTool(tool) {
  const errors = [];
  if (!tool?.id) errors.push('tool id is required');
  if (!tool?.name) errors.push('tool name is required');
  if (!ACTION_CLASSES.includes(tool?.risk)) errors.push(`invalid action class ${tool?.risk}`);
  if (typeof tool?.execute !== 'function') errors.push('tool execute() is required');
  if (tool?.preview && typeof tool.preview !== 'function') errors.push('tool preview() must be a function');
  if (tool?.inputSchema !== undefined && (!tool.inputSchema || typeof tool.inputSchema !== 'object' || Array.isArray(tool.inputSchema))) errors.push('tool inputSchema must be an object');
  if (tool?.outputSchema !== undefined && (!tool.outputSchema || typeof tool.outputSchema !== 'object' || Array.isArray(tool.outputSchema))) errors.push('tool outputSchema must be an object');
  if (tool?.requiredPermissions !== undefined && !Array.isArray(tool.requiredPermissions)) errors.push('tool requiredPermissions must be an array');
  if (tool?.sideEffects !== undefined && (!Array.isArray(tool.sideEffects) || !tool.sideEffects.length)) errors.push('tool sideEffects must be a non-empty array');
  if (tool?.timeoutMs !== undefined && (!Number.isFinite(Number(tool.timeoutMs)) || Number(tool.timeoutMs) < 1_000)) errors.push('tool timeoutMs must be at least 1000ms');
  if (tool?.retryPolicy !== undefined && (!tool.retryPolicy || typeof tool.retryPolicy !== 'object' || Number(tool.retryPolicy.maxAttempts || 1) < 1)) errors.push('tool retryPolicy is invalid');
  return { valid: errors.length === 0, errors };
}

export function createActionProposal({ tool, input = {}, reason = '', context = {}, idempotencyKey = null, now = nowIso() } = {}) {
  if (!tool) throw new Error('A tool is required to create an action proposal');
  const contract = normalizeToolContract(tool);
  const requiresApproval = actionRequiresApproval(tool.risk) || contract.externalSideEffect;
  return {
    id: createId('action'),
    idempotencyKey: clean(idempotencyKey) || createId('idempotency'),
    toolId: tool.id,
    toolName: tool.name,
    risk: tool.risk,
    toolContract: contract,
    externalSideEffect: contract.externalSideEffect,
    input,
    reason: clean(reason),
    context,
    status: requiresApproval ? 'awaiting-approval' : 'proposed',
    requiresApproval,
    approval: { token: requiresApproval ? createId('approval') : null, status: requiresApproval ? 'requested' : 'not-required', requestedAt: requiresApproval ? now : null, grantedAt: null, grantedBy: null },
    preview: null,
    result: null,
    error: null,
    audit: [{ at: now, event: 'proposed', status: requiresApproval ? 'awaiting-approval' : 'proposed' }],
    createdAt: now,
    updatedAt: now
  };
}

function transition(action, status, detail = {}) {
  const now = nowIso();
  return {
    ...action,
    status,
    updatedAt: now,
    audit: [...(action.audit || []), { at: now, event: status, status, ...detail }]
  };
}

export class AgencyEngine {
  constructor({ tools = [], clock = () => nowIso() } = {}) {
    this.tools = new Map();
    this.actions = new Map();
    this.activeExecutions = new Set();
    this.clock = clock;
    for (const tool of tools) this.registerTool(tool);
  }

  registerTool(tool) {
    const validation = validateTool(tool);
    if (!validation.valid) throw new Error(`Invalid tool: ${validation.errors.join('; ')}`);
    const normalized = { ...tool, ...normalizeToolContract(tool) };
    this.tools.set(tool.id, normalized);
    return normalized;
  }

  getTool(toolId) {
    return this.tools.get(toolId) || null;
  }

  propose(toolId, input = {}, options = {}) {
    const tool = this.getTool(toolId);
    if (!tool) return { ok: false, error: `Unknown tool ${toolId}` };
    if (options.idempotencyKey) {
      const existing = [...this.actions.values()].find((action) => action.idempotencyKey === options.idempotencyKey);
      if (existing) return { ok: true, action: existing, duplicate: true };
    }
    const action = createActionProposal({ tool, input, reason: options.reason, context: options.context, idempotencyKey: options.idempotencyKey, now: this.clock() });
    if (typeof tool.preview === 'function') {
      try { action.preview = tool.preview(input); } catch (error) { action.preview = { error: error.message }; }
    }
    this.actions.set(action.id, action);
    return { ok: true, action };
  }

  getAction(actionId) {
    return this.actions.get(actionId) || null;
  }

  restoreAction(action) {
    if (!action?.id || !this.tools.has(action.toolId)) return { ok: false, error: 'unknown action or tool' };
    this.actions.set(action.id, { ...action, idempotencyKey: action.idempotencyKey || `legacy:${action.id}` });
    return { ok: true, action: this.actions.get(action.id) };
  }

  approve(actionId, token, { by = 'user' } = {}) {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (!action.requiresApproval) return { ok: true, action };
    if (action.status !== 'awaiting-approval') return { ok: false, error: `action is ${action.status}` };
    if (!token || token !== action.approval.token) return { ok: false, error: 'approval token mismatch' };
    const next = transition({ ...action, approval: { ...action.approval, status: 'granted', grantedAt: this.clock(), grantedBy: by } }, 'approved', { by });
    this.actions.set(actionId, next);
    return { ok: true, action: next };
  }

  reopen(actionId, { reason = 'recoverable retry', by = 'system' } = {}) {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (!action.requiresApproval || action.approval?.status !== 'granted') return { ok: false, error: 'action has no reusable approval' };
    if (!['failed', 'cancelled'].includes(action.status)) return { ok: false, error: `action is ${action.status}` };
    const next = transition(action, 'approved', { reason, by, recovery: true });
    this.actions.set(actionId, next);
    return { ok: true, action: next };
  }

  reconcileStarted(actionId, reason = 'runtime restarted while action was active') {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (action.status !== 'started') return { ok: false, error: `action is ${action.status}` };
    const next = transition({ ...action, error: clean(reason) }, 'failed', { reason: clean(reason), recovery: true });
    this.actions.set(actionId, next);
    return { ok: true, action: next };
  }

  reject(actionId, reason = 'rejected by user') {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (action.status !== 'awaiting-approval' && action.status !== 'proposed') return { ok: false, error: `action is ${action.status}` };
    const next = transition(action, 'rejected', { reason });
    this.actions.set(actionId, next);
    return { ok: true, action: next };
  }

  cancel(actionId, reason = 'cancelled by user') {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (['completed', 'failed', 'rejected', 'cancelled'].includes(action.status)) return { ok: false, error: `action is ${action.status}` };
    const next = transition(action, 'cancelled', { reason });
    this.actions.set(actionId, next);
    return { ok: true, action: next };
  }

  async execute(actionId, { signal, permissions = [] } = {}) {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (this.activeExecutions.has(actionId)) return { ok: false, error: 'action execution is already active', duplicate: true, action };
    if (action.requiresApproval && action.status !== 'approved') return { ok: false, error: 'approval required', action };
    if (!action.requiresApproval && !['proposed', 'approved'].includes(action.status)) return { ok: false, error: `action is ${action.status}`, action };
    if (signal?.aborted) {
      const cancelled = transition({ ...action, error: 'cancelled before start', failureCategory: 'user-cancellation' }, 'cancelled', { reason: 'cancelled before start', failureCategory: 'user-cancellation' });
      this.actions.set(actionId, cancelled);
      return { ok: false, error: 'cancelled before start', cancelled: true, action: cancelled };
    }
    const requiredPermissions = action.toolContract?.requiredPermissions || [];
    const grantedPermissions = new Set(Array.isArray(permissions) ? permissions.map(clean).filter(Boolean) : []);
    if (action.approval?.status === 'granted' && requiredPermissions.includes('user.approved-plan')) grantedPermissions.add('user.approved-plan');
    const missingPermissions = requiredPermissions.filter((permission) => !grantedPermissions.has(permission));
    if (missingPermissions.length) {
      const error = `missing required permission${missingPermissions.length === 1 ? '' : 's'}: ${missingPermissions.join(', ')}`;
      const failed = transition({ ...action, error, failureCategory: 'permission' }, 'failed', { error, failureCategory: 'permission' });
      this.actions.set(actionId, failed);
      return { ok: false, error, action: failed, failureCategory: 'permission' };
    }
    const tool = this.getTool(action.toolId);
    if (!tool) {
      const failed = transition({ ...action, error: 'tool implementation is unavailable', failureCategory: 'validation' }, 'failed', { error: 'tool implementation is unavailable', failureCategory: 'validation' });
      this.actions.set(actionId, failed);
      return { ok: false, error: failed.error, action: failed };
    }
    const contract = action.toolContract || normalizeToolContract(tool);
    const inputErrors = schemaErrors(action.input, contract.inputSchema, 'input');
    if (inputErrors.length) {
      const error = inputErrors.join('; ');
      const failed = transition({ ...action, toolContract: contract, error, failureCategory: 'validation' }, 'failed', { error, failureCategory: 'validation' });
      this.actions.set(actionId, failed);
      return { ok: false, error, action: failed };
    }
    this.activeExecutions.add(actionId);
    const started = transition({ ...action, toolContract: contract, externalSideEffect: action.externalSideEffect ?? contract.externalSideEffect }, 'started');
    this.actions.set(actionId, started);
    const timeoutMs = boundedTimeout(contract.timeoutMs || tool.timeoutMs);
    const controller = new AbortController();
    let timedOut = false;
    let timeoutReject;
    let abortReject;
    const timeoutPromise = new Promise((_, reject) => { timeoutReject = reject; });
    const abortPromise = new Promise((_, reject) => { abortReject = reject; });
    const relayAbort = () => {
      controller.abort();
      abortReject(abortError());
    };
    if (signal?.aborted) relayAbort();
    signal?.addEventListener('abort', relayAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      timeoutReject(Object.assign(new Error(`tool timed out after ${timeoutMs}ms`), { name: 'TimeoutError', category: 'timeout' }));
    }, timeoutMs);
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => tool.execute(action.input, { signal: controller.signal, actionId, idempotencyKey: action.idempotencyKey, risk: action.risk, timeoutMs, permissions: [...grantedPermissions] })),
        timeoutPromise,
        abortPromise
      ]);
      if (timedOut) throw Object.assign(new Error(`tool timed out after ${timeoutMs}ms`), { name: 'TimeoutError', category: 'timeout' });
      if (signal?.aborted || controller.signal.aborted) {
        const cancelled = transition({ ...started, result, error: 'action cancelled' }, 'cancelled', { reason: 'abort signal', failureCategory: 'user-cancellation' });
        this.actions.set(actionId, cancelled);
        return { ok: false, error: 'cancelled', result, cancelled: true, action: cancelled };
      }
      if (result?.externalSideEffect === true && started.externalSideEffect !== true) throw Object.assign(new Error('tool result exceeded its declared side-effect boundary'), { category: 'security' });
      if (result && typeof result === 'object' && result.ok === false) {
        const failure = clean(result.error || 'tool reported an unsuccessful result');
        const cancelled = result.cancelled === true;
        const nextStatus = cancelled ? 'cancelled' : 'failed';
        const failureCategory = result.failureCategory || (cancelled ? 'user-cancellation' : 'tool');
        const next = transition({ ...started, result, error: failure, failureCategory }, nextStatus, { error: failure, reason: cancelled ? 'tool reported cancellation' : undefined, failureCategory });
        this.actions.set(actionId, next);
        return { ok: false, error: failure, result, cancelled, action: next };
      }
      const outputErrors = schemaErrors(result, contract.outputSchema, 'result');
      if (outputErrors.length) throw Object.assign(new Error(outputErrors.join('; ')), { category: 'validation' });
      const completed = transition({ ...started, result }, 'completed');
      this.actions.set(actionId, completed);
      return { ok: true, result, action: completed };
    } catch (error) {
      const cancelled = error?.name === 'AbortError' || signal?.aborted;
      const failure = clean(error?.message || error);
      const failureCategory = timedOut ? 'timeout' : (cancelled ? 'user-cancellation' : (error?.category || 'tool'));
      const status = cancelled ? 'cancelled' : 'failed';
      const next = transition({ ...started, error: failure, failureCategory }, status, { error: failure, failureCategory });
      this.actions.set(actionId, next);
      return { ok: false, error: failure, result: error?.result || null, cancelled, timeout: timedOut, action: next };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relayAbort);
      this.activeExecutions.delete(actionId);
    }
  }

  audit() {
    return [...this.actions.values()].map((action) => ({ ...action, audit: [...action.audit] }));
  }
}

export function createLocalAgencyTools({ store } = {}) {
  return [
    {
      id: 'memory.search',
      name: 'Search local memory',
      purpose: 'Read active, retention-eligible memories within the current project scope.',
      inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer', maximum: 20 } } },
      outputSchema: { type: 'object', required: ['records'] },
      requiredPermissions: ['memory.read'],
      sideEffects: ['none-external'],
      timeoutMs: 5_000,
      retryPolicy: { maxAttempts: 1, retryableErrors: [] },
      verification: 'records are returned through the store search boundary',
      risk: 'read-only',
      execute: async (input) => store?.searchMemories(input.query || '', { limit: input.limit || 5 }) || { records: [] },
      preview: (input) => ({ operation: 'read local memory', query: input.query || '' })
    },
    {
      id: 'memory.export',
      name: 'Export local backup',
      purpose: 'Prepare a checksummed local backup without transmitting it.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', required: ['format', 'checksum'] },
      requiredPermissions: ['memory.export'],
      sideEffects: ['local-export-preparation'],
      timeoutMs: 10_000,
      retryPolicy: { maxAttempts: 1, retryableErrors: [] },
      verification: 'backup envelope contains a checksum and required collections',
      risk: 'reversible',
      execute: async () => store?.exportSnapshot() || null,
      preview: () => ({ operation: 'prepare local JSON export' })
    }
  ];
}
