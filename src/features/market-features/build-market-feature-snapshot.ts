import type {
  BrokerFlowReadRepository,
  PostgresCommandExecutor,
} from "@/features/data-platform/repositories";
import { createUniverseSnapshot } from "@/features/market-data/build-universe-snapshot";
import { type UniversePolicy } from "@/features/market-data/universe-policy";
import {
  buildBrokerFlowFeatureSnapshot,
  type BrokerFlowFeatureSnapshot,
  type BrokerFlowPoint,
} from "@/features/market-features/broker-flow-features";
import {
  buildPriceFeatureSnapshot,
  type DailyOhlcPoint,
  type PriceFeatureSnapshot,
} from "@/features/market-features/price-features";
import {
  buildSectorRotationFeatures,
  type SectorRotationFeature,
} from "@/features/market-features/sector-rotation-features";

type DailyOhlcRecord = {
  stock_symbol: string;
  trading_date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
  frequency: number;
};

export type StockMarketFeatureRow = {
  symbol: string;
  sector: string | null;
  eligible: boolean;
  exclusionReasons: string[];
  price: PriceFeatureSnapshot | null;
  brokerFlow5d: BrokerFlowFeatureSnapshot | null;
  brokerFlow20d: BrokerFlowFeatureSnapshot | null;
};

export type MarketFeatureSnapshot = {
  asOfDate: string;
  universePolicyVersion: string;
  universeSummary: Awaited<ReturnType<typeof createUniverseSnapshot>>["summary"];
  stocks: StockMarketFeatureRow[];
  sectors: SectorRotationFeature[];
};

function normalizeRecord(row: DailyOhlcRecord): DailyOhlcPoint {
  return {
    tradingDate: row.trading_date,
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
    volume: Number(row.volume),
    value: Number(row.value),
    frequency: Number(row.frequency),
  };
}

export async function loadPriceFeatureRows(params: {
  postgres: PostgresCommandExecutor;
  asOfDate: string;
  lookbackSessions?: number;
}) {
  const lookbackSessions = Math.max(40, Math.min(Math.floor(params.lookbackSessions ?? 60), 365));
  return params.postgres.query<DailyOhlcRecord>({
    text: `
      WITH ranked AS (
        SELECT
          daily.stock_symbol,
          daily.trading_date,
          daily.open::double precision AS open,
          daily.high::double precision AS high,
          daily.low::double precision AS low,
          daily.close::double precision AS close,
          daily.volume::double precision AS volume,
          daily.value::double precision AS value,
          daily.frequency::double precision AS frequency,
          ROW_NUMBER() OVER (
            PARTITION BY daily.stock_symbol
            ORDER BY daily.trading_date DESC
          ) AS recency_rank
        FROM market.daily_ohlc AS daily
        WHERE daily.trading_date <= $1::date
      )
      SELECT
        stock_symbol,
        trading_date::text AS trading_date,
        open,
        high,
        low,
        close,
        volume,
        value,
        frequency
      FROM ranked
      WHERE recency_rank <= $2
      ORDER BY stock_symbol ASC, trading_date ASC
    `,
    values: [params.asOfDate, lookbackSessions],
  });
}

export async function createMarketFeatureSnapshot(params: {
  postgres: PostgresCommandExecutor;
  brokerFlow?: BrokerFlowReadRepository;
  asOfDate: string;
  decisionTs?: string;
  universePolicy?: UniversePolicy;
}): Promise<MarketFeatureSnapshot> {
  const [universe, ohlcRows, brokerRows] = await Promise.all([
    createUniverseSnapshot({
      postgres: params.postgres,
      decisionDate: params.asOfDate,
      policy: params.universePolicy,
    }),
    loadPriceFeatureRows({ postgres: params.postgres, asOfDate: params.asOfDate }),
    params.brokerFlow
      ? params.brokerFlow.getFeatureSourceRows({
          to: params.asOfDate,
          availableAt: params.decisionTs,
          windowDays: 20,
        })
      : Promise.resolve([]),
  ]);
  const bySymbol = new Map<string, DailyOhlcPoint[]>();
  for (const record of ohlcRows) {
    bySymbol.set(record.stock_symbol, [
      ...(bySymbol.get(record.stock_symbol) ?? []),
      normalizeRecord(record),
    ]);
  }

  const brokerPoints: BrokerFlowPoint[] = brokerRows.map((row) => ({
    tradeDate: row.trade_date,
    brokerCode: row.broker_code,
    stockSymbol: row.stock_symbol,
    allBuyValue: Number(row.all_buy_value),
    allSellValue: Number(row.all_sell_value),
    foreignBuyValue: Number(row.foreign_buy_value),
    foreignSellValue: Number(row.foreign_sell_value),
  }));
  const brokerSymbols = new Set(brokerPoints.map((row) => row.stockSymbol));
  const stocks: StockMarketFeatureRow[] = universe.rows.map((row) => ({
    symbol: row.symbol,
    sector: row.sector,
    eligible: row.eligible,
    exclusionReasons: row.exclusionReasons,
    price: buildPriceFeatureSnapshot({
      rows: bySymbol.get(row.symbol) ?? [],
      asOfDate: params.asOfDate,
    }),
    brokerFlow5d: brokerSymbols.has(row.symbol)
      ? buildBrokerFlowFeatureSnapshot({ rows: brokerPoints, symbol: row.symbol, asOfDate: params.asOfDate, windowDays: 5 })
      : null,
    brokerFlow20d: brokerSymbols.has(row.symbol)
      ? buildBrokerFlowFeatureSnapshot({ rows: brokerPoints, symbol: row.symbol, asOfDate: params.asOfDate, windowDays: 20 })
      : null,
  }));
  const sectors = buildSectorRotationFeatures({
    asOfDate: params.asOfDate,
    members: stocks.map((stock) => ({
      symbol: stock.symbol,
      sector: stock.sector,
      eligible: stock.eligible,
      medianDailyValue20d: stock.price?.medianDailyValue20d ?? null,
      features: stock.price,
    })),
  });

  return {
    asOfDate: params.asOfDate.slice(0, 10),
    universePolicyVersion: universe.policy.version,
    universeSummary: universe.summary,
    stocks,
    sectors,
  };
}
