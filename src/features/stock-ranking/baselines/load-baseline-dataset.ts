import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import type { BaselineObservation } from "@/features/stock-ranking/baselines/evaluate-baselines";

type BaselineRecord = {
  symbol: string;
  eligible: boolean;
  sector: string | null;
  features: {
    price?: { return5d?: number | null; return20d?: number | null; volumeRatio20d?: number | null; medianDailyValue20d?: number | null; realizedVolatility20d?: number | null } | null;
    brokerFlow5d?: { netToGrossRatio?: number | null } | null;
    brokerFlow20d?: { netToGrossRatio?: number | null } | null;
  };
  labels: { sectorExcessReturn20d?: number | null } | null;
};

export async function loadBaselineDataset(params: {
  postgres: PostgresCommandExecutor;
  snapshotId: string;
}): Promise<BaselineObservation[]> {
  const rows = await params.postgres.query<BaselineRecord>({
    text: `
      SELECT
        observations.stock_symbol AS symbol,
        eligibility.eligible,
        eligibility.sector,
        observations.features,
        labels.labels
      FROM market.neuron_observations AS observations
      INNER JOIN market.eligibility_decisions AS eligibility
        ON eligibility.snapshot_id = observations.snapshot_id
        AND eligibility.stock_symbol = observations.stock_symbol
      LEFT JOIN market.neuron_labels AS labels
        ON labels.observation_id = observations.observation_id
      WHERE observations.snapshot_id = $1::uuid
      ORDER BY observations.stock_symbol
    `,
    values: [params.snapshotId],
  });
  const sectorReturnBySymbol = new Map<string, number>();
  const sectorGroups = new Map<string, number[]>();
  for (const row of rows) {
    const return5d = row.features.price?.return5d;
    if (row.sector && return5d != null) sectorGroups.set(row.sector, [...(sectorGroups.get(row.sector) ?? []), return5d]);
  }
  for (const row of rows) {
    const values = row.sector ? sectorGroups.get(row.sector) : undefined;
    if (values?.length) sectorReturnBySymbol.set(row.symbol, values.reduce((sum, value) => sum + value, 0) / values.length);
  }

  return rows.map((row) => ({
    symbol: row.symbol,
    eligible: row.eligible,
    sector: row.sector,
    return5d: row.features.price?.return5d ?? null,
    return20d: row.features.price?.return20d ?? null,
    volumeRatio20d: row.features.price?.volumeRatio20d ?? null,
    brokerNetToGross5d: row.features.brokerFlow5d?.netToGrossRatio ?? null,
    brokerNetToGross20d: row.features.brokerFlow20d?.netToGrossRatio ?? null,
    medianDailyValue20d: row.features.price?.medianDailyValue20d ?? null,
    realizedVolatility20d: row.features.price?.realizedVolatility20d ?? null,
    sectorRelativeReturn5d: row.features.price?.return5d == null || !sectorReturnBySymbol.has(row.symbol)
      ? null
      : row.features.price.return5d - (sectorReturnBySymbol.get(row.symbol) ?? 0),
    realizedSectorExcessReturn20d: row.labels?.sectorExcessReturn20d ?? null,
  }));
}
