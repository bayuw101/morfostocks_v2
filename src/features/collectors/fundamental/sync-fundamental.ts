import type {
  DataPlatformRepositories,
  FundamentalCurrentState,
  FundamentalDividendHistoryInput,
  FundamentalRatioSeriesInput,
  FundamentalStatsCurrentInput,
} from "@/features/data-platform/repositories";
import {
  buildStockbitHeaders,
  fetchWithRetryOrThrow,
  retryCollectorTask,
  toJakartaDateKey,
} from "@/features/collectors/shared/stockbit-collector";

type KeyStatsResponse = {
  data?: {
    ratio_group?: Array<KeyStatsRatioGroup>;
    financial_year_parent?: {
      financial_year_groups?: KeyStatsFinancialItem[];
    };
    stats?: Record<string, unknown>;
    dividend_group?: {
      dividend_year_values?: Array<{
        period?: number | string;
        dividend?: string;
        ex_date?: string;
        payment_date?: string;
      }>;
    };
    financial_report_currency?: unknown;
  };
};

type KeyStatsFinancialItem = {
  fitem_name?: string;
  financial_year_values?: Array<{
    year?: string | number;
    period_values?: Array<{
      period?: string;
      quarter_value?: string;
      year?: string | number;
      is_new_update?: boolean;
    }>;
    annualised_value?: string;
    ttm_value?: string;
    is_new_update?: boolean;
    dividend?: string;
    payout_ratio?: string;
    dividend_yield?: string;
  }>;
  most_recent_quarter?: {
    date?: string;
    quarter?: string;
    is_new_update?: boolean;
  };
};

type KeyStatsRatioGroup = {
  ratio_name?: string;
  ratio_group_type?: string;
  fitems?: KeyStatsFinancialItem[];
};

export type SyncFundamentalOptions = {
  symbols: string[];
  token: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  repositories: Pick<DataPlatformRepositories, "reference" | "fundamental">;
  onProgress?: (event: SyncFundamentalsProgressEvent) => void;
};

export type SyncFundamentalsProgressEvent =
  | {
      type: "batch_start";
      total: number;
      symbols: string[];
      snapshotDate: string;
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
    }
  | {
      type: "symbol_done";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
      skipped?: boolean;
    }
  | {
      type: "symbol_error";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
      error: string;
    }
  | {
      type: "done";
      total: number;
      completed: number;
      successCount: number;
      skippedCount: number;
      errorCount: number;
      snapshotDate: string;
      results: Array<{ symbol: string; ok: boolean; error?: string; skipped?: boolean }>;
    };

function normalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => {
      const normalized = normalizeJsonValue(item);
      return normalized === undefined ? null : normalized;
    });
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .flatMap(([key, nestedValue]) => {
        const normalized = normalizeJsonValue(nestedValue);
        return normalized === undefined ? [] : [[key, normalized] as const];
      });

    return Object.fromEntries(entries);
  }

  return value;
}

function stableStringifyJson(value: unknown): string {
  return JSON.stringify(normalizeJsonValue(value));
}

