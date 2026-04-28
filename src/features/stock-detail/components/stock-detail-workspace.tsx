"use client";

import * as React from "react";
import {
  ArrowLeft,
  Factory,
  Landmark,
  Sigma,
  Waves,
} from "lucide-react";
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
    return "Volume belum memberi konfirmasi kuat di atas rata-rata 20 hari.";
  }

  if (volumeSpike >= 2) {
    return `Volume ${volumeSpike.toFixed(1)}x di atas rata-rata 20 hari, jadi perhatian pasar sedang naik.`;
  }

  if (volumeSpike >= 1.2) {
    return `Volume ${volumeSpike.toFixed(1)}x rata-rata 20 hari, cukup sehat untuk follow-through awal.`;
  }

  return `Volume baru ${volumeSpike.toFixed(1)}x rata-rata 20 hari, jadi konfirmasi belum terlalu agresif.`;
}

function describeForeignFlow(netForeign: number | null | undefined) {
  if (netForeign === null || netForeign === undefined || Number.isNaN(netForeign)) {
    return "Foreign flow belum tersedia untuk sesi terbaru.";
  }

  if (netForeign > 1_000_000_000) {
    return `Foreign masih akumulasi ${formatSignedCompactNumber(netForeign)} pada sesi terakhir.`;
  }

  if (netForeign < -1_000_000_000) {
    return `Foreign masih distribusi ${formatSignedCompactNumber(netForeign)}, jadi bias jangka pendek perlu hati-hati.`;
  }

  return `Foreign relatif campuran di ${formatSignedCompactNumber(netForeign)}, jadi harga lebih banyak ditentukan kualitas struktur.`;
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
      detail: "Harga berada di atas EMA20, EMA50, dan EMA200. Struktur utama masih rapi.",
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
      detail: "Harga masih dijaga EMA20 dan EMA50, tetapi stack jangka panjang belum sepenuhnya ideal.",
      tone: "text-sky-700",
    };
  }

  if (latestPrice !== null && ema20 !== null && ema20 !== undefined && latestPrice < ema20) {
    return {
      value: "Di bawah EMA20",
      detail: "Harga sedang kehilangan momentum pendek sehingga butuh reclaim lebih dulu.",
      tone: "text-rose-600",
    };
  }

  return {
    value: "Structure mixed",
    detail: "Data EMA belum lengkap atau alignment trend belum memberi bias yang jelas.",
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
      value: "Entry map belum penuh",
      detail: "Support dinamis belum cukup jelas, jadi entry perlu mengandalkan konfirmasi manual.",
      tone: "text-[color:var(--foreground)]",
    };
  }

  if (distanceToSupportPct <= 2.5) {
    return {
      value: "Dekat support",
      detail: `Harga hanya ${distanceToSupportPct.toFixed(1)}% di atas support dan masih efisien untuk dipantau.`,
      tone: "text-emerald-600",
    };
  }

  if (distanceToSupportPct <= 5) {
    return {
      value: "Masih cukup dekat",
      detail: `Harga sudah ${distanceToSupportPct.toFixed(1)}% di atas support dengan room ${formatMetric(distanceToResistancePct)}% ke resistance.`,
      tone: "text-sky-700",
    };
  }

  return {
    value: "Mulai menjauh",
    detail: `Harga sudah ${distanceToSupportPct.toFixed(1)}% di atas support, jadi efisiensi entry mulai menurun.`,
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
      value: "Momentum sehat",
      detail: `RSI ${rsi.toFixed(1)} dan MACD ${macdHist.toFixed(2)} menunjukkan dorongan yang masih konstruktif.`,
      tone: "text-emerald-600",
    };
  }

  if (rsi !== null && rsi !== undefined && rsi > 70) {
    return {
      value: "Momentum panas",
      detail: `RSI ${rsi.toFixed(1)} sudah tinggi. Setup masih bisa lanjut, tapi rawan pullback cepat.`,
      tone: "text-amber-600",
    };
  }

  if (rsi !== null && rsi !== undefined && rsi < 40) {
    return {
      value: "Masih pullback",
      detail: `RSI ${rsi.toFixed(1)} masih rendah. Yang perlu dicari adalah re-acceleration, bukan sekadar pantulan tipis.`,
      tone: "text-rose-600",
    };
  }

  return {
    value: "Momentum campuran",
    detail: `RSI ${formatMetric(rsi)} • MACD ${formatMetric(macdHist, 2)} • ${describeVolumeSpike(volumeSpike)}`,
    tone: "text-[color:var(--foreground)]",
  };
}

