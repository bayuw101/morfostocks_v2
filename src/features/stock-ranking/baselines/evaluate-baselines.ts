export type BaselineObservation = {
  symbol: string;
  eligible: boolean;
  sector: string | null;
  return5d: number | null;
  return20d: number | null;
  volumeRatio20d: number | null;
  brokerNetToGross5d: number | null;
  brokerNetToGross20d: number | null;
  sectorRelativeReturn5d: number | null;
  medianDailyValue20d?: number | null;
  realizedVolatility20d?: number | null;
  realizedSectorExcessReturn20d: number | null;
};

export type BaselinePrediction = BaselineObservation & {
  score: number;
  rank: number;
};

export type BaselineEvaluation = {
  baseline: "momentum_20d" | "sector_neutral_momentum" | "flow_aware_swing_v0" | "normalized_swing_v1";
  coverage: number;
  labeledCoverage: number;
  rankIc: number | null;
  topK: number;
  topKMeanSectorExcessReturn20d: number | null;
  predictions: BaselinePrediction[];
};

function percentileRanks(values: Array<{ index: number; value: number }>) {
  const sorted = [...values].sort((left, right) => left.value - right.value);
  const ranks = new Map<number, number>();
  sorted.forEach((row, index) => ranks.set(row.index, sorted.length <= 1 ? 0.5 : index / (sorted.length - 1)));
  return ranks;
}

function spearman(rows: Array<{ prediction: number; outcome: number }>) {
  if (rows.length < 3) return null;
  const predictionRanks = percentileRanks(rows.map((row, index) => ({ index, value: row.prediction })));
  const outcomeRanks = percentileRanks(rows.map((row, index) => ({ index, value: row.outcome })));
  const x = rows.map((_, index) => predictionRanks.get(index) ?? 0);
  const y = rows.map((_, index) => outcomeRanks.get(index) ?? 0);
  const meanX = x.reduce((sum, value) => sum + value, 0) / x.length;
  const meanY = y.reduce((sum, value) => sum + value, 0) / y.length;
  const numerator = x.reduce((sum, value, index) => sum + (value - meanX) * ((y[index] ?? 0) - meanY), 0);
  const denominator = Math.sqrt(
    x.reduce((sum, value) => sum + (value - meanX) ** 2, 0) *
    y.reduce((sum, value) => sum + (value - meanY) ** 2, 0),
  );
  return denominator > 0 ? numerator / denominator : null;
}

type ScoredComponent = {
  row: BaselineObservation;
  components: Record<string, number | null>;
};

function normalizedWeightedScores(rows: BaselineObservation[]) {
  const componentRows: ScoredComponent[] = rows.map((row) => ({
    row,
    components: {
      momentum5d: row.return5d,
      momentum20d: row.return20d,
      volumeExpansion: row.volumeRatio20d,
      brokerFlow5d: row.brokerNetToGross5d,
      brokerFlow20d: row.brokerNetToGross20d,
      sectorStrength: row.sectorRelativeReturn5d,
      liquidity: row.medianDailyValue20d == null || row.medianDailyValue20d <= 0 ? null : Math.log10(row.medianDailyValue20d),
      volatilityPenalty: row.realizedVolatility20d == null ? null : -row.realizedVolatility20d,
    },
  }));
  const weights: Record<string, number> = {
    momentum5d: 0.15,
    momentum20d: 0.15,
    volumeExpansion: 0.10,
    brokerFlow5d: 0.15,
    brokerFlow20d: 0.15,
    sectorStrength: 0.15,
    liquidity: 0.10,
    volatilityPenalty: 0.05,
  };
  const ranksByComponent = new Map<string, Map<number, number>>();
  for (const key of Object.keys(weights)) {
    ranksByComponent.set(key, percentileRanks(componentRows.flatMap((entry, index) => {
      const value = entry.components[key];
      return value == null || !Number.isFinite(value) ? [] : [{ index, value }];
    })));
  }
  return componentRows.flatMap((entry, index) => {
    let weightedTotal = 0;
    let availableWeight = 0;
    const contributions: Record<string, number> = {};
    for (const [key, weight] of Object.entries(weights)) {
      const rank = ranksByComponent.get(key)?.get(index);
      if (rank === undefined) continue;
      contributions[key] = rank * weight;
      weightedTotal += rank * weight;
      availableWeight += weight;
    }
    return availableWeight < 0.6 ? [] : [{ row: entry.row, rawScore: weightedTotal / availableWeight, contributions }];
  });
}

function scoreObservation(row: BaselineObservation, baseline: BaselineEvaluation["baseline"]) {
  switch (baseline) {
    case "momentum_20d":
      return row.return20d;
    case "sector_neutral_momentum":
      return row.sectorRelativeReturn5d;
    case "normalized_swing_v1":
      return null;
    case "flow_aware_swing_v0": {
      // Frozen deterministic baseline. Each available component is percentile-normalized later.
      const components = [row.return5d, row.return20d, row.volumeRatio20d, row.brokerNetToGross5d, row.brokerNetToGross20d]
        .filter((value): value is number => value !== null && Number.isFinite(value));
      return components.length >= 3 ? components.reduce((sum, value) => sum + value, 0) / components.length : null;
    }
  }
}

export function evaluateBaseline(params: {
  observations: BaselineObservation[];
  baseline: BaselineEvaluation["baseline"];
  topK?: number;
}): BaselineEvaluation {
  const eligible = params.observations.filter((row) => row.eligible);
  const scored = params.baseline === "normalized_swing_v1"
    ? normalizedWeightedScores(eligible)
    : eligible.flatMap((row) => {
        const rawScore = scoreObservation(row, params.baseline);
        return rawScore === null || !Number.isFinite(rawScore) ? [] : [{ row, rawScore, contributions: {} }];
      });
  const normalizedRanks = percentileRanks(scored.map((row, index) => ({ index, value: row.rawScore })));
  const predictions = scored.map((entry, index) => ({
    ...entry.row,
    score: normalizedRanks.get(index) ?? 0,
    rank: 0,
  })).sort((left, right) => right.score - left.score || left.symbol.localeCompare(right.symbol))
    .map((row, index) => ({ ...row, rank: index + 1 }));
  const labeled = predictions.flatMap((row) => row.realizedSectorExcessReturn20d === null
    ? []
    : [{ prediction: row.score, outcome: row.realizedSectorExcessReturn20d }]);
  const topK = Math.max(1, Math.min(params.topK ?? 20, predictions.length || 1));
  const topOutcomes = predictions.slice(0, topK).flatMap((row) =>
    row.realizedSectorExcessReturn20d === null ? [] : [row.realizedSectorExcessReturn20d]
  );

  return {
    baseline: params.baseline,
    coverage: predictions.length,
    labeledCoverage: labeled.length,
    rankIc: spearman(labeled),
    topK,
    topKMeanSectorExcessReturn20d: topOutcomes.length > 0
      ? topOutcomes.reduce((sum, value) => sum + value, 0) / topOutcomes.length
      : null,
    predictions,
  };
}
