import type {
  BrokerReferenceInput,
  CorporateActionInput,
  DataPlatformRepositories,
  StockReferenceInput,
} from "@/features/data-platform/repositories";
import {
  buildStockbitHeaders,
  fetchWithRetryOrThrow,
  mapWithConcurrency,
  parseDateInput,
  retryCollectorTask,
  subtractUtcDays,
  toDateKey,
} from "@/features/collectors/shared/stockbit-collector";

const MAX_BROKER_ACTIVITY_PAGES = 20;
const STOCK_INFO_CONCURRENCY = 6;
const CORPORATE_ACTION_CONCURRENCY = 4;

type BrokerTopResponse = {
  data?:
    | Array<{
        code?: string;
        name?: string;
        investor_type?: string;
        group?: string;
        total_value?: string;
        total_frequency?: string;
      }>
    | {
        date?: {
          from?: string;
          to?: string;
          idx?: string;
        };
        list?: Array<{
          code?: string;
          name?: string;
          investor_type?: string;
          group?: string;
          total_value?: string;
          total_frequency?: string;
        }>;
      };
};

type BrokerActivityResponse = {
  data?: {
    broker_activity_transaction?: {
      brokers_buy?: BrokerActivityRow[];
      brokers_sell?: BrokerActivityRow[];
    };
  };
};

type BrokerActivityRow = {
  stock_code?: string;
  broker_code?: string;
  type?: string;
  date?: string;
  value?: number;
  lot?: number;
  avg_price?: number;
  freq?: number;
  company_detail?: {
    icon_url?: string;
    corpaction?: {
      active?: boolean;
      icon?: string;
      text?: string;
    };
    notation?: unknown[];
  };
};

type StockbitCompanyCatalog = {
  company_symbol?: string;
  catalog_name?: string;
  company_type?: string;
};

type StockbitCompanyInfo = {
  id?: string;
  name?: string;
  exchange?: string;
  country?: string;
  sector?: string;
  sub_sector?: string;
  status?: string;
  type_company?: string;
  tradeable?: number | boolean;
  symbol_2?: string;
  symbol_3?: string;
  indexes?: unknown[];
  indexes_data?: unknown[];
  catalogs?: unknown[];
  icon_url?: string;
  corp_action?: {
    active?: boolean;
    icon?: string;
    text?: string;
    detail?: unknown;
  };
  notation?: unknown[];
  created?: string;
  updated?: string;
  day_trade_multiplier?: string;
  day_trade_info?: unknown;
  trading_limit_info?: unknown;
  margin_info?: unknown;
};

type StockbitCompanyInfoResponse = {
  data?: StockbitCompanyInfo;
};

type StockbitCorporateActionResponse = {
  data?: Array<{
    action_type?: string;
    action_info?: Record<string, unknown>;
  }>;
};

export type SyncReferenceUniverseOptions = {
  token: string;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  brokerLimit?: number;
  repositories: Pick<DataPlatformRepositories, "reference">;
  onProgress?: (event: ReferenceSyncProgressEvent) => void;
};

export type ReferenceSyncProgressEvent =
  | {
      type: "batch_start";
      brokerCount: number;
      activityBrokerCount: number;
      brokerCodes: string[];
      activityBrokerCodes: string[];
      from: string;
      to: string;
    }
  | {
      type: "broker_activity_start";
      brokerCode: string;
      current: number;
      total: number;
    }
  | {
      type: "broker_activity_done";
      brokerCode: string;
      current: number;
      total: number;
      pagesFetched: number;
    }
  | {
      type: "stock_info_start";
      total: number;
      symbols: string[];
    }
  | {
      type: "stock_info_progress";
      symbol: string;
      current: number;
      total: number;
      enriched: boolean;
    };

function mapBrokerReference(
  row: {
    code?: string;
    name?: string;
    investor_type?: string;
    group?: string;
    total_value?: string;
    total_frequency?: string;
  },
  index: number,
  collectedAt: Date,
): BrokerReferenceInput | null {
  const code = String(row.code ?? "").trim().toUpperCase();
  const name = String(row.name ?? "").trim();
  if (!code || !name) {
    return null;
  }

  return {
    code,
    name,
    brokerGroup: row.group ?? null,
    investorType: row.investor_type ?? null,
    topRank: index + 1,
    lastSeenAt: collectedAt,
    source: "stockbit",
    metadata: {
      total_value: row.total_value ?? null,
      total_frequency: row.total_frequency ?? null,
    },
  };
}

