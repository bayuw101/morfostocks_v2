import { NextResponse } from "next/server";
import { createClickHouseExecutor, createPostgresExecutor, createRuntimeRepositories } from "@/features/data-platform/runtime";
import { parseSymbolsInput } from "@/features/collectors/shared/collector-ui";
import {
  buildBandarBiasChecks,
  resolveBandarShareSplit,
  scoreBandarSponsorship,
  type BandarBrokerCohortInput,
  type BandarDailySignalInput,
  type BandarTierSignalInput,
} from "@/features/bandar-sponsorship/score-bandar-sponsorship";
import type {
  BandarBrokerCohortRow,
  BandarLatestFootprint,
  BandarLatestFootprintRow,
  BandarSponsorshipDirection,
  BandarSponsorshipLens,
  BandarSponsorshipResponse,
  BandarTimelinePoint,
  BandarTierLadderRow,
} from "@/features/bandar-sponsorship/types";

export const dynamic = "force-dynamic";

type DailyFlowQueryRow = {
  trade_date: string;
  stock_symbol: string;
  aggressive_buy_value: string;
  aggressive_sell_value: string;
  passive_buy_value: string;
  passive_sell_value: string;
  total_net_value: string;
  bigplayer_net_value: string;
  retail_net_value: string;
  bigplayer_share_pct: number;
  retail_share_pct: number;
  bigplayer_vs_retail_direction: "ACCUM" | "DIST" | "NEUTRAL";
  total_sequences: number;
};

type TierFlowQueryRow = {
  stock_symbol: string;
  tier: number;
  aggressive_buy_value: string;
  aggressive_sell_value: string;
  passive_buy_value: string;
  passive_sell_value: string;
  net_value: string;
  net_direction: "BUY" | "SELL" | "NEUTRAL";
};

type LatestBrokerQueryRow = {
  stock_symbol: string;
  tier: number;
  side_scope: "aggressive" | "passive";
  action: "BUY" | "SELL";
  broker_code: string;
  frequency: number;
  lot: string;
  value: string;
};

type BrokerWindowAggregateRow = {
  stock_symbol: string;
  broker_code: string;
  active_days: number;
  buy_presence_days: number;
  sell_presence_days: number;
  aggressive_buy_value: string;
  aggressive_sell_value: string;
  passive_buy_value: string;
  passive_sell_value: string;
  latest_buy_value: string;
  latest_sell_value: string;
  latest_tier: number;
};

type StockMetadataRow = {
  symbol: string;
  name: string | null;
  icon_url: string | null;
};

type BrokerMetadataRow = {
  code: string;
  name: string | null;
};

type LatestCloseRow = {
  stock_symbol: string;
  last_price: number | null;
};

function normalizeDateKey(value: string) {
  return value.trim().slice(0, 10);
}

function normalizeTokens(values: string[], pattern: RegExp) {
  return Array.from(
    new Set(values.map((value) => value.trim().toUpperCase()).filter((value) => pattern.test(value))),
  );
}

