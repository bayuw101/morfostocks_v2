import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import { BASE_COST_MODEL_V0, CONSERVATIVE_COST_MODEL_V0, estimateRoundTripCostPct } from "@/features/model-evaluation/cost-model";
import { evaluateBaseline, type BaselineEvaluation } from "@/features/stock-ranking/baselines/evaluate-baselines";
import { loadBaselineDataset } from "@/features/stock-ranking/baselines/load-baseline-dataset";

const LIQUIDITY_SCENARIOS = [
  { name: "broad_1b", minMedianDailyValue: 1_000_000_000 },
  { name: "liquid_5b", minMedianDailyValue: 5_000_000_000 },
  { name: "conservative_10b", minMedianDailyValue: 10_000_000_000 },
] as const;

export async function evaluateLiquidityScenarios(params: {
  postgres: PostgresCommandExecutor;
  baseline: BaselineEvaluation["baseline"];
  topK?: number;
}) {
  const snapshots = await params.postgres.query<{ snapshot_id: string; decision_date: string }>({
    text: `SELECT snapshot_id::text AS snapshot_id, decision_date::text AS decision_date FROM market.universe_snapshots ORDER BY decision_date`,
    values: [],
  });
  const results = [];
  for (const scenario of LIQUIDITY_SCENARIOS) {
    const dates: Array<{
      decisionDate: string;
      coverage: number;
      rankIc: number | null;
      grossTopK: number | null;
      netTopKBase: number | null;
      netTopKConservative: number | null;
    }> = [];
    for (const snapshot of snapshots) {
      const observations = (await loadBaselineDataset({ postgres: params.postgres, snapshotId: snapshot.snapshot_id }))
        .map((row) => ({ ...row, eligible: row.eligible && (row.medianDailyValue20d ?? 0) >= scenario.minMedianDailyValue }));
      const evaluation = evaluateBaseline({ observations, baseline: params.baseline, topK: params.topK });
      const top = evaluation.predictions.slice(0, evaluation.topK).filter((row) => row.realizedSectorExcessReturn20d !== null);
      const gross = top.length ? top.reduce((sum, row) => sum + (row.realizedSectorExcessReturn20d ?? 0), 0) / top.length : null;
      const baseCost = top.length ? top.reduce((sum, row) => sum + estimateRoundTripCostPct(row.medianDailyValue20d ?? null, BASE_COST_MODEL_V0), 0) / top.length : null;
      const conservativeCost = top.length ? top.reduce((sum, row) => sum + estimateRoundTripCostPct(row.medianDailyValue20d ?? null, CONSERVATIVE_COST_MODEL_V0), 0) / top.length : null;
      dates.push({
        decisionDate: snapshot.decision_date,
        coverage: evaluation.coverage,
        rankIc: evaluation.rankIc,
        grossTopK: gross,
        netTopKBase: gross === null || baseCost === null ? null : gross - baseCost,
        netTopKConservative: gross === null || conservativeCost === null ? null : gross - conservativeCost,
      });
    }
    const numeric = (key: "rankIc" | "grossTopK" | "netTopKBase" | "netTopKConservative") => dates.flatMap((row) => row[key] === null ? [] : [row[key]]);
    const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    results.push({
      ...scenario,
      dates,
      aggregate: {
        averageCoverage: mean(dates.map((row) => row.coverage)),
        meanRankIc: mean(numeric("rankIc")),
        meanGrossTopK: mean(numeric("grossTopK")),
        meanNetTopKBase: mean(numeric("netTopKBase")),
        meanNetTopKConservative: mean(numeric("netTopKConservative")),
      },
    });
  }
  return { baseline: params.baseline, costModels: [BASE_COST_MODEL_V0.version, CONSERVATIVE_COST_MODEL_V0.version], scenarios: results };
}
