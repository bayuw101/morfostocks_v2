import type {
  StockDetailBrokerHistoryDay,
  StockDetailOhlcBar,
  StockDetailTechnicalSnapshot,
} from "@/features/stock-detail/types";

export function calculateSMASeries(data: number[], period: number): Array<number | null> {
  const result: Array<number | null> = [];

  for (let index = 0; index < data.length; index += 1) {
    if (index < period - 1) {
      result.push(null);
      continue;
    }

    const slice = data.slice(index - period + 1, index + 1);
    const sum = slice.reduce((total, value) => total + value, 0);
    result.push(sum / period);
  }

  return result;
}

export function calculateEMASeries(data: number[], period: number): Array<number | null> {
  if (data.length < period) {
    return data.map(() => null);
  }

  const result: Array<number | null> = [];
  const multiplier = 2 / (period + 1);
  let seed = 0;

  for (let index = 0; index < period; index += 1) {
    seed += data[index];
  }

  let previousEma = seed / period;

  for (let index = 0; index < period - 1; index += 1) {
    result.push(null);
  }
  result.push(previousEma);

  for (let index = period; index < data.length; index += 1) {
    const currentEma = data[index] * multiplier + previousEma * (1 - multiplier);
    result.push(currentEma);
    previousEma = currentEma;
  }

  return result;
}

export function calculateRSISeries(
  closes: number[],
  period = 14,
): Array<number | null> {
  if (closes.length < period + 1) {
    return closes.map(() => null);
  }

  const result: Array<number | null> = [];
  let avgGain = 0;
  let avgLoss = 0;

  for (let index = 1; index <= period; index += 1) {
    const change = closes[index] - closes[index - 1];
    if (change > 0) {
      avgGain += change;
    } else {
      avgLoss -= change;
    }
  }

  avgGain /= period;
  avgLoss /= period;

  for (let index = 0; index < period; index += 1) {
    result.push(null);
  }

  const firstRsi =
    avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push(firstRsi);

  for (let index = period + 1; index < closes.length; index += 1) {
    const change = closes[index] - closes[index - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      result.push(100);
      continue;
    }

    result.push(100 - 100 / (1 + avgGain / avgLoss));
  }

  return result;
}

export function calculateMACDSeries(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
) {
  const emaFast = calculateEMASeries(closes, fastPeriod);
  const emaSlow = calculateEMASeries(closes, slowPeriod);
  const macdLine: Array<number | null> = [];
  const validMacdValues: number[] = [];
  const validMacdIndices: number[] = [];

  for (let index = 0; index < closes.length; index += 1) {
    const fast = emaFast[index];
    const slow = emaSlow[index];

    if (fast !== null && slow !== null) {
      const macdValue = fast - slow;
      macdLine.push(macdValue);
      validMacdValues.push(macdValue);
      validMacdIndices.push(index);
    } else {
      macdLine.push(null);
    }
  }

  const signalValues = calculateEMASeries(validMacdValues, signalPeriod);
  const signalLine: Array<number | null> = new Array(closes.length).fill(null);
  const histogram: Array<number | null> = new Array(closes.length).fill(null);

  for (let index = 0; index < validMacdIndices.length; index += 1) {
    const targetIndex = validMacdIndices[index];
    const signalValue = signalValues[index];
    if (signalValue === null) {
      continue;
    }

    signalLine[targetIndex] = signalValue;
    if (macdLine[targetIndex] !== null) {
      histogram[targetIndex] = (macdLine[targetIndex] as number) - signalValue;
    }
  }

  return {
    macd: macdLine,
    signal: signalLine,
    hist: histogram,
  };
}

export function calculateRebasedCumulativeSeries(values: number[]) {
  const cumulativeSeries: number[] = [];
  let cumulative = 0;
  let minimum = 0;

  for (const value of values) {
    cumulative += value;
    cumulativeSeries.push(cumulative);
    if (cumulative < minimum) {
      minimum = cumulative;
    }
  }

  return cumulativeSeries.map((value) => value - minimum);
}

export function calculateBBSeries(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2,
) {
  const upper: Array<number | null> = [];
  const middle: Array<number | null> = [];
  const lower: Array<number | null> = [];
  const sma = calculateSMASeries(closes, period);

  for (let index = 0; index < closes.length; index += 1) {
    const average = sma[index];
    if (average === null) {
      upper.push(null);
      middle.push(null);
      lower.push(null);
      continue;
    }

    const slice = closes.slice(index - period + 1, index + 1);
    const variance =
      slice.reduce((total, value) => total + Math.pow(value - average, 2), 0) / period;
    const stdDev = Math.sqrt(variance);

    upper.push(average + stdDev * stdDevMultiplier);
    middle.push(average);
    lower.push(average - stdDev * stdDevMultiplier);
  }

  return { upper, middle, lower };
}

