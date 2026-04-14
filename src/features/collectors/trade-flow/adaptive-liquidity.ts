export type TradeFlowLiquidityBand =
  | "ILLIQUID"
  | "THIN"
  | "MID"
  | "LIQUID"
  | "ULTRA"
  | "UNCLASSIFIED";

export type TradeFlowZoneKey = "bigplayer" | "transition" | "retail";

export type TradeFlowZoneModel = "absolute_tier_v1" | "adaptive_liquidity_v1";

export type TradeFlowDailyActivityPoint = {
  trading_date: string;
  value: number;
  frequency: number;
};

export type TradeFlowLiquidityProfile = {
  zoneModel: TradeFlowZoneModel;
  liquidityBand: TradeFlowLiquidityBand;
  profileDate: string | null;
  medianDailyValue: number;
  medianDailyFrequency: number;
  whaleMinValue: number | null;
  transitionMinValue: number | null;
  windowSize: number;
};

const DEFAULT_LOOKBACK_DAYS = 60;
const MIN_PROFILE_POINTS = 20;

const BAND_CONFIG = [
  { band: "ILLIQUID" as const, maxMedianValue: 15_000_000_000, whaleRatio: 0.015, transitionRatio: 0.0035 },
  { band: "THIN" as const, maxMedianValue: 50_000_000_000, whaleRatio: 0.02, transitionRatio: 0.0045 },
  { band: "MID" as const, maxMedianValue: 150_000_000_000, whaleRatio: 0.025, transitionRatio: 0.0055 },
  { band: "LIQUID" as const, maxMedianValue: 500_000_000_000, whaleRatio: 0.0325, transitionRatio: 0.0075 },
  { band: "ULTRA" as const, maxMedianValue: Number.POSITIVE_INFINITY, whaleRatio: 0.04, transitionRatio: 0.01 },
];

function normalizeDateKey(value: string) {
  return value.trim().slice(0, 10);
}

function median(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle] ?? 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function resolveBand(medianDailyValue: number) {
  return BAND_CONFIG.find((band) => medianDailyValue < band.maxMedianValue) ?? BAND_CONFIG.at(-1)!;
}

export function createFallbackLiquidityProfile(): TradeFlowLiquidityProfile {
  return {
    zoneModel: "absolute_tier_v1",
    liquidityBand: "UNCLASSIFIED",
    profileDate: null,
    medianDailyValue: 0,
    medianDailyFrequency: 0,
    whaleMinValue: null,
    transitionMinValue: null,
    windowSize: 0,
  };
}

export function buildTradeFlowLiquidityProfile(params: {
  activitySeries: TradeFlowDailyActivityPoint[];
  asOfDate: string;
  lookbackDays?: number;
}): TradeFlowLiquidityProfile {
  const asOfDate = normalizeDateKey(params.asOfDate);
  const lookbackDays = Math.max(20, params.lookbackDays ?? DEFAULT_LOOKBACK_DAYS);
  const rows = params.activitySeries
    .filter((row) => normalizeDateKey(row.trading_date) <= asOfDate)
    .sort((left, right) => right.trading_date.localeCompare(left.trading_date))
    .slice(0, lookbackDays);

  if (rows.length < MIN_PROFILE_POINTS) {
    return createFallbackLiquidityProfile();
  }

  const medianDailyValue = median(rows.map((row) => row.value).filter((value) => value > 0));
  const medianDailyFrequency = median(rows.map((row) => row.frequency).filter((value) => value > 0));

  if (medianDailyValue <= 0 || medianDailyFrequency <= 0) {
    return createFallbackLiquidityProfile();
  }

  const band = resolveBand(medianDailyValue);
  const frequencyAdjustment =
    medianDailyFrequency < 800 ? 0.85 :
    medianDailyFrequency > 8_000 ? 1.1 :
    1;

  const whaleMinValue = clamp(
    medianDailyValue * band.whaleRatio * frequencyAdjustment,
    25_000_000,
    25_000_000_000,
  );
  const transitionMinValue = Math.min(
    clamp(
      medianDailyValue * band.transitionRatio * frequencyAdjustment,
      5_000_000,
      5_000_000_000,
    ),
    whaleMinValue * 0.6,
  );

  return {
    zoneModel: "adaptive_liquidity_v1",
    liquidityBand: band.band,
    profileDate: rows[0]?.trading_date ?? null,
    medianDailyValue,
    medianDailyFrequency,
    whaleMinValue,
    transitionMinValue,
    windowSize: rows.length,
  };
}

export function buildTradeFlowLiquidityProfiles(params: {
  activitySeries: TradeFlowDailyActivityPoint[];
  dates: string[];
  lookbackDays?: number;
}) {
  return Object.fromEntries(
    params.dates.map((date) => [
      normalizeDateKey(date),
      buildTradeFlowLiquidityProfile({
        activitySeries: params.activitySeries,
        asOfDate: date,
        lookbackDays: params.lookbackDays,
      }),
    ]),
  ) as Record<string, TradeFlowLiquidityProfile>;
}

export function classifyTradeFlowZone(
  sequenceValue: number,
  profile: TradeFlowLiquidityProfile | undefined,
): TradeFlowZoneKey {
  if (
    !profile ||
    profile.zoneModel !== "adaptive_liquidity_v1" ||
    profile.whaleMinValue === null ||
    profile.transitionMinValue === null
  ) {
    return "retail";
  }

  if (sequenceValue >= profile.whaleMinValue) {
    return "bigplayer";
  }

  if (sequenceValue >= profile.transitionMinValue) {
    return "transition";
  }

  return "retail";
}
