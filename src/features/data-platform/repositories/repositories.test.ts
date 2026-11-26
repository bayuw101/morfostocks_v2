import { describe, expect, it, vi } from "vitest";

import { createDataPlatformWriteRepositories } from "@/features/data-platform/repositories";
import type {
  ClickHouseInsert,
  PostgresTransactionExecutor,
  SqlStatement,
} from "@/features/data-platform/repositories";

function createPostgresMockExecutor(
  execute: ReturnType<typeof vi.fn<(statement: SqlStatement) => Promise<void>>>,
) {
  const query = async <Row extends Record<string, unknown>>() => [] as Row[];

  return {
    execute,
    query,
    transaction: async <T>(run: (executor: PostgresTransactionExecutor) => Promise<T>) =>
      run({ execute, query }),
  };
}

describe("data platform write repositories", () => {
  it("builds an upsert statement for OHLC writes", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.ohlc.upsertMany([
      {
        stockSymbol: "bbca",
        date: "2026-03-20",
        open: 9100,
        high: 9200,
        low: 9000,
        close: 9150,
        volume: 1000,
        value: 2000000,
        frequency: 200,
        foreignBuy: 100,
        foreignSell: 80,
        netForeign: 20,
      },
    ]);

    expect(execute).toHaveBeenCalledTimes(1);
    const statement = execute.mock.calls.at(0)?.[0];
    expect(statement?.text).toContain('INSERT INTO "market"."daily_ohlc"');
    expect(statement?.text).toContain('ON CONFLICT ("stock_symbol", "trading_date", "frequency") DO UPDATE');
    expect(statement?.values[0]).toBe("BBCA");
  });

  it("ensures stock references idempotently before collectors write facts", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.reference.ensureStocks(["bbca", "BBCA", "  bbri "]);

    expect(execute).toHaveBeenCalledTimes(1);
    const statement = execute.mock.calls.at(0)?.[0];
    expect(statement?.text).toContain('INSERT INTO "app"."stocks"');
    expect(statement?.text).toContain('ON CONFLICT ("symbol") DO NOTHING');
    expect(statement?.values).toEqual([
      "BBCA",
      null,
      "IDX",
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      true,
      true,
      null,
      null,
      false,
      "{}",
      "[]",
      "[]",
      "[]",
      "stockbit",
      null,
      "{}",
      "BBRI",
      null,
      "IDX",
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      true,
      true,
      null,
      null,
      false,
      "{}",
      "[]",
      "[]",
      "[]",
      "stockbit",
      null,
      "{}",
    ]);
  });

  it("upserts enriched stock and broker references for collector master data", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.reference.upsertBrokers([
      {
        code: "xl",
        name: "Stockbit Sekuritas Digital",
        brokerGroup: "BROKER_GROUP_LOCAL",
        investorType: "INVESTOR_TYPE_UNSPECIFIED",
        topRank: 1,
      },
    ]);
    await repositories.reference.upsertStocks([
      {
        symbol: "bbca",
        name: "Bank Central Asia Tbk.",
        country: "ID",
        sector: "Keuangan",
        subSector: "Bank",
        status: "STATUS_ACTIVE",
        typeCompany: "Saham",
        listingBoard: "Papan Utama",
        isTradeable: true,
        stockbitCompanyId: "1000000001",
        iconUrl: "https://assets/BBCA.png",
        corpactionActive: true,
        corpaction: { active: true },
        notation: [{ notation_code: "K" }],
        indexes: ["LQ45"],
        catalogs: [{ company_type: "listing-board", catalog_name: "Papan Utama" }],
      },
    ]);

    expect(execute).toHaveBeenCalledTimes(3);
    expect(execute.mock.calls[0]?.[0].text).toContain('INSERT INTO "app"."brokers"');
    expect(execute.mock.calls[0]?.[0].text).toContain('ON CONFLICT ("code") DO UPDATE');
    expect(execute.mock.calls[1]?.[0].text).toContain('INSERT INTO "app"."stocks"');
    expect(execute.mock.calls[1]?.[0].text).toContain('corpaction_active');
    expect(execute.mock.calls[1]?.[0].text).toContain('is_tradeable');
    expect(execute.mock.calls[1]?.[0].text).toContain('indexes_json');
    expect(execute.mock.calls[2]?.[0].text).toContain("market.security_reference_history");
  });

  it("replaces flattened fundamental keystats rows as latest current state", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.fundamental.upsertKeyStatsCurrent({
      stockSymbol: "BBCA",
      snapshotDate: "2026-04-03",
      rawPayloadJson: "{\"data\":{}}",
      ratioSeries: [
        {
          stock_symbol: "BBCA",
          snapshot_date: "2026-04-03",
          ratio_group_name: "Valuation",
          item_name: "EPS",
          fiscal_year: 2025,
          fiscal_period: "Q1",
          value_kind: "QUARTER",
          value_text: "0.00426",
          value_numeric: 0.00426,
        },
      ],
      statsCurrent: {
        stock_symbol: "BBCA",
        snapshot_date: "2026-04-03",
        stats_json: "{\"market_cap\":\"1 B\"}",
        dividend_group_json: "{\"dividend_year_values\":[]}",
        financial_report_currency_json: "[\"IDR\"]",
      },
      dividendHistory: [
        {
          stock_symbol: "BBCA",
          snapshot_date: "2026-04-03",
          dividend_year: 2024,
          dividend_event_key: "2024|11 Jun 25|20 Jun 25|212.47",
          dividend_text: "212.47",
          dividend_numeric: 212.47,
        },
      ],
    });

    expect(execute).toHaveBeenCalledTimes(6);
    expect(execute.mock.calls[0]?.[0].text).toContain('"market"."fundamentals_current"');
    expect(execute.mock.calls[1]?.[0].text).toContain('DELETE FROM "market"."fundamental_ratio_series"');
    expect(execute.mock.calls[1]?.[0].values).toEqual(["BBCA"]);
    expect(execute.mock.calls[2]?.[0].text).toContain('INSERT INTO "market"."fundamental_ratio_series"');
    expect(execute.mock.calls[3]?.[0].text).toContain('"market"."fundamental_stats_current"');
    expect(execute.mock.calls[4]?.[0].text).toContain('DELETE FROM "market"."fundamental_dividend_history"');
    expect(execute.mock.calls[4]?.[0].values).toEqual(["BBCA"]);
    expect(execute.mock.calls[5]?.[0].text).toContain('INSERT INTO "market"."fundamental_dividend_history"');
  });

  it("sends normalized broker facts to ClickHouse raw tables", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.brokerFlow.insertDailyRows([
      {
        brokerCode: "yp",
        date: "2026-03-20",
        stockSymbol: "bbca",
        all: {
          buy: {
            value: 1000000,
            lot: 100,
            frequency: 4,
            avgPrice: 10000,
          },
        },
      },
    ]);

    expect(insert).toHaveBeenCalledWith({
      table: "analytics.broker_flow_daily",
      rows: [
        {
          trade_date: "2026-03-20",
          broker_code: "YP",
          stock_symbol: "BBCA",
          all_buy_value: BigInt(1000000),
          all_buy_lot: BigInt(100),
          all_buy_freq: 4,
          all_buy_avg_price: 10000,
          all_sell_value: BigInt(0),
          all_sell_lot: BigInt(0),
          all_sell_freq: 0,
          all_sell_avg_price: 0,
          foreign_buy_value: BigInt(0),
          foreign_buy_lot: BigInt(0),
          foreign_buy_freq: 0,
          foreign_buy_avg_price: 0,
          foreign_sell_value: BigInt(0),
          foreign_sell_lot: BigInt(0),
          foreign_sell_freq: 0,
          foreign_sell_avg_price: 0,
        },
      ],
    });
  });

  it("replaces a broker date window before inserting canonical broker flow rows", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.brokerFlow.replaceBrokerWindow({
      brokerCode: "yp",
      tradeDates: ["2026-03-18", "2026-03-17"],
      rows: [
        {
          brokerCode: "yp",
          date: "2026-03-17",
          stockSymbol: "bbca",
          all: {
            buy: {
              value: 1000,
              lot: 100,
              frequency: 10,
              avgPrice: 10,
            },
          },
        },
      ],
    });

    expect(command).toHaveBeenCalledTimes(1);
    expect(command.mock.calls[0]?.[0]).toContain("ALTER TABLE analytics.broker_flow_daily DELETE");
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("writes normalized bid offer snapshot, daily, tier, and zone rows", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.tradeFlow.insertMany([
      {
        stockSymbol: "bbca",
        date: "2026-03-20",
        tiers: {
          T1: {
            aggressive_buy: {
              frequency: 1,
              value: 100,
              lot: 10,
              details: [{ broker: "yp", frequency: 1, value: 100, lot: 10 }],
            },
            aggressive_sell: { frequency: 1, value: 90, lot: 9 },
            passive_buy: { frequency: 1, value: 80, lot: 8 },
            passive_sell: { frequency: 1, value: 70, lot: 7 },
            net_value: 20,
            net_lot: 2,
            net_direction: "BUY",
          },
        },
        zones: {
          bigplayer: {
            aggressive_buy_value: 100,
            aggressive_sell_value: 90,
            passive_buy_value: 80,
            passive_sell_value: 70,
            aggressive_buy_frequency: 1,
            aggressive_sell_frequency: 1,
            passive_buy_frequency: 1,
            passive_sell_frequency: 1,
            aggressive_buy_lot: 10,
            aggressive_sell_lot: 9,
            passive_buy_lot: 8,
            passive_sell_lot: 7,
            net_value: 20,
            net_lot: 2,
          },
          transition: {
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
          total_aggressive_buy_lot: 10,
          total_aggressive_buy_value: 100,
          total_aggressive_sell_lot: 9,
          total_aggressive_sell_value: 90,
          total_passive_buy_lot: 8,
          total_passive_buy_value: 80,
          total_passive_sell_lot: 7,
          total_passive_sell_value: 70,
          total_net_value: 20,
          total_net_lot: 2,
        },
        meta: {
          total_sequences: 4,
          total_buy_sequences: 1,
          total_sell_sequences: 1,
          generated_at: "2026-03-20T08:00:00.000Z",
        },
      },
    ]);

    expect(insert).toHaveBeenCalledTimes(5);
    expect(insert.mock.calls.at(0)?.[0]?.table).toBe("analytics.trade_flow_daily");
    expect(insert.mock.calls.at(1)?.[0]?.table).toBe("analytics.trade_flow_tier_daily");
    expect(insert.mock.calls.at(2)?.[0]?.table).toBe("analytics.trade_flow_zone_daily");
    expect(insert.mock.calls.at(3)?.[0]?.table).toBe("analytics.trade_flow_tier_broker_daily");
    expect(insert.mock.calls.at(4)?.[0]?.table).toBe("analytics.trade_flow_zone_broker_daily");
  });

  it("replaces a trade flow date window across raw and normalized tables before insert", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.tradeFlow.replaceSymbolWindow({
      stockSymbol: "bbca",
      tradeDates: ["2026-03-20", "2026-03-19"],
      payloads: [
        {
          stockSymbol: "bbca",
          date: "2026-03-20",
          tiers: {
            T1: {
              aggressive_buy: { frequency: 1, value: 100, lot: 10 },
              aggressive_sell: { frequency: 0, value: 0, lot: 0 },
              passive_buy: { frequency: 0, value: 0, lot: 0 },
              passive_sell: { frequency: 1, value: 100, lot: 10 },
              net_value: 0,
              net_lot: 0,
              net_direction: "NEUTRAL",
            },
          },
          summary: {
            total_aggressive_buy_lot: 10,
            total_aggressive_buy_value: 100,
            total_aggressive_sell_lot: 0,
            total_aggressive_sell_value: 0,
            total_passive_buy_lot: 0,
            total_passive_buy_value: 0,
            total_passive_sell_lot: 10,
            total_passive_sell_value: 100,
          },
        },
      ],
    });

    expect(command).toHaveBeenCalledTimes(10);
    expect(command.mock.calls[0]?.[0]).toContain("ALTER TABLE analytics.trade_flow_daily DELETE");
    expect(command.mock.calls[1]?.[0]).toContain("ALTER TABLE analytics.trade_flow_tier_daily DELETE");
    expect(command.mock.calls[2]?.[0]).toContain("ALTER TABLE analytics.trade_flow_zone_daily DELETE");
    expect(command.mock.calls[3]?.[0]).toContain("ALTER TABLE analytics.trade_flow_tier_broker_daily DELETE");
    expect(command.mock.calls[4]?.[0]).toContain("ALTER TABLE analytics.trade_flow_zone_broker_daily DELETE");
    expect(command.mock.calls[5]?.[0]).toContain("ALTER TABLE analytics.trade_flow_session_daily DELETE");
    expect(command.mock.calls[6]?.[0]).toContain("ALTER TABLE analytics.trade_flow_session_tier_daily DELETE");
    expect(command.mock.calls[7]?.[0]).toContain("ALTER TABLE analytics.trade_flow_session_zone_daily DELETE");
    expect(command.mock.calls[8]?.[0]).toContain("ALTER TABLE analytics.trade_flow_session_tier_broker_daily DELETE");
    expect(command.mock.calls[9]?.[0]).toContain("ALTER TABLE analytics.trade_flow_session_zone_broker_daily DELETE");
    expect(insert).toHaveBeenCalled();
  });

  it("writes session-scoped trade flow rows when collector provides core, closing, and full-day variants", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.tradeFlow.insertMany([
      {
        stockSymbol: "bbca",
        date: "2026-03-20",
        tiers: {
          T1: {
            aggressive_buy: {
              frequency: 1,
              value: 100,
              lot: 10,
              details: [{ broker: "YP", frequency: 1, value: 100, lot: 10 }],
            },
            aggressive_sell: { frequency: 0, value: 0, lot: 0 },
            passive_buy: { frequency: 0, value: 0, lot: 0 },
            passive_sell: { frequency: 1, value: 100, lot: 10 },
            net_value: 0,
            net_lot: 0,
            net_direction: "NEUTRAL",
          },
        },
        summary: {
          total_aggressive_buy_lot: 10,
          total_aggressive_buy_value: 100,
          total_aggressive_sell_lot: 0,
          total_aggressive_sell_value: 0,
          total_passive_buy_lot: 0,
          total_passive_buy_value: 0,
          total_passive_sell_lot: 10,
          total_passive_sell_value: 100,
          total_net_value: 0,
          total_net_lot: 0,
        },
        sessionScopes: {
          core: {
            tiers: {
              T1: {
                aggressive_buy: {
                  frequency: 1,
                  value: 100,
                  lot: 10,
                  details: [{ broker: "YP", frequency: 1, value: 100, lot: 10 }],
                },
                aggressive_sell: { frequency: 0, value: 0, lot: 0 },
                passive_buy: { frequency: 0, value: 0, lot: 0 },
                passive_sell: { frequency: 1, value: 100, lot: 10 },
                net_value: 0,
                net_lot: 0,
                net_direction: "NEUTRAL",
              },
            },
            summary: {
              total_aggressive_buy_lot: 10,
              total_aggressive_buy_value: 100,
              total_aggressive_sell_lot: 0,
              total_aggressive_sell_value: 0,
              total_passive_buy_lot: 0,
              total_passive_buy_value: 0,
              total_passive_sell_lot: 10,
              total_passive_sell_value: 100,
              total_net_value: 0,
              total_net_lot: 0,
            },
          },
          closing: {
            tiers: {},
            summary: {
              total_aggressive_buy_lot: 0,
              total_aggressive_buy_value: 0,
              total_aggressive_sell_lot: 20,
              total_aggressive_sell_value: 200,
              total_passive_buy_lot: 20,
              total_passive_buy_value: 200,
              total_passive_sell_lot: 0,
              total_passive_sell_value: 0,
              total_net_value: 0,
              total_net_lot: 0,
            },
          },
          full_day: {
            tiers: {
              T1: {
                aggressive_buy: {
                  frequency: 1,
                  value: 100,
                  lot: 10,
                  details: [{ broker: "YP", frequency: 1, value: 100, lot: 10 }],
                },
                aggressive_sell: { frequency: 1, value: 200, lot: 20 },
                passive_buy: { frequency: 1, value: 200, lot: 20 },
                passive_sell: { frequency: 1, value: 100, lot: 10 },
                net_value: 0,
                net_lot: 0,
                net_direction: "NEUTRAL",
              },
            },
            summary: {
              total_aggressive_buy_lot: 10,
              total_aggressive_buy_value: 100,
              total_aggressive_sell_lot: 20,
              total_aggressive_sell_value: 200,
              total_passive_buy_lot: 20,
              total_passive_buy_value: 200,
              total_passive_sell_lot: 10,
              total_passive_sell_value: 100,
              total_net_value: 0,
              total_net_lot: 0,
            },
          },
        },
      },
    ]);

    const insertedTables = insert.mock.calls.map((call) => call[0].table);
    expect(insertedTables).toEqual(
      expect.arrayContaining([
        "analytics.trade_flow_session_daily",
        "analytics.trade_flow_session_tier_daily",
        "analytics.trade_flow_session_zone_daily",
        "analytics.trade_flow_session_tier_broker_daily",
        "analytics.trade_flow_session_zone_broker_daily",
      ]),
    );

    const sessionDailyCall = insert.mock.calls.find(
      (call) => call[0].table === "analytics.trade_flow_session_daily",
    );
    expect(sessionDailyCall?.[0].rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ session_scope: "core" }),
        expect.objectContaining({ session_scope: "closing" }),
        expect.objectContaining({ session_scope: "full_day" }),
      ]),
    );
  });

  it("queries normalized trade flow analytics without falling back to raw json", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const queryCalls: string[] = [];
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      queryCalls.push(queryText);

      return [
        {
          trade_date: "2026-03-20",
          stock_symbol: "BBCA",
          zone: "bigplayer",
          aggressive_buy_lot: "10",
          aggressive_buy_value: "100",
          aggressive_sell_lot: "9",
          aggressive_sell_value: "90",
          passive_buy_lot: "8",
          passive_buy_value: "80",
          passive_sell_lot: "7",
          passive_sell_value: "70",
          net_value: "20",
          net_lot: "2",
        },
      ] as unknown as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    const rows = await repositories.tradeFlowRead.getZoneBreakdown({
      symbol: "bbca",
      tradeDate: "2026-03-20",
    });

    expect(queryCalls).toHaveLength(1);
    expect(queryCalls[0]).toContain("FROM analytics.trade_flow_zone_daily");
    expect(queryCalls[0]).toContain("stock_symbol = 'BBCA'");
    expect(rows[0]?.zone).toBe("bigplayer");
    expect(rows[0]?.net_value).toBe("20");
  });

  it("builds trade flow daily queries without shadowing trade_date aliases", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const queryCalls: string[] = [];
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      queryCalls.push(queryText);
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.tradeFlowRead.getDailySeries({
      symbol: "bbca",
      from: "2026-03-01",
      to: "2026-03-20",
      limit: 40,
    });

    expect(queryCalls).toHaveLength(1);
    expect(queryCalls[0]).toContain("SELECT\n          trade_date,");
    expect(queryCalls[0]).not.toContain("toString(trade_date) AS trade_date");
    expect(queryCalls[0]).toContain("trade_date >= toDate('2026-03-01')");
    expect(queryCalls[0]).toContain("trade_date <= toDate('2026-03-20')");
  });

  it("replaces latest ownership state and upserts ownership changes in Postgres", async () => {
    const execute = vi.fn<(statement: SqlStatement) => Promise<void>>().mockResolvedValue(undefined);
    const command = vi.fn<(query: string) => Promise<void>>().mockResolvedValue(undefined);
    const query = async <Row extends Record<string, unknown>>(queryText: string) => {
      void queryText;
      return [] as Row[];
    };
    const insert = vi
      .fn<(payload: ClickHouseInsert<Record<string, unknown>>) => Promise<void>>()
      .mockResolvedValue(undefined);

    const repositories = createDataPlatformWriteRepositories({
      postgres: createPostgresMockExecutor(execute),
      clickhouse: { command, insert, query },
    });

    await repositories.ownership.replaceCurrentSnapshot({
      snapshotDate: "2026-03-31",
      previousSnapshotDate: "2026-02-27",
      sourceFileName: "3.pdf",
      sourceFileChecksum: "checksum-3",
      uploadMode: "advanced_snapshot",
      parsedCount: 1,
      currentCount: 1,
      changeSummary: {
        added: 0,
        removed: 0,
        increase: 1,
        decrease: 0,
      },
      currentRows: [
        {
          snapshotDate: "2026-03-31",
          stockSymbol: "AADI",
          issuerName: "ADARO ANDALAN INDONESIA Tbk",
          investorName: "PERSADA CAPITAL INVESTAMA",
          investorType: "CP",
          localForeignCode: "D",
          nationality: "",
          domicile: "INDONESIA",
          holdingsScripless: BigInt("220609170"),
          holdingsScrip: BigInt(0),
          totalHoldingShares: BigInt("220609170"),
          percentage: 2.83,
        },
      ],
      changes: [
        {
          snapshotDate: "2026-03-31",
          stockSymbol: "AADI",
          issuerName: "ADARO ANDALAN INDONESIA Tbk",
          investorName: "PERSADA CAPITAL INVESTAMA",
          investorType: "CP",
          localForeignCode: "D",
          nationality: "",
          domicile: "INDONESIA",
          changeType: "increase",
          previousHoldingsScripless: BigInt("119887170"),
          newHoldingsScripless: BigInt("220609170"),
          changeHoldingsScripless: BigInt("100722000"),
          previousHoldingsScrip: BigInt(0),
          newHoldingsScrip: BigInt(0),
          changeHoldingsScrip: BigInt(0),
          previousTotalHoldingShares: BigInt("119887170"),
          newTotalHoldingShares: BigInt("220609170"),
          changeTotalHoldingShares: BigInt("100722000"),
          previousPercentage: 1.54,
          newPercentage: 2.83,
          changePercentage: 1.29,
          sourceFileName: "3.pdf",
          sourceFileChecksum: "checksum-3",
        },
      ],
    });

    expect(execute).toHaveBeenCalledTimes(4);
    expect(execute.mock.calls[0]?.[0].text).toContain('"market"."ownership_changes"');
    expect(execute.mock.calls[1]?.[0].text).toContain('DELETE FROM "market"."ownership_current"');
    expect(execute.mock.calls[2]?.[0].text).toContain('"market"."ownership_current"');
    expect(execute.mock.calls[3]?.[0].text).toContain('"market"."ownership_uploads"');
  });
});
