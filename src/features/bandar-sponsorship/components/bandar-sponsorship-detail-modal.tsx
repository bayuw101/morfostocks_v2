"use client";

import * as React from "react";
import Image from "next/image";
import { LoaderCircle, ShieldAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import {
  formatCompactValue,
  formatDateLabel,
  formatFullValue,
  formatSignedPercentage,
  getPercentageTone,
  getValueTone,
} from "@/features/brokerflow/formatters";
import type {
  BandarBiasCheck,
  BandarLatestFootprintRow,
  BandarSponsorshipDirection,
  BandarSymbolDetail,
  BandarTierLadderRow,
} from "@/features/bandar-sponsorship/types";
import { cn } from "@/lib/cn";

type BandarSponsorshipDetailModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  symbol: string | null;
  detail: BandarSymbolDetail | null;
  loading: boolean;
  error: string | null;
  asOfDate: string | null;
  coverageLabel: string;
};

function getDirectionClasses(direction: BandarSponsorshipDirection) {
  if (direction === "ACCUM") return "bg-[color:var(--success-soft)] text-[color:var(--success)]";
  if (direction === "DIST") return "bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  return "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]";
}

function getDirectionLabel(direction: BandarSponsorshipDirection) {
  if (direction === "ACCUM") return "Akumulasi";
  if (direction === "DIST") return "Distribusi";
  return "Netral";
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

function HorizontalScoreBar({ label, value, invert }: { label: string; value: number; invert?: boolean }) {
  const width = Math.max(value, 3);
  const tone = invert
    ? value >= 55 ? "bg-[color:var(--danger)]" : value >= 35 ? "bg-[color:var(--warning)]" : "bg-[color:var(--success)]"
    : value >= 72 ? "bg-[color:var(--success)]" : value <= 44 ? "bg-[color:var(--danger)]" : "bg-[color:var(--brand)]";
  const textTone = invert ? getTrapTone(value) : getScoreTone(value);

  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-[11px] text-[color:var(--muted-foreground)]">{label}</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
        <div className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: `${width}%` }} />
      </div>
      <span className={cn("w-8 text-right text-xs font-bold tabular-nums", textTone)}>{value}</span>
    </div>
  );
}