function buildTopBrokersUrl() {
  return "https://exodus.stockbit.com/order-trade/broker/top?sort=TB_SORT_BY_TOTAL_VALUE&order=ORDER_BY_DESC&period=TB_PERIOD_LAST_1_DAY&market_type=MARKET_TYPE_ALL&eod_only=true";
}

function buildBrokerActivityUrl(params: { brokerCode: string; from: string; to: string; page: number }) {
  const url = new URL("https://exodus.stockbit.com/order-trade/broker/activity");
  url.searchParams.set("broker_code", params.brokerCode);
  url.searchParams.set("page", String(params.page));
  url.searchParams.set("from", params.from);
  url.searchParams.set("to", params.to);
  url.searchParams.set("transaction_type", "TRANSACTION_TYPE_NET");
  url.searchParams.set("market_board", "MARKET_TYPE_REGULER");
  url.searchParams.set("investor_type", "INVESTOR_TYPE_ALL");
  return url.toString();
}

function buildEmittenInfoUrl(symbol: string) {
  return `https://exodus.stockbit.com/emitten/${symbol}/info`;
}

function buildCorporateActionUrl(symbol: string) {
  return `https://exodus.stockbit.com/corpaction/${encodeURIComponent(symbol)}?limit=30`;
}

function isValidEmitentSymbol(symbol: string) {
  return /^[A-Z]{4}$/.test(symbol);
}

function normalizeText(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value
    .map((entry) => normalizeText(entry))
    .filter((entry): entry is string => Boolean(entry));
}

function normalizeCatalogs(value: unknown) {
  return Array.isArray(value) ? value.filter((entry) => isRecord(entry)) : [];
}

function extractListingBoard(catalogs: unknown[]) {
  for (const catalog of catalogs) {
    const row = catalog as StockbitCompanyCatalog;
    if (normalizeText(row.company_type) !== "listing-board") {
      continue;
    }

    return normalizeText(row.catalog_name) ?? normalizeText(row.company_symbol);
  }

  return null;
}

function toBooleanFlag(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "1" || normalized === "true") {
      return true;
    }
    if (normalized === "0" || normalized === "false") {
      return false;
    }
  }

  return fallback;
}

function extractTopBrokerRows(topPayload: BrokerTopResponse) {
  const payloadData = topPayload.data;

  if (Array.isArray(payloadData)) {
    return payloadData;
  }

  if (Array.isArray(payloadData?.list)) {
    return payloadData.list;
  }

  if (
    payloadData &&
    typeof payloadData === "object" &&
    "data" in payloadData &&
    Array.isArray((payloadData as { data?: unknown }).data)
  ) {
    return (payloadData as { data: Array<{
      code?: string;
      name?: string;
      investor_type?: string;
      group?: string;
      total_value?: string;
      total_frequency?: string;
    }> }).data;
  }

  return [];
}

