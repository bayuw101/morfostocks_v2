"use client";

import * as React from "react";
import { LoaderCircle, RefreshCcw, Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { SelectField } from "@/components/ui/select-field";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { TextField } from "@/components/ui/text-field";
import { TechnicalAnalysisTable } from "@/features/stock-detail/components/technical-analysis-table";
import type { TechnicalScreenerResponse } from "@/features/stock-detail/technical-screener";
import { StocksPicker } from "@/features/reference/components/stocks-picker";

const LIMIT_OPTIONS = [
  { label: "Top 50 rows", value: "50" },
  { label: "Top 100 rows", value: "100" },
  { label: "Top 200 rows", value: "200" },
  { label: "Top 500 rows", value: "500" },
  { label: "All rows", value: "all" },
];

type StatusFilter = "live" | "good-entry" | "bullish" | "overpriced" | "avoid";
type SortMode = "score" | "dip" | "momentum" | "foreign";

export function StockAnalysisWorkspace() {
  const [data, setData] = React.useState<TechnicalScreenerResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedSector, setSelectedSector] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("live");
  const [sortMode, setSortMode] = React.useState<SortMode>("score");
  const [limit, setLimit] = React.useState("200");

  const deferredSearch = React.useDeferredValue(search);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/analysis/technical", { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as
        | TechnicalScreenerResponse
        | { message?: string }
        | null;

      if (!response.ok || !payload || !("success" in payload)) {
        throw new Error(payload && "message" in payload ? payload.message : "Failed to load technical screener.");
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load technical screener.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const sectorOptions = React.useMemo(() => {
    const sectors = Array.from(
      new Set(
        (data?.rows ?? [])
          .map((row) => row.sector)
          .filter((value): value is string => Boolean(value)),
      ),
    ).sort((left, right) => left.localeCompare(right));

    return [{ label: "All sectors", value: "all" }, ...sectors.map((sector) => ({ label: sector, value: sector }))];
  }, [data?.rows]);

  const filteredRows = React.useMemo(() => {
    const symbolSet = selectedSymbols.length > 0 ? new Set(selectedSymbols.map((symbol) => symbol.trim().toUpperCase())) : null;
    const normalizedSearch = deferredSearch.trim().toLowerCase();
    const numericLimit = limit === "all" ? Number.POSITIVE_INFINITY : Number(limit);

    const nextRows = (data?.rows ?? [])
      .filter((row) => {
        if (symbolSet && !symbolSet.has(row.symbol)) {
          return false;
        }

        if (selectedSector !== "all" && row.sector !== selectedSector) {
          return false;
        }

        if (normalizedSearch) {
          const haystack = [
            row.symbol,
            row.stockName ?? "",
            row.sector ?? "",
            row.subSector ?? "",
            row.headline,
            row.setupLabel,
            row.flowLabel,
          ].join(" ").toLowerCase();

          if (!haystack.includes(normalizedSearch)) {
            return false;
          }
        }

        if (statusFilter === "live") {
          return row.status !== "Avoid";
        }

        if (statusFilter === "good-entry") {
          return row.status === "Good Entry";
        }

        if (statusFilter === "bullish") {
          return row.trend === "Bullish" && row.status !== "Avoid";
        }

        if (statusFilter === "overpriced") {
          return row.status === "Overpriced";
        }

        return row.status === "Avoid";
      })
      .sort((left, right) => {
        if (sortMode === "momentum") {
          const volumeDelta = (right.volumeSpike ?? Number.NEGATIVE_INFINITY) - (left.volumeSpike ?? Number.NEGATIVE_INFINITY);
          if (volumeDelta !== 0) {
            return volumeDelta;
          }

          const macdDelta = (right.macdHist ?? Number.NEGATIVE_INFINITY) - (left.macdHist ?? Number.NEGATIVE_INFINITY);
          if (macdDelta !== 0) {
            return macdDelta;
          }
        }

        if (sortMode === "foreign") {
          if (right.netForeign !== left.netForeign) {
            return right.netForeign - left.netForeign;
          }
        }

        if (sortMode === "dip") {
          const dipPreference = (left.distanceToSupportPct ?? Number.POSITIVE_INFINITY) - (right.distanceToSupportPct ?? Number.POSITIVE_INFINITY);
          if (dipPreference !== 0) {
            return dipPreference;
          }

          const rsiPreference = (left.rsi ?? Number.POSITIVE_INFINITY) - (right.rsi ?? Number.POSITIVE_INFINITY);
          if (rsiPreference !== 0) {
            return rsiPreference;
          }
        }

        if (right.score !== left.score) {
          return right.score - left.score;
        }

        if ((right.volumeSpike ?? Number.NEGATIVE_INFINITY) !== (left.volumeSpike ?? Number.NEGATIVE_INFINITY)) {
          return (right.volumeSpike ?? Number.NEGATIVE_INFINITY) - (left.volumeSpike ?? Number.NEGATIVE_INFINITY);
        }

        return left.symbol.localeCompare(right.symbol);
      });

    return Number.isFinite(numericLimit) ? nextRows.slice(0, numericLimit) : nextRows;
  }, [data?.rows, deferredSearch, limit, selectedSector, selectedSymbols, sortMode, statusFilter]);

  const goodEntryCount = React.useMemo(
    () => filteredRows.filter((row) => row.status === "Good Entry").length,
    [filteredRows],
  );

  const coverageLabel = React.useMemo(() => {
    if (!data?.coverage.latestDate) {
      return "Tanggal terakhir belum tersedia";
    }

    return data.coverage.latestDate;
  }, [data?.coverage.latestDate]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Technical Analysis"
        description="Screener teknikal harian berbasis trend, momentum, volume, foreign flow, dan kedekatan harga ke support-resistance."
        action={<Badge>V2 screener</Badge>}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <TextField
          label="Search setup"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          helperText="Cari symbol, sektor, atau narasi setup."
          prefix={<Search className="h-4 w-4" />}
        />

        <StocksPicker
          label="Emitent filter"
          value={selectedSymbols}
          onChange={setSelectedSymbols}
          helperText="Kosong berarti seluruh universe teknikal."
          defaultSymbols={[]}
          applyInitialSelection={false}
        />

        <SelectField
          label="Sector"
          value={selectedSector}
          onChange={(event) => setSelectedSector(event.target.value)}
          options={sectorOptions}
          helperText="Bandingkan setup di sektor yang sama."
        />

        <SelectField
          label="Row limit"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          options={LIMIT_OPTIONS}
          helperText="Batasi kandidat yang tampil di table."
        />
      </div>

      <div className="flex flex-col items-start justify-between gap-4 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5 shadow-[0_4px_16px_rgba(18,34,57,0.03)] xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-2">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Filter
            </span>
            <MiniTabs value={statusFilter} defaultValue="live" onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
              <MiniTabsList className="flex-wrap">
                <MiniTabsTrigger value="live">Live Setups</MiniTabsTrigger>
                <MiniTabsTrigger value="good-entry">Good Entry</MiniTabsTrigger>
                <MiniTabsTrigger value="bullish">Bullish</MiniTabsTrigger>
                <MiniTabsTrigger value="overpriced">Overpriced</MiniTabsTrigger>
                <MiniTabsTrigger value="avoid">Avoid</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Sort
            </span>
            <MiniTabs value={sortMode} defaultValue="score" onValueChange={(value) => setSortMode(value as SortMode)}>
              <MiniTabsList>
                <MiniTabsTrigger value="score">Score</MiniTabsTrigger>
                <MiniTabsTrigger value="dip">Dip Buy</MiniTabsTrigger>
                <MiniTabsTrigger value="momentum">Momentum</MiniTabsTrigger>
                <MiniTabsTrigger value="foreign">Foreign</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="shell" className="hidden lg:inline-flex">{coverageLabel}</Badge>
          <Badge variant="shell" className="hidden lg:inline-flex">{filteredRows.length} rows</Badge>
          <Badge variant="success">{goodEntryCount} good entry</Badge>
          <Button
            size="sm"
            type="button"
            variant="secondary"
            onClick={() => void loadData()}
            disabled={loading}
            className="gap-1.5 px-3"
          >
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <Alert
          tone="error"
          title="Technical screener belum bisa dimuat"
          description={error}
        />
      ) : null}

      {loading && !data ? (
        <Panel className="px-5 py-14 text-center">
          <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-[color:var(--brand-strong)]" />
          <p className="mt-3 text-sm text-[color:var(--muted-foreground)]">
            Menyusun technical screener dari OHLC, volume, dan foreign flow terbaru.
          </p>
        </Panel>
      ) : null}

      {!loading && data ? <TechnicalAnalysisTable rows={filteredRows} /> : null}
    </div>
  );
}
