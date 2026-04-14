"use client";

import * as React from "react";
import { ChevronsUpDown, Search } from "lucide-react";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { FieldShell } from "@/components/ui/field-shell";
import { formatInteger, formatSymbolPreview } from "@/features/collectors/shared/collector-ui";
import { cn } from "@/lib/cn";

export const IDX_BROKERS = [
  { symbol: "AK", name: "UBS Sekuritas Indonesia" },
  { symbol: "BK", name: "J.P. Morgan Sekuritas Indonesia" },
  { symbol: "CC", name: "Mandiri Sekuritas" },
  { symbol: "CG", name: "Citigroup Sekuritas Indonesia" },
  { symbol: "CS", name: "Credit Suisse Sekuritas Indonesia" },
  { symbol: "DR", name: "RHB Sekuritas Indonesia" },
  { symbol: "DX", name: "Bahana Sekuritas" },
  { symbol: "IF", name: "Samuel Sekuritas Indonesia" },
  { symbol: "II", name: "Danatama Makmur Sekuritas" },
  { symbol: "KK", name: "Phillip Sekuritas Indonesia" },
  { symbol: "KZ", name: "CLSA Sekuritas Indonesia" },
  { symbol: "LG", name: "Trimegah Sekuritas Indonesia" },
  { symbol: "MG", name: "Semesta Indovest Sekuritas" },
  { symbol: "MS", name: "Morgan Stanley Sekuritas Indonesia" },
  { symbol: "NI", name: "BNI Sekuritas" },
  { symbol: "OD", name: "Danareksa Sekuritas" },
  { symbol: "PD", name: "Indo Premier Sekuritas" },
  { symbol: "RX", name: "Macquarie Sekuritas Indonesia" },
  { symbol: "SQ", name: "BCA Sekuritas" },
  { symbol: "SS", name: "Supra Sekuritas" },
  { symbol: "XC", name: "Ajaib Sekuritas Asia" },
  { symbol: "YP", name: "Mirae Asset Sekuritas Indonesia" },
  { symbol: "YU", name: "CGS-CIMB Sekuritas Indonesia" },
  { symbol: "ZP", name: "Maybank Sekuritas Indonesia" },
  { symbol: "AI", name: "UOB Kay Hian Sekuritas" },
  { symbol: "AT", name: "Phintraco Sekuritas" },
  { symbol: "AZ", name: "Sucor Sekuritas" },
  { symbol: "BQ", name: "Korea Investment and Sekuritas" },
  { symbol: "BZ", name: "Batavia Prosperindo Sekuritas" },
  { symbol: "CP", name: "Valbury Sekuritas" },
  { symbol: "DH", name: "Sinarmas Sekuritas" },
  { symbol: "EP", name: "MNC Sekuritas" },
  { symbol: "FK", name: "Victoria Sekuritas" },
  { symbol: "FS", name: "Amantara Securities" },
  { symbol: "GR", name: "Panin Sekuritas" },
  { symbol: "GW", name: "HSBC Securities Indonesia" },
  { symbol: "HP", name: "Henan Putihrai Sekuritas" },
  { symbol: "IU", name: "Indo Capital Sekuritas" },
  { symbol: "KI", name: "Ciptadana Sekuritas" },
  { symbol: "LS", name: "Reliance Sekuritas" },
  { symbol: "MU", name: "Minna Padi Investama" },
  { symbol: "PC", name: "First Asia Capital Sekuritas" },
  { symbol: "PF", name: "Danamon Sekuritas" },
  { symbol: "PG", name: "Panca Global Sekuritas" },
  { symbol: "RO", name: "NISP Sekuritas" },
  { symbol: "RS", name: "Yulie Sekuritas" },
  { symbol: "TF", name: "Universal Broker" },
  { symbol: "TP", name: "OCBC Sekuritas" },
  { symbol: "TX", name: "DBS Vickers Sekuritas" },
  { symbol: "YJ", name: "Lotus Andalan Sekuritas" },
].sort((a, b) => a.symbol.localeCompare(b.symbol));

const RETAIL_BROKERS = new Set(["YP", "PD", "CC", "KK", "NI", "SQ", "XC", "EP", "GR", "AZ"]);
const tempFavorites = ["AK", "SS", "ZP", "MG", "II"];

type BrokerPickerProps = {
  label?: string;
  value: string[];
  onChange: (symbols: string[]) => void;
  disabled?: boolean;
  className?: string;
  helperText?: string;
};

