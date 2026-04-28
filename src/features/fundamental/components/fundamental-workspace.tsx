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
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import { FundamentalDetailModal } from "@/features/fundamental/components/fundamental-detail-modal";
import { FundamentalTable } from "@/features/fundamental/components/fundamental-table";
import { formatDateLabel } from "@/features/fundamental/formatters";
import type { FundamentalLens, FundamentalScreenerResponse, FundamentalScreenerRow } from "@/features/fundamental/types";

const LIMIT_OPTIONS = [
  { label: "Top 50 rows", value: "50" },
  { label: "Top 100 rows", value: "100" },
  { label: "Top 200 rows", value: "200" },
  { label: "Top 500 rows", value: "500" },
  { label: "All rows", value: "all" },
];

function getLensScore(row: FundamentalScreenerRow, lens: FundamentalLens) {
  if (lens === "value") {
    return row.valueScore;
  }

  if (lens === "quality") {
    return row.qualityScore;
  }

  if (lens === "growth") {
    return row.growthScore;
  }

  if (lens === "solvency") {
    return row.solvencyScore;
  }

  if (lens === "efficiency") {
    return row.efficiencyScore;
  }

  return row.overallScore;
}

export function FundamentalWorkspace() {
  const [data, setData] = React.useState<FundamentalScreenerResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lens, setLens] = React.useState<FundamentalLens>("overall");
  const [search, setSearch] = React.useState("");
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedSector, setSelectedSector] = React.useState("all");
  const [selectedBoard, setSelectedBoard] = React.useState("all");
  const [limit, setLimit] = React.useState("200");
  const [onlyPositiveMos, setOnlyPositiveMos] = React.useState(false);
  const [onlyProfitable, setOnlyProfitable] = React.useState(false);
  const [onlyGrowing, setOnlyGrowing] = React.useState(false);
  const [onlyHealthyBalanceSheet, setOnlyHealthyBalanceSheet] = React.useState(false);
  const [selectedRow, setSelectedRow] = React.useState<FundamentalScreenerRow | null>(null);

  const deferredSearch = React.useDeferredValue(search);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/analysis/fundamental", { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as
        | FundamentalScreenerResponse
        | { message?: string }
        | null;

      if (!response.ok || !payload || !("success" in payload)) {
        throw new Error(payload && "message" in payload ? payload.message : "Failed to load fundamental screener.");
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load fundamental screener.");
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

  const boardOptions = React.useMemo(() => {
    const boards = Array.from(
      new Set(
        (data?.rows ?? [])
          .map((row) => row.listingBoard)
          .filter((value): value is string => Boolean(value)),
      ),
    ).sort((left, right) => left.localeCompare(right));

    return [{ label: "All boards", value: "all" }, ...boards.map((board) => ({ label: board, value: board }))];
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

        if (selectedBoard !== "all" && row.listingBoard !== selectedBoard) {
          return false;
        }

        if (normalizedSearch) {
          const haystack = [
            row.symbol,
            row.stockName ?? "",
            row.sector ?? "",
            row.subSector ?? "",
            row.headline,
          ].join(" ").toLowerCase();

          if (!haystack.includes(normalizedSearch)) {
            return false;
          }
        }

        if (onlyPositiveMos && (row.marginOfSafetyPct === null || row.marginOfSafetyPct <= 0)) {
          return false;
        }

        if (onlyProfitable && ((row.roe ?? 0) <= 0 || (row.npm ?? 0) <= 0)) {
          return false;
        }

        if (onlyGrowing && ((row.revenueGrowth ?? Number.NEGATIVE_INFINITY) <= 0 || (row.netIncomeGrowth ?? Number.NEGATIVE_INFINITY) <= 0)) {
          return false;
        }

        if (onlyHealthyBalanceSheet && (((row.der ?? Number.POSITIVE_INFINITY) > 1) || ((row.currentRatio ?? 0) < 1))) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        const lensDelta = getLensScore(right, lens) - getLensScore(left, lens);
        if (lensDelta !== 0) {
          return lensDelta;
        }

        if (right.overallScore !== left.overallScore) {
          return right.overallScore - left.overallScore;
        }

        if ((right.marginOfSafetyPct ?? Number.NEGATIVE_INFINITY) !== (left.marginOfSafetyPct ?? Number.NEGATIVE_INFINITY)) {
          return (right.marginOfSafetyPct ?? Number.NEGATIVE_INFINITY) - (left.marginOfSafetyPct ?? Number.NEGATIVE_INFINITY);
        }

        return left.symbol.localeCompare(right.symbol);
      });

    return Number.isFinite(numericLimit) ? nextRows.slice(0, numericLimit) : nextRows;
  }, [
    data?.rows,
    deferredSearch,
    lens,
    limit,
    onlyGrowing,
    onlyHealthyBalanceSheet,
    onlyPositiveMos,
    onlyProfitable,
    selectedBoard,
    selectedSector,
    selectedSymbols,
  ]);

  const coverageLabel = React.useMemo(() => {
    const coverage = data?.coverage;
    if (!coverage?.latestSnapshotDate) {
      return "Snapshot belum tersedia";
    }

    if (!coverage.oldestSnapshotDate || coverage.oldestSnapshotDate === coverage.latestSnapshotDate) {
      return formatDateLabel(coverage.latestSnapshotDate);
    }

    return `${formatDateLabel(coverage.oldestSnapshotDate)} - ${formatDateLabel(coverage.latestSnapshotDate)}`;
  }, [data?.coverage]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Fundamental Lab"
        description="Workspace fundamental baru untuk membaca value, quality, growth, dan balance sheet dalam satu screener yang explainable."
        action={<Badge>Current fundamentals</Badge>}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-5">
        <TextField
          label="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          helperText="Cari symbol, nama, sektor, atau headline."
          prefix={<Search className="h-4 w-4" />}
        />

        <StocksPicker
          label="Emitent filter"
          value={selectedSymbols}
          onChange={setSelectedSymbols}
          helperText="Kosong berarti seluruh universe fundamental."
          defaultSymbols={[]}
          applyInitialSelection={false}
        />

        <SelectField
          label="Sector"
          value={selectedSector}
          onChange={(event) => setSelectedSector(event.target.value)}
          options={sectorOptions}
          helperText="Gunakan untuk membandingkan sektor yang sama."
        />

        <SelectField
          label="Board"
          value={selectedBoard}
          onChange={(event) => setSelectedBoard(event.target.value)}
          options={boardOptions}
          helperText="Pisahkan main board dan development board."
        />

        <SelectField
          label="Row limit"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          options={LIMIT_OPTIONS}
          helperText="Batasi jumlah kandidat yang tampil di tabel."
        />
      </div>

      <div className="flex flex-col items-start justify-between gap-4 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5 shadow-[0_4px_16px_rgba(18,34,57,0.03)] xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-2">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Lens
            </span>
            <MiniTabs value={lens} defaultValue="overall" onValueChange={(value) => setLens(value as FundamentalLens)}>
              <MiniTabsList className="flex-wrap">
                <MiniTabsTrigger value="overall">Overall</MiniTabsTrigger>
                <MiniTabsTrigger value="value">Value</MiniTabsTrigger>
                <MiniTabsTrigger value="quality">Quality</MiniTabsTrigger>
                <MiniTabsTrigger value="growth">Growth</MiniTabsTrigger>
                <MiniTabsTrigger value="solvency">Solvency</MiniTabsTrigger>
                <MiniTabsTrigger value="efficiency">Efficiency</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              {
                label: "Positive MOS",
                active: onlyPositiveMos,
                onClick: () => setOnlyPositiveMos((current) => !current),
              },
              {
                label: "Profitable",
                active: onlyProfitable,
                onClick: () => setOnlyProfitable((current) => !current),
              },
              {
                label: "Growing",
                active: onlyGrowing,
                onClick: () => setOnlyGrowing((current) => !current),
              },
              {
                label: "Healthy balance",
                active: onlyHealthyBalanceSheet,
                onClick: () => setOnlyHealthyBalanceSheet((current) => !current),
              },
            ].map((filter) => (
              <Button
                key={filter.label}
                type="button"
                size="sm"
                variant="ghost"
                className={filter.active
                  ? "border border-[color:var(--border-strong)] bg-[color:var(--surface)] text-[color:var(--foreground)]"
                  : "text-[color:var(--muted-foreground)]"
                }
                onClick={filter.onClick}
              >
                {filter.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="shell" className="hidden lg:inline-flex">{coverageLabel}</Badge>
          <Badge variant="shell" className="hidden lg:inline-flex">
            {filteredRows.length} rows
          </Badge>
          <Badge variant="success">
            {lens.toUpperCase()} lens
          </Badge>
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
          title="Fundamental lab belum bisa dimuat"
          description={error}
        />
      ) : null}

      {loading && !data ? (
        <Panel className="px-5 py-14 text-center">
          <LoaderCircle className="mx-auto h-6 w-6 animate-spin text-[color:var(--brand-strong)]" />
          <p className="mt-3 text-sm text-[color:var(--muted-foreground)]">
            Menyusun screener fundamental dari snapshot dan harga terbaru.
          </p>
        </Panel>
      ) : null}

      {!loading && data ? (
        <FundamentalTable
          rows={filteredRows}
          lens={lens}
          onRowSelect={setSelectedRow}
        />
      ) : null}

      <FundamentalDetailModal
        open={Boolean(selectedRow)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedRow(null);
          }
        }}
        row={selectedRow}
      />
    </div>
  );
}
