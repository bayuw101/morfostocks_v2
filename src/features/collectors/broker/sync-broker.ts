import type { BrokerFlowDailyPayload } from "@/features/data-platform/contracts";
import type {
  BrokerReferenceInput,
  DataPlatformWriteRepositories,
} from "@/features/data-platform/repositories";
import {
  buildStockbitHeaders,
  eachUtcDate,
  fetchWithRetryOrThrow,
  getStockbitApiBase,
  isWeekend,
  parseDateInput,
  toDateKey,
} from "@/features/collectors/shared/stockbit-collector";

const DEFAULT_LOOKBACK_DAYS = 7;
const MAX_BROKER_ACTIVITY_PAGES = 50;
const BROKER_ACTIVITY_PAGE_SIZE = 50;

type BrokerInvestorApiType = "INVESTOR_TYPE_ALL" | "INVESTOR_TYPE_FOREIGN";
type BrokerSnapshotKey = "all" | "foreign";
type BrokerActivitySide = "buy" | "sell";

type BrokerActivityRow = {
  stock_code?: string;
  broker_code?: string;
  type?: string;
  date?: string;
  value?: number;
  lot?: number;
  avg_price?: number;
  freq?: number;
};

type BrokerActivityResponse = {
  data?: {
    broker_activity_transaction?: {
      brokers_buy?: BrokerActivityRow[];
      brokers_sell?: BrokerActivityRow[];
    };
    from?: string;
    to?: string;
    broker_code?: string;
    broker_name?: string;
  };
};

type MutableBrokerFlowSide = {
  value: number;
  lot: number;
  frequency: number;
  avgPriceLotWeightedSum: number;
  avgPriceLotWeight: number;
  fallbackAvgPrice: number;
};

type MutableBrokerFlowSnapshot = {
  buy: MutableBrokerFlowSide;
  sell: MutableBrokerFlowSide;
};

type MutableBrokerFlowDaily = {
  brokerCode: string;
  date: string;
  stockSymbol: string;
  all: MutableBrokerFlowSnapshot;
  foreign: MutableBrokerFlowSnapshot;
};

export type SyncBrokerOptions = {
  brokerCode: string;
  token: string;
  from?: string;
  to?: string;
  forceRewrite?: boolean;
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: Pick<DataPlatformWriteRepositories, "reference" | "brokerFlow">;
};

function parseAbsoluteNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

function parseAbsoluteInteger(value: unknown): number {
  return Math.round(parseAbsoluteNumber(value));
}

function isValidEmitentSymbol(symbol: string) {
  return /^[A-Z]{4}$/.test(symbol);
}

