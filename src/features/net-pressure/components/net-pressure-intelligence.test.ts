import { describe, expect, it } from "vitest";

import {
  deriveMarketRegime,
  deriveNetPressureIntelligence,
  deriveOpportunities,
} from "@/features/net-pressure/components/net-pressure-intelligence";
import { initStat } from "@/features/net-pressure/components/net-pressure-helpers";
import type { RankingStats } from "@/features/net-pressure/components/net-pressure-types";

function makeStat(symbol: string, overrides: Partial<RankingStats> = {}): RankingStats {
  return {
    ...initStat(symbol),
    lastPrice: 1_000,
    buyValue: 700,
    sellValue: 300,
    totalValue: 1_000,
    netValue: 400,
    buyPressure: 70,
    whaleBuyValue: 500,
    whaleSellValue: 100,
    ...overrides,
  };
}

describe("net pressure intelligence", () => {
  it("returns a neutral, zero-confidence regime without observations", () => {
    const regime = deriveMarketRegime({
      stats1m: [],
      stats5m: [],
      stats15m: [],
      statsSession: [],
    });

    expect(regime.key).toBe("BALANCED");
    expect(regime.score).toBe(0);
    expect(regime.confidence).toBe(0);
    expect(regime.buyPressure).toBe(50);
  });

  it("classifies broad and whale-confirmed demand as risk on", () => {
    const bullish = [makeStat("BBRI"), makeStat("BMRI"), makeStat("TLKM")];
    const regime = deriveMarketRegime({
      stats1m: bullish,
      stats5m: bullish,
      stats15m: bullish,
      statsSession: bullish,
    });

    expect(regime.key).toBe("RISK_ON");
    expect(regime.score).toBeGreaterThanOrEqual(45);
    expect(regime.confidence).toBeGreaterThan(60);
    expect(regime.breadth).toBe(100);
  });

  it("classifies broad selling and whale supply as risk off", () => {
    const bearish = [
      makeStat("BBRI", {
        buyValue: 200,
        sellValue: 800,
        netValue: -600,
        buyPressure: 20,
        whaleBuyValue: 50,
        whaleSellValue: 550,
      }),
      makeStat("BMRI", {
        buyValue: 250,
        sellValue: 750,
        netValue: -500,
        buyPressure: 25,
        whaleBuyValue: 80,
        whaleSellValue: 520,
      }),
    ];
    const regime = deriveMarketRegime({
      stats1m: bearish,
      stats5m: bearish,
      stats15m: bearish,
      statsSession: bearish,
    });

    expect(regime.key).toBe("RISK_OFF");
    expect(regime.score).toBeLessThanOrEqual(-45);
    expect(regime.whaleAlignment).toBeLessThan(0);
  });

  it("ranks multi-window, signal-confirmed opportunities above partial setups", () => {
    const strong = makeStat("BBRI");
    const partial = makeStat("TLKM", {
      buyValue: 540,
      sellValue: 460,
      netValue: 80,
      buyPressure: 54,
      whaleBuyValue: 220,
      whaleSellValue: 180,
    });
    const opportunities = deriveOpportunities({
      stats1m: [strong, partial],
      stats5m: [strong],
      stats15m: [strong],
      statsSession: [strong, partial],
      previousCloseMap: { BBRI: 980, TLKM: 1_000 },
      signalSnapshot: {
        bySymbol: {
          BBRI: {
            symbol: "BBRI",
            signalKey: "MULTI_WINDOW_CONTINUATION",
            label: "Multi-window continuation",
            tone: "BULLISH",
            score: 90,
            confidence: "HIGH",
            summary: "Aligned",
            reasons: ["Aligned"],
            windows: ["1m", "5m", "15m", "session"],
            lastPrice: 1_000,
            changePct: 2,
          },
        },
        topSignals: [],
      },
    });

    expect(opportunities[0].symbol).toBe("BBRI");
    expect(opportunities[0].bias).toBe("BULLISH");
    expect(opportunities[0].agreement).toBe(4);
    expect(opportunities[0].confidence).toBe("HIGH");
    expect(opportunities[0].reasons).toContain("Big player net buy");
    expect(opportunities.find((item) => item.symbol === "TLKM")?.score)
      .toBeLessThan(opportunities[0].score);
  });

  it("ranks aligned bearish distribution ahead of conflicting noise", () => {
    const bearish = makeStat("ASII", {
      buyValue: 180,
      sellValue: 820,
      netValue: -640,
      buyPressure: 18,
      whaleBuyValue: 80,
      whaleSellValue: 620,
    });
    const noisyBull = makeStat("GOTO", {
      buyValue: 650,
      sellValue: 350,
      netValue: 300,
      buyPressure: 65,
      whaleBuyValue: 400,
      whaleSellValue: 100,
    });
    const noisyBear = makeStat("GOTO", {
      buyValue: 350,
      sellValue: 650,
      netValue: -300,
      buyPressure: 35,
      whaleBuyValue: 100,
      whaleSellValue: 400,
    });

    const opportunities = deriveOpportunities({
      stats1m: [bearish, noisyBull],
      stats5m: [bearish, noisyBear],
      stats15m: [bearish, noisyBull],
      statsSession: [bearish, noisyBear],
      previousCloseMap: { ASII: 1_050, GOTO: 1_000 },
      signalSnapshot: { bySymbol: {}, topSignals: [] },
    });

    expect(opportunities[0].symbol).toBe("ASII");
    expect(opportunities[0].bias).toBe("BEARISH");
    expect(opportunities[0].agreement).toBe(4);
    expect(opportunities[0].reasons).toContain("Big player net sell");
    expect(opportunities.find((item) => item.symbol === "GOTO")?.confidence).toBe("LOW");
  });

  it("keeps the output finite when values are missing or invalid", () => {
    const malformed = makeStat("TEST", {
      buyValue: Number.NaN,
      sellValue: Number.POSITIVE_INFINITY,
      totalValue: 0,
      netValue: Number.NaN,
      buyPressure: Number.NaN,
      whaleBuyValue: Number.NaN,
      whaleSellValue: Number.NaN,
    });
    const intelligence = deriveNetPressureIntelligence({
      stats1m: [malformed],
      stats5m: [],
      stats15m: [],
      statsSession: [],
      previousCloseMap: {},
      signalSnapshot: { bySymbol: {}, topSignals: [] },
    });

    expect(Number.isFinite(intelligence.regime.score)).toBe(true);
    expect(Number.isFinite(intelligence.opportunities[0].score)).toBe(true);
    expect(intelligence.opportunities[0].changePct).toBeNull();
  });
});