async function fetchJsonOrThrow<T>(
  url: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<T> {
  const response = await fetchWithRetryOrThrow(
    url,
    {
      headers: buildStockbitHeaders(token),
      cache: "no-store",
    },
    fetchImpl,
    `Failed after retries: ${url}`,
  );

  if (response.status === 401 || response.status === 403) {
    throw new Error("Invalid Stockbit token (Unauthorized)");
  }

  return (await response.json()) as T;
}

function isEmptyBrokerActivityPayload(payload: BrokerActivityResponse) {
  const transactions = payload.data?.broker_activity_transaction;
  const buyRows = transactions?.brokers_buy ?? [];
  const sellRows = transactions?.brokers_sell ?? [];
  return buyRows.length === 0 && sellRows.length === 0;
}

export function extractStockUniverseFromActivities(
  activityPayloads: BrokerActivityResponse[],
  collectedAt: Date,
): StockReferenceInput[] {
  const rows = activityPayloads.flatMap((payload) => [
    ...(payload.data?.broker_activity_transaction?.brokers_buy ?? []),
    ...(payload.data?.broker_activity_transaction?.brokers_sell ?? []),
  ]);

  const bySymbol = new Map<string, StockReferenceInput>();

  for (const row of rows) {
    const symbol = String(row.stock_code ?? "").trim().toUpperCase();
    if (!isValidEmitentSymbol(symbol)) {
      continue;
    }

    const current = bySymbol.get(symbol);
    const nextMetadata = {
      broker_code: row.broker_code ?? null,
      broker_type: row.type ?? null,
      activity_date: row.date ?? null,
      value: row.value ?? null,
      lot: row.lot ?? null,
      avg_price: row.avg_price ?? null,
      frequency: row.freq ?? null,
    };

    if (!current) {
      bySymbol.set(symbol, {
        symbol,
        iconUrl: row.company_detail?.icon_url ?? null,
        corpactionActive: Boolean(row.company_detail?.corpaction?.active),
        corpaction: row.company_detail?.corpaction ?? null,
        notation: row.company_detail?.notation ?? [],
        lastSeenAt: collectedAt,
        source: "stockbit",
        metadata: nextMetadata,
      });
      continue;
    }

    current.iconUrl = current.iconUrl ?? row.company_detail?.icon_url ?? null;
    current.corpactionActive = current.corpactionActive || Boolean(row.company_detail?.corpaction?.active);
    current.corpaction = current.corpaction ?? row.company_detail?.corpaction ?? null;
    current.notation = Array.isArray(current.notation) && current.notation.length > 0
      ? current.notation
      : (row.company_detail?.notation ?? []);
    current.lastSeenAt = collectedAt;
  }

  return Array.from(bySymbol.values()).sort((left, right) => left.symbol.localeCompare(right.symbol));
}

function mergeStockReferenceWithInfo(
  stock: StockReferenceInput,
  payload: StockbitCompanyInfoResponse,
  collectedAt: Date,
): StockReferenceInput {
  const data = payload.data;
  if (!data) {
    return stock;
  }

  const catalogs = normalizeCatalogs(data.catalogs);
  const indexes = normalizeStringArray(data.indexes);
  const notation = Array.isArray(data.notation) ? data.notation : (stock.notation ?? []);
  const corpaction = isRecord(data.corp_action)
    ? (data.corp_action as Record<string, unknown>)
    : (stock.corpaction ?? null);
  const subSector = normalizeText(data.sub_sector) ?? stock.subSector ?? stock.industry ?? null;

  return {
    ...stock,
    name: normalizeText(data.name) ?? stock.name ?? null,
    exchange: normalizeText(data.exchange) ?? stock.exchange ?? "IDX",
    country: normalizeText(data.country) ?? stock.country ?? null,
    sector: normalizeText(data.sector) ?? stock.sector ?? null,
    industry: subSector ?? stock.industry ?? null,
    subSector,
    status: normalizeText(data.status) ?? stock.status ?? null,
    typeCompany: normalizeText(data.type_company) ?? stock.typeCompany ?? null,
    listingBoard: extractListingBoard(catalogs) ?? stock.listingBoard ?? null,
    isActive: data.status ? data.status === "STATUS_ACTIVE" : (stock.isActive ?? true),
    isTradeable: toBooleanFlag(data.tradeable, stock.isTradeable ?? true),
    stockbitCompanyId: normalizeText(data.id) ?? stock.stockbitCompanyId ?? null,
    iconUrl: normalizeText(data.icon_url) ?? stock.iconUrl ?? null,
    corpactionActive: Boolean(corpaction?.active) || Boolean(stock.corpactionActive),
    corpaction,
    notation,
    indexes: indexes.length > 0 ? indexes : (stock.indexes ?? []),
    catalogs: catalogs.length > 0 ? catalogs : (stock.catalogs ?? []),
    lastSeenAt: collectedAt,
    source: "stockbit",
    metadata: {
      ...(stock.metadata ?? {}),
      symbol_aliases: {
        secondary: normalizeText(data.symbol_2),
        tertiary: normalizeText(data.symbol_3),
      },
      indexes_data: Array.isArray(data.indexes_data) ? data.indexes_data : [],
      stockbit_created_at: normalizeText(data.created),
      stockbit_updated_at: normalizeText(data.updated),
      day_trade_multiplier: normalizeText(data.day_trade_multiplier),
      day_trade_info: isRecord(data.day_trade_info) ? data.day_trade_info : null,
      trading_limit_info: isRecord(data.trading_limit_info) ? data.trading_limit_info : null,
      margin_info: isRecord(data.margin_info) ? data.margin_info : null,
    },
  };
}

function normalizeCorporateActionEvents(params: {
  symbol: string;
  payload: StockbitCorporateActionResponse;
  collectedAt: Date;
}): CorporateActionInput[] {
  return (params.payload.data ?? []).flatMap((entry) => {
    const actionType = normalizeText(entry.action_type)?.toLowerCase();
    if (!actionType || !isRecord(entry.action_info)) return [];
    const action = entry.action_info[actionType];
    if (!isRecord(action)) return [];
    const sourceEventId = normalizeText(action[`${actionType}_id`]);
    const revision = normalizeText(action[`${actionType}_datahash`]);
    const eventKey = sourceEventId
      ? `stockbit:${actionType}:${sourceEventId}`
      : `stockbit:${actionType}:${params.symbol}:${revision ?? JSON.stringify(action)}`;
    const numeric = (value: unknown) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed !== 0 ? parsed : null;
    };
    const cashValue = numeric(action[`${actionType}_value`]);
    const ratioOld = numeric(action[`${actionType}_old`]) ?? numeric(action.stocksplit_old);
    const ratioNew = numeric(action[`${actionType}_new`]) ?? numeric(action.stocksplit_new);
    const adjustmentFactor = numeric(action[`${actionType}_factor`]) ?? numeric(action.stocksplit_factor);
    const subscriptionPrice = numeric(action[`${actionType}_price`]);

    return [{
      eventKey,
      stockSymbol: params.symbol,
      actionType,
      sourceEventId,
      active: toBooleanFlag(action[`${actionType}_active`]),
      announcementDate: normalizeText(action[`${actionType}_created`]),
      cumDate: normalizeText(action[`${actionType}_cumdate`]),
      exDate: normalizeText(action[`${actionType}_exdate`]),
      recordingDate: normalizeText(action[`${actionType}_recdate`]),
      paymentDate: normalizeText(action[`${actionType}_paydate`]),
      effectiveDate: normalizeText(action[`${actionType}_date`]) ?? normalizeText(action[`${actionType}_exdate`]),
      cashValue: cashValue !== null && Number.isFinite(cashValue) ? cashValue : null,
      currency: normalizeText(action[`${actionType}_currency`]),
      ratioOld,
      ratioNew,
      adjustmentFactor,
      subscriptionPrice,
      publishedAt: normalizeText(action[`${actionType}_created`]),
      sourceUpdatedAt: normalizeText(action[`${actionType}_lastupdate`]),
      availableAt: params.collectedAt,
      source: "stockbit",
      sourceRevision: revision,
      rawPayload: action,
    }];
  });
}

