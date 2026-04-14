import type {
  BrokerFlowDailyPayload,
  BrokerFlowSidePayload,
  ClickHouseBrokerFlowDailyWrite,
} from "@/features/data-platform/contracts/broker-flow-payloads";

function toDateKey(input: Date | string): string {
  if (input instanceof Date) {
    return input.toISOString().slice(0, 10);
  }

  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  return new Date(trimmed).toISOString().slice(0, 10);
}

function toBigInt(value: bigint | number | undefined): bigint {
  if (typeof value === "bigint") {
    return value < BigInt(0) ? -value : value;
  }

  return BigInt(Math.round(Math.abs(value ?? 0)));
}

function normalizeFrequency(value: number | undefined): number {
  return Math.max(0, Math.round(Math.abs(value ?? 0)));
}

function normalizePrice(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, value ?? 0);
}

function normalizeSide(side: BrokerFlowSidePayload | undefined) {
  return {
    value: toBigInt(side?.value),
    lot: toBigInt(side?.lot),
    frequency: normalizeFrequency(side?.frequency),
    avgPrice: normalizePrice(side?.avgPrice),
  };
}

export function mapBrokerFlowDailyToClickHouse(
  payload: BrokerFlowDailyPayload,
): ClickHouseBrokerFlowDailyWrite {
  const allBuy = normalizeSide(payload.all?.buy);
  const allSell = normalizeSide(payload.all?.sell);
  const foreignBuy = normalizeSide(payload.foreign?.buy);
  const foreignSell = normalizeSide(payload.foreign?.sell);

  return {
    trade_date: toDateKey(payload.date),
    broker_code: payload.brokerCode.trim().toUpperCase(),
    stock_symbol: payload.stockSymbol.trim().toUpperCase(),
    all_buy_value: allBuy.value,
    all_buy_lot: allBuy.lot,
    all_buy_freq: allBuy.frequency,
    all_buy_avg_price: allBuy.avgPrice,
    all_sell_value: allSell.value,
    all_sell_lot: allSell.lot,
    all_sell_freq: allSell.frequency,
    all_sell_avg_price: allSell.avgPrice,
    foreign_buy_value: foreignBuy.value,
    foreign_buy_lot: foreignBuy.lot,
    foreign_buy_freq: foreignBuy.frequency,
    foreign_buy_avg_price: foreignBuy.avgPrice,
    foreign_sell_value: foreignSell.value,
    foreign_sell_lot: foreignSell.lot,
    foreign_sell_freq: foreignSell.frequency,
    foreign_sell_avg_price: foreignSell.avgPrice,
  };
}
