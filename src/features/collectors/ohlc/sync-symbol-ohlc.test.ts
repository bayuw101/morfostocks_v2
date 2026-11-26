import { describe, expect, it, vi } from "vitest";

import { syncSymbolOhlc } from "@/features/collectors/ohlc/sync-symbol-ohlc";

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("syncSymbolOhlc", () => {
  it("fetches, prunes, ensures stock references, and upserts OHLC rows", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const listExistingTradingDates = vi
      .fn<(symbol: string) => Promise<string[]>>()
      .mockResolvedValue(["2026-03-18"]);
    const upsertMany = vi.fn<(payloads: unknown[]) => Promise<void>>().mockResolvedValue(undefined);

    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        data: {
          result: [
            {
              date: "2026-03-18",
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
            {
              date: "2026-03-17",
              open: 90,
              high: 100,
              low: 85,
              close: 95,
              volume: 150.4,
              value: 3000.6,
              frequency: 8.2,
              foreign_buy: 15.4,
              foreign_sell: 5,
              net_foreign: 10,
            },
          ],
        },
      }),
    );

    const result = await syncSymbolOhlc({
      symbol: "bbca",
      token: "token",
      from: "2026-03-17",
      to: "2026-03-18",
      now: new Date("2026-03-18T12:00:00.000Z"),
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
    });

    expect(result).toEqual({
      ok: true,
      fetched: 2,
      inserted: 2,
      symbol: "BBCA",
    });
    expect(listExistingTradingDates).toHaveBeenCalledWith("BBCA");
    expect(ensureStocks).toHaveBeenCalledWith(["BBCA"]);
    expect(upsertMany).toHaveBeenCalledWith([
      expect.anything(),
      expect.objectContaining({
        stockSymbol: "BBCA",
        date: "2026-03-17",
        volume: BigInt(150),
        value: BigInt(3001),
        frequency: 8,
        foreignBuy: BigInt(15),
      }),
    ]);
  });

  it("skips when the requested range is already up to date", async () => {
    const result = await syncSymbolOhlc({
      symbol: "bbca",
      token: "token",
      from: "2026-03-18",
      to: "2026-03-18",
      now: new Date("2026-03-18T08:00:00.000Z"),
      repositories: {
        reference: {
          ensureStocks: vi.fn().mockResolvedValue(undefined),
          upsertStocks: vi.fn().mockResolvedValue(undefined),
          upsertBrokers: vi.fn().mockResolvedValue(undefined),
        },
        ohlcRead: {
          listExistingTradingDates: vi.fn().mockResolvedValue(["2026-03-18"]),
          getTradingFrequencies: vi.fn().mockResolvedValue([]),
          getWindowPriceChanges: vi.fn(async () => []),
          getDailyPriceChanges: vi.fn(async () => []),
          getDailyLotVolumes: vi.fn(async () => []),
          getDailyActivitySeries: vi.fn().mockResolvedValue([]),
        },
        ohlc: { upsertMany: vi.fn().mockResolvedValue(undefined) },
      },
      fetchImpl: vi.fn<typeof fetch>(),
    });

    expect(result).toEqual({
      ok: true,
      skipped: true,
      reason: "Up-to-date",
      symbol: "BBCA",
    });
  });

  it("keeps paging past the estimated page count when an old requested gap sits beyond page one", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const listExistingTradingDates = vi
      .fn<(symbol: string) => Promise<string[]>>()
      .mockResolvedValue([]);
    const upsertMany = vi.fn<(payloads: unknown[]) => Promise<void>>().mockResolvedValue(undefined);

    const firstPageRows = Array.from({ length: 50 }, (_, index) => {
      const date = new Date("2026-03-20T00:00:00.000Z");
      date.setUTCDate(date.getUTCDate() - index);

      return {
        date: date.toISOString().slice(0, 10),
        open: 100 + index,
        high: 110 + index,
        low: 90 + index,
        close: 105 + index,
        volume: 200 + index,
        value: 4000 + index,
        frequency: 10 + index,
        foreign_buy: 30,
        foreign_sell: 20,
        net_foreign: 10,
      };
    });

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            result: firstPageRows,
          },
        }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          data: {
            result: [
              {
                date: "2026-01-09",
                open: 80,
                high: 90,
                low: 75,
                close: 88,
                volume: 100,
                value: 1500,
                frequency: 7,
                foreign_buy: 12,
                foreign_sell: 8,
                net_foreign: 4,
              },
            ],
          },
        }),
      );

    const result = await syncSymbolOhlc({
      symbol: "bbca",
      token: "token",
      from: "2026-01-09",
      to: "2026-01-09",
      now: new Date("2026-03-20T12:00:00.000Z"),
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks,
          upsertStocks: vi.fn().mockResolvedValue(undefined),
          upsertBrokers: vi.fn().mockResolvedValue(undefined),
        },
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
    });

    expect(result).toEqual({
      ok: true,
      fetched: 51,
      inserted: 1,
      symbol: "BBCA",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(upsertMany).toHaveBeenCalledWith([
      expect.objectContaining({
        stockSymbol: "BBCA",
        date: "2026-01-09",
      }),
    ]);
  });
});
