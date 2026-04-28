import { describe, expect, it } from "vitest";

import {
  mapLegacyTradeFlowToClickHouse,
  mapLegacyOhlcToPostgres,
} from "@/features/data-platform/contracts/legacy-mappers";

describe("legacy data mappers", () => {
  it("maps OHLC payloads into Postgres writes with legacy field compatibility", () => {
    expect(
      mapLegacyOhlcToPostgres({
        stockSymbol: "bbca",
        date: "2026-03-16T00:00:00.000Z",
        open: 9000,
        high: 9100,
        low: 8900,
        close: 9050,
        volume: 12345,
        value: 987654321,
        frequency: 1200,
        foreignBuy: 1000,
        foreignSell: 700,
        netForeign: 300,
      }),
    ).toEqual({
      stock_symbol: "BBCA",
      trading_date: "2026-03-16",
      open: 9000,
      high: 9100,
      low: 8900,
      close: 9050,
      volume: BigInt(12345),
      value: BigInt(987654321),
      frequency: 1200,
      foreign_buy: BigInt(1000),
      foreign_sell: BigInt(700),
      net_foreign: BigInt(300),
    });
  });

  it("flattens legacy trade flow payloads into normalized ClickHouse writes", () => {
    const mapped = mapLegacyTradeFlowToClickHouse({
      stockSymbol: "bbca",
      date: "2026-03-16",
      tiers: {
        T2: {
          aggressive_buy: { frequency: 2, value: 200, lot: 20 },
          aggressive_sell: { frequency: 1, value: 150, lot: 10 },
          passive_buy: { frequency: 3, value: 180, lot: 18 },
          passive_sell: { frequency: 2, value: 160, lot: 16 },
          net_value: 220,
          net_lot: 12,
          net_direction: "BUY",
        },
        T1: {
          aggressive_buy: {
            frequency: 4,
            value: 400,
            lot: 40,
            details: [{ broker: "yp", frequency: 3, value: 320, lot: 32 }],
          },
          aggressive_sell: { frequency: 1, value: 250, lot: 25 },
          passive_buy: { frequency: 2, value: 280, lot: 28 },
          passive_sell: { frequency: 3, value: 260, lot: 26 },
          net_value: 170,
          net_lot: 17,
          net_direction: "BUY",
        },
      },
      zones: {
        bigplayer: {
          tiers: ["T1", "T2"],
          aggressive_buy_value: 600,
          aggressive_sell_value: 400,
          passive_buy_value: 460,
          passive_sell_value: 420,
          aggressive_buy_lot: 60,
          aggressive_sell_lot: 35,
          passive_buy_lot: 46,
          passive_sell_lot: 42,
          net_value: 240,
          net_lot: 29,
        },
        transition: {
          tiers: ["T5", "T6"],
          aggressive_buy_value: 0,
          aggressive_sell_value: 0,
          passive_buy_value: 0,
          passive_sell_value: 0,
          aggressive_buy_lot: 0,
          aggressive_sell_lot: 0,
          passive_buy_lot: 0,
          passive_sell_lot: 0,
          net_value: 0,
          net_lot: 0,
        },
        retail: {
          tiers: ["T7", "T8", "T9", "T10"],
          aggressive_buy_value: 0,
          aggressive_sell_value: 0,
          passive_buy_value: 0,
          passive_sell_value: 0,
          aggressive_buy_lot: 0,
          aggressive_sell_lot: 0,
          passive_buy_lot: 0,
          passive_sell_lot: 0,
          net_value: 0,
          net_lot: 0,
        },
      },
      summary: {
        total_aggressive_buy_lot: 60,
        total_aggressive_buy_value: 600,
        total_aggressive_sell_lot: 35,
        total_aggressive_sell_value: 400,
        total_passive_buy_lot: 46,
        total_passive_buy_value: 460,
        total_passive_sell_lot: 42,
        total_passive_sell_value: 420,
        total_net_value: 240,
        total_net_lot: 29,
        bigplayer_net_value: 240,
        bigplayer_net_lot: 29,
        retail_net_value: 0,
        retail_net_lot: 0,
        bigplayer_share_pct: 100,
        retail_share_pct: 0,
        bigplayer_vs_retail_direction: "NEUTRAL",
      },
      meta: {
        total_sequences: 13,
        total_buy_sequences: 6,
        total_sell_sequences: 3,
        generated_at: "2026-03-16T08:00:00.000Z",
        zone_model: "absolute_tier_v1",
        liquidity_band: "UNCLASSIFIED",
        profile_date: null,
      },
    });

    expect(mapped.daily.stock_symbol).toBe("BBCA");
    expect(mapped.daily.trade_date).toBe("2026-03-16");
    expect(mapped.daily.aggressive_buy_frequency).toBe(6);
    expect(mapped.daily.aggressive_buy_value).toBe(BigInt(600));
    expect(mapped.daily.total_net_value).toBe(BigInt(240));
    expect(mapped.tiers.map((row) => row.tier)).toEqual([1, 2]);
    expect(mapped.tiers[0]?.aggressive_sell_value).toBe(BigInt(250));
    expect(mapped.tiers[0]?.net_direction).toBe("BUY");
    expect(mapped.zones).toHaveLength(3);
    expect(mapped.zones[0]?.zone).toBe("bigplayer");
    expect(mapped.zones[0]?.aggressive_buy_frequency).toBe(6);
    expect(mapped.zones[0]?.zone_model).toBe("absolute_tier_v1");
    expect(mapped.tierBrokers).toEqual([
      {
        trade_date: "2026-03-16",
        stock_symbol: "BBCA",
        tier: 1,
        side_scope: "aggressive",
        action: "BUY",
        broker_code: "YP",
        frequency: 3,
        lot: BigInt(32),
        value: BigInt(320),
      },
    ]);
    expect(mapped.zoneBrokers).toEqual([
      {
        trade_date: "2026-03-16",
        stock_symbol: "BBCA",
        zone: "bigplayer",
        side_scope: "aggressive",
        action: "BUY",
        broker_code: "YP",
        frequency: 3,
        lot: BigInt(32),
        value: BigInt(320),
        share_pct: 100,
        zone_model: "absolute_tier_v1",
        liquidity_band: "UNCLASSIFIED",
        profile_date: null,
      },
    ]);
    expect(mapped.sessionDaily).toEqual([]);
  });

  it("prefers adaptive zone broker details over static tier-to-zone fallback", () => {
    const mapped = mapLegacyTradeFlowToClickHouse({
      stockSymbol: "test",
      date: "2026-03-31",
      tiers: {
        T8: {
          aggressive_buy: {
            frequency: 1,
            value: 30000000,
            lot: 300,
            details: [{ broker: "yp", frequency: 1, value: 30000000, lot: 300 }],
          },
          aggressive_sell: { frequency: 0, value: 0, lot: 0 },
          passive_buy: { frequency: 0, value: 0, lot: 0 },
          passive_sell: { frequency: 0, value: 0, lot: 0 },
          net_value: 30000000,
          net_lot: 300,
          net_direction: "BUY",
        },
      },
      zones: {
        bigplayer: {
          tiers: ["T8"],
          aggressive_buy_value: 30000000,
          aggressive_sell_value: 0,
          passive_buy_value: 0,
          passive_sell_value: 0,
          aggressive_buy_lot: 300,
          aggressive_sell_lot: 0,
          passive_buy_lot: 0,
          passive_sell_lot: 0,
          net_value: 30000000,
          net_lot: 300,
          aggressive_buy_details: [{ broker: "YP", frequency: 1, value: 30000000, lot: 300 }],
        },
        transition: {
          tiers: [],
          aggressive_buy_value: 0,
          aggressive_sell_value: 0,
          passive_buy_value: 0,
          passive_sell_value: 0,
          aggressive_buy_lot: 0,
          aggressive_sell_lot: 0,
          passive_buy_lot: 0,
          passive_sell_lot: 0,
          net_value: 0,
          net_lot: 0,
        },
        retail: {
          tiers: [],
          aggressive_buy_value: 0,
          aggressive_sell_value: 0,
          passive_buy_value: 0,
          passive_sell_value: 0,
          aggressive_buy_lot: 0,
          aggressive_sell_lot: 0,
          passive_buy_lot: 0,
          passive_sell_lot: 0,
          net_value: 0,
          net_lot: 0,
        },
      },
      summary: {
        total_aggressive_buy_lot: 300,
        total_aggressive_buy_value: 30000000,
        total_aggressive_sell_lot: 0,
        total_aggressive_sell_value: 0,
        total_passive_buy_lot: 0,
        total_passive_buy_value: 0,
        total_passive_sell_lot: 0,
        total_passive_sell_value: 0,
        total_net_value: 30000000,
        total_net_lot: 300,
        bigplayer_net_value: 30000000,
        bigplayer_net_lot: 300,
        retail_net_value: 0,
        retail_net_lot: 0,
        bigplayer_share_pct: 100,
        retail_share_pct: 0,
        bigplayer_vs_retail_direction: "NEUTRAL",
      },
      meta: {
        total_sequences: 1,
        total_buy_sequences: 1,
        total_sell_sequences: 0,
        generated_at: "2026-03-31T08:00:00.000Z",
        zone_model: "adaptive_liquidity_v1",
        liquidity_band: "ILLIQUID",
        profile_date: "2026-03-31",
      },
    });

    expect(mapped.zoneBrokers).toEqual([
      expect.objectContaining({
        zone: "bigplayer",
        broker_code: "YP",
        value: BigInt(30000000),
        zone_model: "adaptive_liquidity_v1",
        liquidity_band: "ILLIQUID",
      }),
    ]);
  });

  it("maps optional session-scoped trade flow variants into dedicated ClickHouse rows", () => {
    const mapped = mapLegacyTradeFlowToClickHouse({
      stockSymbol: "bbca",
      date: "2026-03-16",
      tiers: {},
      summary: {
        total_aggressive_buy_lot: 0,
        total_aggressive_buy_value: 0,
        total_aggressive_sell_lot: 0,
        total_aggressive_sell_value: 0,
        total_passive_buy_lot: 0,
        total_passive_buy_value: 0,
        total_passive_sell_lot: 0,
        total_passive_sell_value: 0,
      },
      sessionScopes: {
        core: {
          tiers: {},
          summary: {
            total_aggressive_buy_lot: 0,
            total_aggressive_buy_value: 0,
            total_aggressive_sell_lot: 0,
            total_aggressive_sell_value: 0,
            total_passive_buy_lot: 0,
            total_passive_buy_value: 0,
            total_passive_sell_lot: 0,
            total_passive_sell_value: 0,
          },
        },
        closing: {
          tiers: {},
          summary: {
            total_aggressive_buy_lot: 0,
            total_aggressive_buy_value: 0,
            total_aggressive_sell_lot: 0,
            total_aggressive_sell_value: 0,
            total_passive_buy_lot: 0,
            total_passive_buy_value: 0,
            total_passive_sell_lot: 0,
            total_passive_sell_value: 0,
          },
        },
      },
    });

    expect(mapped.sessionDaily).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ session_scope: "core" }),
        expect.objectContaining({ session_scope: "closing" }),
      ]),
    );
    expect(mapped.sessionZones).toHaveLength(6);
  });
});
