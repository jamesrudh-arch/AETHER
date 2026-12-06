import { createId, nowIso } from './id.js';

export const PLAN_STATUSES = Object.freeze(['draft', 'awaiting-approval', 'approved', 'in-progress', 'blocked', 'needs-recovery', 'completed', 'cancelled']);
export const STEP_STATUSES = Object.freeze(['pending', 'in-progress', 'blocked', 'failed', 'completed', 'skipped']);
export const RISK_LEVELS = Object.freeze(['read-only', 'reversible', 'consequential', 'irreversible']);

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function unique(values) {
  return [...new Set(values.map(clean).filter(Boolean))];
}

function inferRequirements(objective) {
  const requirements = [];
  const must = objective.match(/\b(?:must|need to|required to)\s+(.+?)(?:[.!?]|$)/i);
  if (must) requirements.push(must[1]);
  const constraints = objective.match(/\b(?:without|within|before|by)\s+(.+?)(?:[.!?]|$)/i);
  if (constraints) requirements.push(`Respect constraint: ${constraints[0].trim()}`);
  return unique(requirements);
}

function inferSubject(objective) {
  return clean(objective.replace(/^(please\s+)?(help me|i want to|i need to|plan|create a plan to|break down)\s*/i, '')) || 'the requested outcome';
}

function step(title, detail, risk, dependencies = [], criteria = '') {
  return {
    id: createId('step'),
    order: 0,
    title,
    detail,
    risk,
    dependencies,
    status: 'pending',
    completionCriteria: criteria || `${title} has an observable result`,
    result: null,
    failure: null,
    startedAt: null,
    completedAt: null
  };
}

export function createPlan({ objective, context = {}, requirements = [], constraints = [], tools = [], alternatives = [] } = {}) {
  const cleanObjective = clean(objective);
  if (!cleanObjective) throw new Error('A plan objective is required');
  const subject = inferSubject(cleanObjective);
  const discoveredRequirements = unique([...requirements, ...inferRequirements(cleanObjective)]);
  const discoveredConstraints = unique([...constraints]);
  const steps = [
    step('Clarify the desired outcome', `Translate “${subject}” into a measurable result and identify unanswered questions.`, 'read-only', [], 'Outcome and open questions are written down.'),
    step('Gather inputs and constraints', 'Collect only the information and permissions needed for the next step.', 'read-only', [], 'Required inputs are listed with their sources.'),
    step(`Prepare a reversible path for ${subject}`, 'Draft the smallest useful operation before proposing anything consequential.', 'reversible', [], 'A dry-run or reversible proposal is available.'),
    step('Validate the result', 'Compare the observed outcome with the completion criteria and record failures or follow-up work.', 'read-only', [], 'Evidence supports completion or a recovery path is recorded.')
  ];
  steps[1].dependencies = [steps[0].id];
  steps[2].dependencies = [steps[1].id];
  steps[3].dependencies = [steps[2].id];
  steps.forEach((item, index) => { item.order = index + 1; });
  const plan = {
    id: createId('plan'),
    title: `Plan: ${subject}`,
    objective: cleanObjective,
    outcome: `A verified result for ${subject}`,
    status: 'draft',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    requirements: discoveredRequirements,
    constraints: discoveredConstraints,
    context: { ...context },
    tools: unique(tools),
    steps,
    dependencies: steps.flatMap((item) => item.dependencies.map((dependency) => ({ stepId: item.id, dependsOn: dependency }))),
    resources: {
      estimatedSteps: steps.length,
      estimatedEffort: 'unknown until inputs are inspected',
      requiredTools: unique(tools),
      network: 'not required for the planning record'
    },
    risks: [
      { id: createId('risk'), level: 'medium', description: 'The objective may omit requirements or constraints.', mitigation: 'Clarify the outcome before execution.' },
      { id: createId('risk'), level: 'high', description: 'A later step could affect external state if a tool is connected.', mitigation: 'Require an approval token immediately before the action.' }
    ],
    alternatives: alternatives.length ? alternatives : [{ id: createId('alt'), title: 'Smallest reversible path', detail: 'Complete a dry-run or local preview before any consequential operation.', selected: true }],
    completionCriteria: [`The stated outcome is observable: ${`A verified result for ${subject}`}`, 'Each completed step has a result or evidence reference.', 'Unresolved uncertainty and failures are recorded.'],
    approval: {
      status: 'not-requested',
      requiredFor: ['consequential', 'irreversible'],
      token: null,
      requestedAt: null,
      grantedAt: null,
      grantedBy: null
    },
    evaluation: {
      status: 'pending',
      confidence: 0,
      warnings: ['The plan is a proposal until inputs and constraints are confirmed.'],
      checkedAt: null
    }
  };
  return plan;
}

