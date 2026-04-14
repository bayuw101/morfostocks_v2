import { createRuntimeRepositories } from "@/features/data-platform/runtime";
import type { NetPressureTradeWriteRow } from "@/features/data-platform/repositories";

export const dynamic = "force-dynamic";

type NetPressureIngestBody = {
  sessionId?: string;
  source?: string;
  trades?: Array<{
    observedAt?: string;
    stockSymbol?: string;
    price?: number;
    lot?: number;
    action?: string;
  }>;
};

function toJakartaDateKey(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}

export async function POST(request: Request) {
  let body: NetPressureIngestBody;

  try {
    body = (await request.json()) as NetPressureIngestBody;
  } catch {
    return Response.json({ message: "Payload JSON tidak valid." }, { status: 400 });
  }

  const sessionId = body.sessionId?.trim();
  const source = body.source?.trim() || "stockbit_ws";
  const rawTrades = Array.isArray(body.trades) ? body.trades : [];

  if (!sessionId) {
    return Response.json({ message: "sessionId wajib dikirim." }, { status: 400 });
  }

  const trades = rawTrades
    .map<NetPressureTradeWriteRow | null>((trade) => {
      const observedAtDate = trade.observedAt && !Number.isNaN(Date.parse(trade.observedAt))
        ? new Date(trade.observedAt)
        : new Date();
      
      const observedAt = observedAtDate.toISOString().replace('T', ' ').substring(0, 19);
      const stockSymbol = trade.stockSymbol?.trim().toUpperCase();
      const price = Number(trade.price);
      const lot = Number(trade.lot);
      const action: "BUY" | "SELL" | null =
        trade.action === "SELL" ? "SELL" : trade.action === "BUY" ? "BUY" : null;

      if (!stockSymbol || !Number.isFinite(price) || price <= 0 || !Number.isFinite(lot) || lot <= 0 || !action) {
        return null;
      }

      return {
        observed_at: observedAt,
        trade_date: toJakartaDateKey(observedAt),
        stock_symbol: stockSymbol,
        price: Math.round(price),
        lot: Math.round(lot),
        action,
        source,
        session_id: sessionId,
      };
    })
    .filter((trade): trade is NetPressureTradeWriteRow => trade !== null);

  if (trades.length === 0) {
    return Response.json({ ok: true, inserted: 0 });
  }

  const repositories = createRuntimeRepositories();
  await repositories.netPressure.insertMany(trades);

  return Response.json({
    ok: true,
    inserted: trades.length,
  });
}
