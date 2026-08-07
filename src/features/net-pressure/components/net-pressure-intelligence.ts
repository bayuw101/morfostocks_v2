import type {
  NetPressureSignalCandidate,
  NetPressureSignalSnapshot,
  RankingStats,
} from "./net-pressure-types";

export type IntelligenceWindowKey = "1m" | "5m" | "15m" | "session";
export type NetPressureRegimeKey =
  | "RISK_ON"
  | "ACCUMULATION"
  | "BALANCED"
  | "DISTRIBUTION"
  | "RISK_OFF";
export type OpportunityBias = "BULLISH" | "BEARISH" | "NEUTRAL";

export type WindowIntelligence = {
  key: IntelligenceWindowKey;
  label: string;
  buyPressure: number;
  netValue: number;
  whaleNetValue: number;
  whaleGrossValue: number;
  activeSymbols: number;
  breadth: number;
};

export type NetPressureRegime = {
  key: NetPressureRegimeKey;
  label: string;
  description: string;
  score: number;
  confidence: number;
  buyPressure: number;
  breadth: number;
  whaleAlignment: number;
  windows: WindowIntelligence[];
};

export type OpportunityWindow = {
  key: IntelligenceWindowKey;
  buyPressure: number;
  netValue: number;
  whaleNetValue: number;
};

export type NetPressureOpportunity = {
  symbol: string;
  score: number;
  bias: OpportunityBias;
  confidence: "LOW" | "MEDIUM" | "HIGH";
  agreement: number;
  lastPrice: number;
  changePct: number | null;
  netValue: number;
  whaleNetValue: number;
  signal: NetPressureSignalCandidate | null;
  reasons: string[];
  windows: OpportunityWindow[];
};

export type NetPressureIntelligence = {
  regime: NetPressureRegime;
  opportunities: NetPressureOpportunity[];
};

type IntelligenceInput = {
  stats1m: RankingStats[];
  stats5m: RankingStats[];
  stats15m: RankingStats[];
  statsSession: RankingStats[];
  previousCloseMap: Record<string, number>;
  signalSnapshot: NetPressureSignalSnapshot;
};

