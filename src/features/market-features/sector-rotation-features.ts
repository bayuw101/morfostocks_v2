import type { PriceFeatureSnapshot } from "@/features/market-features/price-features";

export type SectorMemberFeature = {
  symbol: string;
  sector: string | null;
  eligible: boolean;
  medianDailyValue20d: number | null;
  features: PriceFeatureSnapshot | null;
};

export type SectorRotationFeature = {
  sector: string;
  asOfDate: string;
  memberCount: number;
  eligibleMemberCount: number;
  excludedMemberCount: number;
  return1d: number | null;
  return5d: number | null;
  return20d: number | null;
  liquidityWeightedReturn5d: number | null;
  advancingCount: number;
  decliningCount: number;
  unchangedCount: number;
  breadthScore: number | null;
  medianVolumeRatio20d: number | null;
  marketRelativeReturn5d: number | null;
  marketRelativeReturn20d: number | null;
};

function average(values: number[]) {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : sorted[middle] ?? null;
}

function weightedAverage(rows: Array<{ value: number; weight: number }>) {
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
  if (totalWeight <= 0) return null;
  return rows.reduce((sum, row) => sum + row.value * row.weight, 0) / totalWeight;
}

export function buildSectorRotationFeatures(params: {
  members: SectorMemberFeature[];
  asOfDate: string;
}): SectorRotationFeature[] {
  const validMarketMembers = params.members.filter(
    (member) => member.eligible && member.sector?.trim() && member.features && !member.features.corrupt,
  );
  const marketReturn5d = average(validMarketMembers.flatMap((member) =>
    member.features?.return5d === null || member.features?.return5d === undefined ? [] : [member.features.return5d]
  ));
  const marketReturn20d = average(validMarketMembers.flatMap((member) =>
    member.features?.return20d === null || member.features?.return20d === undefined ? [] : [member.features.return20d]
  ));
  const bySector = new Map<string, SectorMemberFeature[]>();

  for (const member of params.members) {
    const sector = member.sector?.trim();
    if (!sector) continue;
    bySector.set(sector, [...(bySector.get(sector) ?? []), member]);
  }

  return Array.from(bySector.entries()).map(([sector, members]) => {
    const eligible = members.filter((member) => member.eligible && member.features && !member.features.corrupt);
    const oneDayReturns = eligible.flatMap((member) => member.features?.return1d == null ? [] : [member.features.return1d]);
    const fiveDayReturns = eligible.flatMap((member) => member.features?.return5d == null ? [] : [member.features.return5d]);
    const twentyDayReturns = eligible.flatMap((member) => member.features?.return20d == null ? [] : [member.features.return20d]);
    const return5d = average(fiveDayReturns);
    const return20d = average(twentyDayReturns);
    const advancingCount = oneDayReturns.filter((value) => value > 0).length;
    const decliningCount = oneDayReturns.filter((value) => value < 0).length;
    const unchangedCount = oneDayReturns.length - advancingCount - decliningCount;

    return {
      sector,
      asOfDate: params.asOfDate.slice(0, 10),
      memberCount: members.length,
      eligibleMemberCount: eligible.length,
      excludedMemberCount: members.length - eligible.length,
      return1d: average(oneDayReturns),
      return5d,
      return20d,
      liquidityWeightedReturn5d: weightedAverage(eligible.flatMap((member) => {
        const value = member.features?.return5d;
        const weight = member.medianDailyValue20d ?? member.features?.medianDailyValue20d;
        return value == null || weight == null || weight <= 0 ? [] : [{ value, weight }];
      })),
      advancingCount,
      decliningCount,
      unchangedCount,
      breadthScore: oneDayReturns.length > 0 ? (advancingCount - decliningCount) / oneDayReturns.length : null,
      medianVolumeRatio20d: median(eligible.flatMap((member) =>
        member.features?.volumeRatio20d == null ? [] : [member.features.volumeRatio20d]
      )),
      marketRelativeReturn5d: return5d === null || marketReturn5d === null ? null : return5d - marketReturn5d,
      marketRelativeReturn20d: return20d === null || marketReturn20d === null ? null : return20d - marketReturn20d,
    };
  }).sort((left, right) => (right.marketRelativeReturn5d ?? -Infinity) - (left.marketRelativeReturn5d ?? -Infinity));
}
