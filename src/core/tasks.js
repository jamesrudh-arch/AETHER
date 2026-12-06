import { createId, nowIso } from './id.js';
import { validatePlan } from './planner.js';

export const TASK_LIMITS = Object.freeze({ maxSteps: 32, maxDurationMs: 30_000 });

export const TASK_STATUSES = Object.freeze([
  'proposed',
  'planned',
  'ready',
  'awaiting-approval',
  'approved',
  'running',
  'verifying',
  'completed',
  'failed',
  'needs-recovery',
  'cancelled',
  'rejected'
]);

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function abortError() {
  return Object.assign(new Error('task execution cancelled'), { name: 'AbortError' });
}

function stepResult(step, { plan, context = {} } = {}) {
  const subject = clean(plan?.outcome || plan?.objective || 'the requested outcome');
  if (step.order === 1) {
    return {
      kind: 'outcome-definition',
      externalSideEffect: false,
      objective: plan.objective,
      outcome: subject,
      completionCriteria: [...(plan.completionCriteria || [])],
      unresolvedQuestions: [...(plan.requirements || [])]
    };
  }
  if (step.order === 2) {
    return {
      kind: 'input-inventory',
      externalSideEffect: false,
      requirements: [...(plan.requirements || [])],
      constraints: [...(plan.constraints || [])],
      contextKeys: Object.keys(context),
      requiredTools: [...(plan.tools || [])]
    };
  }
  if (step.order === 3) {
    return {
      kind: 'reversible-execution-record',
      executionMode: 'local-plan-runner',
      externalSideEffect: false,
      networkUsed: false,
      plannedTools: [...(plan.tools || [])],
      reversible: true
    };
  }
  if (step.order === 4) {
    return {
      kind: 'local-verification-preparation',
      externalSideEffect: false,
      checks: ['all declared dependencies completed', 'each step has an output', 'no external side effect was attempted'],
      outcome: subject
    };
  }
  return {
    kind: 'local-plan-step',
    executionMode: 'local-plan-runner',
    externalSideEffect: false,
    detail: clean(step.detail || step.title)
  };
}

function dependenciesReady(step, completed) {
  return (step.dependencies || []).every((dependency) => completed.has(dependency));
}

export function verifyTaskExecution(plan, outputs = []) {
  const outputIds = new Set(outputs.map((output) => output.stepId));
  const checks = [
    { id: 'plan-valid', ok: validatePlan(plan).valid, detail: 'Plan schema and dependency references are valid.' },
    { id: 'all-steps-output', ok: outputs.length === plan.steps.length && plan.steps.every((step) => outputIds.has(step.id)), detail: 'Every plan step produced a local execution output.' },
    { id: 'dependencies-complete', ok: plan.steps.every((step) => dependenciesReady(step, outputIds)), detail: 'Every step dependency was completed before its dependent step.' },
    { id: 'no-external-side-effect', ok: outputs.every((output) => output.result?.externalSideEffect === false), detail: 'The local runner performed no external side effect.' }
  ];
  return {
    ok: checks.every((check) => check.ok),
    status: checks.every((check) => check.ok) ? 'verified' : 'failed',
    checks,
    checkedAt: nowIso()
  };
}

/**
 * Execute the safe portion of a plan inside AETHER itself.
 *
 * This is deliberately not a claim that the user's arbitrary objective was
 * completed. It runs the plan's bounded local preparation and verification
 * steps, records outputs, and refuses to cross an external side-effect
 * boundary. Connected tools must be added through AgencyEngine separately.
 */
