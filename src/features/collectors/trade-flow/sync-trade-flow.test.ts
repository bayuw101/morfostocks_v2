import { describe, expect, it, vi } from "vitest";

import { syncTradeFlow } from "@/features/collectors/trade-flow/sync-trade-flow";

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("syncTradeFlow", () => {
  it("builds tier-flow payloads and replaces the symbol window in normalized storage", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const replaceSymbolWindow = vi
      .fn<
        (params: {
          stockSymbol: string;
          tradeDates: string[];
          payloads: unknown[];
        }) => Promise<void>
      >()
      .mockResolvedValue(undefined);

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            running_trade: [
              {
                time: "16:14:30",
                code: "BBCA",
                action: "sell",
                price: "1,000",
                lot: "1",
                buyer: "CC local",
                seller: "YP foreign",
                up_down: "0",
                trade_number: "101",
                id: "0",
                market_board: "RG",
              },
              {
                time: "09:01:00",
                code: "BBCA",
                action: "buy",
                price: "1,000",
                lot: "2",
                buyer: "YP foreign",
                seller: "CC local",
                up_down: "0",
                trade_number: "100",
                id: "1",
                market_board: "RG",
              },
              {
                time: "09:01:01",
                code: "BBCA",
                action: "buy",
                price: "1,000",
                lot: "2",
                buyer: "YP foreign",
                seller: "CC local",
                up_down: "0",
                trade_number: "99",
                id: "2",
                market_board: "RG",
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            running_trade: [],
          },
        }),
      );

    const result = await syncTradeFlow({
      symbol: "bbca",
      token: "token",
      from: "2026-03-20",
      to: "2026-03-20",
      fetchImpl,
      repositories: {
        reference: { ensureStocks, upsertStocks, upsertBrokers },
        ohlcRead: {
          listExistingTradingDates: vi.fn(),
          getTradingFrequencies: vi.fn(),
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
        tradeFlow: {
          insertMany: vi.fn(),
          replaceSymbolWindow,
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      fetched: 1,
      inserted: 1,
      symbol: "BBCA",
    });
    expect(ensureStocks).toHaveBeenCalledWith(["BBCA"]);
    expect(replaceSymbolWindow).toHaveBeenCalledTimes(1);
    expect(replaceSymbolWindow.mock.calls[0]?.[0]).toMatchObject({
      stockSymbol: "BBCA",
      tradeDates: ["2026-03-20"],
    });

    const payload = replaceSymbolWindow.mock.calls[0]?.[0].payloads[0] as {
      tiers: Record<string, { aggressive_buy: { details: Array<{ broker: string; lot: number }> } }>;
      zones: { retail: { tiers: string[] } };
      sessionScopes: Record<
        string,
        {
          summary: {
            total_aggressive_buy_value?: number;
            total_aggressive_sell_value?: number;
          };
        }
      >;
    };

    expect(payload.tiers.T10?.aggressive_buy.details[0]).toEqual({
      broker: "YP",
      frequency: 1,
      value: 400000,
      lot: 4,
    });
    expect(payload.zones.retail.tiers).toEqual(["T10"]);
    expect(payload.sessionScopes.core.summary.total_aggressive_buy_value).toBe(400000);
    expect(payload.sessionScopes.closing.summary.total_aggressive_sell_value).toBe(100000);
    expect(payload.sessionScopes.full_day.summary.total_aggressive_buy_value).toBe(400000);
    expect(payload.sessionScopes.full_day.summary.total_aggressive_sell_value).toBe(100000);
  });

  it("returns unauthorized when Stockbit rejects the token", async () => {
    const result = await syncTradeFlow({
      symbol: "bbca",
      token: "token",
      from: "2026-03-20",
      to: "2026-03-20",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(createJsonResponse({}, 401)),
      repositories: {
        reference: {
          ensureStocks: vi.fn().mockResolvedValue(undefined),
          upsertStocks: vi.fn().mockResolvedValue(undefined),
          upsertBrokers: vi.fn().mockResolvedValue(undefined),
        },
        ohlcRead: {
          listExistingTradingDates: vi.fn(),
          getTradingFrequencies: vi.fn(),
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
        tradeFlow: {
          insertMany: vi.fn(),
          replaceSymbolWindow: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      error: "Invalid Stockbit token (Unauthorized)",
      symbol: "BBCA",
    });
  });

  it("fails the whole symbol when running-trade pagination exhausts retries", async () => {
    vi.useFakeTimers();

    try {
      const replaceSymbolWindow = vi.fn().mockResolvedValue(undefined);
      const promise = syncTradeFlow({
        symbol: "bbca",
        token: "token",
        from: "2026-03-20",
        to: "2026-03-20",
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(createJsonResponse({}, 500)),
        repositories: {
          reference: {
            ensureStocks: vi.fn().mockResolvedValue(undefined),
            upsertStocks: vi.fn().mockResolvedValue(undefined),
            upsertBrokers: vi.fn().mockResolvedValue(undefined),
          },
          ohlcRead: {
            listExistingTradingDates: vi.fn(),
            getTradingFrequencies: vi.fn(),
            getWindowPriceChanges: vi.fn(async () => []),
            getDailyPriceChanges: vi.fn(async () => []),
            getDailyLotVolumes: vi.fn(async () => []),
            getDailyActivitySeries: vi.fn().mockResolvedValue([]),
          },
          tradeFlow: {
            insertMany: vi.fn(),
            replaceSymbolWindow,
          },
        },
      });

      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result).toMatchObject({
        ok: false,
        symbol: "BBCA",
      });
      expect(result.error).toContain("Trade Flow fetch failed for BBCA 2026-03-20");
      expect(replaceSymbolWindow).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
