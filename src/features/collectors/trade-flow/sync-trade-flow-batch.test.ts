import { describe, expect, it, vi } from "vitest";

import { syncTradeFlowBatch } from "@/features/collectors/trade-flow/sync-trade-flow-batch";

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("syncTradeFlowBatch", () => {
  it("streams per-symbol progress and summarizes imported vs skipped windows", async () => {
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
    const getDailySeries = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ trade_date: "2026-03-20" }])
      .mockResolvedValueOnce([{ trade_date: "2026-03-19" }])
      .mockResolvedValueOnce([{ trade_date: "2026-03-19" }]);
    const getTradingFrequencies = vi
      .fn()
      .mockResolvedValueOnce([{ trading_date: "2026-03-20", frequency: 1000 }])
      .mockResolvedValueOnce([{ trading_date: "2026-03-20", frequency: 750 }]);
    const onProgress = vi.fn();

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            running_trade: [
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
            ],
          },
        }),
      )
      .mockResolvedValueOnce(createJsonResponse({ data: { running_trade: [] } }))
      .mockResolvedValueOnce(createJsonResponse({ data: { running_trade: [] } }));

    const result = await syncTradeFlowBatch({
      symbols: ["bbca", "bbri"],
      token: "token",
      from: "2026-03-20",
      to: "2026-03-20",
      fetchImpl,
      repositories: {
        reference: { ensureStocks, upsertStocks, upsertBrokers },
        tradeFlow: {
          insertMany: vi.fn(),
          replaceSymbolWindow,
        },
        tradeFlowRead: {
          getDailySeries,
          getTierBreakdown: vi.fn(),
          getTopTierBrokers: vi.fn(),
          getZoneBreakdown: vi.fn(),
          listAvailableDates: vi.fn(),
        },
        ohlcRead: {
          listExistingTradingDates: vi.fn(),
          getTradingFrequencies,
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
      },
      onProgress,
    });

    expect(result).toMatchObject({
      total: 2,
      completed: 2,
      successCount: 1,
      skippedCount: 1,
      errorCount: 0,
    });
    expect(ensureStocks).toHaveBeenCalledWith(["BBCA"]);
    expect(replaceSymbolWindow).toHaveBeenCalledTimes(1);
    expect(onProgress.mock.calls.map(([event]) => event.type)).toEqual(
      expect.arrayContaining([
        "batch_start",
        "symbol_start",
        "page_progress",
        "date_done",
        "symbol_done",
        "done",
      ]),
    );

    const symbolDoneEvents = onProgress.mock.calls
      .map(([event]) => event)
      .filter((event) => event.type === "symbol_done");

    expect(symbolDoneEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          symbol: "BBCA",
          skipped: false,
          inserted: 1,
          finalImported: 1,
        }),
        expect.objectContaining({
          symbol: "BBRI",
          skipped: true,
          alreadyImported: 1,
          reason: "Selected window already imported.",
        }),
      ]),
    );
    expect(getTradingFrequencies).toHaveBeenCalledTimes(2);
  });

  it("turns bid offer preflight query failures into symbol_error results", async () => {
    const onProgress = vi.fn();

    const result = await syncTradeFlowBatch({
      symbols: ["bbca"],
      token: "token",
      from: "2026-03-20",
      to: "2026-03-20",
      fetchImpl: vi.fn<typeof fetch>(),
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertStocks: vi.fn(),
          upsertBrokers: vi.fn(),
        },
        tradeFlow: {
          insertMany: vi.fn(),
          replaceSymbolWindow: vi.fn(),
        },
        tradeFlowRead: {
          getDailySeries: vi.fn().mockRejectedValue(new Error("String vs Date mismatch")),
          getTierBreakdown: vi.fn(),
          getTopTierBrokers: vi.fn(),
          getZoneBreakdown: vi.fn(),
          listAvailableDates: vi.fn(),
        },
        ohlcRead: {
          listExistingTradingDates: vi.fn(),
          getTradingFrequencies: vi.fn(),
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
      },
      onProgress,
    });

    expect(result).toMatchObject({
      total: 1,
      completed: 1,
      successCount: 0,
      skippedCount: 0,
      errorCount: 1,
    });
    expect(result.results[0]).toMatchObject({
      ok: false,
      symbol: "BBCA",
      error: "String vs Date mismatch",
    });
    expect(onProgress.mock.calls.map(([event]) => event.type)).toEqual(
      expect.arrayContaining(["batch_start", "symbol_error", "done"]),
    );
  });
});
