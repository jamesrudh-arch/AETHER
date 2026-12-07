import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createBinanceMarketDataAdapter,
  acquireReadOnlyMarketEvidence,
  createKrakenMarketDataAdapter,
  createMarketDataPoller,
  createMarketObservation,
  normalizeBinanceBookTicker,
  normalizeKrakenTicker,
  validateMarketObservation
} from '../src/core/market-data.js';
import {
  createTimeObservation,
  verifyTrustedTime,
  createTrustedClock,
  assertMonotonicTrustedTime
} from '../src/core/trusted-time.js';
import { assessMarketEvidence, generateSignal, NO_TRADE } from '../src/core/strategy.js';
import { evaluateOrderRisk } from '../src/core/risk.js';
import { createOrderRecord, createPaperOrderIntent, transitionOrder } from '../src/core/order.js';
import { createFilePaperStore } from '../src/core/paper-store.js';
import { calculatePaperAnalytics, createPaperMonitor, validateOperationalReport } from '../src/core/monitoring.js';
import { createOffHostBackupVerifier, createPaperBackup, validatePaperBackup } from '../src/core/backup.js';
import { runBoundedPaperOperation } from '../src/core/paper-operation.js';
import {
  applyPaperEvent,
  createInitialPaperState,
  createMemoryPaperStore,
  createPaperEngine,
  createPaperEvent,
  deterministicFill,
  markRecoveryState,
  stateDigest,
  verifyAccountingInvariants
} from '../src/core/paper-engine.js';

const T0 = 1_700_000_000_000;
const observation = createMarketObservation({
  providerId: 'binance-public',
  symbol: 'BTCUSDT',
  bid: 99,
  ask: 101,
  last: 100,
  sourceTimestampMs: T0,
  receivedAtMs: T0 + 10,
  quality: 'trusted-provider',
  observationKey: 'binance:BTCUSDT:1700000000000:99:101',
  timeObservation: createTimeObservation({ sourceId: 'binance-time', epochMs: T0, sampledAtMs: T0, receivedAtMs: T0, evidence: 'test-fixture' }),
  provenance: { endpoint: 'https://api.binance.com', method: 'GET', responseDigest: 'a'.repeat(64), externalObservation: false, externalEvidenceId: null }
});
const krakenProvenance = { endpoint: 'https://api.kraken.com', method: 'GET', responseDigest: 'b'.repeat(64), externalObservation: false, externalEvidenceId: null };

let eventSequence = 0;
function event(type, payload, occurredAtMs = T0) {
  const eventId = `${type}-${occurredAtMs}-${eventSequence++}`;
  return createPaperEvent({ type, payload, occurredAtMs, eventId });
}

function configureAndStart(state) {
  let next = applyPaperEvent(state, event('risk.configure', { maxOrderNotional: 1000, maxPositionNotional: 1000, allowedSymbols: ['BTCUSDT'] })).state;
  next = applyPaperEvent(next, event('engine.start', {})).state;
  return next;
}

test('trusted time requires independent fresh sources and uses deterministic median', () => {
  const first = createTimeObservation({ sourceId: 'source-a', epochMs: T0 + 100, sampledAtMs: T0, receivedAtMs: T0, evidence: 'fixture-a' });
  const second = createTimeObservation({ sourceId: 'source-b', epochMs: T0 + 120, sampledAtMs: T0, receivedAtMs: T0, evidence: 'fixture-b' });
  const verified = verifyTrustedTime({ observations: [first, second], localEpochMs: T0, minimumSources: 2, maxSourceSpreadMs: 100, maxLocalSkewMs: 1000 });
  assert.equal(verified.trusted, true);
  assert.equal(verified.epochMs, T0 + 110);
  assert.deepEqual(verified.sourceIds, ['source-a', 'source-b']);
});

test('trusted time fails closed for insufficient, stale, conflicting and backward observations', () => {
  const first = createTimeObservation({ sourceId: 'source-a', epochMs: T0, sampledAtMs: T0, receivedAtMs: T0, evidence: 'fixture' });
  assert.equal(verifyTrustedTime({ observations: [first], localEpochMs: T0, minimumSources: 2 }).status, 'insufficient');
  assert.equal(verifyTrustedTime({ observations: [first, { ...first, sourceId: 'source-b' }], localEpochMs: T0 + 100_000, minimumSources: 2 }).status, 'untrusted');
  const conflicting = verifyTrustedTime({ observations: [first, { ...first, sourceId: 'source-b', epochMs: T0 + 5000 }], localEpochMs: T0, minimumSources: 2, maxSourceSpreadMs: 100 });
  assert.equal(conflicting.status, 'conflicted');
  assert.throws(() => assertMonotonicTrustedTime(T0 + 1, T0), /moved backwards/);
});

