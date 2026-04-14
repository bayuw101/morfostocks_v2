import { describe, expect, it, vi } from "vitest";

import { syncBroker } from "@/features/collectors/broker/sync-broker";

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("syncBroker", () => {
  it("maps Stockbit broker activity into one canonical broker flow row per stock-day", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const replaceBrokerWindow = vi
      .fn<
        (params: {
          brokerCode: string;
          tradeDates: string[];
          rows: unknown[];
        }) => Promise<void>
      >()
      .mockResolvedValue(undefined);
    const listExistingTradeDates = vi.fn<
      (params: {
        brokerCode: string;
        tradeDates: string[];
      }) => Promise<string[]>
    >().mockResolvedValue([]);

    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      const investorType = url.searchParams.get("investor_type");
      const page = url.searchParams.get("page");

      if (investorType === "INVESTOR_TYPE_ALL" && page === "1") {
        return createJsonResponse({
          data: {
            broker_activity_transaction: {
              brokers_buy: [
                {
                  stock_code: "BBCA",
                  broker_code: "YP",
                  type: "BROKER_TYPE_ALL",
                  date: "2026-03-18",
                  value: 1200000,
                  lot: 100,
                  avg_price: 12000,
                  freq: 12,
                },
              ],
              brokers_sell: [
                {
                  stock_code: "BBCA",
                  broker_code: "YP",
                  type: "BROKER_TYPE_ALL",
                  date: "2026-03-18",
                  value: -480000,
                  lot: -40,
                  avg_price: -12000,
                  freq: -5,
                },
              ],
            },
            broker_code: "YP",
            broker_name: "Mirae Sekuritas",
          },
        });
      }

      if (investorType === "INVESTOR_TYPE_FOREIGN" && page === "1") {
        return createJsonResponse({
          data: {
            broker_activity_transaction: {
              brokers_buy: [
                {
                  stock_code: "BBCA",
                  broker_code: "YP",
                  type: "BROKER_TYPE_FOREIGN",
                  date: "2026-03-18",
                  value: 300000,
                  lot: 20,
                  avg_price: 15000,
                  freq: 2,
                },
              ],
              brokers_sell: [],
            },
            broker_code: "YP",
            broker_name: "Mirae Sekuritas",
          },
        });
      }

      return createJsonResponse({
        data: {
          broker_activity_transaction: {
            brokers_buy: [],
            brokers_sell: [],
          },
        },
      });
    });

    const result = await syncBroker({
      brokerCode: "yp",
      token: "token",
      from: "2026-03-18",
      to: "2026-03-18",
      fetchImpl,
      repositories: {
        reference: { ensureStocks, upsertStocks, upsertBrokers },
        brokerFlow: {
          listExistingTradeDates,
          replaceBrokerWindow,
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      brokerCode: "YP",
      brokerName: "Mirae Sekuritas",
      fetched: 2,
      rowsInserted: 1,
    });
    expect(ensureStocks).toHaveBeenCalledWith(["BBCA"]);
    expect(upsertBrokers).toHaveBeenCalledWith([
      expect.objectContaining({
        code: "YP",
        name: "Mirae Sekuritas",
      }),
    ]);
    expect(replaceBrokerWindow).toHaveBeenCalledTimes(1);
    expect(replaceBrokerWindow.mock.calls[0]?.[0]).toMatchObject({
      brokerCode: "YP",
      tradeDates: ["2026-03-18"],
      rows: [
        {
          brokerCode: "YP",
          date: "2026-03-18",
          stockSymbol: "BBCA",
          all: {
            buy: { value: BigInt(1200000), lot: BigInt(100), frequency: 12, avgPrice: 12000 },
            sell: { value: BigInt(480000), lot: BigInt(40), frequency: 5, avgPrice: 12000 },
          },
          foreign: {
            buy: { value: BigInt(300000), lot: BigInt(20), frequency: 2, avgPrice: 15000 },
            sell: { value: BigInt(0), lot: BigInt(0), frequency: 0, avgPrice: 0 },
          },
        },
      ],
    });
  });

  it("returns unauthorized when Stockbit rejects the token", async () => {
    const result = await syncBroker({
      brokerCode: "yp",
      token: "token",
      from: "2026-03-18",
      to: "2026-03-18",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(createJsonResponse({}, 401)),
      repositories: {
        reference: {
          ensureStocks: vi.fn().mockResolvedValue(undefined),
          upsertStocks: vi.fn().mockResolvedValue(undefined),
          upsertBrokers: vi.fn().mockResolvedValue(undefined),
        },
        brokerFlow: {
          listExistingTradeDates: vi.fn().mockResolvedValue([]),
          replaceBrokerWindow: vi.fn().mockResolvedValue(undefined),
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      error: "Invalid Stockbit token (Unauthorized)",
      brokerCode: "YP",
    });
  });

  it("fails the broker window when activity fetch exhausts retries", async () => {
    vi.useFakeTimers();

    try {
      const resultPromise = syncBroker({
        brokerCode: "yp",
        token: "token",
        from: "2026-03-18",
        to: "2026-03-18",
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(createJsonResponse({}, 500)),
        repositories: {
          reference: {
            ensureStocks: vi.fn().mockResolvedValue(undefined),
            upsertStocks: vi.fn().mockResolvedValue(undefined),
            upsertBrokers: vi.fn().mockResolvedValue(undefined),
          },
          brokerFlow: {
            listExistingTradeDates: vi.fn().mockResolvedValue([]),
            replaceBrokerWindow: vi.fn().mockResolvedValue(undefined),
            insertDailyRows: vi.fn(),
          },
        },
      });

      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result).toMatchObject({
        ok: false,
        brokerCode: "YP",
      });
      expect(result.error).toContain("Broker activity fetch failed for YP 2026-03-18 INVESTOR_TYPE_ALL page 1.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips broker dates that already exist when force rewrite is disabled", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const listExistingTradeDates = vi
      .fn<
        (params: {
          brokerCode: string;
          tradeDates: string[];
        }) => Promise<string[]>
      >()
      .mockResolvedValue(["2026-03-18"]);

    const result = await syncBroker({
      brokerCode: "yp",
      token: "token",
      from: "2026-03-18",
      to: "2026-03-18",
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks: vi.fn().mockResolvedValue(undefined),
          upsertStocks: vi.fn().mockResolvedValue(undefined),
          upsertBrokers: vi.fn().mockResolvedValue(undefined),
        },
        brokerFlow: {
          listExistingTradeDates,
          replaceBrokerWindow: vi.fn().mockResolvedValue(undefined),
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(result).toEqual({
      ok: true,
      skipped: true,
      reason: "Selected window already imported.",
      brokerCode: "YP",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(listExistingTradeDates).toHaveBeenCalledWith({
      brokerCode: "YP",
      tradeDates: ["2026-03-18"],
    });
  });

  it("refetches existing broker dates when force rewrite is enabled", async () => {
    const ensureStocks = vi.fn<(symbols: string[]) => Promise<void>>().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const replaceBrokerWindow = vi
      .fn<
        (params: {
          brokerCode: string;
          tradeDates: string[];
          rows: unknown[];
        }) => Promise<void>
      >()
      .mockResolvedValue(undefined);
    const listExistingTradeDates = vi
      .fn<
        (params: {
          brokerCode: string;
          tradeDates: string[];
        }) => Promise<string[]>
      >()
      .mockResolvedValue(["2026-03-18"]);

    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      const investorType = url.searchParams.get("investor_type");
      const page = url.searchParams.get("page");

      if (investorType === "INVESTOR_TYPE_ALL" && page === "1") {
        return createJsonResponse({
          data: {
            broker_activity_transaction: {
              brokers_buy: [
                {
                  stock_code: "BBCA",
                  broker_code: "YP",
                  date: "2026-03-18",
                  value: 100000,
                  lot: 10,
                  avg_price: 10000,
                  freq: 1,
                },
              ],
              brokers_sell: [],
            },
            broker_name: "Mirae Sekuritas",
          },
        });
      }

      if (investorType === "INVESTOR_TYPE_FOREIGN" && page === "1") {
        return createJsonResponse({
          data: {
            broker_activity_transaction: {
              brokers_buy: [],
              brokers_sell: [],
            },
            broker_name: "Mirae Sekuritas",
          },
        });
      }

      return createJsonResponse({
        data: {
          broker_activity_transaction: {
            brokers_buy: [],
            brokers_sell: [],
          },
        },
      });
    });

    const result = await syncBroker({
      brokerCode: "yp",
      token: "token",
      from: "2026-03-18",
      to: "2026-03-18",
      forceRewrite: true,
      fetchImpl,
      repositories: {
        reference: { ensureStocks, upsertStocks, upsertBrokers },
        brokerFlow: {
          listExistingTradeDates,
          replaceBrokerWindow,
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(result).toMatchObject({
      ok: true,
      brokerCode: "YP",
      rowsInserted: 1,
    });
    expect(fetchImpl).toHaveBeenCalled();
    expect(listExistingTradeDates).not.toHaveBeenCalled();
  });
});
