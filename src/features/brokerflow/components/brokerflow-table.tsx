"use client";

import * as React from "react";
import Link from "next/link";
import type { BrokerflowMatrixRow } from "@/features/brokerflow/types";
import { Panel } from "@/components/ui/panel";
import { getStockAnalysisRoute } from "@/config/routes";
import {
  formatCompactValue,
  formatDateLabel,
  formatSignedPercentage,
  getPercentageTone,
  getValueTone,
} from "@/features/brokerflow/formatters";
import type { BrokerflowFrequencyDirection } from "@/features/brokerflow/types";
import { cn } from "@/lib/cn";

function getAccumulationTrendTone(
  currentValue: number | null | undefined,
  previousValue: number | null | undefined,
) {
  if (currentValue === null || currentValue === undefined || Number.isNaN(currentValue)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (previousValue === null || previousValue === undefined || Number.isNaN(previousValue)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (currentValue > previousValue) {
    return "text-[color:var(--success)]";
  }

  if (currentValue < previousValue) {
    return "text-[color:var(--danger)]";
  }

  return "text-[color:var(--muted-foreground)]";
}

function formatPlainPercentage(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return `${value.toFixed(digits)}%`;
}

function formatPlainNumber(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return value.toFixed(digits);
}

function getFrequencyDirectionBadgeTone(direction: BrokerflowFrequencyDirection | null) {
  if (direction === "ACCUM") {
    return "border-[color:var(--success)]/20 bg-[color:var(--success-soft)] text-[color:var(--success)]";
  }

  if (direction === "DIST") {
    return "border-[color:var(--danger)]/20 bg-[color:var(--danger-soft)] text-[color:var(--danger)]";
  }

  return "border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]";
}

function formatFrequencyDirectionLabel(
  direction: BrokerflowFrequencyDirection | null,
  strength: number | null | undefined,
) {
  if (direction === null || strength === null || strength === undefined || Number.isNaN(strength)) {
    return null;
  }

  const label = direction === "ACCUM" ? "ACC" : direction === "DIST" ? "DST" : "BAL";
  return `${label} ${strength}`;
}

type BrokerflowTableProps = {
  dates: string[];
  rows: BrokerflowMatrixRow[];
  cellMetric: "value" | "ownership" | "transaction" | "accumulation";
  showPriceChange: boolean;
  showFrequencyDirection: boolean;
  showBrokerColumn: boolean;
  onRowSelect?: (row: BrokerflowMatrixRow) => void;
};

function StockIcon({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = React.useState(false);
  const showImage = Boolean(iconUrl) && !failed;

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
      {showImage ? (
        <img
          src={iconUrl ?? ""}
          alt={`${symbol} logo`}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--muted-foreground)]">
          {symbol.slice(0, 2)}
        </span>
      )}
    </div>
  );
}

