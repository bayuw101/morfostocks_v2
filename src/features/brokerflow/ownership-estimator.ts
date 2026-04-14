type FundamentalStatsRecord = Record<string, unknown>;

export type OwnershipShareBase = {
  totalShares: number | null;
  publicShares: number | null;
  freeFloatPercentage: number | null;
  ownershipBaseShares: number | null;
  ownershipBasis: "public" | "total" | null;
};

function parseIntegerLike(input: string | number | bigint): bigint {
  if (typeof input === "bigint") {
    return input;
  }

  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      return BigInt(0);
    }
    return BigInt(Math.trunc(input));
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return BigInt(0);
  }

  return BigInt(trimmed);
}

function isPlainObject(value: unknown): value is FundamentalStatsRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseNumericText(input: string | undefined): number | null {
  if (!input) return null;

  const trimmed = input.trim();
  if (!trimmed || trimmed === "-") return null;

  let normalized = trimmed.replaceAll(",", "");
  let multiplier = 1;
  const suffixMatch = normalized.match(/\s([TMBK])$/i);

  if (suffixMatch) {
    const unit = suffixMatch[1].toUpperCase();
    normalized = normalized.replace(/\s[TMBK]$/i, "");
    multiplier = unit === "T" ? 1e12 : unit === "B" ? 1e9 : unit === "M" ? 1e6 : 1e3;
  } else if (normalized.endsWith("%")) {
    normalized = normalized.slice(0, -1);
  }

  const numeric = Number(normalized);
  if (Number.isNaN(numeric)) return null;

  return numeric * multiplier;
}

export function parsePercentageText(input: string | undefined): number | null {
  return parseNumericText(input);
}

export function parseSharesOutstandingText(input: string | undefined): number | null {
  return parseNumericText(input);
}

export function parseFundamentalStats(input: unknown): FundamentalStatsRecord | null {
  if (isPlainObject(input)) {
    return input;
  }

  if (typeof input !== "string") {
    return null;
  }

  try {
    const parsed = JSON.parse(input) as unknown;
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function deriveOwnershipShareBase(statsInput: unknown): OwnershipShareBase {
  const stats = parseFundamentalStats(statsInput);
  if (!stats) {
    return {
      totalShares: null,
      publicShares: null,
      freeFloatPercentage: null,
      ownershipBaseShares: null,
      ownershipBasis: null,
    };
  }

  const totalShares = parseSharesOutstandingText(
    typeof stats.current_share_outstanding === "string" ? stats.current_share_outstanding : undefined,
  );
  const freeFloatPercentage = parsePercentageText(
    typeof stats.free_float === "string" ? stats.free_float : undefined,
  );

  const publicShares =
    totalShares !== null && freeFloatPercentage !== null
      ? (totalShares * freeFloatPercentage) / 100
      : null;

  if (publicShares !== null && publicShares > 0) {
    return {
      totalShares,
      publicShares,
      freeFloatPercentage,
      ownershipBaseShares: publicShares,
      ownershipBasis: "public",
    };
  }

  if (totalShares !== null && totalShares > 0) {
    return {
      totalShares,
      publicShares: null,
      freeFloatPercentage,
      ownershipBaseShares: totalShares,
      ownershipBasis: "total",
    };
  }

  return {
    totalShares,
    publicShares,
    freeFloatPercentage,
    ownershipBaseShares: null,
    ownershipBasis: null,
  };
}

export function estimateOwnershipPercentage(
  netLot: string | number | bigint,
  ownershipBaseShares: number | null,
): number | null {
  const numericLot =
    typeof netLot === "bigint"
      ? Number(netLot)
      : typeof netLot === "number"
        ? netLot
        : Number(netLot);
  if (!Number.isFinite(numericLot)) {
    return null;
  }

  return estimatePercentageFromBase(numericLot * 100, ownershipBaseShares);
}

export function estimatePercentageFromBase(
  numerator: string | number | bigint,
  base: number | null,
): number | null {
  if (!base || base <= 0) {
    return null;
  }

  const numericNumerator =
    typeof numerator === "bigint"
      ? Number(numerator)
      : typeof numerator === "number"
        ? numerator
        : Number(numerator);
  if (!Number.isFinite(numericNumerator)) {
    return null;
  }

  return (numericNumerator / base) * 100;
}

export function estimateTransactionLotSharePercentage(
  netLot: string | number | bigint,
  marketLotBase: number | null,
): number | null {
  return estimatePercentageFromBase(netLot, marketLotBase);
}

export function calculateRebasedCumulativeLots(values: Array<string | number | bigint>) {
  const cumulativeSeries: bigint[] = [];
  let cumulative = BigInt(0);
  let lowest = BigInt(0);

  for (const value of values) {
    cumulative += parseIntegerLike(value);
    cumulativeSeries.push(cumulative);
    if (cumulative < lowest) {
      lowest = cumulative;
    }
  }

  return cumulativeSeries.map((value) => value - lowest);
}

export function calculateRebasedEndingLot(
  totalNetLot: string | number | bigint,
  lowestCumulativeLot: string | number | bigint,
) {
  const total = parseIntegerLike(totalNetLot);
  const lowest = parseIntegerLike(lowestCumulativeLot);
  return lowest < BigInt(0) ? total - lowest : total;
}