function StockAvatar({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = React.useState(false);
  const showImage = Boolean(iconUrl) && !failed;

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
      {showImage ? (
        <Image
          src={iconUrl ?? ""}
          alt={`${symbol} logo`}
          width={48}
          height={48}
          unoptimized
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          {symbol.slice(0, 2)}
        </span>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  helper,
  toneClassName,
}: {
  label: string;
  value: React.ReactNode;
  helper?: string;
  toneClassName?: string;
}) {
  return (
    <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{label}</p>
      <p className={cn("mt-1.5 text-xl font-semibold tabular-nums tracking-tight text-[color:var(--foreground)]", toneClassName)}>{value}</p>
      {helper ? <p className="mt-0.5 text-[11px] leading-4 text-[color:var(--muted-foreground)]">{helper}</p> : null}
    </div>
  );
}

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

function SectionBlock({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Panel className="p-5">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">{eyebrow}</p>
          <h3 className="font-display text-lg font-semibold tracking-tight text-[color:var(--foreground)]">{title}</h3>
          <p className="text-sm leading-6 text-[color:var(--muted-foreground)]">{description}</p>
        </div>
        {children}
      </div>
    </Panel>
  );
}

function DetailOverview({ detail }: { detail: BandarSymbolDetail }) {
  const row = detail.row;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3.5">
          <StockAvatar symbol={detail.stockSymbol} iconUrl={row.stockIconUrl} />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-2xl font-semibold tracking-tight text-[color:var(--foreground)]">{detail.stockSymbol}</h3>
              <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em]", getDirectionClasses(row.sponsorDirection))}>
                {getDirectionLabel(row.sponsorDirection)}
              </span>
              <span className="text-sm text-[color:var(--muted-foreground)]">{row.stockName ?? "Nama emiten belum tersedia"}</span>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-[color:var(--foreground)]">{detail.narrative}</p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <MiniStat label="Rank akhir" value={row.rankScore} helper={`Skor dasar ${row.sponsorScore}`} toneClassName={getScoreTone(row.rankScore)} />
          <MiniStat
            label="Harga terakhir"
            value={row.lastPrice ? formatFullValue(Math.round(row.lastPrice)) : "-"}
            helper={`Perubahan harian ${formatSignedPercentage(row.dayChangePercentage, 2)}`}
            toneClassName={getPercentageTone(row.dayChangePercentage)}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {row.reasons.map((reason) => (
          <span key={reason} className="inline-flex rounded-full bg-[color:var(--brand-soft)] px-2.5 py-1 text-[10px] font-semibold text-[color:var(--brand-strong)]">{reason}</span>
        ))}
        {row.warnings.map((warning) => (
          <span key={warning} className="inline-flex rounded-full bg-[color:var(--warning-soft)] px-2.5 py-1 text-[10px] font-semibold text-[color:var(--warning)]">{warning}</span>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-2.5 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Pembentuk score</p>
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

        <div className="space-y-2.5 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 text-[color:var(--brand-strong)]" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Bias checks</p>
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat
          label="Porsi flow"
          value={`BP ${row.bigplayerSharePct.toFixed(0)}% / Crowd ${row.retailSharePct.toFixed(0)}%`}
          toneClassName="text-[color:var(--brand-strong)]"
        />
        <MiniStat
          label="Net big player"
          value={formatCompactValue(row.bigplayerNetValue)}
          helper={`Crowd ${formatCompactValue(row.retailNetValue)}`}
          toneClassName={getValueTone(row.bigplayerNetValue) ?? undefined}
        />
        <MiniStat
          label="Broker sponsor"
          value={`${row.sponsorBrokerCount} broker`}
          helper={`${row.recurringSponsorCount} broker berulang`}
        />
        <MiniStat
          label="Konsentrasi"
          value={`${row.sponsorConcentrationPct.toFixed(0)}%`}
          helper={`${row.totalSequences} sequences`}
          toneClassName={row.sponsorConcentrationPct >= 72 ? "text-[color:var(--danger)]" : undefined}
        />
      </div>
    </div>
  );
}

function DetailTimeline({ detail }: { detail: BandarSymbolDetail }) {
  if (detail.timeline.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Belum ada data timeline untuk simbol ini.</p>;
  }

  return (
    <div className="overflow-auto">
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Date</th>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Arah</th>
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
                  {getDirectionLabel(point.sponsorDirection)}
                </span>
              </td>
              <td className={cn("px-3 py-2 text-right text-[12px] font-semibold tabular-nums", getValueTone(point.bigplayerNetValue))}>
                {formatCompactValue(point.bigplayerNetValue)}
              </td>
              <td className={cn("px-3 py-2 text-right text-[12px] tabular-nums", getValueTone(point.retailNetValue))}>
                {formatCompactValue(point.retailNetValue)}
              </td>
              <td className="px-3 py-2 text-right text-[11px] tabular-nums text-[color:var(--muted-foreground)]">
                BP {point.bigplayerSharePct.toFixed(0)}% / C {point.retailSharePct.toFixed(0)}%
              </td>
              <td className={cn("px-3 py-2 text-right text-[12px] font-semibold tabular-nums", getPercentageTone(point.dayChangePercentage))}>
                {formatSignedPercentage(point.dayChangePercentage, 2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DetailTierLadder({ detail }: { detail: BandarSymbolDetail }) {
  const maxAbsNetValue = React.useMemo(() => {
    if (detail.tierLadder.length === 0) return 0;
    return Math.max(...detail.tierLadder.map((row) => Math.abs(Number(row.netValue))));
  }, [detail.tierLadder]);

  if (detail.tierLadder.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Tier ladder belum tersedia.</p>;
  }

  return (
    <div className="overflow-auto">
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Tier</th>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Agg Buy</th>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Agg Sell</th>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Pas Buy</th>
            <th className="border-b border-[color:var(--border)] px-3 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Pas Sell</th>
            <th className="min-w-[180px] border-b border-[color:var(--border)] px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Net</th>
          </tr>
        </thead>
        <tbody>
          {detail.tierLadder.map((row) => (
            <tr key={`tier-${row.tier}`} className="border-b border-[color:var(--border)]/60">
              <td className="px-3 py-2 text-[12px] font-semibold text-[color:var(--foreground)]">T{row.tier}</td>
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
  );
}

function DetailFootprint({ detail }: { detail: BandarSymbolDetail }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <FootprintColumn label="Aggressive Buy" rows={detail.latestFootprint.aggressiveBuy} />
      <FootprintColumn label="Aggressive Sell" rows={detail.latestFootprint.aggressiveSell} />
      <FootprintColumn label="Passive Buy" rows={detail.latestFootprint.passiveBuy} />
      <FootprintColumn label="Passive Sell" rows={detail.latestFootprint.passiveSell} />
    </div>
  );
}

function DetailBrokerCohorts({ detail }: { detail: BandarSymbolDetail }) {
  if (detail.brokerCohorts.length === 0) {
    return <p className="py-8 text-center text-sm text-[color:var(--muted-foreground)]">Belum ada data broker cohorts.</p>;
  }

  return (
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
                  <p className="max-w-[220px] truncate text-[10px] leading-4 text-[color:var(--muted-foreground)]">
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
                  <p className="text-[10px] leading-tight text-[color:var(--muted-foreground)]">counter {row.counterDays}d</p>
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
  );
}

export function BandarSponsorshipDetailModal({
  open,
  onOpenChange,
  symbol,
  detail,
  loading,
  error,
  asOfDate,
  coverageLabel,
}: BandarSponsorshipDetailModalProps) {
  const row = detail?.row ?? null;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={symbol ? `Focused Symbol • ${symbol}` : "Focused Symbol"}
      description="Drilldown sponsorship lengkap untuk simbol yang dipilih pada filter aktif."
      className="max-w-[1240px]"
    >
      <div className="space-y-4">
        {loading ? (
          <Panel tone="muted" className="flex items-center gap-3 p-4">
            <LoaderCircle className="h-4 w-4 animate-spin text-[color:var(--brand-strong)]" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[color:var(--foreground)]">Memuat detail sponsorship</p>
              <p className="text-xs text-[color:var(--muted-foreground)]">Mengambil narrative, timeline, tier ladder, footprint, dan cohorts.</p>
            </div>
          </Panel>
        ) : null}

        {error ? <Alert tone="error" title="Detail simbol gagal dimuat" description={error} /> : null}

        {!loading && !error && !detail ? (
          <Alert
            tone="warning"
            title="Detail simbol belum tersedia"
            description="Coba refresh, perluas filter aktif, atau pilih simbol lain dari tabel."
          />
        ) : null}

        {detail && row ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge>{detail.stockSymbol}</Badge>
              {row.stockName ? <Badge variant="shell">{row.stockName}</Badge> : null}
              {asOfDate ? <Badge variant="shell">As of {formatDateLabel(asOfDate)}</Badge> : null}
              <Badge variant="shell">{coverageLabel}</Badge>
              <Badge variant="shell">{detail.timeline.length} sesi</Badge>
              <Badge variant="success">Rank {row.rankScore}</Badge>
            </div>

            <div className="max-h-[72vh] space-y-4 overflow-y-auto pr-1">
              <Panel className="p-5">
                <DetailOverview detail={detail} />
              </Panel>

              <SectionBlock
                eyebrow="Timeline"
                title="Recent Sponsorship Timeline"
                description="Baca persistensi sponsorship dari sesi ke sesi, lengkap dengan arah bandar, split flow, dan respons harga harian."
              >
                <DetailTimeline detail={detail} />
              </SectionBlock>

              <SectionBlock
                eyebrow="Tier Ladder"
                title="Breakdown Per Tier"
                description="Pecah sponsorship ke T1-T10 supaya terlihat apakah flow benar-benar disokong tier besar atau hanya ramai di tier pinggir."
              >
                <DetailTierLadder detail={detail} />
              </SectionBlock>

              <SectionBlock
                eyebrow="Footprint"
                title="Latest Broker Footprint"
                description="Pisahkan broker yang menyerang dari broker yang hanya menerima flow agar niat support lebih mudah dibaca."
              >
                <DetailFootprint detail={detail} />
              </SectionBlock>

              <SectionBlock
                eyebrow="Cohorts"
                title="Recurring Sponsor Cohorts"
                description="Lihat broker yang konsisten ikut support atau justru menjadi counter selama window analisis aktif."
              >
                <DetailBrokerCohorts detail={detail} />
              </SectionBlock>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
