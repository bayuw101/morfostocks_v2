import { describe, expect, it } from "vitest";
import { MarketDataParser } from "@/features/net-pressure/live/market-data-parser";

describe("MarketDataParser", () => {
  it("parses running trade frames", () => {
    const parsed = MarketDataParser.parse("#T|BBCA|9100|2500|1");

    expect(parsed).toMatchObject({
      symbol: "BBCA",
      type: "TRADE",
      side: "BUY",
      price: 9100,
      volume: 2500,
    });
  });

  it("parses orderbook depth frames", () => {
    const parsed = MarketDataParser.parse("#O|BBRI|BID|4050;11;15000|4040;7;8200");

    expect(parsed).toMatchObject({
      symbol: "BBRI",
      type: "DEPTH",
      side: "BID",
      levels: [
        { price: 4050, orders: 11, volume: 15000 },
        { price: 4040, orders: 7, volume: 8200 },
      ],
    });
  });
});
