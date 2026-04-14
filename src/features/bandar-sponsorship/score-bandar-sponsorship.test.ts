import { describe, expect, it } from "vitest";
import { buildBandarBiasChecks, scoreBandarSponsorship } from "@/features/bandar-sponsorship/score-bandar-sponsorship";

describe("scoreBandarSponsorship", () => {
  it("rewards aligned institutional accumulation", () => {
    const row = scoreBandarSponsorship({
      stockSymbol: "TEST",
      stockName: "Test Tbk",
      stockIconUrl: null,
      lens: "balanced",
      lastPrice: 1480,
      windowChangePercentage: 6.4,
      latestDaily: {
        tradeDate: "2026-04-14",
        aggressiveBuyValue: "4500000000",
        aggressiveSellValue: "1400000000",
        passiveBuyValue: "2100000000",
        passiveSellValue: "1300000000",
        totalNetValue: "4300000000",
        bigplayerNetValue: "3800000000",
        retailNetValue: "-900000000",
        bigplayerSharePct: 72,
        retailSharePct: 28,
        bigplayerVsRetailDirection: "ACCUM",
        totalSequences: 118,
        dayChangePercentage: 3.2,
      },
      history: [
        {
          tradeDate: "2026-04-14",
          aggressiveBuyValue: "4500000000",
          aggressiveSellValue: "1400000000",
          passiveBuyValue: "2100000000",
          passiveSellValue: "1300000000",
          totalNetValue: "4300000000",
          bigplayerNetValue: "3800000000",
          retailNetValue: "-900000000",
          bigplayerSharePct: 72,
          retailSharePct: 28,
          bigplayerVsRetailDirection: "ACCUM",
          totalSequences: 118,
          dayChangePercentage: 3.2,
        },
        {
          tradeDate: "2026-04-11",
          aggressiveBuyValue: "3900000000",
          aggressiveSellValue: "1200000000",
          passiveBuyValue: "1700000000",
          passiveSellValue: "1100000000",
          totalNetValue: "3500000000",
          bigplayerNetValue: "3100000000",
          retailNetValue: "-800000000",
          bigplayerSharePct: 69,
          retailSharePct: 31,
          bigplayerVsRetailDirection: "ACCUM",
          totalSequences: 102,
          dayChangePercentage: 2.5,
        },
        {
          tradeDate: "2026-04-10",
          aggressiveBuyValue: "3200000000",
          aggressiveSellValue: "1500000000",
          passiveBuyValue: "1600000000",
          passiveSellValue: "1200000000",
          totalNetValue: "2100000000",
          bigplayerNetValue: "2400000000",
          retailNetValue: "-500000000",
          bigplayerSharePct: 65,
          retailSharePct: 35,
          bigplayerVsRetailDirection: "ACCUM",
          totalSequences: 97,
          dayChangePercentage: 1.8,
        },
      ],
      tiers: [
        { tier: 1, aggressiveBuyValue: "2100000000", aggressiveSellValue: "500000000", passiveBuyValue: "600000000", passiveSellValue: "200000000", netValue: "2000000000" },
        { tier: 2, aggressiveBuyValue: "1300000000", aggressiveSellValue: "400000000", passiveBuyValue: "500000000", passiveSellValue: "250000000", netValue: "1150000000" },
        { tier: 3, aggressiveBuyValue: "700000000", aggressiveSellValue: "300000000", passiveBuyValue: "450000000", passiveSellValue: "350000000", netValue: "500000000" },
        { tier: 6, aggressiveBuyValue: "400000000", aggressiveSellValue: "200000000", passiveBuyValue: "300000000", passiveSellValue: "250000000", netValue: "250000000" },
      ],
      brokerCohorts: [
        { brokerCode: "AK", activeDays: 3, buyPresenceDays: 3, sellPresenceDays: 0, aggressiveBuyValue: "1800000000", aggressiveSellValue: "0", passiveBuyValue: "250000000", passiveSellValue: "0", latestBuyValue: "900000000", latestSellValue: "0", latestTier: 1 },
        { brokerCode: "MG", activeDays: 3, buyPresenceDays: 2, sellPresenceDays: 0, aggressiveBuyValue: "1200000000", aggressiveSellValue: "0", passiveBuyValue: "400000000", passiveSellValue: "0", latestBuyValue: "650000000", latestSellValue: "0", latestTier: 2 },
        { brokerCode: "SS", activeDays: 2, buyPresenceDays: 2, sellPresenceDays: 0, aggressiveBuyValue: "650000000", aggressiveSellValue: "0", passiveBuyValue: "150000000", passiveSellValue: "0", latestBuyValue: "420000000", latestSellValue: "0", latestTier: 3 },
        { brokerCode: "YP", activeDays: 3, buyPresenceDays: 0, sellPresenceDays: 2, aggressiveBuyValue: "0", aggressiveSellValue: "950000000", passiveBuyValue: "0", passiveSellValue: "250000000", latestBuyValue: "0", latestSellValue: "450000000", latestTier: 2 },
      ],
    });

    expect(row.sponsorDirection).toBe("ACCUM");
    expect(row.sponsorScore).toBeGreaterThanOrEqual(70);
    expect(row.trapRiskScore).toBeLessThan(45);
    expect(row.topSponsorBrokers[0]).toBe("AK");
  });

  it("falls back to normalized flow split when reported share is empty", () => {
    const row = scoreBandarSponsorship({
      stockSymbol: "SPLIT",
      stockName: "Split Tbk",
      stockIconUrl: null,
      lens: "balanced",
      lastPrice: 880,
      windowChangePercentage: 2.1,
      latestDaily: {
        tradeDate: "2026-04-14",
        aggressiveBuyValue: "1800000000",
        aggressiveSellValue: "700000000",
        passiveBuyValue: "900000000",
        passiveSellValue: "400000000",
        totalNetValue: "0",
        bigplayerNetValue: "900000000",
        retailNetValue: "-500000000",
        bigplayerSharePct: 0,
        retailSharePct: 0,
        bigplayerVsRetailDirection: "ACCUM",
        totalSequences: 75,
        dayChangePercentage: 1.6,
      },
      history: [],
      tiers: [],
      brokerCohorts: [],
    });

    expect(row.shareSplitSource).toBe("normalized");
    expect(row.bigplayerSharePct).toBeCloseTo(64.29, 1);
    expect(row.retailSharePct).toBeCloseTo(35.71, 1);
  });

  it("penalizes passive and crowded sponsorship", () => {
    const row = scoreBandarSponsorship({
      stockSymbol: "TRAP",
      stockName: "Trap Tbk",
      stockIconUrl: null,
      lens: "balanced",
      lastPrice: 214,
      windowChangePercentage: -4.8,
      latestDaily: {
        tradeDate: "2026-04-14",
        aggressiveBuyValue: "400000000",
        aggressiveSellValue: "950000000",
        passiveBuyValue: "1400000000",
        passiveSellValue: "500000000",
        totalNetValue: "250000000",
        bigplayerNetValue: "300000000",
        retailNetValue: "450000000",
        bigplayerSharePct: 54,
        retailSharePct: 46,
        bigplayerVsRetailDirection: "NEUTRAL",
        totalSequences: 84,
        dayChangePercentage: -2.6,
      },
      history: [
        {
          tradeDate: "2026-04-14",
          aggressiveBuyValue: "400000000",
          aggressiveSellValue: "950000000",
          passiveBuyValue: "1400000000",
          passiveSellValue: "500000000",
          totalNetValue: "250000000",
          bigplayerNetValue: "300000000",
          retailNetValue: "450000000",
          bigplayerSharePct: 54,
          retailSharePct: 46,
          bigplayerVsRetailDirection: "NEUTRAL",
          totalSequences: 84,
          dayChangePercentage: -2.6,
        },
        {
          tradeDate: "2026-04-11",
          aggressiveBuyValue: "350000000",
          aggressiveSellValue: "720000000",
          passiveBuyValue: "900000000",
          passiveSellValue: "420000000",
          totalNetValue: "180000000",
          bigplayerNetValue: "150000000",
          retailNetValue: "210000000",
          bigplayerSharePct: 52,
          retailSharePct: 48,
          bigplayerVsRetailDirection: "NEUTRAL",
          totalSequences: 71,
          dayChangePercentage: -1.2,
        },
      ],
      tiers: [
        { tier: 5, aggressiveBuyValue: "150000000", aggressiveSellValue: "250000000", passiveBuyValue: "400000000", passiveSellValue: "100000000", netValue: "200000000" },
        { tier: 7, aggressiveBuyValue: "120000000", aggressiveSellValue: "300000000", passiveBuyValue: "500000000", passiveSellValue: "160000000", netValue: "160000000" },
        { tier: 8, aggressiveBuyValue: "130000000", aggressiveSellValue: "220000000", passiveBuyValue: "500000000", passiveSellValue: "240000000", netValue: "170000000" },
      ],
      brokerCohorts: [
        { brokerCode: "YP", activeDays: 2, buyPresenceDays: 2, sellPresenceDays: 0, aggressiveBuyValue: "80000000", aggressiveSellValue: "0", passiveBuyValue: "1200000000", passiveSellValue: "0", latestBuyValue: "850000000", latestSellValue: "0", latestTier: 7 },
        { brokerCode: "PD", activeDays: 1, buyPresenceDays: 1, sellPresenceDays: 0, aggressiveBuyValue: "60000000", aggressiveSellValue: "0", passiveBuyValue: "250000000", passiveSellValue: "0", latestBuyValue: "210000000", latestSellValue: "0", latestTier: 8 },
        { brokerCode: "AK", activeDays: 2, buyPresenceDays: 0, sellPresenceDays: 2, aggressiveBuyValue: "0", aggressiveSellValue: "780000000", passiveBuyValue: "0", passiveSellValue: "120000000", latestBuyValue: "0", latestSellValue: "420000000", latestTier: 5 },
      ],
    });

    const checks = buildBandarBiasChecks(row);

    expect(row.sponsorScore).toBeLessThan(55);
    expect(row.trapRiskScore).toBeGreaterThanOrEqual(50);
    expect(checks.find((check) => check.label === "Trap Risk")?.status).not.toBe("PASS");
  });
});
