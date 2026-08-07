export type BrokerFlowPoint = {
  tradeDate: string;
  brokerCode: string;
  stockSymbol: string;
  allBuyValue: number;
  allSellValue: number;
  foreignBuyValue: number;
  foreignSellValue: number;
};

export type BrokerFlowFeatureSnapshot = {
  symbol: string;
  asOfDate: string;
  sourceMaxTradeDate: string | null;
  windowDays: number;
  coveredSessions: number;
  brokerCount: number;
  allNetValue: number;
  foreignNetValue: number;
  grossValue: number;
  netToGrossRatio: number | null;
  topBuyerConcentration: number | null;
  topSellerConcentration: number | null;
  persistentNetBuyBrokerCount: number;
  persistentNetSellBrokerCount: number;
};

export function buildBrokerFlowFeatureSnapshot(params: {
  rows: BrokerFlowPoint[];
  symbol: string;
  asOfDate: string;
  windowDays?: number;
}): BrokerFlowFeatureSnapshot {
  const symbol = params.symbol.trim().toUpperCase();
  const asOfDate = params.asOfDate.trim().slice(0, 10);
  const windowDays = Math.max(1, Math.floor(params.windowDays ?? 5));
  const dates = Array.from(new Set(params.rows
    .filter((row) => row.stockSymbol.trim().toUpperCase() === symbol && row.tradeDate <= asOfDate)
    .map((row) => row.tradeDate)))
    .sort((left, right) => right.localeCompare(left))
    .slice(0, windowDays);
  const dateSet = new Set(dates);
  const rows = params.rows.filter((row) =>
    row.stockSymbol.trim().toUpperCase() === symbol && dateSet.has(row.tradeDate)
  );
  const brokerTotals = new Map<string, { buy: number; sell: number; positiveDays: number; negativeDays: number }>();
  let allNetValue = 0;
  let foreignNetValue = 0;
  let grossValue = 0;

  for (const row of rows) {
    const broker = row.brokerCode.trim().toUpperCase();
    const buy = Math.max(0, row.allBuyValue);
    const sell = Math.max(0, row.allSellValue);
    const net = buy - sell;
    allNetValue += net;
    foreignNetValue += Math.max(0, row.foreignBuyValue) - Math.max(0, row.foreignSellValue);
    grossValue += buy + sell;
    const total = brokerTotals.get(broker) ?? { buy: 0, sell: 0, positiveDays: 0, negativeDays: 0 };
    total.buy += buy;
    total.sell += sell;
    if (net > 0) total.positiveDays += 1;
    if (net < 0) total.negativeDays += 1;
    brokerTotals.set(broker, total);
  }

  const buys = Array.from(brokerTotals.values()).map((row) => row.buy);
  const sells = Array.from(brokerTotals.values()).map((row) => row.sell);
  const totalBuy = buys.reduce((sum, value) => sum + value, 0);
  const totalSell = sells.reduce((sum, value) => sum + value, 0);
  const persistenceThreshold = Math.max(1, Math.ceil(dates.length * 0.6));

  return {
    symbol,
    asOfDate,
    sourceMaxTradeDate: dates[0] ?? null,
    windowDays,
    coveredSessions: dates.length,
    brokerCount: brokerTotals.size,
    allNetValue,
    foreignNetValue,
    grossValue,
    netToGrossRatio: grossValue > 0 ? allNetValue / grossValue : null,
    topBuyerConcentration: totalBuy > 0 ? Math.max(...buys) / totalBuy : null,
    topSellerConcentration: totalSell > 0 ? Math.max(...sells) / totalSell : null,
    persistentNetBuyBrokerCount: Array.from(brokerTotals.values()).filter((row) => row.positiveDays >= persistenceThreshold).length,
    persistentNetSellBrokerCount: Array.from(brokerTotals.values()).filter((row) => row.negativeDays >= persistenceThreshold).length,
  };
}
