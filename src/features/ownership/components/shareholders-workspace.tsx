"use client";

import * as React from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BadgePercent,
  Building2,
  Globe2,
  History,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { OwnershipRelationshipGraph } from "@/features/ownership/components/ownership-relationship-graph";
import { cn } from "@/lib/cn";

type OwnershipChangeType = "added" | "removed" | "increase" | "decrease";

type ScreenerRow = {
  snapshot_date: string;
  symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  holder_count: number;
  foreign_holder_count: number;
  major_holder_count: number;
  tracked_percentage: number;
  foreign_percentage: number;
  domestic_percentage: number;
  unknown_percentage: number;
  top_holder_percentage: number;
  top3_percentage: number;
  top5_percentage: number;
  latest_change_count: number;
  latest_change_abs_percentage: number;
  is_liquid: boolean;
};

type HolderRow = {
  snapshot_date: string;
  previous_snapshot_date: string | null;
  stock_symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  investor_name: string;
  investor_type: string;
  local_foreign_code: "D" | "F" | "U";
  nationality: string;
  domicile: string;
  total_holding_shares: string;
  percentage: number;
  latest_change_type: OwnershipChangeType | null;
  previous_percentage: number | null;
  new_percentage: number | null;
  change_percentage: number | null;
};

type InvestorOverviewRow = {
  investor_name: string;
  investor_type: string | null;
  current_positions_count: number;
  major_positions_count: number;
  total_current_percentage: number;
  largest_position_percentage: number;
  foreign_positions_count: number;
  domestic_positions_count: number;
  last_activity_date: string | null;
  added_count: number;
  removed_count: number;
  increase_count: number;
  decrease_count: number;
};

type InvestorPortfolioRow = {
  snapshot_date: string | null;
  previous_snapshot_date: string | null;
  stock_symbol: string;
  issuer_name: string | null;
  stock_name: string | null;
  icon_url: string | null;
  sector: string | null;
  sub_sector: string | null;
  investor_name: string;
  investor_type: string | null;
  local_foreign_code: "D" | "F" | "U" | null;
  nationality: string | null;
  domicile: string | null;
  total_holding_shares: string;
  percentage: number;
  latest_change_type: OwnershipChangeType | null;
  previous_percentage: number | null;
  new_percentage: number | null;
  change_percentage: number | null;
};

type InvestorTimelineRow = {
  snapshot_date: string;
  stock_symbol: string;
  issuer_name: string;
  stock_name: string | null;
  icon_url: string | null;
  change_type: OwnershipChangeType;
  previous_percentage: number;
  new_percentage: number;
  change_percentage: number;
  previous_total_holding_shares: string;
  new_total_holding_shares: string;
  change_total_holding_shares: string;
};

type ShareholdersResponse = {
  snapshotDate: string | null;
  screener: ScreenerRow[];
  investors: InvestorOverviewRow[];
  selectedSymbol: string | null;
  selectedInvestor: string | null;
  detail: {
    symbol: string;
    issuerName: string;
    stockName: string | null;
    iconUrl: string | null;
    sector: string | null;
    subSector: string | null;
    snapshotDate: string;
    summary: {
      holderCount: number;
      majorHolderCount: number;
      trackedPercentage: number;
      foreignPercentage: number;
      domesticPercentage: number;
      unknownPercentage: number;
      topHolderPercentage: number;
      top3Percentage: number;
      top5Percentage: number;
    };
    chart: {
      topHolders: Array<{
        investorName: string;
        percentage: number;
        totalHoldingShares: string;
        localForeignCode: "D" | "F" | "U";
      }>;
      composition: Array<{
        label: string;
        percentage: number;
      }>;
    };
    holders: HolderRow[];
  } | null;
  investorDetail: {
    investorName: string;
    snapshotDate: string | null;
    summary: {
      positionsCount: number;
      majorPositionsCount: number;
      totalCurrentPercentage: number;
      largestPositionPercentage: number;
      addedCount: number;
      removedCount: number;
      increaseCount: number;
      decreaseCount: number;
      foreignPositionsCount: number;
      domesticPositionsCount: number;
      lastActivityDate: string | null;
    };
    portfolio: InvestorPortfolioRow[];
    timeline: InvestorTimelineRow[];
  } | null;
};

type ScreenerSortKey =
  | "symbol"
  | "latest_change_count"
  | "top3_percentage"
  | "tracked_percentage"
  | "foreign_percentage"
  | "holder_count"
  | "major_holder_count";

type InvestorSortKey =
  | "investor_name"
  | "current_positions_count"
  | "total_current_percentage"
  | "largest_position_percentage"
  | "major_positions_count";

type PerspectiveMode = "emitent" | "investor";

function formatPercentage(value: number, digits = 2) {
  return `${value.toFixed(digits)}%`;
}

function formatShares(value: string) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return value;
  }

  if (numericValue >= 1_000_000_000) {
    return `${(numericValue / 1_000_000_000).toFixed(2)}B`;
  }

  if (numericValue >= 1_000_000) {
    return `${(numericValue / 1_000_000).toFixed(2)}M`;
  }

  return new Intl.NumberFormat("id-ID").format(numericValue);
}

