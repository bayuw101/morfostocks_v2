import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export type TradeFlowDailySeriesRow = {
  trade_date: string;
  stock_symbol: string;
  aggressive_buy_frequency: number;
  aggressive_buy_lot: string;
  aggressive_buy_value: string;
  aggressive_sell_frequency: number;
  aggressive_sell_lot: string;
  aggressive_sell_value: string;
  passive_buy_frequency: number;
  passive_buy_lot: string;
  passive_buy_value: string;
  passive_sell_frequency: number;
  passive_sell_lot: string;
  passive_sell_value: string;
  total_net_value: string;
  total_net_lot: string;
  bigplayer_net_value: string;
  bigplayer_net_lot: string;
  retail_net_value: string;
  retail_net_lot: string;
  bigplayer_share_pct: number;
  retail_share_pct: number;
  bigplayer_vs_retail_direction: "ACCUM" | "DIST" | "NEUTRAL";
  total_sequences: number;
  total_buy_sequences: number;
  total_sell_sequences: number;
  generated_at: string | null;
};

export type TradeFlowTierRow = {
  trade_date: string;
  stock_symbol: string;
  tier: number;
  aggressive_buy_frequency: number;
  aggressive_buy_lot: string;
  aggressive_buy_value: string;
  aggressive_sell_frequency: number;
  aggressive_sell_lot: string;
  aggressive_sell_value: string;
  passive_buy_frequency: number;
  passive_buy_lot: string;
  passive_buy_value: string;
  passive_sell_frequency: number;
  passive_sell_lot: string;
  passive_sell_value: string;
  net_value: string;
  net_lot: string;
  net_direction: "BUY" | "SELL" | "NEUTRAL";
};

export type TradeFlowZoneRow = {
  trade_date: string;
  stock_symbol: string;
  zone: "bigplayer" | "transition" | "retail";
  aggressive_buy_lot: string;
  aggressive_buy_value: string;
  aggressive_sell_lot: string;
  aggressive_sell_value: string;
  passive_buy_lot: string;
  passive_buy_value: string;
  passive_sell_lot: string;
  passive_sell_value: string;
  net_value: string;
  net_lot: string;
};

export type TradeFlowTierBrokerRow = {
  trade_date: string;
  stock_symbol: string;
  tier: number;
  side_scope: "aggressive" | "passive";
  action: "BUY" | "SELL";
  broker_code: string;
  frequency: number;
  lot: string;
  value: string;
};

export interface TradeFlowReadRepository {
  listAvailableDates(symbol: string, limit?: number): Promise<string[]>;
  getDailySeries(params: {
    symbol: string;
    from?: string;
    to?: string;
    limit?: number;
  }): Promise<TradeFlowDailySeriesRow[]>;
  getTierBreakdown(params: {
    symbol: string;
    tradeDate: string;
  }): Promise<TradeFlowTierRow[]>;
  getZoneBreakdown(params: {
    symbol: string;
    tradeDate: string;
  }): Promise<TradeFlowZoneRow[]>;
  getTopTierBrokers(params: {
    symbol: string;
    tradeDate: string;
    tier: number;
    sideScope?: "aggressive" | "passive";
    action?: "BUY" | "SELL";
    limit?: number;
  }): Promise<TradeFlowTierBrokerRow[]>;
}

function escapeClickHouseString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function quoteString(value: string): string {
  return `'${escapeClickHouseString(value)}'`;
}

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function normalizeDateKey(value: string): string {
  return value.trim().slice(0, 10);
}

function normalizeLimit(limit: number | undefined, fallback: number): number {
  if (!limit || !Number.isFinite(limit)) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.floor(limit), 500));
}

function buildDateWindowClause(from?: string, to?: string): string {
  const filters: string[] = [];

  if (from) {
    filters.push(`trade_date >= toDate(${quoteString(normalizeDateKey(from))})`);
  }

  if (to) {
    filters.push(`trade_date <= toDate(${quoteString(normalizeDateKey(to))})`);
  }

  return filters.length > 0 ? ` AND ${filters.join(" AND ")}` : "";
}

