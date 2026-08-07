import { describe, expect, it } from "vitest";

import { adjustOhlcForCorporateActions } from "@/features/market-data/corporate-action-adjustments";
import type { DailyOhlcPoint } from "@/features/market-features/price-features";

function row(date: string, close: number): DailyOhlcPoint {
  return { tradingDate: date, open: close, high: close, low: close, close, volume: 100, value: 1000, frequency: 10 };
}

describe("corporate action adjustments", () => {
  it("adjusts pre-boundary prices and volume using a matched split factor", () => {
    const result = adjustOhlcForCorporateActions({
      rows: [row("2026-07-15", 1000), row("2026-07-16", 200), row("2026-07-17", 210)],
      actions: [{ eventKey: "split:1", actionType: "stocksplit", exDate: "2026-07-16", adjustmentFactor: 5 }],
    });

    expect(result.matchedActionKeys).toEqual(["split:1"]);
    expect(result.rows[0]).toMatchObject({ close: 200, volume: 500, cumulativeAdjustmentFactor: 5 });
    expect(result.unmatchedDiscontinuityDates).toEqual([]);
  });

  it("matches a discontinuity a few sessions before the recorded ex-date", () => {
    const result = adjustOhlcForCorporateActions({
      rows: [
        row("2026-07-15", 25000), row("2026-07-16", 1000), row("2026-07-17", 1010),
        row("2026-07-20", 1020), row("2026-07-21", 1030),
      ],
      actions: [{ eventKey: "split:mlpt", actionType: "stocksplit", exDate: "2026-07-21", adjustmentFactor: 25 }],
      calendarDayTolerance: 7,
    });

    expect(result.matchedActionKeys).toEqual(["split:mlpt"]);
    expect(result.rows[0]?.close).toBe(1000);
    expect(result.unmatchedDiscontinuityDates).toEqual([]);
  });

  it("quarantines a discontinuity without a matching action", () => {
    const result = adjustOhlcForCorporateActions({
      rows: [row("2026-07-15", 1000), row("2026-07-16", 100)],
      actions: [],
    });
    expect(result.matchedActionKeys).toEqual([]);
    expect(result.unmatchedDiscontinuityDates).toEqual(["2026-07-16"]);
  });
});
