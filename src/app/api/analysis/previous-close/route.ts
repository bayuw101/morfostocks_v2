import { NextResponse } from "next/server";
import { createPostgresExecutor } from "@/features/data-platform/runtime/postgres-executor";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CACHE_TTL_MS = 5 * 60 * 1000;

let previousCloseCache:
  | {
      expiresAt: number;
      payload: {
        latestDate: string | null;
        symbolToPrevClose: Record<string, number>;
        count: number;
      };
    }
  | null = null;

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\..*$/, "");
}

export async function GET() {
  try {
    if (previousCloseCache && previousCloseCache.expiresAt > Date.now()) {
      // Force bypass cache for this fix
      // return ...
    }

    const executor = createPostgresExecutor();

    const dateRow = await executor.query<{ max_date: string }>({
      text: `SELECT MAX("trading_date")::text AS max_date FROM "market"."daily_ohlc" WHERE "trading_date" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date`,
      values: [],
    });

    const maxDate = dateRow[0]?.max_date;

    if (!maxDate) {
      const emptyPayload = {
        latestDate: null,
        symbolToPrevClose: {},
        count: 0,
      };
      return NextResponse.json(emptyPayload, {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
        },
      });
    }

    const rows = await executor.query<{ stock_symbol: string; close: number; }>({
      text: `SELECT "stock_symbol", "close"::float AS close FROM "market"."daily_ohlc" WHERE "trading_date" = $1::date`,
      values: [maxDate],
    });

    const symbolToPrevClose: Record<string, number> = {};
    for (const row of rows) {
      const symbol = normalizeSymbol(row.stock_symbol);
      const close = Number(row.close);
      if (!symbol || !Number.isFinite(close) || close <= 0) continue;
      symbolToPrevClose[symbol] = close;
    }

    const payload = {
      latestDate: maxDate,
      symbolToPrevClose,
      count: Object.keys(symbolToPrevClose).length,
    };

    previousCloseCache = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to read previous close mapping";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
