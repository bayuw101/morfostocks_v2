"use client";

import * as React from "react";
import { ChevronsUpDown, LoaderCircle, Search } from "lucide-react";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { FieldShell } from "@/components/ui/field-shell";
import {
  formatDateKey,
  formatInteger,
  formatSymbolPreview,
} from "@/features/collectors/shared/collector-ui";
import { cn } from "@/lib/cn";

type StockOption = {
  symbol: string;
  name: string | null;
};

type StocksApiPayload = {
  stocks?: StockOption[];
  count?: number;
  liquidIndexes?: string[];
  message?: string;
};

type StocksPickerProps = {
  label?: string;
  value: string[];
  onChange: (symbols: string[]) => void;
  from?: Date | null;
  to?: Date | null;
  disabled?: boolean;
  className?: string;
  helperText?: string;
  defaultSymbols?: string[];
  applyInitialSelection?: boolean;
  compact?: boolean;
};

function normalizeStocks(stocks: StockOption[]) {
  return stocks
    .map((stock) => ({
      symbol: stock.symbol.trim().toUpperCase(),
      name: stock.name?.trim() || null,
    }))
    .filter((stock) => /^[A-Z]{4}$/.test(stock.symbol));
}

function mergeStocks(current: StockOption[], incoming: StockOption[]) {
  const bySymbol = new Map<string, StockOption>();

  for (const stock of current) {
    bySymbol.set(stock.symbol, stock);
  }

  for (const stock of normalizeStocks(incoming)) {
    const previous = bySymbol.get(stock.symbol);
    bySymbol.set(stock.symbol, {
      symbol: stock.symbol,
      name: stock.name ?? previous?.name ?? null,
    });
  }

  return Array.from(bySymbol.values()).sort((left, right) => left.symbol.localeCompare(right.symbol));
}

function buildInitialSelection(stocks: StockOption[], defaults: string[]) {
  const stockSymbols = new Set(stocks.map((stock) => stock.symbol));
  const preferred = defaults.filter((symbol) => stockSymbols.has(symbol));
  if (preferred.length > 0) {
    return preferred;
  }

  return stocks.slice(0, 8).map((stock) => stock.symbol);
}