async function collectCorporateActions(options: {
  stocks: StockReferenceInput[];
  token: string;
  fetchImpl: typeof fetch;
  collectedAt: Date;
}) {
  const activeStocks = Array.from(new Map(
    options.stocks.filter((stock) => stock.corpactionActive).map((stock) => [stock.symbol, stock]),
  ).values());
  const results = await mapWithConcurrency(activeStocks, CORPORATE_ACTION_CONCURRENCY, async (stock) => {
    try {
      const payload = await fetchJsonOrThrow<StockbitCorporateActionResponse>(
        buildCorporateActionUrl(stock.symbol), options.token, options.fetchImpl,
      );
      return normalizeCorporateActionEvents({ symbol: stock.symbol, payload, collectedAt: options.collectedAt });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/unauthorized|invalid stockbit token/i.test(message)) throw error;
      return [];
    }
  });
  return results.flat();
}

async function enrichStocksWithInfo(options: {
  stocks: StockReferenceInput[];
  token: string;
  fetchImpl: typeof fetch;
  collectedAt: Date;
  onProgress?: (event: ReferenceSyncProgressEvent) => void;
}) {
  const failedSymbols: string[] = [];
  let processedCount = 0;

  const enrichedStocks = await mapWithConcurrency(
    options.stocks,
    STOCK_INFO_CONCURRENCY,
    async (stock) => {
      try {
        const payload = await fetchJsonOrThrow<StockbitCompanyInfoResponse>(
          buildEmittenInfoUrl(stock.symbol),
          options.token,
          options.fetchImpl,
        );

        const merged = mergeStockReferenceWithInfo(stock, payload, options.collectedAt);
        processedCount += 1;
        options.onProgress?.({
          type: "stock_info_progress",
          symbol: stock.symbol,
          current: processedCount,
          total: options.stocks.length,
          enriched: true,
        });

        return merged;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/unauthorized|invalid stockbit token/i.test(message)) {
          throw error;
        }

        failedSymbols.push(stock.symbol);
        processedCount += 1;
        options.onProgress?.({
          type: "stock_info_progress",
          symbol: stock.symbol,
          current: processedCount,
          total: options.stocks.length,
          enriched: false,
        });
        return stock;
      }
    },
  );

  return {
    stocks: enrichedStocks,
    enrichedCount: enrichedStocks.length - failedSymbols.length,
    failedSymbols: failedSymbols.sort((left, right) => left.localeCompare(right)),
  };
}

