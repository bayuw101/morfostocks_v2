"use client";

import * as React from "react";
import { LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { Panel } from "@/components/ui/panel";
import { DateStepper } from "@/components/ui/date-stepper";
import { formatCompactNumber, formatDateLabel, getValueTone } from "@/features/stock-detail/formatters";
import { resolveFrequencyPressure } from "@/features/stock-detail/frequency-pressure";
import type { StockDetailBrokerHistoryDay } from "@/features/stock-detail/types";
import { cn } from "@/lib/cn";

type StockBrokerStudyPanelProps = {
  brokers: StockDetailBrokerHistoryDay[];
  brokerScope: "all" | "foreign";
  onBrokerScopeChange: (next: "all" | "foreign") => void;
  selectedBroker: string | null;
  loadingBrokerCode: string | null;
  isBrokerSelectionPending: boolean;
  onSelectBroker: (brokerCode: string | null) => void;
};

export function StockBrokerStudyPanel({
  brokers,
  brokerScope,
  onBrokerScopeChange,
  selectedBroker,
  loadingBrokerCode,
  isBrokerSelectionPending,
  onSelectBroker,
}: StockBrokerStudyPanelProps) {
  const minDate = brokers[0]?.date ?? "";
  const maxDate = brokers.at(-1)?.date ?? "";
  const [selectedDate, setSelectedDate] = React.useState<string>(maxDate);

  React.useEffect(() => {
    setSelectedDate(maxDate);
  }, [maxDate]);

  const dailyData = React.useMemo(() => {
    return brokers.find((day) => day.date === selectedDate) ?? null;
  }, [brokers, selectedDate]);

  const { buyers, sellers, maxMagnitude } = React.useMemo(() => {
    if (!dailyData) {
      return {
        buyers: [] as Array<{ code: string; value: number }>,
        sellers: [] as Array<{ code: string; value: number }>,
        maxMagnitude: 1,
      };
    }

    const entries = Object.entries(dailyData.brokerValues)
      .map(([code, value]) => ({ code, value }))
      .filter((entry) => entry.code !== "total_net");
    const buyers = entries.filter((entry) => entry.value > 0).sort((left, right) => right.value - left.value);
    const sellers = entries.filter((entry) => entry.value < 0).sort((left, right) => left.value - right.value);
    const maxMagnitude = Math.max(
      1,
      ...buyers.map((entry) => entry.value),
      ...sellers.map((entry) => Math.abs(entry.value)),
    );

    return { buyers, sellers, maxMagnitude };
  }, [dailyData]);

  const visibleBrokerCount = buyers.length + sellers.length;
  const pressure = React.useMemo(
    () =>
      resolveFrequencyPressure(
        dailyData?.totalBuyFrequency ?? 0,
        dailyData?.totalSellFrequency ?? 0,
      ),
    [dailyData],
  );
  const pressureFillWidth = `${Math.max(0, Math.min(50, pressure.edgeRatio * 50))}%`;
  const pressureAccentClass =
    pressure.dominantSide === "accum"
      ? "text-emerald-600"
      : pressure.dominantSide === "dist"
        ? "text-rose-600"
        : "text-[color:var(--foreground)]";
  const pressureBadgeClass =
    pressure.dominantSide === "accum"
      ? "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20"
      : pressure.dominantSide === "dist"
        ? "bg-rose-500/10 text-rose-600 ring-rose-500/20"
        : "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] ring-[color:var(--border)]";

  return (
    <Panel className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-[color:var(--border)] px-5 py-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Broker Study
            </p>
            <p className="text-sm font-semibold text-[color:var(--foreground)]">
              {formatDateLabel(selectedDate)}
            </p>
          </div>
          <Badge variant="default" className="tracking-[0.14em]">
            {dailyData ? `${visibleBrokerCount} broker` : "No data"}
          </Badge>
        </div>
        <div className="mt-4 grid gap-3">
          <DateStepper
            value={selectedDate}
            min={minDate}
            max={maxDate}
            onChange={(val) => setSelectedDate(val)}
            formatDisplay={formatDateLabel}
          />
          <MiniTabs
            value={brokerScope}
            defaultValue="all"
            onValueChange={(val) => onBrokerScopeChange(val as "all" | "foreign")}
          >
            <MiniTabsList className="grid w-full grid-cols-2">
              <MiniTabsTrigger value="all">All Investors</MiniTabsTrigger>
              <MiniTabsTrigger value="foreign">Foreign Only</MiniTabsTrigger>
            </MiniTabsList>
          </MiniTabs>
        </div>
      </div>

      <div className="grid grid-cols-2 border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
        <div className="border-r border-[color:var(--border)] px-4 py-2.5 text-center">Buy</div>
        <div className="px-4 py-2.5 text-center">Sell</div>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-2 divide-x divide-[color:var(--border)]">
        {[
          { side: "buy", rows: buyers },
          { side: "sell", rows: sellers },
        ].map((section) => (
          <div key={section.side} className="min-h-0 overflow-y-auto">
            {section.rows.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[color:var(--muted-foreground)]">
                No activity
              </div>
            ) : (
              section.rows.map((row) => {
                const active = selectedBroker === row.code;
                const isLoading = isBrokerSelectionPending && loadingBrokerCode === row.code;
                const magnitudeRatio = Math.abs(row.value) / maxMagnitude;
                const magnitude = `${Math.max(14, Math.min(86, magnitudeRatio * 100))}%`;

                return (
                  <button
                    key={`${section.side}-${row.code}`}
                    type="button"
                    onClick={() => onSelectBroker(active ? null : row.code)}
                    className={cn(
                      "relative flex w-full cursor-pointer items-center justify-between gap-3 overflow-hidden border-b border-[color:var(--border)] px-4 py-3 text-left transition-colors",
                      isLoading && "animate-pulse",
                      active
                        ? section.side === "buy"
                          ? "bg-emerald-500/10 ring-1 ring-inset ring-emerald-500/20"
                          : "bg-rose-500/10 ring-1 ring-inset ring-rose-500/20"
                        : "hover:bg-[color:var(--surface-subtle)]",
                    )}
                    >
                    {!active ? (
                      <span
                        aria-hidden
                        className={cn(
                          "pointer-events-none absolute inset-y-1",
                          section.side === "buy"
                            ? "left-1 bg-emerald-300/10"
                            : "right-1 bg-rose-300/10",
                        )}
                        style={{
                          width: magnitude,
                        }}
                      />
                    ) : null}
                    <div className="relative z-10 flex min-w-0 items-center gap-2">
                      {isLoading ? (
                        <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-[color:var(--muted-foreground)]" />
                      ) : null}
                      <span className="shrink-0 font-mono text-sm font-semibold">
                        {row.code}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "relative z-10 rounded-full px-1.5 py-0.5 text-right text-xs font-bold backdrop-blur-[1px]",
                        getValueTone(row.value),
                      )}
                    >
                      {formatCompactNumber(row.value)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-2">
        <div className=" rounded-[16px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-3">
            <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em]">
              <span className="text-rose-500">DST</span>
              <span className="text-[color:var(--muted-foreground)]">{pressure.edgePct.toFixed(1)}%</span>
              <span className="text-emerald-500">ACC</span>
            </div>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-[color:var(--border)]/70">
              <span className="absolute inset-y-0 left-1/2 w-px bg-[color:var(--surface)]/90" />
              {pressure.dominantSide === "accum" ? (
                <span
                  className="absolute inset-y-0 left-1/2 rounded-r-full bg-emerald-500/85"
                  style={{ width: pressureFillWidth }}
                />
              ) : null}
              {pressure.dominantSide === "dist" ? (
                <span
                  className="absolute inset-y-0 right-1/2 rounded-l-full bg-rose-500/85"
                  style={{ width: pressureFillWidth }}
                />
              ) : null}
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
              <span>Buy {formatCompactNumber(pressure.buyFrequency)}</span>
              <span>{pressure.label}</span>
              <span>Sell {formatCompactNumber(pressure.sellFrequency)}</span>
            </div>
          </div>
      </div>
    </Panel>
  );
}
