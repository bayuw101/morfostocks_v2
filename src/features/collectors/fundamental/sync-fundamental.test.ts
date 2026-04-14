import { describe, expect, it, vi } from "vitest";

import {
  mapKeyStatsPayloadToSeries,
  syncFundamentals,
  type SyncFundamentalsProgressEvent,
} from "@/features/collectors/fundamental/sync-fundamental";

describe("mapKeyStatsPayloadToSeries", () => {
  it("flattens ratio groups, yearly period values, and dividend history", () => {
    const mapped = mapKeyStatsPayloadToSeries({
      symbol: "BBCA",
      snapshotDate: "2026-04-03",
      payload: {
        data: {
          ratio_group: [
            {
              ratio_name: "Valuation",
              ratio_group_type: "RATIO_GROUP_TYPE_VALUE",
              fitems: [
                {
                  fitem_name: "EPS",
                  most_recent_quarter: {
                    quarter: "Q3",
                    date: "30 Sep 2025",
                  },
                  financial_year_values: [
                    {
                      year: "2025",
                      period_values: [
                        {
                          period: "Q1",
                          quarter_value: "0.00426",
                          year: "2025",
                          is_new_update: false,
                        },
                      ],
                      annualised_value: "0.01625",
                      ttm_value: "0.01625",
                      dividend: "-",
                      payout_ratio: "72.00%",
                      dividend_yield: "5.76%",
                    },
                  ],
                },
              ],
            },
          ],
          stats: {
            current_share_outstanding: "99.06 B",
          },
          dividend_group: {
          dividend_year_values: [
              {
                period: 2024,
                dividend: "212.47",
                ex_date: "11 Jun 25",
                payment_date: "20 Jun 25",
              },
              {
                period: 2024,
                dividend: "50.00",
                ex_date: "15 Dec 25",
                payment_date: "20 Dec 25",
              },
            ],
          },
          financial_report_currency: ["IDR"],
        },
      },
    });

    expect(mapped.ratioSeries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ratio_group_name: "Valuation",
          item_name: "EPS",
          fiscal_year: 2025,
          fiscal_period: "Q1",
          value_kind: "QUARTER",
          value_text: "0.00426",
          value_numeric: 0.00426,
        }),
        expect.objectContaining({
          value_kind: "ANNUALISED",
          value_text: "0.01625",
          value_numeric: 0.01625,
        }),
        expect.objectContaining({
          value_kind: "PAYOUT_RATIO",
          value_text: "72.00%",
          value_numeric: 72,
          value_unit: "%",
        }),
      ]),
    );
    expect(mapped.statsCurrent).toMatchObject({
      stock_symbol: "BBCA",
      snapshot_date: "2026-04-03",
    });
    expect(mapped.dividendHistory).toEqual([
      expect.objectContaining({
        stock_symbol: "BBCA",
        dividend_year: 2024,
        dividend_event_key: "2024|11 Jun 25|20 Jun 25|212.47",
        dividend_text: "212.47",
        dividend_numeric: 212.47,
      }),
      expect.objectContaining({
        stock_symbol: "BBCA",
        dividend_year: 2024,
        dividend_event_key: "2024|15 Dec 25|20 Dec 25|50.00",
        dividend_text: "50.00",
        dividend_numeric: 50,
      }),
    ]);
  });

  it("supports Stockbit payloads that expose financial_year_parent instead of ratio_group", () => {
    const mapped = mapKeyStatsPayloadToSeries({
      symbol: "AADI",
      snapshotDate: "2026-04-03",
      payload: {
        data: {
          financial_year_parent: {
            financial_year_groups: [
              {
                fitem_name: "Net Income",
                most_recent_quarter: {
                  quarter: "Q4",
                  date: "31 Dec 2025",
                },
                financial_year_values: [
                  {
                    year: "2025",
                    period_values: [
                      {
                        period: "Q1",
                        quarter_value: "3,206 B",
                        year: "2025",
                        is_new_update: false,
                      },
                    ],
                    annualised_value: "12,526 B",
                    ttm_value: "12,526 B",
                    dividend: "538.08",
                    payout_ratio: "33.45%",
                    dividend_yield: "4.96%",
                  },
                ],
              },
            ],
          },
          stats: {
            market_cap: "84,488 B",
          },
          dividend_group: {
            dividend_year_values: [
              {
                period: 2025,
                dividend: "538.08",
                ex_date: "18 Nov 25",
                payment_date: "27 Nov 25",
              },
            ],
          },
          financial_report_currency: ["IDR"],
        },
      },
    });

    expect(mapped.ratioSeries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ratio_group_name: "Financial Year",
          ratio_group_type: "FINANCIAL_YEAR_PARENT",
          item_name: "Net Income",
          fiscal_year: 2025,
          fiscal_period: "Q1",
          value_kind: "QUARTER",
          value_text: "3,206 B",
          value_numeric: 3206000000000,
        }),
        expect.objectContaining({
          item_name: "Net Income",
          value_kind: "ANNUALISED",
          value_text: "12,526 B",
          value_numeric: 12526000000000,
        }),
        expect.objectContaining({
          item_name: "Net Income",
          value_kind: "DIVIDEND_YIELD",
          value_text: "4.96%",
          value_numeric: 4.96,
          value_unit: "%",
        }),
      ]),
    );
    expect(mapped.dividendHistory).toEqual([
      expect.objectContaining({
        stock_symbol: "AADI",
        dividend_year: 2025,
        dividend_event_key: "2025|18 Nov 25|27 Nov 25|538.08",
      }),
    ]);
  });
});