export async function syncReferenceUniverse(options: SyncReferenceUniverseOptions) {
  const token = options.token.trim();
  if (!token) {
    return { ok: false as const, error: "Authentication token required." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const to = options.to ? toDateKey(parseDateInput(options.to)) : toDateKey(subtractUtcDays(now, 1));
  const from = options.from ? toDateKey(parseDateInput(options.from)) : to;
  const brokerLimit = Math.max(1, Math.min(options.brokerLimit ?? 5, 10));
  const collectedAt = new Date();

  const topPayload = await fetchJsonOrThrow<BrokerTopResponse>(
    buildTopBrokersUrl(),
    token,
    fetchImpl,
  );

  const brokerRows = extractTopBrokerRows(topPayload);
  const brokerUniverse = brokerRows
    .map((row, index) => mapBrokerReference(row, index, collectedAt))
    .filter((row): row is BrokerReferenceInput => Boolean(row));
  const activityBrokers = brokerUniverse.slice(0, brokerLimit);
  options.onProgress?.({
    type: "batch_start",
    brokerCount: brokerUniverse.length,
    activityBrokerCount: activityBrokers.length,
    brokerCodes: brokerUniverse.map((broker) => broker.code),
    activityBrokerCodes: activityBrokers.map((broker) => broker.code),
    from,
    to,
  });

  const activityPayloads: BrokerActivityResponse[] = [];

  for (const [index, broker] of activityBrokers.entries()) {
    options.onProgress?.({
      type: "broker_activity_start",
      brokerCode: broker.code,
      current: index + 1,
      total: activityBrokers.length,
    });
    const brokerPayloads = await retryCollectorTask(
      async () => {
        const payloads: BrokerActivityResponse[] = [];

        for (let page = 1; page <= MAX_BROKER_ACTIVITY_PAGES; page += 1) {
          const payload = await fetchJsonOrThrow<BrokerActivityResponse>(
            buildBrokerActivityUrl({
              brokerCode: broker.code,
              from,
              to,
              page,
            }),
            token,
            fetchImpl,
          );

          if (isEmptyBrokerActivityPayload(payload)) {
            break;
          }

          payloads.push(payload);
        }

        return payloads;
      },
      {
        shouldRetry(error) {
          const message = error instanceof Error ? error.message : String(error);
          return !/unauthorized|invalid stockbit token/i.test(message);
        },
      },
    );

    activityPayloads.push(...brokerPayloads);
    options.onProgress?.({
      type: "broker_activity_done",
      brokerCode: broker.code,
      current: index + 1,
      total: activityBrokers.length,
      pagesFetched: brokerPayloads.length,
    });
  }

  const baseStocks = extractStockUniverseFromActivities(activityPayloads, collectedAt);
  options.onProgress?.({
    type: "stock_info_start",
    total: baseStocks.length,
    symbols: baseStocks.map((stock) => stock.symbol),
  });
  const stockInfoResult = await enrichStocksWithInfo({
    stocks: baseStocks,
    token,
    fetchImpl,
    collectedAt,
    onProgress: options.onProgress,
  });
  const stocks = stockInfoResult.stocks;
  const persistedActiveSymbols = await options.repositories.reference.listCorporateActionActiveSymbols?.() ?? [];
  const corporateActionStocks = Array.from(new Map([
    ...stocks.filter((stock) => stock.corpactionActive).map((stock) => [stock.symbol, stock] as const),
    ...persistedActiveSymbols.map((symbol) => [symbol, { symbol, corpactionActive: true } as StockReferenceInput] as const),
  ]).values());
  const corporateActions = await collectCorporateActions({
    stocks: corporateActionStocks,
    token,
    fetchImpl,
    collectedAt,
  });

  await options.repositories.reference.upsertBrokers(brokerUniverse);
  await options.repositories.reference.upsertStocks(stocks);
  await options.repositories.reference.upsertCorporateActions?.(corporateActions);

  return {
    ok: true as const,
    from,
    to,
    brokerCount: brokerUniverse.length,
    activityBrokerCount: activityBrokers.length,
    stockCount: stocks.length,
    stockInfoEnrichedCount: stockInfoResult.enrichedCount,
    stockInfoFailedCount: stockInfoResult.failedSymbols.length,
    stockInfoFailedSymbols: stockInfoResult.failedSymbols,
    corporateActionStockCount: new Set(corporateActions.map((action) => action.stockSymbol)).size,
    corporateActionEventCount: corporateActions.length,
    brokerCodes: brokerUniverse.map((broker) => broker.code),
    activityBrokerCodes: activityBrokers.map((broker) => broker.code),
    symbols: stocks.map((stock) => stock.symbol),
  };
}
