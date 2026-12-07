import { verifyAccountingInvariants } from './paper-engine.js';

export const MONITOR_SCHEMA = 'aether.paper-monitor.snapshot';
export const MONITOR_SCHEMA_VERSION = 1;

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function nonNegative(value) { return Number.isFinite(value) && value >= 0; }

export class MonitoringError extends Error {
  constructor(message, code = 'MONITORING_INVALID') { super(message); this.name = 'MonitoringError'; this.code = code; }
}

export function createPaperMonitor({ engineId = 'paper-engine', now = () => Date.now() } = {}) {
  if (typeof engineId !== 'string' || engineId.length < 1) throw new MonitoringError('engineId is required');
  const counts = {
    events: 0,
    duplicateEvents: 0,
    observations: 0,
    invalidObservations: 0,
    staleEvidence: 0,
    conflictingEvidence: 0,
    noTradeSignals: 0,
    approvedSignals: 0,
    orders: 0,
    fills: 0,
    rejectedOrders: 0,
    errors: 0
  };
  const processed = new Set();
  const errors = [];
  return {
    record(event, { result = null, error = null } = {}) {
      if (!event || typeof event.eventId !== 'string') throw new MonitoringError('event with eventId is required');
      if (processed.has(event.eventId)) { counts.duplicateEvents += 1; return { duplicate: true }; }
      processed.add(event.eventId);
      counts.events += 1;
      if (event.type === 'market.observation') counts.observations += 1;
      if (event.type === 'order.fill' && result?.filled) counts.fills += 1;
      if (event.type === 'order.submit') counts.orders += 1;
      if (error) {
        counts.errors += 1;
        if (errors.length < 100) errors.push({ eventId: event.eventId, type: event.type, code: error.code || 'UNKNOWN', message: error.message || 'unknown error' });
      }
      return { duplicate: false };
    },
    recordEvidence({ state, signal, evidence } = {}) {
      if (evidence?.state === 'stale') counts.staleEvidence += 1;
      if (evidence?.state === 'conflicting') counts.conflictingEvidence += 1;
      if (signal?.type === 'NO_TRADE') counts.noTradeSignals += 1;
      if (signal?.type === 'BUY' || signal?.type === 'SELL') counts.approvedSignals += 1;
      if (state && !verifyAccountingInvariants(state).valid) counts.errors += 1;
    },
    snapshot({ state = null } = {}) {
      const timestamp = now();
      if (!Number.isSafeInteger(timestamp) || timestamp < 0) throw new MonitoringError('now must return an epoch millisecond integer');
      const invariant = state ? verifyAccountingInvariants(state) : { valid: true, errors: [] };
      return {
        schema: MONITOR_SCHEMA,
        schemaVersion: MONITOR_SCHEMA_VERSION,
        engineId,
        capturedAtMs: timestamp,
        mode: 'paper-only',
        engineStatus: state?.status || 'unknown',
        engineRevision: state?.revision ?? null,
        counts: clone(counts),
        invariant,
        errors: clone(errors)
      };
    }
  };
}

export function calculatePaperAnalytics({ state, markObservation = null, nowMs = null, maxMarkAgeMs = 30_000 } = {}) {
  if (!state || state.mode !== 'paper-only') throw new MonitoringError('paper-only state is required');
  const invariant = verifyAccountingInvariants(state);
  if (!invariant.valid) throw new MonitoringError(`accounting invariant failed: ${invariant.errors.join('; ')}`, 'ACCOUNTING_INVARIANT');
  const orders = Object.values(state.orders || {});
  const fills = orders.filter((order) => order.filledQuantity > 0);
  const fees = fills.reduce((sum, order) => sum + order.fee, 0);
  const realizedPnl = Object.values(state.positions || {}).reduce((sum, position) => sum + position.realizedPnl, 0);
  const report = {
    mode: 'paper-only',
    status: state.status,
    revision: state.revision,
    orderCount: orders.length,
    filledOrderCount: fills.length,
    filledNotional: fills.reduce((sum, order) => sum + order.filledQuantity * order.averageFillPrice, 0),
    fees,
    realizedPnl,
    unrealizedPnl: null,
    valuationStatus: 'unavailable-without-trusted-observation'
  };
  const markIsFresh = markObservation && markObservation.quality === 'trusted-provider' && Number.isSafeInteger(nowMs) && nowMs >= markObservation.sourceTimestampMs && nowMs - markObservation.sourceTimestampMs <= maxMarkAgeMs;
  if (markIsFresh) {
    const position = state.positions?.[markObservation.symbol];
    if (position) {
      report.unrealizedPnl = (markObservation.last - position.averageEntryPrice) * position.quantity;
      report.valuationStatus = 'trusted-provider-observation';
    }
  }
  return report;
}

export function validateOperationalReport(report) {
  const errors = [];
  if (!report || report.mode !== 'paper-only') errors.push('report must remain paper-only');
  for (const field of ['orderCount', 'filledOrderCount', 'filledNotional', 'fees']) if (!nonNegative(report?.[field])) errors.push(`${field} is invalid`);
  if (!Number.isFinite(report?.realizedPnl)) errors.push('realizedPnl is invalid');
  if (report?.unrealizedPnl !== null && !Number.isFinite(report?.unrealizedPnl)) errors.push('unrealizedPnl is invalid');
  if (!['unavailable-without-trusted-observation', 'trusted-provider-observation'].includes(report?.valuationStatus)) errors.push('valuationStatus is invalid');
  return { valid: errors.length === 0, errors };
}
