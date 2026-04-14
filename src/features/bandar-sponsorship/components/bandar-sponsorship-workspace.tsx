"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, LoaderCircle, RefreshCcw, ShieldAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { SelectField } from "@/components/ui/select-field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, formatDateKey, startOfToday } from "@/features/collectors/shared/collector-ui";
import { formatCompactValue, formatDateLabel, formatFullValue, formatSignedPercentage, getPercentageTone, getValueTone } from "@/features/brokerflow/formatters";
import { BrokerPicker } from "@/features/reference/components/broker-picker";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import { BandarSponsorshipTable } from "@/features/bandar-sponsorship/components/bandar-sponsorship-table";
import type {
  BandarBiasCheck,
  BandarLatestFootprintRow,
  BandarSponsorshipDirection,
  BandarSponsorshipLens,
  BandarSponsorshipResponse,
  BandarSymbolDetail,
  BandarTierLadderRow,
} from "@/features/bandar-sponsorship/types";
import { cn } from "@/lib/cn";

const LIMIT_OPTIONS = [
  { label: "Top 50 symbols", value: "50" },
  { label: "Top 100 symbols", value: "100" },
  { label: "Top 150 symbols", value: "150" },
  { label: "Top 200 symbols", value: "200" },
  { label: "Top 300 symbols", value: "300" },
];

function getDirectionClasses(direction: BandarSponsorshipDirection) {
  if (direction === "ACCUM") return "bg-[color:var(--success-soft)] text-[color:var(--success)]";
  if (direction === "DIST") return "bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  return "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]";
}

function getCheckClasses(status: BandarBiasCheck["status"]) {
  if (status === "PASS") return "bg-[color:var(--success-soft)] text-[color:var(--success)]";
  if (status === "FAIL") return "bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  return "bg-[color:var(--warning-soft)] text-[color:var(--warning)]";
}

function getScoreTone(value: number) {
  if (value >= 72) return "text-[color:var(--success)]";
  if (value <= 44) return "text-[color:var(--danger)]";
  return "text-[color:var(--foreground)]";
}

function getTrapTone(value: number) {
  if (value >= 55) return "text-[color:var(--danger)]";
  if (value >= 35) return "text-[color:var(--warning)]";
  return "text-[color:var(--success)]";
}

/* ── Compact score bar ─────────────────────────────────────── */

function HorizontalScoreBar({ label, value, invert }: { label: string; value: number; invert?: boolean }) {
  const width = Math.max((value / 100) * 100, 3);
  const tone = invert
    ? value >= 55 ? "bg-[color:var(--danger)]" : value >= 35 ? "bg-[color:var(--warning)]" : "bg-[color:var(--success)]"
    : value >= 72 ? "bg-[color:var(--success)]" : value <= 44 ? "bg-[color:var(--danger)]" : "bg-[color:var(--brand)]";
  const textTone = invert ? getTrapTone(value) : getScoreTone(value);

  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-[11px] text-[color:var(--muted-foreground)]">{label}</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
        <div className={cn("absolute inset-y-0 left-0 rounded-full transition-all", tone)} style={{ width: `${width}%` }} />
      </div>
      <span className={cn("w-8 text-right text-xs font-bold tabular-nums", textTone)}>{value}</span>
    </div>
  );
}

/* ── Stock avatar ──────────────────────────────────────────── */

function StockAvatar({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = React.useState(false);
  const showImage = Boolean(iconUrl) && !failed;

  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
      {showImage ? (
        <img src={iconUrl ?? ""} alt={`${symbol} logo`} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{symbol.slice(0, 2)}</span>
      )}
    </div>
  );
}

/* ── Mini stat ─────────────────────────────────────────────── */

function MiniStat({ label, value, helper, toneClassName }: { label: string; value: React.ReactNode; helper?: string; toneClassName?: string }) {
  return (
    <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{label}</p>
      <p className={cn("mt-1.5 text-xl font-semibold tabular-nums tracking-tight text-[color:var(--foreground)]", toneClassName)}>{value}</p>
      {helper ? <p className="mt-0.5 text-[11px] leading-4 text-[color:var(--muted-foreground)]">{helper}</p> : null}
    </div>
  );
}

/* ── Tier bar ──────────────────────────────────────────────── */

