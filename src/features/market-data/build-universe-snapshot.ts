import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import {
  buildUniverseSnapshot,
  DEFAULT_UNIVERSE_POLICY,
  type UniverseCandidate,
  type UniversePolicy,
} from "@/features/market-data/universe-policy";

type UniverseCandidateRecord = {
  symbol: string;
  is_active: boolean;
  sector: string | null;
  price_history_days: number;
  median_daily_value: number | null;
  median_daily_frequency: number | null;
  latest_trading_date: string | null;
  has_corrupt_ohlc: boolean;
};

function normalizeRecord(record: UniverseCandidateRecord): UniverseCandidate {
  return {
    symbol: record.symbol,
    isActive: record.is_active,
    sector: record.sector,
    priceHistoryDays: Number(record.price_history_days),
    medianDailyValue: record.median_daily_value === null ? null : Number(record.median_daily_value),
    medianDailyFrequency:
      record.median_daily_frequency === null ? null : Number(record.median_daily_frequency),
    latestTradingDate: record.latest_trading_date,
    hasCorruptOhlc: Boolean(record.has_corrupt_ohlc),
  };
}

export async function loadUniverseCandidates(params: {
  postgres: PostgresCommandExecutor;
  decisionDate: string;
  policy?: UniversePolicy;
}) {
  const policy = params.policy ?? DEFAULT_UNIVERSE_POLICY;
  const records = await params.postgres.query<UniverseCandidateRecord>({
    text: `
      WITH eligible_bars AS (
        SELECT
          daily.stock_symbol,
          daily.trading_date,
          daily.value::double precision AS value,
          daily.frequency::double precision AS frequency,
          (
            daily.open <= 0 OR
            daily.high <= 0 OR
            daily.low <= 0 OR
            daily.close <= 0 OR
            daily.high < daily.low OR
            daily.volume < 0 OR
            daily.value < 0 OR
            daily.frequency < 0
          ) AS corrupt
        FROM market.daily_ohlc AS daily
        WHERE daily.trading_date <= $1::date
      ),
      ranked_bars AS (
        SELECT
          eligible_bars.*,
          ROW_NUMBER() OVER (
            PARTITION BY eligible_bars.stock_symbol
            ORDER BY eligible_bars.trading_date DESC
          ) AS recency_rank
        FROM eligible_bars
      ),
      history AS (
        SELECT
          ranked_bars.stock_symbol,
          COUNT(*)::int AS price_history_days,
          MAX(ranked_bars.trading_date)::text AS latest_trading_date,
          BOOL_OR(ranked_bars.corrupt) AS has_corrupt_ohlc,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ranked_bars.value)
            FILTER (WHERE ranked_bars.recency_rank <= $2 AND ranked_bars.value > 0)
            AS median_daily_value,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ranked_bars.frequency)
            FILTER (WHERE ranked_bars.recency_rank <= $2 AND ranked_bars.frequency > 0)
            AS median_daily_frequency
        FROM ranked_bars
        GROUP BY ranked_bars.stock_symbol
      )
      SELECT
        stocks.symbol,
        stocks.is_active,
        NULLIF(TRIM(stocks.sector), '') AS sector,
        COALESCE(history.price_history_days, 0)::int AS price_history_days,
        history.median_daily_value::double precision AS median_daily_value,
        history.median_daily_frequency::double precision AS median_daily_frequency,
        history.latest_trading_date,
        COALESCE(history.has_corrupt_ohlc, false) AS has_corrupt_ohlc
      FROM app.stocks AS stocks
      LEFT JOIN history
        ON history.stock_symbol = stocks.symbol
      ORDER BY stocks.symbol ASC
    `,
    values: [params.decisionDate, policy.liquidityLookbackDays],
  });

  return records.map(normalizeRecord);
}

export async function createUniverseSnapshot(params: {
  postgres: PostgresCommandExecutor;
  decisionDate: string;
  policy?: UniversePolicy;
}) {
  const policy = params.policy ?? DEFAULT_UNIVERSE_POLICY;
  const candidates = await loadUniverseCandidates({ ...params, policy });
  return buildUniverseSnapshot({ candidates, decisionDate: params.decisionDate, policy });
}
