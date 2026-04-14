import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export type NetPressureLatestTradeRow = {
  observed_at: string;
  stock_symbol: string;
  price: number;
  lot: number;
  action: "BUY" | "SELL";
  source: string;
};

export type NetPressureRankingRow = {
  stock_symbol: string;
  buy_trades: number;
  sell_trades: number;
  buy_lot: string;
  sell_lot: string;
  buy_value: string;
  sell_value: string;
  net_lot: string;
  net_value: string;
  total_lot: string;
  total_value: string;
  buy_pressure: number;
  last_price: number;
  first_trade_at: string;
  last_trade_at: string;
};

export type NetPressureSessionSummaryRow = {
  stock_symbol: string;
  open_price: number;
  high_price: number;
  low_price: number;
  close_price: number;
  volume_shares: string;
  total_lot: string;
  first_trade_at: string;
  last_trade_at: string;
};

export interface NetPressureReadRepository {
  getLatestTrades(params?: {
    symbol?: string;
    limit?: number;
    from?: string;
  }): Promise<NetPressureLatestTradeRow[]>;
  getRanking(params?: {
    since?: string;
    symbol?: string;
    limit?: number;
  }): Promise<NetPressureRankingRow[]>;
  getSessionSummaries(params?: {
    symbol?: string;
    limit?: number;
  }): Promise<NetPressureSessionSummaryRow[]>;
}

function escapeClickHouseString(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function quoteString(value: string) {
  return `'${escapeClickHouseString(value)}'`;
}

function normalizeSymbol(symbol: string) {
  return symbol.trim().toUpperCase();
}

function normalizeLimit(limit: number | undefined, fallback: number) {
  if (!limit || !Number.isFinite(limit)) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.floor(limit), 500));
}

function buildFilters(params: { symbol?: string; since?: string; from?: string }) {
  const filters: string[] = [];

  if (params.symbol?.trim()) {
    filters.push(`stock_symbol = ${quoteString(normalizeSymbol(params.symbol))}`);
  }

  if (params.since?.trim()) {
    filters.push(`observed_at >= parseDateTimeBestEffort(${quoteString(params.since)})`);
  }

  if (params.from?.trim()) {
    filters.push(`observed_at >= parseDateTimeBestEffort(${quoteString(params.from)})`);
  }

  return filters.length > 0 ? `AND ${filters.join(" AND ")}` : "";
}

export function createNetPressureReadRepository(
  executor: ClickHouseCommandExecutor,
): NetPressureReadRepository {
  return {
    async getLatestTrades(params = {}) {
      return executor.query<NetPressureLatestTradeRow>(`
        SELECT
          toString(observed_at) AS observed_at,
          stock_symbol,
          price,
          lot,
          CAST(action, 'String') AS action,
          source
        FROM analytics.net_pressure_trade_raw
        WHERE trade_date >= toDate(toTimeZone(now(), 'Asia/Jakarta')) - 1
          ${buildFilters({ symbol: params.symbol, from: params.from })}
        ORDER BY observed_at DESC
        LIMIT ${normalizeLimit(params.limit, 200)}
      `);
    },

    async getRanking(params = {}) {
      return executor.query<NetPressureRankingRow>(`
        WITH ranked AS (
          SELECT
            stock_symbol,
            countIf(action = 'BUY') AS buy_trades,
            countIf(action = 'SELL') AS sell_trades,
            toString(sumIf(lot, action = 'BUY')) AS buy_lot,
            toString(sumIf(lot, action = 'SELL')) AS sell_lot,
            toString(sumIf(lot * price * 100, action = 'BUY')) AS buy_value,
            toString(sumIf(lot * price * 100, action = 'SELL')) AS sell_value,
            toString(sumIf(lot, action = 'BUY') - sumIf(lot, action = 'SELL')) AS net_lot,
            toString(sumIf(lot * price * 100, action = 'BUY') - sumIf(lot * price * 100, action = 'SELL')) AS net_value,
            toString(sum(lot)) AS total_lot,
            toString(sum(lot * price * 100)) AS total_value,
            round(
              if(sum(lot) = 0, 0, sumIf(lot, action = 'BUY') / sum(lot) * 100),
              2
            ) AS buy_pressure,
            argMax(price, observed_at) AS last_price,
            toString(min(observed_at)) AS first_trade_at,
            toString(max(observed_at)) AS last_trade_at
          FROM analytics.net_pressure_trade_raw
          WHERE trade_date >= toDate(toTimeZone(now(), 'Asia/Jakarta')) - 1
            ${buildFilters({ symbol: params.symbol, since: params.since })}
          GROUP BY stock_symbol
        )
        SELECT *
        FROM ranked
        ORDER BY toInt64(net_lot) DESC, toInt64(net_value) DESC, stock_symbol ASC
        LIMIT ${normalizeLimit(params.limit, 50)}
      `);
    },

    async getSessionSummaries(params = {}) {
      return executor.query<NetPressureSessionSummaryRow>(`
        SELECT
          stock_symbol,
          argMin(price, observed_at) AS open_price,
          max(price) AS high_price,
          min(price) AS low_price,
          argMax(price, observed_at) AS close_price,
          toString(sum(lot * 100)) AS volume_shares,
          toString(sum(lot)) AS total_lot,
          toString(min(observed_at)) AS first_trade_at,
          toString(max(observed_at)) AS last_trade_at
        FROM analytics.net_pressure_trade_raw
        WHERE trade_date = toDate(toTimeZone(now(), 'Asia/Jakarta'))
          ${buildFilters({ symbol: params.symbol })}
        GROUP BY stock_symbol
        ORDER BY toInt64(volume_shares) DESC, stock_symbol ASC
        LIMIT ${normalizeLimit(params.limit, 500)}
      `);
    },
  };
}
