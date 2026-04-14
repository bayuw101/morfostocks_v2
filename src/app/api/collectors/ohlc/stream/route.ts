import { z } from "zod";

import { syncOhlcBatch } from "@/features/collectors/ohlc/sync-ohlc-batch";
import {
  validateStockbitToken,
} from "@/features/collectors/shared/stockbit-collector";
import { createPostgresExecutor, createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const streamOhlcRequestSchema = z.object({
  symbols: z.array(z.string().trim().min(1)).min(1).max(3000),
  token: z.string().trim().min(1).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
});

type OhlcBatchResult =
  | {
      ok: true;
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      fetched: number;
      inserted: number;
      skipped: boolean;
      reason?: string;
    }
  | {
      ok: false;
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      error: string;
      fatal: boolean;
    };

type OhlcErrorBreakdown = {
  reason: string;
  count: number;
  sampleSymbols: string[];
};

type OhlcCoverageAudit = {
  requestedSymbols: number;
  tradingDays: number;
  coveredSymbols: number;
  fullCoverageSymbols: number;
  partialCoverageSymbols: number;
  missingSymbols: string[];
  partialSymbols: string[];
};

function normalizeOhlcErrorReason(message: string) {
  const trimmed = message.trim();

  if (/invalid stockbit token|unauthorized/i.test(trimmed)) {
    return "Invalid Stockbit token";
  }

  if (/no matching ohlc rows returned for the requested dates/i.test(trimmed)) {
    return "No OHLC rows matched the requested window";
  }

  if (/no data fetched from api/i.test(trimmed)) {
    return "Stockbit OHLC API returned no rows";
  }

  if (/ohlc fetch failed/i.test(trimmed)) {
    return "Stockbit OHLC request failed after retries";
  }

  if (/timeout/i.test(trimmed)) {
    return "OHLC request timed out";
  }

  return trimmed;
}

function buildOhlcErrorBreakdown(results: OhlcBatchResult[]): OhlcErrorBreakdown[] {
  const byReason = new Map<string, OhlcErrorBreakdown>();

  for (const result of results) {
    if (result.ok) {
      continue;
    }

    const reason = normalizeOhlcErrorReason(result.error);
    const existing = byReason.get(reason);

    if (!existing) {
      byReason.set(reason, {
        reason,
        count: 1,
        sampleSymbols: result.symbol ? [result.symbol] : [],
      });
      continue;
    }

    existing.count += 1;
    if (result.symbol && existing.sampleSymbols.length < 8 && !existing.sampleSymbols.includes(result.symbol)) {
      existing.sampleSymbols.push(result.symbol);
    }
  }

  return Array.from(byReason.values()).sort((left, right) => right.count - left.count);
}

async function auditOhlcCoverage(params: {
  symbols: string[];
  from?: string;
  to?: string;
}): Promise<OhlcCoverageAudit> {
  const normalizedSymbols = Array.from(
    new Set(
      params.symbols
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    ),
  );

  if (normalizedSymbols.length === 0) {
    return {
      requestedSymbols: 0,
      tradingDays: 0,
      coveredSymbols: 0,
      fullCoverageSymbols: 0,
      partialCoverageSymbols: 0,
      missingSymbols: [],
      partialSymbols: [],
    };
  }

  const executor = createPostgresExecutor();
  const values: Array<string | readonly string[]> = [normalizedSymbols];
  const filters = [`stock_symbol = ANY($1::text[])`];

  if (params.from) {
    values.push(params.from.trim().slice(0, 10));
    filters.push(`trading_date >= $${values.length}::date`);
  }

  if (params.to) {
    values.push(params.to.trim().slice(0, 10));
    filters.push(`trading_date <= $${values.length}::date`);
  }

  const rows = await executor.query<{ stock_symbol: string; trading_date: string }>({
    text: `
      SELECT DISTINCT
        stock_symbol,
        trading_date::text AS trading_date
      FROM market.daily_ohlc
      WHERE ${filters.join(" AND ")}
    `,
    values,
  });

  const tradingDates = new Set<string>();
  const countsBySymbol = new Map(normalizedSymbols.map((symbol) => [symbol, 0]));

  for (const row of rows) {
    tradingDates.add(row.trading_date);
    countsBySymbol.set(row.stock_symbol, (countsBySymbol.get(row.stock_symbol) ?? 0) + 1);
  }

  const tradingDays = tradingDates.size;
  const coveredSymbols = Array.from(countsBySymbol.values()).filter((count) => count > 0).length;
  const fullCoverageSymbols = Array.from(countsBySymbol.values()).filter(
    (count) => tradingDays > 0 && count >= tradingDays,
  ).length;
  const missingSymbols = Array.from(countsBySymbol.entries())
    .filter(([, count]) => count === 0)
    .map(([symbol]) => symbol)
    .slice(0, 20);
  const allPartialSymbols = Array.from(countsBySymbol.entries())
    .filter(([, count]) => count > 0 && tradingDays > 0 && count < tradingDays)
    .map(([symbol]) => symbol);

  return {
    requestedSymbols: normalizedSymbols.length,
    tradingDays,
    coveredSymbols,
    fullCoverageSymbols,
    partialCoverageSymbols: allPartialSymbols.length,
    missingSymbols,
    partialSymbols: allPartialSymbols.slice(0, 20),
  };
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = streamOhlcRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid OHLC stream payload.",
        issues: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const authToken = parsed.data.token ?? getBearerToken(request);
  if (!authToken) {
    return Response.json(
      {
        message: "Stockbit access token wajib dikirim lewat body atau Authorization header.",
      },
      { status: 401 },
    );
  }

  const tokenValidation = await validateStockbitToken(authToken);
  if (!tokenValidation.ok) {
    return Response.json(
      {
        message: tokenValidation.error,
      },
      { status: tokenValidation.status },
    );
  }

  const repositories = createRuntimeWriteRepositories();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function sendEvent(data: object) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      }

      try {
        const summary = await syncOhlcBatch({
          symbols: parsed.data.symbols,
          token: authToken,
          from: parsed.data.from,
          to: parsed.data.to,
          repositories,
          onProgress(event) {
            if (event.type !== "done") {
              sendEvent(event);
            }
          },
        });

        const errorBreakdown = buildOhlcErrorBreakdown(summary.results as OhlcBatchResult[]);
        const audit = await auditOhlcCoverage({
          symbols: summary.results.map((result) => result.symbol),
          from: parsed.data.from,
          to: parsed.data.to,
        });

        const finalEvent = {
          type: "done" as const,
          total: summary.total,
          completed: summary.completed,
          successCount: summary.successCount,
          skippedCount: summary.skippedCount,
          errorCount: summary.errorCount,
          errorBreakdown,
          audit,
        };

        if (summary.errorCount > 0) {
          console.warn("[OHLC collector done with errors]", JSON.stringify(finalEvent));
        } else {
          console.info("[OHLC collector done]", JSON.stringify(finalEvent));
        }

        sendEvent(finalEvent);
      } catch (error) {
        sendEvent({
          type: "symbol_error",
          symbol: "",
          current: 0,
          total: parsed.data.symbols.length,
          windowDates: 0,
          alreadyImported: 0,
          error: error instanceof Error ? error.message : "OHLC stream failed unexpectedly.",
          fatal: true,
        });
        sendEvent({
          type: "done",
          total: parsed.data.symbols.length,
          completed: 0,
          successCount: 0,
          skippedCount: 0,
          errorCount: 1,
          errorBreakdown: [],
          audit: {
            requestedSymbols: parsed.data.symbols.length,
            tradingDays: 0,
            coveredSymbols: 0,
            fullCoverageSymbols: 0,
            partialCoverageSymbols: 0,
            missingSymbols: [],
            partialSymbols: [],
          },
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
