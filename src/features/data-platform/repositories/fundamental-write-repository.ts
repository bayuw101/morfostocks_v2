import { buildBulkInsertStatement } from "@/features/data-platform/repositories/sql";
import type { PostgresCommandExecutor } from "@/features/data-platform/repositories/types";

export type FundamentalRatioSeriesInput = {
  stock_symbol: string;
  snapshot_date: string;
  ratio_group_name: string;
  ratio_group_type?: string | null;
  item_name: string;
  fiscal_year: number;
  fiscal_period: string;
  value_kind: string;
  value_text?: string | null;
  value_numeric?: number | null;
  value_unit?: string | null;
  is_new_update?: boolean;
  most_recent_quarter?: string | null;
  most_recent_quarter_date?: string | null;
  metadata?: string;
  source?: string;
};

export type FundamentalStatsCurrentInput = {
  stock_symbol: string;
  snapshot_date: string;
  stats_json: string;
  dividend_group_json: string;
  financial_report_currency_json: string;
  source?: string;
};

export type FundamentalDividendHistoryInput = {
  stock_symbol: string;
  snapshot_date: string;
  dividend_year: number;
  dividend_event_key: string;
  dividend_text?: string | null;
  dividend_numeric?: number | null;
  ex_date_text?: string | null;
  payment_date_text?: string | null;
  source?: string;
};

export type FundamentalCurrentState = {
  snapshot_date: string | null;
  payload: unknown;
  ratio_series_count: number;
  dividend_history_count: number;
  stats_current_count: number;
};

export interface FundamentalWriteRepository {
  getCurrentKeyStatsState(stockSymbol: string): Promise<FundamentalCurrentState | null>;
  upsertKeyStatsCurrent(params: {
    stockSymbol: string;
    snapshotDate: string;
    rawPayloadJson: string;
    source?: string;
    ratioSeries: FundamentalRatioSeriesInput[];
    statsCurrent: FundamentalStatsCurrentInput;
    dividendHistory: FundamentalDividendHistoryInput[];
  }): Promise<void>;
}

export function createFundamentalWriteRepository(
  executor: PostgresCommandExecutor,
): FundamentalWriteRepository {
  return {
    async getCurrentKeyStatsState(stockSymbol) {
      const normalizedSymbol = stockSymbol.trim().toUpperCase();
      const rows = await executor.query<FundamentalCurrentState>({
        text: `
          SELECT
            current_row."snapshot_date"::text AS "snapshot_date",
            current_row."payload" AS "payload",
            (
              SELECT COUNT(*)::int
              FROM "market"."fundamental_ratio_series" ratio_row
              WHERE ratio_row."stock_symbol" = current_row."stock_symbol"
                AND ratio_row."snapshot_date" = current_row."snapshot_date"
            ) AS "ratio_series_count",
            (
              SELECT COUNT(*)::int
              FROM "market"."fundamental_dividend_history" dividend_row
              WHERE dividend_row."stock_symbol" = current_row."stock_symbol"
                AND dividend_row."snapshot_date" = current_row."snapshot_date"
            ) AS "dividend_history_count",
            (
              SELECT COUNT(*)::int
              FROM "market"."fundamental_stats_current" stats_row
              WHERE stats_row."stock_symbol" = current_row."stock_symbol"
                AND stats_row."snapshot_date" = current_row."snapshot_date"
            ) AS "stats_current_count"
          FROM "market"."fundamentals_current" current_row
          WHERE current_row."stock_symbol" = $1
          LIMIT 1
        `,
        values: [normalizedSymbol],
      });

      return rows[0] ?? null;
    },

    async upsertKeyStatsCurrent({
      stockSymbol,
      snapshotDate,
      rawPayloadJson,
      source = "stockbit",
      ratioSeries,
      statsCurrent,
      dividendHistory,
    }) {
      const normalizedSymbol = stockSymbol.trim().toUpperCase();
      const normalizedDate = snapshotDate.trim().slice(0, 10);

      await executor.transaction(async (tx) => {
        await tx.execute({
          text: `
            INSERT INTO "market"."fundamentals_current" (
              "stock_symbol",
              "payload",
              "source",
              "snapshot_date"
            )
            VALUES ($1, $2, $3, $4::date)
            ON CONFLICT ("stock_symbol")
            DO UPDATE SET
              "payload" = EXCLUDED."payload",
              "source" = EXCLUDED."source",
              "snapshot_date" = EXCLUDED."snapshot_date",
              "updated_at" = NOW()
          `,
          values: [normalizedSymbol, rawPayloadJson, source, normalizedDate],
        });

        await tx.execute({
          text: `
            DELETE FROM "market"."fundamental_ratio_series"
            WHERE "stock_symbol" = $1
          `,
          values: [normalizedSymbol],
        });

        if (ratioSeries.length > 0) {
          await tx.execute(
            buildBulkInsertStatement(
              "market.fundamental_ratio_series",
              [
                "stock_symbol",
                "snapshot_date",
                "ratio_group_name",
                "ratio_group_type",
                "item_name",
                "fiscal_year",
                "fiscal_period",
                "value_kind",
                "value_text",
                "value_numeric",
                "value_unit",
                "is_new_update",
                "most_recent_quarter",
                "most_recent_quarter_date",
                "metadata",
                "source",
              ],
              ratioSeries.map((row) => ({
                ...row,
                stock_symbol: normalizedSymbol,
                snapshot_date: normalizedDate,
                metadata: row.metadata ?? "{}",
                source: row.source ?? source,
              })),
            ),
          );
        }

        await tx.execute({
          text: `
            INSERT INTO "market"."fundamental_stats_current" (
              "stock_symbol",
              "snapshot_date",
              "stats_json",
              "dividend_group_json",
              "financial_report_currency_json",
              "source"
            )
            VALUES ($1, $2::date, $3, $4, $5, $6)
            ON CONFLICT ("stock_symbol")
            DO UPDATE SET
              "snapshot_date" = EXCLUDED."snapshot_date",
              "stats_json" = EXCLUDED."stats_json",
              "dividend_group_json" = EXCLUDED."dividend_group_json",
              "financial_report_currency_json" = EXCLUDED."financial_report_currency_json",
              "source" = EXCLUDED."source",
              "updated_at" = NOW()
          `,
          values: [
            normalizedSymbol,
            normalizedDate,
            statsCurrent.stats_json,
            statsCurrent.dividend_group_json,
            statsCurrent.financial_report_currency_json,
            statsCurrent.source ?? source,
          ],
        });

        await tx.execute({
          text: `
            DELETE FROM "market"."fundamental_dividend_history"
            WHERE "stock_symbol" = $1
          `,
          values: [normalizedSymbol],
        });

        if (dividendHistory.length > 0) {
          await tx.execute(
            buildBulkInsertStatement(
              "market.fundamental_dividend_history",
              [
                "stock_symbol",
                "snapshot_date",
                "dividend_year",
                "dividend_event_key",
                "dividend_text",
                "dividend_numeric",
                "ex_date_text",
                "payment_date_text",
                "source",
              ],
              dividendHistory.map((row) => ({
                ...row,
                stock_symbol: normalizedSymbol,
                snapshot_date: normalizedDate,
                source: row.source ?? source,
              })),
            ),
          );
        }
      });
    },
  };
}
