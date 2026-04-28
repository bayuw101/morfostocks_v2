import type { LegacyTradeFlowPayload } from "@/features/data-platform/contracts";
import type { DataPlatformWriteRepositories } from "@/features/data-platform/repositories";
import {
  buildDailyEntriesBySession,
  fetchAllRunningTradesForDate,
} from "@/features/collectors/trade-flow/tier-flow";
import type { DailyTradeFlowEntry, TradeFlowSessionScope } from "@/features/collectors/trade-flow/tier-flow-types";
import { buildTradeFlowLiquidityProfiles } from "@/features/collectors/trade-flow/adaptive-liquidity";
import {
  eachUtcDate,
  isWeekend,
  parseDateInput,
  subtractUtcDays,
  toDateKey,
} from "@/features/collectors/shared/stockbit-collector";

const DEFAULT_LOOKBACK_DAYS = 7;

export type SyncTradeFlowProgressEvent =
  | {
      type: "date_start";
      symbol: string;
      date: string;
      currentDate: number;
      totalDates: number;
      expectedTrades?: number;
    }
  | {
      type: "page_progress";
      symbol: string;
      date: string;
      tradeNumber: string;
      totalTradesFetched: number;
      expectedTrades?: number;
    }
  | {
      type: "date_done";
      symbol: string;
      date: string;
      currentDate: number;
      totalDates: number;
      totalTradesFetched: number;
      collected: boolean;
      expectedTrades?: number;
    };

export type SyncTradeFlowOptions = {
  symbol: string;
  token: string;
  from?: string;
  to?: string;
  dates?: string[];
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: Pick<DataPlatformWriteRepositories, "reference" | "tradeFlow" | "ohlcRead">;
  onProgress?: (event: SyncTradeFlowProgressEvent) => void;
  expectedTradesByDate?: Record<string, number>;
};

export function buildTradeFlowFetchDates(params: { from?: string; to?: string; now: Date }) {
  const endDate = params.to ? parseDateInput(params.to) : params.now;
  const startDate = params.from
    ? parseDateInput(params.from)
    : subtractUtcDays(endDate, DEFAULT_LOOKBACK_DAYS);

  return eachUtcDate(startDate, endDate)
    .filter((date) => !isWeekend(date))
    .map((date) => toDateKey(date));
}

function mapSessionEntry(entry: DailyTradeFlowEntry) {
  return {
    tiers: entry.tiers,
    zones: entry.zones,
    summary: entry.summary,
    meta: entry.meta,
  };
}

function mapEntryToLegacyPayload(params: {
  coreEntry: DailyTradeFlowEntry;
  sessionEntries: Record<TradeFlowSessionScope, DailyTradeFlowEntry>;
}): LegacyTradeFlowPayload {
  const { coreEntry, sessionEntries } = params;

  return {
    stockSymbol: coreEntry.symbol,
    date: coreEntry.date,
    tiers: coreEntry.tiers,
    zones: coreEntry.zones,
    summary: coreEntry.summary,
    meta: coreEntry.meta,
    sessionScopes: {
      core: mapSessionEntry(sessionEntries.core),
      closing: mapSessionEntry(sessionEntries.closing),
      full_day: mapSessionEntry(sessionEntries.full_day),
    },
  };
}

export async function syncTradeFlow(options: SyncTradeFlowOptions) {
  const symbol = options.symbol.trim().toUpperCase();
  const token = options.token.trim();

  if (!symbol) {
    return { ok: false as const, error: "Symbol is required." };
  }

  if (!token) {
    return { ok: false as const, error: "Authentication token required." };
  }

  const fetchDates =
    options.dates && options.dates.length > 0
      ? Array.from(
          new Set(
            options.dates.map((date) => toDateKey(parseDateInput(date))),
          ),
        ).sort()
      : buildTradeFlowFetchDates({
          from: options.from,
          to: options.to,
          now: options.now ?? new Date(),
        });

  if (fetchDates.length === 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: "No valid weekdays in date range",
      symbol,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const collectedPayloads: LegacyTradeFlowPayload[] = [];
  const profileSeries = await options.repositories.ohlcRead.getDailyActivitySeries({
    symbol,
    to: fetchDates.at(-1),
    limit: Math.max(120, fetchDates.length + 80),
  });
  const liquidityProfilesByDate = buildTradeFlowLiquidityProfiles({
    activitySeries: profileSeries,
    dates: fetchDates,
  });

  for (const [index, date] of fetchDates.entries()) {
    options.onProgress?.({
      type: "date_start",
      symbol,
      date,
      currentDate: index + 1,
      totalDates: fetchDates.length,
      expectedTrades: options.expectedTradesByDate?.[date],
    });

    let rawTrades;

    try {
      rawTrades = await fetchAllRunningTradesForDate({
        symbol,
        date,
        token,
        fetchImpl,
        onProgress(tradeNumber, totalTradesFetched) {
          options.onProgress?.({
            type: "page_progress",
            symbol,
            date,
            tradeNumber,
            totalTradesFetched,
            expectedTrades: options.expectedTradesByDate?.[date],
          });
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false as const,
        error: message,
        symbol,
      };
    }

    if (rawTrades.length === 0) {
      options.onProgress?.({
        type: "date_done",
        symbol,
        date,
        currentDate: index + 1,
        totalDates: fetchDates.length,
        totalTradesFetched: 0,
        collected: false,
        expectedTrades: options.expectedTradesByDate?.[date],
      });
      continue;
    }

    const sessionEntries = buildDailyEntriesBySession(
      symbol,
      date,
      rawTrades,
      liquidityProfilesByDate[date],
    );
    collectedPayloads.push(
      mapEntryToLegacyPayload({
        coreEntry: sessionEntries.core,
        sessionEntries,
      }),
    );
    options.onProgress?.({
      type: "date_done",
      symbol,
      date,
      currentDate: index + 1,
      totalDates: fetchDates.length,
      totalTradesFetched: rawTrades.length,
      collected: true,
      expectedTrades: options.expectedTradesByDate?.[date],
    });
  }

  if (collectedPayloads.length === 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: "Market still open / Data up-to-date",
      symbol,
    };
  }

  await options.repositories.reference.ensureStocks([symbol]);
  await options.repositories.tradeFlow.replaceSymbolWindow({
    stockSymbol: symbol,
    tradeDates: collectedPayloads.map((payload) => toDateKey(parseDateInput(String(payload.date)))),
    payloads: collectedPayloads,
  });

  return {
    ok: true as const,
    fetched: collectedPayloads.length,
    inserted: collectedPayloads.length,
    symbol,
  };
}