function TierBar({ row, maxAbsNetValue }: { row: BandarTierLadderRow; maxAbsNetValue: number }) {
  const netValue = Number(row.netValue);
  const width = maxAbsNetValue > 0 ? Math.max((Math.abs(netValue) / maxAbsNetValue) * 100, 4) : 0;

  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
        <div
          className={cn(
            "absolute inset-y-0 rounded-full",
            netValue > 0 ? "left-0 bg-[color:var(--success)]" : netValue < 0 ? "right-0 bg-[color:var(--danger)]" : "left-0 bg-[color:var(--muted-foreground)]/40",
          )}
          style={{ width: `${width}%` }}
        />
      </div>
      <span className={cn("w-14 text-right text-[11px] font-semibold tabular-nums", getValueTone(row.netValue))}>
        {formatCompactValue(row.netValue)}
      </span>
    </div>
  );
}

/* ── Footprint column ──────────────────────────────────────── */

function FootprintColumn({ label, rows }: { label: string; rows: BandarLatestFootprintRow[] }) {
  return (
    <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{label}</p>
      <div className="mt-2.5 space-y-2">
        {rows.length === 0 ? (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">Tidak ada footprint dominan.</p>
        ) : (
          rows.map((row) => (
            <div key={`${label}-${row.brokerCode}-${row.tier}`} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[13px] font-semibold text-[color:var(--foreground)]">{row.brokerCode}</p>
                <p className="truncate text-[10px] leading-4 text-[color:var(--muted-foreground)]">
                  T{row.tier} • {row.brokerName ?? "Unknown"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[13px] font-semibold text-[color:var(--foreground)]">{formatCompactValue(row.value)}</p>
                <p className="text-[10px] leading-4 text-[color:var(--muted-foreground)]">{row.frequency} seq</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ── Detail: Overview tab ──────────────────────────────────── */

function DetailOverview({ detail }: { detail: BandarSymbolDetail }) {
  const row = detail.row;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <StockAvatar symbol={detail.stockSymbol} iconUrl={row.stockIconUrl} />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-xl font-semibold tracking-tight text-[color:var(--foreground)]">{detail.stockSymbol}</h3>
              <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em]", getDirectionClasses(row.sponsorDirection))}>
                {row.sponsorDirection}
              </span>
              <span className="text-sm text-[color:var(--muted-foreground)]">{row.stockName ?? ""}</span>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-[color:var(--foreground)]">{detail.narrative}</p>
          </div>
        </div>
        <div className="flex gap-2.5">
          <MiniStat label="Rank" value={row.rankScore} helper={`Base ${row.sponsorScore}`} toneClassName={getScoreTone(row.rankScore)} />
          <MiniStat
            label="Price"
            value={row.lastPrice ? formatFullValue(Math.round(row.lastPrice)) : "-"}
            helper={`${formatSignedPercentage(row.dayChangePercentage, 2)} today`}
            toneClassName={getPercentageTone(row.dayChangePercentage)}
          />
        </div>
      </div>

      {/* Reasons & warnings chips */}
      <div className="flex flex-wrap gap-1.5">
        {row.reasons.map((reason) => (
          <span key={reason} className="inline-flex rounded-full bg-[color:var(--brand-soft)] px-2.5 py-1 text-[10px] font-semibold text-[color:var(--brand-strong)]">{reason}</span>
        ))}
        {row.warnings.map((warning) => (
          <span key={warning} className="inline-flex rounded-full bg-[color:var(--warning-soft)] px-2.5 py-1 text-[10px] font-semibold text-[color:var(--warning)]">{warning}</span>
        ))}
      </div>

      {/* Score breakdown */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2.5 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Score Breakdown</p>
          <div className="space-y-2">
            <HorizontalScoreBar label="Alignment" value={row.alignmentScore} />
            <HorizontalScoreBar label="Tier Quality" value={row.tierQualityScore} />
            <HorizontalScoreBar label="Intent" value={row.intentScore} />
            <HorizontalScoreBar label="Persistence" value={row.persistenceScore} />
            <HorizontalScoreBar label="Breadth" value={row.breadthScore} />
            <HorizontalScoreBar label="Price Accept." value={row.priceAcceptanceScore} />
            <HorizontalScoreBar label="Trap Risk" value={row.trapRiskScore} invert />
          </div>
        </div>

        {/* Bias checks */}
        <div className="space-y-2.5 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 text-[color:var(--brand-strong)]" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Bias Checks</p>
          </div>
          <div className="space-y-2">
            {detail.biasChecks.map((check) => (
              <div key={check.label} className="flex items-start gap-2.5">
                <span className={cn("mt-0.5 inline-flex shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em]", getCheckClasses(check.status))}>
                  {check.status}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold leading-tight text-[color:var(--foreground)]">{check.label}</p>
                  <p className="text-[11px] leading-4 text-[color:var(--muted-foreground)]">{check.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Flow split stats */}
      <div className="grid gap-3 sm:grid-cols-4">
        <MiniStat
          label="Flow Split"
          value={`B ${row.bigplayerSharePct.toFixed(0)}% / C ${row.retailSharePct.toFixed(0)}%`}
          toneClassName="text-[color:var(--brand-strong)]"
        />
        <MiniStat
          label="Big Player Net"
          value={formatCompactValue(row.bigplayerNetValue)}
          helper={`Crowd ${formatCompactValue(row.retailNetValue)}`}
          toneClassName={getValueTone(row.bigplayerNetValue) ?? undefined}
        />
        <MiniStat
          label="Sponsors"
          value={`${row.sponsorBrokerCount} brokers`}
          helper={`${row.recurringSponsorCount} recurring`}
        />
        <MiniStat
          label="Concentration"
          value={`${row.sponsorConcentrationPct.toFixed(0)}%`}
          helper={`${row.totalSequences} sequences`}
          toneClassName={row.sponsorConcentrationPct >= 72 ? "text-[color:var(--danger)]" : undefined}
        />
      </div>
    </div>
  );
}

/* ── Detail: Timeline tab ──────────────────────────────────── */

function DetailTimeline({ detail }: { detail: BandarSymbolDetail }) {
  if (detail.timeline.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Belum ada data timeline untuk simbol ini.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[color:var(--muted-foreground)]">Snapshot 10 sesi terakhir — persistensi dan penerimaan harga.</p>

      <div className="overflow-auto">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Date</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Dir</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Big Player</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Crowd</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Split</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Change</th>
            </tr>
          </thead>
          <tbody>
            {detail.timeline.map((point) => (
              <tr key={`${detail.stockSymbol}-${point.tradeDate}`} className="border-b border-[color:var(--border)]/60">
                <td className="px-3 py-2 text-[12px] font-medium text-[color:var(--foreground)]">{formatDateLabel(point.tradeDate)}</td>
                <td className="px-3 py-2 text-center">
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em]", getDirectionClasses(point.sponsorDirection))}>
                    {point.sponsorDirection}
                  </span>
                </td>
                <td className={cn("px-3 py-2 text-right text-[12px] font-semibold tabular-nums", getValueTone(point.bigplayerNetValue))}>
                  {formatCompactValue(point.bigplayerNetValue)}
                </td>
                <td className={cn("px-3 py-2 text-right text-[12px] tabular-nums", getValueTone(point.retailNetValue))}>
                  {formatCompactValue(point.retailNetValue)}
                </td>
                <td className="px-3 py-2 text-right text-[11px] tabular-nums text-[color:var(--muted-foreground)]">
                  B{point.bigplayerSharePct.toFixed(0)}/C{point.retailSharePct.toFixed(0)}
                </td>
                <td className={cn("px-3 py-2 text-right text-[12px] font-semibold tabular-nums", getPercentageTone(point.dayChangePercentage))}>
                  {formatSignedPercentage(point.dayChangePercentage, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Detail: Tier Ladder tab ───────────────────────────────── */

function DetailTierLadder({ detail }: { detail: BandarSymbolDetail }) {
  const maxAbsNetValue = React.useMemo(() => {
    if (detail.tierLadder.length === 0) return 0;
    return Math.max(...detail.tierLadder.map((row) => Math.abs(Number(row.netValue))));
  }, [detail.tierLadder]);

  if (detail.tierLadder.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Tier ladder belum tersedia.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[color:var(--muted-foreground)]">Memecah sponsorship ke T1-T10 agar tidak tertipu oleh brokerflow tanpa konteks ukuran.</p>

      <div className="overflow-auto">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Tier</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Agg Buy</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Agg Sell</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Pas Buy</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Pas Sell</th>
              <th className="min-w-[160px] border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Net</th>
            </tr>
          </thead>
          <tbody>
            {detail.tierLadder.map((row) => (
              <tr key={`tier-${row.tier}`} className="border-b border-[color:var(--border)]/60">
                <td className="px-3 py-2">
                  <span className="text-[12px] font-semibold text-[color:var(--foreground)]">T{row.tier}</span>
                </td>
                <td className="px-3 py-2 text-right text-[12px] font-medium tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.aggressiveBuyValue)}</td>
                <td className="px-3 py-2 text-right text-[12px] font-medium tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.aggressiveSellValue)}</td>
                <td className="px-3 py-2 text-right text-[12px] font-medium tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.passiveBuyValue)}</td>
                <td className="px-3 py-2 text-right text-[12px] font-medium tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.passiveSellValue)}</td>
                <td className="px-3 py-2">
                  <TierBar row={row} maxAbsNetValue={maxAbsNetValue} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Detail: Footprint tab ─────────────────────────────────── */

function DetailFootprint({ detail }: { detail: BandarSymbolDetail }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-[color:var(--muted-foreground)]">Memisahkan broker yang menyerang dan broker yang hanya menerima flow.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <FootprintColumn label="Aggressive Buy" rows={detail.latestFootprint.aggressiveBuy} />
        <FootprintColumn label="Aggressive Sell" rows={detail.latestFootprint.aggressiveSell} />
        <FootprintColumn label="Passive Buy" rows={detail.latestFootprint.passiveBuy} />
        <FootprintColumn label="Passive Sell" rows={detail.latestFootprint.passiveSell} />
      </div>
    </div>
  );
}

/* ── Detail: Broker Cohorts tab ────────────────────────────── */

function DetailBrokerCohorts({ detail }: { detail: BandarSymbolDetail }) {
  if (detail.brokerCohorts.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Belum ada data broker cohorts.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[color:var(--muted-foreground)]">Broker yang berulang support atau kontra terhadap sponsorship aktif.</p>

      <div className="overflow-auto">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Broker</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Bias</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Support</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Counter</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Days</th>
              <th className="border-b border-[color:var(--border)] px-3 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Active</th>
            </tr>
          </thead>
          <tbody>
            {detail.brokerCohorts.map((row) => {
              const biasClasses = row.biasLabel === "SUPPORT"
                ? "bg-[color:var(--success-soft)] text-[color:var(--success)]"
                : row.biasLabel === "COUNTER"
                  ? "bg-[color:var(--danger-soft)] text-[color:var(--danger)]"
                  : "bg-[color:var(--warning-soft)] text-[color:var(--warning)]";

              return (
                <tr key={`${detail.stockSymbol}-${row.brokerCode}`} className="border-b border-[color:var(--border)]/60">
                  <td className="px-3 py-2 align-middle">
                    <p className="font-mono text-[12px] font-semibold text-[color:var(--foreground)]">{row.brokerCode}</p>
                    <p className="max-w-[180px] truncate text-[10px] leading-4 text-[color:var(--muted-foreground)]">
                      {row.brokerName ?? "Unknown"} • T{row.latestTier ?? "-"}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-center align-middle">
                    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em]", biasClasses)}>
                      {row.biasLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right align-middle">
                    <p className="text-[12px] font-semibold tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.supportValue)}</p>
                  </td>
                  <td className="px-3 py-2 text-right align-middle">
                    <p className="text-[12px] tabular-nums text-[color:var(--foreground)]">{formatCompactValue(row.counterValue)}</p>
                  </td>
                  <td className="px-3 py-2 text-right align-middle">
                    <p className="text-[12px] font-semibold tabular-nums text-[color:var(--foreground)]">{row.supportDays}/{row.activeDays}</p>
                    <p className="text-[10px] leading-tight text-[color:var(--muted-foreground)]">ctr {row.counterDays}d</p>
                  </td>
                  <td className="px-3 py-2 text-center align-middle">
                    {row.currentPresence ? (
                      <span className="inline-flex h-2 w-2 rounded-full bg-[color:var(--success)]" />
                    ) : (
                      <span className="inline-flex h-2 w-2 rounded-full bg-[color:var(--border)]" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Detail panel ──────────────────────────────────────────── */

function DetailPanel({ detail }: { detail: BandarSymbolDetail }) {
  return (
    <Panel className="p-5">
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="tiers">Tier Ladder</TabsTrigger>
          <TabsTrigger value="footprint">Footprint</TabsTrigger>
          <TabsTrigger value="cohorts">Cohorts</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <DetailOverview detail={detail} />
        </TabsContent>
        <TabsContent value="timeline">
          <DetailTimeline detail={detail} />
        </TabsContent>
        <TabsContent value="tiers">
          <DetailTierLadder detail={detail} />
        </TabsContent>
        <TabsContent value="footprint">
          <DetailFootprint detail={detail} />
        </TabsContent>
        <TabsContent value="cohorts">
          <DetailBrokerCohorts detail={detail} />
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

/* ── Main workspace ────────────────────────────────────────── */

export function BandarSponsorshipWorkspace() {
  const [from, setFrom] = React.useState<Date | null>(addDays(startOfToday(), -20));
  const [to, setTo] = React.useState<Date | null>(startOfToday());
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedBrokerCodes, setSelectedBrokerCodes] = React.useState<string[]>([]);
  const [lens, setLens] = React.useState<BandarSponsorshipLens>("balanced");
  const [limit, setLimit] = React.useState("150");
  const [focusSymbol, setFocusSymbol] = React.useState<string | null>(null);
  const [data, setData] = React.useState<BandarSponsorshipResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);

  const deferredSymbols = React.useDeferredValue(selectedSymbols);
  const deferredBrokerCodes = React.useDeferredValue(selectedBrokerCodes);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ lens, limit });

      const fromKey = formatDateKey(from);
      const toKey = formatDateKey(to);
      if (fromKey) params.set("from", fromKey);
      if (toKey) params.set("to", toKey);
      if (deferredSymbols.length > 0) params.set("stockSymbols", deferredSymbols.join(","));
      if (deferredBrokerCodes.length > 0) params.set("brokerCodes", deferredBrokerCodes.join(","));
      if (focusSymbol) params.set("focusSymbol", focusSymbol);

      const response = await fetch(`/api/analysis/bandar-sponsorship?${params.toString()}`, { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as
        | BandarSponsorshipResponse
        | { error?: string; message?: string }
        | null;

      if (!response.ok || !payload || !("success" in payload)) {
        throw new Error(
          payload && "message" in payload && payload.message
            ? payload.message
            : payload && "error" in payload && payload.error
              ? payload.error
              : "Failed to load bandar sponsorship board.",
        );
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load bandar sponsorship board.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [deferredBrokerCodes, deferredSymbols, focusSymbol, from, lens, limit, to]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const coverageLabel = React.useMemo(() => {
    if (!data || data.availableDates.length === 0) return "No trade-flow dates available";
    const firstDate = data.availableDates.at(0);
    const lastDate = data.availableDates.at(-1);
    if (!firstDate || !lastDate) return "No trade-flow dates available";
    if (firstDate === lastDate) return formatDateLabel(firstDate);
    return `${formatDateLabel(firstDate)} - ${formatDateLabel(lastDate)}`;
  }, [data]);

  const summary = React.useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { averageScore: 0, averageTrapRisk: 0, returnedSymbols: 0, totalBigplayerAbs: "0" };
    }
    const totalScore = data.rows.reduce((sum, row) => sum + row.rankScore, 0);
    const totalTrapRisk = data.rows.reduce((sum, row) => sum + row.trapRiskScore, 0);
    const totalBigplayerAbs = data.rows
      .reduce((sum, row) => sum + BigInt(Math.abs(Number(row.bigplayerNetValue))), BigInt(0))
      .toString();
    return {
      averageScore: totalScore / data.rows.length,
      averageTrapRisk: totalTrapRisk / data.rows.length,
      returnedSymbols: data.rows.length,
      totalBigplayerAbs,
    };
  }, [data]);

  const selectedSymbol = data?.summary.focusSymbol ?? focusSymbol ?? null;
  const detail = data?.detail ?? null;

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Analysis"
        title="Bandar Sponsorship"
        description="Scanner dan drilldown berbasis trade_flow_tier_broker_daily untuk membaca sponsorship bandar dengan konteks tier, intent, persistence, price acceptance, dan trap risk."
        action={<Badge>Tier Broker Daily</Badge>}
      />

      {/* ── Toolbar ────────────────────────────────────────── */}
      <div className="flex flex-col items-center justify-between gap-3 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5 shadow-[0_4px_16px_rgba(18,34,57,0.03)] md:flex-row">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1.5">
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Lens</span>
            <MiniTabs value={lens} defaultValue="balanced" onValueChange={(value) => setLens(value as BandarSponsorshipLens)}>
              <MiniTabsList>
                <MiniTabsTrigger value="balanced">Balanced</MiniTabsTrigger>
                <MiniTabsTrigger value="aggressive">Aggressive</MiniTabsTrigger>
                <MiniTabsTrigger value="confirmed">Confirmed</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex items-center gap-1.5">
            {data?.asOfDate ? (
              <Badge variant="success" className="font-bold">{formatDateLabel(data.asOfDate)}</Badge>
            ) : null}
            <Badge variant="shell" className="hidden lg:inline-flex">{coverageLabel}</Badge>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="shell" className="hidden lg:inline-flex">{data?.summary.returnedSymbols ?? 0} symbols</Badge>
          <Badge variant="success" className="font-bold">{formatCompactValue(summary.totalBigplayerAbs)} abs BP</Badge>

          <Button
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => setFiltersOpen(!filtersOpen)}
            className="shrink-0 gap-1 px-2.5"
          >
            {filtersOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Filters
          </Button>

          <Button
            size="sm"
            type="button"
            variant="secondary"
            onClick={() => void loadData()}
            disabled={loading}
            className="shrink-0 gap-1.5 px-3"
          >
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Collapsible filters ────────────────────────────── */}
      {filtersOpen ? (
        <div className="grid items-start gap-3 lg:grid-cols-2 xl:grid-cols-4">
          <DateRangePicker
            label="Date window"
            from={from}
            to={to}
            onChange={(nextFrom, nextTo) => { setFrom(nextFrom); setTo(nextTo); }}
            helperText="Window analisis untuk membaca persistensi sponsorship."
          />
          <StocksPicker
            label="Emitent universe"
            value={selectedSymbols}
            onChange={setSelectedSymbols}
            from={from}
            to={to}
            defaultSymbols={[]}
            helperText="Kosong berarti scan seluruh universe."
            applyInitialSelection={false}
          />
          <BrokerPicker
            value={selectedBrokerCodes}
            onChange={setSelectedBrokerCodes}
            helperText="Opsional. Fokus ke broker sponsor tertentu."
          />
          <SelectField
            label="Scanner limit"
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
            options={LIMIT_OPTIONS}
            helperText="Jumlah simbol di scanner."
          />
        </div>
      ) : null}

      {error ? (
        <Alert tone="error" title="Bandar sponsorship belum bisa dimuat" description={error} />
      ) : null}

      {/* ── Summary stats ──────────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat
          label="Returned Symbols"
          value={summary.returnedSymbols}
          helper={`${data?.summary.matchedSymbols ?? 0} tersaring dari universe.`}
        />
        <MiniStat
          label="Average Rank"
          value={summary.averageScore.toFixed(1)}
          helper={`Trap risk avg ${summary.averageTrapRisk.toFixed(1)}`}
          toneClassName={getScoreTone(summary.averageScore)}
        />
        <MiniStat
          label="Direction Mix"
          value={`${data?.summary.accumCount ?? 0} / ${data?.summary.distCount ?? 0}`}
          helper="ACCUM vs DIST di scanner aktif"
          toneClassName="text-[color:var(--brand-strong)]"
        />
        <MiniStat
          label="High Trap Watch"
          value={data?.summary.watchCount ?? 0}
          helper="Simbol yang perlu kewaspadaan ekstra"
          toneClassName={(data?.summary.watchCount ?? 0) > 0 ? "text-[color:var(--danger)]" : "text-[color:var(--success)]"}
        />
      </div>

      {/* ── Scanner table (full width) ─────────────────────── */}
      <BandarSponsorshipTable
        rows={data?.rows ?? []}
        selectedSymbol={selectedSymbol}
        onRowSelect={(symbol) => setFocusSymbol(symbol)}
      />

      {/* ── Detail panel (full width, tabbed) ──────────────── */}
      {detail ? (
        <DetailPanel detail={detail} />
      ) : (
        <Panel className="p-5">
          <div className="space-y-1.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Symbol Detail</p>
            <h4 className="font-display text-lg font-semibold tracking-tight text-[color:var(--foreground)]">Pilih satu row di scanner</h4>
            <p className="text-sm text-[color:var(--muted-foreground)]">Detail simbol akan muncul di sini setelah kamu klik baris di tabel.</p>
          </div>
        </Panel>
      )}
    </div>
  );
}