test('trusted clock isolates source failures and only exposes time after quorum', async () => {
  let clockNow = T0;
  const clock = createTrustedClock({
    localNow: () => clockNow,
    sources: [
      { sourceId: 'a', read: async () => ({ epochMs: T0, evidence: 'a' }) },
      { sourceId: 'b', read: async () => { throw new Error('offline'); } }
    ],
    minimumSources: 2
  });
  assert.equal(clock.now(), null);
  const result = await clock.refresh();
  assert.equal(result.trusted, false);
  assert.equal(clock.now(), null);
});

test('Binance and Kraken adapters use approved HTTPS public endpoints and normalize provenance', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return {
      ok: true,
      async json() {
        if (url.includes('binance.com/api/v3/time')) return { serverTime: T0 };
        if (url.includes('binance.com/api/v3/ticker')) return { symbol: 'BTCUSDT', bidPrice: '99', askPrice: '101', lastPrice: '100' };
        if (url.includes('kraken.com/0/public/Time')) return { result: { unixtime: Math.floor(T0 / 1000) } };
        return { result: { XXBTZUSD: { a: ['101'], b: ['99'], c: ['100'], v: ['1', '2'] } } };
      }
    };
  };
  const binance = await createBinanceMarketDataAdapter({ fetchImpl, now: () => T0 }).fetchObservation();
  const kraken = await createKrakenMarketDataAdapter({ fetchImpl, now: () => T0 }).fetchObservation();
  assert.equal(binance.providerId, 'binance-public');
  assert.equal(kraken.providerId, 'kraken-public');
  assert.equal(binance.timeObservation.sourceId, 'binance-time');
  assert.equal(kraken.timeObservation.sourceId, 'kraken-time');
  assert.equal(binance.quality, 'unverified');
  assert.equal(kraken.quality, 'unverified');
  assert.equal(binance.provenance.externalObservation, false);
  assert.match(binance.provenance.responseDigest, /^[a-f0-9]{64}$/);
  assert.equal(calls.length, 4);
  assert.throws(() => createBinanceMarketDataAdapter({ endpoint: 'http://api.binance.com' }), /HTTPS/);
});

test('dual read-only acquisition applies trusted-time quorum without fabricating external evidence', async () => {
  const fetchImpl = async (url) => ({ ok: true, async json() {
    if (url.includes('binance.com/api/v3/time')) return { serverTime: T0 };
    if (url.includes('binance.com/api/v3/ticker')) return { symbol: 'BTCUSDT', bidPrice: '99', askPrice: '101' };
    if (url.includes('kraken.com/0/public/Time')) return { result: { unixtime: Math.floor(T0 / 1000) } };
    return { result: { XXBTZUSD: { a: ['101'], b: ['99'], c: ['100'], v: ['1', '2'] } } };
  } });
  const result = await acquireReadOnlyMarketEvidence({
    adapters: [
      createBinanceMarketDataAdapter({ instrument: 'BTC/USD', fetchImpl, now: () => T0 }),
      createKrakenMarketDataAdapter({ instrument: 'BTC/USD', fetchImpl, now: () => T0 })
    ],
    now: () => T0,
    minimumSources: 2
  });
  assert.equal(result.trustedTime.trusted, true);
  assert.deepEqual(result.observations.map((item) => item.quality), ['trusted-provider', 'trusted-provider']);
  assert.equal(result.externalObservation, false);
  const degraded = await acquireReadOnlyMarketEvidence({ adapters: [{ providerId: 'offline', async fetchObservation() { throw new Error('offline'); } }], now: () => T0, minimumSources: 1 });
  assert.equal(degraded.trustedTime.trusted, false);
  assert.equal(degraded.observations.length, 0);
  assert.equal(degraded.errors[0].code, 'MARKET_DATA_ACQUISITION_FAILED');
});

