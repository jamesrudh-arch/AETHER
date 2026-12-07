import { createHash } from 'node:crypto';
import { createTimeObservation, validateTimeObservation, verifyTrustedTime } from './trusted-time.js';

export const MARKET_DATA_SCHEMA_VERSION = 1;
export const MARKET_DATA_SCHEMA = 'aether.market.observation';
export const MARKET_DATA_QUALITY = Object.freeze(['trusted-provider', 'unverified', 'invalid']);
export const PUBLIC_MARKET_DATA_PROVIDERS = Object.freeze({
  binance: Object.freeze({ providerId: 'binance-public', host: 'api.binance.com', endpoint: 'https://api.binance.com' }),
  kraken: Object.freeze({ providerId: 'kraken-public', host: 'api.kraken.com', endpoint: 'https://api.kraken.com' })
});

const SYMBOL_PATTERN = /^[A-Za-z0-9._:-]{2,32}$/;
const PUBLIC_HOSTS = new Set(Object.values(PUBLIC_MARKET_DATA_PROVIDERS).map((provider) => provider.host));

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function finitePositive(value) {
  return Number.isFinite(value) && value > 0;
}

function safeNumber(value) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function boundedText(value, max = 120) {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function providerHost(providerId) {
  return Object.values(PUBLIC_MARKET_DATA_PROVIDERS).find((provider) => provider.providerId === providerId)?.host || null;
}

export class MarketDataError extends Error {
  constructor(message, code = 'MARKET_DATA_INVALID') {
    super(message);
    this.name = 'MarketDataError';
    this.code = code;
  }
}

export function assertPublicEndpoint(endpoint, expectedHost) {
  let url;
  try { url = new URL(endpoint); } catch { throw new MarketDataError('market-data endpoint must be a valid URL', 'MARKET_DATA_ENDPOINT_INVALID'); }
  if (url.protocol !== 'https:') throw new MarketDataError('market-data endpoint must use HTTPS', 'MARKET_DATA_ENDPOINT_INSECURE');
  if (url.port && url.port !== '443') throw new MarketDataError('market-data endpoint must use the default HTTPS port', 'MARKET_DATA_ENDPOINT_PORT');
  if (!PUBLIC_HOSTS.has(url.hostname) || (expectedHost && url.hostname !== expectedHost)) throw new MarketDataError('market-data endpoint host is not an approved public provider', 'MARKET_DATA_ENDPOINT_UNALLOWLISTED');
  if (url.username || url.password) throw new MarketDataError('market-data endpoint cannot contain credentials', 'MARKET_DATA_ENDPOINT_CREDENTIALS');
  return url;
}

export function createMarketObservation({
  providerId,
  symbol,
  instrument = symbol,
  bid,
  ask,
  last,
  volume24h = null,
  sourceTimestampMs,
  receivedAtMs,
  observationKey = null,
  quality = 'unverified',
  timeObservation = null,
  provenance = null
} = {}) {
  const observation = {
    schema: MARKET_DATA_SCHEMA,
    schemaVersion: MARKET_DATA_SCHEMA_VERSION,
    providerId,
    symbol,
    instrument,
    bid: safeNumber(bid),
    ask: safeNumber(ask),
    last: safeNumber(last),
    volume24h: volume24h === null || volume24h === undefined ? null : safeNumber(volume24h),
    sourceTimestampMs,
    receivedAtMs,
    observationKey: observationKey || `${providerId}:${symbol}:${sourceTimestampMs}:${last}`,
    quality,
    timeObservation: timeObservation ? clone(timeObservation) : null,
    provenance: provenance ? clone(provenance) : null
  };
  const validation = validateMarketObservation(observation);
  if (!validation.valid) throw new MarketDataError(validation.errors.join('; '));
  return observation;
}

export function validateMarketObservation(value, { maxFutureMs = 30_000 } = {}) {
  const errors = [];
  if (!isPlainObject(value)) return { valid: false, errors: ['market observation must be a plain object'], value: null };
  if (value.schema !== MARKET_DATA_SCHEMA) errors.push(`schema must be ${MARKET_DATA_SCHEMA}`);
  if (value.schemaVersion !== MARKET_DATA_SCHEMA_VERSION) errors.push('unsupported market observation schema version');
  if (!boundedText(value.providerId, 80)) errors.push('providerId is required');
  if (!boundedText(value.symbol, 32) || !SYMBOL_PATTERN.test(value.symbol)) errors.push('symbol is invalid');
  if (!boundedText(value.instrument, 40) || !/^[A-Za-z0-9._:/-]{2,40}$/.test(value.instrument)) errors.push('instrument is invalid');
  for (const field of ['bid', 'ask', 'last']) if (!finitePositive(value[field])) errors.push(`${field} must be positive`);
  if (value.volume24h !== null && value.volume24h !== undefined && !Number.isFinite(value.volume24h)) errors.push('volume24h must be finite or null');
  if (!Number.isSafeInteger(value.sourceTimestampMs) || value.sourceTimestampMs < 0) errors.push('sourceTimestampMs must be a safe epoch millisecond integer');
  if (!Number.isSafeInteger(value.receivedAtMs) || value.receivedAtMs < 0) errors.push('receivedAtMs must be a safe epoch millisecond integer');
  if (Number.isSafeInteger(value.sourceTimestampMs) && Number.isSafeInteger(value.receivedAtMs) && value.sourceTimestampMs > value.receivedAtMs + maxFutureMs) errors.push('source timestamp is implausibly in the future');
  if (!boundedText(value.observationKey, 240)) errors.push('observationKey is required and bounded');
  if (!MARKET_DATA_QUALITY.includes(value.quality)) errors.push('quality is unsupported');
  if (value.provenance !== null && value.provenance !== undefined) {
    if (!isPlainObject(value.provenance)) errors.push('provenance must be an object or null');
    else {
      let provenanceUrl = null;
      try { provenanceUrl = assertPublicEndpoint(value.provenance.endpoint, providerHost(value.providerId) || undefined); } catch (error) { errors.push(`provenance endpoint: ${error.message}`); }
      if (!provenanceUrl) errors.push('provenance endpoint is required');
      if (value.provenance.method !== 'GET') errors.push('provenance method must be GET');
      if (typeof value.provenance.responseDigest !== 'string' || !/^[a-f0-9]{64}$/.test(value.provenance.responseDigest)) errors.push('provenance responseDigest must be a SHA-256 digest');
      if (typeof value.provenance.externalObservation !== 'boolean') errors.push('provenance externalObservation must be boolean');
      if (value.provenance.externalEvidenceId !== null && value.provenance.externalEvidenceId !== undefined && (typeof value.provenance.externalEvidenceId !== 'string' || value.provenance.externalEvidenceId.length < 1 || value.provenance.externalEvidenceId.length > 120)) errors.push('provenance externalEvidenceId is invalid');
      if (value.provenance.externalObservation === true && (typeof value.provenance.externalEvidenceId !== 'string' || value.provenance.externalEvidenceId.length < 1)) errors.push('external observation requires an evidence identifier');
    }
  }
  if (value.quality === 'trusted-provider') {
    const timeValidation = validateTimeObservation(value.timeObservation);
    if (!timeValidation.valid) errors.push(...timeValidation.errors.map((error) => `trusted time: ${error}`));
    else if (value.timeObservation.epochMs !== value.sourceTimestampMs) errors.push('trusted time epoch must match sourceTimestampMs');
    if (!value.provenance) errors.push('trusted provider observation requires provenance');
  }
  if (value.bid > value.ask) errors.push('bid cannot exceed ask');
  if (finitePositive(value.last) && finitePositive(value.bid) && finitePositive(value.ask) && (value.last < value.bid * 0.5 || value.last > value.ask * 1.5)) errors.push('last price is inconsistent with the quoted spread');
  if (value.timeObservation !== null && value.timeObservation !== undefined && !isPlainObject(value.timeObservation)) errors.push('timeObservation must be an object or null');
  return { valid: errors.length === 0, errors, value: errors.length === 0 ? value : null };
}

function ensureProviderResponse(response, url) {
  if (!response || response.ok !== true) throw new MarketDataError(`market-data request failed for ${url}`, 'MARKET_DATA_PROVIDER_ERROR');
  if (typeof response.json !== 'function') throw new MarketDataError('market-data response is not JSON-capable', 'MARKET_DATA_PROVIDER_RESPONSE');
  return response.json();
}

async function fetchJson(fetchImpl, url, { signal, timeoutMs = 10_000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new MarketDataError('fetch implementation is unavailable', 'MARKET_DATA_FETCH_UNAVAILABLE');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener?.('abort', abort, { once: true });
  try {
    const response = await fetchImpl(url, { method: 'GET', headers: { accept: 'application/json' }, signal: controller.signal, credentials: 'omit', cache: 'no-store' });
    return await ensureProviderResponse(response, url);
  } catch (error) {
    if (error instanceof MarketDataError) throw error;
    if (controller.signal.aborted) throw new MarketDataError('market-data request timed out or was cancelled', 'MARKET_DATA_REQUEST_ABORTED');
    throw new MarketDataError('market-data request failed without exposing provider response data', 'MARKET_DATA_REQUEST_FAILED');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', abort);
  }
}

function assertSymbol(symbol) {
  if (typeof symbol !== 'string' || !/^[A-Za-z0-9]{3,24}$/.test(symbol)) throw new MarketDataError('provider symbol must be alphanumeric and bounded', 'MARKET_DATA_SYMBOL_INVALID');
  return symbol;
}

export function normalizeBinanceBookTicker({ ticker, serverTime, symbol, instrument = symbol, receivedAtMs, quality = 'unverified', provenance = null }) {
  if (!isPlainObject(ticker) || ticker.symbol !== symbol) throw new MarketDataError('Binance ticker symbol mismatch', 'MARKET_DATA_SYMBOL_MISMATCH');
  const timeObservation = createTimeObservation({ sourceId: 'binance-time', epochMs: Number(serverTime), sampledAtMs: receivedAtMs, receivedAtMs, evidence: 'binance-public-time-endpoint' });
  return createMarketObservation({
    providerId: PUBLIC_MARKET_DATA_PROVIDERS.binance.providerId,
    symbol,
    instrument,
    bid: ticker.bidPrice,
    ask: ticker.askPrice,
    last: ticker.lastPrice ?? ((Number(ticker.bidPrice) + Number(ticker.askPrice)) / 2),
    sourceTimestampMs: timeObservation.epochMs,
    receivedAtMs,
    observationKey: `binance:${symbol}:${timeObservation.epochMs}:${ticker.bidPrice}:${ticker.askPrice}`,
    quality,
    timeObservation,
    provenance
  });
}

export function normalizeKrakenTicker({ ticker, serverTime, symbol, instrument = symbol, receivedAtMs, quality = 'unverified', provenance = null }) {
  if (!isPlainObject(ticker)) throw new MarketDataError('Kraken ticker response is invalid', 'MARKET_DATA_PROVIDER_RESPONSE');
  const bid = Array.isArray(ticker.b) ? ticker.b[0] : null;
  const ask = Array.isArray(ticker.a) ? ticker.a[0] : null;
  const last = Array.isArray(ticker.c) ? ticker.c[0] : null;
  const volume24h = Array.isArray(ticker.v) ? ticker.v[1] : null;
  const timeObservation = createTimeObservation({ sourceId: 'kraken-time', epochMs: Number(serverTime) * 1000, sampledAtMs: receivedAtMs, receivedAtMs, evidence: 'kraken-public-time-endpoint' });
  return createMarketObservation({
    providerId: PUBLIC_MARKET_DATA_PROVIDERS.kraken.providerId,
    symbol,
    instrument,
    bid,
    ask,
    last,
    volume24h,
    sourceTimestampMs: timeObservation.epochMs,
    receivedAtMs,
    observationKey: `kraken:${symbol}:${timeObservation.epochMs}:${bid}:${ask}`,
    quality,
    timeObservation,
    provenance
  });
}

export function createBinanceMarketDataAdapter({ symbol = 'BTCUSDT', instrument = symbol, endpoint = PUBLIC_MARKET_DATA_PROVIDERS.binance.endpoint, fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 10_000, externalObservationEvidence = null } = {}) {
  const safeSymbol = assertSymbol(symbol.toUpperCase());
  const base = assertPublicEndpoint(endpoint, PUBLIC_MARKET_DATA_PROVIDERS.binance.host);
  const urlFor = (path, query) => {
    const url = new URL(path, base);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return url.toString();
  };
  return {
    providerId: PUBLIC_MARKET_DATA_PROVIDERS.binance.providerId,
    symbol: safeSymbol,
    endpoint: base.origin,
    async fetchObservation({ signal } = {}) {
      const receivedAtMs = now();
      const [ticker, time] = await Promise.all([
        fetchJson(fetchImpl, urlFor('/api/v3/ticker/bookTicker', { symbol: safeSymbol }), { signal, timeoutMs }),
        fetchJson(fetchImpl, urlFor('/api/v3/time', {}), { signal, timeoutMs })
      ]);
      const provenance = { endpoint: base.origin, method: 'GET', responseDigest: digest({ ticker, time }), externalObservation: Boolean(externalObservationEvidence), externalEvidenceId: externalObservationEvidence?.id || null };
      return normalizeBinanceBookTicker({ ticker: { ...ticker, lastPrice: ticker.lastPrice }, serverTime: time?.serverTime, symbol: safeSymbol, instrument, receivedAtMs, provenance });
    },
    async healthCheck(options = {}) {
      const observation = await this.fetchObservation(options);
      return { ok: true, providerId: this.providerId, symbol: this.symbol, sourceTimestampMs: observation.sourceTimestampMs };
    }
  };
}

export function createKrakenMarketDataAdapter({ symbol = 'XBTUSD', instrument = symbol, endpoint = PUBLIC_MARKET_DATA_PROVIDERS.kraken.endpoint, fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 10_000, externalObservationEvidence = null } = {}) {
  const safeSymbol = assertSymbol(symbol.toUpperCase());
  const base = assertPublicEndpoint(endpoint, PUBLIC_MARKET_DATA_PROVIDERS.kraken.host);
  const urlFor = (path, query) => {
    const url = new URL(path, base);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return url.toString();
  };
  return {
    providerId: PUBLIC_MARKET_DATA_PROVIDERS.kraken.providerId,
    symbol: safeSymbol,
    endpoint: base.origin,
    async fetchObservation({ signal } = {}) {
      const receivedAtMs = now();
      const [tickerResponse, timeResponse] = await Promise.all([
        fetchJson(fetchImpl, urlFor('/0/public/Ticker', { pair: safeSymbol }), { signal, timeoutMs }),
        fetchJson(fetchImpl, urlFor('/0/public/Time', {}), { signal, timeoutMs })
      ]);
      if (!isPlainObject(tickerResponse?.result)) throw new MarketDataError('Kraken ticker result is missing', 'MARKET_DATA_PROVIDER_RESPONSE');
      const ticker = Object.values(tickerResponse.result)[0];
      const provenance = { endpoint: base.origin, method: 'GET', responseDigest: digest({ tickerResponse, timeResponse }), externalObservation: Boolean(externalObservationEvidence), externalEvidenceId: externalObservationEvidence?.id || null };
      return normalizeKrakenTicker({ ticker, serverTime: timeResponse?.result?.unixtime, symbol: safeSymbol, instrument, receivedAtMs, provenance });
    },
    async healthCheck(options = {}) {
      const observation = await this.fetchObservation(options);
      return { ok: true, providerId: this.providerId, symbol: this.symbol, sourceTimestampMs: observation.sourceTimestampMs };
    }
  };
}

export async function acquireReadOnlyMarketEvidence({
  adapters = [],
  now = () => Date.now(),
  signal,
  minimumSources = 2,
  maxSourceAgeMs = 30_000,
  maxSourceSpreadMs = 2_000,
  maxLocalSkewMs = 30_000
} = {}) {
  if (!Array.isArray(adapters) || adapters.length < 1 || adapters.some((adapter) => typeof adapter?.fetchObservation !== 'function')) throw new MarketDataError('at least one read-only market-data adapter is required');
  const localEpochMs = now();
  if (!Number.isSafeInteger(localEpochMs) || localEpochMs < 0) throw new MarketDataError('now must return a safe epoch millisecond integer');
  const results = await Promise.allSettled(adapters.map((adapter) => adapter.fetchObservation({ signal })));
  const observations = [];
  const errors = [];
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === 'fulfilled') {
      const validation = validateMarketObservation(result.value);
      if (validation.valid) observations.push(result.value);
      else errors.push({ providerId: adapters[index].providerId, code: 'MARKET_DATA_INVALID', message: validation.errors.join('; ') });
    } else errors.push({ providerId: adapters[index].providerId, code: result.reason?.code || 'MARKET_DATA_ACQUISITION_FAILED', message: result.reason?.message || 'provider acquisition failed' });
  }
  const trustedTime = verifyTrustedTime({ observations: observations.map((observation) => observation.timeObservation).filter(Boolean), localEpochMs, minimumSources, maxSourceAgeMs, maxSourceSpreadMs, maxLocalSkewMs, verifiedAtMs: localEpochMs });
  const quality = trustedTime.trusted ? 'trusted-provider' : 'unverified';
  const normalized = observations.map((observation) => createMarketObservation({ ...observation, quality }));
  return {
    observations: normalized,
    trustedTime,
    errors,
    evidenceClass: trustedTime.trusted ? 'quorum-checked-provider-responses' : 'unverified-provider-responses',
    externalObservation: errors.length === 0 && normalized.length === adapters.length && normalized.every((observation) => observation.provenance?.externalObservation === true)
  };
}

