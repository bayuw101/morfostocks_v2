import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import { buildExpandingWalkForwardSplits } from "@/features/model-evaluation/walk-forward-splits";
import { evaluateBaseline, type BaselineEvaluation } from "@/features/stock-ranking/baselines/evaluate-baselines";
import { loadBaselineDataset } from "@/features/stock-ranking/baselines/load-baseline-dataset";

export type WalkForwardBaselineResult = {
  baseline: BaselineEvaluation["baseline"];
  topK: number;
  foldCount: number;
  folds: Array<{
    fold: number;
    trainDates: string[];
    validationDates: string[];
    testDates: string[];
    testMeanRankIc: number | null;
    testMeanTopKReturn: number | null;
    testPositiveIcDates: number;
    testPositiveTopKDates: number;
    testAverageTurnover: number | null;
  }>;
  aggregate: {
    testDateCount: number;
    meanRankIc: number | null;
    meanTopKReturn: number | null;
    positiveIcDates: number;
    positiveTopKDates: number;
    averageTurnover: number | null;
  };
};

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export async function evaluateWalkForwardBaseline(params: {
  postgres: PostgresCommandExecutor;
  baseline: BaselineEvaluation["baseline"];
  topK?: number;
  minMedianDailyValue?: number;
  minTrainMonths?: number;
  validationMonths?: number;
  testMonths?: number;
  embargoMonths?: number;
}): Promise<WalkForwardBaselineResult> {
  const snapshotRows = await params.postgres.query<{ snapshot_id: string; decision_date: string }>({
    text: `
      SELECT snapshots.snapshot_id::text AS snapshot_id, snapshots.decision_date::text AS decision_date
      FROM market.universe_snapshots AS snapshots
      WHERE EXISTS (
        SELECT 1
        FROM market.neuron_observations AS observations
        INNER JOIN market.neuron_labels AS labels ON labels.observation_id = observations.observation_id
        WHERE observations.snapshot_id = snapshots.snapshot_id
      )
      ORDER BY snapshots.decision_date
    `,
    values: [],
  });
  const folds = buildExpandingWalkForwardSplits({
    snapshots: snapshotRows.map((row) => ({ snapshotId: row.snapshot_id, decisionDate: row.decision_date })),
    minTrainMonths: params.minTrainMonths,
    validationMonths: params.validationMonths,
    testMonths: params.testMonths,
    embargoMonths: params.embargoMonths,
  });
  const evaluationCache = new Map<string, BaselineEvaluation>();
  async function evaluation(snapshotId: string) {
    const cached = evaluationCache.get(snapshotId);
    if (cached) return cached;
    const observations = (await loadBaselineDataset({ postgres: params.postgres, snapshotId })).map((row) => ({
      ...row,
      eligible: row.eligible && (row.medianDailyValue20d ?? 0) >= (params.minMedianDailyValue ?? 0),
    }));
    const result = evaluateBaseline({ observations, baseline: params.baseline, topK: params.topK });
    evaluationCache.set(snapshotId, result);
    return result;
  }

  const foldResults: WalkForwardBaselineResult["folds"] = [];
  for (const fold of folds) {
    const testEvaluations = await Promise.all(fold.test.map((snapshot) => evaluation(snapshot.snapshotId)));
    const rankIcs = testEvaluations.flatMap((result) => result.rankIc == null ? [] : [result.rankIc]);
    const topReturns = testEvaluations.flatMap((result) => result.topKMeanSectorExcessReturn20d == null ? [] : [result.topKMeanSectorExcessReturn20d]);
    const turnovers: number[] = [];
    for (let index = 1; index < testEvaluations.length; index += 1) {
      const previous = new Set(testEvaluations[index - 1]?.predictions.slice(0, params.topK ?? 20).map((row) => row.symbol) ?? []);
      const current = testEvaluations[index]?.predictions.slice(0, params.topK ?? 20).map((row) => row.symbol) ?? [];
      if (current.length) turnovers.push(1 - current.filter((symbol) => previous.has(symbol)).length / current.length);
    }
    foldResults.push({
      fold: fold.fold,
      trainDates: fold.train.map((snapshot) => snapshot.decisionDate),
      validationDates: fold.validation.map((snapshot) => snapshot.decisionDate),
      testDates: fold.test.map((snapshot) => snapshot.decisionDate),
      testMeanRankIc: mean(rankIcs),
      testMeanTopKReturn: mean(topReturns),
      testPositiveIcDates: rankIcs.filter((value) => value > 0).length,
      testPositiveTopKDates: topReturns.filter((value) => value > 0).length,
      testAverageTurnover: mean(turnovers),
    });
  }
  const allRankIcs = foldResults.flatMap((fold) => fold.testMeanRankIc == null ? [] : [fold.testMeanRankIc]);
  const allTopReturns = foldResults.flatMap((fold) => fold.testMeanTopKReturn == null ? [] : [fold.testMeanTopKReturn]);
  const allTurnovers = foldResults.flatMap((fold) => fold.testAverageTurnover == null ? [] : [fold.testAverageTurnover]);
  return {
    baseline: params.baseline,
    topK: params.topK ?? 20,
    foldCount: foldResults.length,
    folds: foldResults,
    aggregate: {
      testDateCount: foldResults.reduce((sum, fold) => sum + fold.testDates.length, 0),
      meanRankIc: mean(allRankIcs),
      meanTopKReturn: mean(allTopReturns),
      positiveIcDates: foldResults.reduce((sum, fold) => sum + fold.testPositiveIcDates, 0),
      positiveTopKDates: foldResults.reduce((sum, fold) => sum + fold.testPositiveTopKDates, 0),
      averageTurnover: mean(allTurnovers),
    },
  };
}
