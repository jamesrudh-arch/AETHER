import { createHash, randomUUID } from 'node:crypto';
import { validateMarketObservation } from './market-data.js';
import { createOrderRecord, createPaperOrderIntent } from './order.js';

export const PAPER_ENGINE_SCHEMA = 'aether.paper-engine.state';
export const PAPER_ENGINE_SCHEMA_VERSION = 1;
export const PAPER_EVENT_SCHEMA = 'aether.paper-engine.event';
export const PAPER_EVENT_SCHEMA_VERSION = 1;
export const PAPER_ENGINE_STATUSES = Object.freeze(['created', 'running', 'paused', 'degraded', 'stopped', 'recovery-required']);
export const ORDER_STATUSES = Object.freeze(['accepted', 'partially-filled', 'filled', 'cancelled', 'rejected']);
export const SIDE_VALUES = Object.freeze(['buy', 'sell']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function json(value) { return JSON.stringify(value); }
function hash(value) { return createHash('sha256').update(json(value)).digest('hex'); }
function integer(value) { return Number.isSafeInteger(value); }
function positive(value) { return Number.isFinite(value) && value > 0; }
function nonNegative(value) { return Number.isFinite(value) && value >= 0; }
function utcNow() { return Date.now(); }

export class PaperEngineError extends Error {
  constructor(message, code = 'PAPER_ENGINE_INVALID') { super(message); this.name = 'PaperEngineError'; this.code = code; }
}

export function createInitialPaperState({
  engineId = 'paper-engine',
  baseCurrency = 'USD',
  startingCash = 0,
  now = utcNow
} = {}) {
  if (typeof engineId !== 'string' || engineId.length < 1 || engineId.length > 80) throw new PaperEngineError('engineId is invalid');
  if (typeof baseCurrency !== 'string' || !/^[A-Z]{3,8}$/.test(baseCurrency)) throw new PaperEngineError('baseCurrency is invalid');
  if (!nonNegative(startingCash)) throw new PaperEngineError('startingCash must be non-negative');
  const timestamp = now();
  if (!integer(timestamp) || timestamp < 0) throw new PaperEngineError('now must return an epoch millisecond integer');
  const state = {
    schema: PAPER_ENGINE_SCHEMA,
    schemaVersion: PAPER_ENGINE_SCHEMA_VERSION,
    engineId,
    mode: 'paper-only',
    status: 'created',
    revision: 0,
    createdAtMs: timestamp,
    updatedAtMs: timestamp,
    lastTrustedTimeMs: null,
    baseCurrency,
    balances: { [baseCurrency]: { available: startingCash, reserved: 0 } },
    positions: {},
    orders: {},
    processedEvents: {},
    observations: {},
    risk: { maxOrderNotional: 0, maxPositionNotional: 0, allowedSymbols: [] },
    lastEventHash: null,
    recovery: { cleanShutdown: false, lastCheckpointRevision: 0, pendingEventIds: [] }
  };
  return state;
}

export function validatePaperState(state) {
  const errors = [];
  if (!isPlainObject(state)) return { valid: false, errors: ['state must be a plain object'], value: null };
  if (state.schema !== PAPER_ENGINE_SCHEMA) errors.push('state schema is unsupported');
  if (state.schemaVersion !== PAPER_ENGINE_SCHEMA_VERSION) errors.push('state schema version is unsupported');
  if (typeof state.engineId !== 'string' || state.engineId.length < 1) errors.push('engineId is required');
  if (state.mode !== 'paper-only') errors.push('state mode must remain paper-only');
  if (!PAPER_ENGINE_STATUSES.includes(state.status)) errors.push('state status is unsupported');
  if (!integer(state.revision) || state.revision < 0) errors.push('revision must be a non-negative integer');
  for (const field of ['createdAtMs', 'updatedAtMs']) if (!integer(state[field]) || state[field] < 0) errors.push(`${field} is invalid`);
  if (integer(state.createdAtMs) && integer(state.updatedAtMs) && state.updatedAtMs < state.createdAtMs) errors.push('updatedAtMs cannot precede createdAtMs');
  if (state.lastTrustedTimeMs !== null && (!integer(state.lastTrustedTimeMs) || state.lastTrustedTimeMs < 0)) errors.push('lastTrustedTimeMs is invalid');
  if (typeof state.baseCurrency !== 'string' || !/^[A-Z]{3,8}$/.test(state.baseCurrency)) errors.push('baseCurrency is invalid');
  for (const field of ['balances', 'positions', 'orders', 'processedEvents', 'observations']) if (!isPlainObject(state[field])) errors.push(`${field} must be an object`);
  if (!isPlainObject(state.risk)) errors.push('risk must be an object');
  if (!isPlainObject(state.recovery)) errors.push('recovery must be an object');
  if (state.risk && (!nonNegative(state.risk.maxOrderNotional) || !nonNegative(state.risk.maxPositionNotional) || !Array.isArray(state.risk.allowedSymbols))) errors.push('risk limits are invalid');
  if (state.recovery && (!Array.isArray(state.recovery.pendingEventIds) || !integer(state.recovery.lastCheckpointRevision))) errors.push('recovery metadata is invalid');
  return { valid: errors.length === 0, errors, value: errors.length === 0 ? state : null };
}

function eventHash(event) {
  const { hash: ignored, ...unsigned } = event;
  return hash(unsigned);
}

export function createPaperEvent({ type, payload, eventId = randomUUID(), occurredAtMs, actor = 'engine' } = {}) {
  if (typeof type !== 'string' || !/^[a-z][a-z0-9_.-]{2,80}$/.test(type)) throw new PaperEngineError('event type is invalid');
  if (!isPlainObject(payload)) throw new PaperEngineError('event payload must be a plain object');
  if (!integer(occurredAtMs) || occurredAtMs < 0) throw new PaperEngineError('event occurredAtMs must be an epoch millisecond integer');
  if (typeof eventId !== 'string' || eventId.length < 1 || eventId.length > 120) throw new PaperEngineError('eventId is invalid');
  const event = { schema: PAPER_EVENT_SCHEMA, schemaVersion: PAPER_EVENT_SCHEMA_VERSION, eventId, type, payload: clone(payload), occurredAtMs, actor };
  return { ...event, hash: eventHash(event) };
}

export function validatePaperEvent(event) {
  const errors = [];
  if (!isPlainObject(event)) return { valid: false, errors: ['event must be a plain object'], value: null };
  if (event.schema !== PAPER_EVENT_SCHEMA) errors.push('event schema is unsupported');
  if (event.schemaVersion !== PAPER_EVENT_SCHEMA_VERSION) errors.push('event schema version is unsupported');
  if (typeof event.eventId !== 'string' || event.eventId.length < 1) errors.push('eventId is required');
  if (typeof event.type !== 'string' || !/^[a-z][a-z0-9_.-]{2,80}$/.test(event.type)) errors.push('event type is invalid');
  if (!isPlainObject(event.payload)) errors.push('event payload must be a plain object');
  if (!integer(event.occurredAtMs) || event.occurredAtMs < 0) errors.push('event occurredAtMs is invalid');
  if (typeof event.actor !== 'string' || event.actor.length < 1 || event.actor.length > 80) errors.push('event actor is invalid');
  if (typeof event.hash !== 'string' || event.hash !== eventHash(event)) errors.push('event hash is invalid');
  return { valid: errors.length === 0, errors, value: errors.length === 0 ? event : null };
}

export function deterministicFill({ side, quantity, limitPrice, bid, ask, feeRate = 0 } = {}) {
  if (!SIDE_VALUES.includes(side)) throw new PaperEngineError('order side is invalid');
  if (!positive(quantity) || !positive(limitPrice) || !positive(bid) || !positive(ask)) throw new PaperEngineError('fill inputs must be positive');
  if (!nonNegative(feeRate) || feeRate > 1) throw new PaperEngineError('feeRate is invalid');
  const executable = side === 'buy' ? ask <= limitPrice : bid >= limitPrice;
  if (!executable) return { filledQuantity: 0, price: null, fee: 0, status: 'accepted', reason: 'limit-not-marketable' };
  const price = side === 'buy' ? ask : bid;
  const notional = quantity * price;
  return { filledQuantity: quantity, price, fee: notional * feeRate, status: 'filled', reason: 'deterministic-top-of-book' };
}

function balance(state, currency) {
  state.balances[currency] ||= { available: 0, reserved: 0 };
  return state.balances[currency];
}

function applyOrder(state, event) {
  const { orderId, symbol, instrument = symbol, side, quantity, limitPrice, feeRate = 0, evidenceKeys = [] } = event.payload;
  if (typeof orderId !== 'string' || typeof symbol !== 'string' || !SIDE_VALUES.includes(side) || !positive(quantity) || !positive(limitPrice)) throw new PaperEngineError('order request is invalid', 'ORDER_INVALID');
  if (state.orders[orderId]) throw new PaperEngineError('duplicate order id', 'ORDER_DUPLICATE');
  if (!state.risk.allowedSymbols.includes(symbol) && !state.risk.allowedSymbols.includes(instrument)) throw new PaperEngineError('symbol is not eligible', 'ORDER_SYMBOL_NOT_ALLOWED');
  const notional = quantity * limitPrice;
  if (state.risk.maxOrderNotional <= 0 || notional > state.risk.maxOrderNotional) throw new PaperEngineError('order exceeds risk notional limit', 'ORDER_RISK_LIMIT');
  const existingPosition = state.positions[symbol]?.quantity || 0;
  const existingAverage = state.positions[symbol]?.averageEntryPrice || 0;
  if (side === 'buy' && (state.risk.maxPositionNotional <= 0 || (existingPosition * existingAverage) + notional > state.risk.maxPositionNotional)) throw new PaperEngineError('order exceeds position risk limit', 'ORDER_POSITION_RISK_LIMIT');
  const reservedSellQuantity = Object.values(state.orders).filter((order) => order.symbol === symbol && order.side === 'sell' && ['accepted', 'partially-filled'].includes(order.status)).reduce((sum, order) => sum + order.remainingQuantity, 0);
  if (side === 'sell' && existingPosition - reservedSellQuantity < quantity) throw new PaperEngineError('order exceeds paper position', 'ORDER_INSUFFICIENT_POSITION');
  const intent = createPaperOrderIntent({ orderId, instrument, symbol, side, quantity, limitPrice, evidenceKeys, createdAtMs: event.occurredAtMs, clientEventId: event.eventId });
  const reserve = notional;
  const cash = balance(state, state.baseCurrency);
  if (side === 'buy' && cash.available < reserve) throw new PaperEngineError('insufficient paper cash', 'ORDER_INSUFFICIENT_FUNDS');
  if (side === 'buy') { cash.available -= reserve; cash.reserved += reserve; }
  state.orders[orderId] = createOrderRecord(intent, { feeRate });
}

function applyObservation(state, event) {
  const observation = event.payload.observation;
  const validation = validateMarketObservation(observation);
  if (!validation.valid) throw new PaperEngineError(`invalid market observation: ${validation.errors.join('; ')}`, 'OBSERVATION_INVALID');
  const key = observation.observationKey;
  if (state.observations[key]) {
    if (hash(state.observations[key]) !== hash(observation)) throw new PaperEngineError('observation key was reused with different evidence', 'OBSERVATION_CONFLICT');
    return { duplicate: true };
  }
  state.observations[key] = clone(observation);
  if (observation.quality === 'trusted-provider') state.lastTrustedTimeMs = state.lastTrustedTimeMs === null ? observation.sourceTimestampMs : Math.max(state.lastTrustedTimeMs, observation.sourceTimestampMs);
  return { duplicate: false };
}

function applyFill(state, event) {
  const { orderId, observationKey } = event.payload;
  const order = state.orders[orderId];
  const observation = state.observations[observationKey];
  if (!order || !observation) throw new PaperEngineError('fill references unknown order or observation', 'FILL_REFERENCE_INVALID');
  if (order.evidenceKeys?.length > 0 && !order.evidenceKeys.includes(observationKey)) throw new PaperEngineError('fill evidence is not attached to the order intent', 'FILL_EVIDENCE_MISMATCH');
  if (order.status === 'filled' || order.status === 'cancelled' || order.status === 'rejected') return { duplicate: true };
  const fill = deterministicFill({ side: order.side, quantity: order.remainingQuantity, limitPrice: order.limitPrice, bid: observation.bid, ask: observation.ask, feeRate: order.feeRate });
  if (fill.filledQuantity === 0) return { filled: false };
  const cash = balance(state, state.baseCurrency);
  const gross = fill.filledQuantity * fill.price;
  if (order.side === 'buy') {
    cash.reserved -= order.remainingQuantity * order.limitPrice;
    cash.available += order.remainingQuantity * order.limitPrice - gross - fill.fee;
    if (cash.available < 0) throw new PaperEngineError('paper cash invariant would be violated', 'ACCOUNTING_INVARIANT');
  } else {
    cash.available += gross - fill.fee;
  }
  const position = state.positions[order.symbol] ||= { quantity: 0, averageEntryPrice: 0, realizedPnl: 0, updatedAtMs: event.occurredAtMs };
  if (order.side === 'buy') {
    const totalCost = position.quantity * position.averageEntryPrice + gross;
    position.quantity += fill.filledQuantity;
    position.averageEntryPrice = totalCost / position.quantity;
  } else {
    if (position.quantity < fill.filledQuantity) throw new PaperEngineError('paper shorting is disabled', 'POSITION_INSUFFICIENT');
    position.realizedPnl += (fill.price - position.averageEntryPrice) * fill.filledQuantity - fill.fee;
    position.quantity -= fill.filledQuantity;
    if (position.quantity === 0) position.averageEntryPrice = 0;
  }
  position.updatedAtMs = event.occurredAtMs;
  order.filledQuantity += fill.filledQuantity;
  order.remainingQuantity = 0;
  order.averageFillPrice = fill.price;
  order.fee += fill.fee;
  order.status = 'filled';
  order.updatedAtMs = event.occurredAtMs;
  return { filled: true, fill };
}

export function applyPaperEvent(inputState, event, { now = utcNow } = {}) {
  const state = clone(inputState);
  const stateValidation = validatePaperState(state);
  if (!stateValidation.valid) throw new PaperEngineError(`state is invalid: ${stateValidation.errors.join('; ')}`, 'STATE_INVALID');
  const priorInvariants = verifyAccountingInvariants(state);
  if (!priorInvariants.valid) throw new PaperEngineError(`state accounting invariant failed: ${priorInvariants.errors.join('; ')}`, 'ACCOUNTING_INVARIANT');
  const eventValidation = validatePaperEvent(event);
  if (!eventValidation.valid) throw new PaperEngineError(`event is invalid: ${eventValidation.errors.join('; ')}`, 'EVENT_INVALID');
  if (state.processedEvents[event.eventId]) {
    if (state.processedEvents[event.eventId] !== event.hash) throw new PaperEngineError('event id was reused with a different payload', 'EVENT_ID_CONFLICT');
    return { state, result: { duplicate: true, eventId: event.eventId } };
  }
  if (state.lastTrustedTimeMs !== null && event.occurredAtMs < state.lastTrustedTimeMs) throw new PaperEngineError('event time is older than trusted engine time', 'EVENT_TIME_NON_MONOTONIC');
  const timestamp = now();
  if (!integer(timestamp) || timestamp < state.updatedAtMs) throw new PaperEngineError('engine clock moved backwards', 'ENGINE_TIME_NON_MONOTONIC');
  if (event.occurredAtMs > timestamp + 30_000) throw new PaperEngineError('event time is implausibly in the future', 'EVENT_TIME_FUTURE');
  let result = { applied: true };
  if (event.type === 'engine.start') {
    if (!['created', 'paused', 'degraded'].includes(state.status)) throw new PaperEngineError('engine cannot start from current state', 'ENGINE_LIFECYCLE_INVALID');
    state.status = 'running';
  } else if (event.type === 'engine.pause') {
    if (state.status !== 'running') throw new PaperEngineError('engine can only pause while running', 'ENGINE_LIFECYCLE_INVALID');
    state.status = 'paused';
  } else if (event.type === 'engine.stop') {
    if (!['running', 'paused', 'degraded'].includes(state.status)) throw new PaperEngineError('engine cannot stop from current state', 'ENGINE_LIFECYCLE_INVALID');
    state.status = 'stopped';
    state.recovery.cleanShutdown = true;
  } else if (event.type === 'market.observation') {
    if (!['running', 'degraded'].includes(state.status)) throw new PaperEngineError('market observations require a running engine', 'ENGINE_LIFECYCLE_INVALID');
    result = applyObservation(state, event);
  } else if (event.type === 'order.submit') {
    if (state.status !== 'running') throw new PaperEngineError('orders require a running engine', 'ENGINE_LIFECYCLE_INVALID');
    applyOrder(state, event);
  } else if (event.type === 'order.fill') {
    if (state.status !== 'running') throw new PaperEngineError('fills require a running engine', 'ENGINE_LIFECYCLE_INVALID');
    result = applyFill(state, event);
  } else if (event.type === 'risk.configure') {
    const { maxOrderNotional, maxPositionNotional, allowedSymbols } = event.payload;
    if (!nonNegative(maxOrderNotional) || !nonNegative(maxPositionNotional) || !Array.isArray(allowedSymbols) || allowedSymbols.some((symbol) => typeof symbol !== 'string')) throw new PaperEngineError('risk configuration is invalid', 'RISK_INVALID');
    state.risk = { maxOrderNotional, maxPositionNotional, allowedSymbols: [...new Set(allowedSymbols)].sort() };
  } else if (event.type === 'recovery.mark') {
    if (event.payload.cleanShutdown === true) { state.recovery.cleanShutdown = true; state.status = 'stopped'; } else { state.recovery.cleanShutdown = false; state.status = 'recovery-required'; }
  } else if (event.type === 'recovery.resolve') {
    if (state.status !== 'recovery-required' || event.payload.acknowledge !== true) throw new PaperEngineError('recovery requires an explicit acknowledgement', 'RECOVERY_ACK_REQUIRED');
    state.recovery.cleanShutdown = false;
    state.recovery.pendingEventIds = [];
    state.status = 'paused';
  } else throw new PaperEngineError(`unsupported paper event type: ${event.type}`, 'EVENT_TYPE_UNSUPPORTED');
  const invariants = verifyAccountingInvariants(state);
  if (!invariants.valid) throw new PaperEngineError(`accounting invariant failed: ${invariants.errors.join('; ')}`, 'ACCOUNTING_INVARIANT');
  state.processedEvents[event.eventId] = event.hash;
  state.lastEventHash = event.hash;
  state.revision += 1;
  state.updatedAtMs = timestamp;
  state.recovery.lastCheckpointRevision = state.revision;
  return { state, result };
}

export function createPaperEngine({ store, now = utcNow } = {}) {
  if (!store || typeof store.load !== 'function' || typeof store.append !== 'function') throw new PaperEngineError('engine requires a durable store');
  let state = null;
  let queue = Promise.resolve();
  return {
    async open() {
      const loaded = await store.load();
      if (!loaded) throw new PaperEngineError('durable store has no state', 'STATE_MISSING');
      const validation = validatePaperState(loaded);
      if (!validation.valid) throw new PaperEngineError(`durable state is invalid: ${validation.errors.join('; ')}`, 'STATE_INVALID');
      state = clone(loaded);
      if (!state.recovery.cleanShutdown && state.revision > 0 && state.status !== 'created') state.status = 'recovery-required';
      return clone(state);
    },
    async dispatch(event) {
      const operation = queue.catch(() => {}).then(async () => {
        if (!state) throw new PaperEngineError('engine must be opened before dispatch');
        const applied = applyPaperEvent(state, event, { now });
        if (!applied.result.duplicate) {
          await store.append(event, applied.state);
          state = applied.state;
        }
        return clone(applied);
      });
      queue = operation.catch(() => {});
      return operation;
    },
    state() { return state ? clone(state) : null; },
    async checkpoint() {
      if (!state) throw new PaperEngineError('engine is not open');
      await store.checkpoint?.(state);
      return clone(state);
    }
  };
}

export function createMemoryPaperStore(initialState = null) {
  let state = initialState ? clone(initialState) : null;
  const events = [];
  return {
    async load() { return state ? clone(state) : null; },
    async append(event, nextState) { events.push(clone(event)); state = clone(nextState); },
    async checkpoint(nextState) { state = clone(nextState); },
    events() { return clone(events); }
  };
}

export function stateDigest(state) {
  const validation = validatePaperState(state);
  if (!validation.valid) throw new PaperEngineError(validation.errors.join('; '), 'STATE_INVALID');
  return hash(state);
}

export function markRecoveryState(state, now = utcNow) {
  const next = clone(state);
  const timestamp = now();
  if (!integer(timestamp) || timestamp < next.updatedAtMs) throw new PaperEngineError('recovery timestamp moved backwards', 'ENGINE_TIME_NON_MONOTONIC');
  next.recovery.cleanShutdown = false;
  next.status = 'recovery-required';
  next.updatedAtMs = timestamp;
  return next;
}

export function verifyAccountingInvariants(state) {
  const errors = [];
  for (const [currency, value] of Object.entries(state.balances || {})) {
    if (!isPlainObject(value) || !nonNegative(value.available) || !nonNegative(value.reserved)) errors.push(`${currency}: balance is negative or invalid`);
  }
  for (const [symbol, position] of Object.entries(state.positions || {})) {
    if (!isPlainObject(position) || !nonNegative(position.quantity) || !nonNegative(position.averageEntryPrice) || !Number.isFinite(position.realizedPnl)) errors.push(`${symbol}: position is invalid`);
  }
  for (const [orderId, order] of Object.entries(state.orders || {})) {
    if (!isPlainObject(order) || !positive(order.quantity) || !nonNegative(order.filledQuantity) || !nonNegative(order.remainingQuantity) || order.filledQuantity + order.remainingQuantity > order.quantity) errors.push(`${order.orderId || orderId}: order quantities violate conservation`);
  }
  return { valid: errors.length === 0, errors };
}