function escapeClickHouseString(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function quoteString(value: string) {
  return `'${escapeClickHouseString(value)}'`;
}

function buildInClause(column: string, values: string[]) {
  if (values.length === 0) {
    return "";
  }

  return ` AND ${column} IN (${values.map((value) => quoteString(value)).join(", ")})`;
}

function toLens(value: string | null): BandarSponsorshipLens {
  if (value === "aggressive") {
    return "aggressive";
  }

  if (value === "confirmed") {
    return "confirmed";
  }

  return "balanced";
}

function toNumber(value: string | number | bigint | null | undefined) {
  if (typeof value === "bigint") {
    return Number(value);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return Number(value);
  }

  return 0;
}

function intersectFilters(primary: string[], secondary: string[] | null) {
  if (!secondary) {
    return primary;
  }

  if (primary.length === 0) {
    return secondary;
  }

  const secondarySet = new Set(secondary);
  return primary.filter((value) => secondarySet.has(value));
}

function buildEmptyResponse(params: {
  lens: BandarSponsorshipLens;
  from: string | null;
  to: string | null;
  availableDates?: string[];
}): BandarSponsorshipResponse {
  return {
    success: true,
    lens: params.lens,
    requestedWindow: {
      from: params.from,
      to: params.to,
    },
    availableDates: params.availableDates ?? [],
    asOfDate: null,
    summary: {
      matchedSymbols: 0,
      returnedSymbols: 0,
      focusSymbol: null,
      accumCount: 0,
      distCount: 0,
      watchCount: 0,
    },
    rows: [],
    detail: null,
  };
}

async function loadStockMetadataMap(symbols: string[]) {
  if (symbols.length === 0) {
    return new Map<string, { name: string | null; iconUrl: string | null }>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<StockMetadataRow>({
    text: `
      SELECT
        symbol,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name,
        NULLIF(TRIM(COALESCE(icon_url, '')), '') AS icon_url
      FROM app.stocks
      WHERE symbol = ANY($1::text[])
    `,
    values: [symbols],
  });

  return new Map(
    rows.map((row) => [
      row.symbol,
      {
        name: row.name,
        iconUrl: row.icon_url,
      },
    ]),
  );
}

async function loadBrokerMetadataMap(brokerCodes: string[]) {
  if (brokerCodes.length === 0) {
    return new Map<string, string | null>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<BrokerMetadataRow>({
    text: `
      SELECT
        code,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name
      FROM app.brokers
      WHERE code = ANY($1::text[])
    `,
    values: [brokerCodes],
  });

  return new Map(rows.map((row) => [row.code, row.name]));
}

async function loadLatestCloseMap(symbols: string[], asOfDate: string) {
  if (symbols.length === 0) {
    return new Map<string, number | null>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<LatestCloseRow>({
    text: `
      WITH grouped AS (
        SELECT
          "stock_symbol",
          "trading_date",
          MAX("close")::float8 AS "close"
        FROM "market"."daily_ohlc"
        WHERE "stock_symbol" = ANY($1::text[])
          AND "trading_date" <= $2::date
        GROUP BY "stock_symbol", "trading_date"
      ),
      ordered AS (
        SELECT
          "stock_symbol",
          "close" AS last_price,
          ROW_NUMBER() OVER (
            PARTITION BY "stock_symbol"
            ORDER BY "trading_date" DESC
          ) AS rn
        FROM grouped
      )
      SELECT
        "stock_symbol",
        last_price
      FROM ordered
      WHERE rn = 1
    `,
    values: [symbols, asOfDate],
  });

  return new Map(rows.map((row) => [row.stock_symbol, row.last_price]));
}

function mapDailyInput(
  row: DailyFlowQueryRow,
  dayChangePercentage: number | null,
): BandarDailySignalInput {
  return {
    tradeDate: row.trade_date,
    aggressiveBuyValue: row.aggressive_buy_value,
    aggressiveSellValue: row.aggressive_sell_value,
    passiveBuyValue: row.passive_buy_value,
    passiveSellValue: row.passive_sell_value,
    totalNetValue: row.total_net_value,
    bigplayerNetValue: row.bigplayer_net_value,
    retailNetValue: row.retail_net_value,
    bigplayerSharePct: Number(row.bigplayer_share_pct),
    retailSharePct: Number(row.retail_share_pct),
    bigplayerVsRetailDirection: row.bigplayer_vs_retail_direction,
    totalSequences: Number(row.total_sequences),
    dayChangePercentage,
  };
}

function mapTierInput(row: TierFlowQueryRow): BandarTierSignalInput {
  return {
    tier: row.tier,
    aggressiveBuyValue: row.aggressive_buy_value,
    aggressiveSellValue: row.aggressive_sell_value,
    passiveBuyValue: row.passive_buy_value,
    passiveSellValue: row.passive_sell_value,
    netValue: row.net_value,
  };
}

function mapBrokerCohortInput(row: BrokerWindowAggregateRow): BandarBrokerCohortInput {
  return {
    brokerCode: row.broker_code,
    activeDays: Number(row.active_days),
    buyPresenceDays: Number(row.buy_presence_days),
    sellPresenceDays: Number(row.sell_presence_days),
    aggressiveBuyValue: row.aggressive_buy_value,
    aggressiveSellValue: row.aggressive_sell_value,
    passiveBuyValue: row.passive_buy_value,
    passiveSellValue: row.passive_sell_value,
    latestBuyValue: row.latest_buy_value,
    latestSellValue: row.latest_sell_value,
    latestTier: row.latest_tier > 0 ? row.latest_tier : null,
  };
}

function buildLatestFootprint(
  latestRows: LatestBrokerQueryRow[],
  brokerMetadata: Map<string, string | null>,
): BandarLatestFootprint {
  const sortRows = (rows: BandarLatestFootprintRow[]) =>
    rows.sort((left, right) => toNumber(right.value) - toNumber(left.value)).slice(0, 8);

  const mapRows = (
    sideScope: LatestBrokerQueryRow["side_scope"],
    action: LatestBrokerQueryRow["action"],
  ) =>
    latestRows
      .filter((row) => row.side_scope === sideScope && row.action === action)
      .map((row) => ({
        brokerCode: row.broker_code,
        brokerName: brokerMetadata.get(row.broker_code) ?? null,
        tier: row.tier,
        frequency: Number(row.frequency),
        lot: row.lot,
        value: row.value,
      }));

  return {
    aggressiveBuy: sortRows(mapRows("aggressive", "BUY")),
    aggressiveSell: sortRows(mapRows("aggressive", "SELL")),
    passiveBuy: sortRows(mapRows("passive", "BUY")),
    passiveSell: sortRows(mapRows("passive", "SELL")),
  };
}

function buildCohortRows(params: {
  direction: BandarSponsorshipDirection;
  cohortInputs: BandarBrokerCohortInput[];
  brokerMetadata: Map<string, string | null>;
}): BandarBrokerCohortRow[] {
  const rows = params.cohortInputs.map((row) => {
    const aggressiveBuyValue = row.aggressiveBuyValue.toString();
    const aggressiveSellValue = row.aggressiveSellValue.toString();
    const passiveBuyValue = row.passiveBuyValue.toString();
    const passiveSellValue = row.passiveSellValue.toString();
    const latestBuyValue = row.latestBuyValue.toString();
    const latestSellValue = row.latestSellValue.toString();
    const buyTotal = toNumber(row.aggressiveBuyValue) + toNumber(row.passiveBuyValue);
    const sellTotal = toNumber(row.aggressiveSellValue) + toNumber(row.passiveSellValue);
    const supportValue = params.direction === "DIST" ? sellTotal : buyTotal;
    const counterValue = params.direction === "DIST" ? buyTotal : sellTotal;
    const biasLabel =
      supportValue > counterValue
        ? ("SUPPORT" as const)
        : counterValue > supportValue
          ? ("COUNTER" as const)
          : ("MIXED" as const);

    return {
      brokerCode: row.brokerCode,
      brokerName: params.brokerMetadata.get(row.brokerCode) ?? null,
      supportDays: params.direction === "DIST" ? row.sellPresenceDays : row.buyPresenceDays,
      counterDays: params.direction === "DIST" ? row.buyPresenceDays : row.sellPresenceDays,
      activeDays: row.activeDays,
      currentPresence:
        params.direction === "DIST"
          ? toNumber(row.latestSellValue) > 0
          : toNumber(row.latestBuyValue) > 0,
      latestTier: row.latestTier,
      biasLabel,
      supportValue: String(params.direction === "DIST" ? sellTotal : buyTotal),
      counterValue: String(params.direction === "DIST" ? buyTotal : sellTotal),
      aggressiveBuyValue,
      aggressiveSellValue,
      passiveBuyValue,
      passiveSellValue,
      latestBuyValue,
      latestSellValue,
    };
  });

  return rows
    .sort((left, right) => {
      const supportDifference = toNumber(right.supportValue) - toNumber(left.supportValue);
      if (supportDifference !== 0) {
        return supportDifference;
      }

      return right.supportDays - left.supportDays;
    })
    .slice(0, 12);
}

function buildTimeline(
  history: BandarDailySignalInput[],
): BandarTimelinePoint[] {
  return history.slice(0, 10).map((point) => {
    const shareSplit = resolveBandarShareSplit(point);

    return {
      tradeDate: point.tradeDate,
      sponsorDirection:
        point.bigplayerVsRetailDirection === "ACCUM"
          ? "ACCUM"
          : point.bigplayerVsRetailDirection === "DIST"
            ? "DIST"
            : toNumber(point.bigplayerNetValue) > 0
              ? "ACCUM"
              : toNumber(point.bigplayerNetValue) < 0
                ? "DIST"
                : "NEUTRAL",
      bigplayerNetValue: String(point.bigplayerNetValue),
      retailNetValue: String(point.retailNetValue),
      bigplayerSharePct: shareSplit.bigplayerSharePct,
      retailSharePct: shareSplit.retailSharePct,
      shareSplitSource: shareSplit.shareSplitSource,
      dayChangePercentage: point.dayChangePercentage,
    };
  });
}

function buildNarrative(row: BandarSponsorshipResponse["rows"][number]) {
  const reasonText = row.reasons.join(" • ");
  if (row.warnings.length === 0) {
    return reasonText;
  }

  if (!reasonText) {
    return `Waspadai ${row.warnings.join(" • ").toLowerCase()}.`;
  }

  return `${reasonText}. Watch: ${row.warnings.join(" • ").toLowerCase()}.`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from")?.trim() || null;
  const to = searchParams.get("to")?.trim() || null;
  const focusSymbol = searchParams.get("focusSymbol")?.trim().toUpperCase() || null;
  const lens = toLens(searchParams.get("lens"));
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "150"), 1), 500);

  const requestedSymbols = normalizeTokens(
    parseSymbolsInput(searchParams.get("stockSymbols") ?? ""),
    /^[A-Z0-9._-]{1,12}$/,
  );
  const requestedBrokerCodes = normalizeTokens(
    parseSymbolsInput(searchParams.get("brokerCodes") ?? ""),
    /^[A-Z0-9]{1,8}$/,
  );

  const clickhouse = createClickHouseExecutor();
  const repositories = createRuntimeRepositories();

  const availableDateRows = await clickhouse.query<{ trade_date: string }>(`
    SELECT DISTINCT trade_date
    FROM analytics.trade_flow_daily
    WHERE 1 = 1
    ${from ? `AND trade_date >= toDate(${quoteString(normalizeDateKey(from))})` : ""}
    ${to ? `AND trade_date <= toDate(${quoteString(normalizeDateKey(to))})` : ""}
    ORDER BY trade_date ASC
    LIMIT 260
  `);

  const availableDates = availableDateRows.map((row) => row.trade_date).sort((left, right) => left.localeCompare(right));
  const asOfDate = availableDates.at(-1) ?? null;

  if (!asOfDate) {
    return NextResponse.json(buildEmptyResponse({ lens, from, to, availableDates }));
  }

  const historyFromDate = from ?? availableDates[Math.max(0, availableDates.length - 20)] ?? asOfDate;

  let brokerFilteredSymbols: string[] | null = null;
  if (requestedBrokerCodes.length > 0) {
    const brokerSymbolRows = await clickhouse.query<{ stock_symbol: string }>(`
      SELECT DISTINCT stock_symbol
      FROM analytics.trade_flow_tier_broker_daily
      WHERE trade_date >= toDate(${quoteString(historyFromDate)})
        AND trade_date <= toDate(${quoteString(asOfDate)})
        AND tier <= 6
        ${buildInClause("broker_code", requestedBrokerCodes)}
      ORDER BY stock_symbol ASC
    `);

    brokerFilteredSymbols = brokerSymbolRows.map((row) => row.stock_symbol);
  }

  const effectiveSymbolFilter = intersectFilters(requestedSymbols, brokerFilteredSymbols);
  if (brokerFilteredSymbols && effectiveSymbolFilter.length === 0) {
    return NextResponse.json(buildEmptyResponse({ lens, from, to, availableDates }));
  }

  const candidateLimit =
    effectiveSymbolFilter.length > 0
      ? Math.min(Math.max(effectiveSymbolFilter.length, limit), 600)
      : Math.min(Math.max(limit * 4, 180), 500);

  const candidateRows = await clickhouse.query<DailyFlowQueryRow>(`
    SELECT
      daily.trade_date,
      daily.stock_symbol,
      toString(daily.aggressive_buy_value) AS aggressive_buy_value,
      toString(daily.aggressive_sell_value) AS aggressive_sell_value,
      toString(daily.passive_buy_value) AS passive_buy_value,
      toString(daily.passive_sell_value) AS passive_sell_value,
      toString(daily.total_net_value) AS total_net_value,
      toString(daily.bigplayer_net_value) AS bigplayer_net_value,
      toString(daily.retail_net_value) AS retail_net_value,
      daily.bigplayer_share_pct,
      daily.retail_share_pct,
      CAST(daily.bigplayer_vs_retail_direction, 'String') AS bigplayer_vs_retail_direction,
      daily.total_sequences
    FROM analytics.trade_flow_daily AS daily
    WHERE daily.trade_date = toDate(${quoteString(asOfDate)})
    ${buildInClause("daily.stock_symbol", effectiveSymbolFilter)}
    ORDER BY
      abs(toInt64(daily.bigplayer_net_value)) DESC,
      daily.bigplayer_share_pct DESC,
      abs(toInt64(daily.total_net_value)) DESC
    LIMIT ${candidateLimit}
  `);

  if (candidateRows.length === 0) {
    return NextResponse.json(buildEmptyResponse({ lens, from, to, availableDates }));
  }

  const candidateSymbols = candidateRows.map((row) => row.stock_symbol);

  const [
    historyRows,
    tierRows,
    latestBrokerRows,
    cohortRows,
    stockMetadataMap,
    latestCloseMap,
    windowPriceChanges,
    dailyPriceChanges,
  ] = await Promise.all([
    clickhouse.query<DailyFlowQueryRow>(`
      SELECT
        trade_date,
        stock_symbol,
        toString(aggressive_buy_value) AS aggressive_buy_value,
        toString(aggressive_sell_value) AS aggressive_sell_value,
        toString(passive_buy_value) AS passive_buy_value,
        toString(passive_sell_value) AS passive_sell_value,
        toString(total_net_value) AS total_net_value,
        toString(bigplayer_net_value) AS bigplayer_net_value,
        toString(retail_net_value) AS retail_net_value,
        bigplayer_share_pct,
        retail_share_pct,
        CAST(bigplayer_vs_retail_direction, 'String') AS bigplayer_vs_retail_direction,
        total_sequences
      FROM analytics.trade_flow_daily
      WHERE trade_date >= toDate(${quoteString(historyFromDate)})
        AND trade_date <= toDate(${quoteString(asOfDate)})
        ${buildInClause("stock_symbol", candidateSymbols)}
      ORDER BY stock_symbol ASC, trade_date DESC
    `),
    clickhouse.query<TierFlowQueryRow>(`
      SELECT
        stock_symbol,
        tier,
        toString(aggressive_buy_value) AS aggressive_buy_value,
        toString(aggressive_sell_value) AS aggressive_sell_value,
        toString(passive_buy_value) AS passive_buy_value,
        toString(passive_sell_value) AS passive_sell_value,
        toString(net_value) AS net_value,
        CAST(net_direction, 'String') AS net_direction
      FROM analytics.trade_flow_tier_daily
      WHERE trade_date = toDate(${quoteString(asOfDate)})
        ${buildInClause("stock_symbol", candidateSymbols)}
      ORDER BY stock_symbol ASC, tier ASC
    `),
    clickhouse.query<LatestBrokerQueryRow>(`
      SELECT
        tier_broker.stock_symbol,
        tier_broker.tier,
        CAST(tier_broker.side_scope, 'String') AS side_scope,
        CAST(tier_broker.action, 'String') AS action,
        tier_broker.broker_code,
        sum(toUInt64(tier_broker.frequency)) AS frequency,
        toString(sum(toUInt64(tier_broker.lot))) AS lot,
        toString(sum(toUInt64(tier_broker.value))) AS value
      FROM analytics.trade_flow_tier_broker_daily AS tier_broker
      WHERE tier_broker.trade_date = toDate(${quoteString(asOfDate)})
        AND tier_broker.tier <= 6
        ${buildInClause("tier_broker.stock_symbol", candidateSymbols)}
      GROUP BY tier_broker.stock_symbol, tier_broker.tier, tier_broker.side_scope, tier_broker.action, tier_broker.broker_code
      HAVING sum(toUInt64(tier_broker.value)) > 0
      ORDER BY
        tier_broker.stock_symbol ASC,
        tier_broker.tier ASC,
        tier_broker.side_scope ASC,
        tier_broker.action ASC,
        sum(toUInt64(tier_broker.value)) DESC
    `),
    clickhouse.query<BrokerWindowAggregateRow>(`
      SELECT
        broker_daily.stock_symbol,
        broker_daily.broker_code,
        countDistinct(broker_daily.trade_date) AS active_days,
        countDistinctIf(
          broker_daily.trade_date,
          broker_daily.tier <= 6
          AND ((broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'BUY') OR (broker_daily.side_scope = 'passive' AND broker_daily.action = 'BUY'))
          AND toInt64(broker_daily.value) > 0
        ) AS buy_presence_days,
        countDistinctIf(
          broker_daily.trade_date,
          broker_daily.tier <= 6
          AND ((broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'SELL') OR (broker_daily.side_scope = 'passive' AND broker_daily.action = 'SELL'))
          AND toInt64(broker_daily.value) > 0
        ) AS sell_presence_days,
        toString(sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'BUY')) AS aggressive_buy_value,
        toString(sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'SELL')) AS aggressive_sell_value,
        toString(sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'passive' AND broker_daily.action = 'BUY')) AS passive_buy_value,
        toString(sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'passive' AND broker_daily.action = 'SELL')) AS passive_sell_value,
        toString(sumIf(
          toUInt64(broker_daily.value),
          broker_daily.trade_date = toDate(${quoteString(asOfDate)})
          AND broker_daily.tier <= 6
          AND ((broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'BUY') OR (broker_daily.side_scope = 'passive' AND broker_daily.action = 'BUY'))
        )) AS latest_buy_value,
        toString(sumIf(
          toUInt64(broker_daily.value),
          broker_daily.trade_date = toDate(${quoteString(asOfDate)})
          AND broker_daily.tier <= 6
          AND ((broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'SELL') OR (broker_daily.side_scope = 'passive' AND broker_daily.action = 'SELL'))
        )) AS latest_sell_value,
        maxIf(
          broker_daily.tier,
          broker_daily.trade_date = toDate(${quoteString(asOfDate)})
          AND broker_daily.tier <= 6
          AND toInt64(broker_daily.value) > 0
        ) AS latest_tier
      FROM analytics.trade_flow_tier_broker_daily AS broker_daily
      WHERE broker_daily.trade_date >= toDate(${quoteString(historyFromDate)})
        AND broker_daily.trade_date <= toDate(${quoteString(asOfDate)})
        ${buildInClause("broker_daily.stock_symbol", candidateSymbols)}
      GROUP BY broker_daily.stock_symbol, broker_daily.broker_code
      HAVING
        (sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'BUY') +
        sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'aggressive' AND broker_daily.action = 'SELL') +
        sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'passive' AND broker_daily.action = 'BUY') +
        sumIf(toUInt64(broker_daily.value), broker_daily.tier <= 6 AND broker_daily.side_scope = 'passive' AND broker_daily.action = 'SELL')) > 0
      ORDER BY broker_daily.stock_symbol ASC, broker_daily.broker_code ASC
    `),
    loadStockMetadataMap(candidateSymbols),
    loadLatestCloseMap(candidateSymbols, asOfDate),
    repositories.ohlcRead.getWindowPriceChanges({
      symbols: candidateSymbols,
      from: historyFromDate,
      to: asOfDate,
    }),
    repositories.ohlcRead.getDailyPriceChanges({
      symbols: candidateSymbols,
      from: historyFromDate,
      to: asOfDate,
    }),
  ]);

  const priceChangeByKey = new Map(
    dailyPriceChanges.map((row) => [`${row.stock_symbol}|${row.trading_date}`, row.change_percentage]),
  );
  const windowChangeMap = new Map(
    windowPriceChanges.map((row) => [row.stock_symbol, row.change_percentage]),
  );

  const historyBySymbol = new Map<string, BandarDailySignalInput[]>();
  for (const row of historyRows) {
    const key = row.stock_symbol;
    const next = historyBySymbol.get(key) ?? [];
    next.push(
      mapDailyInput(
        row,
        priceChangeByKey.get(`${row.stock_symbol}|${row.trade_date}`) ?? null,
      ),
    );
    historyBySymbol.set(key, next);
  }

  const tiersBySymbol = new Map<string, BandarTierSignalInput[]>();
  const tierLadderBySymbol = new Map<string, BandarTierLadderRow[]>();
  for (const row of tierRows) {
    const mapped = mapTierInput(row);
    const tierInputs = tiersBySymbol.get(row.stock_symbol) ?? [];
    tierInputs.push(mapped);
    tiersBySymbol.set(row.stock_symbol, tierInputs);

    const ladderRows = tierLadderBySymbol.get(row.stock_symbol) ?? [];
    ladderRows.push({
      tier: row.tier,
      aggressiveBuyValue: row.aggressive_buy_value,
      aggressiveSellValue: row.aggressive_sell_value,
      passiveBuyValue: row.passive_buy_value,
      passiveSellValue: row.passive_sell_value,
      netValue: row.net_value,
      netDirection: row.net_direction,
    });
    tierLadderBySymbol.set(row.stock_symbol, ladderRows);
  }

  const latestBrokerRowsBySymbol = new Map<string, LatestBrokerQueryRow[]>();
  for (const row of latestBrokerRows) {
    const current = latestBrokerRowsBySymbol.get(row.stock_symbol) ?? [];
    current.push(row);
    latestBrokerRowsBySymbol.set(row.stock_symbol, current);
  }

  const cohortBySymbol = new Map<string, BandarBrokerCohortInput[]>();
  for (const row of cohortRows) {
    const current = cohortBySymbol.get(row.stock_symbol) ?? [];
    current.push(mapBrokerCohortInput(row));
    cohortBySymbol.set(row.stock_symbol, current);
  }

  const scoredRows = candidateRows.map((row) => {
    const stockMeta = stockMetadataMap.get(row.stock_symbol);
    const history = historyBySymbol.get(row.stock_symbol) ?? [];

    return scoreBandarSponsorship({
      stockSymbol: row.stock_symbol,
      stockName: stockMeta?.name ?? null,
      stockIconUrl: stockMeta?.iconUrl ?? null,
      lens,
      latestDaily: mapDailyInput(
        row,
        priceChangeByKey.get(`${row.stock_symbol}|${row.trade_date}`) ?? null,
      ),
      history,
      tiers: tiersBySymbol.get(row.stock_symbol) ?? [],
      brokerCohorts: cohortBySymbol.get(row.stock_symbol) ?? [],
      lastPrice: latestCloseMap.get(row.stock_symbol) ?? null,
      windowChangePercentage: windowChangeMap.get(row.stock_symbol) ?? null,
    });
  });

  scoredRows.sort((left, right) => {
    if (right.rankScore !== left.rankScore) {
      return right.rankScore - left.rankScore;
    }

    if (right.sponsorScore !== left.sponsorScore) {
      return right.sponsorScore - left.sponsorScore;
    }

    return Math.abs(toNumber(right.bigplayerNetValue)) - Math.abs(toNumber(left.bigplayerNetValue));
  });

  const rows = scoredRows.slice(0, limit);
  const resolvedFocusSymbol =
    rows.find((row) => row.stockSymbol === focusSymbol)?.stockSymbol ??
    rows[0]?.stockSymbol ??
    null;
  const selectedRow = rows.find((row) => row.stockSymbol === resolvedFocusSymbol) ?? null;

  let detail: BandarSponsorshipResponse["detail"] = null;
  if (selectedRow) {
    const selectedLatestBrokerRows = latestBrokerRowsBySymbol.get(selectedRow.stockSymbol) ?? [];
    const selectedCohorts = cohortBySymbol.get(selectedRow.stockSymbol) ?? [];
    const detailBrokerCodes = Array.from(
      new Set([
        ...selectedLatestBrokerRows.map((row) => row.broker_code),
        ...selectedCohorts.map((row) => row.brokerCode),
      ]),
    );
    const brokerMetadataMap = await loadBrokerMetadataMap(detailBrokerCodes);

    detail = {
      stockSymbol: selectedRow.stockSymbol,
      narrative: buildNarrative(selectedRow),
      row: selectedRow,
      timeline: buildTimeline(historyBySymbol.get(selectedRow.stockSymbol) ?? []),
      tierLadder: tierLadderBySymbol.get(selectedRow.stockSymbol) ?? [],
      latestFootprint: buildLatestFootprint(selectedLatestBrokerRows, brokerMetadataMap),
      brokerCohorts: buildCohortRows({
        direction: selectedRow.sponsorDirection,
        cohortInputs: selectedCohorts,
        brokerMetadata: brokerMetadataMap,
      }),
      biasChecks: buildBandarBiasChecks(selectedRow),
    };
  }

  return NextResponse.json<BandarSponsorshipResponse>({
    success: true,
    lens,
    requestedWindow: {
      from,
      to,
    },
    availableDates,
    asOfDate,
    summary: {
      matchedSymbols: scoredRows.length,
      returnedSymbols: rows.length,
      focusSymbol: resolvedFocusSymbol,
      accumCount: rows.filter((row) => row.sponsorDirection === "ACCUM").length,
      distCount: rows.filter((row) => row.sponsorDirection === "DIST").length,
      watchCount: rows.filter((row) => row.trapRiskScore >= 55).length,
    },
    rows,
    detail,
  });
}
