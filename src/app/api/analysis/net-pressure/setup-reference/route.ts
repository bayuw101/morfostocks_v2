import { NextResponse } from "next/server";

import { createRuntimeRepositories } from "@/features/data-platform/runtime";
import { createPostgresExecutor } from "@/features/data-platform/runtime/postgres-executor";
import type {
  DailySetupReference,
  IntradayTradeSummary,
  NetPressureSetupReferenceApiResponse,
} from "@/features/net-pressure/components/net-pressure-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type DailySetupRow = {
  stock_symbol: string;
  prev_date: string | null;
  prev_open: number | null;
  prev_close: number | null;
  prev_2_date: string | null;
  prev_2_open: number | null;
  prev_2_close: number | null;
};

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\..*$/, "");
}

export async function GET() {
  try {
    const repositories = createRuntimeRepositories();
    const postgres = createPostgresExecutor();

    const [dailyRows, intradayRows] = await Promise.all([
      postgres.query<DailySetupRow>({
        text: `
          WITH ranked_daily AS (
            SELECT
              daily.stock_symbol,
              daily.trading_date::text AS trading_date,
              daily.open::float AS open,
              daily.close::float AS close,
              ROW_NUMBER() OVER (
                PARTITION BY daily.stock_symbol
                ORDER BY daily.trading_date DESC
              ) AS row_num
            FROM (
              SELECT DISTINCT ON (stock_symbol, trading_date)
                stock_symbol,
                trading_date,
                open,
                close,
                frequency
              FROM market.daily_ohlc
              WHERE trading_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
              ORDER BY stock_symbol ASC, trading_date DESC, frequency DESC
            ) AS daily
          )
          SELECT
            stock_symbol,
            MAX(CASE WHEN row_num = 1 THEN trading_date END) AS prev_date,
            MAX(CASE WHEN row_num = 1 THEN open END) AS prev_open,
            MAX(CASE WHEN row_num = 1 THEN close END) AS prev_close,
            MAX(CASE WHEN row_num = 2 THEN trading_date END) AS prev_2_date,
            MAX(CASE WHEN row_num = 2 THEN open END) AS prev_2_open,
            MAX(CASE WHEN row_num = 2 THEN close END) AS prev_2_close
          FROM ranked_daily
          WHERE row_num <= 2
          GROUP BY stock_symbol
        `,
        values: [],
      }),
      repositories.netPressureRead.getSessionSummaries({
        limit: 500,
      }),
    ]);

    const symbolToDailySetup: Record<string, DailySetupReference> = {};
    for (const row of dailyRows) {
      const symbol = normalizeSymbol(row.stock_symbol);
      if (!symbol) continue;

      const prevOpen = Number(row.prev_open);
      const prevClose = Number(row.prev_close);
      const prev2Open = Number(row.prev_2_open);
      const prev2Close = Number(row.prev_2_close);
      const prevDate = row.prev_date?.slice(0, 10) ?? "";
      const prev2Date = row.prev_2_date?.slice(0, 10) ?? "";

      if (
        !prevDate ||
        !prev2Date ||
        !Number.isFinite(prevOpen) ||
        !Number.isFinite(prevClose) ||
        !Number.isFinite(prev2Open) ||
        !Number.isFinite(prev2Close) ||
        prevOpen <= 0 ||
        prevClose <= 0 ||
        prev2Open <= 0 ||
        prev2Close <= 0
      ) {
        continue;
      }

      symbolToDailySetup[symbol] = {
        prevDate,
        prevOpen,
        prevClose,
        prev2Date,
        prev2Open,
        prev2Close,
      };
    }

    const symbolToIntraday: Record<string, IntradayTradeSummary> = {};
    for (const row of intradayRows) {
      const symbol = normalizeSymbol(row.stock_symbol);
      const openPrice = Number(row.open_price);
      const highPrice = Number(row.high_price);
      const lowPrice = Number(row.low_price);
      const closePrice = Number(row.close_price);
      const volumeShares = Number(row.volume_shares);
      const totalLots = Number(row.total_lot);
      const firstTradeAt = row.first_trade_at?.trim() ?? "";
      const lastTradeAt = row.last_trade_at?.trim() ?? "";

      if (
        !symbol ||
        !Number.isFinite(openPrice) ||
        !Number.isFinite(highPrice) ||
        !Number.isFinite(lowPrice) ||
        !Number.isFinite(closePrice) ||
        !Number.isFinite(volumeShares) ||
        !Number.isFinite(totalLots) ||
        openPrice <= 0 ||
        highPrice <= 0 ||
        lowPrice <= 0 ||
        closePrice <= 0 ||
        volumeShares <= 0 ||
        totalLots <= 0 ||
        !firstTradeAt ||
        !lastTradeAt
      ) {
        continue;
      }

      symbolToIntraday[symbol] = {
        openPrice,
        highPrice,
        lowPrice,
        closePrice,
        volumeShares,
        totalLots,
        firstTradeAt,
        lastTradeAt,
      };
    }

    const payload: NetPressureSetupReferenceApiResponse = {
      generatedAt: new Date().toISOString(),
      symbolToDailySetup,
      symbolToIntraday,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to read net-pressure setup reference";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
