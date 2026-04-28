import "server-only";

import { createClickHouseExecutor, createPostgresExecutor, createRuntimeRepositories } from "@/features/data-platform/runtime";
import { buildFundamentalSummary } from "@/features/stock-detail/fundamental-summary";
import type {
  StockDetailBrokerHistoryDay,
  StockDetailOhlcBar,
  StockDetailSnapshot,
  StockDetailTradeFlowSnapshot,
} from "@/features/stock-detail/types";

type StockRow = {
  symbol: string;
  name: string | null;
  exchange: string | null;
  sector: string | null;
  sub_sector: string | null;
  listing_board: string | null;
  country: string | null;
  status: string | null;
  type_company: string | null;
  is_tradeable: boolean;
  icon_url: string | null;
};

type OhlcRow = {
  trading_date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: string;
  value: string;
  net_foreign: string;
};

type FundamentalRow = {
  snapshot_date: string | null;
  payload: unknown;
};

type BrokerHistoryRow = {
  trade_date: string;
  broker_code: string;
  all_daily_net_value: string;
  all_daily_net_lot: string;
  all_daily_buy_frequency: string;
  all_daily_sell_frequency: string;
  foreign_daily_net_value: string;
  foreign_daily_net_lot: string;
  foreign_daily_buy_frequency: string;
  foreign_daily_sell_frequency: string;
};

function normalizeSymbol(value: string) {
  return value.trim().toUpperCase();
}

function escapeClickHouseString(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function quoteClickHouseString(value: string) {
  return `'${escapeClickHouseString(value)}'`;
}

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) {
    return 0;
  }

  return typeof value === "number" ? value : Number(value);
}

function buildBrokerHistory(rows: BrokerHistoryRow[], scope: "all" | "foreign") {
  const byDate = new Map<string, StockDetailBrokerHistoryDay>();

  for (const row of rows) {
    const day = byDate.get(row.trade_date) ?? {
      date: row.trade_date,
      brokerValues: {},
      brokerLots: {},
      totalNetValue: 0,
      totalNetLot: 0,
      totalBuyFrequency: 0,
      totalSellFrequency: 0,
    };

    const dailyNetValue = Number(scope === "foreign" ? row.foreign_daily_net_value : row.all_daily_net_value);
    const dailyNetLot = Number(scope === "foreign" ? row.foreign_daily_net_lot : row.all_daily_net_lot);
    const dailyBuyFrequency = Number(
      scope === "foreign" ? row.foreign_daily_buy_frequency : row.all_daily_buy_frequency,
    );
    const dailySellFrequency = Number(
      scope === "foreign" ? row.foreign_daily_sell_frequency : row.all_daily_sell_frequency,
    );

    if (dailyNetValue !== 0 || dailyNetLot !== 0) {
      day.brokerValues[row.broker_code] = dailyNetValue;
      day.brokerLots[row.broker_code] = dailyNetLot;
      day.totalNetValue += dailyNetValue;
      day.totalNetLot += dailyNetLot;
    }

    day.totalBuyFrequency += dailyBuyFrequency;
    day.totalSellFrequency += dailySellFrequency;
    byDate.set(row.trade_date, day);
  }

  return Array.from(byDate.values()).sort((left, right) => left.date.localeCompare(right.date));
}

