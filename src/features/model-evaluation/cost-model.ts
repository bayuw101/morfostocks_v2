export type CostModel = {
  version: string;
  roundTripFixedPct: number;
  slippagePctByLiquidity: Array<{ minMedianDailyValue: number; roundTripSlippagePct: number }>;
};

export const BASE_COST_MODEL_V0: CostModel = {
  version: "cost_model_base_v0",
  roundTripFixedPct: 0.45,
  slippagePctByLiquidity: [
    { minMedianDailyValue: 10_000_000_000, roundTripSlippagePct: 0.20 },
    { minMedianDailyValue: 5_000_000_000, roundTripSlippagePct: 0.35 },
    { minMedianDailyValue: 1_000_000_000, roundTripSlippagePct: 0.60 },
    { minMedianDailyValue: 0, roundTripSlippagePct: 1.20 },
  ],
};

export const CONSERVATIVE_COST_MODEL_V0: CostModel = {
  version: "cost_model_conservative_v0",
  roundTripFixedPct: 0.55,
  slippagePctByLiquidity: [
    { minMedianDailyValue: 10_000_000_000, roundTripSlippagePct: 0.40 },
    { minMedianDailyValue: 5_000_000_000, roundTripSlippagePct: 0.70 },
    { minMedianDailyValue: 1_000_000_000, roundTripSlippagePct: 1.20 },
    { minMedianDailyValue: 0, roundTripSlippagePct: 2.00 },
  ],
};

export function estimateRoundTripCostPct(medianDailyValue: number | null, model: CostModel) {
  const value = medianDailyValue ?? 0;
  const tier = model.slippagePctByLiquidity
    .sort((left, right) => right.minMedianDailyValue - left.minMedianDailyValue)
    .find((candidate) => value >= candidate.minMedianDailyValue);
  return model.roundTripFixedPct + (tier?.roundTripSlippagePct ?? 0);
}