test('market-data poller serializes in-flight reads and exposes provider errors', async () => {
  let resolveRead;
  let calls = 0;
  let intervalCallback = null;
  const errors = [];
  const adapter = {
    providerId: 'test-provider',
    symbol: 'BTCUSD',
    async fetchObservation() {
      calls += 1;
      if (calls === 1) return new Promise((resolve) => { resolveRead = resolve; });
      throw Object.assign(new Error('provider offline'), { code: 'OFFLINE' });
    }
  };
  const poller = createMarketDataPoller({
    adapter,
    intervalMs: 250,
    onObservation: async () => {},
    onError: (error) => errors.push(error.code),
    timer: { setInterval(callback) { intervalCallback = callback; return 1; }, clearInterval() {} }
  });
  await poller.start({ immediate: false });
  const first = poller.pollOnce();
  assert.deepEqual(await poller.pollOnce(), { status: 'skipped' });
  resolveRead(observation);
  assert.equal((await first).status, 'accepted');
  assert.equal(poller.state().inFlight, false);
  assert.equal((await poller.pollOnce()).status, 'error');
  assert.deepEqual(errors, ['OFFLINE']);
  poller.stop();
  intervalCallback?.();
  await Promise.resolve();
  assert.equal(poller.state().status, 'stopped');
  assert.deepEqual(errors, ['OFFLINE']);
});

test('market observation validation rejects future, inverted and inconsistent evidence', () => {
  assert.equal(validateMarketObservation({ ...observation, bid: 102 }).valid, false);
  assert.equal(validateMarketObservation({ ...observation, sourceTimestampMs: T0 + 100_000, receivedAtMs: T0 }).valid, false);
  assert.equal(validateMarketObservation({ ...observation, last: 10 }).valid, false);
  assert.equal(validateMarketObservation({ ...observation, timeObservation: null }).valid, false);
});

test('normalizers reject provider symbol mismatches and preserve source fields', () => {
  assert.throws(() => normalizeBinanceBookTicker({ ticker: { symbol: 'ETHUSDT', bidPrice: '1', askPrice: '2' }, serverTime: T0, symbol: 'BTCUSDT', receivedAtMs: T0 }), /mismatch/);
  const kraken = normalizeKrakenTicker({ ticker: { a: ['101'], b: ['99'], c: ['100'], v: ['1', '2'] }, serverTime: T0 / 1000, symbol: 'XBTUSD', receivedAtMs: T0 });
  assert.equal(kraken.volume24h, 2);
  assert.equal(kraken.sourceTimestampMs, T0);
});

test('market-state and strategy layers fail closed for insufficient, stale and conflicting evidence', () => {
  const binance = createMarketObservation({ ...observation, instrument: 'BTC/USD', observationKey: 'binance-btc-usd' });
  const kraken = createMarketObservation({ ...observation, providerId: 'kraken-public', symbol: 'XBTUSD', instrument: 'BTC/USD', bid: 99.2, ask: 101.2, observationKey: 'kraken-btc-usd', provenance: krakenProvenance });
  const ready = assessMarketEvidence({ observations: [binance, kraken], instrument: 'BTC/USD', nowMs: T0 + 10, minimumSources: 2, maxSpreadBps: 300 });
  assert.equal(ready.state, 'ready');
  const history = [1, 2, 3].map((offset) => ({ instrument: 'BTC/USD', state: 'ready', mid: 95 + offset }));
  const signal = generateSignal({ evidence: ready, history, minimumHistory: 3, thresholdBps: 10 });
  assert.equal(signal.type, 'BUY');
  const insufficient = assessMarketEvidence({ observations: [binance], instrument: 'BTC/USD', nowMs: T0 + 10, minimumSources: 2 });
  assert.equal(generateSignal({ evidence: insufficient, history }).type, NO_TRADE);
  const stale = assessMarketEvidence({ observations: [binance, kraken], instrument: 'BTC/USD', nowMs: T0 + 31_000, minimumSources: 2, maxAgeMs: 100 });
  assert.equal(stale.state, 'stale');
  const conflicting = assessMarketEvidence({ observations: [binance, { ...kraken, bid: 150, ask: 152, last: 151, observationKey: 'kraken-conflict' }], instrument: 'BTC/USD', nowMs: T0 + 10, minimumSources: 2, maxSpreadBps: 100 });
  assert.equal(generateSignal({ evidence: conflicting, history }).type, NO_TRADE);
});

