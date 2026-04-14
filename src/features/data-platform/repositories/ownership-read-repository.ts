import type { PostgresCommandExecutor } from "@/features/data-platform/repositories/types";

export type OwnershipScreenerRow = {
  snapshot_date: string;
  symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  holder_count: number;
  foreign_holder_count: number;
  major_holder_count: number;
  tracked_percentage: number;
  foreign_percentage: number;
  domestic_percentage: number;
  unknown_percentage: number;
  top_holder_percentage: number;
  top3_percentage: number;
  top5_percentage: number;
  latest_change_count: number;
  latest_change_abs_percentage: number;
  is_liquid: boolean;
};

export type OwnershipHolderRow = {
  snapshot_date: string;
  previous_snapshot_date: string | null;
  stock_symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  investor_name: string;
  investor_type: string;
  local_foreign_code: "D" | "F" | "U";
  nationality: string;
  domicile: string;
  total_holding_shares: string;
  percentage: number;
  latest_change_type: "added" | "removed" | "increase" | "decrease" | null;
  previous_percentage: number | null;
  new_percentage: number | null;
  change_percentage: number | null;
};

export type OwnershipInvestorOverviewRow = {
  investor_name: string;
  investor_type: string | null;
  current_positions_count: number;
  major_positions_count: number;
  total_current_percentage: number;
  largest_position_percentage: number;
  foreign_positions_count: number;
  domestic_positions_count: number;
  last_activity_date: string | null;
  added_count: number;
  removed_count: number;
  increase_count: number;
  decrease_count: number;
};

export type OwnershipInvestorPortfolioRow = {
  snapshot_date: string | null;
  previous_snapshot_date: string | null;
  stock_symbol: string;
  issuer_name: string | null;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  investor_name: string;
  investor_type: string | null;
  local_foreign_code: "D" | "F" | "U" | null;
  nationality: string | null;
  domicile: string | null;
  total_holding_shares: string;
  percentage: number;
  latest_change_type: "added" | "removed" | "increase" | "decrease" | null;
  previous_percentage: number | null;
  new_percentage: number | null;
  change_percentage: number | null;
};

export type OwnershipInvestorTimelineRow = {
  snapshot_date: string;
  stock_symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  change_type: "added" | "removed" | "increase" | "decrease";
  previous_percentage: number;
  new_percentage: number;
  change_percentage: number;
  previous_total_holding_shares: string;
  new_total_holding_shares: string;
  change_total_holding_shares: string;
};

export type OwnershipNetworkInvestorRow = {
  snapshot_date: string;
  investor_name: string;
  investor_type: string;
  local_foreign_code: "D" | "F" | "U";
  nationality: string;
  domicile: string;
  percentage: number;
  total_holding_shares: string;
};

export type OwnershipNetworkStockRow = {
  snapshot_date: string;
  stock_symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  percentage: number;
  total_holding_shares: string;
};

export interface OwnershipReadRepository {
  listLatestSnapshotOverview(params?: {
    query?: string;
    limit?: number;
  }): Promise<OwnershipScreenerRow[]>;
  getLatestHoldersBySymbol(symbol: string): Promise<OwnershipHolderRow[]>;
  listInvestorOverview(params?: {
    query?: string;
    limit?: number;
  }): Promise<OwnershipInvestorOverviewRow[]>;
  getInvestorCurrentPortfolio(investorName: string): Promise<OwnershipInvestorPortfolioRow[]>;
  getInvestorTimeline(params: {
    investorName: string;
    limit?: number;
  }): Promise<OwnershipInvestorTimelineRow[]>;
  listLatestNetworkInvestorsBySymbol(params: {
    symbol: string;
    limit?: number;
    excludeInvestorName?: string;
  }): Promise<OwnershipNetworkInvestorRow[]>;
  listLatestNetworkStocksByInvestor(params: {
    investorName: string;
    limit?: number;
    excludeSymbol?: string;
  }): Promise<OwnershipNetworkStockRow[]>;
}

function normalizeLimit(limit: number | undefined, fallback: number) {
  if (!limit || !Number.isFinite(limit)) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.floor(limit), 1_000));
}

