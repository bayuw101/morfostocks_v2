"use client";

import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { StockAvatar } from "@/components/ui/stock-avatar";
import { getStockAnalysisRoute } from "@/config/routes";
import {
  formatCompactNumber,
  formatMultiple,
  formatPercent,
  formatPrice,
  formatScore,
  getGradeBadgeClass,
  getGradeDotClass,
  getGradeLabel,
  getRiskTone,
  getScoreBandClass,
} from "@/features/fundamental/formatters";
import type { FundamentalLens, FundamentalScreenerRow } from "@/features/fundamental/types";
import { cn } from "@/lib/cn";

type FundamentalTableProps = {
  rows: FundamentalScreenerRow[];
  lens: FundamentalLens;
  onRowSelect?: (row: FundamentalScreenerRow) => void;
};

function getFocusLabel(lens: FundamentalLens) {
  if (lens === "value") {
    return "Value";
  }

  if (lens === "quality") {
    return "Quality";
  }

  if (lens === "growth") {
    return "Growth";
  }

  if (lens === "solvency") {
    return "Solvency";
  }

  if (lens === "efficiency") {
    return "Efficiency";
  }

  return "Overall";
}

export function FundamentalTable({ rows, lens, onRowSelect }: FundamentalTableProps) {
  const focusLabel = getFocusLabel(lens);

  return (
    <Panel className="overflow-hidden">
      <div className="overflow-auto">
        <table className="min-w-[1240px] w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[72px]" />
            <col className="w-[210px]" />
            <col className="w-[320px]" />
            <col className="w-[200px]" />
            <col className="w-[180px]" />
            <col className="w-[190px]" />
            <col className="w-[210px]" />
            <col className="w-[170px]" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[color:var(--surface)]">
            <tr>
              {["Rank", "Emitent", "Read", "Scoreboard", "Value", "Quality", "Growth", "Price / Size"].map((label) => (
                <th
                  key={label}
                  className="border-b border-[color:var(--border)] px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-14 text-center text-sm text-[color:var(--muted-foreground)]"
                >
                  Tidak ada saham yang cocok dengan filter fundamental yang aktif.
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr
                  key={row.symbol}
                  className="cursor-pointer border-b border-[color:var(--border)]/70 transition-colors hover:bg-[color:var(--surface-subtle)]"
                  onClick={() => onRowSelect?.(row)}
                >
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-1">
                      <p className="font-mono text-sm font-semibold text-[color:var(--foreground)]">
                        #{index + 1}
                      </p>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-[0.02em]",
                          getGradeBadgeClass(row.grade),
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", getGradeDotClass(row.grade))} />
                        {getGradeLabel(row.grade)}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <Link
                      href={getStockAnalysisRoute(row.symbol)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(event) => event.stopPropagation()}
                      className="flex items-center gap-3 rounded-2xl transition hover:opacity-85"
                    >
                      <StockAvatar symbol={row.symbol} iconUrl={row.iconUrl} />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-semibold text-[color:var(--foreground)]">
                          {row.symbol}
                        </p>
                        <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                          {row.stockName ?? row.sector ?? "Nama emitent belum tersedia"}
                        </p>
                      </div>
                    </Link>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        {row.headline}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        {row.summary}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        <span className={cn("font-mono", getScoreBandClass(row.overallScore))}>
                          Overall {formatScore(row.overallScore)}
                        </span>
                        <span className="mx-1.5 text-[color:var(--border-strong)]">•</span>
                        <span className={cn("font-mono", getScoreBandClass(lens === "overall" ? row.overallScore : lens === "value" ? row.valueScore : lens === "quality" ? row.qualityScore : lens === "growth" ? row.growthScore : lens === "solvency" ? row.solvencyScore : row.efficiencyScore))}>
                          {focusLabel} {formatScore(lens === "overall" ? row.overallScore : lens === "value" ? row.valueScore : lens === "quality" ? row.qualityScore : lens === "growth" ? row.growthScore : lens === "solvency" ? row.solvencyScore : row.efficiencyScore)}
                        </span>
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        Value {formatScore(row.valueScore)} • Quality {formatScore(row.qualityScore)} • Growth {formatScore(row.growthScore)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className={cn("truncate text-sm font-semibold", getRiskTone(row.marginOfSafetyPct))}>
                        Diskon {row.marginOfSafetyPct !== null ? formatPercent(row.marginOfSafetyPct, 1) : "-"}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        PER {formatMultiple(row.per)} • PBV {formatMultiple(row.pbv)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        ROE {formatPercent(row.roe)} • NPM {formatPercent(row.npm)}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        DER {formatMultiple(row.der)} • CR {formatMultiple(row.currentRatio)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        Revenue {formatPercent(row.revenueGrowth)} • NI {formatPercent(row.netIncomeGrowth)}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        Asset {formatMultiple(row.assetTurnover)} • Inv {formatMultiple(row.inventoryTurnover)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        Harga {formatPrice(row.latestPrice)} • {row.marketCapLabel ?? formatCompactNumber(row.marketCapValue)}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        FF {row.freeFloatLabel ?? "-"} • data {formatScore(row.dataCompleteness)}%
                      </p>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