export function createTradeFlowReadRepository(
  executor: ClickHouseCommandExecutor,
): TradeFlowReadRepository {
  return {
    async listAvailableDates(symbol, limit = 120) {
      const rows = await executor.query<{ trade_date: string }>(`
        SELECT trade_date
        FROM analytics.trade_flow_daily
        WHERE stock_symbol = ${quoteString(normalizeSymbol(symbol))}
        ORDER BY trade_date DESC
        LIMIT ${normalizeLimit(limit, 120)}
      `);

      return rows.map((row) => row.trade_date);
    },

    async getDailySeries({ symbol, from, to, limit = 250 }) {
      return executor.query<TradeFlowDailySeriesRow>(`
        SELECT
          trade_date,
          stock_symbol,
          aggressive_buy_frequency,
          toString(aggressive_buy_lot) AS aggressive_buy_lot,
          toString(aggressive_buy_value) AS aggressive_buy_value,
          aggressive_sell_frequency,
          toString(aggressive_sell_lot) AS aggressive_sell_lot,
          toString(aggressive_sell_value) AS aggressive_sell_value,
          passive_buy_frequency,
          toString(passive_buy_lot) AS passive_buy_lot,
          toString(passive_buy_value) AS passive_buy_value,
          passive_sell_frequency,
          toString(passive_sell_lot) AS passive_sell_lot,
          toString(passive_sell_value) AS passive_sell_value,
          toString(total_net_value) AS total_net_value,
          toString(total_net_lot) AS total_net_lot,
          toString(bigplayer_net_value) AS bigplayer_net_value,
          toString(bigplayer_net_lot) AS bigplayer_net_lot,
          toString(retail_net_value) AS retail_net_value,
          toString(retail_net_lot) AS retail_net_lot,
          bigplayer_share_pct,
          retail_share_pct,
          CAST(bigplayer_vs_retail_direction, 'String') AS bigplayer_vs_retail_direction,
          total_sequences,
          total_buy_sequences,
          total_sell_sequences,
          generated_at
        FROM analytics.trade_flow_daily
        WHERE stock_symbol = ${quoteString(normalizeSymbol(symbol))}
        ${buildDateWindowClause(from, to)}
        ORDER BY trade_date DESC
        LIMIT ${normalizeLimit(limit, 250)}
      `);
    },

    async getTierBreakdown({ symbol, tradeDate }) {
      return executor.query<TradeFlowTierRow>(`
        SELECT
          trade_date,
          stock_symbol,
          tier,
          aggressive_buy_frequency,
          toString(aggressive_buy_lot) AS aggressive_buy_lot,
          toString(aggressive_buy_value) AS aggressive_buy_value,
          aggressive_sell_frequency,
          toString(aggressive_sell_lot) AS aggressive_sell_lot,
          toString(aggressive_sell_value) AS aggressive_sell_value,
          passive_buy_frequency,
          toString(passive_buy_lot) AS passive_buy_lot,
          toString(passive_buy_value) AS passive_buy_value,
          passive_sell_frequency,
          toString(passive_sell_lot) AS passive_sell_lot,
          toString(passive_sell_value) AS passive_sell_value,
          toString(net_value) AS net_value,
          toString(net_lot) AS net_lot,
          CAST(net_direction, 'String') AS net_direction
        FROM analytics.trade_flow_tier_daily
        WHERE stock_symbol = ${quoteString(normalizeSymbol(symbol))}
          AND trade_date = toDate(${quoteString(normalizeDateKey(tradeDate))})
        ORDER BY tier ASC
      `);
    },

    async getZoneBreakdown({ symbol, tradeDate }) {
      return executor.query<TradeFlowZoneRow>(`
        SELECT
          trade_date,
          stock_symbol,
          CAST(zone, 'String') AS zone,
          toString(aggressive_buy_lot) AS aggressive_buy_lot,
          toString(aggressive_buy_value) AS aggressive_buy_value,
          toString(aggressive_sell_lot) AS aggressive_sell_lot,
          toString(aggressive_sell_value) AS aggressive_sell_value,
          toString(passive_buy_lot) AS passive_buy_lot,
          toString(passive_buy_value) AS passive_buy_value,
          toString(passive_sell_lot) AS passive_sell_lot,
          toString(passive_sell_value) AS passive_sell_value,
          toString(net_value) AS net_value,
          toString(net_lot) AS net_lot
        FROM analytics.trade_flow_zone_daily
        WHERE stock_symbol = ${quoteString(normalizeSymbol(symbol))}
          AND trade_date = toDate(${quoteString(normalizeDateKey(tradeDate))})
        ORDER BY zone ASC
      `);
    },

    async getTopTierBrokers({ symbol, tradeDate, tier, sideScope, action, limit = 20 }) {
      const optionalFilters: string[] = [];

      if (sideScope) {
        optionalFilters.push(`AND side_scope = ${quoteString(sideScope)}`);
      }

      if (action) {
        optionalFilters.push(`AND action = ${quoteString(action)}`);
      }

      return executor.query<TradeFlowTierBrokerRow>(`
        SELECT
          trade_date,
          stock_symbol,
          tier,
          CAST(side_scope, 'String') AS side_scope,
          CAST(action, 'String') AS action,
          broker_code,
          frequency,
          toString(lot) AS lot,
          toString(value) AS value
        FROM analytics.trade_flow_tier_broker_daily
        WHERE stock_symbol = ${quoteString(normalizeSymbol(symbol))}
          AND trade_date = toDate(${quoteString(normalizeDateKey(tradeDate))})
          AND tier = ${Math.max(1, Math.min(Math.floor(tier), 10))}
          ${optionalFilters.join("\n          ")}
        ORDER BY value DESC, lot DESC, frequency DESC, broker_code ASC
        LIMIT ${normalizeLimit(limit, 20)}
      `);
    },
  };
}
