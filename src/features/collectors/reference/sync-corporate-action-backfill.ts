import { randomUUID } from "node:crypto";

import type { DataPlatformRepositories } from "@/features/data-platform/repositories";
import {
  buildStockbitHeaders,
  fetchWithRetryOrThrow,
  mapWithConcurrency,
} from "@/features/collectors/shared/stockbit-collector";

const CONCURRENCY = 4;

type CorporateActionResponse = {
  data?: Array<{ action_type?: string; action_info?: Record<string, unknown> }>;
};

type BackfillReferenceRepository = Pick<DataPlatformRepositories, "reference">["reference"] & {
  listValidStockSymbols?(): Promise<string[]>;
  createCorporateActionRun?(params: { runId: string; requestedCount: number }): Promise<void>;
  finishCorporateActionRun?(params: {
    runId: string;
    status: "completed" | "partial" | "failed";
    processedCount: number;
    failedSymbols: string[];
    importedEventCount: number;
  }): Promise<void>;
};

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function numeric(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed !== 0 ? parsed : null;
}

export function normalizeBackfillCorporateActions(params: {
  symbol: string;
  payload: CorporateActionResponse;
  availableAt: Date;
}) {
  return (params.payload.data ?? []).flatMap((entry) => {
    const actionType = text(entry.action_type)?.toLowerCase();
    if (!actionType || !record(entry.action_info)) return [];
    const raw = entry.action_info[actionType];
    if (!record(raw)) return [];
    const sourceEventId = text(raw[`${actionType}_id`]) ?? text(raw.stocksplit_id) ?? text(raw.sahambonus_id) ?? text(raw.wrant_id);
    const sourceRevision = text(raw[`${actionType}_datahash`]);
    const eventKey = sourceEventId
      ? `stockbit:${actionType}:${sourceEventId}`
      : `stockbit:${actionType}:${params.symbol}:${sourceRevision ?? JSON.stringify(raw)}`;

    return [{
      eventKey,
      stockSymbol: params.symbol,
      actionType,
      sourceEventId,
      active: Boolean(raw.corp_action_active),
      announcementDate: text(raw[`${actionType}_created`]) ?? text(raw.stocksplit_created),
      cumDate: text(raw[`${actionType}_cumdate`]) ?? text(raw.stocksplit_cumdate),
      exDate: text(raw[`${actionType}_exdate`]) ?? text(raw.stocksplit_exdate),
      recordingDate: text(raw[`${actionType}_recdate`]) ?? text(raw.stocksplit_recdate),
      paymentDate: text(raw[`${actionType}_paydate`]) ?? text(raw.stocksplit_paymentdate),
      effectiveDate: text(raw[`${actionType}_date`]) ?? text(raw[`${actionType}_exdate`]) ?? text(raw.stocksplit_exdate),
      cashValue: numeric(raw[`${actionType}_value`]),
      currency: text(raw[`${actionType}_currency`]),
      ratioOld: numeric(raw[`${actionType}_old`]) ?? numeric(raw.stocksplit_old),
      ratioNew: numeric(raw[`${actionType}_new`]) ?? numeric(raw.stocksplit_new),
      adjustmentFactor: numeric(raw[`${actionType}_factor`]) ?? numeric(raw.stocksplit_factor),
      subscriptionPrice: numeric(raw[`${actionType}_price`]),
      publishedAt: text(raw[`${actionType}_created`]) ?? text(raw.stocksplit_created),
      sourceUpdatedAt: text(raw[`${actionType}_lastupdate`]) ?? text(raw.stocksplit_lastupdate),
      availableAt: params.availableAt,
      source: "stockbit",
      sourceRevision,
      rawPayload: raw,
    }];
  });
}

export async function syncCorporateActionBackfill(params: {
  token: string;
  repositories: { reference: BackfillReferenceRepository };
  fetchImpl?: typeof fetch;
  symbols?: string[];
  onProgress?: (event: { current: number; total: number; symbol: string; eventCount: number; ok: boolean }) => void;
}) {
  const token = params.token.trim();
  if (!token) return { ok: false as const, error: "Authentication token required." };
  const repository = params.repositories.reference;
  const sourceSymbols = params.symbols ?? await repository.listValidStockSymbols?.() ?? [];
  const symbols = Array.from(new Set(sourceSymbols.map((symbol) => symbol.trim().toUpperCase()).filter((symbol) => /^[A-Z][A-Z0-9]{1,9}$/.test(symbol)))).sort();
  const runId = randomUUID();
  const availableAt = new Date();
  const failedSymbols: string[] = [];
  let processedCount = 0;
  let importedEventCount = 0;
  await repository.createCorporateActionRun?.({ runId, requestedCount: symbols.length });

  const results = await mapWithConcurrency(symbols, CONCURRENCY, async (symbol) => {
    try {
      const response = await fetchWithRetryOrThrow(
        `https://exodus.stockbit.com/corpaction/${encodeURIComponent(symbol)}?limit=30`,
        { headers: buildStockbitHeaders(token), cache: "no-store" },
        params.fetchImpl ?? fetch,
      );
      if (response.status === 401 || response.status === 403) throw new Error("Invalid Stockbit token (Unauthorized)");
      const events = normalizeBackfillCorporateActions({ symbol, payload: await response.json() as CorporateActionResponse, availableAt });
      await repository.upsertCorporateActions?.(events);
      processedCount += 1;
      importedEventCount += events.length;
      params.onProgress?.({ current: processedCount, total: symbols.length, symbol, eventCount: events.length, ok: true });
      return true;
    } catch (error) {
      if (/unauthorized|invalid stockbit token/i.test(error instanceof Error ? error.message : String(error))) throw error;
      failedSymbols.push(symbol);
      processedCount += 1;
      params.onProgress?.({ current: processedCount, total: symbols.length, symbol, eventCount: 0, ok: false });
      return false;
    }
  });
  const succeededCount = results.filter(Boolean).length;
  const status = failedSymbols.length === 0 ? "completed" : succeededCount > 0 ? "partial" : "failed";
  await repository.finishCorporateActionRun?.({ runId, status, processedCount, failedSymbols, importedEventCount });

  return { ok: true as const, runId, status, requestedCount: symbols.length, processedCount, succeededCount, failedCount: failedSymbols.length, failedSymbols: failedSymbols.sort(), importedEventCount };
}