export function createOwnershipReadRepository(
  executor: PostgresCommandExecutor,
): OwnershipReadRepository {
  return {
    async listLatestSnapshotOverview({ query = "", limit = 300 } = {}) {
      return executor.query<OwnershipScreenerRow>({
        text: `
          WITH latest_snapshot AS (
            SELECT MAX(current_row.snapshot_date) AS snapshot_date
            FROM "market"."ownership_current" AS current_row
          ),
          ranked AS (
            SELECT
              current_row.snapshot_date,
              current_row.stock_symbol,
              current_row.issuer_name,
              current_row.local_foreign_code,
              current_row.percentage::double precision AS percentage,
              ROW_NUMBER() OVER (
                PARTITION BY current_row.stock_symbol
                ORDER BY
                  current_row.percentage DESC,
                  current_row.total_holding_shares DESC,
                current_row.investor_name ASC
              ) AS holder_rank
            FROM "market"."ownership_current" AS current_row
            INNER JOIN latest_snapshot
              ON latest_snapshot.snapshot_date = current_row.snapshot_date
          ),
          aggregated AS (
            SELECT
              ranked.snapshot_date::text AS snapshot_date,
              ranked.stock_symbol AS symbol,
              MAX(ranked.issuer_name) AS issuer_name,
              COUNT(*)::int AS holder_count,
              COUNT(*) FILTER (WHERE ranked.local_foreign_code = 'F')::int AS foreign_holder_count,
              COUNT(*) FILTER (WHERE ranked.percentage >= 5)::int AS major_holder_count,
              COALESCE(SUM(ranked.percentage), 0)::double precision AS tracked_percentage,
              COALESCE(SUM(ranked.percentage) FILTER (WHERE ranked.local_foreign_code = 'F'), 0)::double precision AS foreign_percentage,
              COALESCE(SUM(ranked.percentage) FILTER (WHERE ranked.local_foreign_code = 'D'), 0)::double precision AS domestic_percentage,
              COALESCE(SUM(ranked.percentage) FILTER (WHERE ranked.local_foreign_code = 'U'), 0)::double precision AS unknown_percentage,
              COALESCE(MAX(ranked.percentage), 0)::double precision AS top_holder_percentage,
              COALESCE(SUM(ranked.percentage) FILTER (WHERE ranked.holder_rank <= 3), 0)::double precision AS top3_percentage,
              COALESCE(SUM(ranked.percentage) FILTER (WHERE ranked.holder_rank <= 5), 0)::double precision AS top5_percentage
            FROM ranked
            GROUP BY
              ranked.snapshot_date,
              ranked.stock_symbol
          ),
          latest_changes AS (
            SELECT
              ownership_change.snapshot_date::text AS snapshot_date,
              ownership_change.stock_symbol AS symbol,
              COUNT(*)::int AS latest_change_count,
              COALESCE(SUM(ABS(ownership_change.change_percentage)), 0)::double precision AS latest_change_abs_percentage
            FROM "market"."ownership_changes" AS ownership_change
            INNER JOIN latest_snapshot
              ON latest_snapshot.snapshot_date = ownership_change.snapshot_date
            GROUP BY
              ownership_change.snapshot_date,
              ownership_change.stock_symbol
          )
          SELECT
            aggregated.snapshot_date,
            aggregated.symbol,
            aggregated.issuer_name,
            NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
            NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
            NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
            NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
            aggregated.holder_count,
            aggregated.foreign_holder_count,
            aggregated.major_holder_count,
            aggregated.tracked_percentage,
            aggregated.foreign_percentage,
            aggregated.domestic_percentage,
            aggregated.unknown_percentage,
            aggregated.top_holder_percentage,
            aggregated.top3_percentage,
            aggregated.top5_percentage,
            COALESCE(latest_changes.latest_change_count, 0)::int AS latest_change_count,
            COALESCE(latest_changes.latest_change_abs_percentage, 0)::double precision AS latest_change_abs_percentage,
            COALESCE(
              (COALESCE(stocks.indexes_json, '[]'::jsonb) ?| ARRAY['IDX30', 'LQ45', 'IDX80', 'KOMPAS100']),
              FALSE
            ) AS is_liquid
          FROM aggregated
          LEFT JOIN "app"."stocks" AS stocks
            ON stocks.symbol = aggregated.symbol
          LEFT JOIN latest_changes
            ON latest_changes.snapshot_date = aggregated.snapshot_date
            AND latest_changes.symbol = aggregated.symbol
          WHERE (
            $1 = ''
            OR aggregated.symbol ILIKE $2
            OR aggregated.issuer_name ILIKE $2
            OR COALESCE(stocks.name, '') ILIKE $2
          )
          ORDER BY
            COALESCE(latest_changes.latest_change_count, 0) DESC,
            COALESCE(latest_changes.latest_change_abs_percentage, 0) DESC,
            aggregated.top3_percentage DESC,
            aggregated.tracked_percentage DESC,
            aggregated.symbol ASC
          LIMIT $3
        `,
        values: [query.trim(), `%${query.trim()}%`, normalizeLimit(limit, 300)],
      });
    },

    async getLatestHoldersBySymbol(symbol) {
      return executor.query<OwnershipHolderRow>({
        text: `
          WITH latest_snapshot AS (
            SELECT
              upload_row.snapshot_date,
              upload_row.previous_snapshot_date
            FROM "market"."ownership_uploads" AS upload_row
            ORDER BY upload_row.uploaded_at DESC
            LIMIT 1
          )
          SELECT
            current_row.snapshot_date::text AS snapshot_date,
            latest_snapshot.previous_snapshot_date::text AS previous_snapshot_date,
            current_row.stock_symbol,
            current_row.issuer_name,
            NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
            NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
            NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
            NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
            current_row.investor_name,
            current_row.investor_type,
            current_row.local_foreign_code::text AS local_foreign_code,
            current_row.nationality,
            current_row.domicile,
            current_row.total_holding_shares::text AS total_holding_shares,
            current_row.percentage::double precision AS percentage,
            ownership_change.change_type::text AS latest_change_type,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.previous_percentage::double precision
            END AS previous_percentage,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.new_percentage::double precision
            END AS new_percentage,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.change_percentage::double precision
            END AS change_percentage
          FROM "market"."ownership_current" AS current_row
          INNER JOIN latest_snapshot
            ON latest_snapshot.snapshot_date = current_row.snapshot_date
          LEFT JOIN "app"."stocks" AS stocks
            ON stocks.symbol = current_row.stock_symbol
          LEFT JOIN "market"."ownership_changes" AS ownership_change
            ON ownership_change.snapshot_date = current_row.snapshot_date
            AND ownership_change.stock_symbol = current_row.stock_symbol
            AND ownership_change.investor_name = current_row.investor_name
          WHERE current_row.stock_symbol = $1
          ORDER BY
            current_row.percentage DESC,
            current_row.total_holding_shares DESC,
            current_row.investor_name ASC
        `,
        values: [symbol.trim().toUpperCase()],
      });
    },

    async listInvestorOverview({ query = "", limit = 240 } = {}) {
      return executor.query<OwnershipInvestorOverviewRow>({
        text: `
          WITH latest_snapshot AS (
            SELECT MAX(current_row.snapshot_date) AS snapshot_date
            FROM "market"."ownership_current" AS current_row
          ),
          matching_investors AS (
            SELECT DISTINCT current_row.investor_name
            FROM "market"."ownership_current" AS current_row
            INNER JOIN latest_snapshot
              ON latest_snapshot.snapshot_date = current_row.snapshot_date
            WHERE $1 = '' OR current_row.investor_name ILIKE $2

            UNION

            SELECT DISTINCT ownership_change.investor_name
            FROM "market"."ownership_changes" AS ownership_change
            WHERE $1 <> '' AND ownership_change.investor_name ILIKE $2
          ),
          current_positions AS (
            SELECT
              current_row.investor_name,
              MAX(current_row.investor_type) AS investor_type,
              COUNT(*)::int AS current_positions_count,
              COUNT(*) FILTER (WHERE current_row.percentage >= 5)::int AS major_positions_count,
              COALESCE(SUM(current_row.percentage), 0)::double precision AS total_current_percentage,
              COALESCE(MAX(current_row.percentage), 0)::double precision AS largest_position_percentage,
              COUNT(*) FILTER (WHERE current_row.local_foreign_code = 'F')::int AS foreign_positions_count,
              COUNT(*) FILTER (WHERE current_row.local_foreign_code = 'D')::int AS domestic_positions_count
            FROM "market"."ownership_current" AS current_row
            INNER JOIN latest_snapshot
              ON latest_snapshot.snapshot_date = current_row.snapshot_date
            GROUP BY current_row.investor_name
          ),
          activity AS (
            SELECT
              ownership_change.investor_name,
              MAX(ownership_change.snapshot_date)::text AS last_activity_date,
              COUNT(*) FILTER (WHERE ownership_change.change_type = 'added')::int AS added_count,
              COUNT(*) FILTER (WHERE ownership_change.change_type = 'removed')::int AS removed_count,
              COUNT(*) FILTER (WHERE ownership_change.change_type = 'increase')::int AS increase_count,
              COUNT(*) FILTER (WHERE ownership_change.change_type = 'decrease')::int AS decrease_count
            FROM "market"."ownership_changes" AS ownership_change
            GROUP BY ownership_change.investor_name
          )
          SELECT
            matching_investors.investor_name,
            current_positions.investor_type,
            COALESCE(current_positions.current_positions_count, 0)::int AS current_positions_count,
            COALESCE(current_positions.major_positions_count, 0)::int AS major_positions_count,
            COALESCE(current_positions.total_current_percentage, 0)::double precision AS total_current_percentage,
            COALESCE(current_positions.largest_position_percentage, 0)::double precision AS largest_position_percentage,
            COALESCE(current_positions.foreign_positions_count, 0)::int AS foreign_positions_count,
            COALESCE(current_positions.domestic_positions_count, 0)::int AS domestic_positions_count,
            activity.last_activity_date,
            COALESCE(activity.added_count, 0)::int AS added_count,
            COALESCE(activity.removed_count, 0)::int AS removed_count,
            COALESCE(activity.increase_count, 0)::int AS increase_count,
            COALESCE(activity.decrease_count, 0)::int AS decrease_count
          FROM matching_investors
          LEFT JOIN current_positions
            ON current_positions.investor_name = matching_investors.investor_name
          LEFT JOIN activity
            ON activity.investor_name = matching_investors.investor_name
          ORDER BY
            COALESCE(current_positions.current_positions_count, 0) DESC,
            COALESCE(current_positions.total_current_percentage, 0) DESC,
            matching_investors.investor_name ASC
          LIMIT $3
        `,
        values: [query.trim(), `%${query.trim()}%`, normalizeLimit(limit, 240)],
      });
    },

    async getInvestorCurrentPortfolio(investorName) {
      return executor.query<OwnershipInvestorPortfolioRow>({
        text: `
          WITH latest_upload AS (
            SELECT
              upload_row.snapshot_date,
              upload_row.previous_snapshot_date
            FROM "market"."ownership_uploads" AS upload_row
            ORDER BY upload_row.uploaded_at DESC
            LIMIT 1
          )
          SELECT
            latest_upload.snapshot_date::text AS snapshot_date,
            latest_upload.previous_snapshot_date::text AS previous_snapshot_date,
            current_row.stock_symbol,
            current_row.issuer_name,
            NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
            NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
            NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
            NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
            COALESCE(current_row.investor_name, $1) AS investor_name,
            current_row.investor_type,
            current_row.local_foreign_code::text AS local_foreign_code,
            current_row.nationality,
            current_row.domicile,
            COALESCE(current_row.total_holding_shares, 0)::text AS total_holding_shares,
            COALESCE(current_row.percentage::double precision, 0)::double precision AS percentage,
            ownership_change.change_type::text AS latest_change_type,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.previous_percentage::double precision
            END AS previous_percentage,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.new_percentage::double precision
            END AS new_percentage,
            CASE
              WHEN ownership_change.id IS NULL THEN NULL
              ELSE ownership_change.change_percentage::double precision
            END AS change_percentage
          FROM latest_upload
          LEFT JOIN "market"."ownership_current" AS current_row
            ON current_row.snapshot_date = latest_upload.snapshot_date
            AND current_row.investor_name = $1
          LEFT JOIN "app"."stocks" AS stocks
            ON stocks.symbol = current_row.stock_symbol
          LEFT JOIN "market"."ownership_changes" AS ownership_change
            ON ownership_change.snapshot_date = latest_upload.snapshot_date
            AND ownership_change.stock_symbol = current_row.stock_symbol
            AND ownership_change.investor_name = $1
          WHERE current_row.investor_name = $1
          ORDER BY
            current_row.percentage DESC,
            current_row.total_holding_shares DESC,
            current_row.stock_symbol ASC
        `,
        values: [investorName.trim()],
      });
    },

    async getInvestorTimeline({ investorName, limit = 120 }) {
      return executor.query<OwnershipInvestorTimelineRow>({
        text: `
          SELECT
            ownership_change.snapshot_date::text AS snapshot_date,
            ownership_change.stock_symbol,
            ownership_change.issuer_name,
            NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
            NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
            ownership_change.change_type::text AS change_type,
            ownership_change.previous_percentage::double precision AS previous_percentage,
            ownership_change.new_percentage::double precision AS new_percentage,
            ownership_change.change_percentage::double precision AS change_percentage,
            ownership_change.previous_total_holding_shares::text AS previous_total_holding_shares,
            ownership_change.new_total_holding_shares::text AS new_total_holding_shares,
            ownership_change.change_total_holding_shares::text AS change_total_holding_shares
          FROM "market"."ownership_changes" AS ownership_change
          LEFT JOIN "app"."stocks" AS stocks
            ON stocks.symbol = ownership_change.stock_symbol
          WHERE ownership_change.investor_name = $1
          ORDER BY
            ownership_change.snapshot_date DESC,
            ABS(ownership_change.change_percentage) DESC,
            ownership_change.stock_symbol ASC
          LIMIT $2
        `,
        values: [investorName.trim(), normalizeLimit(limit, 120)],
      });
    },

    async listLatestNetworkInvestorsBySymbol({
      symbol,
      limit = 12,
      excludeInvestorName = "",
    }) {
      return executor.query<OwnershipNetworkInvestorRow>({
        text: `
          WITH latest_snapshot AS (
            SELECT MAX(current_row.snapshot_date) AS snapshot_date
            FROM "market"."ownership_current" AS current_row
          )
          SELECT
            current_row.snapshot_date::text AS snapshot_date,
            current_row.investor_name,
            current_row.investor_type,
            current_row.local_foreign_code::text AS local_foreign_code,
            current_row.nationality,
            current_row.domicile,
            current_row.percentage::double precision AS percentage,
            current_row.total_holding_shares::text AS total_holding_shares
          FROM "market"."ownership_current" AS current_row
          INNER JOIN latest_snapshot
            ON latest_snapshot.snapshot_date = current_row.snapshot_date
          WHERE current_row.stock_symbol = $1
            AND ($2 = '' OR current_row.investor_name <> $2)
          ORDER BY
            current_row.percentage DESC,
            current_row.total_holding_shares DESC,
            current_row.investor_name ASC
          LIMIT $3
        `,
        values: [
          symbol.trim().toUpperCase(),
          excludeInvestorName.trim(),
          normalizeLimit(limit, 12),
        ],
      });
    },

    async listLatestNetworkStocksByInvestor({
      investorName,
      limit = 12,
      excludeSymbol = "",
    }) {
      return executor.query<OwnershipNetworkStockRow>({
        text: `
          WITH latest_snapshot AS (
            SELECT MAX(current_row.snapshot_date) AS snapshot_date
            FROM "market"."ownership_current" AS current_row
          )
          SELECT
            current_row.snapshot_date::text AS snapshot_date,
            current_row.stock_symbol,
            current_row.issuer_name,
            NULLIF(TRIM(COALESCE(stocks.name, '')), '') AS stock_name,
            NULLIF(TRIM(COALESCE(stocks.icon_url, '')), '') AS icon_url,
            NULLIF(TRIM(COALESCE(stocks.sector, '')), '') AS sector,
            NULLIF(TRIM(COALESCE(stocks.sub_sector, '')), '') AS sub_sector,
            current_row.percentage::double precision AS percentage,
            current_row.total_holding_shares::text AS total_holding_shares
          FROM "market"."ownership_current" AS current_row
          INNER JOIN latest_snapshot
            ON latest_snapshot.snapshot_date = current_row.snapshot_date
          LEFT JOIN "app"."stocks" AS stocks
            ON stocks.symbol = current_row.stock_symbol
          WHERE current_row.investor_name = $1
            AND ($2 = '' OR current_row.stock_symbol <> $2)
          ORDER BY
            current_row.percentage DESC,
            current_row.total_holding_shares DESC,
            current_row.stock_symbol ASC
          LIMIT $3
        `,
        values: [investorName.trim(), excludeSymbol.trim().toUpperCase(), normalizeLimit(limit, 12)],
      });
    },
  };
}
