import type { DataPlatformWriteRepositories } from "@/features/data-platform/repositories";
import {
  mapWithConcurrency,
  retryCollectorTask,
} from "@/features/collectors/shared/stockbit-collector";
import { syncBroker } from "@/features/collectors/broker/sync-broker";

type BrokerBatchRepositories = Pick<DataPlatformWriteRepositories, "reference" | "brokerFlow">;
const BROKER_BATCH_CONCURRENCY = 4;

export type BrokerBatchResult =
  | {
      ok: true;
      brokerCode: string;
      brokerName?: string | null;
      current: number;
      total: number;
      fetched: number;
      rowsInserted: number;
      skipped: boolean;
      reason?: string;
    }
  | {
      ok: false;
      brokerCode: string;
      current: number;
      total: number;
      error: string;
      fatal: boolean;
    };

export type BrokerBatchProgressEvent =
  | {
      type: "batch_start";
      total: number;
      brokerCodes: string[];
    }
  | {
      type: "broker_start";
      brokerCode: string;
      current: number;
      total: number;
    }
  | ({
      type: "broker_done";
    } & Extract<BrokerBatchResult, { ok: true }>)
  | ({
      type: "broker_error";
    } & Extract<BrokerBatchResult, { ok: false }>)
  | {
      type: "done";
      total: number;
      completed: number;
      successCount: number;
      skippedCount: number;
      errorCount: number;
      results: BrokerBatchResult[];
    };

export type SyncBrokerBatchOptions = {
  brokerCodes: string[];
  token: string;
  from?: string;
  to?: string;
  forceRewrite?: boolean;
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: BrokerBatchRepositories;
  onProgress?: (event: BrokerBatchProgressEvent) => void;
};

function normalizeBrokerCodes(brokerCodes: string[]) {
  return Array.from(
    new Set(
      brokerCodes
        .map((brokerCode) => brokerCode.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
}

function isFatalCollectorError(message: string) {
  return /unauthorized|invalid stockbit token/i.test(message);
}

export async function syncBrokerBatch(options: SyncBrokerBatchOptions) {
  const normalizedBrokerCodes = normalizeBrokerCodes(options.brokerCodes);
  const total = normalizedBrokerCodes.length;
  let stopRequested = false;

  options.onProgress?.({
    type: "batch_start",
    total,
    brokerCodes: normalizedBrokerCodes,
  });

  const settledResults = await mapWithConcurrency(
    normalizedBrokerCodes,
    BROKER_BATCH_CONCURRENCY,
    async (brokerCode, index): Promise<BrokerBatchResult | null> => {
      if (stopRequested) {
        return null;
      }

      const current = index + 1;

      options.onProgress?.({
        type: "broker_start",
        brokerCode,
        current,
        total,
      });

      try {
        const result = await retryCollectorTask(
          async () => {
            const syncResult = await syncBroker({
              brokerCode,
              token: options.token,
              from: options.from,
              to: options.to,
              forceRewrite: options.forceRewrite,
              fetchImpl: options.fetchImpl,
              now: options.now,
              repositories: options.repositories,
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
          const brokerResult: Extract<BrokerBatchResult, { ok: true }> = {
            ok: true,
            brokerCode,
            brokerName: result.brokerName ?? null,
            current,
            total,
            fetched: result.fetched ?? 0,
            rowsInserted: result.rowsInserted ?? 0,
            skipped: result.skipped ?? false,
            reason: result.skipped ? result.reason : undefined,
          };

          options.onProgress?.({
            type: "broker_done",
            ...brokerResult,
          });

          return brokerResult;
        }

        const brokerResult: Extract<BrokerBatchResult, { ok: false }> = {
          ok: false,
          brokerCode,
          current,
          total,
          error: result.error,
          fatal: isFatalCollectorError(result.error),
        };

        if (brokerResult.fatal) {
          stopRequested = true;
        }

        options.onProgress?.({
          type: "broker_error",
          ...brokerResult,
        });

        return brokerResult;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Broker collector failed unexpectedly.";
        const brokerResult: Extract<BrokerBatchResult, { ok: false }> = {
          ok: false,
          brokerCode,
          current,
          total,
          error: message,
          fatal: isFatalCollectorError(message),
        };

        if (brokerResult.fatal) {
          stopRequested = true;
        }

        options.onProgress?.({
          type: "broker_error",
          ...brokerResult,
        });

        return brokerResult;
      }
    },
  );

  const results = settledResults.filter((result): result is BrokerBatchResult => Boolean(result));
  const successCount = results.filter((result) => result.ok && !result.skipped).length;
  const skippedCount = results.filter((result) => result.ok && result.skipped).length;
  const errorCount = results.filter((result) => !result.ok).length;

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
