import { describe, expect, it } from "vitest";

import {
  buildUniverseSnapshot,
  evaluateUniverseCandidate,
  type UniverseCandidate,
  type UniversePolicy,
} from "@/features/market-data/universe-policy";

const policy: UniversePolicy = {
  version: "test_policy_v1",
  minPriceHistoryDays: 120,
  liquidityLookbackDays: 20,
  minMedianDailyValue: 5_000_000_000,
  minMedianDailyFrequency: 100,
  requireSector: true,
};

function candidate(overrides: Partial<UniverseCandidate> = {}): UniverseCandidate {
  return {
    symbol: "BBCA",
    isActive: true,
    sector: "Keuangan",
    priceHistoryDays: 437,
    medianDailyValue: 1_000_000_000_000,
    medianDailyFrequency: 10_000,
    latestTradingDate: "2026-08-06",
    hasCorruptOhlc: false,
    ...overrides,
  };
}

describe("universe policy", () => {
  it("accepts a valid, sufficiently liquid candidate", () => {
    const row = evaluateUniverseCandidate({
      candidate: candidate({ symbol: " bbca " }),
      decisionDate: "2026-08-06T17:00:00+07:00",
      policy,
    });

    expect(row.symbol).toBe("BBCA");
    expect(row.decisionDate).toBe("2026-08-06");
    expect(row.eligible).toBe(true);
    expect(row.exclusionReasons).toEqual([]);
  });

  it("reports all deterministic exclusion reasons", () => {
    const row = evaluateUniverseCandidate({
      candidate: candidate({
        symbol: "1",
        isActive: false,
        sector: null,
        priceHistoryDays: 20,
        medianDailyValue: 10,
        medianDailyFrequency: 1,
        hasCorruptOhlc: true,
      }),
      decisionDate: "2026-08-06",
      policy,
    });

    expect(row.eligible).toBe(false);
    expect(row.exclusionReasons).toEqual([
      "invalid_symbol",
      "inactive_reference",
      "insufficient_price_history",
      "insufficient_liquidity",
      "corrupt_ohlc",
      "missing_sector",
    ]);
  });

  it("builds an auditable snapshot summary", () => {
    const snapshot = buildUniverseSnapshot({
      decisionDate: "2026-08-06",
      policy,
      candidates: [
        candidate({ symbol: "BBCA" }),
        candidate({ symbol: "1", sector: null }),
        candidate({ symbol: "NEW", priceHistoryDays: 20 }),
      ],
    });

    expect(snapshot.rows.map((row) => row.symbol)).toEqual(["1", "BBCA", "NEW"]);
    expect(snapshot.summary).toMatchObject({
      totalCount: 3,
      eligibleCount: 1,
      excludedCount: 2,
      invalidSymbolCount: 1,
      insufficientHistoryCount: 1,
      missingSectorCount: 1,
    });
  });
});
