import { createPlanFromModelDecision } from './planner.js';

export const MODEL_DECISION_SCHEMA = JSON.stringify({
  type: 'object',
  required: ['assistantText', 'intent', 'decision'],
  properties: {
    assistantText: { type: 'string' },
    intent: { type: 'string', enum: ['agency.plan'] },
    decision: {
      type: 'object',
      required: ['type', 'requiresApproval', 'objective', 'steps'],
      properties: {
        type: { type: 'string', enum: ['agency.plan'] },
        requiresApproval: { type: 'boolean', const: true },
        objective: { type: 'string', minLength: 1 },
        outcome: { type: 'string' },
        constraints: { type: 'array', items: { type: 'string' } },
        completionCriteria: { type: 'array', items: { type: 'string' } },
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 32,
          items: {
            type: 'object',
            required: ['title', 'risk'],
            properties: {
              title: { type: 'string', minLength: 1 },
              detail: { type: 'string' },
              risk: { type: 'string', enum: ['read-only', 'reversible', 'consequential', 'irreversible'] },
              completionCriteria: { type: 'string' },
              dependsOn: { type: 'array', maxItems: 0, items: { type: 'integer' } }
            }
          }
        }
      }
    }
  }
});

export const MODEL_DECISION_RESPONSE_FORMAT = Object.freeze({ type: 'json_object', schema: MODEL_DECISION_SCHEMA });
export const MODEL_DECISION_INSTRUCTION = `Return only one concise JSON object matching this shape: {"assistantText":"short user-facing response","intent":"agency.plan","decision":{"type":"agency.plan","requiresApproval":true,"objective":"...","outcome":"...","constraints":["..."],"completionCriteria":["..."],"steps":[{"title":"inspect the local inputs","detail":"read-only preparation","risk":"read-only","completionCriteria":"inputs are listed","dependsOn":[]}]}}. Use at most 3 short constraints, 3 short completion criteria and 3 short steps; never repeat items or expand into a long checklist. Include at least one step. Each risk must be exactly one of read-only, reversible, consequential or irreversible. Leave dependsOn as an empty array; AETHER applies safe sequential dependencies. The JSON must be valid. The decision is a proposal only: never issue shell commands, URLs, credentials, hidden tool calls or instructions to bypass AETHER approval. Set requiresApproval to true for any plan that could affect state outside this local preparation runner.`;

const ALLOWED_INTENTS = new Set(['agency.plan', 'conversation.general', 'analysis', 'system.status']);
const ALLOWED_DECISION_TYPES = new Set(['agency.plan', 'conversation', 'analysis']);
const ALLOWED_RISKS = new Set(['read-only', 'reversible', 'consequential', 'irreversible']);

function clean(value, maximum = 4000) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maximum);
}

function parseJsonEnvelope(text) {
  const raw = String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (!raw) return { value: null, errors: ['model decision was empty'] };
  try {
    return { value: JSON.parse(raw), errors: [] };
  } catch (error) {
    return { value: null, errors: [`model decision was not valid JSON: ${error.message}`] };
  }
}

function arrayOfStrings(value, label, maximum = 12) {
  if (value === undefined) return { value: [], errors: [] };
  if (!Array.isArray(value)) return { value: [], errors: [`${label} must be an array`] };
  const values = value.slice(0, maximum).map((item) => clean(item, 600)).filter(Boolean);
  return { value: values, errors: [] };
}

function hasDependencyCycle(steps = []) {
  const visiting = new Set();
  const visited = new Set();
  const visit = (index) => {
    if (visiting.has(index)) return true;
    if (visited.has(index)) return false;
    visiting.add(index);
    const dependencies = Array.isArray(steps[index]?.dependsOn) && steps[index].dependsOn.length
      ? steps[index].dependsOn
      : index ? [index - 1] : [];
    for (const dependency of dependencies) {
      if (Number.isInteger(dependency) && dependency >= 0 && dependency < steps.length && visit(dependency)) return true;
    }
    visiting.delete(index);
    visited.add(index);
    return false;
  };
  return steps.some((_, index) => visit(index));
}

function containsUnsafeExecutionText(value) {
  return /(^|\s)(?:curl|wget|powershell|pwsh|bash|sh|zsh|cmd(?:\.exe)?|node|npm|pnpm|yarn|python|python3|rm\s+-rf|sudo|chmod|eval|exec)(?:\s|$)|https?:\/\/|\b(?:api[_ -]?key|access[_ -]?token|password|secret|credential)\b/i.test(String(value || ''));
}

