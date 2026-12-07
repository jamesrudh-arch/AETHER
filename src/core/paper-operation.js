import { createPaperEvent, stateDigest, verifyAccountingInvariants } from './paper-engine.js';
import { assessMarketEvidence, generateSignal } from './strategy.js';
import { createPaperMonitor } from './monitoring.js';

export const PAPER_OPERATION_SCHEMA = 'aether.paper-operation.verification';
export const PAPER_OPERATION_SCHEMA_VERSION = 1;

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function safeEpoch(value) { return Number.isSafeInteger(value) && value >= 0; }

export class PaperOperationError extends Error {
  constructor(message, code = 'PAPER_OPERATION_INVALID') { super(message); this.name = 'PaperOperationError'; this.code = code; }
}

function wait(ms) {
  if (ms === 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runBoundedPaperOperation({
  engine,
  instrument,
  observationsByCycle = [],
  cycles = observationsByCycle.length,
  now = () => Date.now(),
  intervalMs = 0,
  minimumSources = 2,
  maxAgeMs = 30_000,
  maxSpreadBps = 100,
  minimumHistory = 3,
  thresholdBps = 25,
  operationId = 'paper-operation'
} = {}) {
  if (!engine || typeof engine.state !== 'function' || typeof engine.dispatch !== 'function') throw new PaperOperationError('an opened paper engine is required');
  if (typeof instrument !== 'string' || instrument.length < 1) throw new PaperOperationError('instrument is required');
  if (!Array.isArray(observationsByCycle)) throw new PaperOperationError('observationsByCycle must be an array');
  if (!Number.isInteger(cycles) || cycles < 1 || cycles > 100_000 || cycles !== observationsByCycle.length) throw new PaperOperationError('cycles must match the bounded observation schedule');
  if (!Number.isInteger(intervalMs) || intervalMs < 0 || intervalMs > 60_000) throw new PaperOperationError('intervalMs is invalid');
  if (typeof operationId !== 'string' || operationId.length < 1 || operationId.length > 100) throw new PaperOperationError('operationId is invalid');

  const monitor = createPaperMonitor({ engineId: engine.state()?.engineId || 'paper-engine', now });
  const history = [];
  const cycleReports = [];
  let previousRevision = engine.state()?.revision ?? -1;
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const cycleNow = now();
    if (!safeEpoch(cycleNow)) throw new PaperOperationError('now must return a safe epoch millisecond integer');
    const before = engine.state();
    if (!before || before.mode !== 'paper-only' || before.status !== 'running') throw new PaperOperationError('paper operation requires a running paper-only engine', 'PAPER_OPERATION_ENGINE_NOT_RUNNING');
    const cycleObservations = observationsByCycle[cycle];
    if (!Array.isArray(cycleObservations)) throw new PaperOperationError(`cycle ${cycle} observations must be an array`);
    const evidence = assessMarketEvidence({ observations: cycleObservations, instrument, nowMs: cycleNow, minimumSources, maxAgeMs, maxSpreadBps });
    const signal = generateSignal({ evidence, history, minimumHistory, thresholdBps });
    monitor.recordEvidence({ state: before, evidence, signal });
    for (let index = 0; index < cycleObservations.length; index += 1) {
      const observation = cycleObservations[index];
      const event = createPaperEvent({ type: 'market.observation', payload: { operationId, cycle, index, observation }, eventId: `${operationId}:observation:${cycle}:${index}`, occurredAtMs: cycleNow, actor: 'paper-operation-verifier' });
      try {
        const result = await engine.dispatch(event);
        monitor.record(event, result);
      } catch (error) {
        monitor.record(event, { error });
        return {
          schema: PAPER_OPERATION_SCHEMA,
          schemaVersion: PAPER_OPERATION_SCHEMA_VERSION,
          status: 'failed',
          evidenceClass: 'automated-bounded',
          externalContinuous: false,
          completedCycles: cycle,
          failedCycle: cycle,
          error: { code: error.code || 'PAPER_OPERATION_CYCLE_FAILED', message: error.message },
          monitor: monitor.snapshot({ state: engine.state() })
        };
      }
    }
    const after = engine.state();
    if (!after || after.revision < previousRevision) throw new PaperOperationError('engine revision moved backwards', 'PAPER_OPERATION_REVISION_NON_MONOTONIC');
    previousRevision = after.revision;
    if (!verifyAccountingInvariants(after).valid) throw new PaperOperationError('accounting invariant failed during operation', 'PAPER_OPERATION_ACCOUNTING_INVARIANT');
    if (evidence.state === 'ready') history.push({ instrument, state: evidence.state, mid: evidence.mid });
    cycleReports.push({ cycle, atMs: cycleNow, marketState: evidence.state, signal: signal.type, reason: signal.reason, revision: after.revision, stateDigest: stateDigest(after) });
    if (cycle < cycles - 1) await wait(intervalMs);
  }
  return {
    schema: PAPER_OPERATION_SCHEMA,
    schemaVersion: PAPER_OPERATION_SCHEMA_VERSION,
    status: 'completed',
    evidenceClass: 'automated-bounded',
    externalContinuous: false,
    completedCycles: cycles,
    cycleReports: clone(cycleReports),
    monitor: monitor.snapshot({ state: engine.state() })
  };
}