const WINDOW_CONFIG: Array<{
  key: IntelligenceWindowKey;
  label: string;
  weight: number;
}> = [
  { key: "1m", label: "1 minute", weight: 0.15 },
  { key: "5m", label: "5 minutes", weight: 0.25 },
  { key: "15m", label: "15 minutes", weight: 0.3 },
  { key: "session", label: "Session", weight: 0.3 },
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function finite(value: number) {
  return Number.isFinite(value) ? value : 0;
}

function whaleNet(stat: RankingStats) {
  return finite(stat.whaleBuyValue) - finite(stat.whaleSellValue);
}

function aggregateWindow(
  key: IntelligenceWindowKey,
  label: string,
  stats: RankingStats[],
): WindowIntelligence {
  let buyValue = 0;
  let sellValue = 0;
  let whaleBuy = 0;
  let whaleSell = 0;
  let positive = 0;
  let negative = 0;

  for (const stat of stats) {
    buyValue += finite(stat.buyValue);
    sellValue += finite(stat.sellValue);
    whaleBuy += finite(stat.whaleBuyValue);
    whaleSell += finite(stat.whaleSellValue);
    if (finite(stat.netValue) > 0) positive += 1;
    if (finite(stat.netValue) < 0) negative += 1;
  }

  const tradedValue = buyValue + sellValue;
  const directionalSymbols = positive + negative;

  return {
    key,
    label,
    buyPressure: tradedValue > 0 ? (buyValue / tradedValue) * 100 : 50,
    netValue: buyValue - sellValue,
    whaleNetValue: whaleBuy - whaleSell,
    whaleGrossValue: whaleBuy + whaleSell,
    activeSymbols: stats.length,
    breadth:
      directionalSymbols > 0
        ? ((positive - negative) / directionalSymbols) * 100
        : 0,
  };
}

function regimeMeta(score: number): Pick<NetPressureRegime, "key" | "label" | "description"> {
  if (score >= 45) {
    return {
      key: "RISK_ON",
      label: "Risk on",
      description: "Buyer dominance is broad and confirmed by big-player flow.",
    };
  }
  if (score >= 16) {
    return {
      key: "ACCUMULATION",
      label: "Accumulation",
      description: "Demand is building, but confirmation is not yet universal.",
    };
  }
  if (score <= -45) {
    return {
      key: "RISK_OFF",
      label: "Risk off",
      description: "Selling pressure is broad with persistent big-player supply.",
    };
  }
  if (score <= -16) {
    return {
      key: "DISTRIBUTION",
      label: "Distribution",
      description: "Supply is increasing and short-term demand is weakening.",
    };
  }
  return {
    key: "BALANCED",
    label: "Balanced",
    description: "Flow is mixed. Wait for stronger multi-window confirmation.",
  };
}

export function deriveMarketRegime(input: Pick<
  IntelligenceInput,
  "stats1m" | "stats5m" | "stats15m" | "statsSession"
>): NetPressureRegime {
  const source: Record<IntelligenceWindowKey, RankingStats[]> = {
    "1m": input.stats1m,
    "5m": input.stats5m,
    "15m": input.stats15m,
    session: input.statsSession,
  };
  const windows = WINDOW_CONFIG.map(({ key, label }) =>
    aggregateWindow(key, label, source[key]),
  );

  let weightedPressure = 0;
  let weightedBreadth = 0;
  let weightedWhale = 0;
  let observedWeight = 0;
  const directions: number[] = [];

  for (let index = 0; index < WINDOW_CONFIG.length; index += 1) {
    const config = WINDOW_CONFIG[index];
    const window = windows[index];
    if (window.activeSymbols === 0) continue;
    const pressureScore = clamp((window.buyPressure - 50) * 2, -100, 100);
    const whaleScore = window.whaleGrossValue > 0
      ? clamp((window.whaleNetValue / window.whaleGrossValue) * 100, -100, 100)
      : 0;
    weightedPressure += pressureScore * config.weight;
    weightedBreadth += window.breadth * config.weight;
    weightedWhale += whaleScore * config.weight;
    observedWeight += config.weight;
    directions.push(Math.sign(pressureScore));
  }

  if (observedWeight === 0) {
    return {
      ...regimeMeta(0),
      score: 0,
      confidence: 0,
      buyPressure: 50,
      breadth: 0,
      whaleAlignment: 0,
      windows,
    };
  }

  const pressure = weightedPressure / observedWeight;
  const breadth = weightedBreadth / observedWeight;
  const whaleAlignment = weightedWhale / observedWeight;
  const score = Math.round(clamp(
    pressure * 0.5 + breadth * 0.25 + whaleAlignment * 0.25,
    -100,
    100,
  ));
  const dominantDirection = Math.sign(score);
  const agreement = dominantDirection === 0
    ? 0
    : directions.filter((direction) => direction === dominantDirection).length / directions.length;
  const confidence = Math.round(clamp(
    Math.abs(score) * 0.65 + agreement * 35,
    0,
    100,
  ));

  return {
    ...regimeMeta(score),
    score,
    confidence,
    buyPressure: clamp(50 + pressure / 2, 0, 100),
    breadth,
    whaleAlignment,
    windows,
  };
}

function statMap(rows: RankingStats[]) {
  return new Map(rows.map((row) => [row.symbol, row]));
}

function signedStrength(stat: RankingStats) {
  const pressure = clamp((finite(stat.buyPressure) - 50) / 50, -1, 1);
  const valueScale = Math.max(finite(stat.totalValue), Math.abs(finite(stat.netValue)), 1);
  const net = clamp(finite(stat.netValue) / valueScale, -1, 1);
  const whaleTotal = finite(stat.whaleBuyValue) + finite(stat.whaleSellValue);
  const whale = whaleTotal > 0 ? clamp(whaleNet(stat) / whaleTotal, -1, 1) : 0;
  return clamp(pressure * 0.45 + net * 0.3 + whale * 0.25, -1, 1);
}

function opportunityConfidence(score: number, agreement: number) {
  if (score >= 65 && agreement === 4) return "HIGH" as const;
  if (score >= 50 && agreement >= 2) return "MEDIUM" as const;
  return "LOW" as const;
}

export function deriveOpportunities(input: IntelligenceInput): NetPressureOpportunity[] {
  const maps: Record<IntelligenceWindowKey, Map<string, RankingStats>> = {
    "1m": statMap(input.stats1m),
    "5m": statMap(input.stats5m),
    "15m": statMap(input.stats15m),
    session: statMap(input.statsSession),
  };
  const symbols = new Set<string>();
  Object.values(maps).forEach((map) => map.forEach((_, symbol) => symbols.add(symbol)));
  Object.keys(input.signalSnapshot.bySymbol).forEach((symbol) => symbols.add(symbol));

  const opportunities: NetPressureOpportunity[] = [];

  for (const symbol of symbols) {
    const windows: OpportunityWindow[] = [];
    let weightedStrength = 0;
    let observedWeight = 0;
    let lastPrice = 0;
    let sessionNetValue = 0;
    let sessionWhaleNetValue = 0;
    const directions: number[] = [];

    for (const config of WINDOW_CONFIG) {
      const stat = maps[config.key].get(symbol);
      if (!stat) continue;
      const strength = signedStrength(stat);
      weightedStrength += strength * config.weight;
      observedWeight += config.weight;
      directions.push(Math.sign(strength));
      lastPrice = stat.lastPrice || lastPrice;
      if (config.key === "session") {
        sessionNetValue = finite(stat.netValue);
        sessionWhaleNetValue = whaleNet(stat);
      }
      windows.push({
        key: config.key,
        buyPressure: finite(stat.buyPressure),
        netValue: finite(stat.netValue),
        whaleNetValue: whaleNet(stat),
      });
    }

    if (observedWeight === 0) continue;

    const rawStrength = weightedStrength / observedWeight;
    const signal = input.signalSnapshot.bySymbol[symbol] ?? null;
    const signalDirection = signal ? (signal.tone === "BULLISH" ? 1 : -1) : 0;
    const combinedStrength = clamp(
      rawStrength * 0.82 + signalDirection * (signal?.score ?? 0) / 100 * 0.18,
      -1,
      1,
    );
    const direction = Math.abs(combinedStrength) < 0.08 ? 0 : Math.sign(combinedStrength);
    const agreement = direction === 0
      ? 0
      : directions.filter((windowDirection) => windowDirection === direction).length;
    const coverage = windows.length / WINDOW_CONFIG.length;
    const alignmentRatio = windows.length > 0 ? agreement / windows.length : 0;
    const score = Math.round(clamp(
      Math.abs(combinedStrength) * 72 + alignmentRatio * 18 + coverage * 10,
      0,
      100,
    ));
    const bias: OpportunityBias =
      direction > 0 ? "BULLISH" : direction < 0 ? "BEARISH" : "NEUTRAL";
    const previousClose = input.previousCloseMap[symbol];
    const changePct = previousClose > 0 && lastPrice > 0
      ? ((lastPrice - previousClose) / previousClose) * 100
      : null;
    const ordered = [...windows].sort(
      (left, right) => Math.abs(right.netValue) - Math.abs(left.netValue),
    );
    const strongest = ordered[0];
    const reasons: string[] = [];

    if (agreement >= 3) reasons.push(`${agreement}/4 windows aligned`);
    else if (agreement >= 2) reasons.push(`${agreement} windows confirm the move`);
    if (sessionWhaleNetValue > 0) reasons.push("Big player net buy");
    if (sessionWhaleNetValue < 0) reasons.push("Big player net sell");
    if (signal) reasons.push(signal.label);
    if (strongest) reasons.push(`${strongest.key} carries the strongest flow`);

    opportunities.push({
      symbol,
      score,
      bias,
      confidence: opportunityConfidence(score, agreement),
      agreement,
      lastPrice,
      changePct,
      netValue: sessionNetValue || strongest?.netValue || 0,
      whaleNetValue: sessionWhaleNetValue || strongest?.whaleNetValue || 0,
      signal,
      reasons: reasons.slice(0, 3),
      windows,
    });
  }

  return opportunities.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (right.agreement !== left.agreement) return right.agreement - left.agreement;
    return left.symbol.localeCompare(right.symbol);
  });
}

export function deriveNetPressureIntelligence(
  input: IntelligenceInput,
): NetPressureIntelligence {
  return {
    regime: deriveMarketRegime(input),
    opportunities: deriveOpportunities(input),
  };
}