export async function executePlanLocally(plan, {
  taskId = null,
  context = {},
  signal,
  onStep,
  stepExecutor = stepResult,
  yieldBetweenSteps = true,
  maxSteps = TASK_LIMITS.maxSteps,
  maxDurationMs = TASK_LIMITS.maxDurationMs,
  clock = nowIso
} = {}) {
  const validation = validatePlan(plan);
  if (!validation.valid) return { ok: false, status: 'failed', error: validation.errors.join('; '), failureCategory: 'validation', validation };
  const boundedMaxSteps = Number.isInteger(maxSteps) ? Math.max(1, Math.min(TASK_LIMITS.maxSteps, maxSteps)) : TASK_LIMITS.maxSteps;
  const boundedMaxDurationMs = Number.isFinite(maxDurationMs) ? Math.max(1, Math.min(120_000, Math.floor(maxDurationMs))) : TASK_LIMITS.maxDurationMs;
  if (plan.steps.length > boundedMaxSteps) return { ok: false, status: 'failed', error: `task exceeds the ${boundedMaxSteps}-step safety budget`, failureCategory: 'resource', taskId };
  const runId = createId('task-run');
  const outputs = [];
  const completed = new Set();
  const startedAt = clock();
  const startedMs = Date.now();
  const yieldDelayMs = typeof yieldBetweenSteps === 'number'
    ? Math.max(0, Math.min(500, Math.floor(yieldBetweenSteps)))
    : yieldBetweenSteps ? 0 : null;

  for (const step of [...plan.steps].sort((a, b) => a.order - b.order)) {
    if (Date.now() - startedMs >= boundedMaxDurationMs) return { ok: false, status: 'needs-recovery', runId, taskId, outputs, nextStepId: step.id, startedAt, endedAt: clock(), error: `task exceeded the ${boundedMaxDurationMs}ms safety deadline`, failureCategory: 'resource' };
    if (signal?.aborted) return { ok: false, status: 'cancelled', cancelled: true, runId, taskId, outputs, nextStepId: step.id, startedAt, endedAt: clock(), error: abortError().message, failureCategory: 'user-cancellation' };
    if (!dependenciesReady(step, completed)) {
      const error = `step ${step.id} cannot run before its dependencies`;
      await onStep?.({ phase: 'failed', runId, taskId, step, error, at: clock() });
      return { ok: false, status: 'needs-recovery', runId, taskId, outputs, nextStepId: step.id, startedAt, endedAt: clock(), error, failureCategory: 'validation' };
    }
    const stepStartedAt = clock();
    const stepStartedMs = Date.now();
    await onStep?.({ phase: 'started', runId, taskId, step, at: stepStartedAt });
    try {
      const result = await stepExecutor(step, { plan, taskId, context, outputs, signal });
      if (signal?.aborted) throw abortError();
      if (!result || typeof result !== 'object') throw new Error('local step returned no structured result');
      if (result.externalSideEffect !== false) throw Object.assign(new Error('local task runner rejected a step without externalSideEffect: false'), { category: 'security' });
      if (Date.now() - startedMs >= boundedMaxDurationMs) throw Object.assign(new Error(`task exceeded the ${boundedMaxDurationMs}ms safety deadline`), { category: 'resource' });
      const output = { id: createId('task-output'), runId, taskId, stepId: step.id, at: clock(), durationMs: Math.max(0, Date.now() - stepStartedMs), result };
      outputs.push(output);
      completed.add(step.id);
      await onStep?.({ phase: 'completed', runId, taskId, step, output, at: output.at });
    } catch (error) {
      const cancelled = error?.name === 'AbortError' || signal?.aborted;
      const status = cancelled ? 'cancelled' : 'needs-recovery';
      const failureCategory = cancelled ? 'user-cancellation' : (error?.category || 'internal');
      await onStep?.({ phase: cancelled ? 'cancelled' : 'failed', runId, taskId, step, error: clean(error?.message || error), failureCategory, at: clock() });
      return { ok: false, status, cancelled, runId, taskId, outputs, nextStepId: step.id, startedAt, endedAt: clock(), error: clean(error?.message || error), failureCategory };
    }
    if (yieldDelayMs !== null) await new Promise((resolve) => setTimeout(resolve, yieldDelayMs));
  }

  const verification = verifyTaskExecution(plan, outputs);
  await onStep?.({ phase: 'verifying', runId, taskId, verification, at: verification.checkedAt });
  return {
    ok: verification.ok,
    status: verification.ok ? 'completed' : 'needs-recovery',
    runId,
    taskId,
    outputs,
    verification,
    limits: { maxSteps: boundedMaxSteps, maxDurationMs: boundedMaxDurationMs },
    executionMode: 'local-plan-runner',
    externalSideEffect: false,
    startedAt,
    endedAt: clock(),
    error: verification.ok ? null : 'local task verification failed'
  };
}

export function createTaskCheckpoint({ taskId, planId, status = 'proposed', stepId = null, runId = null, outputs = [], verification = null, error = null, now = nowIso() } = {}) {
  if (!taskId || !planId) throw new Error('task and plan identifiers are required');
  if (!TASK_STATUSES.includes(status)) throw new Error(`invalid task status ${status}`);
  return {
    taskId,
    planId,
    runId,
    status,
    currentStepId: stepId,
    outputs: [...outputs],
    verification,
    error: error ? clean(error) : null,
    updatedAt: now
  };
}