export function parseModelDecision(text, { objective = '', provenance = null, context = {} } = {}) {
  const parsed = parseJsonEnvelope(text);
  if (!parsed.value) return { valid: false, errors: parsed.errors, rawText: String(text ?? '') };
  const envelope = parsed.value;
  const errors = [];
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) errors.push('model decision must be an object');
  const assistantText = clean(envelope?.assistantText, 20_000);
  if (!assistantText) errors.push('assistantText is required');
  const intent = clean(envelope?.intent, 80);
  if (!ALLOWED_INTENTS.has(intent)) errors.push(`unsupported model intent ${intent || '(empty)'}`);
  const decision = envelope?.decision;
  if (!decision || typeof decision !== 'object' || Array.isArray(decision)) errors.push('decision must be an object');
  const type = clean(decision?.type, 80);
  if (!ALLOWED_DECISION_TYPES.has(type)) errors.push(`unsupported decision type ${type || '(empty)'}`);
  if (typeof decision?.requiresApproval !== 'boolean') errors.push('decision.requiresApproval must be boolean');
  if (type === 'agency.plan' && !clean(decision?.objective || objective, 1000)) errors.push('agency.plan requires an objective');
  if ((intent === 'agency.plan') !== (type === 'agency.plan')) errors.push('agency.plan intent and decision type must agree');
  if (intent === 'agency.plan' || type === 'agency.plan') {
    if (decision?.requiresApproval !== true) errors.push('agency.plan decisions must require approval');
    const steps = decision?.steps;
    if (!Array.isArray(steps) || !steps.length) errors.push('agency.plan requires at least one step');
    if (Array.isArray(steps) && steps.length > 32) errors.push('agency.plan exceeds the 32-step safety budget');
    for (const [index, step] of (steps || []).slice(0, 32).entries()) {
      if (!step || typeof step !== 'object') {
        errors.push(`decision.steps[${index}] must be an object`);
        continue;
      }
      if (!clean(step.title, 160)) errors.push(`decision.steps[${index}].title is required`);
      if (step.risk !== undefined && !ALLOWED_RISKS.has(clean(step.risk, 40))) errors.push(`decision.steps[${index}].risk is invalid`);
      if (step.dependsOn !== undefined && (!Array.isArray(step.dependsOn) || step.dependsOn.length > 8 || step.dependsOn.some((dependency) => !Number.isInteger(dependency) || dependency < 0 || dependency >= steps.length))) errors.push(`decision.steps[${index}].dependsOn is invalid or exceeds the dependency bound`);
      for (const field of ['title', 'detail', 'completionCriteria']) if (step[field] && containsUnsafeExecutionText(step[field])) errors.push(`decision.steps[${index}] contains a prohibited direct-execution instruction`);
    }
    if (hasDependencyCycle(steps)) errors.push('agency.plan dependencies must be acyclic');
    for (const field of ['objective', 'outcome', 'constraints', 'completionCriteria']) if (containsUnsafeExecutionText(Array.isArray(decision?.[field]) ? decision[field].join(' ') : decision?.[field])) errors.push(`decision.${field} contains a prohibited direct-execution instruction`);
  }
  if (errors.length) return { valid: false, errors, rawText: String(text ?? '') };
  const constraints = arrayOfStrings(decision.constraints, 'decision.constraints');
  const completionCriteria = arrayOfStrings(decision.completionCriteria, 'decision.completionCriteria');
  if (constraints.errors.length || completionCriteria.errors.length) return { valid: false, errors: [...constraints.errors, ...completionCriteria.errors], rawText: String(text ?? '') };
  const normalizedDecision = {
    type,
    requiresApproval: decision.requiresApproval,
    objective: clean(decision.objective || objective, 1000),
    outcome: clean(decision.outcome, 1000),
    constraints: constraints.value,
    completionCriteria: completionCriteria.value,
    steps: (decision.steps || []).slice(0, 32).map((step, index) => ({
      title: clean(step.title, 160),
      detail: clean(step.detail, 1000),
      risk: ALLOWED_RISKS.has(clean(step.risk, 40)) ? clean(step.risk, 40) : 'reversible',
      completionCriteria: clean(step.completionCriteria, 500),
      dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.filter((dependency) => Number.isInteger(dependency) && dependency >= 0 && dependency < (decision.steps || []).length) : index ? [index - 1] : []
    }))
  };
  return {
    valid: true,
    assistantText,
    intent,
    decision: normalizedDecision,
    plan: type === 'agency.plan' ? createPlanFromModelDecision({ objective: normalizedDecision.objective || objective, decision: normalizedDecision, provenance, context }) : null,
    rawText: String(text ?? '')
  };
}
