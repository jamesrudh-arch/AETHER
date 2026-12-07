export const RISK_DECISIONS = Object.freeze(['APPROVED', 'NO_TRADE']);

function finitePositive(value) { return Number.isFinite(value) && value > 0; }
function nonNegative(value) { return Number.isFinite(value) && value >= 0; }

export class RiskError extends Error {
  constructor(message, code = 'RISK_INVALID') { super(message); this.name = 'RiskError'; this.code = code; }
}

function noTrade(reason, details = {}) {
  return { decision: 'NO_TRADE', eligible: false, reason, ...details };
}

export function evaluateOrderRisk({
  signal,
  evidence,
  order,
  account = {},
  policy = {}
} = {}) {
  if (!signal || !['BUY', 'SELL', 'NO_TRADE'].includes(signal.type)) throw new RiskError('validated strategy signal is required');
  if (!evidence || evidence.state !== 'ready') return noTrade(`market-${evidence?.state || 'unavailable'}`);
  if (signal.type === 'NO_TRADE') return noTrade(signal.reason || 'strategy-no-trade', { signal });
  if (signal.instrument !== evidence.instrument) return noTrade('instrument-mismatch');
  if (!order || typeof order !== 'object') throw new RiskError('order proposal is required');

  const side = signal.type === 'BUY' ? 'buy' : 'sell';
  const instrument = signal.instrument;
  const quantity = Number(order.quantity);
  const limitPrice = Number(order.limitPrice);
  const maxOrderNotional = Number(policy.maxOrderNotional);
  const maxPositionNotional = Number(policy.maxPositionNotional);
  const availableCash = Number(account.availableCash ?? 0);
  const positionQuantity = Number(account.positionQuantity ?? 0);
  const currentPositionNotional = Number(account.currentPositionNotional ?? positionQuantity * evidence.mid);
  const allowShort = policy.allowShort === true;

  if (!finitePositive(quantity) || !finitePositive(limitPrice)) return noTrade('order-terms-invalid');
  if (!nonNegative(availableCash) || !nonNegative(positionQuantity) || !nonNegative(currentPositionNotional)) return noTrade('account-state-invalid');
  if (!finitePositive(maxOrderNotional) || quantity * limitPrice > maxOrderNotional) return noTrade('order-notional-limit', { notional: quantity * limitPrice, maxOrderNotional });
  const projectedPositionNotional = side === 'buy' ? currentPositionNotional + quantity * limitPrice : Math.max(0, currentPositionNotional - quantity * limitPrice);
  if (!finitePositive(maxPositionNotional) || projectedPositionNotional > maxPositionNotional) return noTrade('position-notional-limit', { projectedPositionNotional, maxPositionNotional });
  if (Array.isArray(policy.allowedInstruments) && !policy.allowedInstruments.includes(instrument)) return noTrade('instrument-not-allowed');
  if (side === 'buy' && (!nonNegative(availableCash) || availableCash < quantity * limitPrice)) return noTrade('insufficient-paper-cash', { requiredCash: quantity * limitPrice, availableCash });
  if (side === 'sell' && (!allowShort && (!nonNegative(positionQuantity) || positionQuantity < quantity))) return noTrade('insufficient-paper-position', { requiredQuantity: quantity, positionQuantity });

  return {
    decision: 'APPROVED',
    eligible: true,
    reason: 'risk-limits-passed',
    instrument,
    side,
    quantity,
    limitPrice,
    notional: quantity * limitPrice,
    evidenceKeys: [...(evidence.observationKeys || [])],
    signal: { type: signal.type, reason: signal.reason }
  };
}
