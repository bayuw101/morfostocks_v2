import { describe, expect, it } from "vitest";

import { mapBrokerFlowDailyToClickHouse } from "@/features/data-platform/contracts/broker-flow-mappers";

describe("broker flow data mappers", () => {
  it("maps broker flow snapshots into one canonical ClickHouse row", () => {
    expect(
      mapBrokerFlowDailyToClickHouse({
        brokerCode: "yp",
        date: new Date("2026-03-17T00:00:00.000Z"),
        stockSymbol: "bbri",
        all: {
          buy: { value: 900000000, lot: 800, frequency: 12, avgPrice: 11250 },
          sell: { value: 450000000, lot: 400, frequency: 9, avgPrice: 11200 },
        },
        foreign: {
          buy: { value: 300000000, lot: 250, frequency: 5, avgPrice: 12000 },
          sell: { value: 200000000, lot: 150, frequency: 3, avgPrice: 11800 },
        },
      }),
    ).toEqual({
      trade_date: "2026-03-17",
      broker_code: "YP",
      stock_symbol: "BBRI",
      all_buy_value: BigInt(900000000),
      all_buy_lot: BigInt(800),
      all_buy_freq: 12,
      all_buy_avg_price: 11250,
      all_sell_value: BigInt(450000000),
      all_sell_lot: BigInt(400),
      all_sell_freq: 9,
      all_sell_avg_price: 11200,
      foreign_buy_value: BigInt(300000000),
      foreign_buy_lot: BigInt(250),
      foreign_buy_freq: 5,
      foreign_buy_avg_price: 12000,
      foreign_sell_value: BigInt(200000000),
      foreign_sell_lot: BigInt(150),
      foreign_sell_freq: 3,
      foreign_sell_avg_price: 11800,
    });
  });

  it("normalizes missing and signed values to zero-or-absolute broker flow metrics", () => {
    expect(
      mapBrokerFlowDailyToClickHouse({
        brokerCode: "cc",
        date: "2026-03-18",
        stockSymbol: "bbca",
        all: {
          sell: { value: -123.4, lot: -4.6, frequency: -2.2, avgPrice: -100 },
        },
      }),
    ).toEqual({
      trade_date: "2026-03-18",
      broker_code: "CC",
      stock_symbol: "BBCA",
      all_buy_value: BigInt(0),
      all_buy_lot: BigInt(0),
      all_buy_freq: 0,
      all_buy_avg_price: 0,
      all_sell_value: BigInt(123),
      all_sell_lot: BigInt(5),
      all_sell_freq: 2,
      all_sell_avg_price: 0,
      foreign_buy_value: BigInt(0),
      foreign_buy_lot: BigInt(0),
      foreign_buy_freq: 0,
      foreign_buy_avg_price: 0,
      foreign_sell_value: BigInt(0),
      foreign_sell_lot: BigInt(0),
      foreign_sell_freq: 0,
      foreign_sell_avg_price: 0,
    });
  });
});