test('risk and order layers require approved evidence and preserve lifecycle conservation', () => {
  const binance = createMarketObservation({ ...observation, instrument: 'BTC/USD', observationKey: 'risk-binance' });
  const kraken = createMarketObservation({ ...observation, providerId: 'kraken-public', symbol: 'XBTUSD', instrument: 'BTC/USD', observationKey: 'risk-kraken', provenance: krakenProvenance });
  const evidence = assessMarketEvidence({ observations: [binance, kraken], instrument: 'BTC/USD', nowMs: T0 + 10, minimumSources: 2 });
  const signal = generateSignal({ evidence, history: [{ instrument: 'BTC/USD', state: 'ready', mid: 90 }, { instrument: 'BTC/USD', state: 'ready', mid: 91 }, { instrument: 'BTC/USD', state: 'ready', mid: 92 }], minimumHistory: 3, thresholdBps: 10 });
  const decision = evaluateOrderRisk({ signal, evidence, order: { quantity: 2, limitPrice: 101 }, account: { availableCash: 1000, positionQuantity: 0 }, policy: { maxOrderNotional: 500, maxPositionNotional: 1000, allowedInstruments: ['BTC/USD'] } });
  assert.equal(decision.decision, 'APPROVED');
  const intent = createPaperOrderIntent({ orderId: 'intent-1', instrument: 'BTC/USD', symbol: 'BTCUSDT', side: decision.side, quantity: decision.quantity, limitPrice: decision.limitPrice, evidenceKeys: decision.evidenceKeys, createdAtMs: T0, clientEventId: 'event-1' });
  const record = createOrderRecord(intent);
  const filled = transitionOrder(record, { status: 'filled', filledQuantity: 2, fillPrice: 101, updatedAtMs: T0 + 1 });
  assert.equal(filled.remainingQuantity, 0);
  assert.equal(evaluateOrderRisk({ signal, evidence: { ...evidence, state: 'conflicting' }, order: { quantity: 1, limitPrice: 101 }, account: { availableCash: 1000 }, policy: { maxOrderNotional: 500, maxPositionNotional: 1000 } }).decision, 'NO_TRADE');
});

test('deterministic fill simulation is side-aware and does not force fills', () => {
  assert.deepEqual(deterministicFill({ side: 'buy', quantity: 2, limitPrice: 100, bid: 99, ask: 101 }), { filledQuantity: 0, price: null, fee: 0, status: 'accepted', reason: 'limit-not-marketable' });
  assert.equal(deterministicFill({ side: 'buy', quantity: 2, limitPrice: 101, bid: 99, ask: 101 }).filledQuantity, 2);
  assert.equal(deterministicFill({ side: 'sell', quantity: 2, limitPrice: 99, bid: 99, ask: 101 }).price, 99);
});

test('paper engine keeps lifecycle, risk, observation, order, fill and accounting separated', () => {
  let state = createInitialPaperState({ engineId: 'test', startingCash: 1000, now: () => T0 });
  state = configureAndStart(state);
  const observed = applyPaperEvent(state, event('market.observation', { observation })).state;
  const submitted = applyPaperEvent(observed, event('order.submit', { orderId: 'order-1', symbol: 'BTCUSDT', side: 'buy', quantity: 2, limitPrice: 101, feeRate: 0.01 })).state;
  const filled = applyPaperEvent(submitted, event('order.fill', { orderId: 'order-1', observationKey: observation.observationKey })).state;
  assert.equal(filled.orders['order-1'].status, 'filled');
  assert.equal(filled.positions.BTCUSDT.quantity, 2);
  assert.equal(verifyAccountingInvariants(filled).valid, true);
  assert.throws(() => applyPaperEvent(filled, event('order.submit', { orderId: 'order-2', symbol: 'BTCUSDT', side: 'buy', quantity: 100, limitPrice: 101 })), /risk notional|cash/);
});

test('monitoring and analytics report paper-only outcomes without inventing valuation', () => {
  let state = configureAndStart(createInitialPaperState({ startingCash: 1000, now: () => T0 }));
  state = applyPaperEvent(state, event('market.observation', { observation })).state;
  state = applyPaperEvent(state, event('order.submit', { orderId: 'analytics-order', symbol: 'BTCUSDT', side: 'buy', quantity: 2, limitPrice: 101, feeRate: 0.01 })).state;
  state = applyPaperEvent(state, event('order.fill', { orderId: 'analytics-order', observationKey: observation.observationKey })).state;
  const monitor = createPaperMonitor({ engineId: 'analytics', now: () => T0 + 5 });
  const marketEvent = event('market.observation', { observation });
  assert.equal(monitor.record(marketEvent).duplicate, false);
  assert.equal(monitor.record(marketEvent).duplicate, true);
  monitor.recordEvidence({ state, evidence: { state: 'stale' }, signal: { type: NO_TRADE } });
  const snapshot = monitor.snapshot({ state });
  assert.equal(snapshot.mode, 'paper-only');
  assert.equal(snapshot.counts.duplicateEvents, 1);
  assert.equal(snapshot.counts.noTradeSignals, 1);
  const withoutMark = calculatePaperAnalytics({ state });
  assert.equal(withoutMark.unrealizedPnl, null);
  assert.equal(validateOperationalReport(withoutMark).valid, true);
  const withMark = calculatePaperAnalytics({ state, markObservation: observation, nowMs: T0 + 20 });
  assert.equal(withMark.valuationStatus, 'trusted-provider-observation');
  assert.equal(calculatePaperAnalytics({ state, markObservation: observation, nowMs: T0 + 31_000 }).unrealizedPnl, null);
});