export function StocksPicker({
  label = "Emitent universe",
  value,
  onChange,
  from,
  to,
  disabled,
  className,
  helperText,
  defaultSymbols = [],
  applyInitialSelection = true,
  compact = false,
}: StocksPickerProps) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [stocks, setStocks] = React.useState<StockOption[]>([]);
  const [isLoadingStocks, setIsLoadingStocks] = React.useState(true);
  const [isLoadingTopStocks, setIsLoadingTopStocks] = React.useState(false);
  const [isLoadingLiquidStocks, setIsLoadingLiquidStocks] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const defaultAppliedRef = React.useRef(false);

  const deferredSearch = React.useDeferredValue(search);
  const selectedSet = React.useMemo(() => new Set(value), [value]);
  const selectedLabel =
    value.length > 0
      ? `${formatInteger(value.length)} selected • ${formatSymbolPreview(value, 4)}`
      : "Select emitent";
  const triggerLabel = value.length > 0 ? selectedLabel : open ? selectedLabel : "";

  React.useEffect(() => {
    let cancelled = false;

    async function loadStocks() {
      setIsLoadingStocks(true);
      setError(null);

      try {
        const response = await fetch("/api/reference/stocks?limit=3000", { cache: "no-store" });
        const payload = (await response.json().catch(() => null)) as StocksApiPayload | null;

        if (!response.ok) {
          throw new Error(payload?.message || "Failed to load emitent universe.");
        }

        if (cancelled) {
          return;
        }

        setStocks(mergeStocks([], payload?.stocks ?? []));
      } catch (loadError) {
        if (cancelled) {
          return;
        }

        setError(loadError instanceof Error ? loadError.message : "Failed to load emitent universe.");
      } finally {
        if (!cancelled) {
          setIsLoadingStocks(false);
        }
      }
    }

    void loadStocks();

    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (!applyInitialSelection || stocks.length === 0 || value.length > 0 || defaultAppliedRef.current) {
      return;
    }

    const nextSelection = buildInitialSelection(stocks, defaultSymbols);
    if (nextSelection.length > 0) {
      onChange(nextSelection);
    }
    defaultAppliedRef.current = true;
  }, [applyInitialSelection, defaultSymbols, onChange, stocks, value.length]);

  React.useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setFocused(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  React.useEffect(() => {
    if (open) {
      searchRef.current?.focus();
    }
  }, [open]);

  const filteredStocks = React.useMemo(() => {
    const keyword = deferredSearch.trim().toUpperCase();
    if (!keyword) {
      return stocks;
    }

    return stocks.filter((stock) => {
      const haystack = `${stock.symbol} ${stock.name ?? ""}`.toUpperCase();
      return haystack.includes(keyword);
    });
  }, [deferredSearch, stocks]);

  function toggleSymbol(symbol: string) {
    const nextSelection = selectedSet.has(symbol)
      ? value.filter((item) => item !== symbol)
      : [...value, symbol].sort((left, right) => left.localeCompare(right));

    onChange(nextSelection);
  }

  function selectAllStocks() {
    onChange(stocks.map((stock) => stock.symbol));
  }

  function clearSelection() {
    onChange([]);
  }

  async function selectTopStocks() {
    setIsLoadingTopStocks(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        mode: "top",
        limit: "300",
      });

      const fromKey = formatDateKey(from ?? null);
      const toKey = formatDateKey(to ?? null);
      if (fromKey) {
        params.set("from", fromKey);
      }
      if (toKey) {
        params.set("to", toKey);
      }

      const response = await fetch(`/api/reference/stocks?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as StocksApiPayload | null;

      if (!response.ok) {
        throw new Error(payload?.message || "Failed to load top stocks.");
      }

      const nextStocks = normalizeStocks(payload?.stocks ?? []);
      if (nextStocks.length === 0) {
        toast({
          tone: "warning",
          title: "Top 300 belum tersedia",
          description: "Belum ada data OHLCV yang cukup untuk menghitung Top 300 di window ini.",
        });
        return;
      }

      setStocks((current) => mergeStocks(current, nextStocks));
      onChange(nextStocks.map((stock) => stock.symbol));
      toast({
        tone: "success",
        title: "Top 300 selected",
        description: `${formatInteger(nextStocks.length)} emitent dipilih dari OHLCV window aktif.`,
      });
    } catch (loadError) {
      const message =
        loadError instanceof Error ? loadError.message : "Failed to load top stocks.";
      setError(message);
      toast({
        tone: "error",
        title: "Top 300 gagal dimuat",
        description: message,
      });
    } finally {
      setIsLoadingTopStocks(false);
    }
  }

  async function selectLiquidStocks() {
    setIsLoadingLiquidStocks(true);
    setError(null);

    try {
      const response = await fetch("/api/reference/stocks?mode=liquid&limit=500", {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as StocksApiPayload | null;

      if (!response.ok) {
        throw new Error(payload?.message || "Failed to load liquid stocks.");
      }

      const nextStocks = normalizeStocks(payload?.stocks ?? []);
      if (nextStocks.length === 0) {
        toast({
          tone: "warning",
          title: "Liquid stocks belum tersedia",
          description: "Belum ada anggota indeks likuid dari reference stock info yang tersimpan.",
        });
        return;
      }

      setStocks((current) => mergeStocks(current, nextStocks));
      onChange(nextStocks.map((stock) => stock.symbol));
      toast({
        tone: "success",
        title: "Liquid stocks selected",
        description: `${formatInteger(nextStocks.length)} emitent dipilih dari preset indeks likuid utama.`,
      });
    } catch (loadError) {
      const message =
        loadError instanceof Error ? loadError.message : "Failed to load liquid stocks.";
      setError(message);
      toast({
        tone: "error",
        title: "Liquid stocks gagal dimuat",
        description: message,
      });
    } finally {
      setIsLoadingLiquidStocks(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={cn("w-full", compact && "relative", open && "z-50", className)}
    >
      {compact ? (
        <>
          <div className="relative">
            <button
              ref={buttonRef}
              type="button"
              disabled={disabled}
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={() => {
                setOpen((previousValue) => {
                  const nextOpen = !previousValue;
                  setFocused(nextOpen);
                  return nextOpen;
                });
              }}
              onFocus={() => {
                setFocused(true);
              }}
              onBlur={() => {
                if (!open) {
                  setFocused(false);
                }
              }}
              className={cn(
                "h-10 w-full rounded-xl border bg-[color:var(--background-elevated)] px-3 pr-10 text-left text-sm font-semibold text-[color:var(--foreground)] outline-none transition-colors",
                open || focused
                  ? "border-[color:var(--brand)] shadow-[0_0_0_3px_rgba(58,96,148,0.12)]"
                  : "border-[color:var(--border)] hover:border-[color:var(--border-strong)]",
                disabled && "cursor-not-allowed opacity-70",
              )}
            >
              <span
                className={cn(
                  "block truncate",
                  value.length === 0 && "text-[color:var(--muted-foreground)]",
                )}
              >
                {triggerLabel}
              </span>
            </button>

            <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[color:var(--muted-foreground)]">
              {isLoadingTopStocks || isLoadingLiquidStocks || isLoadingStocks ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <ChevronsUpDown className="h-4 w-4" />
              )}
            </div>
          </div>

          {open ? (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-full overflow-hidden rounded-[24px] border border-[color:var(--border-strong)] bg-[color:var(--surface)] p-2 shadow-[0_28px_64px_rgba(9,17,28,0.18)]">
              <div className="space-y-2">
                <div className="flex items-center gap-2 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3">
                  <Search className="h-4 w-4 text-[color:var(--muted-foreground)]" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value.toUpperCase())}
                    placeholder="Search stocks"
                    className="h-11 w-full bg-transparent text-sm font-medium text-[color:var(--foreground)] outline-none placeholder:text-[color:var(--muted-foreground)]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={selectAllStocks}
                    disabled={disabled || stocks.length === 0 || isLoadingStocks}
                  >
                    All stocks
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void selectTopStocks()}
                    disabled={disabled || isLoadingTopStocks || isLoadingLiquidStocks}
                  >
                    {isLoadingTopStocks ? "Loading Top 300" : "Top 300"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void selectLiquidStocks()}
                    disabled={disabled || isLoadingLiquidStocks || isLoadingTopStocks}
                  >
                    {isLoadingLiquidStocks ? "Loading Liquid" : "Liquid only"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearSelection}
                    disabled={disabled || value.length === 0}
                  >
                    Clear
                  </Button>
                </div>

                <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                  <div className="flex items-center justify-between border-b border-[color:var(--border)] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    <span>Stocks</span>
                    <span>{formatInteger(filteredStocks.length)} visible</span>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto p-2">
                    {filteredStocks.length === 0 ? (
                      <div className="px-3 py-6 text-sm text-[color:var(--muted-foreground)]">
                        {isLoadingStocks ? "Loading emitent..." : "Tidak ada emitent yang cocok."}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 p-1 text-left">
                        {filteredStocks.map((stock) => {
                          const isSelected = selectedSet.has(stock.symbol);

                          return (
                            <button
                              key={stock.symbol}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => toggleSymbol(stock.symbol)}
                              className={cn(
                                "rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors",
                                isSelected
                                  ? "border-[color:var(--brand)] bg-[color:var(--brand-strong)] text-white shadow-[0_4px_12px_rgba(39,69,111,0.25)]"
                                  : "border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--foreground)] hover:border-[color:var(--border-strong)] hover:bg-[color:var(--surface-subtle)]",
                              )}
                            >
                              {stock.symbol}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-1 text-xs text-[color:var(--muted-foreground)]">
                  {value.length > 0
                    ? `${formatInteger(value.length)} emitent selected • ${formatSymbolPreview(value, 8)}`
                    : "Pilih emitent, semua emitent, Top 300 berbasis OHLCV, atau Liquid only dari IDX30/LQ45/IDX80/KOMPAS100."}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <FieldShell
          label={label}
          active={open || focused}
          filled={open || focused || value.length > 0}
          disabled={disabled}
          error={error ?? undefined}
          helperText={
            error
              ? undefined
              : helperText ??
                (isLoadingStocks
                  ? "Loading emitent universe..."
                  : `${formatInteger(stocks.length)} emitent available`)
          }
          suffix={
            isLoadingTopStocks || isLoadingLiquidStocks || isLoadingStocks ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <ChevronsUpDown className="h-4 w-4" />
            )
          }
        >
          <button
            ref={buttonRef}
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => {
              setOpen((previousValue) => {
                const nextOpen = !previousValue;
                setFocused(nextOpen);
                return nextOpen;
              });
            }}
            onFocus={() => {
              setFocused(true);
            }}
            onBlur={() => {
              if (!open) {
                setFocused(false);
              }
            }}
            className="h-[58px] w-full bg-transparent px-4 pb-2.5 pt-7 text-left text-sm font-semibold text-[color:var(--foreground)] outline-none"
          >
            <span
              className={cn(
                "block truncate",
                value.length === 0 && "text-[color:var(--muted-foreground)]",
              )}
            >
              {triggerLabel}
            </span>
          </button>

          {open ? (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-full overflow-hidden rounded-[24px] border border-[color:var(--border-strong)] bg-[color:var(--surface)] p-2 shadow-[0_28px_64px_rgba(9,17,28,0.18)]">
              <div className="space-y-2">
                <div className="flex items-center gap-2 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3">
                  <Search className="h-4 w-4 text-[color:var(--muted-foreground)]" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value.toUpperCase())}
                    placeholder="Search stocks"
                    className="h-11 w-full bg-transparent text-sm font-medium text-[color:var(--foreground)] outline-none placeholder:text-[color:var(--muted-foreground)]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={selectAllStocks}
                    disabled={disabled || stocks.length === 0 || isLoadingStocks}
                  >
                    All stocks
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void selectTopStocks()}
                    disabled={disabled || isLoadingTopStocks || isLoadingLiquidStocks}
                  >
                    {isLoadingTopStocks ? "Loading Top 300" : "Top 300"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void selectLiquidStocks()}
                    disabled={disabled || isLoadingLiquidStocks || isLoadingTopStocks}
                  >
                    {isLoadingLiquidStocks ? "Loading Liquid" : "Liquid only"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearSelection}
                    disabled={disabled || value.length === 0}
                  >
                    Clear
                  </Button>
                </div>

                <div className="rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                  <div className="flex items-center justify-between border-b border-[color:var(--border)] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    <span>Stocks</span>
                    <span>{formatInteger(filteredStocks.length)} visible</span>
                  </div>

                  <div className="max-h-[320px] overflow-y-auto p-2">
                    {filteredStocks.length === 0 ? (
                      <div className="px-3 py-6 text-sm text-[color:var(--muted-foreground)]">
                        {isLoadingStocks ? "Loading emitent..." : "Tidak ada emitent yang cocok."}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 p-1 text-left">
                        {filteredStocks.map((stock) => {
                          const isSelected = selectedSet.has(stock.symbol);

                          return (
                            <button
                              key={stock.symbol}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => toggleSymbol(stock.symbol)}
                              className={cn(
                                "rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors",
                                isSelected
                                  ? "border-[color:var(--brand)] bg-[color:var(--brand-strong)] text-white shadow-[0_4px_12px_rgba(39,69,111,0.25)]"
                                  : "border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--foreground)] hover:border-[color:var(--border-strong)] hover:bg-[color:var(--surface-subtle)]",
                              )}
                            >
                              {stock.symbol}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-1 text-xs text-[color:var(--muted-foreground)]">
                  {value.length > 0
                    ? `${formatInteger(value.length)} emitent selected • ${formatSymbolPreview(value, 8)}`
                    : "Pilih emitent, semua emitent, Top 300 berbasis OHLCV, atau Liquid only dari IDX30/LQ45/IDX80/KOMPAS100."}
                </div>
              </div>
            </div>
          ) : null}
        </FieldShell>
      )}
    </div>
  );
}
