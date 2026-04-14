const compactNumberFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const priceFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
});

export function formatCompactNumber(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return compactNumberFormatter.format(value);
}

export function formatPrice(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return priceFormatter.format(value);
}

export function formatSignedPercentage(
  value: number | null | undefined,
  maximumFractionDigits = 2,
) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(maximumFractionDigits)}%`;
}

export function formatDateLabel(value: string | null | undefined) {
  if (!value) {
    return "-";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return dateFormatter.format(parsed);
}

export function formatShortDateLabel(value: string | null | undefined) {
  if (!value) {
    return "-";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return shortDateFormatter.format(parsed);
}

export function getValueTone(value: number | string | null | undefined) {
  const numericValue =
    typeof value === "string" ? Number(value) : value === undefined ? null : value;

  if (numericValue === null || numericValue === undefined || Number.isNaN(numericValue)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (numericValue > 0) {
    return "text-emerald-600";
  }

  if (numericValue < 0) {
    return "text-rose-600";
  }

  return "text-[color:var(--muted-foreground)]";
}

export function getScoreTone(color: "green" | "yellow" | "red") {
  if (color === "green") {
    return {
      border: "border-emerald-200",
      badge: "bg-emerald-50 text-emerald-700",
      score: "text-emerald-600",
    };
  }

  if (color === "yellow") {
    return {
      border: "border-amber-200",
      badge: "bg-amber-50 text-amber-700",
      score: "text-amber-600",
    };
  }

  return {
    border: "border-rose-200",
    badge: "bg-rose-50 text-rose-700",
    score: "text-rose-600",
  };
}