function buildFlowRead(netForeign: number | null | undefined) {
  if (netForeign === null || netForeign === undefined || Number.isNaN(netForeign)) {
    return {
      value: "Flow belum tersedia",
      detail: "Belum ada pembacaan foreign flow sesi terakhir.",
      tone: "text-[color:var(--foreground)]",
    };
  }

  if (netForeign > 1_000_000_000) {
    return {
      value: "Foreign akumulasi",
      detail: `${formatSignedCompactNumber(netForeign)} memberi konfirmasi tambahan untuk bias bullish jangka pendek.`,
      tone: "text-emerald-600",
    };
  }

  if (netForeign < -1_000_000_000) {
    return {
      value: "Foreign distribusi",
      detail: `${formatSignedCompactNumber(netForeign)} menjadi angin lawan, jadi follow-through perlu diamati lebih ketat.`,
      tone: "text-rose-600",
    };
  }

  return {
    value: "Flow campuran",
    detail: `${formatSignedCompactNumber(netForeign)} belum cukup dominan, sehingga struktur harga jadi acuan utama.`,
    tone: "text-[color:var(--foreground)]",
  };
}

function buildRiskRead(params: {
  status: "Overpriced" | "Good Entry" | "Neutral" | "Avoid";
  distanceToResistancePct: number | null | undefined;
}) {
  const { status, distanceToResistancePct } = params;

  if (status === "Overpriced") {
    return {
      value: "Reward menipis",
      detail: "Harga masih bisa naik, tetapi posisi sekarang menuntut sizing dan trigger yang lebih disiplin.",
      tone: "text-rose-600",
    };
  }

  if (status === "Avoid") {
    return {
      value: "Risk tinggi",
      detail: "Validasi belum cukup kuat untuk menjadikan setup ini kandidat utama.",
      tone: "text-rose-600",
    };
  }

  if (distanceToResistancePct !== null && distanceToResistancePct !== undefined) {
    if (distanceToResistancePct >= 8) {
      return {
        value: "Room masih lebar",
        detail: `Masih ada sekitar ${distanceToResistancePct.toFixed(1)}% ruang ke resistance terdekat.`,
        tone: "text-emerald-600",
      };
    }

    if (distanceToResistancePct >= 4) {
      return {
        value: "Room masih cukup",
        detail: `Masih ada ${distanceToResistancePct.toFixed(1)}% ruang ke resistance, tetapi tidak terlalu lapang.`,
        tone: "text-sky-700",
      };
    }
  }

  return {
    value: "Room mulai tipis",
    detail: "Upside terdekat tidak terlalu lebar, jadi ekspektasi profit perlu lebih realistis.",
    tone: "text-amber-600",
  };
}

function ReadCard({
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
    <div className="flex h-full flex-col rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
        {label}
      </p>
      <p className={cn("mt-2 text-lg font-semibold text-[color:var(--foreground)]", tone)}>
        {value}
      </p>
      <p className="mt-1 text-xs leading-5 text-[color:var(--muted-foreground)]">
        {detail}
      </p>
    </div>
  );
}

function SectionIntro({
  label,
  description,
  aside,
}: {
  label: string;
  description: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          {label}
        </p>
        <p className="max-w-3xl text-sm leading-6 text-[color:var(--muted-foreground)]">
          {description}
        </p>
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
  );
}

function LevelRow({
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
    <div className="flex items-start justify-between gap-4 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-4">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
          {label}
        </p>
        <p className="mt-1 text-xs leading-5 text-[color:var(--muted-foreground)]">
          {detail}
        </p>
      </div>
      <p className={cn("shrink-0 font-mono text-lg font-semibold text-[color:var(--foreground)]", tone)}>
        {value}
      </p>
    </div>
  );
}