function hasOwnProperty(value: object, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isFatalCollectorError(message: string) {
  return /unauthorized|invalid stockbit token/i.test(message);
}

function normalizeSymbols(symbols: string[]) {
  return Array.from(
    new Set(
      symbols
        .map((symbol) => symbol.trim().toUpperCase())
        .filter((symbol) => /^[A-Z]{4}$/.test(symbol)),
    ),
  );
}

function parseNumericText(input: string | undefined): { numeric: number | null; unit: string | null } {
  if (!input) {
    return { numeric: null, unit: null };
  }

  const trimmed = input.trim();
  if (!trimmed || trimmed === "-") {
    return { numeric: null, unit: null };
  }

  let unit: string | null = null;
  let normalized = trimmed.replaceAll(",", "");
  let multiplier = 1;

  const suffixMatch = normalized.match(/\s([TMBK])$/i);
  if (suffixMatch) {
    unit = suffixMatch[1].toUpperCase();
    normalized = normalized.replace(/\s[TMBK]$/i, "");
    multiplier =
      unit === "T" ? 1e12 :
      unit === "B" ? 1e9 :
      unit === "M" ? 1e6 :
      1e3;
  } else if (normalized.endsWith("%")) {
    unit = "%";
    normalized = normalized.slice(0, -1);
  }

  const negative = normalized.startsWith("(") && normalized.endsWith(")");
  if (negative) {
    normalized = normalized.slice(1, -1);
  }

  const numeric = Number(normalized);
  if (Number.isNaN(numeric)) {
    return { numeric: null, unit };
  }

  return { numeric: (negative ? -numeric : numeric) * multiplier, unit };
}

function buildDividendEventKey(input: {
  year: number;
  dividendText: string | null;
  exDateText: string | null;
  paymentDateText: string | null;
}) {
  return [
    input.year,
    input.exDateText && input.exDateText.trim() ? input.exDateText.trim() : "-",
    input.paymentDateText && input.paymentDateText.trim() ? input.paymentDateText.trim() : "-",
    input.dividendText && input.dividendText.trim() ? input.dividendText.trim() : "-",
  ].join("|");
}

export function mapKeyStatsPayloadToSeries(params: {
  symbol: string;
  snapshotDate: string;
  payload: KeyStatsResponse;
}) {
  const ratioSeries: FundamentalRatioSeriesInput[] = [];
  const dividendHistory: FundamentalDividendHistoryInput[] = [];
  const financialYearGroups = params.payload.data?.financial_year_parent?.financial_year_groups ?? [];
  const ratioGroups =
    params.payload.data?.ratio_group && params.payload.data.ratio_group.length > 0
      ? params.payload.data.ratio_group
      : financialYearGroups.length > 0
        ? [
            {
              ratio_name: "Financial Year",
              ratio_group_type: "FINANCIAL_YEAR_PARENT",
              fitems: financialYearGroups,
            } satisfies KeyStatsRatioGroup,
          ]
        : [];

  for (const group of ratioGroups) {
    const ratioGroupName = group.ratio_name?.trim() || "Unknown Group";
    const ratioGroupType = group.ratio_group_type?.trim() || null;

    for (const item of group.fitems ?? []) {
      const itemName = item.fitem_name?.trim() || "Unknown Item";
      const mostRecentQuarter = item.most_recent_quarter?.quarter?.trim() || null;
      const mostRecentQuarterDate = item.most_recent_quarter?.date?.trim() || null;

      for (const yearEntry of item.financial_year_values ?? []) {
        const fiscalYear = Number(yearEntry.year);
        if (!Number.isFinite(fiscalYear)) {
          continue;
        }

        for (const periodEntry of yearEntry.period_values ?? []) {
          const quarterValue = periodEntry.quarter_value?.trim() || null;
          const quarterNumeric = parseNumericText(quarterValue ?? undefined);

          ratioSeries.push({
            stock_symbol: params.symbol,
            snapshot_date: params.snapshotDate,
            ratio_group_name: ratioGroupName,
            ratio_group_type: ratioGroupType,
            item_name: itemName,
            fiscal_year: fiscalYear,
            fiscal_period: periodEntry.period?.trim() || "UNKNOWN",
            value_kind: "QUARTER",
            value_text: quarterValue,
            value_numeric: quarterNumeric.numeric,
            value_unit: quarterNumeric.unit,
            is_new_update: Boolean(periodEntry.is_new_update),
            most_recent_quarter: mostRecentQuarter,
            most_recent_quarter_date: mostRecentQuarterDate,
            metadata: JSON.stringify({
              source_year: periodEntry.year ?? yearEntry.year ?? null,
            }),
          });
        }

        for (const [valueKind, rawValue] of [
          ["ANNUALISED", yearEntry.annualised_value],
          ["TTM", yearEntry.ttm_value],
          ["DIVIDEND", yearEntry.dividend],
          ["PAYOUT_RATIO", yearEntry.payout_ratio],
          ["DIVIDEND_YIELD", yearEntry.dividend_yield],
        ] as const) {
          const parsed = parseNumericText(rawValue);
          ratioSeries.push({
            stock_symbol: params.symbol,
            snapshot_date: params.snapshotDate,
            ratio_group_name: ratioGroupName,
            ratio_group_type: ratioGroupType,
            item_name: itemName,
            fiscal_year: fiscalYear,
            fiscal_period: "FY",
            value_kind: valueKind,
            value_text: rawValue?.trim() || null,
            value_numeric: parsed.numeric,
            value_unit: parsed.unit,
            is_new_update: Boolean(yearEntry.is_new_update),
            most_recent_quarter: mostRecentQuarter,
            most_recent_quarter_date: mostRecentQuarterDate,
            metadata: "{}",
          });
        }
      }
    }
  }

  for (const dividend of params.payload.data?.dividend_group?.dividend_year_values ?? []) {
    const year = Number(dividend.period);
    if (!Number.isFinite(year)) {
      continue;
    }

    const dividendText = dividend.dividend?.trim() || null;
    const exDateText = dividend.ex_date?.trim() || null;
    const paymentDateText = dividend.payment_date?.trim() || null;
    const parsedDividend = parseNumericText(dividend.dividend);
    dividendHistory.push({
      stock_symbol: params.symbol,
      snapshot_date: params.snapshotDate,
      dividend_year: year,
      dividend_event_key: buildDividendEventKey({
        year,
        dividendText,
        exDateText,
        paymentDateText,
      }),
      dividend_text: dividendText,
      dividend_numeric: parsedDividend.numeric,
      ex_date_text: exDateText,
      payment_date_text: paymentDateText,
    });
  }

  const statsCurrent: FundamentalStatsCurrentInput = {
    stock_symbol: params.symbol,
    snapshot_date: params.snapshotDate,
    stats_json: JSON.stringify(params.payload.data?.stats ?? {}),
    dividend_group_json: JSON.stringify(params.payload.data?.dividend_group ?? {}),
    financial_report_currency_json: JSON.stringify(params.payload.data?.financial_report_currency ?? []),
  };

  return { ratioSeries, dividendHistory, statsCurrent };
}

function assertValidKeyStatsPayload(
  payload: KeyStatsResponse,
  currentState: FundamentalCurrentState | null,
  mapped: ReturnType<typeof mapKeyStatsPayloadToSeries>,
) {
  if (!payload.data || typeof payload.data !== "object") {
    throw new Error("Malformed KeyStats payload: data section is missing.");
  }

  const data = payload.data;
  const hasRatioSource =
    Array.isArray(data.ratio_group) ||
    Array.isArray(data.financial_year_parent?.financial_year_groups);
  const hasStatsSource = hasOwnProperty(data, "stats");
  const hasDividendSource = hasOwnProperty(data, "dividend_group");
  const hasCurrencySource = hasOwnProperty(data, "financial_report_currency");

  if (!hasRatioSource && !hasStatsSource && !hasDividendSource && !hasCurrencySource) {
    throw new Error("Malformed KeyStats payload: no recognized sections were returned.");
  }

  if ((currentState?.ratio_series_count ?? 0) > 0 && mapped.ratioSeries.length === 0) {
    throw new Error("Malformed KeyStats payload: ratio data unexpectedly empty.");
  }

  if ((currentState?.stats_current_count ?? 0) > 0 && !hasStatsSource) {
    throw new Error("Malformed KeyStats payload: stats section is missing.");
  }

  if ((currentState?.dividend_history_count ?? 0) > 0 && !hasDividendSource) {
    throw new Error("Malformed KeyStats payload: dividend section is missing.");
  }
}

async function fetchJsonOrThrow(
  url: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<KeyStatsResponse> {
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

  return (await response.json()) as KeyStatsResponse;
}

export async function syncFundamentals(options: SyncFundamentalOptions) {
  const token = options.token.trim();
  if (!token) {
    return { ok: false as const, error: "Authentication token required." };
  }

  const symbols = normalizeSymbols(options.symbols);
  if (symbols.length === 0) {
    return { ok: false as const, error: "At least one 4-letter stock symbol is required." };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const snapshotDate = toJakartaDateKey(options.now ?? new Date());
  const results: Array<{ symbol: string; ok: boolean; error?: string; skipped?: boolean }> = [];
  let successCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const total = symbols.length;

  options.onProgress?.({
    type: "batch_start",
    total,
    symbols,
    snapshotDate,
  });

  for (const [index, symbol] of symbols.entries()) {
    const current = index + 1;
    options.onProgress?.({
      type: "symbol_start",
      symbol,
      current,
      total,
      snapshotDate,
    });

    try {
      const symbolResult = await retryCollectorTask(
        async () => {
          const payload = await fetchJsonOrThrow(
            `https://exodus.stockbit.com/keystats/ratio/v1/${encodeURIComponent(symbol)}?year_limit=10`,
            token,
            fetchImpl,
          );

          const currentSnapshot =
            await options.repositories.fundamental.getCurrentKeyStatsState(symbol);
          const mapped = mapKeyStatsPayloadToSeries({
            symbol,
            snapshotDate,
            payload,
          });
          assertValidKeyStatsPayload(payload, currentSnapshot, mapped);
          const rawPayloadJson = stableStringifyJson(payload);
          const currentPayloadJson = currentSnapshot?.payload
            ? stableStringifyJson(currentSnapshot.payload)
            : null;
          const ratioSeriesAlreadyPresent =
            mapped.ratioSeries.length === 0 || (currentSnapshot?.ratio_series_count ?? 0) > 0;
          const dividendHistoryAlreadyPresent =
            mapped.dividendHistory.length === 0 || (currentSnapshot?.dividend_history_count ?? 0) > 0;
          const statsAlreadyPresent = (currentSnapshot?.stats_current_count ?? 0) > 0;
          const shouldSkipWrite =
            currentPayloadJson === rawPayloadJson &&
            ratioSeriesAlreadyPresent &&
            dividendHistoryAlreadyPresent &&
            statsAlreadyPresent;

          if (shouldSkipWrite) {
            return { skipped: true as const };
          }

          await options.repositories.reference.ensureStocks([symbol]);

          await options.repositories.fundamental.upsertKeyStatsCurrent({
            stockSymbol: symbol,
            snapshotDate,
            rawPayloadJson,
            ratioSeries: mapped.ratioSeries,
            statsCurrent: mapped.statsCurrent,
            dividendHistory: mapped.dividendHistory,
          });

          return { skipped: false as const };
        },
        {
          shouldRetry(error) {
            const message = error instanceof Error ? error.message : String(error);
            return !isFatalCollectorError(message);
          },
        },
      );

      results.push({ symbol, ok: true, skipped: symbolResult.skipped || undefined });
      if (symbolResult.skipped) {
        skippedCount += 1;
      } else {
        successCount += 1;
      }
      options.onProgress?.({
        type: "symbol_done",
        symbol,
        current,
        total,
        snapshotDate,
        skipped: symbolResult.skipped,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Fundamental sync failed.";
      results.push({
        symbol,
        ok: false,
        error: message,
      });
      errorCount += 1;
      options.onProgress?.({
        type: "symbol_error",
        symbol,
        current,
        total,
        snapshotDate,
        error: message,
      });
    }
  }

  const summary = {
    ok: errorCount === 0,
    snapshotDate,
    successCount,
    skippedCount,
    errorCount,
    results,
  };

  options.onProgress?.({
    type: "done",
    total,
    completed: results.length,
    successCount,
    skippedCount,
    errorCount,
    snapshotDate,
    results,
  });

  return summary;
}
