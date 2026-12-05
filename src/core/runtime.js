export const RUNTIME_STATES = Object.freeze([
  'IDLE',
  'LISTENING',
  'THINKING',
  'SPEAKING',
  'INTERRUPTED',
  'REACTING',
  'ERROR',
  'DISCONNECTED'
]);

const transitions = {
  IDLE: ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'REACTING', 'ERROR', 'DISCONNECTED'],
  LISTENING: ['IDLE', 'LISTENING', 'THINKING', 'INTERRUPTED', 'REACTING', 'ERROR', 'DISCONNECTED'],
  THINKING: ['IDLE', 'LISTENING', 'SPEAKING', 'INTERRUPTED', 'REACTING', 'ERROR', 'DISCONNECTED'],
  SPEAKING: ['IDLE', 'LISTENING', 'THINKING', 'INTERRUPTED', 'REACTING', 'ERROR', 'DISCONNECTED'],
  INTERRUPTED: ['IDLE', 'LISTENING', 'THINKING', 'ERROR', 'DISCONNECTED'],
  REACTING: ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'ERROR', 'DISCONNECTED'],
  ERROR: ['IDLE', 'LISTENING', 'DISCONNECTED'],
  DISCONNECTED: ['IDLE', 'LISTENING', 'ERROR']
};

export function isRuntimeState(value) {
  return RUNTIME_STATES.includes(value);
}

export function canTransition(from, to) {
  if (!isRuntimeState(from) || !isRuntimeState(to)) return false;
  return transitions[from].includes(to);
}

export function transitionRuntimeState(from, to) {
  if (!isRuntimeState(to)) return { ok: false, from, to, reason: 'unknown runtime state' };
  if (!isRuntimeState(from)) return { ok: false, from, to, reason: 'unknown current runtime state' };
  if (!canTransition(from, to)) return { ok: false, from, to, reason: `transition ${from} → ${to} is not allowed` };
  return { ok: true, from, to, reason: 'allowed' };
}
