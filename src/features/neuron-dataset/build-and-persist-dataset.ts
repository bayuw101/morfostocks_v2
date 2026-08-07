import type { BrokerFlowReadRepository, PostgresCommandExecutor } from "@/features/data-platform/repositories";
import { type UniversePolicy } from "@/features/market-data/universe-policy";
import { createMarketFeatureSnapshot } from "@/features/market-features/build-market-feature-snapshot";
import { createSwingLabelSnapshot } from "@/features/neuron-dataset/build-label-snapshot";
import { persistNeuronDatasetSnapshot } from "@/features/neuron-dataset/persist-dataset-snapshot";

export async function buildAndPersistNeuronDataset(params: {
  postgres: PostgresCommandExecutor;
  brokerFlow?: BrokerFlowReadRepository;
  decisionDate: string;
  decisionTs: string;
  includeLabels?: boolean;
  holdingSessions?: number;
  universePolicy?: UniversePolicy;
}) {
  const features = await createMarketFeatureSnapshot({
    postgres: params.postgres,
    brokerFlow: params.brokerFlow,
    asOfDate: params.decisionDate,
    decisionTs: params.decisionTs,
    universePolicy: params.universePolicy,
  });
  const labels = params.includeLabels
    ? await createSwingLabelSnapshot({
        postgres: params.postgres,
        decisionDate: params.decisionDate,
        holdingSessions: params.holdingSessions,
      })
    : undefined;
  const persisted = await persistNeuronDatasetSnapshot({
    postgres: params.postgres,
    decisionTs: params.decisionTs,
    features,
    labels,
  });

  return {
    ...persisted,
    decisionDate: params.decisionDate,
    universe: features.universeSummary,
    sectorCount: features.sectors.length,
    labeled: labels?.summary ?? null,
  };
}
