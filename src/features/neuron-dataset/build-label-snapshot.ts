import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import {
  adjustOhlcForCorporateActions,
  type PriceAdjustingCorporateAction,
} from "@/features/market-data/corporate-action-adjustments";
import type { DailyOhlcPoint } from "@/features/market-features/price-features";
import {
  buildSwingOutcomeLabel,
  type SwingOutcomeLabel,
  type SwingLabelResult,
} from "@/features/neuron-dataset/build-labels";

type LabelSourceRecord = {
  stock_symbol: string;
  sector: string | null;
  trading_date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
  frequency: number;
};

type ActionRecord = {
  event_key: string;
  stock_symbol: string;
  action_type: PriceAdjustingCorporateAction["actionType"];
  ex_date: string;
  adjustment_factor: number;
};

export type StockSwingLabel = SwingOutcomeLabel & {
  symbol: string;
  sector: string | null;
  marketExcessReturn20d: number;
  sectorExcessReturn20d: number | null;
  didOutperformSector20d: boolean | null;
  adjustmentEventKeys: string[];
};

export type SwingLabelSnapshot = {
  decisionDate: string;
  labels: StockSwingLabel[];
  rejected: Array<{ symbol: string; reason: Extract<SwingLabelResult, { ok: false }>["reason"] }>;
  summary: {
    sourceSymbols: number;
    labeledSymbols: number;
    rejectedSymbols: number;
    sectorRelativeLabels: number;
  };
};

function toPoint(row: LabelSourceRecord): DailyOhlcPoint {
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

function average(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function createSwingLabelSnapshot(params: {
  postgres: PostgresCommandExecutor;
  decisionDate: string;
  holdingSessions?: number;
}): Promise<SwingLabelSnapshot> {
  const holdingSessions = Math.max(1, Math.floor(params.holdingSessions ?? 20));
  const [sourceRows, actionRows] = await Promise.all([
    params.postgres.query<LabelSourceRecord>({
      text: `
        WITH decision_sessions AS (
          SELECT trading_date
          FROM market.daily_ohlc
          WHERE trading_date >= $1::date
          GROUP BY trading_date
          ORDER BY trading_date ASC
          LIMIT $2
        )
        SELECT
          daily.stock_symbol,
          NULLIF(TRIM(stocks.sector), '') AS sector,
          daily.trading_date::text AS trading_date,
          daily.open::double precision AS open,
          daily.high::double precision AS high,
          daily.low::double precision AS low,
          daily.close::double precision AS close,
          daily.volume::double precision AS volume,
          daily.value::double precision AS value,
          daily.frequency::double precision AS frequency
        FROM market.daily_ohlc AS daily
        INNER JOIN decision_sessions ON decision_sessions.trading_date = daily.trading_date
        INNER JOIN app.stocks AS stocks ON stocks.symbol = daily.stock_symbol
        ORDER BY daily.stock_symbol, daily.trading_date
      `,
      values: [params.decisionDate, holdingSessions + 2],
    }),
    params.postgres.query<ActionRecord>({
      text: `
        SELECT event_key, stock_symbol, action_type, ex_date::text AS ex_date,
          adjustment_factor::double precision AS adjustment_factor
        FROM market.corporate_actions
        WHERE action_type IN ('stocksplit', 'stock_reverse', 'bonus', 'rightissue')
          AND ex_date BETWEEN $1::date - INTERVAL '7 days' AND $1::date + ($2 || ' days')::interval
          AND adjustment_factor > 0
        ORDER BY stock_symbol, ex_date
      `,
      values: [params.decisionDate, holdingSessions + 10],
    }),
  ]);

  const rowsBySymbol = new Map<string, LabelSourceRecord[]>();
  for (const row of sourceRows) rowsBySymbol.set(row.stock_symbol, [...(rowsBySymbol.get(row.stock_symbol) ?? []), row]);
  const actionsBySymbol = new Map<string, PriceAdjustingCorporateAction[]>();
  for (const action of actionRows) actionsBySymbol.set(action.stock_symbol, [
    ...(actionsBySymbol.get(action.stock_symbol) ?? []),
    { eventKey: action.event_key, actionType: action.action_type, exDate: action.ex_date, adjustmentFactor: Number(action.adjustment_factor) },
  ]);

  const provisional: Array<{ symbol: string; sector: string | null; label: SwingOutcomeLabel; adjustmentEventKeys: string[] }> = [];
  const rejected: SwingLabelSnapshot["rejected"] = [];
  for (const [symbol, records] of rowsBySymbol) {
    const adjustment = adjustOhlcForCorporateActions({ rows: records.map(toPoint), actions: actionsBySymbol.get(symbol) ?? [] });
    const result = buildSwingOutcomeLabel({ rows: adjustment.rows, decisionDate: params.decisionDate, holdingSessions });
    if (!result.ok) {
      rejected.push({ symbol, reason: result.reason });
      continue;
    }
    provisional.push({ symbol, sector: records[0]?.sector ?? null, label: result.label, adjustmentEventKeys: adjustment.matchedActionKeys });
  }

  const marketReturn = provisional.length > 0 ? average(provisional.map((row) => row.label.totalReturn20d)) : 0;
  const sectorReturns = new Map<string, number>();
  for (const sector of new Set(provisional.flatMap((row) => row.sector ? [row.sector] : []))) {
    sectorReturns.set(sector, average(provisional.filter((row) => row.sector === sector).map((row) => row.label.totalReturn20d)));
  }
  const labels = provisional.map((row): StockSwingLabel => {
    const sectorReturn = row.sector ? sectorReturns.get(row.sector) : undefined;
    const sectorExcess = sectorReturn === undefined ? null : row.label.totalReturn20d - sectorReturn;
    return {
      ...row.label,
      symbol: row.symbol,
      sector: row.sector,
      marketExcessReturn20d: row.label.totalReturn20d - marketReturn,
      sectorExcessReturn20d: sectorExcess,
      didOutperformSector20d: sectorExcess === null ? null : sectorExcess > 0,
      adjustmentEventKeys: row.adjustmentEventKeys,
    };
  });

  return {
    decisionDate: params.decisionDate.slice(0, 10),
    labels,
    rejected,
    summary: {
      sourceSymbols: rowsBySymbol.size,
      labeledSymbols: labels.length,
      rejectedSymbols: rejected.length,
      sectorRelativeLabels: labels.filter((row) => row.sectorExcessReturn20d !== null).length,
    },
  };
}