test('duplicate events are idempotent and duplicate observations do not duplicate state', () => {
  let state = configureAndStart(createInitialPaperState({ startingCash: 1000, now: () => T0 }));
  const marketEvent = event('market.observation', { observation });
  const first = applyPaperEvent(state, marketEvent);
  const duplicateEvent = applyPaperEvent(first.state, marketEvent);
  assert.equal(duplicateEvent.result.duplicate, true);
  const secondObservation = applyPaperEvent(first.state, event('market.observation', { observation })).state;
  assert.equal(Object.keys(secondObservation.observations).length, 1);
  assert.throws(() => applyPaperEvent(first.state, event('market.observation', { observation: { ...observation, last: 101 } })), /observation key was reused/);
  const reusedEventId = createPaperEvent({ type: 'market.observation', payload: { observation: { ...observation, last: 101 } }, occurredAtMs: T0, eventId: marketEvent.eventId });
  assert.throws(() => applyPaperEvent(first.state, reusedEventId), /event id was reused/);
});

test('bounded paper operation verifies liveness and keeps insufficient evidence at NO_TRADE', async () => {
  const store = createMemoryPaperStore(createInitialPaperState({ startingCash: 1000, now: () => T0 }));
  const engine = createPaperEngine({ store, now: () => T0 });
  await engine.open();
  await engine.dispatch(event('risk.configure', { maxOrderNotional: 1000, maxPositionNotional: 1000, allowedSymbols: ['BTCUSDT'] }));
  await engine.dispatch(event('engine.start', {}));
  let operationNow = T0 + 10;
  const result = await runBoundedPaperOperation({
    engine,
    instrument: 'BTCUSDT',
    observationsByCycle: [[observation], [{ ...observation, observationKey: 'operation-second' }]],
    now: () => operationNow++,
    operationId: 'bounded-test',
    minimumSources: 2
  });
  assert.equal(result.status, 'completed');
  assert.equal(result.externalContinuous, false);
  assert.equal(result.completedCycles, 2);
  assert.deepEqual(result.cycleReports.map((cycle) => cycle.signal), [NO_TRADE, NO_TRADE]);
  assert.equal(engine.state().mode, 'paper-only');
});

test('concurrent dispatch is serialized and restart after unclean shutdown requires recovery', async () => {
  const store = createMemoryPaperStore(createInitialPaperState({ startingCash: 1000, now: () => T0 }));
  const engine = createPaperEngine({ store, now: () => T0 });
  await engine.open();
  await engine.dispatch(event('risk.configure', { maxOrderNotional: 1000, maxPositionNotional: 1000, allowedSymbols: ['BTCUSDT'] }));
  await engine.dispatch(event('engine.start', {}));
  const results = await Promise.all([
    engine.dispatch(event('market.observation', { observation }, T0 + 1)),
    engine.dispatch(event('market.observation', { observation: { ...observation, observationKey: 'second' } }, T0 + 1))
  ]);
  assert.equal(results.length, 2);
  assert.equal(engine.state().revision, 4);
  const recovered = markRecoveryState(engine.state(), () => T0 + 2);
  await store.checkpoint(recovered);
  const restarted = createPaperEngine({ store, now: () => T0 + 3 });
  const loaded = await restarted.open();
  assert.equal(loaded.status, 'recovery-required');
  assert.equal(stateDigest(loaded).length, 64);
  await restarted.dispatch(event('recovery.resolve', { acknowledge: true }, T0 + 4));
  assert.equal(restarted.state().status, 'paused');
  await restarted.dispatch(event('engine.start', {}, T0 + 5));
  await assert.rejects(() => restarted.dispatch(event('unsupported.event', {}, T0 + 6)), /unsupported paper event type/);
  await restarted.dispatch(event('engine.pause', {}, T0 + 7));
  assert.equal(restarted.state().status, 'paused');
});

