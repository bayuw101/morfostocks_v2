"use client";

import { Panel } from "@/components/ui/panel";
import { StockAvatar } from "@/components/ui/stock-avatar";
import Link from "next/link";
import { getStockAnalysisRoute } from "@/config/routes";
import {
  formatCompactNumber,
  formatPrice,
  formatSignedPercentage,
  getTechnicalStatusBadgeClass,
  getTechnicalStatusDotClass,
  getValueTone,
} from "@/features/stock-detail/formatters";
import type { TechnicalScreenerRow } from "@/features/stock-detail/technical-screener";
import { cn } from "@/lib/cn";

type TechnicalAnalysisTableProps = {
  rows: TechnicalScreenerRow[];
};

function getTrendClass(trend: TechnicalScreenerRow["trend"]) {
  if (trend === "Bullish") {
    return "text-emerald-600";
  }

  if (trend === "Bearish") {
    return "text-rose-600";
  }

  return "text-[color:var(--muted-foreground)]";
}

export function TechnicalAnalysisTable({ rows }: TechnicalAnalysisTableProps) {
  return (
    <Panel className="overflow-hidden">
      <div className="overflow-auto">
        <table className="min-w-[1260px] w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[72px]" />
            <col className="w-[200px]" />
            <col className="w-[310px]" />
            <col className="w-[205px]" />
            <col className="w-[195px]" />
            <col className="w-[220px]" />
            <col className="w-[210px]" />
            <col className="w-[170px]" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[color:var(--surface)]">
            <tr>
              {["Rank", "Emitent", "Setup Read", "Scoreboard", "Momentum", "Structure", "Flow", "Price"].map((label) => (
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
                  Tidak ada setup teknikal yang cocok dengan filter aktif.
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr
                  key={row.symbol}
                  className="border-b border-[color:var(--border)]/70 transition-colors hover:bg-[color:var(--surface-subtle)]"
                >
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-1">
                      <p className="font-mono text-sm font-semibold text-[color:var(--foreground)]">
                        #{index + 1}
                      </p>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-[0.02em]",
                          getTechnicalStatusBadgeClass(row.status),
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", getTechnicalStatusDotClass(row.status))} />
                        {row.status}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <Link
                      href={getStockAnalysisRoute(row.symbol)}
                      target="_blank"
                      rel="noreferrer"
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
                        Skor {row.score}
                        <span className="mx-1.5 text-[color:var(--border-strong)]">•</span>
                        <span className={cn(getTrendClass(row.trend))}>{row.trend}</span>
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        {row.setupLabel} • {row.signals.slice(0, 2).join(" • ") || "Belum ada signal dominan"}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        RSI {row.rsi !== null ? row.rsi.toFixed(1) : "-"}
                        <span className="mx-1.5 text-[color:var(--border-strong)]">•</span>
                        MACD {row.macdHist !== null ? row.macdHist.toFixed(2) : "-"}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        Volume spike {row.volumeSpike !== null ? `${row.volumeSpike.toFixed(1)}x` : "-"} • BB {row.bbPosition !== null ? row.bbPosition.toFixed(2) : "-"}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        S {formatPrice(row.support)}
                        <span className="mx-1.5 text-[color:var(--border-strong)]">•</span>
                        R {formatPrice(row.resistance)}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        {row.distanceToSupportPct !== null ? `${row.distanceToSupportPct.toFixed(1)}% ke support` : "-"}
                        <span className="mx-1">•</span>
                        {row.distanceToResistancePct !== null ? `${row.distanceToResistancePct.toFixed(1)}% ke resistance` : "-"}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className={cn("truncate text-sm font-semibold", getValueTone(row.netForeign))}>
                        {row.flowLabel}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        Foreign {formatCompactNumber(row.netForeign)} • Value {formatCompactNumber(row.value)}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[color:var(--foreground)]">
                        {formatPrice(row.latestPrice)}
                        <span className="mx-1.5 text-[color:var(--border-strong)]">•</span>
                        {formatSignedPercentage(row.changePct, 2)}
                      </p>
                      <p className="truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                        {row.latestDate} • Vol {formatCompactNumber(row.volume)}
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
