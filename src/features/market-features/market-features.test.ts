import { describe, expect, it } from "vitest";

import { buildBrokerFlowFeatureSnapshot } from "@/features/market-features/broker-flow-features";
import { buildPriceFeatureSnapshot, type DailyOhlcPoint } from "@/features/market-features/price-features";
import { buildSectorRotationFeatures } from "@/features/market-features/sector-rotation-features";

function series(params: { startClose: number; dailyChange: number; days?: number; value?: number }) {
  const rows: DailyOhlcPoint[] = [];
  const start = new Date("2026-01-01T00:00:00Z");
  let close = params.startClose;
  for (let index = 0; index < (params.days ?? 45); index += 1) {
    const date = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    close *= 1 + params.dailyChange;
    rows.push({ tradingDate: date, open: close, high: close * 1.01, low: close * 0.99, close, volume: 1000 + index * 10, value: params.value ?? 1_000_000_000, frequency: 500 });
  }
  return rows;
}

describe("market feature primitives", () => {
  it("builds point-in-time price features without reading future rows", () => {
    const rows = series({ startClose: 100, dailyChange: 0.01 });
    const asOfDate = rows[39]?.tradingDate ?? "";
    const feature = buildPriceFeatureSnapshot({ rows, asOfDate });

    expect(feature?.historyDays).toBe(40);
    expect(feature?.sourceMaxTradingDate).toBe(asOfDate);
    expect(feature?.return5d).toBeCloseTo((1.01 ** 5 - 1) * 100, 8);
    expect(feature?.return20d).toBeCloseTo((1.01 ** 20 - 1) * 100, 8);
    expect(feature?.hasPriceDiscontinuity).toBe(false);
    expect(feature?.corrupt).toBe(false);
  });

  it("flags split-like discontinuities instead of treating them as ordinary volatility", () => {
    const rows = series({ startClose: 100, dailyChange: 0, days: 45 });
    const last = rows.at(-1);
    if (last) {
      last.open = 50;
      last.high = 50;
      last.low = 50;
      last.close = 50;
    }
    const feature = buildPriceFeatureSnapshot({ rows, asOfDate: last?.tradingDate ?? "" });

    expect(feature?.hasPriceDiscontinuity).toBe(true);
    expect(feature?.realizedVolatility20d).toBeNull();
  });

  it("builds broker-flow primitives from only the latest requested sessions", () => {
    const feature = buildBrokerFlowFeatureSnapshot({
      symbol: "BBCA",
      asOfDate: "2026-08-06",
      windowDays: 2,
      rows: [
        { tradeDate: "2026-08-06", brokerCode: "YP", stockSymbol: "BBCA", allBuyValue: 200, allSellValue: 50, foreignBuyValue: 100, foreignSellValue: 20 },
        { tradeDate: "2026-08-05", brokerCode: "YP", stockSymbol: "BBCA", allBuyValue: 100, allSellValue: 20, foreignBuyValue: 50, foreignSellValue: 10 },
        { tradeDate: "2026-08-05", brokerCode: "CC", stockSymbol: "BBCA", allBuyValue: 10, allSellValue: 100, foreignBuyValue: 0, foreignSellValue: 30 },
        { tradeDate: "2026-08-04", brokerCode: "YP", stockSymbol: "BBCA", allBuyValue: 10_000, allSellValue: 0, foreignBuyValue: 0, foreignSellValue: 0 },
      ],
    });

    expect(feature).toMatchObject({
      coveredSessions: 2,
      brokerCount: 2,
      allNetValue: 140,
      foreignNetValue: 90,
      persistentNetBuyBrokerCount: 1,
      persistentNetSellBrokerCount: 0,
    });
    expect(feature.topBuyerConcentration).toBeCloseTo(300 / 310);
  });

  it("aggregates eligible stocks into explainable sector rotation primitives", () => {
    const date = "2026-02-14";
    const energyA = buildPriceFeatureSnapshot({ rows: series({ startClose: 100, dailyChange: 0.01, value: 10 }), asOfDate: date });
    const energyB = buildPriceFeatureSnapshot({ rows: series({ startClose: 100, dailyChange: 0.005, value: 20 }), asOfDate: date });
    const finance = buildPriceFeatureSnapshot({ rows: series({ startClose: 100, dailyChange: -0.002, value: 100 }), asOfDate: date });

    const sectors = buildSectorRotationFeatures({
      asOfDate: date,
      members: [
        { symbol: "ENRA", sector: "Energi", eligible: true, medianDailyValue20d: 10, features: energyA },
        { symbol: "ENRB", sector: "Energi", eligible: true, medianDailyValue20d: 20, features: energyB },
        { symbol: "BANK", sector: "Keuangan", eligible: true, medianDailyValue20d: 100, features: finance },
        { symbol: "MISS", sector: null, eligible: true, medianDailyValue20d: 100, features: finance },
      ],
    });

    expect(sectors.map((sector) => sector.sector)).toEqual(["Energi", "Keuangan"]);
    expect(sectors[0]).toMatchObject({ memberCount: 2, eligibleMemberCount: 2, advancingCount: 2, decliningCount: 0 });
    expect(sectors[0]?.marketRelativeReturn5d).toBeGreaterThan(0);
    expect(sectors[1]?.marketRelativeReturn5d).toBeLessThan(0);
  });
});
