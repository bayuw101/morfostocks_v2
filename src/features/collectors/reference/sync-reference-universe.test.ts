import { describe, expect, it, vi } from "vitest";

import {
  extractStockUniverseFromActivities,
  syncReferenceUniverse,
} from "@/features/collectors/reference/sync-reference-universe";

describe("extractStockUniverseFromActivities", () => {
  it("deduplicates stocks and keeps only 4-letter emitents", () => {
    const stocks = extractStockUniverseFromActivities(
      [
        {
          data: {
            broker_activity_transaction: {
              brokers_buy: [
                {
                  stock_code: "BBCA",
                  broker_code: "AK",
                  date: "2026-04-02",
                  value: 100,
                  lot: 10,
                  avg_price: 10,
                  freq: 1,
                  company_detail: {
                    icon_url: "https://assets/BBCA.png",
                    corpaction: { active: true },
                    notation: [{ notation_code: "X" }],
                  },
                },
                {
                  stock_code: "BBCA",
                  broker_code: "AK",
                },
                {
                  stock_code: "BBRI-W",
                  broker_code: "AK",
                },
              ],
              brokers_sell: [
                {
                  stock_code: "TLKM",
                  broker_code: "AK",
                },
                {
                  stock_code: "GOTO",
                  broker_code: "AK",
                },
              ],
            },
          },
        },
      ],
      new Date("2026-04-03T00:00:00.000Z"),
    );

    expect(stocks.map((stock) => stock.symbol)).toEqual(["BBCA", "GOTO", "TLKM"]);
    expect(stocks[0]).toMatchObject({
      symbol: "BBCA",
      iconUrl: "https://assets/BBCA.png",
      corpactionActive: true,
    });
  });
});

describe("syncReferenceUniverse", () => {
  it("supports top broker payloads wrapped in data.list", async () => {
    const upsertBrokers = vi.fn().mockResolvedValue(undefined);
    const upsertStocks = vi.fn().mockResolvedValue(undefined);
    const upsertCorporateActions = vi.fn().mockResolvedValue(undefined);

    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "ok",
            data: {
              date: { from: "2026-04-02", to: "2026-04-02", idx: "2026-04-02" },
              list: [
                {
                  code: "XL",
                  name: "Stockbit Sekuritas Digital",
                  investor_type: "INVESTOR_TYPE_UNSPECIFIED",
                  total_value: "1000",
                  total_frequency: "10",
                  group: "BROKER_GROUP_LOCAL",
                },
                {
                  code: "YP",
                  name: "Mirae Asset Sekuritas Indonesia",
                  investor_type: "INVESTOR_TYPE_UNSPECIFIED",
                  total_value: "900",
                  total_frequency: "8",
                  group: "BROKER_GROUP_FOREIGN",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              broker_activity_transaction: {
                brokers_buy: [
                  {
                    stock_code: "BBCA",
                    broker_code: "XL",
                    company_detail: {
                      icon_url: "https://assets/BBCA.png",
                      corpaction: { active: false },
                      notation: [],
                    },
                  },
                ],
                brokers_sell: [
                  {
                    stock_code: "BBRI-W",
                    broker_code: "XL",
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              broker_activity_transaction: {
                brokers_buy: [],
                brokers_sell: [],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    fetchImpl.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            id: "1000000001",
            name: "Bank Central Asia Tbk.",
            exchange: "IDX",
            country: "ID",
            sector: "Keuangan",
            sub_sector: "Bank",
            status: "STATUS_ACTIVE",
            type_company: "Saham",
            tradeable: 1,
            indexes: ["LQ45", "IHSG"],
            indexes_data: [
              {
                company_symbol: "LQ45",
                company_type: "indeks",
              },
            ],
            catalogs: [
              {
                company_symbol: "Papan Utama",
                catalog_name: "Papan Utama",
                company_type: "listing-board",
              },
            ],
            icon_url: "https://assets/BBCA-full.png",
            corp_action: {
              active: true,
              text: "Ada corporate action",
            },
            notation: [{ notation_code: "K" }],
            symbol_2: "BBCA",
            symbol_3: "BBCA",
            day_trade_multiplier: "4",
            day_trade_info: {
              is_show_multiplier: true,
            },
            trading_limit_info: {
              is_trading_limit: true,
            },
            margin_info: {
              is_margin_trading: false,
            },
            created: "2024-01-01T08:00:00+07:00",
            updated: "2026-04-02T08:00:01+07:00",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await syncReferenceUniverse({
      token: "token",
      from: "2026-04-02",
      to: "2026-04-02",
      brokerLimit: 1,
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertBrokers,
          upsertStocks,
          upsertCorporateActions,
        },
      },
    });

    expect(result).toMatchObject({
      ok: true,
      brokerCount: 2,
      activityBrokerCount: 1,
      stockCount: 1,
      stockInfoEnrichedCount: 1,
      stockInfoFailedCount: 0,
      brokerCodes: ["XL", "YP"],
      activityBrokerCodes: ["XL"],
      symbols: ["BBCA"],
    });
    expect(upsertBrokers).toHaveBeenCalledWith([
      expect.objectContaining({
        code: "XL",
        name: "Stockbit Sekuritas Digital",
        brokerGroup: "BROKER_GROUP_LOCAL",
      }),
      expect.objectContaining({
        code: "YP",
        name: "Mirae Asset Sekuritas Indonesia",
        brokerGroup: "BROKER_GROUP_FOREIGN",
      }),
    ]);
    expect(upsertStocks).toHaveBeenCalledWith([
      expect.objectContaining({
        symbol: "BBCA",
        name: "Bank Central Asia Tbk.",
        country: "ID",
        sector: "Keuangan",
        subSector: "Bank",
        listingBoard: "Papan Utama",
        stockbitCompanyId: "1000000001",
        indexes: ["LQ45", "IHSG"],
        iconUrl: "https://assets/BBCA-full.png",
        corpactionActive: true,
      }),
    ]);
  });

  it("falls back to broker-activity stock rows when emitten info fetch fails", async () => {
    vi.useFakeTimers();
    try {
      const upsertBrokers = vi.fn().mockResolvedValue(undefined);
      const upsertStocks = vi.fn().mockResolvedValue(undefined);
      const upsertCorporateActions = vi.fn().mockResolvedValue(undefined);

      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: [
                {
                  code: "XL",
                  name: "Stockbit Sekuritas Digital",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: {
                broker_activity_transaction: {
                  brokers_buy: [
                    {
                      stock_code: "BBCA",
                      broker_code: "XL",
                      company_detail: {
                        icon_url: "https://assets/BBCA.png",
                        corpaction: { active: false },
                        notation: [],
                      },
                    },
                  ],
                  brokers_sell: [],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: {
                broker_activity_transaction: {
                  brokers_buy: [],
                  brokers_sell: [],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValue(new Response("server error", { status: 500 }));

      const resultPromise = syncReferenceUniverse({
        token: "token",
        from: "2026-04-02",
        to: "2026-04-02",
        brokerLimit: 1,
        fetchImpl,
        repositories: {
          reference: {
            ensureStocks: vi.fn(),
            upsertBrokers,
            upsertStocks,
            upsertCorporateActions,
          },
        },
      });
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result).toMatchObject({
        ok: true,
        stockCount: 1,
        stockInfoEnrichedCount: 0,
        stockInfoFailedCount: 1,
        stockInfoFailedSymbols: ["BBCA"],
      });
      expect(upsertStocks).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: "BBCA",
          iconUrl: "https://assets/BBCA.png",
          corpactionActive: false,
        }),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