function buildFetchDates(options: { from?: string; to?: string; now: Date }) {
  const endDate = options.to ? parseDateInput(options.to) : options.now;
  const startDate = options.from
    ? parseDateInput(options.from)
    : new Date(endDate.getTime() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

  return eachUtcDate(startDate, endDate)
    .filter((date) => !isWeekend(date))
    .map((date) => toDateKey(date));
}

function buildBrokerActivityUrl(params: {
  brokerCode: string;
  date: string;
  investorType: BrokerInvestorApiType;
  page: number;
}) {
  const url = new URL(`${getStockbitApiBase()}/order-trade/broker/activity`);
  url.searchParams.set("broker_code", params.brokerCode);
  url.searchParams.set("limit", String(BROKER_ACTIVITY_PAGE_SIZE));
  url.searchParams.set("page", String(params.page));
  url.searchParams.set("from", params.date);
  url.searchParams.set("to", params.date);
  url.searchParams.set("transaction_type", "TRANSACTION_TYPE_NET");
  url.searchParams.set("market_board", "MARKET_TYPE_REGULER");
  url.searchParams.set("investor_type", params.investorType);
  return url.toString();
}

function createMutableSide(): MutableBrokerFlowSide {
  return {
    value: 0,
    lot: 0,
    frequency: 0,
    avgPriceLotWeightedSum: 0,
    avgPriceLotWeight: 0,
    fallbackAvgPrice: 0,
  };
}

function createMutableDaily(params: {
  brokerCode: string;
  date: string;
  stockSymbol: string;
}): MutableBrokerFlowDaily {
  return {
    brokerCode: params.brokerCode,
    date: params.date,
    stockSymbol: params.stockSymbol,
    all: { buy: createMutableSide(), sell: createMutableSide() },
    foreign: { buy: createMutableSide(), sell: createMutableSide() },
  };
}

function getOrCreateDaily(
  byDateSymbol: Map<string, MutableBrokerFlowDaily>,
  params: {
    brokerCode: string;
    date: string;
    stockSymbol: string;
  },
) {
  const key = `${params.date}:${params.stockSymbol}`;
  let current = byDateSymbol.get(key);

  if (!current) {
    current = createMutableDaily(params);
    byDateSymbol.set(key, current);
  }

  return current;
}

function accumulateSide(target: MutableBrokerFlowSide, row: BrokerActivityRow) {
  const value = parseAbsoluteInteger(row.value);
  const lot = parseAbsoluteInteger(row.lot);
  const frequency = parseAbsoluteInteger(row.freq);
  const avgPrice = parseAbsoluteNumber(row.avg_price);

  target.value += value;
  target.lot += lot;
  target.frequency += frequency;

  if (avgPrice > 0 && lot > 0) {
    target.avgPriceLotWeightedSum += avgPrice * lot;
    target.avgPriceLotWeight += lot;
  } else if (avgPrice > 0 && target.avgPriceLotWeight === 0) {
    target.fallbackAvgPrice = avgPrice;
  }
}

function accumulateRows(params: {
  byDateSymbol: Map<string, MutableBrokerFlowDaily>;
  brokerCode: string;
  date: string;
  snapshot: BrokerSnapshotKey;
  side: BrokerActivitySide;
  rows: BrokerActivityRow[];
}) {
  for (const row of params.rows) {
    const stockSymbol = String(row.stock_code ?? "").trim().toUpperCase();
    if (!isValidEmitentSymbol(stockSymbol)) {
      continue;
    }

    const daily = getOrCreateDaily(params.byDateSymbol, {
      brokerCode: params.brokerCode,
      date: params.date,
      stockSymbol,
    });

    accumulateSide(daily[params.snapshot][params.side], row);
  }
}

function isEmptyBrokerActivityPayload(payload: BrokerActivityResponse) {
  const transactions = payload.data?.broker_activity_transaction;
  const buyRows = transactions?.brokers_buy ?? [];
  const sellRows = transactions?.brokers_sell ?? [];
  return buyRows.length === 0 && sellRows.length === 0;
}

async function collectBrokerSnapshot(params: {
  byDateSymbol: Map<string, MutableBrokerFlowDaily>;
  brokerCode: string;
  date: string;
  investorTypeApi: BrokerInvestorApiType;
  snapshotKey: BrokerSnapshotKey;
  token: string;
  fetchImpl: typeof fetch;
}) {
  let reachedEmptyPage = false;
  let fetchedPages = 0;
  let discoveredBrokerName: string | null = null;

  for (let page = 1; page <= MAX_BROKER_ACTIVITY_PAGES; page += 1) {
    const response = await fetchWithRetryOrThrow(
      buildBrokerActivityUrl({
        brokerCode: params.brokerCode,
        date: params.date,
        investorType: params.investorTypeApi,
        page,
      }),
      {
        headers: buildStockbitHeaders(params.token),
        cache: "no-store",
      },
      params.fetchImpl,
      `Broker activity fetch failed for ${params.brokerCode} ${params.date} ${params.investorTypeApi} page ${page}.`,
    );

    if (response.status === 401 || response.status === 403) {
      return { ok: false as const, error: "Invalid Stockbit token (Unauthorized)" };
    }

    const payload = (await response.json()) as BrokerActivityResponse;
    discoveredBrokerName = payload.data?.broker_name?.trim() ?? discoveredBrokerName ?? null;

    if (isEmptyBrokerActivityPayload(payload)) {
      reachedEmptyPage = true;
      break;
    }

    fetchedPages += 1;

    const transactions = payload.data?.broker_activity_transaction;
    accumulateRows({
      byDateSymbol: params.byDateSymbol,
      brokerCode: params.brokerCode,
      date: params.date,
      snapshot: params.snapshotKey,
      side: "buy",
      rows: transactions?.brokers_buy ?? [],
    });
    accumulateRows({
      byDateSymbol: params.byDateSymbol,
      brokerCode: params.brokerCode,
      date: params.date,
      snapshot: params.snapshotKey,
      side: "sell",
      rows: transactions?.brokers_sell ?? [],
    });
  }

  if (!reachedEmptyPage) {
    return {
      ok: false as const,
      error: `Broker activity pagination exceeded ${MAX_BROKER_ACTIVITY_PAGES} pages for ${params.brokerCode} ${params.date} ${params.investorTypeApi}.`,
    };
  }

  return {
    ok: true as const,
    fetchedPages,
    brokerName: discoveredBrokerName,
  };
}

function finalizeSide(side: MutableBrokerFlowSide) {
  const avgPrice = side.avgPriceLotWeight > 0
    ? side.avgPriceLotWeightedSum / side.avgPriceLotWeight
    : side.fallbackAvgPrice;

  return {
    value: BigInt(Math.round(side.value)),
    lot: BigInt(Math.round(side.lot)),
    frequency: Math.max(0, Math.round(side.frequency)),
    avgPrice,
  };
}

function finalizeDaily(payload: MutableBrokerFlowDaily): BrokerFlowDailyPayload {
  return {
    brokerCode: payload.brokerCode,
    date: payload.date,
    stockSymbol: payload.stockSymbol,
    all: {
      buy: finalizeSide(payload.all.buy),
      sell: finalizeSide(payload.all.sell),
    },
    foreign: {
      buy: finalizeSide(payload.foreign.buy),
      sell: finalizeSide(payload.foreign.sell),
    },
  };
}

function buildBrokerReference(params: {
  brokerCode: string;
  brokerName: string | null;
  lastSeenAt: Date;
}): BrokerReferenceInput | null {
  const name = params.brokerName?.trim();

  if (!name) {
    return null;
  }

  return {
    code: params.brokerCode,
    name,
    source: "stockbit",
    lastSeenAt: params.lastSeenAt,
    metadata: {
      refreshed_by: "broker_flow_collector",
    },
  };
}

export async function syncBroker(options: SyncBrokerOptions) {
  const brokerCode = options.brokerCode.trim().toUpperCase();
  const token = options.token.trim();

  if (!brokerCode) {
    return { ok: false as const, error: "Broker code is required." };
  }

  if (!token) {
    return { ok: false as const, error: "Authentication token required." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const requestedFetchDates = buildFetchDates({
    from: options.from,
    to: options.to,
    now,
  });

  if (requestedFetchDates.length === 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: "No valid weekdays in date range",
      brokerCode,
    };
  }

  const forceRewrite = options.forceRewrite ?? false;
  const existingTradeDates = forceRewrite
    ? []
    : await options.repositories.brokerFlow.listExistingTradeDates({
        brokerCode,
        tradeDates: requestedFetchDates,
      });
  const existingTradeDateSet = new Set(existingTradeDates);
  const fetchDates = forceRewrite
    ? requestedFetchDates
    : requestedFetchDates.filter((date) => !existingTradeDateSet.has(date));

  if (fetchDates.length === 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: "Selected window already imported.",
      brokerCode,
    };
  }

  const byDateSymbol = new Map<string, MutableBrokerFlowDaily>();
  let fetchedPages = 0;
  let discoveredBrokerName: string | null = null;
  const collectedAt = new Date();

  try {
    for (const date of fetchDates) {
      const [allSnapshotResult, foreignSnapshotResult] = await Promise.all([
        collectBrokerSnapshot({
          byDateSymbol,
          brokerCode,
          date,
          investorTypeApi: "INVESTOR_TYPE_ALL",
          snapshotKey: "all",
          token,
          fetchImpl,
        }),
        collectBrokerSnapshot({
          byDateSymbol,
          brokerCode,
          date,
          investorTypeApi: "INVESTOR_TYPE_FOREIGN",
          snapshotKey: "foreign",
          token,
          fetchImpl,
        }),
      ]);

      for (const snapshotResult of [allSnapshotResult, foreignSnapshotResult]) {
        if (!snapshotResult.ok) {
          return { ok: false as const, error: snapshotResult.error, brokerCode };
        }

        fetchedPages += snapshotResult.fetchedPages;
        discoveredBrokerName = discoveredBrokerName ?? snapshotResult.brokerName ?? null;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Broker collector failed unexpectedly.";
    return { ok: false as const, error: message, brokerCode };
  }

  const rows = Array.from(byDateSymbol.values())
    .map(finalizeDaily)
    .sort((left, right) =>
      left.date === right.date
        ? left.stockSymbol.localeCompare(right.stockSymbol)
        : String(left.date).localeCompare(String(right.date)),
    );

  if (rows.length === 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: "No data found for requested range",
      brokerCode,
    };
  }

  const discoveredSymbols = Array.from(new Set(rows.map((payload) => payload.stockSymbol)));
  if (discoveredSymbols.length > 0) {
    await options.repositories.reference.ensureStocks(discoveredSymbols);
  }

  const brokerReference = buildBrokerReference({
    brokerCode,
    brokerName: discoveredBrokerName,
    lastSeenAt: collectedAt,
  });

  if (brokerReference) {
    await options.repositories.reference.upsertBrokers([brokerReference]);
  }

  const datesToReplace = Array.from(new Set(rows.map((payload) => String(payload.date)))).sort();

  await options.repositories.brokerFlow.replaceBrokerWindow({
    brokerCode,
    tradeDates: datesToReplace,
    rows,
  });

  return {
    ok: true as const,
    brokerCode,
    brokerName: discoveredBrokerName,
    fetched: fetchedPages,
    rowsInserted: rows.length,
  };
}