export function detectSideways(
  closes: number[],
  thresholdPct = 0.05,
  maxDays = 20,
) {
  if (closes.length < 5) {
    return { isSideways: false, days: 0 };
  }

  let days = 1;
  let minimum = closes[0];
  let maximum = closes[0];

  for (let index = 1; index < Math.min(closes.length, maxDays); index += 1) {
    const price = closes[index];
    const nextMinimum = Math.min(minimum, price);
    const nextMaximum = Math.max(maximum, price);
    const range = (nextMaximum - nextMinimum) / Math.max(nextMinimum, 1);

    if (range <= thresholdPct) {
      days += 1;
      minimum = nextMinimum;
      maximum = nextMaximum;
    } else {
      break;
    }
  }

  return {
    isSideways: days >= 5,
    days,
  };
}

export function calculateDynamicLevels(data: StockDetailOhlcBar[]) {
  if (data.length < 5) {
    return {
      support: Math.min(...data.map((item) => item.low)),
      resistance: Math.max(...data.map((item) => item.high)),
    };
  }

  const pivotsHigh: number[] = [];
  const pivotsLow: number[] = [];

  for (let index = 2; index < data.length - 2; index += 1) {
    const current = data[index];
    const isHigh =
      data[index - 1].high < current.high &&
      data[index - 2].high < current.high &&
      data[index + 1].high < current.high &&
      data[index + 2].high < current.high;
    const isLow =
      data[index - 1].low > current.low &&
      data[index - 2].low > current.low &&
      data[index + 1].low > current.low &&
      data[index + 2].low > current.low;

    if (isHigh) {
      pivotsHigh.push(current.high);
    }
    if (isLow) {
      pivotsLow.push(current.low);
    }
  }

  const currentPrice = data[data.length - 1]?.close ?? 0;
  const supports = pivotsLow.filter((value) => value < currentPrice).sort((left, right) => right - left);
  const resistances = pivotsHigh
    .filter((value) => value > currentPrice)
    .sort((left, right) => left - right);

  return {
    support: supports[0] ?? Math.min(...data.map((item) => item.low)),
    resistance: resistances[0] ?? Math.max(...data.map((item) => item.high)),
  };
}

export function calculateSmartSupport(
  data: StockDetailOhlcBar[],
  brokers: StockDetailBrokerHistoryDay[],
  selectedBroker: string | null,
) {
  if (!selectedBroker || brokers.length === 0) {
    return {} as Record<string, number | null>;
  }

  const brokerMap = new Map<string, { netValue: number; netLot: number }>();
  for (const day of brokers) {
    const brokerValue = day.brokerValues[selectedBroker] ?? 0;
    const brokerLot = day.brokerLots[selectedBroker] ?? 0;
    if (brokerValue !== 0 || brokerLot !== 0) {
      brokerMap.set(day.date, {
        netValue: brokerValue,
        netLot: brokerLot,
      });
    }
  }

  if (brokerMap.size === 0) {
    return {} as Record<string, number | null>;
  }

  const supportMap: Record<string, number | null> = {};
  const chronological = [...data].sort((left, right) => left.date.localeCompare(right.date));
  let cumulativeLot = 0;
  let lowestCumulativeLot = 0;
  let lowestDate: string | null = null;

  for (const candle of chronological) {
    cumulativeLot += brokerMap.get(candle.date)?.netLot ?? 0;
    if (lowestDate === null || cumulativeLot <= lowestCumulativeLot) {
      lowestCumulativeLot = cumulativeLot;
      lowestDate = candle.date;
    }
  }

  let inventory = 0;
  let averagePrice = 0;
  let reachedBaseline = lowestDate === null;

  for (const candle of chronological) {
    if (!reachedBaseline) {
      supportMap[candle.date] = null;
      if (candle.date === lowestDate) {
        reachedBaseline = true;
      }
      continue;
    }

    const brokerDay = brokerMap.get(candle.date);
    const netValue = brokerDay?.netValue ?? 0;
    const netLot = brokerDay?.netLot ?? 0;

    if (netLot > 0 && Math.abs(netValue) > 0) {
      const transactionPrice = Math.abs(netValue) / Math.max(Math.abs(netLot) * 100, 1);
      const previousTotalValue = inventory * averagePrice;
      const addedInventory = netLot;
      const newInventory = inventory + addedInventory;

      if (newInventory > 0) {
        averagePrice = (previousTotalValue + addedInventory * transactionPrice) / newInventory;
        inventory = newInventory;
      }
    } else if (netLot < 0) {
      const newInventory = inventory + netLot;
      if (newInventory <= 0) {
        inventory = 0;
        averagePrice = 0;
      } else {
        inventory = newInventory;
      }
    }

    supportMap[candle.date] = Math.abs(averagePrice) > 0 ? averagePrice : null;
  }

  return supportMap;
}

