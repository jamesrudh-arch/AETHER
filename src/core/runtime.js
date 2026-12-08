export const RUNTIME_STATES = Object.freeze([
  'IDLE',
  'LISTENING',
  'THINKING',
  'SPEAKING',
  'OBSERVING',
  'PROCESSING',
  'INTERRUPTED',
  'REACTING',
  'ERROR',
  'UNAVAILABLE',
  'DISCONNECTED'
]);

const transitions = {
  IDLE: ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'OBSERVING', 'PROCESSING', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  LISTENING: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'PROCESSING', 'INTERRUPTED', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  THINKING: ['IDLE', 'LISTENING', 'SPEAKING', 'OBSERVING', 'PROCESSING', 'INTERRUPTED', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  SPEAKING: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'PROCESSING', 'INTERRUPTED', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  OBSERVING: ['IDLE', 'LISTENING', 'THINKING', 'PROCESSING', 'INTERRUPTED', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  PROCESSING: ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'OBSERVING', 'INTERRUPTED', 'REACTING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  INTERRUPTED: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'PROCESSING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  REACTING: ['IDLE', 'LISTENING', 'THINKING', 'SPEAKING', 'OBSERVING', 'PROCESSING', 'ERROR', 'UNAVAILABLE', 'DISCONNECTED'],
  ERROR: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'PROCESSING', 'UNAVAILABLE', 'DISCONNECTED'],
  UNAVAILABLE: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'PROCESSING', 'ERROR', 'DISCONNECTED'],
  DISCONNECTED: ['IDLE', 'LISTENING', 'THINKING', 'OBSERVING', 'ERROR', 'UNAVAILABLE']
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
