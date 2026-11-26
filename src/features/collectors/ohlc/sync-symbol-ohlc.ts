import {
  type DataPlatformWriteRepositories,
} from "@/features/data-platform/repositories";
import { type LegacyOhlcPayload } from "@/features/data-platform/contracts";
import {
  MARKET_CLOSE_HOUR_JAKARTA,
  buildStockbitHeaders,
  eachUtcDate,
  fetchWithRetryOrThrow,
  getJakartaHour,
  getStockbitApiBase,
  isWeekend,
  parseDateInput,
  subtractUtcDays,
  toDateKey,
  toJakartaDateKey,
} from "@/features/collectors/shared/stockbit-collector";

const OHLCT_FETCH_PAGE_SIZE = 50;
const DEFAULT_LOOKBACK_DAYS = 320;
const MAX_OHLC_FETCH_PAGES = 200;

export type SyncSymbolOhlcProgressEvent =
  | {
      type: "fetch_plan";
      symbol: string;
      totalDates: number;
      totalPages: number;
    }
  | {
      type: "page_progress";
      symbol: string;
      currentPage: number;
      totalPages: number;
      fetchedRows: number;
      matchedDatesFetched: number;
      totalDates: number;
    };

export type SyncSymbolOhlcOptions = {
  symbol: string;
  token: string;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
  repositories: Pick<DataPlatformWriteRepositories, "reference" | "ohlcRead" | "ohlc">;
  now?: Date;
  onProgress?: (event: SyncSymbolOhlcProgressEvent) => void;
};

type StockbitHistoricalRow = {
  date: string;
  close: number;
  change: number;
  value: number;
  volume: number;
  frequency: number;
  foreign_buy: number;
  foreign_sell: number;
  net_foreign: number;
  open: number;
  high: number;
  low: number;
  average: number;
  change_percentage: number;
};

export function buildOhlcFetchDates(params: {
  existingDates: string[];
  from?: string;
  to?: string;
  now: Date;
}): string[] {
  const endDate = params.to ? parseDateInput(params.to) : params.now;
  const startDate = params.from
    ? parseDateInput(params.from)
    : subtractUtcDays(endDate, DEFAULT_LOOKBACK_DAYS);

  const existingDates = new Set(params.existingDates);
  const lastDate = params.existingDates[0] ?? null;
  const today = toJakartaDateKey(params.now);
  const marketClosed = getJakartaHour(params.now) >= MARKET_CLOSE_HOUR_JAKARTA;

  const fetchDates = eachUtcDate(startDate, endDate)
    .filter((date) => !isWeekend(date))
    .map((date) => toDateKey(date))
    .filter((dateKey) => !existingDates.has(dateKey) || dateKey === lastDate);

  if (lastDate === today && !marketClosed) {
    return fetchDates.filter((dateKey) => dateKey !== lastDate);
  }

  if (lastDate === today && marketClosed && !fetchDates.includes(lastDate)) {
    return [...fetchDates, lastDate];
  }

  return fetchDates;
}

function toRoundedBigInt(value: number) {
  return BigInt(Math.round(value || 0));
}

function mapStockbitRowToLegacyPayload(
  symbol: string,
  row: StockbitHistoricalRow,
): LegacyOhlcPayload {
  return {
    stockSymbol: symbol,
    date: row.date,
    open: Number(row.open || 0),
    high: Number(row.high || 0),
    low: Number(row.low || 0),
    close: Number(row.close || 0),
    volume: toRoundedBigInt(row.volume),
    value: toRoundedBigInt(row.value),
    frequency: Math.round(row.frequency || 0),
    foreignBuy: toRoundedBigInt(row.foreign_buy),
    foreignSell: toRoundedBigInt(row.foreign_sell),
    netForeign: toRoundedBigInt(row.net_foreign),
  };
}

export async function syncSymbolOhlc(options: SyncSymbolOhlcOptions) {
  const symbol = options.symbol.trim().toUpperCase();
  const token = options.token.trim();

  if (!symbol) {
    return { ok: false as const, error: "Symbol is required." };
  }

  if (!token) {
    return { ok: false as const, error: "Authentication token required." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();

  const existingDates = await options.repositories.ohlcRead.listExistingTradingDates(symbol);
  const fetchDates = buildOhlcFetchDates({
    existingDates,
    from: options.from,
    to: options.to,
    now,
  });

  if (fetchDates.length === 0) {
    return { ok: true as const, skipped: true as const, reason: "Up-to-date", symbol };
  }

  const collected: StockbitHistoricalRow[] = [];
  const requestedDates = new Set(fetchDates);
  const matchedRequestedDates = new Set<string>();
  const earliestRequestedDate = [...fetchDates].sort()[0] ?? null;
  const estimatedPages = Math.max(1, Math.ceil(fetchDates.length / OHLCT_FETCH_PAGE_SIZE));

  options.onProgress?.({
    type: "fetch_plan",
    symbol,
    totalDates: fetchDates.length,
    totalPages: estimatedPages,
  });

  try {
    for (let page = 1; page <= MAX_OHLC_FETCH_PAGES; page += 1) {
      const url =
        `${getStockbitApiBase()}/company-price-feed/historical/summary/${encodeURIComponent(symbol)}` +
        `?period=HS_PERIOD_DAILY&limit=${OHLCT_FETCH_PAGE_SIZE}&page=${page}`;

      const response = await fetchWithRetryOrThrow(
        url,
        {
          headers: buildStockbitHeaders(token),
        },
        fetchImpl,
        `OHLC fetch failed for ${symbol} page ${page}.`,
      );

      if (response.status === 401 || response.status === 403) {
        return { ok: false as const, error: "Invalid Stockbit token (Unauthorized)", symbol };
      }

      const json = (await response.json()) as {
        data?: { result?: StockbitHistoricalRow[] };
      };

      const result = json.data?.result ?? [];
      if (result.length === 0) {
        break;
      }

      collected.push(...result);
      for (const row of result) {
        if (requestedDates.has(row.date)) {
          matchedRequestedDates.add(row.date);
        }
      }

      options.onProgress?.({
        type: "page_progress",
        symbol,
        currentPage: page,
        totalPages: Math.max(estimatedPages, page),
        fetchedRows: collected.length,
        matchedDatesFetched: matchedRequestedDates.size,
        totalDates: fetchDates.length,
      });

      if (matchedRequestedDates.size >= requestedDates.size) {
        break;
      }

      const oldestRowDate = result.at(-1)?.date ?? null;
      if (result.length < OHLCT_FETCH_PAGE_SIZE) {
        break;
      }

      if (earliestRequestedDate && oldestRowDate && oldestRowDate < earliestRequestedDate) {
        break;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "OHLC collector failed unexpectedly.";
    return { ok: false as const, error: message, symbol };
  }

  if (collected.length === 0) {
    return { ok: false as const, error: "No data fetched from API", symbol };
  }

  const today = toJakartaDateKey(now);
  const marketClosed = getJakartaHour(now) >= MARKET_CLOSE_HOUR_JAKARTA;

  const pruned = collected.filter((row) => {
    if (row.date === today && !marketClosed) {
      return false;
    }

    return requestedDates.has(row.date);
  });

  if (pruned.length === 0) {
    return {
      ok: false as const,
      error: "No matching OHLC rows returned for the requested dates.",
      symbol,
    };
  }

  await options.repositories.reference.ensureStocks([symbol]);
  await options.repositories.ohlc.upsertMany(
    pruned.map((row) => mapStockbitRowToLegacyPayload(symbol, row)),
  );

  return {
    ok: true as const,
    fetched: collected.length,
    inserted: pruned.length,
    symbol,
  };
}
