"use client";

import * as React from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { getStockAnalysisRoute } from "@/config/routes";
import type { BandarSponsorshipRow } from "@/features/bandar-sponsorship/types";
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
        <img
          src={iconUrl ?? ""}
          alt={`${symbol} logo`}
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

function getDirectionClasses(direction: BandarSponsorshipRow["sponsorDirection"]) {
  if (direction === "ACCUM") return "bg-[color:var(--success-soft)] text-[color:var(--success)]";
  if (direction === "DIST") return "bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  return "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]";
}

function ScoreBar({ value, max = 100 }: { value: number; max?: number }) {
  const width = Math.max((value / max) * 100, 2);
  const tone = value >= 72 ? "bg-[color:var(--success)]" : value <= 44 ? "bg-[color:var(--danger)]" : "bg-[color:var(--brand)]";

  return (
    <div className="relative mt-0.5 h-[3px] w-full overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
      <div className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: `${width}%` }} />
    </div>
  );
}

function TrapBar({ value }: { value: number }) {
  const width = Math.max((value / 100) * 100, 2);
  const tone = value >= 55 ? "bg-[color:var(--danger)]" : value >= 35 ? "bg-[color:var(--warning)]" : "bg-[color:var(--success)]";

  return (
    <div className="relative mt-0.5 h-[3px] w-full overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
      <div className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: `${width}%` }} />
    </div>
  );
}

