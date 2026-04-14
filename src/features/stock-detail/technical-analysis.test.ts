import { describe, expect, it } from "vitest";

import { calculateRebasedCumulativeSeries } from "@/features/stock-detail/technical-analysis";

describe("calculateRebasedCumulativeSeries", () => {
  it("rebases negative cumulative sequences so the lowest point becomes zero", () => {
    expect(calculateRebasedCumulativeSeries([-1_000_000, -1_000_000])).toEqual([
      1_000_000,
      0,
    ]);
  });

  it("keeps positive accumulation above zero when the baseline never goes negative", () => {
    expect(calculateRebasedCumulativeSeries([1_000_000, 2_000_000, -1_000_000])).toEqual([
      1_000_000,
      3_000_000,
      2_000_000,
    ]);
  });

  it("rebases mixed sequences against the lowest cumulative point", () => {
    expect(calculateRebasedCumulativeSeries([-1, 2, -3, 1])).toEqual([1, 3, 0, 1]);
  });
});
