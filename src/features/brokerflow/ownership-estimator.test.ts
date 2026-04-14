import { describe, expect, it } from "vitest";

import {
  calculateRebasedCumulativeLots,
  calculateRebasedEndingLot,
  deriveOwnershipShareBase,
  estimateTransactionLotSharePercentage,
  estimateOwnershipPercentage,
  parseFundamentalStats,
} from "@/features/brokerflow/ownership-estimator";

describe("ownership estimator", () => {
  it("accepts Postgres JSON objects without reparsing them", () => {
    const stats = {
      current_share_outstanding: "151.56 B",
      free_float: "46.62%",
    };

    expect(parseFundamentalStats(stats)).toEqual(stats);
  });

  it("derives public shares from current shares outstanding and free float", () => {
    const shareBase = deriveOwnershipShareBase({
      current_share_outstanding: "151.56 B",
      free_float: "46.62%",
    });

    expect(shareBase.totalShares).toBeCloseTo(151.56e9);
    expect(shareBase.publicShares).toBeCloseTo(70.657272e9);
    expect(shareBase.ownershipBaseShares).toBeCloseTo(70.657272e9);
    expect(shareBase.ownershipBasis).toBe("public");
  });

  it("falls back to total shares when free float is unavailable", () => {
    const shareBase = deriveOwnershipShareBase({
      current_share_outstanding: "10.09 B",
    });

    expect(shareBase.totalShares).toBeCloseTo(10.09e9);
    expect(shareBase.publicShares).toBeNull();
    expect(shareBase.ownershipBaseShares).toBeCloseTo(10.09e9);
    expect(shareBase.ownershipBasis).toBe("total");
  });

  it("estimates ownership percentage using lot-to-share conversion", () => {
    const percentage = estimateOwnershipPercentage("525337", 70.657272e9);

    expect(percentage).toBeCloseTo(0.07435, 5);
  });

  it("estimates broker net lot share against daily market lot", () => {
    const percentage = estimateTransactionLotSharePercentage("500000", 1_000_000);

    expect(percentage).toBe(50);
  });

  it("rebases cumulative lots against the lowest point", () => {
    expect(calculateRebasedCumulativeLots(["-1000000", "-1000000"])).toEqual([
      BigInt(1000000),
      BigInt(0),
    ]);
  });

  it("derives the final rebased lot from total and lowest cumulative point", () => {
    expect(calculateRebasedEndingLot("-2000000", "-2000000")).toBe(BigInt(0));
    expect(calculateRebasedEndingLot("-500000", "-2000000")).toBe(BigInt(1500000));
    expect(calculateRebasedEndingLot("2000000", "0")).toBe(BigInt(2000000));
  });
});
