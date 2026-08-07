import type { NetPressureOpportunity } from "./net-pressure-intelligence";

export type EagleEyeFocusTrigger =
  | "SIGNAL"
  | "HIGH_CONFIDENCE"
  | "HIGH_SCORE"
  | "TOP_BUY_PRESSURE";

export type EagleEyeTradeState =
  | "PRESSURE_BUILDING"
  | "PRESSURE_CONFIRMED"
  | "SELL_PRESSURE"
  | "INCONCLUSIVE";

export type EagleEyeFocusCandidate = {
  symbol: string;
  rank: number;
  opportunity: NetPressureOpportunity;
  watched: true;
  trigger: EagleEyeFocusTrigger;
  tradeState: EagleEyeTradeState;
};

export type EagleEyeFocusOptions = {
  limit?: number;
  maxRank?: number;
  scoreThreshold?: number;
  directionalPressureThreshold?: number;
  minDirectionalGrossValue?: number;
};

const DEFAULT_OPTIONS = {
  limit: 4,
  maxRank: 30,
  scoreThreshold: 55,
  directionalPressureThreshold: 65,
  minDirectionalGrossValue: 100_000_000,
} satisfies Required<EagleEyeFocusOptions>;

function strongestShortWindow(opportunity: NetPressureOpportunity) {
  return opportunity.windows
    .filter((window) => window.key === "1m" || window.key === "5m")
    .sort((left, right) => Math.abs(right.netValue) - Math.abs(left.netValue))[0] ?? null;
}

function resolveTrigger(
  opportunity: NetPressureOpportunity,
  options: Required<EagleEyeFocusOptions>,
): EagleEyeFocusTrigger | null {
  if (opportunity.signal) {
    return "SIGNAL";
  }
  if (opportunity.confidence === "HIGH") {
    return "HIGH_CONFIDENCE";
  }
  if (opportunity.score >= options.scoreThreshold) {
    return "HIGH_SCORE";
  }

  const strongest = strongestShortWindow(opportunity);
  if (!strongest) {
    return null;
  }
  const grossValue = Math.abs(strongest.netValue) + Math.abs(strongest.whaleNetValue);
  const directionalPressure = opportunity.bias === "BEARISH"
    ? 100 - strongest.buyPressure
    : strongest.buyPressure;

  return directionalPressure >= options.directionalPressureThreshold &&
    grossValue >= options.minDirectionalGrossValue
    ? "TOP_BUY_PRESSURE"
    : null;
}

function deriveTradeState(opportunity: NetPressureOpportunity): EagleEyeTradeState {
  if (opportunity.bias === "BEARISH") {
    return "SELL_PRESSURE";
  }
  if (opportunity.bias !== "BULLISH") {
    return "INCONCLUSIVE";
  }
  if (opportunity.confidence === "HIGH" || opportunity.agreement >= 3) {
    return "PRESSURE_CONFIRMED";
  }
  return "PRESSURE_BUILDING";
}

export function selectEagleEyeFocusCandidates(
  opportunities: NetPressureOpportunity[],
  watchedSymbols: Iterable<string>,
  inputOptions: EagleEyeFocusOptions = {},
): EagleEyeFocusCandidate[] {
  const options = { ...DEFAULT_OPTIONS, ...inputOptions };
  const watched = new Set(
    Array.from(watchedSymbols, (symbol) => symbol.trim().toUpperCase()).filter(Boolean),
  );

  return opportunities
    .slice(0, options.maxRank)
    .map((opportunity, index) => ({ opportunity, rank: index + 1 }))
    .filter(({ opportunity }) => watched.has(opportunity.symbol.toUpperCase()))
    .map(({ opportunity, rank }) => {
      const trigger = resolveTrigger(opportunity, options);
      if (!trigger) {
        return null;
      }
      return {
        symbol: opportunity.symbol,
        rank,
        opportunity,
        watched: true as const,
        trigger,
        tradeState: deriveTradeState(opportunity),
      };
    })
    .filter((candidate): candidate is EagleEyeFocusCandidate => candidate !== null)
    .slice(0, options.limit);
}
