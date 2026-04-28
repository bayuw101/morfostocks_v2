import { describe, expect, it } from "vitest";

import {
  buildTradeFlowLiquidityProfile,
} from "@/features/collectors/trade-flow/adaptive-liquidity";
import { buildDailyEntry, buildDailyEntriesBySession } from "@/features/collectors/trade-flow/tier-flow";

describe("adaptive trade flow liquidity", () => {
  it("builds an adaptive profile from recent OHLC activity", () => {
    const activitySeries = Array.from({ length: 60 }, (_, index) => {
      const date = new Date("2026-03-31T00:00:00.000Z");
      date.setUTCDate(date.getUTCDate() - index);

      return {
        trading_date: date.toISOString().slice(0, 10),
        value: 1_000_000_000 + index * 10_000_000,
        frequency: 300 + index,
      };
    });

    const profile = buildTradeFlowLiquidityProfile({
      activitySeries,
      asOfDate: "2026-03-31",
    });

    expect(profile.zoneModel).toBe("adaptive_liquidity_v1");
    expect(profile.liquidityBand).toBe("ILLIQUID");
    expect(profile.whaleMinValue).toBe(25_000_000);
    expect(profile.transitionMinValue).toBeLessThan(profile.whaleMinValue ?? 0);
  });

  it("can classify a static retail tier as bigplayer on an illiquid emitent", () => {
    const profile = buildTradeFlowLiquidityProfile({
      activitySeries: Array.from({ length: 60 }, (_, index) => {
        const date = new Date("2026-03-31T00:00:00.000Z");
        date.setUTCDate(date.getUTCDate() - index);

        return {
          trading_date: date.toISOString().slice(0, 10),
          value: 1_000_000_000,
          frequency: 300,
        };
      }),
      asOfDate: "2026-03-31",
    });

    const entry = buildDailyEntry(
      "TEST",
      "2026-03-31",
      [
        {
          time: "09:01:00",
          code: "TEST",
          action: "buy",
          price: "1,000",
          lot: "150",
          buyer: "YP foreign",
          seller: "CC local",
          up_down: "0",
          trade_number: "100",
          id: "1",
          market_board: "RG",
        },
        {
          time: "09:01:01",
          code: "TEST",
          action: "buy",
          price: "1,000",
          lot: "150",
          buyer: "YP foreign",
          seller: "CC local",
          up_down: "0",
          trade_number: "99",
          id: "2",
          market_board: "RG",
        },
      ],
      profile,
    );

    expect(entry.tiers.T8?.aggressive_buy.value).toBe(30_000_000);
    expect(entry.zones.bigplayer.aggressive_buy_value).toBe(30_000_000);
    expect(entry.zones.bigplayer.passive_sell_value).toBe(30_000_000);
    expect(entry.zones.bigplayer.tiers).toEqual(["T8"]);
    expect(entry.zones.bigplayer.aggressive_buy_details?.[0]).toEqual({
      broker: "YP",
      frequency: 1,
      value: 30_000_000,
      lot: 300,
    });
    expect(entry.meta.zone_model).toBe("adaptive_liquidity_v1");
    expect(entry.meta.liquidity_band).toBe("ILLIQUID");
  });

  it("splits core, closing, and full-day trade flow sessions without changing core behavior", () => {
    const sessions = buildDailyEntriesBySession(
      "TEST",
      "2026-04-16",
      [
        {
          time: "09:01:00",
          code: "TEST",
          action: "buy",
          price: "1,000",
          lot: "100",
          buyer: "YP foreign",
          seller: "CC local",
          up_down: "0",
          trade_number: "100",
          id: "1",
          market_board: "RG",
        },
        {
          time: "16:14:30",
          code: "TEST",
          action: "sell",
          price: "1,000",
          lot: "200",
          buyer: "CC local",
          seller: "YP foreign",
          up_down: "0",
          trade_number: "99",
          id: "2",
          market_board: "RG",
        },
      ],
    );

    expect(sessions.core.summary.total_aggressive_buy_value).toBe(10_000_000);
    expect(sessions.core.summary.total_passive_sell_value).toBe(10_000_000);
    expect(sessions.closing.summary.total_aggressive_sell_value).toBe(20_000_000);
    expect(sessions.closing.summary.total_passive_buy_value).toBe(20_000_000);
    expect(sessions.full_day.summary.total_aggressive_buy_value).toBe(10_000_000);
    expect(sessions.full_day.summary.total_aggressive_sell_value).toBe(20_000_000);
    expect(sessions.core.meta.total_sequences).toBe(2);
    expect(sessions.closing.meta.total_sequences).toBe(2);
    expect(sessions.full_day.meta.total_sequences).toBe(4);
  });
});
