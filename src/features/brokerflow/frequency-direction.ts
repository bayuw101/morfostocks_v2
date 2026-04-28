import type { BrokerflowFrequencyDirection } from "@/features/brokerflow/types";

const DEFAULT_MIN_TOTAL_FREQUENCY = 5;
const DEFAULT_MIN_IMBALANCE_RATIO = 0.12;

export type BrokerflowFrequencySignal = {
  buyFrequency: number;
  sellFrequency: number;
  totalFrequency: number;
  score: number;
  strength: number;
  direction: BrokerflowFrequencyDirection;
};

export function resolveBrokerflowFrequencySignal(params: {
  buyFrequency: number;
  sellFrequency: number;
  minTotalFrequency?: number;
  minImbalanceRatio?: number;
}): BrokerflowFrequencySignal | null {
  const buyFrequency = Math.max(0, Math.round(params.buyFrequency || 0));
  const sellFrequency = Math.max(0, Math.round(params.sellFrequency || 0));
  const totalFrequency = buyFrequency + sellFrequency;

  if (totalFrequency <= 0) {
    return null;
  }

  const score = (sellFrequency - buyFrequency) / totalFrequency;
  const rawStrength = Math.round(Math.abs(score) * 100);
  const minTotalFrequency = params.minTotalFrequency ?? DEFAULT_MIN_TOTAL_FREQUENCY;
  const minImbalanceRatio = params.minImbalanceRatio ?? DEFAULT_MIN_IMBALANCE_RATIO;

  let direction: BrokerflowFrequencyDirection = "NEUTRAL";
  if (totalFrequency >= minTotalFrequency && Math.abs(score) >= minImbalanceRatio) {
    direction = score > 0 ? "ACCUM" : "DIST";
  }
  const strength = rawStrength;

  return {
    buyFrequency,
    sellFrequency,
    totalFrequency,
    score,
    strength,
    direction,
  };
}
