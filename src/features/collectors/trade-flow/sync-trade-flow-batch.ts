import type { DataPlatformRepositories } from "@/features/data-platform/repositories";
import { retryCollectorTask } from "@/features/collectors/shared/stockbit-collector";
import {
  syncTradeFlow,
  buildTradeFlowFetchDates,
  type SyncTradeFlowProgressEvent,
} from "@/features/collectors/trade-flow/sync-trade-flow";
import {
  MARKET_CLOSE_HOUR_JAKARTA,
  getJakartaHour,
  toJakartaDateKey,
} from "@/features/collectors/shared/stockbit-collector";

type TradeFlowBatchRepositories = Pick<
  DataPlatformRepositories,
  "reference" | "tradeFlow" | "tradeFlowRead" | "ohlcRead"
>;

export type TradeFlowBatchSymbolResult =
  | {
      ok: true;
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      finalImported: number;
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

export type TradeFlowBatchProgressEvent =
  | {
      type: "batch_start";
      total: number;
      windowDates: number;
      symbols: string[];
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      expectedWindowTrades: number;
    }
  | SyncTradeFlowProgressEvent
  | ({
      type: "symbol_done";
    } & Extract<TradeFlowBatchSymbolResult, { ok: true }>)
  | ({
      type: "symbol_error";
    } & Extract<TradeFlowBatchSymbolResult, { ok: false }>)
  | {
      type: "done";
      total: number;
      completed: number;
      successCount: number;
      skippedCount: number;
      errorCount: number;
      results: TradeFlowBatchSymbolResult[];
    };

export type SyncTradeFlowBatchOptions = {
  symbols: string[];
  token: string;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: TradeFlowBatchRepositories;
  onProgress?: (event: TradeFlowBatchProgressEvent) => void;
};

function normalizeSymbols(symbols: string[]) {
  return Array.from(
    new Set(
      symbols
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
}

function isFatalCollectorError(message: string) {
  return /unauthorized|rate limit/i.test(message);
}

function buildSkippedReason(params: {
  alreadyImported: number;
  windowDates: number;
  fallback?: string;
}) {
  if (params.windowDates > 0 && params.alreadyImported >= params.windowDates) {
    return "Selected window already imported.";
  }

  return params.fallback || "No Trade Flow data returned for the selected window.";
}

export async function syncTradeFlowBatch(options: SyncTradeFlowBatchOptions) {
  const normalizedSymbols = normalizeSymbols(options.symbols);
  const now = options.now ?? new Date();
  const fetchDates = buildTradeFlowFetchDates({
    from: options.from,
    to: options.to,
    now,
  });
  const jakartaToday = toJakartaDateKey(now);
  const marketClosed = getJakartaHour(now) >= MARKET_CLOSE_HOUR_JAKARTA;

  const total = normalizedSymbols.length;
  const results: TradeFlowBatchSymbolResult[] = [];
  let successCount = 0;
  let skippedCount = 0;
  let errorCount = 0;

  options.onProgress?.({
    type: "batch_start",
    total,
    windowDates: fetchDates.length,
    symbols: normalizedSymbols,
  });

  for (const [index, symbol] of normalizedSymbols.entries()) {
    const current = index + 1;
    let alreadyImported = 0;
    let expectedTradesByDate: Record<string, number> = {};
    let expectedWindowTrades = 0;
    let pendingDates = fetchDates;
    try {
      const result = await retryCollectorTask(
        async () => {
          const existingRows = await options.repositories.tradeFlowRead.getDailySeries({
            symbol,
            from: options.from,
            to: options.to,
            limit: Math.max(fetchDates.length, 30),
          });
          const ohlcRows = await options.repositories.ohlcRead.getTradingFrequencies({
            symbol,
            from: options.from,
            to: options.to,
          });

          alreadyImported = existingRows.length;
          const existingDates = new Set(existingRows.map((row) => row.trade_date.slice(0, 10)));
          pendingDates = fetchDates.filter(
            (date) => !existingDates.has(date) || (date === jakartaToday && !marketClosed),
          );
          expectedTradesByDate = Object.fromEntries(
            ohlcRows
              .map((row) => [row.trading_date.slice(0, 10), row.frequency] as const)
              .filter(([date]) => pendingDates.includes(date)),
          );
          expectedWindowTrades = Object.values(expectedTradesByDate).reduce(
            (totalTrades, frequency) => totalTrades + frequency,
            0,
          );

          options.onProgress?.({
            type: "symbol_start",
            symbol,
            current,
            total,
            windowDates: fetchDates.length,
            alreadyImported,
            expectedWindowTrades,
          });

          if (pendingDates.length === 0) {
            return {
              ok: true as const,
              symbol,
              skipped: true as const,
              reason: buildSkippedReason({
                alreadyImported,
                windowDates: fetchDates.length,
                fallback: "Selected window already imported.",
              }),
              fetched: 0,
              inserted: 0,
            };
          }

          const syncResult = await syncTradeFlow({
            symbol,
            token: options.token,
            from: options.from,
            to: options.to,
            dates: pendingDates,
            fetchImpl: options.fetchImpl,
            now,
            repositories: {
              reference: options.repositories.reference,
              tradeFlow: options.repositories.tradeFlow,
              ohlcRead: options.repositories.ohlcRead,
            },
            onProgress: options.onProgress,
            expectedTradesByDate,
          });

          if (!syncResult.ok && !isFatalCollectorError(syncResult.error)) {
            throw new Error(syncResult.error);
          }

          return syncResult;
        },
        {
          shouldRetry(error) {
            const message = error instanceof Error ? error.message : String(error);
            return !isFatalCollectorError(message);
          },
        },
      );

      if (result.ok) {
        const finalRows = await options.repositories.tradeFlowRead.getDailySeries({
          symbol,
          from: options.from,
          to: options.to,
          limit: Math.max(fetchDates.length, 30),
        });

        const symbolResult: Extract<TradeFlowBatchSymbolResult, { ok: true }> = {
          ok: true,
          symbol,
          current,
          total,
          windowDates: fetchDates.length,
          alreadyImported,
          finalImported: finalRows.length,
          fetched: result.fetched ?? 0,
          inserted: result.inserted ?? 0,
          skipped: result.skipped ?? false,
          reason: result.skipped
            ? buildSkippedReason({
                alreadyImported,
                windowDates: fetchDates.length,
                fallback: result.reason,
              })
            : undefined,
        };

        results.push(symbolResult);
        options.onProgress?.({
          type: "symbol_done",
          ...symbolResult,
        });

        if (symbolResult.skipped) {
          skippedCount += 1;
        } else {
          successCount += 1;
        }

        continue;
      }

      const symbolResult: Extract<TradeFlowBatchSymbolResult, { ok: false }> = {
        ok: false,
        symbol,
        current,
        total,
        windowDates: fetchDates.length,
        alreadyImported,
        error: result.error,
        fatal: isFatalCollectorError(result.error),
      };

      results.push(symbolResult);
      errorCount += 1;
      options.onProgress?.({
        type: "symbol_error",
        ...symbolResult,
      });

      if (symbolResult.fatal) {
        break;
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Trade Flow collector failed unexpectedly.";
      const symbolResult: Extract<TradeFlowBatchSymbolResult, { ok: false }> = {
        ok: false,
        symbol,
        current,
        total,
        windowDates: fetchDates.length,
        alreadyImported,
        error: message,
        fatal: isFatalCollectorError(message),
      };

      results.push(symbolResult);
      errorCount += 1;
      options.onProgress?.({
        type: "symbol_error",
        ...symbolResult,
      });

      if (symbolResult.fatal) {
        break;
      }
    }
  }

  const summary = {
    total,
    completed: results.length,
    successCount,
    skippedCount,
    errorCount,
    results,
  };

  options.onProgress?.({
    type: "done",
    ...summary,
  });

  return summary;
}
