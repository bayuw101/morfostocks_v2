import { NextResponse } from "next/server";
import { createPostgresExecutor } from "@/features/data-platform/runtime/postgres-executor";

type LinerKey = "ULTRA" | "LIQUID" | "MID" | "THIN" | "ILLIQUID" | "UNCLASSIFIED";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CACHE_TTL_MS = 5 * 60 * 1000;

let linerCache:
  | {
      expiresAt: number;
      payload: {
        symbolToLiner: Record<string, LinerKey>;
        counts: Record<string, number>;
        source: string;
      };
    }
  | null = null;

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\..*$/, "");
}



export async function GET() {
  try {
    if (linerCache && linerCache.expiresAt > Date.now()) {
      return NextResponse.json(linerCache.payload, {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
        },
      });
    }

    const executor = createPostgresExecutor();

    // V2 dynamic calculation from daily_ohlc (last 30 market days approximation)
    const rows = await executor.query<{ stock_symbol: string; avg_val: number }>({
      text: `
        SELECT "stock_symbol", AVG("value"::float) as avg_val 
        FROM "market"."daily_ohlc" 
        WHERE "trading_date" >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta' - INTERVAL '45 days')::date 
        GROUP BY "stock_symbol"
      `,
      values: [],
    });

    const symbolToLiner: Record<string, LinerKey> = {};
    const counts: Record<string, number> = {
      ULTRA: 0,
      LIQUID: 0,
      MID: 0,
      THIN: 0,
      ILLIQUID: 0,
      UNCLASSIFIED: 0,
    };

    for (const row of rows) {
      const symbol = normalizeSymbol(row.stock_symbol);
      const avgVal = Number(row.avg_val);
      if (!symbol || !Number.isFinite(avgVal)) continue;

      let liner: LinerKey = "ILLIQUID";
      if (avgVal >= 500_000_000_000) liner = "ULTRA";
      else if (avgVal >= 150_000_000_000) liner = "LIQUID";
      else if (avgVal >= 50_000_000_000) liner = "MID";
      else if (avgVal >= 15_000_000_000) liner = "THIN";

      symbolToLiner[symbol] = liner;
      counts[liner]++;
    }

    const payload = {
      symbolToLiner,
      counts,
      source: "database",
    };

    linerCache = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    };

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to read liner mapping";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
