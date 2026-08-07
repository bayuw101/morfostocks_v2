import { createHash } from "node:crypto";

import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";
import type { MarketFeatureSnapshot } from "@/features/market-features/build-market-feature-snapshot";
import type { SwingLabelSnapshot } from "@/features/neuron-dataset/build-label-snapshot";

export const MARKET_FEATURE_SET_VERSION = "market_features_v0_draft";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function checksum(value: unknown) {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export async function persistNeuronDatasetSnapshot(params: {
  postgres: PostgresCommandExecutor;
  decisionTs: string;
  features: MarketFeatureSnapshot;
  labels?: SwingLabelSnapshot;
}) {
  const snapshotChecksum = checksum({
    decisionTs: params.decisionTs,
    policy: params.features.universePolicyVersion,
    summary: params.features.universeSummary,
  });

  return params.postgres.transaction(async (tx) => {
    const snapshotRows = await tx.query<{ snapshot_id: string }>({
      text: `
        INSERT INTO market.universe_snapshots (
          decision_date, decision_ts, universe_policy_version, summary, snapshot_checksum
        ) VALUES ($1::date, $2::timestamptz, $3, $4::jsonb, $5)
        ON CONFLICT (snapshot_checksum) DO UPDATE SET summary = EXCLUDED.summary
        RETURNING snapshot_id::text AS snapshot_id
      `,
      values: [params.features.asOfDate, params.decisionTs, params.features.universePolicyVersion, stableJson(params.features.universeSummary), snapshotChecksum],
    });
    const snapshotId = snapshotRows[0]?.snapshot_id;
    if (!snapshotId) throw new Error("Universe snapshot persistence did not return an ID.");

    const observationIds = new Map<string, string>();
    for (const stock of params.features.stocks) {
      const eligibility = params.features.universeSummary;
      void eligibility;
      const qualityFlags = [
        ...(stock.price?.corrupt ? ["corrupt_ohlc"] : []),
        ...(stock.price?.hasPriceDiscontinuity ? ["price_discontinuity"] : []),
        ...((stock.corporateActionAdjustment?.unmatchedDiscontinuityDates.length ?? 0) > 0 ? ["unmatched_price_discontinuity"] : []),
      ];
      await tx.execute({
        text: `
          INSERT INTO market.eligibility_decisions (
            snapshot_id, stock_symbol, eligible, exclusion_reasons, sector,
            price_history_days, median_daily_value, median_daily_frequency,
            latest_trading_date, quality_flags
          ) VALUES ($1::uuid, $2, $3, $4::jsonb, $5, $6, $7, $8, $9::date, $10::jsonb)
          ON CONFLICT (snapshot_id, stock_symbol) DO UPDATE SET
            eligible=EXCLUDED.eligible, exclusion_reasons=EXCLUDED.exclusion_reasons,
            sector=EXCLUDED.sector, price_history_days=EXCLUDED.price_history_days,
            median_daily_value=EXCLUDED.median_daily_value,
            median_daily_frequency=EXCLUDED.median_daily_frequency,
            latest_trading_date=EXCLUDED.latest_trading_date, quality_flags=EXCLUDED.quality_flags
        `,
        values: [snapshotId, stock.symbol, stock.eligible, JSON.stringify(stock.exclusionReasons), stock.sector, stock.price?.historyDays ?? 0, stock.price?.medianDailyValue20d ?? null, stock.price?.medianDailyFrequency20d ?? null, stock.price?.sourceMaxTradingDate ?? null, JSON.stringify(qualityFlags)],
      });
      const featurePayload = {
        price: stock.price,
        brokerFlow5d: stock.brokerFlow5d,
        brokerFlow20d: stock.brokerFlow20d,
        corporateActionAdjustment: stock.corporateActionAdjustment,
      };
      const observationChecksum = checksum({ snapshotChecksum, symbol: stock.symbol, featureSetVersion: MARKET_FEATURE_SET_VERSION, featurePayload });
      const observationRows = await tx.query<{ observation_id: string }>({
        text: `
          INSERT INTO market.neuron_observations (
            snapshot_id, stock_symbol, feature_set_version, source_max_available_at,
            features, missing_mask, quality_flags, lineage, observation_checksum
          ) VALUES ($1::uuid, $2, $3, $4::timestamptz, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9)
          ON CONFLICT (observation_checksum) DO UPDATE SET features=EXCLUDED.features
          RETURNING observation_id::text AS observation_id
        `,
        values: [snapshotId, stock.symbol, MARKET_FEATURE_SET_VERSION, params.decisionTs, stableJson(featurePayload), JSON.stringify({ price: stock.price === null, brokerFlow5d: stock.brokerFlow5d === null, brokerFlow20d: stock.brokerFlow20d === null }), JSON.stringify(qualityFlags), JSON.stringify(["market.daily_ohlc", "analytics.broker_flow_daily", "market.corporate_actions"]), observationChecksum],
      });
      const observationId = observationRows[0]?.observation_id;
      if (observationId) observationIds.set(stock.symbol, observationId);
    }

    let persistedLabels = 0;
    for (const label of params.labels?.labels ?? []) {
      const observationId = observationIds.get(label.symbol);
      if (!observationId) continue;
      const labelPayload = {
        totalReturn20d: label.totalReturn20d,
        marketExcessReturn20d: label.marketExcessReturn20d,
        sectorExcessReturn20d: label.sectorExcessReturn20d,
        didOutperformSector20d: label.didOutperformSector20d,
        maxDrawdown20d: label.maxDrawdown20d,
        maxRunup20d: label.maxRunup20d,
      };
      const labelChecksum = checksum({ observationId, labelSetVersion: label.labelSetVersion, labelPayload });
      await tx.execute({
        text: `
          INSERT INTO market.neuron_labels (
            observation_id, label_set_version, outcome_available_at, labels,
            adjustment_event_keys, label_checksum
          ) VALUES ($1::uuid, $2, $3::date, $4::jsonb, $5::jsonb, $6)
          ON CONFLICT (observation_id, label_set_version) DO UPDATE SET
            outcome_available_at=EXCLUDED.outcome_available_at, labels=EXCLUDED.labels,
            adjustment_event_keys=EXCLUDED.adjustment_event_keys, label_checksum=EXCLUDED.label_checksum
        `,
        values: [observationId, label.labelSetVersion, label.outcomeAvailableAt, stableJson(labelPayload), JSON.stringify(label.adjustmentEventKeys), labelChecksum],
      });
      persistedLabels += 1;
    }

    return { snapshotId, snapshotChecksum, observationCount: observationIds.size, labelCount: persistedLabels };
  });
}