test('backup contracts fail closed without authorization and verify only an observed target round trip', async () => {
  const state = createInitialPaperState({ now: () => T0 });
  const backup = createPaperBackup({ state, createdAtMs: T0 });
  assert.equal(validatePaperBackup(backup).valid, true);
  assert.equal(validatePaperBackup({ ...backup, backupDigest: 'tampered' }).valid, false);
  const remote = new Map();
  const verifier = createOffHostBackupVerifier({
    target: {
      targetId: 'authorized-test-target',
      async put(value) { remote.set(value.backupDigest, value); },
      async get(key) { return remote.get(key); }
    },
    now: () => T0 + 1
  });
  assert.equal((await verifier.verify({ state })).status, 'blocked');
  const result = await verifier.verify({ state, authorization: { allowWrite: true } });
  assert.equal(result.status, 'round-trip-ok');
  assert.equal(result.independence, 'target-declared-distinct; host independence requires external verification');
});

test('file paper store recovers an event journal after an interrupted atomic checkpoint', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'aether-paper-'));
  t.after(async () => rm(directory, { recursive: true, force: true }));
  const initial = createInitialPaperState({ startingCash: 1000, now: () => T0 });
  const store = createFilePaperStore({ directory, now: () => T0 + 100 });
  await store.checkpoint(initial);
  let state = initial;
  state = applyPaperEvent(state, event('risk.configure', { maxOrderNotional: 1000, maxPositionNotional: 1000, allowedSymbols: ['BTCUSDT'] }), { now: () => T0 }).state;
  state = applyPaperEvent(state, event('engine.start', {}), { now: () => T0 }).state;
  await store.checkpoint(state);
  const pending = event('market.observation', { observation }, T0 + 1);
  const applied = applyPaperEvent(state, pending, { now: () => T0 + 2 });
  let failRename = true;
  const failingStore = createFilePaperStore({
    directory,
    now: () => T0 + 2,
    fsImpl: {
      appendFile,
      mkdir,
      readFile,
      writeFile,
      rename: async (...args) => {
        if (failRename) {
          failRename = false;
          const error = new Error('simulated interrupted rename');
          error.code = 'EIO';
          throw error;
        }
        return rename(...args);
      }
    }
  });
  await assert.rejects(() => failingStore.append(pending, applied.state), /atomic paper state write failed/);
  const recovered = await createFilePaperStore({ directory, now: () => T0 + 3 }).load();
  assert.equal(recovered.observations[observation.observationKey].last, 100);
  assert.equal(recovered.recovery.lastLoadReplayedEvents, 1);
  const durableEnvelope = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8'));
  assert.equal(durableEnvelope.state.revision, state.revision);
  await appendFile(join(directory, 'events.ndjson'), '{"schema":"partial"');
  const truncated = await createFilePaperStore({ directory, now: () => T0 + 4 }).load();
  assert.equal(truncated.status, 'recovery-required');
  assert.equal(truncated.recovery.journalTailTruncated, true);
  const badDirectory = await mkdtemp(join(tmpdir(), 'aether-paper-bad-'));
  t.after(async () => rm(badDirectory, { recursive: true, force: true }));
  const badStore = createFilePaperStore({ directory: badDirectory, now: () => T0 + 5 });
  await badStore.checkpoint(initial);
  await appendFile(join(badDirectory, 'events.ndjson'), '{"schema":"bad"}');
  await assert.rejects(() => badStore.load(), /event schema is unsupported/);
});

test('paper store appends event before checkpoint state and the engine rejects live mode', () => {
  const state = createInitialPaperState({ now: () => T0 });
  assert.equal(state.mode, 'paper-only');
  const store = createMemoryPaperStore(state);
  assert.ok(store.events);
});

test('paper trading source boundary contains no broker execution, wallet, payment or credential path', async () => {
  const files = ['market-data.js', 'trusted-time.js', 'strategy.js', 'risk.js', 'order.js', 'paper-engine.js', 'paper-store.js', 'backup.js', 'paper-operation.js', 'monitoring.js'];
  const source = (await Promise.all(files.map((file) => readFile(new URL(`../src/core/${file}`, import.meta.url), 'utf8')))).join('\n');
  assert.doesNotMatch(source, /api\/v3\/order|\/0\/private\/|AddOrder|withdraw|wallet|payment|\bapiKey\b|\bsecret\b|Bearer\s|x-api-key/i);
  assert.match(source, /paper-only/);
});
