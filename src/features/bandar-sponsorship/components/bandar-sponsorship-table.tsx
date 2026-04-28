"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { getStockAnalysisRoute } from "@/config/routes";
import type { BandarSponsorshipDirection, BandarSponsorshipRow } from "@/features/bandar-sponsorship/types";
import {
  formatCompactValue,
  formatFullValue,
  formatSignedPercentage,
  getPercentageTone,
  getValueTone,
} from "@/features/brokerflow/formatters";

type BandarSponsorshipTableProps = {
  rows: BandarSponsorshipRow[];
  selectedSymbol: string | null;
  onRowSelect: (symbol: string) => void;
};

function StockIcon({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = React.useState(false);
  const showImage = Boolean(iconUrl) && !failed;

  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
      {showImage ? (
        <Image
          src={iconUrl ?? ""}
          alt={`${symbol} logo`}
          width={32}
          height={32}
          unoptimized
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[color:var(--muted-foreground)]">
          {symbol.slice(0, 2)}
        </span>
      )}
    </div>
  );
}

function getScoreTone(value: number) {
  if (value >= 72) return "text-[color:var(--success)]";
  if (value <= 44) return "text-[color:var(--danger)]";
  return "text-[color:var(--foreground)]";
}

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

function getPriorityLabel(row: BandarSponsorshipRow) {
  if (row.rankScore >= 80 && row.trapRiskScore <= 20) return "High Conv.";
  if (row.sponsorDirection === "DIST" && row.rankScore >= 72) return "Dist. Alert";
  if (row.trapRiskScore >= 35) return "Trap Watch";
  if (row.rankScore >= 65) return "Developing";
  return "Early";
}

