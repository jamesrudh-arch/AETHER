import { validateMarketObservation } from './market-data.js';

export const MARKET_STATES = Object.freeze(['insufficient', 'stale', 'conflicting', 'ready']);
export const SIGNAL_TYPES = Object.freeze(['BUY', 'SELL', 'NO_TRADE']);
export const NO_TRADE = 'NO_TRADE';

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function finitePositive(value) { return Number.isFinite(value) && value > 0; }
function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function mid(observation) { return (observation.bid + observation.ask) / 2; }
function bps(delta, reference) { return reference > 0 ? (delta / reference) * 10_000 : Infinity; }

export class StrategyError extends Error {
  constructor(message, code = 'STRATEGY_INVALID') { super(message); this.name = 'StrategyError'; this.code = code; }
}

export function assessMarketEvidence({
  observations = [],
  instrument,
  nowMs,
  minimumSources = 2,
  maxAgeMs = 30_000,
  maxSpreadBps = 100
} = {}) {
  const rejected = [];
  if (!Array.isArray(observations)) throw new StrategyError('observations must be an array');
  if (typeof instrument !== 'string' || instrument.length < 1 || instrument.length > 40) throw new StrategyError('instrument is required');
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) throw new StrategyError('nowMs must be a safe epoch millisecond integer');
  if (!Number.isInteger(minimumSources) || minimumSources < 1 || minimumSources > 16) throw new StrategyError('minimumSources is invalid');
  if (!Number.isFinite(maxAgeMs) || maxAgeMs < 0 || maxAgeMs > 86_400_000) throw new StrategyError('maxAgeMs is invalid');
  if (!Number.isFinite(maxSpreadBps) || maxSpreadBps < 0 || maxSpreadBps > 100_000) throw new StrategyError('maxSpreadBps is invalid');

  const matching = [];
  for (const observation of observations) {
    const validation = validateMarketObservation(observation);
    if (!validation.valid) {
      rejected.push({ observationKey: observation?.observationKey ?? null, reason: 'invalid', errors: validation.errors });
      continue;
    }
    if (observation.instrument !== instrument) continue;
    const ageMs = nowMs - observation.sourceTimestampMs;
    if (ageMs < 0) {
      rejected.push({ observationKey: observation.observationKey, reason: 'future' });
      continue;
    }
    if (ageMs > maxAgeMs) {
      rejected.push({ observationKey: observation.observationKey, reason: 'stale', ageMs });
      continue;
    }
    if (observation.quality !== 'trusted-provider') {
      rejected.push({ observationKey: observation.observationKey, reason: 'untrusted-quality' });
      continue;
    }
    matching.push({ observation: clone(observation), ageMs });
  }

  const uniqueBySource = new Map();
  let duplicateSourceConflict = false;
  for (const item of matching) {
    const previous = uniqueBySource.get(item.observation.providerId);
    if (previous) {
      const sourceSpreadBps = bps(Math.abs(mid(previous.observation) - mid(item.observation)), (mid(previous.observation) + mid(item.observation)) / 2);
      if (sourceSpreadBps > maxSpreadBps) duplicateSourceConflict = true;
      if (item.observation.sourceTimestampMs >= previous.observation.sourceTimestampMs) uniqueBySource.set(item.observation.providerId, item);
    } else uniqueBySource.set(item.observation.providerId, item);
  }
  const uniqueMatching = [...uniqueBySource.values()];
  const sourceIds = [...uniqueBySource.keys()].sort();
  const base = { instrument, sourceIds, observationKeys: uniqueMatching.map(({ observation }) => observation.observationKey), rejected, mid: null, bestBid: null, bestAsk: null, spreadBps: null };
  if (matching.length === 0) {
    const hadStale = rejected.some((item) => item.reason === 'stale');
    return { ...base, state: hadStale ? 'stale' : 'insufficient', reason: hadStale ? 'all matching observations are stale' : 'no fresh trusted observations', observations: [] };
  }
  if (duplicateSourceConflict) return { ...base, state: 'conflicting', reason: 'one provider supplied conflicting fresh observations', observations: uniqueMatching.map(({ observation }) => observation) };
  if (sourceIds.length < minimumSources) {
    const hasStale = rejected.some((item) => item.reason === 'stale');
    return { ...base, state: hasStale ? 'stale' : 'insufficient', reason: `only ${sourceIds.length} independent fresh source(s) available`, observations: uniqueMatching.map(({ observation }) => observation) };
  }

  const mids = uniqueMatching.map(({ observation }) => mid(observation));
  const reference = median(mids);
  const spreadBps = bps(Math.max(...mids) - Math.min(...mids), reference);
  const result = {
    ...base,
    observations: uniqueMatching.map(({ observation }) => observation),
    mid: reference,
    bestBid: Math.max(...uniqueMatching.map(({ observation }) => observation.bid)),
    bestAsk: Math.min(...uniqueMatching.map(({ observation }) => observation.ask)),
    spreadBps
  };
  if (!Number.isFinite(spreadBps) || spreadBps > maxSpreadBps) return { ...result, state: 'conflicting', reason: `fresh sources disagree by ${Math.round(spreadBps)} basis points` };
  return { ...result, state: 'ready', reason: 'fresh trusted sources agree within tolerance' };
}

export function generateSignal({
  evidence,
  history = [],
  minimumHistory = 3,
  thresholdBps = 25
} = {}) {
  if (!evidence || !MARKET_STATES.includes(evidence.state)) throw new StrategyError('validated market evidence is required');
  if (!Number.isInteger(minimumHistory) || minimumHistory < 1 || minimumHistory > 1000) throw new StrategyError('minimumHistory is invalid');
  if (!Number.isFinite(thresholdBps) || thresholdBps < 0 || thresholdBps > 10_000) throw new StrategyError('thresholdBps is invalid');
  if (evidence.state !== 'ready') return { type: NO_TRADE, reason: `market-${evidence.state}`, marketState: evidence.state, instrument: evidence.instrument, evidenceKeys: evidence.observationKeys };

  const usableHistory = history.filter((item) => item?.instrument === evidence.instrument && item?.state === 'ready' && finitePositive(item.mid));
  if (usableHistory.length < minimumHistory) return { type: NO_TRADE, reason: 'insufficient-history', marketState: evidence.state, instrument: evidence.instrument, evidenceKeys: evidence.observationKeys };
  const baseline = usableHistory.slice(-minimumHistory).reduce((sum, item) => sum + item.mid, 0) / minimumHistory;
  const deltaBps = bps(evidence.mid - baseline, baseline);
  if (!Number.isFinite(deltaBps) || Math.abs(deltaBps) < thresholdBps) return { type: NO_TRADE, reason: 'threshold-not-met', marketState: evidence.state, instrument: evidence.instrument, baseline, current: evidence.mid, deltaBps, evidenceKeys: evidence.observationKeys };
  return {
    type: deltaBps > 0 ? 'BUY' : 'SELL',
    reason: deltaBps > 0 ? 'price-above-reference' : 'price-below-reference',
    marketState: evidence.state,
    instrument: evidence.instrument,
    baseline,
    current: evidence.mid,
    deltaBps,
    evidenceKeys: evidence.observationKeys
  };
}

export function evaluateStrategy({ observations, history, instrument, nowMs, evidenceOptions, signalOptions } = {}) {
  const evidence = assessMarketEvidence({ observations, instrument, nowMs, ...evidenceOptions });
  const signal = generateSignal({ evidence, history, ...signalOptions });
  return { evidence, signal };
}