function FundamentalScoreBlock({ card }: { card: StockDetailFundamentalScoreCard }) {
  const tone = getScoreTone(card.color);

  return (
    <div className={cn("h-full rounded-[22px] border px-4 py-4", tone.border)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
            {card.label}
          </p>
          <p className={cn("mt-2 text-3xl font-semibold", tone.score)}>
            {card.score.toFixed(0)}
          </p>
        </div>
        <span className={cn("rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]", tone.badge)}>
          {card.color}
        </span>
      </div>
      <div className="mt-4 grid gap-1 text-xs">
        {card.metrics.map((metric) => (
          <div key={`${card.label}-${metric.label}`} className="flex items-center justify-between gap-3">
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
  const setupLabel = technicalRow?.setupLabel ?? "Technical map";
  const summary =
    technicalRow?.summary ??
    "Ringkasan support, resistance, momentum, dan flow akan tampil saat data teknikal cukup.";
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
  const riskRead = React.useMemo(
    () =>
      buildRiskRead({
        status,
        distanceToResistancePct,
      }),
    [distanceToResistancePct, status],
  );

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
    <div className="space-y-6">
      <Panel className="overflow-hidden">
        <div className="grid xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5 p-5 md:p-6">
            <div className="flex items-start gap-4">
              <Link
                href={appRoutes.stockAnalysisBase}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] transition hover:bg-[color:var(--surface-subtle)] hover:text-[color:var(--foreground)]"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <StockAvatar
                symbol={initialData.stock.symbol}
                iconUrl={initialData.stock.iconUrl}
                className="h-16 w-16"
                fallbackClassName="text-lg tracking-[0.16em]"
                size={64}
              />
              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-[0.02em]",
                      getTechnicalStatusBadgeClass(status),
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", getTechnicalStatusDotClass(status))} />
                    {status}
                  </span>
                  <Badge className={cn("px-2.5 py-1 text-[10px]", getTrendClass(trend))}>
                    {trend}
                  </Badge>
                  {latestDate ? (
                    <Badge
                      variant="shell"
                      className="bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] ring-[color:var(--border)]"
                    >
                      {formatDateLabel(latestDate)}
                    </Badge>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                    <h1 className="font-mono text-3xl font-bold tracking-tight text-[color:var(--foreground)]">
                      {initialData.stock.symbol}
                    </h1>
                    <p className="text-base font-semibold text-[color:var(--muted-foreground)]">
                      {initialData.stock.name ?? "Nama emitent belum tersedia"}
                    </p>
                  </div>
                  <p className="max-w-3xl text-sm leading-6 text-[color:var(--muted-foreground)]">
                    {summary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[color:var(--muted-foreground)]">
                  {initialData.stock.sector ? <span>{initialData.stock.sector}</span> : null}
                  {initialData.stock.subSector ? <span>• {initialData.stock.subSector}</span> : null}
                  {initialData.stock.listingBoard ? <span>• {initialData.stock.listingBoard}</span> : null}
                  {initialData.coverage.ohlcDays > 0 ? (
                    <span>• {initialData.coverage.ohlcDays} candles</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Setup
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--foreground)]">
                  {setupLabel}
                </p>
              </div>
              <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Entry
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--foreground)]">
                  {distanceToSupportPct !== null && distanceToSupportPct !== undefined
                    ? `${distanceToSupportPct.toFixed(1)}% above support`
                    : entryRead.value}
                </p>
              </div>
              <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Flow
                </p>
                <p className={cn("mt-1 text-sm font-semibold", getValueTone(netForeign))}>
                  {formatSignedCompactNumber(netForeign)}
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-[color:var(--border)] bg-[color:var(--surface-subtle)]/60 p-5 md:p-6 xl:border-l xl:border-t-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Technical Stance
            </p>
            <div className="mt-5 grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Score
                </p>
                <p className="font-display text-5xl font-semibold tracking-tight text-[color:var(--foreground)]">
                  {score > 0 ? score : "-"}
                </p>
              </div>
              <div className="space-y-1 text-right">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Price
                </p>
                <p className="font-mono text-3xl font-semibold text-[color:var(--foreground)]">
                  {formatPrice(latestPrice)}
                </p>
                <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", dayChangeChipClass)}>
                  {formatSignedPercentage(dayChangePercentage, 2)}
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Trend
                </span>
                <span className="text-sm font-semibold text-[color:var(--foreground)]">
                  {status} • {trend}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Support / Resistance
                </span>
                <span className="text-sm font-semibold text-[color:var(--foreground)]">
                  {formatPrice(support)} / {formatPrice(resistance)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                  Room
                </span>
                <span className="text-sm font-semibold text-[color:var(--foreground)]">
                  {distanceToResistancePct !== null && distanceToResistancePct !== undefined
                    ? `${distanceToResistancePct.toFixed(1)}% to resistance`
                    : riskRead.value}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Panel>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(360px,390px)]">
        <div className="min-w-0 xl:h-[1080px]">
          <StockTechnicalChart
            data={initialData.ohlc}
            brokers={activeBrokerHistory}
            selectedBroker={selectedBroker}
            showForeignOverlay={showForeignOverlay}
            onForeignOverlayChange={(next) => {
              setShowForeignOverlay(next);
              if (next) {
                setSelectedBroker(null);
              }
            }}
          />
        </div>
        <div className="min-h-[820px] xl:h-[1080px] xl:min-h-0">
          <div className="h-full w-full">
            <StockBrokerStudyPanel
              brokers={activeBrokerHistory}
              brokerScope={brokerScope}
              onBrokerScopeChange={(next) => {
                setBrokerScope(next);
              }}
              selectedBroker={selectedBroker}
              loadingBrokerCode={loadingBrokerCode}
              isBrokerSelectionPending={isBrokerSelectionPending}
              onSelectBroker={(brokerCode) => {
                setLoadingBrokerCode(brokerCode);
                startBrokerSelectionTransition(() => {
                  setSelectedBroker(brokerCode);
                  if (brokerCode) {
                    setShowForeignOverlay(false);
                  }
                });
              }}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <Panel className="p-5 md:p-6">
            <SectionIntro
              label="Technical Read"
              description="Ringkasan cepat untuk membaca struktur, momentum, flow, dan risk tanpa terlalu banyak noise."
            />

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <ReadCard
                label="Structure"
                value={structureRead.value}
                detail={structureRead.detail}
                tone={structureRead.tone}
              />
              <ReadCard
                label="Momentum"
                value={momentumRead.value}
                detail={momentumRead.detail}
                tone={momentumRead.tone}
              />
              <ReadCard
                label="Entry"
                value={entryRead.value}
                detail={entryRead.detail}
                tone={entryRead.tone}
              />
              <ReadCard
                label="Flow"
                value={flowRead.value}
                detail={flowRead.detail}
                tone={flowRead.tone}
              />
            </div>
          </Panel>

          <Panel className="p-5 md:p-6">
            <SectionIntro
              label="Technical Level Map"
              description="Level ini dipakai untuk memetakan area reaksi terdekat, bukan sebagai angka sakral yang harus disentuh persis."
            />

            <div className="mt-5 space-y-3">
              <LevelRow
                label="Support"
                value={support !== null ? formatPrice(support) : "-"}
                detail={
                  distanceToSupportPct !== null && distanceToSupportPct !== undefined
                    ? `Harga saat ini ${distanceToSupportPct.toFixed(1)}% di atas support dinamis.`
                    : "Support dinamis belum cukup jelas untuk dihitung."
                }
                tone="text-emerald-600"
              />
              <LevelRow
                label="EMA20"
                value={formatPrice(technicalRow?.ema20 ?? null)}
                detail="Area reaksi cepat untuk trend jangka pendek."
              />
              <LevelRow
                label="EMA50"
                value={formatPrice(technicalRow?.ema50 ?? null)}
                detail="Filter trend menengah dan quality pullback."
              />
              <LevelRow
                label="EMA200"
                value={formatPrice(technicalRow?.ema200 ?? null)}
                detail="Penjaga trend mayor dan bias struktur jangka panjang."
              />
              <LevelRow
                label="Resistance"
                value={resistance !== null ? formatPrice(resistance) : "-"}
                detail={
                  distanceToResistancePct !== null && distanceToResistancePct !== undefined
                    ? `Masih ada sekitar ${distanceToResistancePct.toFixed(1)}% room ke resistance dinamis.`
                    : "Resistance dinamis belum cukup jelas untuk dihitung."
                }
                tone="text-rose-600"
              />
            </div>
          </Panel>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <Panel className="p-5 md:p-6">
            <SectionIntro
              label="Market Context"
              description="Konteks sesi terakhir yang benar-benar relevan sebelum masuk ke keputusan monitoring."
            />

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <ReadCard
                label="Last Price"
                value={formatPrice(latestPrice)}
                detail={`${formatSignedPercentage(dayChangePercentage, 2)} vs previous close • ${latestDate ? formatDateLabel(latestDate) : "Tanggal belum tersedia"}`}
                tone={getValueTone(dayChangePercentage)}
              />
              <ReadCard
                label="Volume"
                value={formatCompactNumber(initialData.overview.volume)}
                detail={describeVolumeSpike(technicalRow?.volumeSpike ?? technicalSnapshot?.volumeSpike ?? null)}
              />
              <ReadCard
                label="Net Foreign"
                value={formatSignedCompactNumber(netForeign)}
                detail={describeForeignFlow(netForeign)}
                tone={getValueTone(netForeign)}
              />
              <ReadCard
                label="Trade Flow"
                value={
                  initialData.latestTradeFlow
                    ? `${initialData.latestTradeFlow.direction} ${formatCompactNumber(Number(initialData.latestTradeFlow.totalNetValue))}`
                    : "No data"
                }
                detail={
                  initialData.latestTradeFlow
                    ? `${formatDateLabel(initialData.latestTradeFlow.date)} • Big player ${initialData.latestTradeFlow.bigplayerSharePct.toFixed(1)}%`
                    : "Trade flow belum tersedia untuk symbol ini."
                }
                tone={
                  initialData.latestTradeFlow
                    ? getValueTone(initialData.latestTradeFlow.totalNetValue)
                    : undefined
                }
              />
            </div>
          </Panel>

          <Panel className="p-5 md:p-6">
            <SectionIntro
              label="Fundamental Backdrop"
              description="Tetap sekunder, tetapi berguna untuk melihat apakah setup teknikal didukung kualitas bisnis yang cukup."
              aside={
                initialData.fundamental?.marketCap ? (
                  <Badge
                    variant="shell"
                    className="bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] ring-[color:var(--border)]"
                  >
                    {initialData.fundamental.marketCap}
                  </Badge>
                ) : null
              }
            />

            {initialData.fundamental ? (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      label: "Market Cap",
                      value: initialData.fundamental.marketCap,
                      icon: Landmark,
                    },
                    {
                      label: "Enterprise Value",
                      value: initialData.fundamental.enterpriseValue,
                      icon: Factory,
                    },
                    {
                      label: "Free Float",
                      value: initialData.fundamental.freeFloat,
                      icon: Sigma,
                    },
                    {
                      label: "Outstanding",
                      value: initialData.fundamental.currentShareOutstanding,
                      icon: Waves,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                          {item.label}
                        </p>
                        <item.icon className="h-4 w-4 text-[color:var(--muted-foreground)]" />
                      </div>
                      <p className="mt-3 text-base font-semibold text-[color:var(--foreground)]">
                        {item.value ?? "-"}
                      </p>
                    </div>
                  ))}
                </div>

                {scoreCards.length > 0 ? (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    {scoreCards.map((card) => (
                      <FundamentalScoreBlock key={card.label} card={card} />
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mt-4 rounded-[22px] border border-dashed border-[color:var(--border)] px-4 py-6 text-sm text-[color:var(--muted-foreground)]">
                Belum ada fundamental snapshot untuk symbol ini.
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
