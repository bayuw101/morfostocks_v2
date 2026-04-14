import type { DataPlatformRepositories } from "@/features/data-platform/repositories";
import { retryCollectorTask } from "@/features/collectors/shared/stockbit-collector";
import {
  buildOhlcFetchDates,
  syncSymbolOhlc,
  type SyncSymbolOhlcProgressEvent,
} from "@/features/collectors/ohlc/sync-symbol-ohlc";

type OhlcBatchRepositories = Pick<DataPlatformRepositories, "reference" | "ohlcRead" | "ohlc">;

export type OhlcBatchSymbolResult =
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

export type OhlcBatchProgressEvent =
  | {
      type: "batch_start";
      total: number;
      symbols: string[];
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
    }
  | SyncSymbolOhlcProgressEvent
  | ({
      type: "symbol_done";
    } & Extract<OhlcBatchSymbolResult, { ok: true }>)
  | ({
      type: "symbol_error";
    } & Extract<OhlcBatchSymbolResult, { ok: false }>)
  | {
      type: "done";
      total: number;
      completed: number;
      successCount: number;
      skippedCount: number;
      errorCount: number;
      results: OhlcBatchSymbolResult[];
    };

export type SyncOhlcBatchOptions = {
  symbols: string[];
  token: string;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: OhlcBatchRepositories;
  onProgress?: (event: OhlcBatchProgressEvent) => void;
};

function normalizeSymbols(symbols: string[]) {
  const normalizedSymbols = Array.from(
    new Set(
      symbols
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    ),
  );

  if (!normalizedSymbols.includes("IHSG")) {
    normalizedSymbols.unshift("IHSG");
  }

  return normalizedSymbols;
}

function isFatalCollectorError(message: string) {
  return /unauthorized|invalid stockbit token/i.test(message);
}

function buildSkippedReason(params: {
  alreadyImported: number;
  windowDates: number;
  fallback?: string;
}) {
  if (params.windowDates > 0 && params.alreadyImported >= params.windowDates) {
    return "Selected window already imported.";
  }

  return params.fallback || "No new OHLC rows were imported.";
}

export async function syncOhlcBatch(options: SyncOhlcBatchOptions) {
  const normalizedSymbols = normalizeSymbols(options.symbols);
  const total = normalizedSymbols.length;
  const results: OhlcBatchSymbolResult[] = [];
  let successCount = 0;
  let skippedCount = 0;
  let errorCount = 0;

  options.onProgress?.({
    type: "batch_start",
    total,
    symbols: normalizedSymbols,
  });

  for (const [index, symbol] of normalizedSymbols.entries()) {
    const current = index + 1;
    let windowDates = 0;
    let alreadyImported = 0;
    const now = options.now ?? new Date();

    try {
      const result = await retryCollectorTask(
        async () => {
          const existingDates = await options.repositories.ohlcRead.listExistingTradingDates(symbol);
          const fetchDates = buildOhlcFetchDates({
            existingDates,
            from: options.from,
            to: options.to,
            now,
          });

          windowDates = fetchDates.length;
          alreadyImported = existingDates.filter((date) => fetchDates.includes(date)).length;

          options.onProgress?.({
            type: "symbol_start",
            symbol,
            current,
            total,
            windowDates,
            alreadyImported,
          });

          const syncResult = await syncSymbolOhlc({
            symbol,
            token: options.token,
            from: options.from,
            to: options.to,
            fetchImpl: options.fetchImpl,
            now: options.now,
            repositories: options.repositories,
            onProgress: options.onProgress,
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
        const symbolResult: Extract<OhlcBatchSymbolResult, { ok: true }> = {
          ok: true,
          symbol,
          current,
          total,
          windowDates,
          alreadyImported,
          fetched: result.fetched ?? 0,
          inserted: result.inserted ?? 0,
          skipped: result.skipped ?? false,
          reason: result.skipped
            ? buildSkippedReason({
                alreadyImported,
                windowDates,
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

      const symbolResult: Extract<OhlcBatchSymbolResult, { ok: false }> = {
        ok: false,
        symbol,
        current,
        total,
        windowDates,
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

      continue;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "OHLC collector failed unexpectedly.";
      const symbolResult: Extract<OhlcBatchSymbolResult, { ok: false }> = {
        ok: false,
        symbol,
        current,
        total,
        windowDates,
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

      continue;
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
