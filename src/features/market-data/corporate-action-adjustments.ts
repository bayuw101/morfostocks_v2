import type { DailyOhlcPoint } from "@/features/market-features/price-features";

export const PRICE_ADJUSTMENT_VERSION = "corporate_action_adjustment_v0_draft";

export type PriceAdjustingCorporateAction = {
  eventKey: string;
  actionType: "stocksplit" | "stock_reverse" | "bonus" | "rightissue";
  exDate: string;
  adjustmentFactor: number;
};

export type AdjustedOhlcPoint = DailyOhlcPoint & {
  rawOpen: number;
  rawHigh: number;
  rawLow: number;
  rawClose: number;
  rawVolume: number;
  cumulativeAdjustmentFactor: number;
  adjustmentEventKeys: string[];
};

export type AdjustmentResult = {
  rows: AdjustedOhlcPoint[];
  matchedActionKeys: string[];
  unmatchedDiscontinuityDates: string[];
  adjustmentVersion: string;
};

function nearestTradingIndex(rows: DailyOhlcPoint[], exDate: string, tolerance: number) {
  const exTime = Date.parse(`${exDate}T00:00:00Z`);
  const candidates = rows.map((row, index) => ({
    index,
    distance: Math.abs(Date.parse(`${row.tradingDate}T00:00:00Z`) - exTime) / 86_400_000,
  })).filter((candidate) => candidate.distance <= tolerance)
    .sort((left, right) => left.distance - right.distance);
  return candidates[0]?.index ?? null;
}

export function adjustOhlcForCorporateActions(params: {
  rows: DailyOhlcPoint[];
  actions: PriceAdjustingCorporateAction[];
  calendarDayTolerance?: number;
  discontinuityThreshold?: number;
}): AdjustmentResult {
  const rows = [...params.rows].sort((left, right) => left.tradingDate.localeCompare(right.tradingDate));
  const tolerance = Math.max(0, params.calendarDayTolerance ?? 5);
  const threshold = params.discontinuityThreshold ?? 0.45;
  const applicable = params.actions
    .filter((action) => action.adjustmentFactor > 0 && Number.isFinite(action.adjustmentFactor))
    .map((action) => ({ action, index: nearestTradingIndex(rows, action.exDate, tolerance) }))
    .filter((entry): entry is { action: PriceAdjustingCorporateAction; index: number } => entry.index !== null);

  const matchedActionKeys: string[] = [];
  const eventByBoundary = new Map<number, PriceAdjustingCorporateAction[]>();
  for (const entry of applicable) {
    // Match the source action to the nearest observed split-like boundary in the tolerance window.
    const candidates = rows.slice(1).flatMap((row, offset) => {
      const boundaryIndex = offset + 1;
      const previous = rows[offset]?.close;
      if (!previous || previous <= 0 || Math.abs(row.close / previous - 1) < threshold) return [];
      return Math.abs(boundaryIndex - entry.index) <= tolerance ? [boundaryIndex] : [];
    });
    const boundary = candidates.sort((left, right) => Math.abs(left - entry.index) - Math.abs(right - entry.index))[0];
    if (boundary === undefined) continue;
    eventByBoundary.set(boundary, [...(eventByBoundary.get(boundary) ?? []), entry.action]);
    matchedActionKeys.push(entry.action.eventKey);
  }

  const adjusted = rows.map((row) => ({
    ...row,
    rawOpen: row.open,
    rawHigh: row.high,
    rawLow: row.low,
    rawClose: row.close,
    rawVolume: row.volume,
    cumulativeAdjustmentFactor: 1,
    adjustmentEventKeys: [] as string[],
  }));
  for (const [boundary, actions] of eventByBoundary) {
    const factor = actions.reduce((product, action) => product * action.adjustmentFactor, 1);
    for (let index = 0; index < boundary; index += 1) {
      const row = adjusted[index];
      if (!row) continue;
      row.open /= factor;
      row.high /= factor;
      row.low /= factor;
      row.close /= factor;
      row.volume *= factor;
      row.cumulativeAdjustmentFactor *= factor;
      row.adjustmentEventKeys.push(...actions.map((action) => action.eventKey));
    }
  }

  const unmatchedDiscontinuityDates = adjusted.slice(1).flatMap((row, index) => {
    const previous = adjusted[index]?.close;
    return previous && previous > 0 && Math.abs(row.close / previous - 1) >= threshold
      ? [row.tradingDate]
      : [];
  });

  return {
    rows: adjusted,
    matchedActionKeys: Array.from(new Set(matchedActionKeys)),
    unmatchedDiscontinuityDates,
    adjustmentVersion: PRICE_ADJUSTMENT_VERSION,
  };
}
