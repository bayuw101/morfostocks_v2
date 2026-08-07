export type DailyOhlcPoint = {
  tradingDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
  frequency: number;
};

export type PriceFeatureSnapshot = {
  asOfDate: string;
  sourceMaxTradingDate: string;
  historyDays: number;
  close: number;
  return1d: number | null;
  return5d: number | null;
  return20d: number | null;
  medianDailyValue20d: number | null;
  medianDailyFrequency20d: number | null;
  volumeRatio20d: number | null;
  realizedVolatility20d: number | null;
  hasPriceDiscontinuity: boolean;
  corrupt: boolean;
};

function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : sorted[middle] ?? null;
}

function returnOverWindow(rows: DailyOhlcPoint[], sessions: number) {
  const current = rows.at(-1)?.close;
  const baseline = rows.at(-(sessions + 1))?.close;
  if (!current || !baseline || baseline <= 0) return null;
  return (current / baseline - 1) * 100;
}

function sampleVolatility(values: number[]) {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function buildPriceFeatureSnapshot(params: {
  rows: DailyOhlcPoint[];
  asOfDate: string;
}): PriceFeatureSnapshot | null {
  const asOfDate = params.asOfDate.trim().slice(0, 10);
  const rows = params.rows
    .filter((row) => row.tradingDate <= asOfDate)
    .sort((left, right) => left.tradingDate.localeCompare(right.tradingDate));
  const latest = rows.at(-1);
  if (!latest) return null;

  const latest20 = rows.slice(-20);
  const previous20 = rows.slice(-40, -20);
  const medianVolume20d = median(latest20.map((row) => row.volume).filter((value) => value > 0));
  const previousMedianVolume20d = median(previous20.map((row) => row.volume).filter((value) => value > 0));
  const dailyReturns = latest20.slice(1).flatMap((row, index) => {
    const previous = latest20[index]?.close;
    return previous && previous > 0 ? [row.close / previous - 1] : [];
  });
  const hasPriceDiscontinuity = rows.slice(1).some((row, index) => {
    const previous = rows[index]?.close;
    return previous !== undefined && previous > 0 && Math.abs(row.close / previous - 1) >= 0.45;
  });
  const corrupt = rows.some((row) =>
    row.open <= 0 || row.high <= 0 || row.low <= 0 || row.close <= 0 ||
    row.high < row.low || row.volume < 0 || row.value < 0 || row.frequency < 0
  );

  return {
    asOfDate,
    sourceMaxTradingDate: latest.tradingDate,
    historyDays: rows.length,
    close: latest.close,
    return1d: returnOverWindow(rows, 1),
    return5d: returnOverWindow(rows, 5),
    return20d: returnOverWindow(rows, 20),
    medianDailyValue20d: median(latest20.map((row) => row.value).filter((value) => value > 0)),
    medianDailyFrequency20d: median(latest20.map((row) => row.frequency).filter((value) => value > 0)),
    volumeRatio20d:
      medianVolume20d !== null && previousMedianVolume20d !== null && previousMedianVolume20d > 0
        ? medianVolume20d / previousMedianVolume20d
        : null,
    realizedVolatility20d: hasPriceDiscontinuity ? null : sampleVolatility(dailyReturns),
    hasPriceDiscontinuity,
    corrupt,
  };
}
