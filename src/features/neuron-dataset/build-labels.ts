import type { DailyOhlcPoint } from "@/features/market-features/price-features";

export const SWING_LABEL_SET_VERSION = "swing_20d_next_session_v0_draft";

export type SwingOutcomeLabel = {
  decisionDate: string;
  entryDate: string;
  exitDate: string;
  holdingSessions: number;
  entryPrice: number;
  exitPrice: number;
  totalReturn20d: number;
  maxDrawdown20d: number;
  maxRunup20d: number;
  crossesPriceDiscontinuity: false;
  outcomeAvailableAt: string;
  labelSetVersion: string;
};

export type SwingLabelResult =
  | { ok: true; label: SwingOutcomeLabel }
  | {
      ok: false;
      reason:
        | "decision_session_not_found"
        | "insufficient_future_sessions"
        | "invalid_price"
        | "price_discontinuity";
    };

function normalizeDate(value: string) {
  return value.trim().slice(0, 10);
}

export function buildSwingOutcomeLabel(params: {
  rows: DailyOhlcPoint[];
  decisionDate: string;
  holdingSessions?: number;
  discontinuityThreshold?: number;
}): SwingLabelResult {
  const decisionDate = normalizeDate(params.decisionDate);
  const holdingSessions = Math.max(1, Math.floor(params.holdingSessions ?? 20));
  const discontinuityThreshold = params.discontinuityThreshold ?? 0.45;
  const rows = [...params.rows].sort((left, right) => left.tradingDate.localeCompare(right.tradingDate));
  const decisionIndex = rows.findIndex((row) => row.tradingDate === decisionDate);
  if (decisionIndex === -1) return { ok: false, reason: "decision_session_not_found" };

  const entry = rows[decisionIndex + 1];
  const exit = rows[decisionIndex + 1 + holdingSessions];
  if (!entry || !exit) return { ok: false, reason: "insufficient_future_sessions" };
  if (entry.open <= 0 || exit.open <= 0) return { ok: false, reason: "invalid_price" };

  const path = rows.slice(decisionIndex, decisionIndex + holdingSessions + 2);
  const crossesPriceDiscontinuity = path.slice(1).some((row, index) => {
    const previous = path[index]?.close;
    return previous !== undefined && previous > 0 && Math.abs(row.close / previous - 1) >= discontinuityThreshold;
  });
  if (crossesPriceDiscontinuity) return { ok: false, reason: "price_discontinuity" };

  const holdingPath = rows.slice(decisionIndex + 1, decisionIndex + holdingSessions + 2);
  const drawdowns = holdingPath.map((row) => row.low / entry.open - 1);
  const runups = holdingPath.map((row) => row.high / entry.open - 1);

  return {
    ok: true,
    label: {
      decisionDate,
      entryDate: entry.tradingDate,
      exitDate: exit.tradingDate,
      holdingSessions,
      entryPrice: entry.open,
      exitPrice: exit.open,
      totalReturn20d: (exit.open / entry.open - 1) * 100,
      maxDrawdown20d: Math.min(...drawdowns) * 100,
      maxRunup20d: Math.max(...runups) * 100,
      crossesPriceDiscontinuity: false,
      outcomeAvailableAt: exit.tradingDate,
      labelSetVersion: SWING_LABEL_SET_VERSION,
    },
  };
}