export function createMarketDataPoller({ adapter, onObservation, onError, intervalMs = 15_000, timer = globalThis } = {}) {
  if (!adapter || typeof adapter.fetchObservation !== 'function') throw new MarketDataError('poller requires a market-data adapter');
  if (typeof onObservation !== 'function') throw new MarketDataError('poller requires an onObservation callback');
  if (!Number.isInteger(intervalMs) || intervalMs < 250 || intervalMs > 86_400_000) throw new MarketDataError('poll interval is out of bounds');
  let status = 'stopped';
  let handle = null;
  let inFlight = false;
  const pollOnce = async () => {
    if (inFlight || status !== 'running') return { status: 'skipped' };
    inFlight = true;
    try {
      const observation = await adapter.fetchObservation();
      await onObservation(observation);
      return { status: 'accepted', observation };
    } catch (error) {
      onError?.(error);
      return { status: 'error', error: { code: error.code || 'MARKET_DATA_POLL_ERROR', message: error.message } };
    } finally {
      inFlight = false;
    }
  };
  return {
    state() { return { status, providerId: adapter.providerId, symbol: adapter.symbol, inFlight }; },
    pollOnce,
    async start({ immediate = true } = {}) {
      if (status === 'running') return { status: 'already-running' };
      status = 'running';
      if (immediate) await pollOnce();
      handle = timer.setInterval(() => { void pollOnce(); }, intervalMs);
      return { status: 'running' };
    },
    stop() {
      if (handle !== null) timer.clearInterval(handle);
      handle = null;
      status = 'stopped';
      return { status };
    }
  };
}
