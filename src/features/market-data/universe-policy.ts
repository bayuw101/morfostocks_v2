export const STOCK_UNIVERSE_POLICY_VERSION = "universe_policy_v0_draft_2026_08_07";
export const VALID_IDX_SYMBOL_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export type UniversePolicy = {
  version: string;
  minPriceHistoryDays: number;
  liquidityLookbackDays: number;
  minMedianDailyValue: number;
  minMedianDailyFrequency: number;
  requireSector: boolean;
};

export const DEFAULT_UNIVERSE_POLICY: UniversePolicy = {
  version: STOCK_UNIVERSE_POLICY_VERSION,
  minPriceHistoryDays: 120,
  liquidityLookbackDays: 20,
  minMedianDailyValue: 0,
  minMedianDailyFrequency: 0,
  requireSector: false,
};

export type UniverseCandidate = {
  symbol: string;
  isActive: boolean;
  sector: string | null;
  priceHistoryDays: number;
  medianDailyValue: number | null;
  medianDailyFrequency: number | null;
  latestTradingDate: string | null;
  hasCorruptOhlc: boolean;
};

export type UniverseExclusionReason =
  | "invalid_symbol"
  | "inactive_reference"
  | "insufficient_price_history"
  | "insufficient_liquidity"
  | "corrupt_ohlc"
  | "missing_sector";

export type UniverseSnapshotRow = UniverseCandidate & {
  decisionDate: string;
  eligible: boolean;
  exclusionReasons: UniverseExclusionReason[];
  validSymbol: boolean;
  sectorAvailable: boolean;
  universePolicyVersion: string;
};

export type UniverseSnapshot = {
  decisionDate: string;
  policy: UniversePolicy;
  rows: UniverseSnapshotRow[];
  summary: {
    totalCount: number;
    eligibleCount: number;
    excludedCount: number;
    invalidSymbolCount: number;
    inactiveCount: number;
    insufficientHistoryCount: number;
    insufficientLiquidityCount: number;
    corruptOhlcCount: number;
    missingSectorCount: number;
  };
};

function normalizeDecisionDate(value: string) {
  const normalized = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error(`Invalid decision date: ${value}`);
  }
  return normalized;
}

export function evaluateUniverseCandidate(params: {
  candidate: UniverseCandidate;
  decisionDate: string;
  policy?: UniversePolicy;
}): UniverseSnapshotRow {
  const policy = params.policy ?? DEFAULT_UNIVERSE_POLICY;
  const decisionDate = normalizeDecisionDate(params.decisionDate);
  const candidate = params.candidate;
  const symbol = candidate.symbol.trim().toUpperCase();
  const validSymbol = VALID_IDX_SYMBOL_PATTERN.test(symbol);
  const sectorAvailable = Boolean(candidate.sector?.trim());
  const exclusionReasons: UniverseExclusionReason[] = [];

  if (!validSymbol) exclusionReasons.push("invalid_symbol");
  if (!candidate.isActive) exclusionReasons.push("inactive_reference");
  if (candidate.priceHistoryDays < policy.minPriceHistoryDays) {
    exclusionReasons.push("insufficient_price_history");
  }
  if (
    (candidate.medianDailyValue ?? 0) < policy.minMedianDailyValue ||
    (candidate.medianDailyFrequency ?? 0) < policy.minMedianDailyFrequency
  ) {
    exclusionReasons.push("insufficient_liquidity");
  }
  if (candidate.hasCorruptOhlc) exclusionReasons.push("corrupt_ohlc");
  if (policy.requireSector && !sectorAvailable) exclusionReasons.push("missing_sector");

  return {
    ...candidate,
    symbol,
    sector: candidate.sector?.trim() || null,
    decisionDate,
    eligible: exclusionReasons.length === 0,
    exclusionReasons,
    validSymbol,
    sectorAvailable,
    universePolicyVersion: policy.version,
  };
}

export function buildUniverseSnapshot(params: {
  candidates: UniverseCandidate[];
  decisionDate: string;
  policy?: UniversePolicy;
}): UniverseSnapshot {
  const policy = params.policy ?? DEFAULT_UNIVERSE_POLICY;
  const decisionDate = normalizeDecisionDate(params.decisionDate);
  const rows = params.candidates
    .map((candidate) => evaluateUniverseCandidate({ candidate, decisionDate, policy }))
    .sort((left, right) => left.symbol.localeCompare(right.symbol));

  const countReason = (reason: UniverseExclusionReason) =>
    rows.filter((row) => row.exclusionReasons.includes(reason)).length;

  return {
    decisionDate,
    policy,
    rows,
    summary: {
      totalCount: rows.length,
      eligibleCount: rows.filter((row) => row.eligible).length,
      excludedCount: rows.filter((row) => !row.eligible).length,
      invalidSymbolCount: countReason("invalid_symbol"),
      inactiveCount: countReason("inactive_reference"),
      insufficientHistoryCount: countReason("insufficient_price_history"),
      insufficientLiquidityCount: countReason("insufficient_liquidity"),
      corruptOhlcCount: countReason("corrupt_ohlc"),
      missingSectorCount: rows.filter((row) => !row.sectorAvailable).length,
    },
  };
}