export async function getStockDetailSnapshot(rawSymbol: string): Promise<StockDetailSnapshot | null> {
  const symbol = normalizeSymbol(rawSymbol);
  if (!/^[A-Z0-9._-]{1,12}$/.test(symbol)) {
    return null;
  }

  const postgres = createPostgresExecutor();
  const clickhouse = createClickHouseExecutor();
  const repositories = createRuntimeRepositories();

  const [stockRows, ohlcRows, fundamentalRows, brokerHistoryRows, tradeFlowRows] =
    await Promise.all([
      postgres.query<StockRow>({
        text: `
          SELECT
            symbol,
            NULLIF(TRIM(COALESCE(name, '')), '') AS name,
            NULLIF(TRIM(COALESCE(exchange, '')), '') AS exchange,
            NULLIF(TRIM(COALESCE(sector, '')), '') AS sector,
            NULLIF(TRIM(COALESCE(sub_sector, '')), '') AS sub_sector,
            NULLIF(TRIM(COALESCE(listing_board, '')), '') AS listing_board,
            NULLIF(TRIM(COALESCE(country, '')), '') AS country,
            NULLIF(TRIM(COALESCE(status, '')), '') AS status,
            NULLIF(TRIM(COALESCE(type_company, '')), '') AS type_company,
            COALESCE(is_tradeable, TRUE) AS is_tradeable,
            NULLIF(TRIM(COALESCE(icon_url, '')), '') AS icon_url
          FROM app.stocks
          WHERE symbol = $1
          LIMIT 1
        `,
        values: [symbol],
      }),
      postgres.query<OhlcRow>({
        text: `
          SELECT
            daily.trading_date::text AS trading_date,
            daily.open,
            daily.high,
            daily.low,
            daily.close,
            daily.volume::text AS volume,
            daily.value::text AS value,
            daily.net_foreign::text AS net_foreign
          FROM (
            SELECT DISTINCT ON (trading_date)
              trading_date,
              open,
              high,
              low,
              close,
              volume,
              value,
              net_foreign,
              frequency
            FROM market.daily_ohlc
            WHERE stock_symbol = $1
            ORDER BY trading_date DESC, frequency DESC
          ) AS daily
          ORDER BY daily.trading_date DESC
          LIMIT 260
        `,
        values: [symbol],
      }),
      postgres.query<FundamentalRow>({
        text: `
          SELECT
            snapshot_date::text AS snapshot_date,
            payload
          FROM market.fundamentals_current
          WHERE stock_symbol = $1
          LIMIT 1
        `,
        values: [symbol],
      }),
      clickhouse.query<BrokerHistoryRow>(`
        SELECT
          trade_date,
          broker_code,
          toString(sum(toInt64(all_net_value))) AS all_daily_net_value,
          toString(sum(toInt64(all_net_lot))) AS all_daily_net_lot,
          toString(sum(toInt64(all_buy_freq))) AS all_daily_buy_frequency,
          toString(sum(toInt64(all_sell_freq))) AS all_daily_sell_frequency,
          toString(sum(toInt64(foreign_net_value))) AS foreign_daily_net_value,
          toString(sum(toInt64(foreign_net_lot))) AS foreign_daily_net_lot,
          toString(sum(toInt64(foreign_buy_freq))) AS foreign_daily_buy_frequency,
          toString(sum(toInt64(foreign_sell_freq))) AS foreign_daily_sell_frequency
        FROM analytics.broker_flow_daily
        WHERE stock_symbol = ${quoteClickHouseString(symbol)}
        GROUP BY trade_date, broker_code
        ORDER BY trade_date ASC, abs(sum(toInt64(all_net_value))) DESC, broker_code ASC
      `),
      repositories.tradeFlowRead.getDailySeries({
        symbol,
        limit: 1,
      }),
    ]);

  if (stockRows.length === 0 && ohlcRows.length === 0) {
    return null;
  }

  const ohlc = [...ohlcRows]
    .reverse()
    .map<StockDetailOhlcBar>((row) => ({
      date: row.trading_date,
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: toNumber(row.volume),
      value: toNumber(row.value),
      netForeign: toNumber(row.net_foreign),
    }));

  const latestCandle = ohlc.at(-1) ?? null;
  const previousCandle = ohlc.length >= 2 ? ohlc[ohlc.length - 2] : null;
  const stockRow = stockRows[0];
  const fundamentalRow = fundamentalRows[0] ?? null;
  const brokerHistory = buildBrokerHistory(brokerHistoryRows, "all");
  const foreignBrokerHistory = buildBrokerHistory(brokerHistoryRows, "foreign");

  const fundamental = buildFundamentalSummary(fundamentalRow?.payload ?? null, latestCandle?.close ?? null);
  const latestTradeFlowRow = tradeFlowRows[0];
  const latestTradeFlow: StockDetailTradeFlowSnapshot | null = latestTradeFlowRow
    ? {
        date: latestTradeFlowRow.trade_date,
        totalNetValue: latestTradeFlowRow.total_net_value,
        totalNetLot: latestTradeFlowRow.total_net_lot,
        bigplayerNetValue: latestTradeFlowRow.bigplayer_net_value,
        bigplayerNetLot: latestTradeFlowRow.bigplayer_net_lot,
        retailNetValue: latestTradeFlowRow.retail_net_value,
        retailNetLot: latestTradeFlowRow.retail_net_lot,
        bigplayerSharePct: latestTradeFlowRow.bigplayer_share_pct,
        retailSharePct: latestTradeFlowRow.retail_share_pct,
        direction: latestTradeFlowRow.bigplayer_vs_retail_direction,
      }
    : null;

  return {
    stock: {
      symbol,
      name: stockRow?.name ?? null,
      exchange: stockRow?.exchange ?? "IDX",
      sector: stockRow?.sector ?? null,
      subSector: stockRow?.sub_sector ?? null,
      listingBoard: stockRow?.listing_board ?? null,
      country: stockRow?.country ?? null,
      status: stockRow?.status ?? null,
      typeCompany: stockRow?.type_company ?? null,
      isTradeable: stockRow?.is_tradeable ?? true,
      iconUrl: stockRow?.icon_url ?? null,
    },
    overview: {
      latestPrice: latestCandle?.close ?? null,
      previousClose: previousCandle?.close ?? null,
      dayChangePercentage:
        latestCandle && previousCandle && previousCandle.close > 0
          ? ((latestCandle.close - previousCandle.close) / previousCandle.close) * 100
          : null,
      dayOpenChangePercentage:
        latestCandle && latestCandle.open > 0
          ? ((latestCandle.close - latestCandle.open) / latestCandle.open) * 100
          : null,
      volume: latestCandle?.volume ?? null,
      value: latestCandle?.value ?? null,
      netForeign: latestCandle?.netForeign ?? null,
    },
    coverage: {
      latestOhlcDate: latestCandle?.date ?? null,
      latestBrokerflowDate: brokerHistory.at(-1)?.date ?? null,
      latestTradeFlowDate: latestTradeFlow?.date ?? null,
      latestFundamentalDate: fundamentalRow?.snapshot_date ?? null,
      ohlcDays: ohlc.length,
      brokerflowDays: brokerHistory.length,
      tradeFlowDays: latestTradeFlow ? 1 : 0,
    },
    ohlc,
    brokerHistory,
    foreignBrokerHistory,
    fundamental,
    latestTradeFlow,
  };
}
