"use client";

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { StockAvatar } from "@/components/ui/stock-avatar";
import { appRoutes } from "@/config/routes";
import { StockBrokerStudyPanel } from "@/features/stock-detail/components/stock-broker-study-panel";
import { StockTechnicalChart } from "@/features/stock-detail/components/stock-technical-chart";
import {
  formatCompactNumber,
  formatDateLabel,
  formatPrice,
  formatSignedPercentage,
  getScoreTone,
  getTechnicalStatusBadgeClass,
  getTechnicalStatusDotClass,
  getValueTone,
} from "@/features/stock-detail/formatters";
import { analyzeTechnicalSnapshot } from "@/features/stock-detail/technical-analysis";
import { buildTechnicalScreenerRow } from "@/features/stock-detail/technical-screener";
import type {
  StockDetailFundamentalScoreCard,
  StockDetailSnapshot,
} from "@/features/stock-detail/types";
import { cn } from "@/lib/cn";

type StockDetailWorkspaceProps = {
  initialData: StockDetailSnapshot;
};

function formatMetric(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return value.toFixed(digits);
}

function formatSignedCompactNumber(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${formatCompactNumber(value)}`;
}

function getTrendClass(trend: "Bullish" | "Bearish" | "Neutral") {
  if (trend === "Bullish") {
    return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200";
  }

  if (trend === "Bearish") {
    return "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
  }

  return "bg-slate-100 text-slate-600 ring-1 ring-slate-200";
}

function describeVolumeSpike(volumeSpike: number | null | undefined) {
  if (volumeSpike === null || volumeSpike === undefined || Number.isNaN(volumeSpike)) {
    return "No volume confirmation";
  }

  if (volumeSpike >= 2) {
    return `${volumeSpike.toFixed(1)}x above 20d avg`;
  }

  if (volumeSpike >= 1.2) {
    return `${volumeSpike.toFixed(1)}x avg — healthy`;
  }

  return `${volumeSpike.toFixed(1)}x avg — weak`;
}

function describeForeignFlow(netForeign: number | null | undefined) {
  if (netForeign === null || netForeign === undefined || Number.isNaN(netForeign)) {
    return "No flow data";
  }

  if (netForeign > 1_000_000_000) {
    return `Accumulation ${formatSignedCompactNumber(netForeign)}`;
  }

  if (netForeign < -1_000_000_000) {
    return `Distribution ${formatSignedCompactNumber(netForeign)}`;
  }

  return `Mixed ${formatSignedCompactNumber(netForeign)}`;
}

function buildStructureRead(params: {
  latestPrice: number | null;
  ema20: number | null | undefined;
  ema50: number | null | undefined;
  ema200: number | null | undefined;
}) {
  const { latestPrice, ema20, ema50, ema200 } = params;

  if (
    latestPrice !== null &&
    ema20 !== null &&
    ema20 !== undefined &&
    ema50 !== null &&
    ema50 !== undefined &&
    ema200 !== null &&
    ema200 !== undefined &&
    latestPrice > ema20 &&
    ema20 > ema50 &&
    ema50 > ema200
  ) {
    return {
      value: "EMA stack bullish",
      detail: "Price > EMA20 > EMA50 > EMA200",
      tone: "text-emerald-600",
    };
  }

  if (
    latestPrice !== null &&
    ema20 !== null &&
    ema20 !== undefined &&
    ema50 !== null &&
    ema50 !== undefined &&
    latestPrice > ema20 &&
    latestPrice > ema50
  ) {
    return {
      value: "Trend menengah sehat",
      detail: "Above EMA20 & EMA50, stack incomplete",
      tone: "text-sky-700",
    };
  }

  if (latestPrice !== null && ema20 !== null && ema20 !== undefined && latestPrice < ema20) {
    return {
      value: "Below EMA20",
      detail: "Lost short-term momentum",
      tone: "text-rose-600",
    };
  }

  return {
    value: "Mixed structure",
    detail: "EMA data incomplete or no clear bias",
    tone: "text-[color:var(--foreground)]",
  };
}

function buildEntryRead(params: {
  distanceToSupportPct: number | null | undefined;
  distanceToResistancePct: number | null | undefined;
}) {
  const { distanceToSupportPct, distanceToResistancePct } = params;

  if (distanceToSupportPct === null || distanceToSupportPct === undefined) {
    return {
      value: "No support map",
      detail: "Manual confirmation needed",
      tone: "text-[color:var(--foreground)]",
    };
  }

  if (distanceToSupportPct <= 2.5) {
    return {
      value: "Near support",
      detail: `${distanceToSupportPct.toFixed(1)}% above support`,
      tone: "text-emerald-600",
    };
  }

  if (distanceToSupportPct <= 5) {
    return {
      value: "Moderately close",
      detail: `${distanceToSupportPct.toFixed(1)}% above • ${formatMetric(distanceToResistancePct)}% to R`,
      tone: "text-sky-700",
    };
  }

  return {
    value: "Extended from support",
    detail: `${distanceToSupportPct.toFixed(1)}% above — entry less efficient`,
    tone: "text-amber-600",
  };
}

function buildMomentumRead(params: {
  rsi: number | null | undefined;
  macdHist: number | null | undefined;
  volumeSpike: number | null | undefined;
}) {
  const { rsi, macdHist, volumeSpike } = params;

  if (
    rsi !== null &&
    rsi !== undefined &&
    macdHist !== null &&
    macdHist !== undefined &&
    rsi >= 50 &&
    rsi <= 68 &&
    macdHist >= 0
  ) {
    return {
      value: "Healthy momentum",
      detail: `RSI ${rsi.toFixed(1)} • MACD ${macdHist.toFixed(2)}`,
      tone: "text-emerald-600",
    };
  }

  if (rsi !== null && rsi !== undefined && rsi > 70) {
    return {
      value: "Hot momentum",
      detail: `RSI ${rsi.toFixed(1)} — pullback risk`,
      tone: "text-amber-600",
    };
  }

  if (rsi !== null && rsi !== undefined && rsi < 40) {
    return {
      value: "Pullback phase",
      detail: `RSI ${rsi.toFixed(1)} — seek re-acceleration`,
      tone: "text-rose-600",
    };
  }

  return {
    value: "Mixed momentum",
    detail: `RSI ${formatMetric(rsi)} • MACD ${formatMetric(macdHist, 2)} • ${describeVolumeSpike(volumeSpike)}`,
    tone: "text-[color:var(--foreground)]",
  };
}

function buildFlowRead(netForeign: number | null | undefined) {
  if (netForeign === null || netForeign === undefined || Number.isNaN(netForeign)) {
    return {
      value: "No flow data",
      detail: "Foreign flow unavailable",
      tone: "text-[color:var(--foreground)]",
    };
  }

  if (netForeign > 1_000_000_000) {
    return {
      value: "Foreign accumulation",
      detail: `${formatSignedCompactNumber(netForeign)} bullish bias`,
      tone: "text-emerald-600",
    };
  }

  if (netForeign < -1_000_000_000) {
    return {
      value: "Foreign distribution",
      detail: `${formatSignedCompactNumber(netForeign)} headwind`,
      tone: "text-rose-600",
    };
  }

  return {
    value: "Mixed flow",
    detail: `${formatSignedCompactNumber(netForeign)} — structure is primary`,
    tone: "text-[color:var(--foreground)]",
  };
}

function CompactReadCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone?: string;
}) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2.5">
      <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
        {label}
      </p>
      <p className={cn("mt-1 text-sm font-bold leading-tight", tone)}>
        {value}
      </p>
      <p className="mt-0.5 text-[11px] leading-4 text-[color:var(--muted-foreground)]">
        {detail}
      </p>
    </div>
  );
}

function CompactLevelCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone?: string;
}) {
  return (
    <div className="flex h-full items-center gap-3 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[color:var(--muted-foreground)]">
          {label}
        </p>
        <p className="truncate text-[11px] leading-4 text-[color:var(--muted-foreground)]">
          {detail}
        </p>
      </div>
      <p className={cn("shrink-0 font-mono text-sm font-bold", tone)}>
        {value}
      </p>
    </div>
  );
}

function FundamentalScoreBlock({ card }: { card: StockDetailFundamentalScoreCard }) {
  const tone = getScoreTone(card.color);

  return (
    <div className="flex h-full flex-col rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[color:var(--muted-foreground)]">
          {card.label}
        </p>
        <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em]", tone.badge)}>
          {card.color}
        </span>
      </div>
      <p className={cn("mt-1 text-lg font-bold leading-none", tone.score)}>
        {card.score.toFixed(0)}
      </p>
      <div className="mt-2 grid gap-0.5 text-[11px]">
        {card.metrics.map((metric) => (
          <div key={`${card.label}-${metric.label}`} className="flex items-center justify-between gap-2">
            <span className="text-[color:var(--muted-foreground)]">{metric.label}</span>
            <span className="font-mono font-semibold text-[color:var(--foreground)]">{metric.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StockDetailWorkspace({ initialData }: StockDetailWorkspaceProps) {
  const [selectedBroker, setSelectedBroker] = React.useState<string | null>(null);
  const [showForeignOverlay, setShowForeignOverlay] = React.useState(false);
  const [brokerScope, setBrokerScope] = React.useState<"all" | "foreign">("all");
  const [loadingBrokerCode, setLoadingBrokerCode] = React.useState<string | null>(null);
  const [isBrokerSelectionPending, startBrokerSelectionTransition] = React.useTransition();

  const activeBrokerHistory = React.useMemo(
    () => (brokerScope === "foreign" ? initialData.foreignBrokerHistory : initialData.brokerHistory),
    [brokerScope, initialData.brokerHistory, initialData.foreignBrokerHistory],
  );

  const technicalSnapshot = React.useMemo(
    () => analyzeTechnicalSnapshot(initialData.ohlc),
    [initialData.ohlc],
  );

  const technicalRow = React.useMemo(
    () =>
      buildTechnicalScreenerRow({
        symbol: initialData.stock.symbol,
        stockName: initialData.stock.name,
        iconUrl: initialData.stock.iconUrl,
        sector: initialData.stock.sector,
        subSector: initialData.stock.subSector,
        listingBoard: initialData.stock.listingBoard,
        ohlc: initialData.ohlc,
      }),
    [
      initialData.ohlc,
      initialData.stock.iconUrl,
      initialData.stock.listingBoard,
      initialData.stock.name,
      initialData.stock.sector,
      initialData.stock.subSector,
      initialData.stock.symbol,
    ],
  );

  const status = technicalRow?.status ?? technicalSnapshot?.status ?? "Neutral";
  const trend = technicalRow?.trend ?? technicalSnapshot?.trend ?? "Neutral";
  const score = technicalRow?.score ?? technicalSnapshot?.score ?? 0;

  const latestPrice = initialData.overview.latestPrice ?? technicalRow?.latestPrice ?? null;
  const dayChangePercentage =
    initialData.overview.dayChangePercentage ?? technicalRow?.changePct ?? null;
  const netForeign =
    initialData.overview.netForeign ??
    technicalRow?.netForeign ??
    technicalSnapshot?.netForeign ??
    null;
  const support = technicalRow?.support ?? null;
  const resistance = technicalRow?.resistance ?? null;
  const distanceToSupportPct = technicalRow?.distanceToSupportPct ?? null;
  const distanceToResistancePct = technicalRow?.distanceToResistancePct ?? null;
  const latestDate = initialData.coverage.latestOhlcDate ?? technicalRow?.latestDate ?? null;
  const structureRead = React.useMemo(
    () =>
      buildStructureRead({
        latestPrice,
        ema20: technicalRow?.ema20,
        ema50: technicalRow?.ema50,
        ema200: technicalRow?.ema200,
      }),
    [latestPrice, technicalRow?.ema20, technicalRow?.ema50, technicalRow?.ema200],
  );
  const entryRead = React.useMemo(
    () =>
      buildEntryRead({
        distanceToSupportPct,
        distanceToResistancePct,
      }),
    [distanceToResistancePct, distanceToSupportPct],
  );
  const momentumRead = React.useMemo(
    () =>
      buildMomentumRead({
        rsi: technicalRow?.rsi ?? technicalSnapshot?.rsi ?? null,
        macdHist: technicalRow?.macdHist ?? technicalSnapshot?.macdHist ?? null,
        volumeSpike: technicalRow?.volumeSpike ?? technicalSnapshot?.volumeSpike ?? null,
      }),
    [
      technicalRow?.macdHist,
      technicalRow?.rsi,
      technicalRow?.volumeSpike,
      technicalSnapshot?.macdHist,
      technicalSnapshot?.rsi,
      technicalSnapshot?.volumeSpike,
    ],
  );
  const flowRead = React.useMemo(() => buildFlowRead(netForeign), [netForeign]);


  const scoreCards = initialData.fundamental?.scores
    ? [
        initialData.fundamental.scores.undervalued,
        initialData.fundamental.scores.growth,
        initialData.fundamental.scores.profitability,
        initialData.fundamental.scores.valuation,
        initialData.fundamental.scores.solvency,
        initialData.fundamental.scores.efficiency,
      ]
    : [];

  const dayChangeChipClass =
    dayChangePercentage === null || dayChangePercentage === undefined || Number.isNaN(dayChangePercentage)
      ? "bg-slate-100 text-slate-500"
      : dayChangePercentage > 0
        ? "bg-emerald-500/10 text-emerald-600"
        : dayChangePercentage < 0
          ? "bg-rose-500/10 text-rose-600"
          : "bg-slate-100 text-slate-500";

  React.useEffect(() => {
    if (!loadingBrokerCode) {
      return;
    }

    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setLoadingBrokerCode(null);
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame) {
        cancelAnimationFrame(secondFrame);
      }
    };
  }, [loadingBrokerCode, selectedBroker, brokerScope]);

  return (
    <div className="space-y-3">
      {/* ─── Header: single ultra-dense row ─── */}
      <Panel className="overflow-hidden px-3 py-2.5 md:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            href={appRoutes.stockAnalysisBase}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] transition hover:bg-[color:var(--surface-subtle)] hover:text-[color:var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
          <StockAvatar
            symbol={initialData.stock.symbol}
            iconUrl={initialData.stock.iconUrl}
            className="h-8 w-8"
            fallbackClassName="text-[10px] tracking-[0.16em]"
            size={32}
          />
          <div className="min-w-0 flex items-baseline gap-1.5">
            <h1 className="font-mono text-base font-bold tracking-tight text-[color:var(--foreground)]">
              {initialData.stock.symbol}
            </h1>
            <p className="hidden truncate text-[11px] text-[color:var(--muted-foreground)] md:inline">
              {initialData.stock.name ?? "—"}
            </p>
          </div>
          <span className="text-[10px] text-[color:var(--muted-foreground)]">
            {initialData.stock.sector}{initialData.stock.subSector ? ` · ${initialData.stock.subSector}` : ""}
          </span>
          <div className="mx-1 h-4 w-px bg-[color:var(--border)]" />
          <span className="font-mono text-sm font-bold text-[color:var(--foreground)]">
            {formatPrice(latestPrice)}
          </span>
          <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", dayChangeChipClass)}>
            {formatSignedPercentage(dayChangePercentage, 2)}
          </span>
          <div className="mx-1 h-4 w-px bg-[color:var(--border)]" />
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              getTechnicalStatusBadgeClass(status),
            )}
          >
            <span className={cn("h-1 w-1 rounded-full", getTechnicalStatusDotClass(status))} />
            {status}
          </span>
          <Badge className={cn("px-1.5 py-0.5 text-[10px]", getTrendClass(trend))}>
            {trend}
          </Badge>
          <div className="mx-1 h-4 w-px bg-[color:var(--border)]" />
          <div className="flex items-center gap-3 text-[10px]">
            <span className="text-[color:var(--muted-foreground)]">S <span className="font-mono font-semibold text-emerald-600">{formatPrice(support)}</span></span>
            <span className="text-[color:var(--muted-foreground)]">R <span className="font-mono font-semibold text-rose-600">{formatPrice(resistance)}</span></span>
            <span className="text-[color:var(--muted-foreground)]">Flow <span className={cn("font-mono font-semibold", getValueTone(netForeign))}>{formatSignedCompactNumber(netForeign)}</span></span>
          </div>
          {latestDate ? (
            <>
              <div className="mx-1 h-4 w-px bg-[color:var(--border)]" />
              <span className="text-[10px] text-[color:var(--muted-foreground)]">{formatDateLabel(latestDate)}</span>
            </>
          ) : null}
          <div className="ml-auto">
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ring-2",
                score >= 12
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                  : score >= 6
                    ? "bg-emerald-50/60 text-emerald-600 ring-emerald-100"
                    : score >= 0
                      ? "bg-slate-50 text-slate-600 ring-slate-200"
                      : "bg-rose-50 text-rose-600 ring-rose-200"
              )}
            >
              {score > 0 ? score : "—"}
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid min-w-0 items-stretch gap-2 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-[720px] min-w-0 md:h-[820px] xl:h-[900px]">
          <StockTechnicalChart
            data={initialData.ohlc}
            brokers={activeBrokerHistory}
            selectedBroker={selectedBroker}
            showForeignOverlay={showForeignOverlay}
            onForeignOverlayChange={(next) => {
              setShowForeignOverlay(next);
              if (next) setSelectedBroker(null);
            }}
          />
        </div>

        <aside className="grid min-w-0 gap-2 xl:h-[900px] xl:min-h-0 xl:grid-rows-[minmax(0,1fr)_auto]">
          <div className="h-[620px] min-h-0 xl:h-auto">
            <StockBrokerStudyPanel
              brokers={activeBrokerHistory}
              brokerScope={brokerScope}
              onBrokerScopeChange={setBrokerScope}
              selectedBroker={selectedBroker}
              loadingBrokerCode={loadingBrokerCode}
              isBrokerSelectionPending={isBrokerSelectionPending}
              onSelectBroker={(brokerCode) => {
                setLoadingBrokerCode(brokerCode);
                startBrokerSelectionTransition(() => {
                  setSelectedBroker(brokerCode);
                  if (brokerCode) setShowForeignOverlay(false);
                });
              }}
            />
          </div>

          <Panel className="overflow-hidden p-3">
            <div className="flex items-center justify-between gap-2 border-b border-[color:var(--border)] pb-2">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Decision deck</p>
                <p className="mt-0.5 text-xs font-bold">Signal, trend & levels</p>
              </div>
              <span className="font-mono text-[10px] font-semibold text-[color:var(--muted-foreground)]">{score}/18</span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <CompactReadCard label="Structure" value={structureRead.value} detail={structureRead.detail} tone={structureRead.tone} />
              <CompactReadCard label="Momentum" value={momentumRead.value} detail={momentumRead.detail} tone={momentumRead.tone} />
              <CompactReadCard label="Entry" value={entryRead.value} detail={entryRead.detail} tone={entryRead.tone} />
              <CompactReadCard label="Flow" value={flowRead.value} detail={flowRead.detail} tone={flowRead.tone} />
            </div>

            <div className="my-2 border-t border-[color:var(--border)]" />
            <div className="grid grid-cols-2 gap-1.5">
              <CompactLevelCard
                label="Support"
                value={support !== null ? formatPrice(support) : "-"}
                detail={distanceToSupportPct !== null && distanceToSupportPct !== undefined ? `${distanceToSupportPct.toFixed(1)}% below` : "Dynamic"}
                tone="text-emerald-600"
              />
              <CompactLevelCard
                label="Resistance"
                value={resistance !== null ? formatPrice(resistance) : "-"}
                detail={distanceToResistancePct !== null && distanceToResistancePct !== undefined ? `${distanceToResistancePct.toFixed(1)}% above` : "Dynamic"}
                tone="text-rose-600"
              />
              <CompactLevelCard label="EMA20" value={formatPrice(technicalRow?.ema20 ?? null)} detail="Quick reaction" />
              <CompactLevelCard label="EMA50" value={formatPrice(technicalRow?.ema50 ?? null)} detail="Mid-term filter" />
              <div className="col-span-2">
                <CompactLevelCard label="EMA200" value={formatPrice(technicalRow?.ema200 ?? null)} detail="Major trend regime" />
              </div>
            </div>
          </Panel>
        </aside>
      </div>

      <Panel className="p-3 md:p-4">
        <div className="grid gap-3">
          <section className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Market context</p>
                <p className="mt-0.5 text-xs font-bold">Tape and participation snapshot</p>
              </div>
              <span className="font-mono text-[9px] text-[color:var(--muted-foreground)]">{latestDate ? formatDateLabel(latestDate) : "—"}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 lg:grid-cols-4">
              <CompactReadCard label="Last Price" value={formatPrice(latestPrice)} detail={formatSignedPercentage(dayChangePercentage, 2)} tone={getValueTone(dayChangePercentage)} />
              <CompactReadCard label="Volume" value={formatCompactNumber(initialData.overview.volume)} detail={describeVolumeSpike(technicalRow?.volumeSpike ?? technicalSnapshot?.volumeSpike ?? null)} />
              <CompactReadCard label="Net Foreign" value={formatSignedCompactNumber(netForeign)} detail={describeForeignFlow(netForeign)} tone={getValueTone(netForeign)} />
              <CompactReadCard
                label="Trade Flow"
                value={initialData.latestTradeFlow ? `${initialData.latestTradeFlow.direction} ${formatCompactNumber(Number(initialData.latestTradeFlow.totalNetValue))}` : "No data"}
                detail={initialData.latestTradeFlow ? `${formatDateLabel(initialData.latestTradeFlow.date)} · Big ${initialData.latestTradeFlow.bigplayerSharePct.toFixed(1)}%` : "Unavailable"}
                tone={initialData.latestTradeFlow ? getValueTone(initialData.latestTradeFlow.totalNetValue) : undefined}
              />
            </div>
          </section>

          <section className="min-w-0 border-t border-[color:var(--border)] pt-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Fundamental backdrop</p>
                <p className="mt-0.5 text-xs font-bold">Quality and valuation context</p>
              </div>
              {initialData.fundamental?.marketCap ? <Badge variant="shell" className="bg-[color:var(--surface-subtle)] px-2 py-0.5 text-[9px] text-[color:var(--muted-foreground)] ring-[color:var(--border)]">{initialData.fundamental.marketCap}</Badge> : null}
            </div>

            {initialData.fundamental ? (
              <>
                <div className="mt-2 grid grid-cols-2 gap-1.5 lg:grid-cols-4">
                  <CompactReadCard label="Market Cap" value={initialData.fundamental.marketCap ?? "-"} detail="Equity value" />
                  <CompactReadCard label="Enterprise Value" value={initialData.fundamental.enterpriseValue ?? "-"} detail="Operating value" />
                  <CompactReadCard label="Free Float" value={initialData.fundamental.freeFloat ?? "-"} detail="Tradable shares" />
                  <CompactReadCard label="Outstanding" value={initialData.fundamental.currentShareOutstanding ?? "-"} detail="Issued shares" />
                </div>
                {scoreCards.length > 0 ? <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">{scoreCards.map((card) => <FundamentalScoreBlock key={card.label} card={card} />)}</div> : null}
              </>
            ) : (
              <div className="mt-2 rounded-xl border border-dashed border-[color:var(--border)] px-3 py-4 text-xs text-[color:var(--muted-foreground)]">No fundamental snapshot for this symbol.</div>
            )}
          </section>
        </div>
      </Panel>
    </div>
  );
}