export function BrokerPicker({
  label = "Broker selection",
  value,
  onChange,
  disabled,
  className,
  helperText,
}: BrokerPickerProps) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [search, setSearch] = React.useState("");
  
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);

  const deferredSearch = React.useDeferredValue(search);
  const selectedSet = React.useMemo(() => new Set(value), [value]);

  const selectedLabel =
    value.length > 0
      ? `${formatInteger(value.length)} selected • ${formatSymbolPreview(value, 4)}`
      : "Select brokers";
  const triggerLabel = value.length > 0 ? selectedLabel : open ? selectedLabel : "";

  React.useEffect(() => {
    if (!open) return;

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

  const filteredBrokers = React.useMemo(() => {
    const keyword = deferredSearch.trim().toUpperCase();
    if (!keyword) return IDX_BROKERS;

    return IDX_BROKERS.filter((broker) => {
      const haystack = `${broker.symbol} ${broker.name}`.toUpperCase();
      return haystack.includes(keyword);
    });
  }, [deferredSearch]);

  function toggleSymbol(symbol: string) {
    const nextSelection = selectedSet.has(symbol)
      ? value.filter((item) => item !== symbol)
      : [...value, symbol].sort((left, right) => left.localeCompare(right));

    onChange(nextSelection);
  }

  function selectAllBrokers() {
    onChange(IDX_BROKERS.map((broker) => broker.symbol));
  }

  function selectFavorites() {
    onChange(tempFavorites);
    toast({
      tone: "success",
      title: "Favorites applied",
      description: "Quickly selected favorite accumulation brokers.",
    });
  }

  function selectExcludeRetail() {
    const nonRetail = IDX_BROKERS.filter((b) => !RETAIL_BROKERS.has(b.symbol)).map((b) => b.symbol);
    onChange(nonRetail);
    toast({
      tone: "success",
      title: "Retail Excluded",
      description: "Selected all major institutional buffers excluding common retail brokers.",
    });
  }

  function clearSelection() {
    onChange([]);
  }

  return (
    <div ref={rootRef} className={cn("w-full", className)}>
      <FieldShell
        label={label}
        active={open || focused}
        filled={open || focused || value.length > 0}
        disabled={disabled}
        helperText={helperText ?? "Pilih broker spesifik. Kosong berarti semua."}
        suffix={<ChevronsUpDown className="h-4 w-4" />}
      >
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            setOpen((prev) => {
              const nextOpen = !prev;
              setFocused(nextOpen);
              return nextOpen;
            });
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            if (!open) setFocused(false);
          }}
          className="h-[58px] w-full bg-transparent px-4 pb-2.5 pt-7 text-left text-sm font-semibold text-[color:var(--foreground)] outline-none"
        >
          <span
            className={cn(
              "block truncate",
              value.length === 0 && "text-[color:var(--muted-foreground)]"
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
                  onChange={(e) => setSearch(e.target.value.toUpperCase())}
                  placeholder="Search brokers (ex: YP, Mandiri)"
                  className="h-11 w-full bg-transparent text-sm font-medium text-[color:var(--foreground)] outline-none placeholder:text-[color:var(--muted-foreground)]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={selectFavorites}
                  disabled={disabled}
                >
                  Favorite
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={selectExcludeRetail}
                  disabled={disabled}
                >
                  Exclude Retail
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
                  <span>Brokers</span>
                  <span>{formatInteger(filteredBrokers.length)} visible</span>
                </div>

                <div className="max-h-[320px] overflow-y-auto p-2">
                  {filteredBrokers.length === 0 ? (
                    <div className="px-3 py-6 text-sm text-[color:var(--muted-foreground)]">
                      Tidak ada broker yang cocok.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 p-1 text-left">
                      {filteredBrokers.map((broker) => {
                        const isSelected = selectedSet.has(broker.symbol);
                        return (
                          <button
                            key={broker.symbol}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => toggleSymbol(broker.symbol)}
                            title={broker.name}
                            className={cn(
                              "rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-colors",
                              isSelected
                                ? "border-[color:var(--brand)] bg-[color:var(--brand-strong)] text-white shadow-[0_4px_12px_rgba(39,69,111,0.25)]"
                                : "border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--foreground)] hover:border-[color:var(--border-strong)] hover:bg-[color:var(--surface-subtle)]"
                            )}
                          >
                            {broker.symbol}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </FieldShell>
    </div>
  );
}
