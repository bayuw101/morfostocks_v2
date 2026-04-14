import { createPostgresExecutor } from "@/features/data-platform/runtime";

export const dynamic = "force-dynamic";

const LIQUID_STOCK_INDEXES = ["IDX30", "LQ45", "IDX80", "KOMPAS100"] as const;

type StockRow = {
  symbol: string;
  name: string | null;
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const mode = searchParams.get("mode")?.trim() ?? "all";
  const from = searchParams.get("from")?.trim() ?? "";
  const to = searchParams.get("to")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "800"), 1), 3000);
  const executor = createPostgresExecutor();

  if (mode === "liquid") {
    const rows = await executor.query<StockRow>({
      text: `
        SELECT
          stocks.symbol,
          NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS name
        FROM app.stocks AS stocks
        WHERE stocks.symbol ~ '^[A-Z]{4}$'
          AND stocks.indexes_json ?| ARRAY['IDX30', 'LQ45', 'IDX80', 'KOMPAS100']
        ORDER BY
          CASE
            WHEN stocks.indexes_json ? 'IDX30' THEN 0
            WHEN stocks.indexes_json ? 'LQ45' THEN 1
            WHEN stocks.indexes_json ? 'IDX80' THEN 2
            WHEN stocks.indexes_json ? 'KOMPAS100' THEN 3
            ELSE 4
          END ASC,
          stocks.symbol ASC
        LIMIT $1
      `,
      values: [limit],
    });

    return Response.json({
      mode: "liquid",
      count: rows.length,
      liquidIndexes: LIQUID_STOCK_INDEXES,
      stocks: rows.map((row) => ({
        symbol: row.symbol,
        name: row.name,
      })),
    });
  }

  if (mode === "top") {
    const rows = await executor.query<StockRow>({
      text: `
        WITH latest_market_date AS (
          SELECT MAX(daily_ohlc.trading_date) AS latest_date
          FROM market.daily_ohlc AS daily_ohlc
        ),
        window_params AS (
          SELECT
            COALESCE(
              NULLIF($1, '')::date,
              NULLIF($2, '')::date,
              (SELECT latest_date FROM latest_market_date)
            ) AS window_from,
            COALESCE(
              NULLIF($2, '')::date,
              NULLIF($1, '')::date,
              (SELECT latest_date FROM latest_market_date)
            ) AS window_to
        ),
        ranked AS (
          SELECT
            daily_ohlc.stock_symbol AS symbol,
            MAX(daily_ohlc.trading_date) AS latest_trading_date,
            SUM(daily_ohlc.value) AS total_value,
            SUM(daily_ohlc.frequency) AS total_frequency
          FROM market.daily_ohlc AS daily_ohlc
          CROSS JOIN window_params
          WHERE daily_ohlc.stock_symbol ~ '^[A-Z]{4}$'
            AND daily_ohlc.trading_date BETWEEN window_params.window_from AND window_params.window_to
          GROUP BY daily_ohlc.stock_symbol
        )
        SELECT
          ranked.symbol,
          NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS name
        FROM ranked
        LEFT JOIN app.stocks AS stocks
          ON stocks.symbol = ranked.symbol
        ORDER BY
          ranked.total_value DESC,
          ranked.total_frequency DESC,
          ranked.latest_trading_date DESC,
          ranked.symbol ASC
        LIMIT $3
      `,
      values: [from, to, limit],
    });

    return Response.json({
      mode: "top",
      count: rows.length,
      stocks: rows.map((row) => ({
        symbol: row.symbol,
        name: row.name,
      })),
    });
  }

  const rows = await executor.query<StockRow>({
    text: `
      WITH universe AS (
        SELECT DISTINCT
          stocks.symbol AS symbol,
          NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS name
        FROM app.stocks AS stocks
        WHERE stocks.symbol ~ '^[A-Z]{4}$'

        UNION

        SELECT DISTINCT
          daily_ohlc.stock_symbol AS symbol,
          NULL::text AS name
        FROM market.daily_ohlc AS daily_ohlc
        WHERE daily_ohlc.stock_symbol ~ '^[A-Z]{4}$'
      )
      SELECT
        universe.symbol,
        MAX(universe.name) AS name
      FROM universe
      WHERE ($1 = '' OR universe.symbol ILIKE $2 OR COALESCE(universe.name, '') ILIKE $2)
      GROUP BY universe.symbol
      ORDER BY universe.symbol ASC
      LIMIT $3
    `,
    values: [query, `%${query}%`, limit],
  });

  return Response.json({
    mode: "all",
    count: rows.length,
    stocks: rows.map((row) => ({
      symbol: row.symbol,
      name: row.name,
    })),
  });
}
