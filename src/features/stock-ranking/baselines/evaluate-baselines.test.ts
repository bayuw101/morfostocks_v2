import { describe, expect, it } from "vitest";

import { evaluateBaseline, type BaselineObservation } from "@/features/stock-ranking/baselines/evaluate-baselines";

const observations: BaselineObservation[] = [
  { symbol: "AAAA", eligible: true, sector: "A", return5d: 5, return20d: 10, volumeRatio20d: 2, brokerNetToGross5d: 0.2, brokerNetToGross20d: 0.1, sectorRelativeReturn5d: 4, realizedSectorExcessReturn20d: 8 },
  { symbol: "BBBB", eligible: true, sector: "A", return5d: 2, return20d: 5, volumeRatio20d: 1, brokerNetToGross5d: 0.1, brokerNetToGross20d: 0, sectorRelativeReturn5d: 1, realizedSectorExcessReturn20d: 2 },
  { symbol: "CCCC", eligible: true, sector: "B", return5d: -2, return20d: -5, volumeRatio20d: 0.5, brokerNetToGross5d: -0.1, brokerNetToGross20d: -0.2, sectorRelativeReturn5d: -3, realizedSectorExcessReturn20d: -4 },
  { symbol: "NOPE", eligible: false, sector: "B", return5d: 100, return20d: 100, volumeRatio20d: 10, brokerNetToGross5d: 1, brokerNetToGross20d: 1, sectorRelativeReturn5d: 100, realizedSectorExcessReturn20d: 100 },
];

describe("deterministic baselines", () => {
  it("ranks eligible observations and computes positive rank IC", () => {
    const result = evaluateBaseline({ observations, baseline: "momentum_20d", topK: 1 });
    expect(result.predictions.map((row) => row.symbol)).toEqual(["AAAA", "BBBB", "CCCC"]);
    expect(result.rankIc).toBeCloseTo(1);
    expect(result.topKMeanSectorExcessReturn20d).toBe(8);
  });

  it("supports sector-neutral and flow-aware baseline contracts", () => {
    expect(evaluateBaseline({ observations, baseline: "sector_neutral_momentum" }).coverage).toBe(3);
    expect(evaluateBaseline({ observations, baseline: "flow_aware_swing_v0" }).predictions[0]?.symbol).toBe("AAAA");
  });

  it("normalizes each weighted component independently", () => {
    const enriched = observations.map((row, index) => ({
      ...row,
      medianDailyValue20d: [10_000_000_000, 5_000_000_000, 1_000_000_000, 100_000_000][index] ?? null,
      realizedVolatility20d: [20, 30, 50, 10][index] ?? null,
    }));
    const result = evaluateBaseline({ observations: enriched, baseline: "normalized_swing_v1" });
    expect(result.coverage).toBe(3);
    expect(result.predictions[0]?.symbol).toBe("AAAA");
  });
});
