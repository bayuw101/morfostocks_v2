import { describe, expect, it } from "vitest";

import { buildSwingOutcomeLabel } from "@/features/neuron-dataset/build-labels";
import type { DailyOhlcPoint } from "@/features/market-features/price-features";

function rows(days = 30): DailyOhlcPoint[] {
  const start = new Date("2026-01-01T00:00:00Z");
  return Array.from({ length: days }, (_, index) => {
    const price = 100 + index;
    return {
      tradingDate: new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10),
      open: price,
      high: price + 2,
      low: price - 2,
      close: price + 1,
      volume: 1000,
      value: 1_000_000,
      frequency: 100,
    };
  });
}

describe("swing outcome labels", () => {
  it("uses the next session open and a future session exit", () => {
    const result = buildSwingOutcomeLabel({ rows: rows(), decisionDate: "2026-01-01", holdingSessions: 20 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.label).toMatchObject({
      entryDate: "2026-01-02",
      exitDate: "2026-01-22",
      entryPrice: 101,
      exitPrice: 121,
      outcomeAvailableAt: "2026-01-22",
    });
    expect(result.label.totalReturn20d).toBeCloseTo((121 / 101 - 1) * 100);
  });

  it("rejects labels crossing a split-like price discontinuity", () => {
    const data = rows();
    const discontinuity = data[10];
    if (discontinuity) {
      discontinuity.open = 20;
      discontinuity.high = 21;
      discontinuity.low = 19;
      discontinuity.close = 20;
    }
    expect(buildSwingOutcomeLabel({ rows: data, decisionDate: "2026-01-01", holdingSessions: 20 }))
      .toEqual({ ok: false, reason: "price_discontinuity" });
  });

  it("rejects observations without enough future sessions", () => {
    expect(buildSwingOutcomeLabel({ rows: rows(10), decisionDate: "2026-01-01", holdingSessions: 20 }))
      .toEqual({ ok: false, reason: "insufficient_future_sessions" });
  });
});
