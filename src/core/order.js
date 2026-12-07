export const ORDER_INTENT_SCHEMA = 'aether.paper-order.intent';
export const ORDER_INTENT_SCHEMA_VERSION = 1;
export const ORDER_LIFECYCLE = Object.freeze(['accepted', 'partially-filled', 'filled', 'cancelled', 'rejected']);

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function positive(value) { return Number.isFinite(value) && value > 0; }
function integer(value) { return Number.isSafeInteger(value) && value >= 0; }

export class OrderError extends Error {
  constructor(message, code = 'ORDER_INVALID') { super(message); this.name = 'OrderError'; this.code = code; }
}

export function createPaperOrderIntent({
  orderId,
  instrument,
  symbol = instrument,
  side,
  quantity,
  limitPrice,
  evidenceKeys = [],
  createdAtMs,
  clientEventId
} = {}) {
  const intent = { schema: ORDER_INTENT_SCHEMA, schemaVersion: ORDER_INTENT_SCHEMA_VERSION, orderId, instrument, symbol, side, quantity, limitPrice, evidenceKeys: [...evidenceKeys], createdAtMs, clientEventId };
  const validation = validatePaperOrderIntent(intent);
  if (!validation.valid) throw new OrderError(validation.errors.join('; '));
  return intent;
}

export function validatePaperOrderIntent(intent) {
  const errors = [];
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) return { valid: false, errors: ['order intent must be an object'], value: null };
  if (intent.schema !== ORDER_INTENT_SCHEMA) errors.push('order intent schema is unsupported');
  if (intent.schemaVersion !== ORDER_INTENT_SCHEMA_VERSION) errors.push('order intent schema version is unsupported');
  if (typeof intent.orderId !== 'string' || intent.orderId.length < 1 || intent.orderId.length > 120) errors.push('orderId is invalid');
  if (typeof intent.instrument !== 'string' || !/^[A-Za-z0-9._:/-]{2,40}$/.test(intent.instrument)) errors.push('instrument is invalid');
  if (typeof intent.symbol !== 'string' || intent.symbol.length < 2 || intent.symbol.length > 32) errors.push('symbol is invalid');
  if (!['buy', 'sell'].includes(intent.side)) errors.push('side is invalid');
  if (!positive(intent.quantity)) errors.push('quantity must be positive');
  if (!positive(intent.limitPrice)) errors.push('limitPrice must be positive');
  if (!Array.isArray(intent.evidenceKeys) || intent.evidenceKeys.some((key) => typeof key !== 'string' || key.length < 1 || key.length > 240)) errors.push('evidenceKeys are invalid');
  if (!integer(intent.createdAtMs)) errors.push('createdAtMs is invalid');
  if (typeof intent.clientEventId !== 'string' || intent.clientEventId.length < 1 || intent.clientEventId.length > 120) errors.push('clientEventId is required');
  return { valid: errors.length === 0, errors, value: errors.length === 0 ? clone(intent) : null };
}

export function createOrderRecord(intent, { feeRate = 0 } = {}) {
  const validation = validatePaperOrderIntent(intent);
  if (!validation.valid) throw new OrderError(validation.errors.join('; '));
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 1) throw new OrderError('feeRate is invalid');
  return {
    ...clone(intent),
    feeRate,
    remainingQuantity: intent.quantity,
    status: 'accepted',
    filledQuantity: 0,
    averageFillPrice: null,
    fee: 0,
    updatedAtMs: intent.createdAtMs
  };
}

export function transitionOrder(order, { status, filledQuantity = order.filledQuantity, fillPrice = order.averageFillPrice, fee = order.fee, updatedAtMs } = {}) {
  if (!ORDER_LIFECYCLE.includes(status)) throw new OrderError('unsupported order lifecycle status');
  if (!order || typeof order !== 'object' || !positive(order.quantity)) throw new OrderError('order record is invalid');
  if (!Number.isFinite(filledQuantity) || filledQuantity < 0 || filledQuantity > order.quantity) throw new OrderError('filledQuantity violates conservation');
  if (!Number.isFinite(fee) || fee < 0) throw new OrderError('fee is invalid');
  if (!integer(updatedAtMs)) throw new OrderError('updatedAtMs is invalid');
  if (['filled', 'cancelled', 'rejected'].includes(order.status) && status !== order.status) throw new OrderError('terminal order cannot transition');
  if (status === 'filled' && filledQuantity !== order.quantity) throw new OrderError('filled order must conserve full quantity');
  if (status === 'partially-filled' && (filledQuantity <= 0 || filledQuantity >= order.quantity)) throw new OrderError('partial fill quantity is invalid');
  return { ...clone(order), status, filledQuantity, remainingQuantity: order.quantity - filledQuantity, averageFillPrice: fillPrice, fee, updatedAtMs };
}