function getPriorityClasses(row: BandarSponsorshipRow) {
  if (row.rankScore >= 80 && row.trapRiskScore <= 20) {
    return "bg-[color:var(--success-soft)] text-[color:var(--success)]";
  }
  if (row.sponsorDirection === "DIST" && row.rankScore >= 72) {
    return "bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  }
  if (row.trapRiskScore >= 35) {
    return "bg-[color:var(--warning-soft)] text-[color:var(--warning)]";
  }
  return "bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]";
}

function getPrimaryNarrative(row: BandarSponsorshipRow) {
  if (row.warnings.length > 0) return `Watch: ${row.warnings[0]}`;
  if (row.reasons.length > 0) return row.reasons[0];
  return row.sponsorDirection === "DIST"
    ? "Bandar side cenderung distribusi."
    : row.sponsorDirection === "ACCUM"
      ? "Bandar side masih akumulasi."
      : "Belum ada narasi sponsorship dominan.";
}

function getShareSplitLabel(row: BandarSponsorshipRow) {
  if (row.shareSplitSource === "reported") return "data asli";
  if (row.shareSplitSource === "normalized") return "estimasi";
  return "belum ada";
}

function getRiskTone(value: number) {
  if (value >= 55) return "text-[color:var(--danger)]";
  if (value >= 35) return "text-[color:var(--warning)]";
  return "text-[color:var(--success)]";
}

function getFlowSummary(row: BandarSponsorshipRow) {
  if (row.bigplayerSharePct >= 60) {
    return `BP dominan ${row.bigplayerSharePct.toFixed(0)}%`;
  }

  if (row.retailSharePct >= 60) {
    return `Crowd dominan ${row.retailSharePct.toFixed(0)}%`;
  }

  return `BP ${row.bigplayerSharePct.toFixed(0)}% vs crowd ${row.retailSharePct.toFixed(0)}%`;
}

function getPriceSummary(row: BandarSponsorshipRow) {
  return `Hari ini ${formatSignedPercentage(row.dayChangePercentage, 2)} • Window ${formatSignedPercentage(row.windowChangePercentage, 1)}`;
}

function getTrapSummary(row: BandarSponsorshipRow) {
  const trapLabel = row.trapRiskScore >= 55
    ? "Trap tinggi"
    : row.trapRiskScore >= 35
      ? "Trap watch"
      : "Trap rendah";

  const concentrationLabel = row.sponsorConcentrationPct >= 45
    ? "sponsor sempit"
    : row.sponsorConcentrationPct >= 25
      ? "cukup terkonsentrasi"
      : "sponsor merata";

  return `${trapLabel} • ${concentrationLabel}`;
}

function getBrokerLine(prefix: string, codes: string[]) {
  if (codes.length === 0) return `${prefix} —`;
  return `${prefix} ${codes.slice(0, 3).join(" • ")}`;
}

function TableHeading({
  title,
  helper,
  align = "left",
  className,
}: {
  title: string;
  helper: string;
  align?: "left" | "right" | "center";
  className?: string;
}) {
  return (
    <th
      className={cn(
        "border-b border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]",
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      <div className="space-y-0.5">
        <p>{title}</p>
        <p className="text-[9px] font-medium normal-case tracking-normal text-[color:var(--muted-foreground)]/80">
          {helper}
        </p>
      </div>
    </th>
  );
}

export function BandarSponsorshipTable({
  rows,
  selectedSymbol,
  onRowSelect,
}: BandarSponsorshipTableProps) {
  return (
    <Panel className="overflow-hidden border-[color:var(--border)] bg-[linear-gradient(180deg,rgba(48,120,255,0.06),transparent_140px),var(--surface)]">
      <div className="border-b border-[color:var(--border)] px-4 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Scanner Board
            </p>
            <h3 className="font-display text-lg font-semibold tracking-tight text-[color:var(--foreground)]">
              Ranked by conviction, flow clarity, and sponsor breadth
            </h3>
            <p className="max-w-3xl text-sm text-[color:var(--muted-foreground)]">
              Setiap kolom diringkas jadi dua baris supaya baca ranking lebih cepat. Klik satu row untuk buka detail lengkap di panel fokus.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="inline-flex rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-1 text-[11px] font-medium text-[color:var(--foreground)]">
              Rank tinggi = sponsorship lebih rapi
            </span>
            <span className="inline-flex rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-1 text-[11px] font-medium text-[color:var(--foreground)]">
              Trap rendah = follow-through lebih sehat
            </span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto xl:max-h-[calc(100vh-14rem)]">
        <table className="w-full min-w-[1320px] table-fixed border-collapse text-sm">
          <colgroup>
            <col style={{ width: "44px" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "11%" }} />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[color:var(--surface)]">
            <tr>
              <th className="sticky left-0 z-30 w-[44px] min-w-[44px] border-b border-[color:var(--border)] bg-[color:var(--surface)] px-2 py-3 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                #
              </th>
              <TableHeading
                title="Emitent"
                helper="symbol dan nama"
                className="sticky left-[44px] z-30 bg-[color:var(--surface)]"
              />
              <TableHeading title="Read" helper="arah dan narasi utama" />
              <TableHeading title="Flow" helper="net BP dan dominasi flow" />
              <TableHeading title="Price" helper="harga dan momentum" align="right" />
              <TableHeading title="Quality" helper="rank akhir dan pembentuk" align="right" />
              <TableHeading title="Risk" helper="trap risk dan breadth" align="right" />
              <TableHeading title="Broker Map" helper="lead sponsor vs counter" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-12 text-center text-sm text-[color:var(--muted-foreground)]"
                >
                  Belum ada kandidat sponsorship yang cocok untuk filter aktif.
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const isSelected = selectedSymbol === row.stockSymbol;
                const baseRowTone = index % 2 === 0 ? "bg-[color:var(--surface)]" : "bg-[color:var(--surface-subtle)]/35";
                const stickyCellTone = isSelected ? "bg-[color:var(--brand-soft)]/45" : baseRowTone;

                return (
                  <tr
                    key={row.stockSymbol}
                    role="button"
                    tabIndex={0}
                    className={cn(
                      "cursor-pointer border-b border-[color:var(--border)]/60 align-top transition-colors",
                      isSelected
                        ? "bg-[color:var(--brand-soft)]/35"
                        : cn(baseRowTone, "hover:bg-[color:var(--surface-subtle)]/75"),
                    )}
                    onClick={() => onRowSelect(row.stockSymbol)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onRowSelect(row.stockSymbol);
                      }
                    }}
                  >
                    <td className={cn("sticky left-0 z-10 border-r border-[color:var(--border)]/50 px-2 py-3.5 text-center align-top", stickyCellTone)}>
                      <span className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums",
                        index < 3
                          ? "bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]"
                          : "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]",
                      )}>
                        {index + 1}
                      </span>
                    </td>

                    <td className={cn("sticky left-[44px] z-10 border-r border-[color:var(--border)]/50 px-3 py-3.5 align-top", stickyCellTone)}>
                      <Link
                        href={getStockAnalysisRoute(row.stockSymbol)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-2.5 transition hover:opacity-80"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <StockIcon symbol={row.stockSymbol} iconUrl={row.stockIconUrl} />
                        <div className="min-w-0 space-y-1">
                          <p className="font-mono text-[13px] font-semibold leading-tight text-[color:var(--foreground)]">
                            {row.stockSymbol}
                          </p>
                          <p className="truncate text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                            {row.stockName ?? "Nama emiten belum tersedia"}
                          </p>
                        </div>
                      </Link>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 overflow-hidden text-[11px] font-medium leading-tight text-[color:var(--foreground)]">
                          <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em]", getDirectionClasses(row.sponsorDirection))}>
                            {getDirectionLabel(row.sponsorDirection)}
                          </span>
                          <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em]", getPriorityClasses(row))}>
                            {getPriorityLabel(row)}
                          </span>
                        </p>
                        <p className="truncate text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                          {getPrimaryNarrative(row)}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5 text-right">
                        <p className={cn("text-[13px] font-semibold leading-tight", getValueTone(row.bigplayerNetValue))}>
                          BP net {formatCompactValue(row.bigplayerNetValue)}
                        </p>
                        <p className="text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                          {getFlowSummary(row)} • {getShareSplitLabel(row)}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5 text-right">
                        <p className="text-[13px] font-semibold leading-tight text-[color:var(--foreground)]">
                          {row.lastPrice ? formatFullValue(Math.round(row.lastPrice)) : "-"}
                        </p>
                        <p className={cn("text-[11px] leading-tight", getPercentageTone(row.windowChangePercentage))}>
                          {getPriceSummary(row)}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5 text-right">
                        <p className={cn("text-[13px] font-semibold leading-tight", getScoreTone(row.rankScore))}>
                          Rank {row.rankScore}{" "}
                          <span className="text-[11px] font-medium text-[color:var(--muted-foreground)]">
                            / dasar {row.sponsorScore}
                          </span>
                        </p>
                        <p className="text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                          Intent {row.intentScore} • Persist {row.persistenceScore} • Spread {row.breadthScore}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5 text-right">
                        <p className={cn("text-[13px] font-semibold leading-tight", getRiskTone(row.trapRiskScore))}>
                          {getTrapSummary(row)}
                        </p>
                        <p className="text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                          Trap {row.trapRiskScore} • {row.sponsorBrokerCount} sponsor • {row.recurringSponsorCount} recurring
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      <div className="space-y-1.5">
                        <p className="truncate text-[11px] font-medium leading-tight text-[color:var(--foreground)]">
                          {getBrokerLine("Lead", row.topSponsorBrokers)}
                        </p>
                        <p className="truncate text-[11px] leading-tight text-[color:var(--muted-foreground)]">
                          {getBrokerLine("Counter", row.topCounterBrokers)}
                        </p>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
