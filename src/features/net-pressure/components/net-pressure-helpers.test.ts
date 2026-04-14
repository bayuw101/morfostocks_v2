import { describe, expect, it } from "vitest";

import {
  classifyFlowCluster,
  computeHybridClusterCutoff,
  deriveNetPressureSignals,
  initStat,
  resolveLiner,
} from "@/features/net-pressure/components/net-pressure-helpers";
import type { RankingStats } from "@/features/net-pressure/components/net-pressure-types";

function makeStat(symbol: string, overrides: Partial<RankingStats> = {}): RankingStats {
  return {
    ...initStat(symbol),
    lastPrice: 100,
    ...overrides,
  };
}

describe("net pressure helpers", () => {
  it("falls back to UNCLASSIFIED when a symbol is missing from the liner map", () => {
    expect(resolveLiner("BKSL", {})).toBe("UNCLASSIFIED");
  });

  it("keeps the base cutoff until cluster history is sufficiently deep", () => {
    expect(computeHybridClusterCutoff(50_000_000, [1_000_000, 2_000_000, 7_000_000])).toBe(
      50_000_000,
    );
  });

  it("raises the cutoff using the rolling p90 when cluster history is deep enough", () => {
    expect(
      computeHybridClusterCutoff(50_000_000, [
        18_000_000,
        24_000_000,
        36_000_000,
        48_000_000,
        60_000_000,
        72_000_000,
        96_000_000,
        120_000_000,
      ]),
    ).toBe(120_000_000);
  });

  it("classifies clusters against the hybrid cutoff instead of the static floor alone", () => {
    const retailLike = classifyFlowCluster({
      cluster: {
        symbol: "BKSL",
        side: "BUY",
        firstTimestamp: 1,
        lastTimestamp: 2,
        lastPrice: 108,
        totalValue: 10_000_000,
        totalLots: 1_000,
      },
      linerMap: { BKSL: "THIN" },
      historyValues: [
        1_000_000,
        2_000_000,
        3_000_000,
        6_000_000,
        8_000_000,
        10_000_000,
        14_000_000,
        20_000_000,
      ],
    });

    expect(retailLike.isBigPlayer).toBe(false);
    expect(retailLike.confidence).toBe("RETAIL");
    expect(retailLike.cutoffValue).toBe(450_000_000);

    const bigPlayerLike = classifyFlowCluster({
      cluster: {
        symbol: "BKSL",
        side: "BUY",
        firstTimestamp: 1,
        lastTimestamp: 2,
        lastPrice: 108,
        totalValue: 520_000_000,
        totalLots: 48_148,
      },
      linerMap: { BKSL: "THIN" },
      historyValues: [
        1_000_000,
        2_000_000,
        3_000_000,
        6_000_000,
        8_000_000,
        10_000_000,
        14_000_000,
        20_000_000,
      ],
    });

    expect(bigPlayerLike.isBigPlayer).toBe(true);
    expect(bigPlayerLike.confidence).toBe("LOW");
    expect(bigPlayerLike.flowEvent.whaleBuyValue).toBe(520_000_000);
    expect(bigPlayerLike.flowEvent.retailBuyValue).toBe(0);
  });

  it("detects the morning continuation setup when daily pattern and live tape align", () => {
    const snapshot = deriveNetPressureSignals({
      stats1m: [
        makeStat("BRIS", {
          lastPrice: 2_420,
          buyPressure: 59,
          netValue: 420_000_000,
          currentPriceBuyLots: 12_000,
          currentPriceSellLots: 7_000,
          whaleBuyValue: 800_000_000,
          whaleSellValue: 120_000_000,
        }),
      ],
      stats5m: [
        makeStat("BRIS", {
          lastPrice: 2_420,
          buyPressure: 56,
          netValue: 760_000_000,
          whaleBuyValue: 1_250_000_000,
          whaleSellValue: 220_000_000,
        }),
      ],
      stats15m: [],
      statsSession: [
        makeStat("BRIS", {
          lastPrice: 2_420,
          buyPressure: 54,
          netValue: 980_000_000,
        }),
      ],
      previousCloseMap: { BRIS: 2_390 },
      dailySetupMap: {
        BRIS: {
          prevDate: "2026-04-10",
          prevOpen: 2_260,
          prevClose: 2_390,
          prev2Date: "2026-04-09",
          prev2Open: 2_180,
          prev2Close: 2_230,
        },
      },
      intradayTradeMap: {
        BRIS: {
          openPrice: 2_410,
          highPrice: 2_430,
          lowPrice: 2_400,
          closePrice: 2_420,
          volumeShares: 240_000,
          totalLots: 2_400,
          firstTradeAt: "2026-04-13T02:00:00.000Z",
          lastTradeAt: "2026-04-13T02:15:00.000Z",
        },
      },
    });

    expect(snapshot.bySymbol.BRIS.signalKey).toBe("MORNING_CONTINUATION");
    expect(snapshot.bySymbol.BRIS.score).toBeGreaterThanOrEqual(80);
  });

  it("surfaces a multi-window continuation signal when all major windows align", () => {
    const snapshot = deriveNetPressureSignals({
      stats1m: [
        makeStat("BBRI", {
          lastPrice: 5_050,
          buyPressure: 68,
          netValue: 650_000_000,
          currentPriceBuyLots: 18_000,
          currentPriceSellLots: 6_000,
          whaleBuyValue: 1_200_000_000,
          whaleSellValue: 150_000_000,
          topBuyPrice: 5_060,
          topBuyLots: 22_000,
        }),
      ],
      stats5m: [
        makeStat("BBRI", {
          lastPrice: 5_050,
          buyPressure: 64,
          netValue: 1_400_000_000,
          whaleBuyValue: 2_100_000_000,
          whaleSellValue: 500_000_000,
        }),
      ],
      stats15m: [
        makeStat("BBRI", {
          lastPrice: 5_050,
          buyPressure: 59,
          netValue: 2_800_000_000,
          whaleBuyValue: 3_600_000_000,
          whaleSellValue: 800_000_000,
        }),
      ],
      statsSession: [
        makeStat("BBRI", {
          lastPrice: 5_050,
          buyPressure: 57,
          netValue: 4_200_000_000,
          whaleBuyValue: 5_000_000_000,
          whaleSellValue: 1_200_000_000,
        }),
      ],
      previousCloseMap: { BBRI: 5_000 },
      dailySetupMap: {},
      intradayTradeMap: {},
    });

    expect(snapshot.bySymbol.BBRI.signalKey).toBe("MULTI_WINDOW_CONTINUATION");
    expect(snapshot.bySymbol.BBRI.tone).toBe("BULLISH");
    expect(snapshot.topSignals[0]?.symbol).toBe("BBRI");
  });

  it("prefers stealth accumulation when whale flow builds before price gets extended", () => {
    const snapshot = deriveNetPressureSignals({
      stats1m: [],
      stats5m: [
        makeStat("ISAT", {
          lastPrice: 2_100,
          buyPressure: 53,
          netValue: 350_000_000,
          whaleBuyValue: 600_000_000,
          whaleSellValue: 150_000_000,
        }),
      ],
      stats15m: [
        makeStat("ISAT", {
          lastPrice: 2_100,
          buyPressure: 55,
          netValue: 780_000_000,
          whaleBuyValue: 1_500_000_000,
          whaleSellValue: 180_000_000,
          retailBuyValue: 300_000_000,
          retailSellValue: 420_000_000,
        }),
      ],
      statsSession: [
        makeStat("ISAT", {
          lastPrice: 2_100,
          buyPressure: 54,
          netValue: 1_050_000_000,
          whaleBuyValue: 1_900_000_000,
          whaleSellValue: 220_000_000,
          retailBuyValue: 400_000_000,
          retailSellValue: 580_000_000,
        }),
      ],
      previousCloseMap: { ISAT: 2_090 },
      dailySetupMap: {},
      intradayTradeMap: {},
    });

    expect(snapshot.bySymbol.ISAT.signalKey).toBe("STEALTH_ACCUMULATION");
    expect(snapshot.bySymbol.ISAT.summary).toContain("Whale");
  });

  it("raises a distribution warning when whale selling appears under weakening 1m pressure", () => {
    const snapshot = deriveNetPressureSignals({
      stats1m: [
        makeStat("TLKM", {
          lastPrice: 3_900,
          buyPressure: 42,
          netValue: -420_000_000,
          currentPriceBuyLots: 2_000,
          currentPriceSellLots: 8_500,
          retailBuyValue: 600_000_000,
          retailSellValue: 180_000_000,
        }),
      ],
      stats5m: [
        makeStat("TLKM", {
          lastPrice: 3_900,
          buyPressure: 49,
          netValue: 80_000_000,
          whaleBuyValue: 220_000_000,
          whaleSellValue: 980_000_000,
          retailBuyValue: 720_000_000,
          retailSellValue: 250_000_000,
        }),
      ],
      stats15m: [
        makeStat("TLKM", {
          lastPrice: 3_900,
          buyPressure: 51,
          netValue: 160_000_000,
          whaleBuyValue: 500_000_000,
          whaleSellValue: 1_300_000_000,
          retailBuyValue: 1_050_000_000,
          retailSellValue: 320_000_000,
        }),
      ],
      statsSession: [
        makeStat("TLKM", {
          lastPrice: 3_900,
          buyPressure: 52,
          netValue: 350_000_000,
          whaleBuyValue: 1_200_000_000,
          whaleSellValue: 2_000_000_000,
          retailBuyValue: 1_800_000_000,
          retailSellValue: 650_000_000,
        }),
      ],
      previousCloseMap: { TLKM: 3_780 },
      dailySetupMap: {},
      intradayTradeMap: {},
    });

    expect(snapshot.bySymbol.TLKM.signalKey).toBe("DISTRIBUTION_WARNING");
    expect(snapshot.bySymbol.TLKM.tone).toBe("BEARISH");
  });
});
