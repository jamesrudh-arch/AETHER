import { createId, nowIso } from './id.js';

export const ACTION_CLASSES = Object.freeze(['read-only', 'reversible', 'consequential', 'irreversible']);
export const ACTION_STATUSES = Object.freeze(['proposed', 'awaiting-approval', 'approved', 'rejected', 'started', 'completed', 'failed', 'cancelled']);

function clean(value) {
  return String(value ?? '').trim();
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
  return { valid: errors.length === 0, errors };
}

export function createActionProposal({ tool, input = {}, reason = '', context = {}, now = nowIso() } = {}) {
  if (!tool) throw new Error('A tool is required to create an action proposal');
  const requiresApproval = actionRequiresApproval(tool.risk);
  return {
    id: createId('action'),
    toolId: tool.id,
    toolName: tool.name,
    risk: tool.risk,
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
    this.clock = clock;
    for (const tool of tools) this.registerTool(tool);
  }

  registerTool(tool) {
    const validation = validateTool(tool);
    if (!validation.valid) throw new Error(`Invalid tool: ${validation.errors.join('; ')}`);
    this.tools.set(tool.id, { ...tool });
    return tool;
  }

  getTool(toolId) {
    return this.tools.get(toolId) || null;
  }

  propose(toolId, input = {}, options = {}) {
    const tool = this.getTool(toolId);
    if (!tool) return { ok: false, error: `Unknown tool ${toolId}` };
    const action = createActionProposal({ tool, input, reason: options.reason, context: options.context, now: this.clock() });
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
    this.actions.set(action.id, { ...action });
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

  async execute(actionId, { signal } = {}) {
    const action = this.getAction(actionId);
    if (!action) return { ok: false, error: 'unknown action' };
    if (action.requiresApproval && action.status !== 'approved') return { ok: false, error: 'approval required', action };
    if (!action.requiresApproval && !['proposed', 'approved'].includes(action.status)) return { ok: false, error: `action is ${action.status}`, action };
    if (signal?.aborted) return { ok: false, error: 'cancelled before start', action: transition(action, 'cancelled') };
    const started = transition(action, 'started');
    this.actions.set(actionId, started);
    const tool = this.getTool(action.toolId);
    try {
      const result = await tool.execute(action.input, { signal, actionId, risk: action.risk });
      if (signal?.aborted) {
        const cancelled = transition({ ...started, result }, 'cancelled', { reason: 'abort signal' });
        this.actions.set(actionId, cancelled);
        return { ok: false, error: 'cancelled', result, cancelled: true, action: cancelled };
      }
      if (result && typeof result === 'object' && result.ok === false) {
        const failure = clean(result.error || 'tool reported an unsuccessful result');
        const cancelled = result.cancelled === true;
        const nextStatus = cancelled ? 'cancelled' : 'failed';
        const next = transition({ ...started, result, error: failure }, nextStatus, { error: failure, reason: cancelled ? 'tool reported cancellation' : undefined });
        this.actions.set(actionId, next);
        return { ok: false, error: failure, result, cancelled, action: next };
      }
      const completed = transition({ ...started, result }, 'completed');
      this.actions.set(actionId, completed);
      return { ok: true, result, action: completed };
    } catch (error) {
      const failed = transition({ ...started, error: clean(error.message || error) }, 'failed', { error: clean(error.message || error) });
      this.actions.set(actionId, failed);
      return { ok: false, error: failed.error, result: error?.result || null, cancelled: error?.name === 'AbortError', action: failed };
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
      risk: 'read-only',
      execute: async (input) => store?.searchMemories(input.query || '', { limit: input.limit || 5 }) || { records: [] },
      preview: (input) => ({ operation: 'read local memory', query: input.query || '' })
    },
    {
      id: 'memory.export',
      name: 'Export local backup',
      risk: 'reversible',
      execute: async () => store?.exportSnapshot() || null,
      preview: () => ({ operation: 'prepare local JSON export' })
    }
  ];
}