function formatSnapshotDate(value: string | null) {
  if (!value) {
    return "No snapshot";
  }

  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function compactInvestorName(name: string) {
  if (name.length <= 28) {
    return name;
  }

  return `${name.slice(0, 25)}...`;
}

function coerceTooltipNumber(value: unknown) {
  if (Array.isArray(value)) {
    return Number(value[0] ?? 0);
  }

  return Number(value ?? 0);
}

function formatChangePoints(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return "0.00 pts";
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(2)} pts`;
}

function formatAbsolutePoints(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return "0.00 pts";
  }

  return `${Math.abs(value).toFixed(2)} pts`;
}

function formatScopeLabel(code: "D" | "F" | "U" | null) {
  if (code === "F") {
    return "F";
  }

  if (code === "D") {
    return "D";
  }

  return "U";
}

function scopeBadgeClass(code: "D" | "F" | "U" | null) {
  if (code === "F") {
    return "bg-blue-500/12 text-blue-400";
  }

  if (code === "D") {
    return "bg-emerald-500/12 text-emerald-400";
  }

  return "bg-slate-500/12 text-slate-300";
}

function changeBadgeClass(changeType: OwnershipChangeType | null) {
  if (changeType === "added") {
    return "bg-sky-500/12 text-sky-400";
  }

  if (changeType === "increase") {
    return "bg-emerald-500/12 text-emerald-400";
  }

  if (changeType === "decrease") {
    return "bg-amber-500/12 text-amber-300";
  }

  if (changeType === "removed") {
    return "bg-rose-500/12 text-rose-400";
  }

  return "bg-slate-500/12 text-slate-300";
}

function changeDeltaClass(changeType: OwnershipChangeType | null) {
  if (changeType === "added" || changeType === "increase") {
    return "text-emerald-400";
  }

  if (changeType === "removed" || changeType === "decrease") {
    return "text-rose-400";
  }

  return "text-[color:var(--muted-foreground)]";
}

function changeLabel(changeType: OwnershipChangeType | null) {
  if (!changeType) {
    return "Unchanged";
  }

  return changeType.charAt(0).toUpperCase() + changeType.slice(1);
}

function PerspectiveTabs({
  value,
  onChange,
}: {
  value: PerspectiveMode;
  onChange: (next: PerspectiveMode) => void;
}) {
  return (
    <MiniTabs value={value} defaultValue="emitent" onValueChange={(next) => onChange(next as PerspectiveMode)}>
      <MiniTabsList>
        <MiniTabsTrigger value="emitent">By Emitent</MiniTabsTrigger>
        <MiniTabsTrigger value="investor">By Investor</MiniTabsTrigger>
      </MiniTabsList>
    </MiniTabs>
  );
}

function HolderScopeTabs({
  value,
  onChange,
}: {
  value: "all" | "foreign" | "domestic" | "unknown";
  onChange: (next: "all" | "foreign" | "domestic" | "unknown") => void;
}) {
  const options = [
    { value: "all", label: "All" },
    { value: "foreign", label: "Foreign" },
    { value: "domestic", label: "Domestic" },
    { value: "unknown", label: "Unknown" },
  ] as const;

  return (
    <div className="flex items-center gap-1 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-xl px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition-colors",
            value === option.value
              ? "bg-[color:var(--background)] text-[color:var(--foreground)] shadow-sm"
              : "text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ShareholdersWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialSymbol = searchParams.get("symbol")?.trim().toUpperCase() ?? "";
  const initialInvestor = searchParams.get("investor")?.trim() ?? "";
  const initialView = searchParams.get("view") === "investor" ? "investor" : "emitent";

  const [viewMode, setViewMode] = React.useState<PerspectiveMode>(initialView);
  const [query, setQuery] = React.useState("");
  const deferredQuery = React.useDeferredValue(query);
  const [investorQuery, setInvestorQuery] = React.useState("");
  const deferredInvestorQuery = React.useDeferredValue(investorQuery);
  const [selectedSymbol, setSelectedSymbol] = React.useState(initialSymbol);
  const [selectedInvestor, setSelectedInvestor] = React.useState(initialInvestor);
  const [holderFilter, setHolderFilter] = React.useState("");
  const deferredHolderFilter = React.useDeferredValue(holderFilter);
  const [holderScope, setHolderScope] = React.useState<"all" | "foreign" | "domestic" | "unknown">(
    "all",
  );
  const [excludeIlliquid, setExcludeIlliquid] = React.useState(false);
  const [sortConfig, setSortConfig] = React.useState<{
    key: ScreenerSortKey;
    direction: "asc" | "desc";
  }>({
    key: "latest_change_count",
    direction: "desc",
  });
  const [investorSortConfig, setInvestorSortConfig] = React.useState<{
    key: InvestorSortKey;
    direction: "asc" | "desc";
  }>({
    key: "current_positions_count",
    direction: "desc",
  });
  const [data, setData] = React.useState<ShareholdersResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const syncUrl = React.useCallback(
    (nextView: PerspectiveMode, nextSymbol: string, nextInvestor: string) => {
      const nextParams = new URLSearchParams();
      nextParams.set("view", nextView);
      if (nextSymbol) {
        nextParams.set("symbol", nextSymbol);
      }
      if (nextInvestor) {
        nextParams.set("investor", nextInvestor);
      }

      const nextQueryString = nextParams.toString();
      router.replace(nextQueryString ? `${pathname}?${nextQueryString}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router],
  );

  const fetchData = React.useCallback(
    async (mode: "load" | "refresh" = "load") => {
      if (mode === "refresh") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams();

        if (deferredQuery.trim()) {
          params.set("q", deferredQuery.trim());
        }

        if (selectedSymbol.trim()) {
          params.set("symbol", selectedSymbol.trim().toUpperCase());
        }

        if (deferredInvestorQuery.trim()) {
          params.set("investorQ", deferredInvestorQuery.trim());
        }

        if (selectedInvestor.trim()) {
          params.set("investor", selectedInvestor.trim());
        }

        const response = await fetch(`/api/analysis/shareholders?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as ShareholdersResponse;

        setData(payload);

        const nextSymbol = payload.selectedSymbol ?? "";
        const nextInvestor = payload.selectedInvestor ?? "";

        if (nextSymbol !== selectedSymbol) {
          setSelectedSymbol(nextSymbol);
        }

        if (nextInvestor !== selectedInvestor) {
          setSelectedInvestor(nextInvestor);
        }

        syncUrl(viewMode, nextSymbol, nextInvestor);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      deferredInvestorQuery,
      deferredQuery,
      selectedInvestor,
      selectedSymbol,
      syncUrl,
      viewMode,
    ],
  );

  React.useEffect(() => {
    void fetchData("load");
  }, [fetchData]);

  React.useEffect(() => {
    syncUrl(viewMode, selectedSymbol, selectedInvestor);
  }, [selectedInvestor, selectedSymbol, syncUrl, viewMode]);

  const sortedScreener = React.useMemo(() => {
    const rows = [...(data?.screener ?? [])];

    rows.sort((left, right) => {
      const leftValue = left[sortConfig.key];
      const rightValue = right[sortConfig.key];

      if (typeof leftValue === "string" && typeof rightValue === "string") {
        return sortConfig.direction === "asc"
          ? leftValue.localeCompare(rightValue)
          : rightValue.localeCompare(leftValue);
      }

      const numericDifference = Number(leftValue) - Number(rightValue);
      if (numericDifference !== 0) {
        return sortConfig.direction === "asc" ? numericDifference : -numericDifference;
      }

      if (sortConfig.key === "latest_change_count") {
        const tieBreak = left.latest_change_abs_percentage - right.latest_change_abs_percentage;
        if (tieBreak !== 0) {
          return sortConfig.direction === "asc" ? tieBreak : -tieBreak;
        }
      }

      return left.symbol.localeCompare(right.symbol);
    });

    return rows;
  }, [data?.screener, sortConfig]);

  const visibleScreener = React.useMemo(
    () => sortedScreener.filter((row) => (excludeIlliquid ? row.is_liquid : true)),
    [excludeIlliquid, sortedScreener],
  );

  const sortedInvestors = React.useMemo(() => {
    const rows = [...(data?.investors ?? [])];

    rows.sort((left, right) => {
      const leftValue = left[investorSortConfig.key];
      const rightValue = right[investorSortConfig.key];

      if (typeof leftValue === "string" && typeof rightValue === "string") {
        return investorSortConfig.direction === "asc"
          ? leftValue.localeCompare(rightValue)
          : rightValue.localeCompare(leftValue);
      }

      const numericDifference = Number(leftValue) - Number(rightValue);
      return investorSortConfig.direction === "asc" ? numericDifference : -numericDifference;
    });

    return rows;
  }, [data?.investors, investorSortConfig]);

  const detail = data?.detail ?? null;
  const investorDetail = data?.investorDetail ?? null;
  const detailLatestChangeCount = React.useMemo(
    () => detail?.holders.filter((holder) => holder.latest_change_type !== null).length ?? 0,
    [detail?.holders],
  );
  const detailLatestChangeAbs = React.useMemo(
    () =>
      (detail?.holders ?? []).reduce(
        (total, holder) => total + Math.abs(holder.change_percentage ?? 0),
        0,
      ),
    [detail?.holders],
  );

  const filteredHolders = React.useMemo(() => {
    const holders = detail?.holders ?? [];

    return holders.filter((holder) => {
      if (holderScope === "foreign" && holder.local_foreign_code !== "F") {
        return false;
      }

      if (holderScope === "domestic" && holder.local_foreign_code !== "D") {
        return false;
      }

      if (holderScope === "unknown" && holder.local_foreign_code !== "U") {
        return false;
      }

      if (!deferredHolderFilter.trim()) {
        return true;
      }

      const normalized = deferredHolderFilter.trim().toLowerCase();
      return (
        holder.investor_name.toLowerCase().includes(normalized) ||
        holder.investor_type.toLowerCase().includes(normalized) ||
        holder.nationality.toLowerCase().includes(normalized)
      );
    });
  }, [deferredHolderFilter, detail?.holders, holderScope]);

  const holderChartData = React.useMemo(
    () =>
      [...filteredHolders]
        .sort((left, right) => right.percentage - left.percentage)
        .map((holder) => ({
          investorName: holder.investor_name,
          percentage: holder.percentage,
          totalHoldingShares: holder.total_holding_shares,
          localForeignCode: holder.local_foreign_code,
          changeType: holder.latest_change_type,
        })),
    [filteredHolders],
  );

  const holderChangeRows = React.useMemo(
    () =>
      [...filteredHolders]
        .filter((holder) => holder.latest_change_type !== null)
        .sort(
          (left, right) =>
            Math.abs(right.change_percentage ?? 0) - Math.abs(left.change_percentage ?? 0) ||
            right.percentage - left.percentage,
        ),
    [filteredHolders],
  );

  const investorChartData = React.useMemo(
    () =>
      [...(investorDetail?.portfolio ?? [])]
        .sort((left, right) => right.percentage - left.percentage)
        .map((row) => ({
          symbol: row.stock_symbol,
          stockName: row.stock_name ?? row.issuer_name ?? row.stock_symbol,
          percentage: row.percentage,
          totalHoldingShares: row.total_holding_shares,
          changeType: row.latest_change_type,
          localForeignCode: row.local_foreign_code,
        })),
    [investorDetail?.portfolio],
  );
  const totalTrackedSymbols = data?.screener.length ?? 0;
  const visibleEmitentCount = visibleScreener.length;

  React.useEffect(() => {
    if (viewMode !== "emitent") {
      return;
    }

    if (visibleScreener.length === 0) {
      return;
    }

    if (!visibleScreener.some((row) => row.symbol === selectedSymbol)) {
      setSelectedSymbol(visibleScreener[0]?.symbol ?? "");
    }
  }, [selectedSymbol, viewMode, visibleScreener]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Ownership"
        description="Current ownership >1% dengan dua sudut pandang: struktur holder per emitent dan jejak posisi per investor."
        action={
          <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]">
            {viewMode === "emitent" ? "Emitent View" : "Investor View"}
          </Badge>
        }
      />

      <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 shadow-sm md:flex-row">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Perspective
            </span>
            <PerspectiveTabs value={viewMode} onChange={setViewMode} />
          </div>
          <div className="hidden h-5 w-px bg-[color:var(--border)] md:block" />
          {viewMode === "emitent" ? (
            <React.Fragment>
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Sort By
                </span>
                <MiniTabs value={sortConfig.key} defaultValue="latest_change_count" onValueChange={(value) => {
                  const nextKey = value as ScreenerSortKey;
                  setSortConfig((current) => ({
                    key: nextKey,
                    direction: current.key === nextKey && current.direction === "desc" ? "asc" : "desc",
                  }));
                }}>
                  <MiniTabsList>
                    <MiniTabsTrigger value="latest_change_count">Latest Move</MiniTabsTrigger>
                    <MiniTabsTrigger value="tracked_percentage">Tracked</MiniTabsTrigger>
                    <MiniTabsTrigger value="holder_count">Holders</MiniTabsTrigger>
                    <MiniTabsTrigger value="symbol">Symbol</MiniTabsTrigger>
                  </MiniTabsList>
                </MiniTabs>
              </div>
              <div className="hidden h-5 w-px bg-[color:var(--border)] md:block" />
              {detail ? (
                <div className="flex items-center gap-3 animate-in fade-in zoom-in duration-300">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    Holder Scope
                  </span>
                  <HolderScopeTabs value={holderScope} onChange={setHolderScope} />
                </div>
              ) : null}
            </React.Fragment>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Sort By
              </span>
              <MiniTabs value={investorSortConfig.key} defaultValue="current_positions_count" onValueChange={(value) => {
                const nextKey = value as InvestorSortKey;
                setInvestorSortConfig((current) => ({
                  key: nextKey,
                  direction: current.key === nextKey && current.direction === "desc" ? "asc" : "desc",
                }));
              }}>
                <MiniTabsList>
                  <MiniTabsTrigger value="current_positions_count">Positions</MiniTabsTrigger>
                  <MiniTabsTrigger value="total_current_percentage">Total Tracked</MiniTabsTrigger>
                  <MiniTabsTrigger value="largest_position_percentage">Largest Position</MiniTabsTrigger>
                  <MiniTabsTrigger value="investor_name">Name</MiniTabsTrigger>
                </MiniTabsList>
              </MiniTabs>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {viewMode === "emitent" ? (
            <Button
              type="button"
              size="sm"
              variant={excludeIlliquid ? "secondary" : "ghost"}
              className={cn(
                "h-8 shrink-0 px-3 text-[10px] font-medium transition-colors",
                excludeIlliquid && "border border-amber-500/20 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 hover:text-amber-500"
              )}
              onClick={() => setExcludeIlliquid((current) => !current)}
            >
              {excludeIlliquid ? "Illiquid Hidden" : "Exclude Illiquid"}
            </Button>
          ) : null}
          <Badge variant="shell" className="hidden lg:inline-flex px-3 py-1 text-[10px] font-medium border-transparent bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]">
            {viewMode === "emitent"
              ? `${visibleEmitentCount} emitents listed`
              : `${sortedInvestors.length} investors listed`}
          </Badge>
          {data?.snapshotDate ? (
            <Badge variant="shell" className="hidden lg:inline-flex px-3 py-1 text-[10px] font-medium border-transparent bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]">
              Snapshot {formatSnapshotDate(data.snapshotDate)}
            </Badge>
          ) : null}
          <div className="hidden h-5 w-px bg-[color:var(--border)] md:block" />
          <Button size="sm" type="button" variant="secondary" onClick={() => void fetchData("refresh")} disabled={refreshing} className="gap-2 h-8 px-3 transition-colors hover:bg-[color:var(--brand)]/10 hover:text-[color:var(--brand-strong)] hover:border-[color:var(--brand)]/30">
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Sync
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[440px_minmax(0,1fr)]">
        <Panel className="sticky top-4 z-20 overflow-hidden border border-[color:var(--border)] bg-[color:var(--surface)]/96 shadow-lg backdrop-blur-xl">
          {viewMode === "emitent" ? (
            <React.Fragment>
              <div className="border-b border-[color:var(--border)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    Screener
                  </p>
                  <p className="text-[10px] font-semibold text-[color:var(--muted-foreground)]">
                    {visibleEmitentCount} / {totalTrackedSymbols}
                  </p>
                </div>
                <div className="relative group w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[color:var(--muted-foreground)] transition-colors group-focus-within:text-[color:var(--brand)]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search emitent..."
                    className="h-9 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] pl-9 pr-3 text-xs text-[color:var(--foreground)] outline-none transition-colors placeholder:text-[color:var(--muted-foreground)] focus:border-[color:var(--brand)] focus:bg-[color:var(--background)]"
                  />
                </div>
              </div>

              <div className="max-h-[calc(100vh-250px)] overflow-y-auto scrollbar-thin scrollbar-track-transparent scrollbar-thumb-[color:var(--border)]">
                {loading ? (
                  <div className="space-y-3 px-5 py-5">
                    {Array.from({ length: 10 }).map((_, index) => (
                      <div
                        key={index}
                        className="h-14 animate-pulse rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]"
                      />
                    ))}
                  </div>
                ) : visibleScreener.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-[color:var(--muted-foreground)]">
                    {excludeIlliquid
                      ? "Tidak ada emitent liquid yang cocok dengan filter saat ini."
                      : "Belum ada current ownership snapshot. Jalankan collector ownership dulu."}
                  </div>
                ) : (
                  <div className="divide-y divide-[color:var(--border)]">
                    {visibleScreener.map((row) => {
                      const isActive = row.symbol === detail?.symbol;

                      return (
                        <button
                          key={row.symbol}
                          type="button"
                          onClick={() => setSelectedSymbol(row.symbol)}
                          className={cn(
                            "group flex w-full flex-col gap-3 px-5 py-4 text-left transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lg",
                            isActive
                              ? "bg-[color:var(--brand)]/10 border-l-4 border-l-[color:var(--brand-strong)]"
                              : "hover:bg-[color:var(--brand)]/5 border-l-4 border-l-transparent",
                          )}
                        >
                          <div className="flex items-center gap-3 w-full min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[color:var(--border)] bg-[color:var(--surface)]">
                              {row.icon_url ? (
                                <Image src={row.icon_url} alt={row.symbol} width={36} height={36} className="h-full w-full object-cover" />
                              ) : (
                                <span className="text-[10px] font-bold text-[color:var(--muted-foreground)]">{row.symbol.slice(0, 2)}</span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-mono text-sm font-bold text-[color:var(--foreground)] truncate">{row.symbol}</p>
                                  {row.is_liquid ? <Badge className="shrink-0 border-emerald-500/20 bg-emerald-500/10 text-emerald-400 px-1 py-0 text-[9px] uppercase">LQ</Badge> : null}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <p className="font-mono text-xs font-bold text-[color:var(--foreground)]">{row.latest_change_count}</p>
                                  <span className="text-[9px] text-[color:var(--muted-foreground)] uppercase">Mv</span>
                                </div>
                              </div>
                              <div className="flex items-center justify-between mt-1 min-w-0">
                                <p className="truncate text-[10px] text-[color:var(--muted-foreground)] max-w-[120px] xl:max-w-[160px] pr-2">
                                  {row.stock_name ?? row.issuer_name}
                                </p>
                                <div className="flex items-center gap-2 text-[9px] shrink-0 font-mono text-[color:var(--muted-foreground)]">
                                  <span>T: <span className="font-semibold text-[color:var(--foreground)]">{formatPercentage(row.tracked_percentage)}</span></span>
                                  <span>Top: <span className="font-semibold text-[color:var(--foreground)]">{formatPercentage(row.top3_percentage)}</span></span>
                                  <span>H: <span className="font-semibold text-[color:var(--foreground)]">{row.holder_count}</span></span>
                                </div>
                              </div>
                            </div>
                          </div>

                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </React.Fragment>
          ) : (
            <React.Fragment>
              <div className="border-b border-[color:var(--border)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    Tracker
                  </p>
                  <p className="text-[10px] font-semibold text-[color:var(--muted-foreground)]">
                    {sortedInvestors.length} records
                  </p>
                </div>
                <div className="relative group w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[color:var(--muted-foreground)] transition-colors group-focus-within:text-[color:var(--brand)]" />
                  <input
                    type="text"
                    value={investorQuery}
                    onChange={(e) => setInvestorQuery(e.target.value)}
                    placeholder="Search investor..."
                    className="h-9 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] pl-9 pr-3 text-xs text-[color:var(--foreground)] outline-none transition-colors placeholder:text-[color:var(--muted-foreground)] focus:border-[color:var(--brand)] focus:bg-[color:var(--background)]"
                  />
                </div>
              </div>

              <div className="max-h-[calc(100vh-250px)] overflow-y-auto scrollbar-thin scrollbar-track-transparent scrollbar-thumb-[color:var(--border)]">
                {loading ? (
                  <div className="space-y-3 px-5 py-5">
                    {Array.from({ length: 10 }).map((_, index) => (
                      <div
                        key={index}
                        className="h-14 animate-pulse rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]"
                      />
                    ))}
                  </div>
                ) : sortedInvestors.length === 0 ? (
                  <div className="px-5 py-8 text-center text-sm text-[color:var(--muted-foreground)]">
                    Belum ada investor yang cocok dengan current snapshot dan history ownership.
                  </div>
                ) : (
                  <div className="divide-y divide-[color:var(--border)]">
                    {sortedInvestors.map((row) => {
                      const isActive = row.investor_name === investorDetail?.investorName;

                      return (
                        <button
                          key={row.investor_name}
                          type="button"
                          onClick={() => setSelectedInvestor(row.investor_name)}
                          className={cn(
                            "group flex w-full flex-col gap-3 px-5 py-4 text-left transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lg",
                            isActive
                              ? "bg-[color:var(--brand)]/10 border-l-4 border-l-[color:var(--brand-strong)]"
                              : "hover:bg-[color:var(--brand)]/5 border-l-4 border-l-transparent",
                          )}
                        >
                          <div className="flex items-center justify-between w-full min-w-0 gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-sm font-bold text-[color:var(--foreground)] transition-colors group-hover:text-[color:var(--brand-strong)]">
                                  {row.investor_name}
                                </p>
                                <p className="font-mono text-sm font-bold tracking-tight text-[color:var(--foreground)] shrink-0">
                                  {formatPercentage(row.total_current_percentage)}
                                </p>
                              </div>
                              <div className="flex items-center justify-between mt-1">
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] font-medium px-1 py-0 text-[8px] uppercase">
                                    {row.investor_type ?? "INV"}
                                  </Badge>
                                  {row.last_activity_date ? (
                                    <span className="text-[9px] text-[color:var(--muted-foreground)]">
                                      Active {formatSnapshotDate(row.last_activity_date)}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-2 text-[9px] shrink-0 font-mono text-[color:var(--muted-foreground)]">
                                  <span>Pos: <span className="font-semibold text-[color:var(--foreground)]">{row.current_positions_count}</span></span>
                                  <span>Maj: <span className="font-semibold text-[color:var(--foreground)]">{row.major_positions_count}</span></span>
                                  <span>Lrg: <span className="font-semibold text-[color:var(--foreground)]">{formatPercentage(row.largest_position_percentage)}</span></span>
                                </div>
                              </div>
                            </div>
                          </div>

                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </React.Fragment>
          )}
        </Panel>

        <div className="space-y-4">
          {viewMode === "emitent" ? (
            detail ? (
              <React.Fragment>
                <Panel className="overflow-hidden border border-[color:var(--border)]">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[color:var(--border)] px-5 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                        {detail.iconUrl ? (
                          <Image
                            src={detail.iconUrl}
                            alt={detail.symbol}
                            width={44}
                            height={44}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-[color:var(--muted-foreground)]">
                            {detail.symbol.slice(0, 2)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-mono text-xl font-bold tracking-tight text-[color:var(--foreground)]">
                            {detail.symbol}
                          </p>
                          <Badge className="border border-[color:var(--border)] bg-[color:var(--background)]/70 text-[color:var(--muted-foreground)] text-[10px]">
                            {formatSnapshotDate(detail.snapshotDate)}
                          </Badge>
                        </div>
                        <p className="truncate text-sm text-[color:var(--muted-foreground)]">
                          {detail.stockName ?? detail.issuerName}
                          {detail.sector ? ` · ${detail.sector}` : ""}
                          {detail.subSector ? ` · ${detail.subSector}` : ""}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-px border-b border-[color:var(--border)] bg-[color:var(--border)] lg:grid-cols-5">
                    {[
                      { label: "Tracked", value: formatPercentage(detail.summary.trackedPercentage) },
                      { label: "Top Holder", value: formatPercentage(detail.summary.topHolderPercentage) },
                      { label: "Top 3", value: formatPercentage(detail.summary.top3Percentage) },
                      { label: "Holders", value: `${detail.summary.holderCount} (${detail.summary.majorHolderCount} major)` },
                      { label: "Moves", value: `${detailLatestChangeCount} (${formatAbsolutePoints(detailLatestChangeAbs)} shift)` },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-[color:var(--surface)] px-4 py-3">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
                          {stat.label}
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[color:var(--foreground)]">
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-6 px-5 py-3 text-xs">
                    <div className="flex items-center gap-2">
                      <Globe2 className="h-3.5 w-3.5 text-[color:var(--brand-strong)]" />
                      <span className="text-[color:var(--muted-foreground)]">Mix:</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-blue-400" />
                      <span className="text-[color:var(--muted-foreground)]">Foreign {formatPercentage(detail.summary.foreignPercentage)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      <span className="text-[color:var(--muted-foreground)]">Domestic {formatPercentage(detail.summary.domesticPercentage)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-slate-400" />
                      <span className="text-[color:var(--muted-foreground)]">Unknown {formatPercentage(detail.summary.unknownPercentage)}</span>
                    </div>
                  </div>
                </Panel>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 border-b border-[color:var(--border)] py-4">
                  <Panel className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-3">
                      <div className="flex items-center gap-2">
                        <BadgePercent className="h-3.5 w-3.5 text-[color:var(--brand-strong)]" />
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                          Current Ownership Structure
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] text-[10px]">
                          {holderChartData.length} holders
                        </Badge>
                        <input
                          value={holderFilter}
                          onChange={(event) => setHolderFilter(event.target.value)}
                          placeholder="Filter holder..."
                          className="h-8 w-[180px] rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 text-xs text-[color:var(--foreground)] outline-none transition-colors placeholder:text-[color:var(--muted-foreground)] focus:border-[color:var(--brand)]"
                        />
                      </div>
                    </div>
                    <div className="max-h-[680px] overflow-y-auto px-3 py-3">
                      {holderChartData.length === 0 ? (
                        <div className="flex h-[280px] items-center justify-center text-center text-sm text-[color:var(--muted-foreground)]">
                          Tidak ada holder yang cocok dengan scope dan filter saat ini.
                        </div>
                      ) : (
                        <div style={{ height: `${Math.max(360, holderChartData.length * 34)}px` }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={holderChartData}
                              layout="vertical"
                              margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
                            >
                              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                              <XAxis
                                type="number"
                                tickFormatter={(value) => `${Number(value).toFixed(0)}%`}
                                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                type="category"
                                dataKey="investorName"
                                width={190}
                                tickFormatter={compactInvestorName}
                                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                                contentStyle={{
                                  background: "var(--surface)",
                                  border: "1px solid var(--border)",
                                  borderRadius: "12px",
                                  color: "var(--foreground)",
                                  fontSize: 12,
                                }}
                                formatter={(value, _name, payload) => [
                                  formatPercentage(coerceTooltipNumber(value)),
                                  (payload?.payload as { investorName?: string } | undefined)?.investorName ?? "Ownership",
                                ]}
                                labelFormatter={(_label, payload) => {
                                  const row = payload?.[0]?.payload as
                                    | { totalHoldingShares?: string; localForeignCode?: "D" | "F" | "U" }
                                    | undefined;
                                  return row
                                    ? `${formatScopeLabel(row.localForeignCode ?? "U")} · ${formatShares(row.totalHoldingShares ?? "0")}`
                                    : "";
                                }}
                              />
                              <Bar dataKey="percentage" radius={[0, 8, 8, 0]}>
                                {holderChartData.map((entry) => (
                                  <Cell
                                    key={entry.investorName}
                                    fill={
                                      entry.localForeignCode === "F"
                                        ? "#82aaff"
                                        : entry.localForeignCode === "D"
                                          ? "#22c55e"
                                          : "#94a3b8"
                                    }
                                  />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </Panel>
                  <Panel className="overflow-hidden">
                    <div className="flex items-center justify-between border-b border-[color:var(--border)] px-5 py-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                        Relation Map — {detail.symbol}
                      </p>
                    </div>
                    <div className="px-3 py-3">
                      <OwnershipRelationshipGraph
                        symbol={detail.symbol}
                        onSelectInvestor={(investorName) => {
                          setSelectedInvestor(investorName);
                          setViewMode("investor");
                        }}
                        onSelectSymbol={(nextSymbol) => {
                          setSelectedSymbol(nextSymbol);
                          setViewMode("emitent");
                        }}
                      />
                    </div>
                  </Panel>
                </div>

                <Panel className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                      Latest Ownership Change History — {detail.symbol}
                    </p>
                    <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] text-[10px]">
                      {holderChangeRows.length} changed holders
                    </Badge>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1.4fr)_0.8fr_1fr_0.7fr_0.8fr] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-5 py-2.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)] sticky top-0 z-10 backdrop-blur-md">
                    <div>Holder</div>
                    <div>Action</div>
                    <div>Ownership</div>
                    <div className="text-right">Delta</div>
                    <div className="text-right">Shares</div>
                  </div>

                  <div className="max-h-[720px] overflow-y-auto">
                    {holderChangeRows.length === 0 ? (
                      <div className="px-6 py-8 text-center text-sm text-[color:var(--muted-foreground)]">
                        Belum ada ownership change yang cocok dengan scope dan filter saat ini.
                      </div>
                    ) : (
                      <div className="divide-y divide-[color:var(--border)]">
                        {holderChangeRows.map((holder) => (
                          <div
                            key={`${holder.stock_symbol}-${holder.investor_name}`}
                            className="grid grid-cols-[minmax(0,1.4fr)_0.8fr_1fr_0.7fr_0.8fr] items-center gap-3 px-5 py-3 text-xs transition-colors hover:bg-[color:var(--surface-subtle)]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedInvestor(holder.investor_name);
                                    setViewMode("investor");
                                  }}
                                  className="truncate text-left text-sm font-semibold text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand-strong)]"
                                >
                                  {holder.investor_name}
                                </button>
                                <Badge className={cn("shrink-0 px-1.5 py-0 text-[9px] normal-case", scopeBadgeClass(holder.local_foreign_code))}>
                                  {formatScopeLabel(holder.local_foreign_code)}
                                </Badge>
                              </div>
                              <p className="truncate text-[10px] text-[color:var(--muted-foreground)]">
                                {holder.previous_snapshot_date ? formatSnapshotDate(holder.previous_snapshot_date) : "Previous snapshot"} → {formatSnapshotDate(holder.snapshot_date)}
                              </p>
                            </div>

                            <div>
                              <Badge className={cn("normal-case tracking-normal text-[10px]", changeBadgeClass(holder.latest_change_type))}>
                                {changeLabel(holder.latest_change_type)}
                              </Badge>
                            </div>

                            <div className="font-mono text-[color:var(--foreground)]">
                              {formatPercentage(holder.previous_percentage ?? 0)} → {formatPercentage(holder.new_percentage ?? holder.percentage)}
                            </div>

                            <div className={cn("text-right font-mono font-semibold", changeDeltaClass(holder.latest_change_type))}>
                              {formatChangePoints(holder.change_percentage)}
                            </div>

                            <div className="text-right font-mono text-[color:var(--foreground)]">
                              {formatShares(holder.total_holding_shares)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Panel>
              </React.Fragment>
            ) : (
              <Panel className="p-8">
                <div className="flex min-h-[420px] items-center justify-center text-center">
                  <div className="max-w-md space-y-3">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                      <Building2 className="h-6 w-6 text-[color:var(--brand-strong)]" />
                    </div>
                    <p className="text-lg font-semibold text-[color:var(--foreground)]">
                      Ownership detail belum tersedia
                    </p>
                    <p className="text-sm text-[color:var(--muted-foreground)]">
                      Upload snapshot ownership dulu di collector, lalu halaman ini akan otomatis menampilkan screener, chart, dan perubahan holder terkini.
                    </p>
                  </div>
                </div>
              </Panel>
            )
          ) : investorDetail ? (
            <React.Fragment>
              <Panel className="overflow-hidden border border-[color:var(--border)]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[color:var(--border)] px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xl font-bold tracking-tight text-[color:var(--foreground)]">
                        {investorDetail.investorName}
                      </p>
                      <Badge className="border border-[color:var(--border)] bg-[color:var(--background)]/70 text-[color:var(--muted-foreground)] text-[10px]">
                        {formatSnapshotDate(investorDetail.snapshotDate)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
                      {investorDetail.summary.lastActivityDate
                        ? `Last activity ${formatSnapshotDate(investorDetail.summary.lastActivityDate)}`
                        : "No ownership changes recorded yet"}
                      {` · ${investorDetail.summary.positionsCount} positions`}
                      {` · ${investorDetail.summary.foreignPositionsCount} foreign`}
                      {` · ${investorDetail.summary.domesticPositionsCount} domestic`}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-px border-b border-[color:var(--border)] bg-[color:var(--border)] lg:grid-cols-4">
                  {[
                    { label: "Current", value: formatPercentage(investorDetail.summary.totalCurrentPercentage) },
                    { label: "Largest", value: formatPercentage(investorDetail.summary.largestPositionPercentage) },
                    { label: "Accumulating", value: `${investorDetail.summary.addedCount + investorDetail.summary.increaseCount} (${investorDetail.summary.addedCount} add · ${investorDetail.summary.increaseCount} inc)` },
                    { label: "Reducing", value: `${investorDetail.summary.decreaseCount + investorDetail.summary.removedCount} (${investorDetail.summary.decreaseCount} dec · ${investorDetail.summary.removedCount} rem)` },
                  ].map((stat) => (
                    <div key={stat.label} className="bg-[color:var(--surface)] px-4 py-3">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
                        {stat.label}
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-[color:var(--foreground)]">
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </div>
              </Panel>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <Panel className="overflow-hidden">
                    <div className="flex items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-3">
                      <div className="flex items-center gap-2">
                        <BadgePercent className="h-3.5 w-3.5 text-[color:var(--brand-strong)]" />
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                          Current Portfolio Structure
                        </p>
                      </div>
                      <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] text-[10px]">
                        {investorChartData.length} positions
                      </Badge>
                    </div>
                    <div className="max-h-[680px] overflow-y-auto px-3 py-3">
                      {investorChartData.length === 0 ? (
                        <div className="flex h-[280px] items-center justify-center text-center text-sm text-[color:var(--muted-foreground)]">
                          Investor ini belum punya posisi aktif di snapshot terbaru.
                        </div>
                      ) : (
                        <div style={{ height: `${Math.max(360, investorChartData.length * 34)}px` }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={investorChartData}
                              layout="vertical"
                              margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
                            >
                              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                              <XAxis
                                type="number"
                                tickFormatter={(value) => `${Number(value).toFixed(0)}%`}
                                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                type="category"
                                dataKey="symbol"
                                width={90}
                                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                                contentStyle={{
                                  background: "var(--surface)",
                                  border: "1px solid var(--border)",
                                  borderRadius: "12px",
                                  color: "var(--foreground)",
                                  fontSize: 12,
                                }}
                                formatter={(value, _name, payload) => [
                                  formatPercentage(coerceTooltipNumber(value)),
                                  (payload?.payload as { symbol?: string } | undefined)?.symbol ?? "Position",
                                ]}
                                labelFormatter={(_label, payload) => {
                                  const row = payload?.[0]?.payload as
                                    | { stockName?: string; totalHoldingShares?: string; localForeignCode?: "D" | "F" | "U" | null }
                                    | undefined;
                                  return row
                                    ? `${row.stockName ?? ""} · ${formatScopeLabel(row.localForeignCode ?? "U")} · ${formatShares(row.totalHoldingShares ?? "0")}`
                                    : "";
                                }}
                              />
                              <Bar dataKey="percentage" radius={[0, 8, 8, 0]}>
                                {investorChartData.map((entry) => (
                                  <Cell
                                    key={entry.symbol}
                                    fill={
                                      entry.changeType === "added" || entry.changeType === "increase"
                                        ? "#22c55e"
                                        : entry.changeType === "decrease"
                                          ? "#f59e0b"
                                          : entry.changeType === "removed"
                                            ? "#fb7185"
                                            : "#82aaff"
                                    }
                                  />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </Panel>
                  <Panel className="overflow-hidden">
                    <div className="flex items-center justify-between border-b border-[color:var(--border)] px-5 py-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                        Relation Map — {investorDetail.investorName}
                      </p>
                    </div>
                    <div className="px-3 py-3">
                      <OwnershipRelationshipGraph
                        investor={investorDetail.investorName}
                        onSelectInvestor={(investorName) => {
                          setSelectedInvestor(investorName);
                          setViewMode("investor");
                        }}
                        onSelectSymbol={(nextSymbol) => {
                          setSelectedSymbol(nextSymbol);
                          setViewMode("emitent");
                        }}
                      />
                    </div>
                  </Panel>
                </div>

              <Panel className="overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                    Ownership Timeline
                  </p>
                </div>

                <div className="grid grid-cols-[0.9fr_0.8fr_0.85fr_1.15fr_0.85fr_1fr] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-5 py-2.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
                  <div>Date</div>
                  <div>Symbol</div>
                  <div>Action</div>
                  <div>Ownership</div>
                  <div className="text-right">Delta</div>
                  <div className="text-right">Shares</div>
                </div>

                <div className="max-h-[720px] overflow-y-auto">
                  {investorDetail.timeline.length === 0 ? (
                    <div className="px-5 py-8 text-center text-sm text-[color:var(--muted-foreground)]">
                      Belum ada history perubahan untuk investor ini.
                    </div>
                  ) : (
                    <div className="divide-y divide-[color:var(--border)]">
                      {investorDetail.timeline.map((row) => (
                        <div
                          key={`${row.snapshot_date}-${row.stock_symbol}-${row.change_type}`}
                          className="grid grid-cols-[0.9fr_0.8fr_0.85fr_1.15fr_0.85fr_1fr] items-center gap-3 px-5 py-2.5 text-xs transition-colors hover:bg-[color:var(--surface-subtle)]"
                        >
                          <div className="font-mono text-[color:var(--foreground)]">
                            {formatSnapshotDate(row.snapshot_date)}
                          </div>

                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSymbol(row.stock_symbol);
                                setViewMode("emitent");
                              }}
                              className="font-mono font-semibold text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand-strong)]"
                            >
                              {row.stock_symbol}
                            </button>
                          </div>

                          <div>
                            <Badge className={cn("normal-case tracking-normal text-[10px]", changeBadgeClass(row.change_type))}>
                              {changeLabel(row.change_type)}
                            </Badge>
                          </div>

                          <div className="font-mono text-[color:var(--foreground)]">
                            {formatPercentage(row.previous_percentage)} → {formatPercentage(row.new_percentage)}
                          </div>

                          <div className={cn("text-right font-mono font-semibold", changeDeltaClass(row.change_type))}>
                            {formatChangePoints(row.change_percentage)}
                          </div>

                          <div className="text-right font-mono text-[color:var(--foreground)]">
                            {formatShares(row.change_total_holding_shares)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Panel>
            </React.Fragment>
          ) : (
            <Panel className="p-8">
              <div className="flex min-h-[420px] items-center justify-center text-center">
                <div className="max-w-md space-y-3">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                    <History className="h-6 w-6 text-[color:var(--brand-strong)]" />
                  </div>
                  <p className="text-lg font-semibold text-[color:var(--foreground)]">
                    Investor detail belum tersedia
                  </p>
                  <p className="text-sm text-[color:var(--muted-foreground)]">
                    Pilih investor dari panel kiri, lalu current portfolio dan timeline ownership akan tampil di sini.
                  </p>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
