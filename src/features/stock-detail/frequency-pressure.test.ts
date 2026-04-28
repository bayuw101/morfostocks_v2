import { describe, expect, it } from "vitest";

import { resolveFrequencyPressure } from "@/features/stock-detail/frequency-pressure";

describe("resolveFrequencyPressure", () => {
  it("returns a neutral state when there is no frequency data", () => {
    expect(resolveFrequencyPressure(0, 0)).toMatchObject({
      dominantSide: "balanced",
      shortLabel: "BAL",
      label: "No pressure",
      totalFrequency: 0,
      edgePct: 0,
    });
  });

  it("keeps the signal balanced when the edge is too thin", () => {
    expect(resolveFrequencyPressure(52, 48)).toMatchObject({
      dominantSide: "balanced",
      shortLabel: "BAL",
      label: "Balanced pressure",
      totalFrequency: 100,
      edgePct: 4,
    });
  });

  it("flags distribution when buy frequency clearly dominates", () => {
    expect(resolveFrequencyPressure(72, 28)).toMatchObject({
      dominantSide: "dist",
      shortLabel: "DST",
      label: "Distribution pressure",
      buySharePct: 72,
      sellSharePct: 28,
      edgePct: 44,
    });
  });

  it("flags accumulation when sell frequency clearly dominates", () => {
    expect(resolveFrequencyPressure(19, 41)).toMatchObject({
      dominantSide: "accum",
      shortLabel: "ACC",
      label: "Accumulation pressure",
      buySharePct: 31.7,
      sellSharePct: 68.3,
      edgePct: 36.7,
    });
  });
});
