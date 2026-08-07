import type { BaselineObservation } from "@/features/stock-ranking/baselines/evaluate-baselines";

export const LINEAR_RANKER_VERSION = "linear_ridge_ranker_v0";

const FEATURE_KEYS = [
  "return5d", "return20d", "volumeRatio20d", "brokerNetToGross5d",
  "brokerNetToGross20d", "sectorRelativeReturn5d", "realizedVolatility20d",
] as const;

type FeatureKey = typeof FEATURE_KEYS[number];
export type LinearRankerModel = {
  version: string;
  featureKeys: FeatureKey[];
  means: number[];
  scales: number[];
  weights: number[];
  intercept: number;
  ridgeLambda: number;
};

function value(row: BaselineObservation, key: FeatureKey) {
  return row[key] ?? null;
}

function solve(matrix: number[][], target: number[]) {
  const n = target.length;
  const augmented = matrix.map((row, index) => [...row, target[index] ?? 0]);
  for (let pivot = 0; pivot < n; pivot += 1) {
    let best = pivot;
    for (let row = pivot + 1; row < n; row += 1) if (Math.abs(augmented[row]?.[pivot] ?? 0) > Math.abs(augmented[best]?.[pivot] ?? 0)) best = row;
    [augmented[pivot], augmented[best]] = [augmented[best] ?? [], augmented[pivot] ?? []];
    const divisor = augmented[pivot]?.[pivot] ?? 0;
    if (Math.abs(divisor) < 1e-12) continue;
    for (let col = pivot; col <= n; col += 1) if (augmented[pivot]) augmented[pivot]![col] = (augmented[pivot]![col] ?? 0) / divisor;
    for (let row = 0; row < n; row += 1) {
      if (row === pivot) continue;
      const factor = augmented[row]?.[pivot] ?? 0;
      for (let col = pivot; col <= n; col += 1) if (augmented[row]) augmented[row]![col] = (augmented[row]![col] ?? 0) - factor * (augmented[pivot]?.[col] ?? 0);
    }
  }
  return augmented.map((row) => row[n] ?? 0);
}

export function trainLinearRanker(params: { rows: BaselineObservation[]; ridgeLambda?: number }): LinearRankerModel {
  const training = params.rows.filter((row) => row.eligible && row.realizedSectorExcessReturn20d !== null);
  const means = FEATURE_KEYS.map((key) => {
    const values = training.flatMap((row) => value(row, key) === null ? [] : [value(row, key)!]);
    return values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
  });
  const scales = FEATURE_KEYS.map((key, index) => {
    const values = training.flatMap((row) => value(row, key) === null ? [] : [value(row, key)!]);
    const variance = values.length ? values.reduce((sum, item) => sum + (item - (means[index] ?? 0)) ** 2, 0) / values.length : 0;
    return Math.sqrt(variance) || 1;
  });
  const x = training.map((row) => [1, ...FEATURE_KEYS.map((key, index) => ((value(row, key) ?? means[index] ?? 0) - (means[index] ?? 0)) / (scales[index] ?? 1))]);
  const y = training.map((row) => row.realizedSectorExcessReturn20d ?? 0);
  const dimensions = FEATURE_KEYS.length + 1;
  const lambda = params.ridgeLambda ?? 10;
  const xtx = Array.from({ length: dimensions }, (_, i) => Array.from({ length: dimensions }, (_, j) => x.reduce((sum, row) => sum + (row[i] ?? 0) * (row[j] ?? 0), 0) + (i === j && i > 0 ? lambda : 0)));
  const xty = Array.from({ length: dimensions }, (_, i) => x.reduce((sum, row, index) => sum + (row[i] ?? 0) * (y[index] ?? 0), 0));
  const coefficients = solve(xtx, xty);
  return { version: LINEAR_RANKER_VERSION, featureKeys: [...FEATURE_KEYS], means, scales, intercept: coefficients[0] ?? 0, weights: coefficients.slice(1), ridgeLambda: lambda };
}

export function predictLinearRanker(model: LinearRankerModel, row: BaselineObservation) {
  return model.intercept + model.featureKeys.reduce((sum, key, index) => sum + (((value(row, key) ?? model.means[index] ?? 0) - (model.means[index] ?? 0)) / (model.scales[index] ?? 1)) * (model.weights[index] ?? 0), 0);
}
