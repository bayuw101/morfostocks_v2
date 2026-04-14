import { createPostgresExecutor } from "@/features/data-platform/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const executor = createPostgresExecutor();
    const rows = await executor.query<{ max_date: string }>({
      text: `
        SELECT MAX(trading_date)::text as max_date
        FROM market.daily_ohlc
      `,
      values: [],
    });

    const maxDate = rows[0]?.max_date || null;

    return Response.json({ ok: true, maxDate });
  } catch (error) {
    console.error("[latest-ohlcv-date API error]", error);
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to fetch latest OHLCV date." },
      { status: 500 },
    );
  }
}
