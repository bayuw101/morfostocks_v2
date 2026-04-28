import { NextResponse } from "next/server";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import { buildCoverage, buildFundamentalRow } from "@/features/fundamental/analysis";
import type { FundamentalScreenerResponse } from "@/features/fundamental/types";

export const dynamic = "force-dynamic";

type FundamentalQueryRow = {
  stock_symbol: string;
  snapshot_date: string | null;
  payload: unknown;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  listing_board: string | null;
  latest_price_date: string | null;
  latest_price: number | null;
};

export async function GET() {
  try {
    const executor = createPostgresExecutor();
    const rows = await executor.query<FundamentalQueryRow>({
      text: `
        WITH latest_price AS (
          SELECT DISTINCT ON (daily.stock_symbol)
            daily.stock_symbol,
            daily.trading_date::text AS latest_price_date,
            daily.close::float8 AS latest_price
          FROM market.daily_ohlc AS daily
          ORDER BY daily.stock_symbol, daily.trading_date DESC, daily.frequency DESC
        )
        SELECT
          fundamentals.stock_symbol,
          fundamentals.snapshot_date::text AS snapshot_date,
          fundamentals.payload,
          NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
          NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
          NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
          NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
          NULLIF(TRIM(COALESCE(stocks.listing_board, '')), '') AS listing_board,
          latest_price.latest_price_date,
          latest_price.latest_price
        FROM market.fundamentals_current AS fundamentals
        LEFT JOIN app.stocks AS stocks
          ON stocks.symbol = fundamentals.stock_symbol
        LEFT JOIN latest_price
          ON latest_price.stock_symbol = fundamentals.stock_symbol
        WHERE fundamentals.payload IS NOT NULL
          AND fundamentals.stock_symbol ~ '^[A-Z]{4}$'
          AND COALESCE(stocks.is_tradeable, TRUE) = TRUE
        ORDER BY fundamentals.stock_symbol ASC
      `,
      values: [],
    });

    const screenerRows = rows
      .map((row) =>
        buildFundamentalRow({
          symbol: row.stock_symbol,
          stockName: row.stock_name,
          iconUrl: row.icon_url,
          sector: row.sector,
          subSector: row.sub_sector,
          listingBoard: row.listing_board,
          snapshotDate: row.snapshot_date,
          latestPriceDate: row.latest_price_date,
          latestPrice: row.latest_price,
          payload: row.payload,
        }),
      )
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((left, right) => {
        if (right.overallScore !== left.overallScore) {
          return right.overallScore - left.overallScore;
        }

        if (right.qualityScore !== left.qualityScore) {
          return right.qualityScore - left.qualityScore;
        }

        return left.symbol.localeCompare(right.symbol);
      });

    const response: FundamentalScreenerResponse = {
      success: true,
      generatedAt: new Date().toISOString(),
      coverage: buildCoverage(screenerRows),
      rows: screenerRows,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("Fundamental analysis route failed:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Fundamental screener failed.",
      },
      { status: 500 },
    );
  }
}
