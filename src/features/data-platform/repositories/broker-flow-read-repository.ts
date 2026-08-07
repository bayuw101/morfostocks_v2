import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export type BrokerFlowInvestorScope = "all" | "foreign" | "local";

export type BrokerFlowMatrixPointRow = {
  trade_date: string;
  broker_code: string;
  stock_symbol: string;
  daily_net_value: string;
  daily_net_lot: string;
  daily_buy_frequency: number;
  daily_sell_frequency: number;
  total_net_value: string;
  total_net_lot: string;
};

export type BrokerFlowMatrixTotalRow = {
  broker_code: string;
  stock_symbol: string;
  total_net_value: string;
  total_net_lot: string;
};

export type BrokerFlowMatrixAccumulationTotalRow = {
  broker_code: string;
  stock_symbol: string;
  total_net_value: string;
  total_net_lot: string;
  lowest_cumulative_net_lot: string;
};

export type BrokerFlowBrokerDailyRow = {
  trade_date: string;
  stock_symbol: string;
  daily_buy_value: string;
  daily_buy_lot: string;
  daily_sell_value: string;
  daily_sell_lot: string;
  daily_net_value: string;
  daily_net_lot: string;
  total_net_value: string;
};

export type BrokerFlowFeatureSourceRow = {
  trade_date: string;
  broker_code: string;
  stock_symbol: string;
  all_buy_value: string;
  all_sell_value: string;
  foreign_buy_value: string;
  foreign_sell_value: string;
  ingested_at: string;
};

export interface BrokerFlowReadRepository {
  getFeatureSourceRows(params: {
    to: string;
    availableAt?: string;
    windowDays?: number;
    stockSymbols?: string[];
  }): Promise<BrokerFlowFeatureSourceRow[]>;
  listAvailableDates(params?: {
    from?: string;
    to?: string;
    limit?: number;
  }): Promise<string[]>;
  countMatrixRows(params: {
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    groupByStock?: boolean;
    brokerCodes?: string[];
    stockSymbols?: string[];
  }): Promise<number>;
  getMatrixTotals(params: {
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    groupByStock?: boolean;
    brokerCodes?: string[];
    stockSymbols?: string[];
  }): Promise<BrokerFlowMatrixTotalRow[]>;
  getMatrixAccumulationTotals(params: {
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    groupByStock?: boolean;
    brokerCodes?: string[];
    stockSymbols?: string[];
  }): Promise<BrokerFlowMatrixAccumulationTotalRow[]>;
  getMatrixRows(params: {
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    groupByStock?: boolean;
    brokerCodes?: string[];
    stockSymbols?: string[];
    limit?: number;
  }): Promise<BrokerFlowMatrixPointRow[]>;
  getMatrixRowsForSelection(params: {
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    groupByStock?: boolean;
    brokerCodes?: string[];
    stockSymbols?: string[];
    pairs?: Array<{ brokerCode: string; stockSymbol: string }>;
  }): Promise<BrokerFlowMatrixPointRow[]>;
  getBrokerDailyRows(params: {
    brokerCode: string;
    from?: string;
    to?: string;
    investorScope?: BrokerFlowInvestorScope;
    stockSymbols?: string[];
    limit?: number;
  }): Promise<BrokerFlowBrokerDailyRow[]>;
}

function escapeClickHouseString(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function quoteString(value: string) {
  return `'${escapeClickHouseString(value)}'`;
}

function normalizeDateKey(value: string) {
  return value.trim().slice(0, 10);
}

function normalizeLimit(limit: number | undefined, fallback: number, maximum = 2000) {
  if (!limit || !Number.isFinite(limit)) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.floor(limit), maximum));
}

function normalizeTokens(values: string[] | undefined, pattern: RegExp) {
  return Array.from(
    new Set(
      (values ?? [])
        .map((value) => value.trim().toUpperCase())
        .filter((value) => value.length > 0 && pattern.test(value)),
    ),
  );
}

function buildDateWindowClause(from?: string, to?: string) {
  const filters: string[] = [];

  if (from) {
    filters.push(`trade_date >= toDate(${quoteString(normalizeDateKey(from))})`);
  }

  if (to) {
    filters.push(`trade_date <= toDate(${quoteString(normalizeDateKey(to))})`);
  }

  return filters.length > 0 ? ` AND ${filters.join(" AND ")}` : "";
}