export function BrokerflowTable({
  dates,
  rows,
  cellMetric,
  showPriceChange,
  showFrequencyDirection,
  showBrokerColumn,
  onRowSelect,
}: BrokerflowTableProps) {
  const showAccumulationCumulative = cellMetric === "accumulation";
  const showTransactionCumulative = cellMetric === "transaction";

  return (
    <Panel className="overflow-hidden">
      <div className="overflow-auto">
        <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-[color:var(--surface)]">
            <tr>
              {showBrokerColumn ? (
                <th className="sticky left-0 z-30 border-b border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Broker
                </th>
              ) : null}
              <th
                className={cn(
                  "z-30 border-b border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]",
                  showBrokerColumn ? "sticky left-[180px]" : "sticky left-0",
                )}
              >
                Emitent
              </th>
              {dates.map((date) => (
                <th
                  key={date}
                  className="min-w-[116px] border-b border-[color:var(--border)] px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]"
                >
                  {formatDateLabel(date)}
                </th>
              ))}
              <th className="min-w-[120px] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Total Net
              </th>
              <th className="min-w-[112px] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Cum Own
              </th>
              {showAccumulationCumulative ? (
                <th className="min-w-[124px] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Cum Accum
                </th>
              ) : null}
              {showTransactionCumulative ? (
                <th className="min-w-[112px] border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Cum Trx
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={
                    dates.length +
                    (showBrokerColumn
                      ? 4 +
                      (showAccumulationCumulative ? 1 : 0) +
                      (showTransactionCumulative ? 1 : 0)
                      : 3 +
                      (showAccumulationCumulative ? 1 : 0) +
                      (showTransactionCumulative ? 1 : 0))
                  }
                  className="px-4 py-12 text-center text-sm text-[color:var(--muted-foreground)]"
                >
                  Tidak ada data brokerflow untuk window dan filter yang aktif.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const clickable = Boolean(row.brokerCode && onRowSelect);
                const latestAccumulationValue =
                  dates.length > 0
                    ? row.dates[dates[dates.length - 1]]?.accumulationOwnershipPercentage ?? null
                    : null;
                const previousAccumulationValue =
                  dates.length > 1
                    ? row.dates[dates[dates.length - 2]]?.accumulationOwnershipPercentage ?? null
                    : null;

                return (
                  <tr
                    key={`${row.brokerCode ?? "__stock__"}-${row.stockSymbol}`}
                    className={cn(
                      "border-b border-[color:var(--border)]/70 transition-colors",
                      clickable && "cursor-pointer hover:bg-[color:var(--surface-subtle)]",
                    )}
                    onClick={() => {
                      if (clickable) {
                        onRowSelect?.(row);
                      }
                    }}
                  >
                    {showBrokerColumn ? (
                      <td className="sticky left-0 z-10 border-r border-[color:var(--border)]/70 bg-[color:var(--surface)] px-4 py-3 align-middle">
                        <div className="space-y-0.5">
                          <p className="font-mono text-sm font-semibold text-[color:var(--foreground)]">
                            {row.brokerCode}
                          </p>
                          <p className="max-w-[140px] truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                            {row.brokerName ?? "Broker name unavailable"}
                          </p>
                        </div>
                      </td>
                    ) : null}
                    <td
                      className={cn(
                        "z-10 border-r border-[color:var(--border)]/70 bg-[color:var(--surface)] px-4 py-3 align-middle",
                        showBrokerColumn ? "sticky left-[180px]" : "sticky left-0",
                      )}
                    >
                      <Link
                        href={getStockAnalysisRoute(row.stockSymbol)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 rounded-2xl transition hover:opacity-88"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <StockIcon symbol={row.stockSymbol} iconUrl={row.stockIconUrl} />
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-mono text-sm font-semibold text-[color:var(--foreground)]">
                            {row.stockSymbol}
                          </p>
                          <p className="max-w-[180px] truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
                            {row.stockName ?? "Stock name unavailable"}
                          </p>
                        </div>
                      </Link>
                    </td>
                    {dates.map((date, index) => {
                      const cell = row.dates[date];
                      const previousDate = index > 0 ? dates[index - 1] : null;
                      const previousCell = previousDate ? row.dates[previousDate] : null;
                      const netValue = cell?.netValue ?? "0";
                      const ownershipChangePercentage = cell?.ownershipChangePercentage ?? null;
                      const accumulationOwnershipPercentage =
                        cell?.accumulationOwnershipPercentage ?? null;
                      const previousAccumulationOwnershipPercentage =
                        previousCell?.accumulationOwnershipPercentage ?? null;
                      const transactionLotSharePercentage =
                        cell?.transactionLotSharePercentage ?? null;
                      const priceChangePercentage = cell?.priceChangePercentage ?? null;
                      const frequencyDirection = cell?.frequencyDirection ?? null;
                      const frequencyStrength = cell?.frequencyStrength ?? null;
                      const frequencyLabel = formatFrequencyDirectionLabel(
                        frequencyDirection,
                        frequencyStrength,
                      );
                      const showOwnership = cellMetric === "ownership";
                      const showAccumulation = cellMetric === "accumulation";
                      const showTransaction = cellMetric === "transaction";
                      const cellHeightClass =
                        showPriceChange && showFrequencyDirection
                          ? "min-h-[58px]"
                          : showPriceChange || showFrequencyDirection
                            ? "min-h-[46px]"
                            : "min-h-[38px]";

                      return (
                        <td key={date} className="px-3 py-3 text-right align-middle">
                          <div className={cn("flex flex-col items-end justify-center gap-0.5", cellHeightClass)}>
                            {showFrequencyDirection && frequencyLabel ? (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em]",
                                  getFrequencyDirectionBadgeTone(frequencyDirection),
                                )}
                              >
                                {frequencyLabel}
                              </span>
                            ) : null}
                            {showPriceChange ? (
                              <span
                                className={cn(
                                  "text-[10px] font-medium",
                                  getPercentageTone(priceChangePercentage),
                                )}
                              >
                                {formatSignedPercentage(priceChangePercentage, 1)}
                              </span>
                            ) : null}
                            {showOwnership ? (
                              <span
                                className={cn(
                                  "text-sm font-semibold",
                                  getPercentageTone(ownershipChangePercentage),
                                )}
                              >
                                {formatPlainNumber(ownershipChangePercentage, 2)}
                              </span>
                            ) : showAccumulation ? (
                              <span
                                className={cn(
                                  "text-sm font-semibold",
                                  getAccumulationTrendTone(
                                    accumulationOwnershipPercentage,
                                    previousAccumulationOwnershipPercentage,
                                  ),
                                )}
                              >
                                {formatPlainNumber(accumulationOwnershipPercentage, 2)}
                              </span>
                            ) : showTransaction ? (
                              <span
                                className={cn(
                                  "text-sm font-semibold",
                                  getPercentageTone(transactionLotSharePercentage),
                                )}
                              >
                                {formatPlainNumber(transactionLotSharePercentage, 2)}
                              </span>
                            ) : (
                              <span className={cn("text-sm font-semibold", getValueTone(netValue))}>
                                {formatCompactValue(netValue)}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="bg-[color:var(--surface-subtle)] px-4 py-3 text-right align-middle">
                      <span className={cn("text-sm font-bold", getValueTone(row.totalNetValue))}>
                        {formatCompactValue(row.totalNetValue)}
                      </span>
                    </td>
                    <td className="bg-[color:var(--surface-subtle)] px-4 py-3 text-right align-middle">
                      <span
                        className={cn(
                          "text-sm font-bold",
                          getPercentageTone(row.cumulativeOwnershipPercentage),
                        )}
                      >
                        {formatSignedPercentage(row.cumulativeOwnershipPercentage, 2)}
                      </span>
                    </td>
                    {showAccumulationCumulative ? (
                      <td className="bg-[color:var(--surface-subtle)] px-4 py-3 text-right align-middle">
                        <span
                          className={cn(
                            "text-sm font-bold",
                            getAccumulationTrendTone(
                              latestAccumulationValue,
                              previousAccumulationValue,
                            ),
                          )}
                        >
                          {formatPlainPercentage(row.cumulativeAccumulationOwnershipPercentage, 2)}
                        </span>
                      </td>
                    ) : null}
                    {showTransactionCumulative ? (
                      <td className="bg-[color:var(--surface-subtle)] px-4 py-3 text-right align-middle">
                        <span
                          className={cn(
                            "text-sm font-bold",
                            getPercentageTone(row.cumulativeTransactionLotSharePercentage),
                          )}
                        >
                          {formatSignedPercentage(row.cumulativeTransactionLotSharePercentage, 2)}
                        </span>
                      </td>
                    ) : null}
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