export function BandarSponsorshipTable({
  rows,
  selectedSymbol,
  onRowSelect,
}: BandarSponsorshipTableProps) {
  return (
    <Panel className="overflow-hidden">
      <div className="overflow-auto xl:max-h-[calc(100vh-10rem)]">
        <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-[color:var(--surface)]">
            <tr>
              <th className="sticky left-0 z-30 w-[44px] min-w-[44px] border-b border-[color:var(--border)] bg-[color:var(--surface)] px-2 py-2.5 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                #
              </th>
              <th className="sticky left-[44px] z-30 min-w-[190px] border-b border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Emitent
              </th>
              <th className="min-w-[72px] border-b border-[color:var(--border)] px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Rank
              </th>
              <th className="min-w-[130px] border-b border-[color:var(--border)] px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Direction &amp; Flow
              </th>
              <th className="min-w-[96px] border-b border-[color:var(--border)] px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Price
              </th>
              <th className="min-w-[110px] border-b border-[color:var(--border)] px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Scores
              </th>
              <th className="min-w-[64px] border-b border-[color:var(--border)] px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Trap
              </th>
              <th className="min-w-[130px] border-b border-[color:var(--border)] px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Sponsors
              </th>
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

                return (
                  <tr
                    key={row.stockSymbol}
                    className={cn(
                      "cursor-pointer border-b border-[color:var(--border)]/60 transition-colors hover:bg-[color:var(--surface-subtle)]",
                      isSelected && "bg-[color:var(--brand-soft)]/40",
                    )}
                    onClick={() => onRowSelect(row.stockSymbol)}
                  >
                    <td className="sticky left-0 z-10 border-r border-[color:var(--border)]/40 bg-[color:var(--surface)] px-2 py-2 text-center align-middle">
                      <span className="text-[11px] font-semibold tabular-nums text-[color:var(--muted-foreground)]">
                        {index + 1}
                      </span>
                    </td>

                    <td className="sticky left-[44px] z-10 border-r border-[color:var(--border)]/60 bg-[color:var(--surface)] px-3 py-2 align-middle">
                      <Link
                        href={getStockAnalysisRoute(row.stockSymbol)}
                        className="flex items-center gap-2.5 transition hover:opacity-80"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <StockIcon symbol={row.stockSymbol} iconUrl={row.stockIconUrl} />
                        <div className="min-w-0">
                          <p className="font-mono text-[13px] font-semibold leading-tight text-[color:var(--foreground)]">
                            {row.stockSymbol}
                          </p>
                          <p className="max-w-[130px] truncate text-[11px] leading-4 text-[color:var(--muted-foreground)]">
                            {row.stockName ?? "N/A"}
                          </p>
                        </div>
                      </Link>
                    </td>

                    <td className="px-3 py-2 text-right align-middle">
                      <div className="w-14">
                        <p className={cn("text-base font-bold tabular-nums leading-tight", getScoreTone(row.rankScore))}>
                          {row.rankScore}
                        </p>
                        <ScoreBar value={row.rankScore} />
                      </div>
                    </td>

                    <td className="px-3 py-2 align-middle">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] leading-tight", getDirectionClasses(row.sponsorDirection))}>
                            {row.sponsorDirection}
                          </span>
                          <span className="text-[9px] tabular-nums text-[color:var(--muted-foreground)]">
                            B{row.bigplayerSharePct.toFixed(0)}/C{row.retailSharePct.toFixed(0)}
                          </span>
                        </div>
                        <p className={cn("text-[13px] font-semibold leading-tight", getValueTone(row.bigplayerNetValue))}>
                          {formatCompactValue(row.bigplayerNetValue)}
                        </p>
                        <p className={cn("text-[11px] leading-tight", getValueTone(row.retailNetValue))}>
                          Crowd {formatCompactValue(row.retailNetValue)}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-2 text-right align-middle">
                      <p className="text-[13px] font-semibold leading-tight text-[color:var(--foreground)]">
                        {row.lastPrice ? formatFullValue(Math.round(row.lastPrice)) : "-"}
                      </p>
                      <p className={cn("text-[11px] leading-tight", getPercentageTone(row.dayChangePercentage))}>
                        {formatSignedPercentage(row.dayChangePercentage, 2)}
                      </p>
                      <p className={cn("text-[10px] leading-tight", getPercentageTone(row.windowChangePercentage))}>
                        Win {formatSignedPercentage(row.windowChangePercentage, 1)}
                      </p>
                    </td>

                    <td className="px-3 py-2 text-right align-middle">
                      <div className="grid grid-cols-3 gap-1 text-center">
                        <div>
                          <p className={cn("text-[11px] font-bold tabular-nums leading-tight", getScoreTone(row.intentScore))}>
                            {row.intentScore}
                          </p>
                          <p className="text-[8px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Int</p>
                        </div>
                        <div>
                          <p className={cn("text-[11px] font-bold tabular-nums leading-tight", getScoreTone(row.persistenceScore))}>
                            {row.persistenceScore}
                          </p>
                          <p className="text-[8px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Per</p>
                        </div>
                        <div>
                          <p className={cn("text-[11px] font-bold tabular-nums leading-tight", getScoreTone(row.breadthScore))}>
                            {row.breadthScore}
                          </p>
                          <p className="text-[8px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Brd</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-2 text-right align-middle">
                      <div className="w-12">
                        <p className={cn("text-[13px] font-bold tabular-nums leading-tight", row.trapRiskScore >= 55 ? "text-[color:var(--danger)]" : row.trapRiskScore >= 35 ? "text-[color:var(--warning)]" : "text-[color:var(--success)]")}>
                          {row.trapRiskScore}
                        </p>
                        <TrapBar value={row.trapRiskScore} />
                      </div>
                    </td>

                    <td className="px-3 py-2 align-middle">
                      <div className="flex flex-wrap gap-1">
                        {row.topSponsorBrokers.length > 0 ? (
                          row.topSponsorBrokers.slice(0, 3).map((brokerCode) => (
                            <span
                              key={`${row.stockSymbol}-${brokerCode}`}
                              className="inline-flex rounded-full bg-[color:var(--brand-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[color:var(--brand-strong)]"
                            >
                              {brokerCode}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[color:var(--muted-foreground)]">—</span>
                        )}
                        {row.topSponsorBrokers.length > 3 ? (
                          <span className="text-[9px] text-[color:var(--muted-foreground)]">
                            +{row.topSponsorBrokers.length - 3}
                          </span>
                        ) : null}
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