describe("syncFundamentals", () => {
  it("emits streaming progress events while syncing selected symbols", async () => {
    const events: SyncFundamentalsProgressEvent[] = [];
    const ensureStocks = vi.fn(async () => undefined);
    const upsertKeyStatsCurrent = vi.fn(async () => undefined);
    const getCurrentKeyStatsState = vi.fn(async () => null);
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            ratio_group: [],
            stats: {},
            dividend_group: { dividend_year_values: [] },
            financial_report_currency: ["IDR"],
          },
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        },
      ),
    );

    const result = await syncFundamentals({
      symbols: ["BBCA", "BBRI"],
      token: "valid-token",
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks,
        },
        fundamental: {
          getCurrentKeyStatsState,
          upsertKeyStatsCurrent,
        },
      } as never,
      onProgress(event) {
        events.push(event);
      },
    });

    expect(result).toMatchObject({
      ok: true,
      successCount: 2,
      errorCount: 0,
    });
    expect(events[0]).toMatchObject({
      type: "batch_start",
      total: 2,
    });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "symbol_start", symbol: "BBCA", current: 1, total: 2 }),
        expect.objectContaining({ type: "symbol_done", symbol: "BBCA", current: 1, total: 2 }),
        expect.objectContaining({ type: "symbol_start", symbol: "BBRI", current: 2, total: 2 }),
        expect.objectContaining({ type: "symbol_done", symbol: "BBRI", current: 2, total: 2 }),
        expect.objectContaining({ type: "done", total: 2, completed: 2, successCount: 2, errorCount: 0 }),
      ]),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(ensureStocks).toHaveBeenCalledTimes(2);
    expect(upsertKeyStatsCurrent).toHaveBeenCalledTimes(2);
  });

  it("skips writes when payload is unchanged and current normalized data already exists", async () => {
    const ensureStocks = vi.fn(async () => undefined);
    const upsertKeyStatsCurrent = vi.fn(async () => undefined);
    const currentPayload = {
      data: {
        financial_year_parent: {
          financial_year_groups: [
            {
              fitem_name: "Net Income",
              most_recent_quarter: {
                quarter: "Q4",
                date: "31 Dec 2025",
              },
              financial_year_values: [
                {
                  year: "2025",
                  period_values: [
                    {
                      period: "Q1",
                      quarter_value: "3,206 B",
                      year: "2025",
                      is_new_update: false,
                    },
                  ],
                  annualised_value: "12,526 B",
                  ttm_value: "12,526 B",
                  dividend: "538.08",
                  payout_ratio: "33.45%",
                  dividend_yield: "4.96%",
                },
              ],
            },
          ],
        },
        stats: {
          market_cap: "84,488 B",
        },
        dividend_group: {
          dividend_year_values: [
            {
              period: 2025,
              dividend: "538.08",
              ex_date: "18 Nov 25",
              payment_date: "27 Nov 25",
            },
          ],
        },
        financial_report_currency: ["IDR"],
      },
    };
    const getCurrentKeyStatsState = vi.fn(async () => ({
      snapshot_date: "2026-04-03",
      payload: currentPayload,
      ratio_series_count: 12,
      dividend_history_count: 1,
      stats_current_count: 1,
    }));
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify(currentPayload), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    const result = await syncFundamentals({
      symbols: ["AADI"],
      token: "valid-token",
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks,
        },
        fundamental: {
          getCurrentKeyStatsState,
          upsertKeyStatsCurrent,
        },
      } as never,
    });

    expect(result).toMatchObject({
      ok: true,
      successCount: 0,
      skippedCount: 1,
      errorCount: 0,
      results: [{ symbol: "AADI", ok: true, skipped: true }],
    });
    expect(ensureStocks).not.toHaveBeenCalled();
    expect(upsertKeyStatsCurrent).not.toHaveBeenCalled();
  });

  it("rejects malformed payloads that would wipe current normalized sections", async () => {
    const ensureStocks = vi.fn(async () => undefined);
    const upsertKeyStatsCurrent = vi.fn(async () => undefined);
    const getCurrentKeyStatsState = vi.fn(async () => ({
      snapshot_date: "2026-04-03",
      payload: {
        data: {
          stats: {
            market_cap: "84,488 B",
          },
          dividend_group: {
            dividend_year_values: [
              {
                period: 2025,
                dividend: "538.08",
              },
            ],
          },
        },
      },
      ratio_series_count: 12,
      dividend_history_count: 1,
      stats_current_count: 1,
    }));
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            financial_report_currency: ["IDR"],
          },
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        },
      ),
    );

    const result = await syncFundamentals({
      symbols: ["AADI"],
      token: "valid-token",
      fetchImpl,
      repositories: {
        reference: {
          ensureStocks,
        },
        fundamental: {
          getCurrentKeyStatsState,
          upsertKeyStatsCurrent,
        },
      } as never,
    });

    expect(result).toMatchObject({
      ok: false,
      successCount: 0,
      errorCount: 1,
      results: [
        {
          symbol: "AADI",
          ok: false,
          error: "Malformed KeyStats payload: ratio data unexpectedly empty.",
        },
      ],
    });
    expect(ensureStocks).not.toHaveBeenCalled();
    expect(upsertKeyStatsCurrent).not.toHaveBeenCalled();
  });
});
