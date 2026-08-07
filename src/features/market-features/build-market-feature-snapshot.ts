import type {
  BrokerFlowReadRepository,
  PostgresCommandExecutor,
} from "@/features/data-platform/repositories";
import { createUniverseSnapshot } from "@/features/market-data/build-universe-snapshot";
import {
  adjustOhlcForCorporateActions,
  type PriceAdjustingCorporateAction,
} from "@/features/market-data/corporate-action-adjustments";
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

type CorporateActionRecord = {
  event_key: string;
  stock_symbol: string;
  action_type: PriceAdjustingCorporateAction["actionType"];
  ex_date: string;
  adjustment_factor: number;
};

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
  corporateActionAdjustment: {
    matchedActionKeys: string[];
    unmatchedDiscontinuityDates: string[];
    adjustmentVersion: string;
  } | null;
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

export async function loadPriceAdjustingCorporateActions(params: {
  postgres: PostgresCommandExecutor;
  asOfDate: string;
  availableAt?: string;
}) {
  const availabilityFilter = params.availableAt ? "AND available_at <= $2::timestamptz" : "";
  return params.postgres.query<CorporateActionRecord>({
    text: `
      SELECT
        event_key,
        stock_symbol,
        action_type,
        ex_date::text AS ex_date,
        adjustment_factor::double precision AS adjustment_factor
      FROM market.corporate_actions
      WHERE action_type IN ('stocksplit', 'stock_reverse', 'bonus', 'rightissue')
        AND ex_date IS NOT NULL
        AND adjustment_factor IS NOT NULL
        AND adjustment_factor > 0
        AND ex_date <= $1::date + INTERVAL '10 days'
        ${availabilityFilter}
      ORDER BY stock_symbol, ex_date, event_key
    `,
    values: params.availableAt ? [params.asOfDate, params.availableAt] : [params.asOfDate],
  });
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
  const [universe, ohlcRows, brokerRows, corporateActionRows] = await Promise.all([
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
    loadPriceAdjustingCorporateActions({
      postgres: params.postgres,
      asOfDate: params.asOfDate,
      availableAt: params.decisionTs,
    }),
  ]);
  const bySymbol = new Map<string, DailyOhlcPoint[]>();
  for (const record of ohlcRows) {
    bySymbol.set(record.stock_symbol, [
      ...(bySymbol.get(record.stock_symbol) ?? []),
      normalizeRecord(record),
    ]);
  }

  const actionsBySymbol = new Map<string, PriceAdjustingCorporateAction[]>();
  for (const action of corporateActionRows) {
    actionsBySymbol.set(action.stock_symbol, [
      ...(actionsBySymbol.get(action.stock_symbol) ?? []),
      {
        eventKey: action.event_key,
        actionType: action.action_type,
        exDate: action.ex_date,
        adjustmentFactor: Number(action.adjustment_factor),
      },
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
  const stocks: StockMarketFeatureRow[] = universe.rows.map((row) => {
    const rawRows = bySymbol.get(row.symbol) ?? [];
    const adjustment = rawRows.length > 0
      ? adjustOhlcForCorporateActions({ rows: rawRows, actions: actionsBySymbol.get(row.symbol) ?? [] })
      : null;
    return {
      symbol: row.symbol,
      sector: row.sector,
      eligible: row.eligible,
      exclusionReasons: row.exclusionReasons,
      price: buildPriceFeatureSnapshot({
        rows: adjustment?.rows ?? rawRows,
        asOfDate: params.asOfDate,
      }),
      brokerFlow5d: brokerSymbols.has(row.symbol)
        ? buildBrokerFlowFeatureSnapshot({ rows: brokerPoints, symbol: row.symbol, asOfDate: params.asOfDate, windowDays: 5 })
        : null,
      brokerFlow20d: brokerSymbols.has(row.symbol)
        ? buildBrokerFlowFeatureSnapshot({ rows: brokerPoints, symbol: row.symbol, asOfDate: params.asOfDate, windowDays: 20 })
        : null,
      corporateActionAdjustment: adjustment ? {
        matchedActionKeys: adjustment.matchedActionKeys,
        unmatchedDiscontinuityDates: adjustment.unmatchedDiscontinuityDates,
        adjustmentVersion: adjustment.adjustmentVersion,
      } : null,
    };
  });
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