export function createPlanFromModelDecision({ objective, decision, context = {}, provenance = null } = {}) {
  const base = createPlan({ objective, context, constraints: decision?.constraints || [], tools: ['plan.execute'] });
  const sourceSteps = Array.isArray(decision?.steps) ? decision.steps.slice(0, 32) : [];
  if (!sourceSteps.length) throw new Error('A model plan must contain at least one step');
  const ids = sourceSteps.map(() => createId('step'));
  const steps = sourceSteps.map((item, index) => {
    const dependencies = (Array.isArray(item.dependsOn) && item.dependsOn.length ? item.dependsOn : (index ? [index - 1] : []))
      .filter((dependency) => Number.isInteger(dependency) && dependency >= 0 && dependency < ids.length && dependency !== index)
      .map((dependency) => ids[dependency]);
    const title = clean(item.title) || `Model-proposed step ${index + 1}`;
    return {
      id: ids[index],
      order: index + 1,
      title,
      detail: clean(item.detail),
      risk: RISK_LEVELS.includes(item.risk) ? item.risk : 'reversible',
      dependencies,
      status: 'pending',
      completionCriteria: clean(item.completionCriteria) || `${title} has an observable result`,
      result: null,
      failure: null,
      startedAt: null,
      completedAt: null
    };
  });
  const outcome = clean(decision.outcome) || `A verified result for ${clean(objective)}`;
  const completionCriteria = unique([...(decision.completionCriteria || []), `The stated outcome is observable: ${outcome}`, 'Each completed step has a result or evidence reference.', 'Unresolved uncertainty and failures are recorded.']);
  return {
    ...base,
    title: `Model proposal: ${clean(objective).slice(0, 72)}`,
    outcome,
    constraints: unique(decision.constraints || []),
    steps,
    dependencies: steps.flatMap((item) => item.dependencies.map((dependency) => ({ stepId: item.id, dependsOn: dependency }))),
    resources: { ...base.resources, estimatedSteps: steps.length, requiredTools: ['plan.execute'], network: 'not required for the local preparation runner' },
    completionCriteria,
    generatedBy: 'model-decision',
    modelProvenance: provenance || null,
    approval: { ...base.approval, requiredFor: ['consequential', 'irreversible'] },
    evaluation: { ...base.evaluation, warnings: ['This plan was proposed by the selected model and still requires deterministic validation and explicit user approval.'] }
  };
}

export function validatePlan(plan) {
  const errors = [];
  if (!plan?.objective?.trim()) errors.push('objective is required');
  if (!Array.isArray(plan?.steps) || !plan.steps.length) errors.push('at least one step is required');
  const ids = new Set((plan?.steps || []).map((item) => item.id));
  for (const stepItem of plan?.steps || []) {
    if (!stepItem.title?.trim()) errors.push(`step ${stepItem.id || 'unknown'} has no title`);
    for (const dependency of stepItem.dependencies || []) if (!ids.has(dependency)) errors.push(`step ${stepItem.id} depends on missing step ${dependency}`);
    if (!STEP_STATUSES.includes(stepItem.status)) errors.push(`step ${stepItem.id} has invalid status ${stepItem.status}`);
  }
  for (const dependency of plan?.dependencies || []) {
    if (!ids.has(dependency.stepId) || !ids.has(dependency.dependsOn)) errors.push('plan dependency references a missing step');
  }
  if (!Array.isArray(plan?.completionCriteria) || !plan.completionCriteria.length) errors.push('completion criteria are required');
  if (!PLAN_STATUSES.includes(plan?.status)) errors.push(`invalid plan status ${plan?.status}`);
  return { valid: errors.length === 0, errors };
}

export function editPlan(plan, patch = {}) {
  const next = {
    ...plan,
    ...patch,
    requirements: patch.requirements ? unique(patch.requirements) : plan.requirements,
    constraints: patch.constraints ? unique(patch.constraints) : plan.constraints,
    updatedAt: nowIso()
  };
  const validation = validatePlan(next);
  return { plan: next, validation };
}

export function updatePlanStep(plan, stepId, patch = {}) {
  const steps = plan.steps.map((item) => item.id === stepId ? { ...item, ...patch } : item);
  const next = { ...plan, steps, updatedAt: nowIso() };
  next.dependencies = steps.flatMap((item) => (item.dependencies || []).map((dependency) => ({ stepId: item.id, dependsOn: dependency })));
  const validation = validatePlan(next);
  return { plan: next, validation };
}

export function planProgress(plan) {
  const steps = plan?.steps || [];
  const completed = steps.filter((item) => item.status === 'completed').length;
  const failed = steps.filter((item) => item.status === 'failed' || item.status === 'blocked').length;
  return {
    completed,
    total: steps.length,
    failed,
    ratio: steps.length ? completed / steps.length : 0,
    status: failed ? 'needs-recovery' : completed === steps.length && steps.length ? 'completed' : 'in-progress'
  };
}

export function recoverPlan(plan, stepId, failure, { strategy = 'retry' } = {}) {
  const stepItem = plan.steps.find((item) => item.id === stepId);
  if (!stepItem) return { plan, ok: false, error: `unknown step ${stepId}` };
  const recovery = strategy === 'skip' ? 'skipped' : strategy === 'cancel' ? 'cancelled' : 'retry';
  const updatedStep = {
    ...stepItem,
    status: recovery === 'skipped' ? 'skipped' : recovery === 'cancelled' ? 'blocked' : 'pending',
    failure: { message: clean(failure?.message || failure || 'Step failed'), recordedAt: nowIso(), recovery },
    result: null
  };
  const steps = plan.steps.map((item) => item.id === stepId ? updatedStep : item);
  const next = { ...plan, steps, status: recovery === 'cancelled' ? 'cancelled' : 'needs-recovery', updatedAt: nowIso() };
  return { plan: next, ok: true, recovery };
}

export function requestPlanApproval(plan, { token = createId('approval'), by = 'user' } = {}) {
  const next = {
    ...plan,
    status: 'awaiting-approval',
    updatedAt: nowIso(),
    approval: { ...plan.approval, status: 'requested', token, requestedAt: nowIso(), grantedAt: null, grantedBy: null, requestedBy: by }
  };
  return next;
}

export function approvePlan(plan, token, { by = 'user' } = {}) {
  if (!plan?.approval?.token || plan.approval.token !== token) return { plan, ok: false, error: 'approval token mismatch' };
  return {
    ok: true,
    plan: {
      ...plan,
      status: 'approved',
      updatedAt: nowIso(),
      approval: { ...plan.approval, status: 'granted', grantedAt: nowIso(), grantedBy: by }
    }
  };
}
