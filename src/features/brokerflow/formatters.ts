export function parseBigIntish(value: string | number | bigint | null | undefined) {
  if (typeof value === "bigint") {
    return value;
  }

  if (typeof value === "number") {
    return BigInt(Math.trunc(value));
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return BigInt(value);
  }

  return BigInt(0);
}

export function formatCompactValue(value: string | number | bigint | null | undefined) {
  const numericValue = Number(parseBigIntish(value));
  const absoluteValue = Math.abs(numericValue);

  if (absoluteValue >= 1_000_000_000_000) {
    return `${(numericValue / 1_000_000_000_000).toFixed(1)}T`;
  }

  if (absoluteValue >= 1_000_000_000) {
    return `${(numericValue / 1_000_000_000).toFixed(1)}B`;
  }

  if (absoluteValue >= 1_000_000) {
    return `${(numericValue / 1_000_000).toFixed(1)}M`;
  }

  if (absoluteValue >= 1_000) {
    return `${(numericValue / 1_000).toFixed(1)}K`;
  }

  return new Intl.NumberFormat("en-US").format(numericValue);
}

export function formatFullValue(value: string | number | bigint | null | undefined) {
  return new Intl.NumberFormat("en-US").format(Number(parseBigIntish(value)));
}

export function formatDateLabel(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00Z`);

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function getValueTone(value: string | number | bigint | null | undefined) {
  const numericValue = Number(parseBigIntish(value));

  if (numericValue > 0) {
    return "text-[color:var(--success)]";
  }

  if (numericValue < 0) {
    return "text-[color:var(--danger)]";
  }

  return "text-[color:var(--muted-foreground)]";
}

export function formatSignedPercentage(
  value: number | null | undefined,
  digits = 2,
) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(digits)}%`;
}

export function getPercentageTone(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (value > 0) {
    return "text-[color:var(--success)]";
  }

  if (value < 0) {
    return "text-[color:var(--danger)]";
  }

  return "text-[color:var(--muted-foreground)]";
}