function buildInClause(column: string, values: string[]) {
  if (values.length === 0) {
    return "";
  }

  return ` AND ${column} IN (${values.map((value) => quoteString(value)).join(", ")})`;
}

function buildPairInClause(pairs: Array<{ brokerCode: string; stockSymbol: string }>) {
  const normalizedPairs = Array.from(
    new Map(
      pairs.map((pair) => {
        const brokerCode = pair.brokerCode.trim().toUpperCase();
        const stockSymbol = pair.stockSymbol.trim().toUpperCase();
        return [`${brokerCode}|${stockSymbol}`, { brokerCode, stockSymbol }];
      }),
    ).values(),
  ).filter(
    (pair) =>
      /^[A-Z0-9]{1,8}$/.test(pair.brokerCode) && /^[A-Z0-9._-]{1,12}$/.test(pair.stockSymbol),
  );

  if (normalizedPairs.length === 0) {
    return "";
  }

  return ` AND (broker_code, stock_symbol) IN (${normalizedPairs
    .map((pair) => `(${quoteString(pair.brokerCode)}, ${quoteString(pair.stockSymbol)})`)
    .join(", ")})`;
}

function getNetValueExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_net_value)";
    case "local":
      return "toInt64(all_net_value) - toInt64(foreign_net_value)";
    case "all":
    default:
      return "toInt64(all_net_value)";
  }
}

function getBuyValueExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_buy_value)";
    case "local":
      return "toInt64(all_buy_value) - toInt64(foreign_buy_value)";
    case "all":
    default:
      return "toInt64(all_buy_value)";
  }
}

function getBuyLotExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_buy_lot)";
    case "local":
      return "toInt64(all_buy_lot) - toInt64(foreign_buy_lot)";
    case "all":
    default:
      return "toInt64(all_buy_lot)";
  }
}

function getSellValueExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_sell_value)";
    case "local":
      return "toInt64(all_sell_value) - toInt64(foreign_sell_value)";
    case "all":
    default:
      return "toInt64(all_sell_value)";
  }
}

function getSellLotExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_sell_lot)";
    case "local":
      return "toInt64(all_sell_lot) - toInt64(foreign_sell_lot)";
    case "all":
    default:
      return "toInt64(all_sell_lot)";
  }
}

function getBuyFrequencyExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_buy_freq)";
    case "local":
      return "greatest(toInt64(all_buy_freq) - toInt64(foreign_buy_freq), 0)";
    case "all":
    default:
      return "toInt64(all_buy_freq)";
  }
}

function getSellFrequencyExpression(scope: BrokerFlowInvestorScope) {
  switch (scope) {
    case "foreign":
      return "toInt64(foreign_sell_freq)";
    case "local":
      return "greatest(toInt64(all_sell_freq) - toInt64(foreign_sell_freq), 0)";
    case "all":
    default:
      return "toInt64(all_sell_freq)";
  }
}

