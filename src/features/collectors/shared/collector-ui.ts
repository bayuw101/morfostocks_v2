export function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: Date, amount: number) {
  const nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  nextDate.setDate(nextDate.getDate() + amount);
  return nextDate;
}

export function formatDateKey(date: Date | null) {
  if (!date) {
    return undefined;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseSymbolsInput(input: string) {
  return Array.from(
    new Set(
      input
        .split(/[\s,]+/)
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
}

export function formatInteger(value: number | undefined | null) {
  return new Intl.NumberFormat("en-US").format(value ?? 0);
}

export function formatDateRangeLabel(from: Date | null, to: Date | null) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  if (!from && !to) {
    return "No date window selected";
  }

  if (from && !to) {
    return formatter.format(from);
  }

  if (!from && to) {
    return formatter.format(to);
  }

  if (
    from &&
    to &&
    from.getFullYear() === to.getFullYear() &&
    from.getMonth() === to.getMonth() &&
    from.getDate() === to.getDate()
  ) {
    return formatter.format(from);
  }

  return `${formatter.format(from as Date)} - ${formatter.format(to as Date)}`;
}

export function formatSymbolPreview(symbols: string[], limit = 8) {
  if (symbols.length === 0) {
    return "No emitent selected";
  }

  if (symbols.length <= limit) {
    return symbols.join(", ");
  }

  return `${symbols.slice(0, limit).join(", ")} +${symbols.length - limit} more`;
}
