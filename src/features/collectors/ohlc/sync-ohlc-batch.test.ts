import { describe, expect, it, vi } from "vitest";

import { syncOhlcBatch } from "@/features/collectors/ohlc/sync-ohlc-batch";

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("syncOhlcBatch", () => {
  it("streams batch progress and imports IHSG plus requested symbols", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const upsertMany = vi.fn<(payloads: unknown[]) => Promise<void>>().mockResolvedValue(undefined);
    const listExistingTradingDates = vi.fn().mockResolvedValue([]);
    const onProgress = vi.fn();

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            result: [
              {
                date: "2026-03-20",
                open: 7000,
                high: 7100,
                low: 6950,
                close: 7050,
                volume: 200,
                value: 4000,
                frequency: 10,
                foreign_buy: 30,
                foreign_sell: 20,
                net_foreign: 10,
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            result: [
              {
                date: "2026-03-20",
                open: 100,
                high: 110,
                low: 90,
                close: 105,
                volume: 200,
                value: 4000,
                frequency: 10,
                foreign_buy: 30,
                foreign_sell: 20,
                net_foreign: 10,
              },
            ],
          },
        }),
      );

    const result = await syncOhlcBatch({
      symbols: ["BBCA"],
      token: "token",
      from: "2026-03-20",
      to: "2026-03-20",
      fetchImpl,
      repositories: {
        reference: { ensureStocks, upsertStocks, upsertBrokers },
        ohlcRead: {
          listExistingTradingDates,
          getTradingFrequencies: vi.fn().mockResolvedValue([]),
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
        ohlc: { upsertMany },
      },
      onProgress,
    });

    expect(result).toMatchObject({
      total: 2,
      completed: 2,
      successCount: 2,
      skippedCount: 0,
      errorCount: 0,
    });
    expect(listExistingTradingDates).toHaveBeenCalledTimes(4);
    expect(onProgress.mock.calls.map(([event]) => event.type)).toEqual(
      expect.arrayContaining([
        "batch_start",
        "symbol_start",
        "fetch_plan",
        "page_progress",
        "symbol_done",
        "done",
      ]),
    );
  });

  it("converts per-symbol write exceptions into symbol_error progress and batch summary", async () => {
    vi.useFakeTimers();

    try {
      const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
      const upsertStocks = vi.fn().mockResolvedValue(undefined);
      const upsertBrokers = vi.fn().mockResolvedValue(undefined);
      const upsertMany = vi
        .fn<(payloads: unknown[]) => Promise<void>>()
        .mockRejectedValue(new Error("smallint out of range"));
      const listExistingTradingDates = vi.fn().mockResolvedValue([]);
      const onProgress = vi.fn();

      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockImplementation(async () =>
          createJsonResponse({
            data: {
              result: [
                {
                  date: "2026-03-20",
                  open: 100,
                  high: 110,
                  low: 90,
                  close: 105,
                  volume: 200,
                  value: 4000,
                  frequency: 500000,
                  foreign_buy: 30,
                  foreign_sell: 20,
                  net_foreign: 10,
                },
              ],
            },
          }),
        );

      const resultPromise = syncOhlcBatch({
        symbols: ["BBCA"],
        token: "token",
        from: "2026-03-20",
        to: "2026-03-20",
        fetchImpl,
        repositories: {
          reference: { ensureStocks, upsertStocks, upsertBrokers },
          ohlcRead: {
            listExistingTradingDates,
            getTradingFrequencies: vi.fn().mockResolvedValue([]),
            getWindowPriceChanges: vi.fn(async () => []),
            getDailyPriceChanges: vi.fn(async () => []),
            getDailyLotVolumes: vi.fn(async () => []),
            getDailyActivitySeries: vi.fn().mockResolvedValue([]),
          },
          ohlc: { upsertMany },
        },
        onProgress,
      });

      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result).toMatchObject({
        total: 2,
        completed: 2,
        successCount: 0,
        skippedCount: 0,
        errorCount: 2,
      });
      expect(onProgress.mock.calls.map(([event]) => event.type)).toEqual(
        expect.arrayContaining(["symbol_error", "done"]),
      );
      expect(result.results[0]).toMatchObject({
        ok: false,
        symbol: "IHSG",
        error: "smallint out of range",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