export function createBrokerFlowReadRepository(
  executor: ClickHouseCommandExecutor,
): BrokerFlowReadRepository {
  return {
    async getFeatureSourceRows({ to, availableAt, windowDays = 20, stockSymbols }) {
      const normalizedSymbols = normalizeTokens(stockSymbols, /^[A-Z][A-Z0-9]{1,9}$/);
      const normalizedWindowDays = normalizeLimit(windowDays, 20, 120);
      const availabilityClause = availableAt
        ? `AND source_row.ingested_at <= parseDateTime64BestEffort(${quoteString(availableAt)}, 3)`
        : "";

      return executor.query<BrokerFlowFeatureSourceRow>(`
        WITH available_dates AS (
          SELECT DISTINCT trade_date
          FROM analytics.broker_flow_daily AS source_row
          WHERE trade_date <= toDate(${quoteString(normalizeDateKey(to))})
            ${availabilityClause}
          ORDER BY trade_date DESC
          LIMIT ${normalizedWindowDays}
        )
        SELECT
          toString(trade_date) AS trade_date,
          broker_code,
          stock_symbol,
          toString(argMax(all_buy_value, version)) AS all_buy_value,
          toString(argMax(all_sell_value, version)) AS all_sell_value,
          toString(argMax(foreign_buy_value, version)) AS foreign_buy_value,
          toString(argMax(foreign_sell_value, version)) AS foreign_sell_value,
          toString(max(ingested_at)) AS ingested_at
        FROM analytics.broker_flow_daily AS source_row
        WHERE trade_date IN available_dates
          ${availabilityClause}
          ${buildInClause("stock_symbol", normalizedSymbols)}
        GROUP BY trade_date, broker_code, stock_symbol
        ORDER BY trade_date ASC, stock_symbol ASC, broker_code ASC
      `);
    },

    async listAvailableDates({ from, to, limit = 120 } = {}) {
      const rows = await executor.query<{ trade_date: string }>(`
        SELECT DISTINCT trade_date
        FROM analytics.broker_flow_daily
        WHERE 1 = 1
        ${buildDateWindowClause(from, to)}
        ORDER BY trade_date DESC
        LIMIT ${normalizeLimit(limit, 120, 500)}
      `);

      return rows.map((row) => row.trade_date).sort((left, right) => left.localeCompare(right));
    },

    async countMatrixRows({
      from,
      to,
      investorScope = "all",
      groupByStock = false,
      brokerCodes,
      stockSymbols,
    }) {
      const normalizedBrokerCodes = normalizeTokens(brokerCodes, /^[A-Z0-9]{1,8}$/);
      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const netValueExpression = getNetValueExpression(investorScope);
      const groupingKey = groupByStock ? "stock_symbol" : "broker_code, stock_symbol";

      const rows = await executor.query<{ total_rows: string }>(`
        WITH grouped AS (
          SELECT
            ${groupByStock ? "'' AS broker_code" : "broker_code"},
            stock_symbol,
            sum(${netValueExpression}) AS total_net_value
          FROM analytics.broker_flow_daily
          WHERE 1 = 1
          ${buildDateWindowClause(from, to)}
          ${buildInClause("broker_code", normalizedBrokerCodes)}
          ${buildInClause("stock_symbol", normalizedStockSymbols)}
          GROUP BY ${groupByStock ? "stock_symbol" : groupingKey}
        )
        SELECT toString(count()) AS total_rows
        FROM grouped
      `);

      return Number(rows.at(0)?.total_rows ?? "0");
    },

    async getMatrixTotals({
      from,
      to,
      investorScope = "all",
      groupByStock = false,
      brokerCodes,
      stockSymbols,
    }) {
      const normalizedBrokerCodes = normalizeTokens(brokerCodes, /^[A-Z0-9]{1,8}$/);
      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const netValueExpression = getNetValueExpression(investorScope);
      const netLotExpression = `${getBuyLotExpression(investorScope)} - ${getSellLotExpression(investorScope)}`;

      return executor.query<BrokerFlowMatrixTotalRow>(`
        SELECT
          ${groupByStock ? "'' AS broker_code" : "broker_code"},
          stock_symbol,
          toString(sum(${netValueExpression})) AS total_net_value,
          toString(sum(${netLotExpression})) AS total_net_lot
        FROM analytics.broker_flow_daily
        WHERE 1 = 1
        ${buildDateWindowClause(from, to)}
        ${buildInClause("broker_code", normalizedBrokerCodes)}
        ${buildInClause("stock_symbol", normalizedStockSymbols)}
        GROUP BY ${groupByStock ? "stock_symbol" : "broker_code, stock_symbol"}
      `);
    },

    async getMatrixAccumulationTotals({
      from,
      to,
      investorScope = "all",
      groupByStock = false,
      brokerCodes,
      stockSymbols,
    }) {
      const normalizedBrokerCodes = normalizeTokens(brokerCodes, /^[A-Z0-9]{1,8}$/);
      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const netValueExpression = getNetValueExpression(investorScope);
      const netLotExpression = `${getBuyLotExpression(investorScope)} - ${getSellLotExpression(investorScope)}`;

      return executor.query<BrokerFlowMatrixAccumulationTotalRow>(`
        WITH daily AS (
          SELECT
            trade_date,
            ${groupByStock ? "'' AS broker_code" : "broker_code"},
            stock_symbol,
            sum(${netValueExpression}) AS daily_net_value,
            sum(${netLotExpression}) AS daily_net_lot
          FROM analytics.broker_flow_daily
          WHERE 1 = 1
          ${buildDateWindowClause(from, to)}
          ${buildInClause("broker_code", normalizedBrokerCodes)}
          ${buildInClause("stock_symbol", normalizedStockSymbols)}
          GROUP BY
            ${groupByStock ? "trade_date, stock_symbol" : "trade_date, broker_code, stock_symbol"}
        ),
        cumulative AS (
          SELECT
            trade_date,
            broker_code,
            stock_symbol,
            daily_net_value,
            daily_net_lot,
            sum(daily_net_lot) OVER (
              PARTITION BY broker_code, stock_symbol
              ORDER BY trade_date ASC
              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            ) AS cumulative_net_lot
          FROM daily
        )
        SELECT
          broker_code,
          stock_symbol,
          toString(sum(daily_net_value)) AS total_net_value,
          toString(sum(daily_net_lot)) AS total_net_lot,
          toString(min(cumulative_net_lot)) AS lowest_cumulative_net_lot
        FROM cumulative
        GROUP BY broker_code, stock_symbol
      `);
    },

    async getMatrixRows({
      from,
      to,
      investorScope = "all",
      groupByStock = false,
      brokerCodes,
      stockSymbols,
      limit = 200,
    }) {
      const normalizedBrokerCodes = normalizeTokens(brokerCodes, /^[A-Z0-9]{1,8}$/);
      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const netValueExpression = getNetValueExpression(investorScope);
      const netLotExpression = `${getBuyLotExpression(investorScope)} - ${getSellLotExpression(investorScope)}`;
      const buyFrequencyExpression = getBuyFrequencyExpression(investorScope);
      const sellFrequencyExpression = getSellFrequencyExpression(investorScope);
      const limitedRows = normalizeLimit(limit, 200, 1500);

      if (groupByStock) {
        return executor.query<BrokerFlowMatrixPointRow>(`
          WITH daily AS (
            SELECT
              trade_date,
              stock_symbol,
              sum(${netValueExpression}) AS daily_net_value,
              sum(${netLotExpression}) AS daily_net_lot,
              sum(${buyFrequencyExpression}) AS daily_buy_frequency,
              sum(${sellFrequencyExpression}) AS daily_sell_frequency
            FROM analytics.broker_flow_daily
            WHERE 1 = 1
            ${buildDateWindowClause(from, to)}
            ${buildInClause("broker_code", normalizedBrokerCodes)}
            ${buildInClause("stock_symbol", normalizedStockSymbols)}
            GROUP BY trade_date, stock_symbol
          ),
          ranked AS (
            SELECT
              stock_symbol,
              sum(daily_net_value) AS total_net_value,
              sum(daily_net_lot) AS total_net_lot
            FROM daily
            GROUP BY stock_symbol
            ORDER BY total_net_value DESC, stock_symbol ASC
            LIMIT ${limitedRows}
          )
          SELECT
            daily.trade_date,
            '' AS broker_code,
            daily.stock_symbol,
            toString(daily.daily_net_value) AS daily_net_value,
            toString(daily.daily_net_lot) AS daily_net_lot,
            toUInt32(daily.daily_buy_frequency) AS daily_buy_frequency,
            toUInt32(daily.daily_sell_frequency) AS daily_sell_frequency,
            toString(ranked.total_net_value) AS total_net_value,
            toString(ranked.total_net_lot) AS total_net_lot
          FROM daily
          INNER JOIN ranked
            ON ranked.stock_symbol = daily.stock_symbol
          ORDER BY
            ranked.total_net_value DESC,
            daily.stock_symbol ASC,
            daily.trade_date ASC
        `);
      }

      return executor.query<BrokerFlowMatrixPointRow>(`
        WITH daily AS (
          SELECT
            trade_date,
            broker_code,
            stock_symbol,
            sum(${netValueExpression}) AS daily_net_value,
            sum(${netLotExpression}) AS daily_net_lot,
            sum(${buyFrequencyExpression}) AS daily_buy_frequency,
            sum(${sellFrequencyExpression}) AS daily_sell_frequency
          FROM analytics.broker_flow_daily
          WHERE 1 = 1
          ${buildDateWindowClause(from, to)}
          ${buildInClause("broker_code", normalizedBrokerCodes)}
          ${buildInClause("stock_symbol", normalizedStockSymbols)}
          GROUP BY trade_date, broker_code, stock_symbol
        ),
        ranked AS (
          SELECT
            broker_code,
            stock_symbol,
            sum(daily_net_value) AS total_net_value,
            sum(daily_net_lot) AS total_net_lot
          FROM daily
          GROUP BY broker_code, stock_symbol
          ORDER BY total_net_value DESC, stock_symbol ASC, broker_code ASC
          LIMIT ${limitedRows}
        )
        SELECT
          daily.trade_date,
          daily.broker_code,
          daily.stock_symbol,
          toString(daily.daily_net_value) AS daily_net_value,
          toString(daily.daily_net_lot) AS daily_net_lot,
          toUInt32(daily.daily_buy_frequency) AS daily_buy_frequency,
          toUInt32(daily.daily_sell_frequency) AS daily_sell_frequency,
          toString(ranked.total_net_value) AS total_net_value,
          toString(ranked.total_net_lot) AS total_net_lot
        FROM daily
        INNER JOIN ranked
          ON ranked.broker_code = daily.broker_code
         AND ranked.stock_symbol = daily.stock_symbol
        ORDER BY
          ranked.total_net_value DESC,
          daily.stock_symbol ASC,
          daily.broker_code ASC,
          daily.trade_date ASC
      `);
    },

    async getMatrixRowsForSelection({
      from,
      to,
      investorScope = "all",
      groupByStock = false,
      brokerCodes,
      stockSymbols,
      pairs,
    }) {
      const normalizedBrokerCodes = normalizeTokens(brokerCodes, /^[A-Z0-9]{1,8}$/);
      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const netValueExpression = getNetValueExpression(investorScope);
      const netLotExpression = `${getBuyLotExpression(investorScope)} - ${getSellLotExpression(investorScope)}`;
      const buyFrequencyExpression = getBuyFrequencyExpression(investorScope);
      const sellFrequencyExpression = getSellFrequencyExpression(investorScope);
      const brokerClause = buildInClause("broker_code", normalizedBrokerCodes);
      const stockClause = groupByStock ? buildInClause("stock_symbol", normalizedStockSymbols) : "";
      const pairClause = groupByStock ? "" : buildPairInClause(pairs ?? []);

      if (groupByStock ? normalizedStockSymbols.length === 0 : pairClause.length === 0) {
        return [];
      }

      if (groupByStock) {
        return executor.query<BrokerFlowMatrixPointRow>(`
          WITH daily AS (
            SELECT
              trade_date,
              stock_symbol,
              sum(${netValueExpression}) AS daily_net_value,
              sum(${netLotExpression}) AS daily_net_lot,
              sum(${buyFrequencyExpression}) AS daily_buy_frequency,
              sum(${sellFrequencyExpression}) AS daily_sell_frequency
            FROM analytics.broker_flow_daily
            WHERE 1 = 1
            ${buildDateWindowClause(from, to)}
            ${brokerClause}
            ${stockClause}
            GROUP BY trade_date, stock_symbol
          ),
          totals AS (
            SELECT
              stock_symbol,
              sum(daily_net_value) AS total_net_value,
              sum(daily_net_lot) AS total_net_lot
            FROM daily
            GROUP BY stock_symbol
          )
          SELECT
            daily.trade_date,
            '' AS broker_code,
            daily.stock_symbol,
            toString(daily.daily_net_value) AS daily_net_value,
            toString(daily.daily_net_lot) AS daily_net_lot,
            toUInt32(daily.daily_buy_frequency) AS daily_buy_frequency,
            toUInt32(daily.daily_sell_frequency) AS daily_sell_frequency,
            toString(totals.total_net_value) AS total_net_value,
            toString(totals.total_net_lot) AS total_net_lot
          FROM daily
          INNER JOIN totals
            ON totals.stock_symbol = daily.stock_symbol
          ORDER BY
            daily.stock_symbol ASC,
            daily.trade_date ASC
        `);
      }

      return executor.query<BrokerFlowMatrixPointRow>(`
        WITH daily AS (
          SELECT
            trade_date,
            broker_code,
            stock_symbol,
            sum(${netValueExpression}) AS daily_net_value,
            sum(${netLotExpression}) AS daily_net_lot,
            sum(${buyFrequencyExpression}) AS daily_buy_frequency,
            sum(${sellFrequencyExpression}) AS daily_sell_frequency
          FROM analytics.broker_flow_daily
          WHERE 1 = 1
            ${buildDateWindowClause(from, to)}
            ${brokerClause}
            ${stockClause}
            ${pairClause}
            GROUP BY trade_date, broker_code, stock_symbol
        ),
        totals AS (
          SELECT
            broker_code,
            stock_symbol,
            sum(daily_net_value) AS total_net_value,
            sum(daily_net_lot) AS total_net_lot
          FROM daily
          GROUP BY broker_code, stock_symbol
        )
        SELECT
          daily.trade_date,
          daily.broker_code,
          daily.stock_symbol,
          toString(daily.daily_net_value) AS daily_net_value,
          toString(daily.daily_net_lot) AS daily_net_lot,
          toUInt32(daily.daily_buy_frequency) AS daily_buy_frequency,
          toUInt32(daily.daily_sell_frequency) AS daily_sell_frequency,
          toString(totals.total_net_value) AS total_net_value,
          toString(totals.total_net_lot) AS total_net_lot
        FROM daily
        INNER JOIN totals
          ON totals.broker_code = daily.broker_code
         AND totals.stock_symbol = daily.stock_symbol
        ORDER BY
          daily.stock_symbol ASC,
          daily.broker_code ASC,
          daily.trade_date ASC
      `);
    },

    async getBrokerDailyRows({
      brokerCode,
      from,
      to,
      investorScope = "all",
      stockSymbols,
      limit = 40,
    }) {
      const normalizedBrokerCode = normalizeTokens([brokerCode], /^[A-Z0-9]{1,8}$/).at(0);
      if (!normalizedBrokerCode) {
        return [];
      }

      const normalizedStockSymbols = normalizeTokens(stockSymbols, /^[A-Z0-9._-]{1,12}$/);
      const buyValueExpression = getBuyValueExpression(investorScope);
      const buyLotExpression = getBuyLotExpression(investorScope);
      const sellValueExpression = getSellValueExpression(investorScope);
      const sellLotExpression = getSellLotExpression(investorScope);
      const netValueExpression = getNetValueExpression(investorScope);
      const netLotExpression = `${buyLotExpression} - ${sellLotExpression}`;
      const limitedRows = normalizeLimit(limit, 40, 200);

      return executor.query<BrokerFlowBrokerDailyRow>(`
        WITH daily AS (
          SELECT
            trade_date,
            stock_symbol,
            sum(${buyValueExpression}) AS daily_buy_value,
            sum(${buyLotExpression}) AS daily_buy_lot,
            sum(${sellValueExpression}) AS daily_sell_value,
            sum(${sellLotExpression}) AS daily_sell_lot,
            sum(${netValueExpression}) AS daily_net_value,
            sum(${netLotExpression}) AS daily_net_lot
          FROM analytics.broker_flow_daily
          WHERE broker_code = ${quoteString(normalizedBrokerCode)}
          ${buildDateWindowClause(from, to)}
          ${buildInClause("stock_symbol", normalizedStockSymbols)}
          GROUP BY trade_date, stock_symbol
        ),
        ranked AS (
          SELECT
            stock_symbol,
            sum(daily_net_value) AS total_net_value
          FROM daily
          GROUP BY stock_symbol
          ORDER BY abs(total_net_value) DESC, stock_symbol ASC
          LIMIT ${limitedRows}
        )
        SELECT
          daily.trade_date,
          daily.stock_symbol,
          toString(daily.daily_buy_value) AS daily_buy_value,
          toString(daily.daily_buy_lot) AS daily_buy_lot,
          toString(daily.daily_sell_value) AS daily_sell_value,
          toString(daily.daily_sell_lot) AS daily_sell_lot,
          toString(daily.daily_net_value) AS daily_net_value,
          toString(daily.daily_net_lot) AS daily_net_lot,
          toString(ranked.total_net_value) AS total_net_value
        FROM daily
        INNER JOIN ranked
          ON ranked.stock_symbol = daily.stock_symbol
        ORDER BY
          abs(ranked.total_net_value) DESC,
          daily.stock_symbol ASC,
          daily.trade_date ASC
      `);
    },
  };
}
