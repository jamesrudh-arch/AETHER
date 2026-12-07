export const TRUSTED_TIME_SCHEMA_VERSION = 1;
export const TRUSTED_TIME_SCHEMA = 'aether.trusted-time.observation';
export const TRUSTED_TIME_STATUSES = Object.freeze(['trusted', 'untrusted', 'insufficient', 'conflicted', 'stale']);

const SOURCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isFiniteEpoch(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export class TrustedTimeError extends Error {
  constructor(message, code = 'TRUSTED_TIME_INVALID') {
    super(message);
    this.name = 'TrustedTimeError';
    this.code = code;
  }
}

export function createTimeObservation({
  sourceId,
  epochMs,
  sampledAtMs = epochMs,
  receivedAtMs = sampledAtMs,
  precisionMs = 1,
  evidence = 'provider-time-endpoint'
} = {}) {
  const observation = {
    schema: TRUSTED_TIME_SCHEMA,
    schemaVersion: TRUSTED_TIME_SCHEMA_VERSION,
    sourceId,
    epochMs,
    sampledAtMs,
    receivedAtMs,
    precisionMs,
    evidence
  };
  const validation = validateTimeObservation(observation);
  if (!validation.valid) throw new TrustedTimeError(validation.errors.join('; '));
  return observation;
}

export function validateTimeObservation(value) {
  const errors = [];
  if (!isPlainObject(value)) return { valid: false, errors: ['time observation must be a plain object'], value: null };
  if (value.schema !== TRUSTED_TIME_SCHEMA) errors.push(`schema must be ${TRUSTED_TIME_SCHEMA}`);
  if (value.schemaVersion !== TRUSTED_TIME_SCHEMA_VERSION) errors.push('unsupported trusted-time schema version');
  if (typeof value.sourceId !== 'string' || !SOURCE_ID_PATTERN.test(value.sourceId)) errors.push('sourceId must be a bounded identifier');
  for (const field of ['epochMs', 'sampledAtMs', 'receivedAtMs']) if (!isFiniteEpoch(value[field])) errors.push(`${field} must be a non-negative safe epoch millisecond integer`);
  if (!Number.isFinite(value.precisionMs) || value.precisionMs < 0 || value.precisionMs > 60_000) errors.push('precisionMs must be bounded');
  if (typeof value.evidence !== 'string' || value.evidence.length < 1 || value.evidence.length > 120) errors.push('evidence must be a bounded description');
  if (isFiniteEpoch(value.sampledAtMs) && isFiniteEpoch(value.receivedAtMs) && value.receivedAtMs < value.sampledAtMs) errors.push('receivedAtMs cannot precede sampledAtMs');
  return { valid: errors.length === 0, errors, value: errors.length === 0 ? value : null };
}

export function verifyTrustedTime({
  observations = [],
  localEpochMs,
  minimumSources = 2,
  maxSourceAgeMs = 30_000,
  maxSourceSpreadMs = 2_000,
  maxLocalSkewMs = 30_000,
  verifiedAtMs = localEpochMs
} = {}) {
  const errors = [];
  if (!Array.isArray(observations)) errors.push('observations must be an array');
  if (!isFiniteEpoch(localEpochMs)) errors.push('localEpochMs must be supplied as a safe epoch millisecond integer');
  if (!Number.isInteger(minimumSources) || minimumSources < 1 || minimumSources > 16) errors.push('minimumSources must be between 1 and 16');
  if (!Number.isFinite(maxSourceAgeMs) || maxSourceAgeMs < 0 || maxSourceAgeMs > 86_400_000) errors.push('maxSourceAgeMs is invalid');
  if (!Number.isFinite(maxSourceSpreadMs) || maxSourceSpreadMs < 0 || maxSourceSpreadMs > 86_400_000) errors.push('maxSourceSpreadMs is invalid');
  if (!Number.isFinite(maxLocalSkewMs) || maxLocalSkewMs < 0 || maxLocalSkewMs > 86_400_000) errors.push('maxLocalSkewMs is invalid');
  if (errors.length) return { trusted: false, status: 'untrusted', errors, sourceIds: [], epochMs: null, skewMs: null, offsetMs: null, verifiedAtMs: null };

  const validBySource = new Map();
  for (const observation of observations) {
    const validation = validateTimeObservation(observation);
    if (!validation.valid) {
      errors.push(...validation.errors.map((error) => `${observation?.sourceId || 'unknown'}: ${error}`));
      continue;
    }
    const age = localEpochMs - observation.sampledAtMs;
    if (age < -maxLocalSkewMs || age > maxSourceAgeMs + maxLocalSkewMs) {
      errors.push(`${observation.sourceId}: observation is outside the freshness window`);
      continue;
    }
    if (validBySource.has(observation.sourceId)) {
      errors.push(`${observation.sourceId}: duplicate source observation ignored`);
      continue;
    }
    validBySource.set(observation.sourceId, observation);
  }

  const valid = [...validBySource.values()];
  const sourceIds = [...validBySource.keys()];
  if (sourceIds.length < minimumSources) {
    return {
      trusted: false,
      status: errors.length ? 'untrusted' : 'insufficient',
      errors: [...errors, `at least ${minimumSources} independent time source(s) are required`],
      sourceIds,
      epochMs: null,
      skewMs: null,
      offsetMs: null,
      verifiedAtMs: null
    };
  }

  const values = valid.map((observation) => observation.epochMs);
  const epochMs = median(values);
  const skewMs = Math.max(...values) - Math.min(...values);
  const offsetMs = epochMs - localEpochMs;
  if (skewMs > maxSourceSpreadMs) errors.push(`independent time sources disagree by ${skewMs}ms`);
  if (Math.abs(offsetMs) > maxLocalSkewMs) errors.push(`trusted time differs from local time by ${Math.abs(offsetMs)}ms`);
  if (errors.length) return { trusted: false, status: skewMs > maxSourceSpreadMs ? 'conflicted' : 'untrusted', errors, sourceIds, epochMs: null, skewMs, offsetMs, verifiedAtMs: null };

  return {
    trusted: true,
    status: 'trusted',
    errors: [],
    sourceIds,
    epochMs,
    skewMs,
    offsetMs,
    verifiedAtMs: isFiniteEpoch(verifiedAtMs) ? verifiedAtMs : localEpochMs,
    observations: clone(valid)
  };
}

export function assertMonotonicTrustedTime(previousEpochMs, nextEpochMs) {
  if (previousEpochMs !== null && previousEpochMs !== undefined && (!isFiniteEpoch(previousEpochMs) || !isFiniteEpoch(nextEpochMs) || nextEpochMs < previousEpochMs)) {
    throw new TrustedTimeError('trusted time moved backwards', 'TRUSTED_TIME_NON_MONOTONIC');
  }
  return nextEpochMs;
}

export function createTrustedClock({
  sources = [],
  minimumSources = 2,
  maxSourceAgeMs = 30_000,
  maxSourceSpreadMs = 2_000,
  maxLocalSkewMs = 30_000,
  localNow = () => Date.now()
} = {}) {
  if (!Array.isArray(sources) || sources.some((source) => typeof source?.read !== 'function' || typeof source?.sourceId !== 'string')) throw new TrustedTimeError('trusted clock sources require sourceId and read()');
  let state = { trusted: false, status: 'insufficient', epochMs: null, sourceIds: [], errors: ['clock has not been sampled'] };
  return {
    status() { return clone(state); },
    now() { return state.trusted ? state.epochMs : null; },
    async refresh({ signal } = {}) {
      const localEpochMs = localNow();
      const observations = [];
      const sourceResults = await Promise.allSettled(sources.map((source) => source.read({ signal, localEpochMs })));
      for (let index = 0; index < sourceResults.length; index += 1) {
        const result = sourceResults[index];
        if (result.status === 'fulfilled') {
          try {
            observations.push(createTimeObservation({ sourceId: sources[index].sourceId, ...result.value, receivedAtMs: result.value?.receivedAtMs ?? localEpochMs, sampledAtMs: result.value?.sampledAtMs ?? localEpochMs }));
          } catch (error) {
            observations.push({ sourceId: sources[index].sourceId, invalid: error.message });
          }
        } else observations.push({ sourceId: sources[index].sourceId, invalid: result.reason?.message || 'time source failed' });
      }
      const verified = verifyTrustedTime({ observations, localEpochMs, minimumSources, maxSourceAgeMs, maxSourceSpreadMs, maxLocalSkewMs, verifiedAtMs: localEpochMs });
      if (verified.trusted) assertMonotonicTrustedTime(state.epochMs, verified.epochMs);
      state = verified;
      return clone(state);
    }
  };
}