export function analyzeTechnicalSnapshot(
  data: StockDetailOhlcBar[],
): StockDetailTechnicalSnapshot | null {
  if (data.length < 20) {
    return null;
  }

  const closes = data.map((item) => item.close);
  const volumes = data.map((item) => item.volume);
  const latest = data[data.length - 1];
  const previous = data[data.length - 2];
  const rsi = calculateRSISeries(closes);
  const macd = calculateMACDSeries(closes);
  const bb = calculateBBSeries(closes);
  const ema20 = calculateEMASeries(closes, 20);
  const ema50 = calculateEMASeries(closes, 50);
  const ema200 = calculateEMASeries(closes, 200);
  const volumeMa = calculateSMASeries(volumes, 20);
  const sideways = detectSideways(closes.slice().reverse());
  const latestIndex = closes.length - 1;

  const latestRsi = rsi[latestIndex];
  const latestMacdHist = macd.hist[latestIndex];
  const latestMacdLine = macd.macd[latestIndex];
  const latestBbUpper = bb.upper[latestIndex];
  const latestBbLower = bb.lower[latestIndex];
  const latestEma20 = ema20[latestIndex];
  const latestEma50 = ema50[latestIndex];
  const latestEma200 = ema200[latestIndex];
  const latestVolumeMa = volumeMa[latestIndex];

  const averageValue = (latestVolumeMa ?? 0) * latest.close;
  const isLiquid = averageValue > 50_000_000 || (latestVolumeMa ?? 0) > 100_000;
  const signals: string[] = [];
  let score = 0;
  let trend: StockDetailTechnicalSnapshot["trend"] = "Neutral";
  let status: StockDetailTechnicalSnapshot["status"] = "Neutral";

  if (!isLiquid) {
    return {
      score: -10,
      status: "Avoid",
      trend: "Neutral",
      signals: ["Illiquid"],
      rsi: latestRsi,
      macdHist: latestMacdHist,
      volumeSpike: null,
      isLiquid: false,
      netForeign: latest.netForeign,
    };
  }

  if (latestEma200 !== null) {
    if (latest.close > latestEma200) {
      score += 2;
      trend = "Bullish";
      if (
        latestEma20 !== null &&
        latestEma50 !== null &&
        latest.close > latestEma20 &&
        latestEma20 > latestEma50 &&
        latestEma50 > latestEma200
      ) {
        score += 1;
        signals.push("Strong Uptrend");
      }
    } else {
      score -= 1;
      trend = "Bearish";
    }
  }

  if (latestRsi !== null) {
    if (latestRsi < 30) {
      score += trend === "Bullish" ? 3 : 1;
      signals.push(trend === "Bullish" ? "Dip Buy" : "RSI Oversold");
    } else if (latestRsi > 70) {
      if (trend === "Bullish" && latestRsi <= 85) {
        score += 1;
        signals.push("Strong Momentum");
      } else {
        score -= 2;
        signals.push("RSI Overbought");
      }
    } else if (latestRsi > 50 && trend === "Bullish") {
      score += 1;
    }
  }

  if (latestMacdHist !== null && latestMacdLine !== null) {
    const previousHist = latestIndex > 0 ? macd.hist[latestIndex - 1] : null;
    if (latestMacdHist > 0 && (previousHist ?? 0) <= 0) {
      score += 2;
      signals.push("MACD Bullish Cross");
    } else if (latestMacdHist > 0) {
      score += 1;
    }
  }

  if (latestBbUpper !== null && latestBbLower !== null) {
    const range = latestBbUpper - latestBbLower;
    const position = range !== 0 ? (latest.close - latestBbLower) / range : 0.5;

    if (position < 0) {
      score += 3;
      status = "Good Entry";
      signals.push("Below Lower Band");
    } else if (position < 0.2) {
      score += 2;
      status = "Good Entry";
      signals.push("Near Band Support");
    } else if (position > 1) {
      score -= 2;
      status = "Overpriced";
      signals.push("Overextended");
    }
  }

  const volumeSpike =
    latestVolumeMa && latestVolumeMa > 0 ? latest.volume / latestVolumeMa : null;
  if (volumeSpike && volumeSpike > 1.5) {
    if (previous && latest.close > previous.close) {
      score += volumeSpike > 5 ? 3 : 1;
      signals.push("Volume Spike");
    } else {
      score -= 1;
      signals.push("Heavy Sell Volume");
    }
  }

  if (latest.netForeign > 1_000_000_000) {
    score += 2;
    signals.push("Foreign Accumulation");
  } else if (latest.netForeign < -1_000_000_000) {
    score -= 2;
    signals.push("Foreign Distribution");
  }

  if (sideways.isSideways) {
    if (trend === "Bullish") {
      score += 2;
      signals.push(`Bullish Consolidation ${sideways.days}d`);
    } else if (status === "Good Entry") {
      score += 2;
      signals.push(`Base Building ${sideways.days}d`);
    }
  }

  if (score >= 4) {
    status = "Good Entry";
  } else if (score <= -2) {
    status = "Overpriced";
  }

  return {
    score,
    status,
    trend,
    signals,
    rsi: latestRsi,
    macdHist: latestMacdHist,
    volumeSpike,
    isLiquid: true,
    netForeign: latest.netForeign,
  };
}
