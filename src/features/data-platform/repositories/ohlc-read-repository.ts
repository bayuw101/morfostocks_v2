import type { PostgresCommandExecutor } from "@/features/data-platform/repositories/types";

export interface OhlcReadRepository {
  listExistingTradingDates(symbol: string): Promise<string[]>;
  getTradingFrequencies(params: {
    symbol: string;
    from?: string;
    to?: string;
  }): Promise<Array<{ trading_date: string; frequency: number }>>;
  getDailyActivitySeries(params: {
    symbol: string;
    to?: string;
    limit?: number;
  }): Promise<Array<{ trading_date: string; value: number; frequency: number }>>;
  getWindowPriceChanges(params: {
    symbols: string[];
    from?: string;
    to?: string;
  }): Promise<Array<{ stock_symbol: string; change_percentage: number }>>;
  getDailyPriceChanges(params: {
    symbols: string[];
    from?: string;
    to?: string;
  }): Promise<Array<{ stock_symbol: string; trading_date: string; change_percentage: number | null }>>;
  getDailyLotVolumes(params: {
    symbols: string[];
    from?: string;
    to?: string;
  }): Promise<Array<{ stock_symbol: string; trading_date: string; market_lot: number }>>;
}

export function createOhlcReadRepository(
  executor: PostgresCommandExecutor,
): OhlcReadRepository {
  return {
    async listExistingTradingDates(symbol) {
      const rows = await executor.query<{ trading_date: string }>({
        text: `
          SELECT trading_date::text AS trading_date
          FROM "market"."daily_ohlc"
          WHERE "stock_symbol" = $1
          ORDER BY "trading_date" DESC
        `,
        values: [symbol.trim().toUpperCase()],
      });

      return rows.map((row) => row.trading_date);
    },

    async getTradingFrequencies({ symbol, from, to }) {
      const filters = ['"stock_symbol" = $1'];
      const values: Array<string> = [symbol.trim().toUpperCase()];

      if (from) {
        values.push(from.trim().slice(0, 10));
        filters.push(`"trading_date" >= $${values.length}::date`);
      }

      if (to) {
        values.push(to.trim().slice(0, 10));
        filters.push(`"trading_date" <= $${values.length}::date`);
      }

      const rows = await executor.query<{ trading_date: string; frequency: number }>({
        text: `
          SELECT
            trading_date::text AS trading_date,
            MAX(frequency)::int AS frequency
          FROM "market"."daily_ohlc"
          WHERE ${filters.join(" AND ")}
          GROUP BY "trading_date"
          ORDER BY "trading_date" DESC
        `,
        values,
      });

      return rows;
    },

    async getDailyActivitySeries({ symbol, to, limit = 180 }) {
      const normalizedSymbol = symbol.trim().toUpperCase();
      const normalizedLimit = Math.max(30, Math.min(Math.floor(limit), 365));
      const filters = ['base."stock_symbol" = $1'];
      const values: Array<string | number> = [normalizedSymbol];

      if (to) {
        values.push(to.trim().slice(0, 10));
        filters.push(`base."trading_date" <= $${values.length}::date`);
      }

      const rows = await executor.query<{
        trading_date: string;
        value_text: string;
        frequency: number;
      }>({
        text: `
          SELECT
            base."trading_date"::text AS trading_date,
            base."value"::text AS value_text,
            base."frequency" AS frequency
          FROM (
            SELECT
              "stock_symbol",
              "trading_date",
              MAX("value") AS "value",
              MAX("frequency") AS "frequency"
            FROM "market"."daily_ohlc"
            GROUP BY "stock_symbol", "trading_date"
          ) base
          WHERE ${filters.join(" AND ")}
          ORDER BY base."trading_date" DESC
          LIMIT ${normalizedLimit}
        `,
        values,
      });

      return rows.map((row) => ({
        trading_date: row.trading_date,
        value: Number(row.value_text),
        frequency: row.frequency,
      }));
    },

    async getWindowPriceChanges({ symbols, from, to }) {
      const normalizedSymbols = Array.from(
        new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
      );
      if (normalizedSymbols.length === 0) {
        return [];
      }

      const filters: string[] = [];
      const values: Array<string | string[]> = [normalizedSymbols];
      filters.push(`stock_symbol = ANY($1::text[])`);

      if (from) {
        values.push(from.trim().slice(0, 10));
        filters.push(`trading_date >= $${values.length}::date`);
      }

      if (to) {
        values.push(to.trim().slice(0, 10));
        filters.push(`trading_date <= $${values.length}::date`);
      }

      // To find the change percentage over the window, we need the start 'open' (or prev close) and end 'close'
      // But a simpler approach is comparing the earliest close to the latest close in the window.
      // E.g. (last_close - first_close) / first_close * 100
      const rows = await executor.query<{ stock_symbol: string; change_percentage: number }>({
        text: `
          WITH ordered AS (
            SELECT
              stock_symbol,
              close,
              ROW_NUMBER() OVER (PARTITION BY stock_symbol ORDER BY trading_date ASC) as rn_asc,
              ROW_NUMBER() OVER (PARTITION BY stock_symbol ORDER BY trading_date DESC) as rn_desc
            FROM "market"."daily_ohlc"
            WHERE ${filters.join(" AND ")}
          ),
          first_last AS (
            SELECT
              stock_symbol,
              MAX(CASE WHEN rn_asc = 1 THEN close END) as start_close,
              MAX(CASE WHEN rn_desc = 1 THEN close END) as end_close
            FROM ordered
            GROUP BY stock_symbol
          )
          SELECT
            stock_symbol,
            CASE
              WHEN start_close > 0 THEN ((end_close - start_close) / start_close) * 100
              ELSE 0
            END as change_percentage
          FROM first_last
        `,
        values,
      });

      return rows.map((row) => ({
        stock_symbol: row.stock_symbol,
        change_percentage: Number(row.change_percentage),
      }));
    },

    async getDailyPriceChanges({ symbols, from, to }) {
      const normalizedSymbols = Array.from(
        new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean)),
      );
      if (normalizedSymbols.length === 0) {
        return [];
      }

      const values: Array<string | string[]> = [normalizedSymbols];
      const filters = [`daily."stock_symbol" = ANY($1::text[])`];

      if (from) {
        values.push(from.trim().slice(0, 10));
        filters.push(`daily."trading_date" >= $${values.length}::date`);
      }

      if (to) {
        values.push(to.trim().slice(0, 10));
        filters.push(`daily."trading_date" <= $${values.length}::date`);
      }

      const rows = await executor.query<{
        stock_symbol: string;
        trading_date: string;
        change_percentage: number | null;
      }>({
        text: `
          WITH grouped AS (
            SELECT
              "stock_symbol",
              "trading_date",
              MAX("close") AS "close"
            FROM "market"."daily_ohlc"
            WHERE "stock_symbol" = ANY($1::text[])
            GROUP BY "stock_symbol", "trading_date"
          ),
          ordered AS (
            SELECT
              grouped."stock_symbol",
              grouped."trading_date",
              grouped."close",
              LAG(grouped."close") OVER (
                PARTITION BY grouped."stock_symbol"
                ORDER BY grouped."trading_date" ASC
              ) AS "previous_close"
            FROM grouped
          )
          SELECT
            daily."stock_symbol",
            daily."trading_date"::text AS "trading_date",
            CASE
              WHEN daily."previous_close" > 0 THEN ((daily."close" - daily."previous_close") / daily."previous_close") * 100
              ELSE NULL
            END AS "change_percentage"
          FROM ordered daily
          WHERE ${filters.join(" AND ")}
          ORDER BY daily."stock_symbol" ASC, daily."trading_date" ASC
        `,
        values,
      });

      return rows.map((row) => ({
        stock_symbol: row.stock_symbol,
        trading_date: row.trading_date,
        change_percentage:
          row.change_percentage === null ? null : Number(row.change_percentage),
      }));
    },

    async getDailyLotVolumes({ symbols, from, to }) {
      const normalizedSymbols = Array.from(
        new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean)),
      );
      if (normalizedSymbols.length === 0) {
        return [];
      }

      const values: Array<string | string[]> = [normalizedSymbols];
      const filters = ['"stock_symbol" = ANY($1::text[])'];

      if (from) {
        values.push(from.trim().slice(0, 10));
        filters.push(`"trading_date" >= $${values.length}::date`);
      }

      if (to) {
        values.push(to.trim().slice(0, 10));
        filters.push(`"trading_date" <= $${values.length}::date`);
      }

      const rows = await executor.query<{
        stock_symbol: string;
        trading_date: string;
        market_lot: number;
      }>({
        text: `
          SELECT
            "stock_symbol",
            "trading_date"::text AS "trading_date",
            MAX("volume") AS "market_lot"
          FROM "market"."daily_ohlc"
          WHERE ${filters.join(" AND ")}
          GROUP BY "stock_symbol", "trading_date"
          ORDER BY "stock_symbol" ASC, "trading_date" ASC
        `,
        values,
      });

      return rows.map((row) => ({
        stock_symbol: row.stock_symbol,
        trading_date: row.trading_date,
        market_lot: Number(row.market_lot),
      }));
    },
  };
}
