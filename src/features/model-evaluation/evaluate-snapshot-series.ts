import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import { evaluateBaseline, type BaselineEvaluation } from "@/features/stock-ranking/baselines/evaluate-baselines";
import { loadBaselineDataset } from "@/features/stock-ranking/baselines/load-baseline-dataset";

export type SnapshotSeriesEvaluation = {
  baseline: BaselineEvaluation["baseline"];
  snapshots: Array<{
    snapshotId: string;
    decisionDate: string;
    rankIc: number | null;
    topKMeanSectorExcessReturn20d: number | null;
    coverage: number;
    labeledCoverage: number;
    topSymbols: string[];
  }>;
  aggregate: {
    snapshotCount: number;
    meanRankIc: number | null;
    positiveRankIcCount: number;
    meanTopKSectorExcessReturn20d: number | null;
    topKPositiveCount: number;
    averageCoverage: number;
    averageLabeledCoverage: number;
    averageTurnover: number | null;
  };
};

function mean(values: number[]) {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function evaluateSnapshotSeries(params: {
  postgres: PostgresCommandExecutor;
  baseline: BaselineEvaluation["baseline"];
  topK?: number;
  from?: string;
  to?: string;
  minMedianDailyValue?: number;
}): Promise<SnapshotSeriesEvaluation> {
  const filters: string[] = [];
  const values: string[] = [];
  if (params.from) {
    values.push(params.from);
    filters.push(`decision_date >= $${values.length}::date`);
  }
  if (params.to) {
    values.push(params.to);
    filters.push(`decision_date <= $${values.length}::date`);
  }
  const rows = await params.postgres.query<{ snapshot_id: string; decision_date: string }>({
    text: `SELECT snapshot_id::text AS snapshot_id, decision_date::text AS decision_date FROM market.universe_snapshots ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""} ORDER BY decision_date`,
    values,
  });
  const snapshots: SnapshotSeriesEvaluation["snapshots"] = [];
  for (const row of rows) {
    const loadedObservations = await loadBaselineDataset({ postgres: params.postgres, snapshotId: row.snapshot_id });
    const observations = loadedObservations.map((observation) => ({
      ...observation,
      eligible: observation.eligible &&
        (observation.medianDailyValue20d ?? 0) >= (params.minMedianDailyValue ?? 0),
    }));
    const evaluation = evaluateBaseline({ observations, baseline: params.baseline, topK: params.topK });
    snapshots.push({
      snapshotId: row.snapshot_id,
      decisionDate: row.decision_date,
      rankIc: evaluation.rankIc,
      topKMeanSectorExcessReturn20d: evaluation.topKMeanSectorExcessReturn20d,
      coverage: evaluation.coverage,
      labeledCoverage: evaluation.labeledCoverage,
      topSymbols: evaluation.predictions.slice(0, evaluation.topK).map((prediction) => prediction.symbol),
    });
  }
  const turnover: number[] = [];
  for (let index = 1; index < snapshots.length; index += 1) {
    const previous = new Set(snapshots[index - 1]?.topSymbols ?? []);
    const current = snapshots[index]?.topSymbols ?? [];
    if (current.length > 0) turnover.push(1 - current.filter((symbol) => previous.has(symbol)).length / current.length);
  }
  const rankIcs = snapshots.flatMap((snapshot) => snapshot.rankIc === null ? [] : [snapshot.rankIc]);
  const topReturns = snapshots.flatMap((snapshot) => snapshot.topKMeanSectorExcessReturn20d === null ? [] : [snapshot.topKMeanSectorExcessReturn20d]);

  return {
    baseline: params.baseline,
    snapshots,
    aggregate: {
      snapshotCount: snapshots.length,
      meanRankIc: mean(rankIcs),
      positiveRankIcCount: rankIcs.filter((value) => value > 0).length,
      meanTopKSectorExcessReturn20d: mean(topReturns),
      topKPositiveCount: topReturns.filter((value) => value > 0).length,
      averageCoverage: mean(snapshots.map((snapshot) => snapshot.coverage)) ?? 0,
      averageLabeledCoverage: mean(snapshots.map((snapshot) => snapshot.labeledCoverage)) ?? 0,
      averageTurnover: mean(turnover),
    },
  };
}
