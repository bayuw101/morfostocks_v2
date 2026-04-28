import { NextResponse } from "next/server";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import { buildTechnicalScreenerRow, type TechnicalScreenerResponse } from "@/features/stock-detail/technical-screener";
import type { StockDetailOhlcBar } from "@/features/stock-detail/types";

export const dynamic = "force-dynamic";

type TechnicalUniverseQueryRow = {
  stock_symbol: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  listing_board: string | null;
  trading_date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: string;
  value: string;
  net_foreign: string;
};

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) {
    return 0;
  }

  return typeof value === "number" ? value : Number(value);
}

export async function GET() {
  try {
    const executor = createPostgresExecutor();
    const rows = await executor.query<TechnicalUniverseQueryRow>({
      text: `
        WITH ranked_daily AS (
          SELECT
            daily.stock_symbol,
            daily.trading_date,
            daily.open,
            daily.high,
            daily.low,
            daily.close,
            daily.volume,
            daily.value,
            daily.net_foreign,
            ROW_NUMBER() OVER (
              PARTITION BY daily.stock_symbol, daily.trading_date
              ORDER BY daily.frequency DESC
            ) AS frequency_rank
          FROM market.daily_ohlc AS daily
          INNER JOIN app.stocks AS stocks
            ON stocks.symbol = daily.stock_symbol
          WHERE daily.stock_symbol ~ '^[A-Z]{4}$'
            AND COALESCE(stocks.is_tradeable, TRUE) = TRUE
        ),
        dedup AS (
          SELECT
            ranked_daily.stock_symbol,
            ranked_daily.trading_date,
            ranked_daily.open,
            ranked_daily.high,
            ranked_daily.low,
            ranked_daily.close,
            ranked_daily.volume,
            ranked_daily.value,
            ranked_daily.net_foreign
          FROM ranked_daily
          WHERE ranked_daily.frequency_rank = 1
        ),
        windowed AS (
          SELECT
            dedup.*,
            ROW_NUMBER() OVER (
              PARTITION BY dedup.stock_symbol
              ORDER BY dedup.trading_date DESC
            ) AS trading_rank
          FROM dedup
        )
        SELECT
          windowed.stock_symbol,
          NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
          NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
          NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
          NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
          NULLIF(TRIM(COALESCE(stocks.listing_board, '')), '') AS listing_board,
          windowed.trading_date::text AS trading_date,
          windowed.open,
          windowed.high,
          windowed.low,
          windowed.close,
          windowed.volume::text AS volume,
          windowed.value::text AS value,
          windowed.net_foreign::text AS net_foreign
        FROM windowed
        INNER JOIN app.stocks AS stocks
          ON stocks.symbol = windowed.stock_symbol
        WHERE windowed.trading_rank <= 260
        ORDER BY windowed.stock_symbol ASC, windowed.trading_date ASC
      `,
      values: [],
    });

    const stockMap = new Map<
      string,
      {
        symbol: string;
        stockName: string | null;
        iconUrl: string | null;
        sector: string | null;
        subSector: string | null;
        listingBoard: string | null;
        ohlc: StockDetailOhlcBar[];
      }
    >();

    for (const row of rows) {
      const current = stockMap.get(row.stock_symbol) ?? {
        symbol: row.stock_symbol,
        stockName: row.stock_name,
        iconUrl: row.icon_url,
        sector: row.sector,
        subSector: row.sub_sector,
        listingBoard: row.listing_board,
        ohlc: [],
      };

      current.ohlc.push({
        date: row.trading_date,
        open: Number(row.open),
        high: Number(row.high),
        low: Number(row.low),
        close: Number(row.close),
        volume: toNumber(row.volume),
        value: toNumber(row.value),
        netForeign: toNumber(row.net_foreign),
      });

      stockMap.set(row.stock_symbol, current);
    }

    const screenerRows = Array.from(stockMap.values())
      .map((record) => buildTechnicalScreenerRow(record))
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((left, right) => {
        const statusRank = { "Good Entry": 0, Neutral: 1, Overpriced: 2, Avoid: 3 } as const;
        if (statusRank[left.status] !== statusRank[right.status]) {
          return statusRank[left.status] - statusRank[right.status];
        }

        if (right.score !== left.score) {
          return right.score - left.score;
        }

        if ((right.volumeSpike ?? Number.NEGATIVE_INFINITY) !== (left.volumeSpike ?? Number.NEGATIVE_INFINITY)) {
          return (right.volumeSpike ?? Number.NEGATIVE_INFINITY) - (left.volumeSpike ?? Number.NEGATIVE_INFINITY);
        }

        return left.symbol.localeCompare(right.symbol);
      });

    const response: TechnicalScreenerResponse = {
      success: true,
      generatedAt: new Date().toISOString(),
      coverage: {
        latestDate: screenerRows.reduce<string | null>((latest, row) => {
          if (!latest || row.latestDate > latest) {
            return row.latestDate;
          }

          return latest;
        }, null),
        totalRows: screenerRows.length,
        bullishCount: screenerRows.filter((row) => row.trend === "Bullish").length,
        goodEntryCount: screenerRows.filter((row) => row.status === "Good Entry").length,
        avoidCount: screenerRows.filter((row) => row.status === "Avoid").length,
      },
      rows: screenerRows,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("Technical analysis route failed:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Technical screener failed.",
      },
      { status: 500 },
    );
  }
}
