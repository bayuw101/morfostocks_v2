"use client";

import * as React from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CandlestickChart,
  Factory,
  Landmark,
  Sigma,
  TrendingUp,
  Waves,
} from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { MetricCard } from "@/components/ui/metric-card";
import { Panel } from "@/components/ui/panel";
import { appRoutes } from "@/config/routes";
import {
  formatCompactNumber,
  formatDateLabel,
  formatPrice,
  formatSignedPercentage,
  getScoreTone,
  getValueTone,
} from "@/features/stock-detail/formatters";
import { analyzeTechnicalSnapshot } from "@/features/stock-detail/technical-analysis";
import { StockBrokerStudyPanel } from "@/features/stock-detail/components/stock-broker-study-panel";
import { StockTechnicalChart } from "@/features/stock-detail/components/stock-technical-chart";
import type { StockDetailSnapshot } from "@/features/stock-detail/types";
import { cn } from "@/lib/cn";

type StockDetailWorkspaceProps = {
  initialData: StockDetailSnapshot;
};

function getPreferredStockIconUrl(symbol: string, iconUrl: string | null) {
  const normalized = iconUrl?.trim();
  if (normalized) {
    return normalized;
  }

  return `https://assets.stockbit.com/logos/companies/${symbol}.png`;
}

function StockLogo({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = React.useState(false);
  const resolvedIconUrl = React.useMemo(
    () => getPreferredStockIconUrl(symbol, iconUrl),
    [iconUrl, symbol],
  );
  const showImage = Boolean(resolvedIconUrl) && !failed;

  return (
    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
      {showImage ? (
        <img
          src={resolvedIconUrl}
          alt={`${symbol} logo`}
          className="h-full w-full object-cover"
          loading="eager"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-lg font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          {symbol.slice(0, 2)}
        </span>
      )}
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
    <div className="space-y-4">
      {/* 1. Master Header Control Bar */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-6 py-5">
        <div className="flex items-center gap-5">
          <Link
            href={appRoutes.stockAnalysisBase}
            className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] transition hover:bg-[color:var(--surface-subtle)] hover:text-[color:var(--foreground)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <StockLogo symbol={initialData.stock.symbol} iconUrl={initialData.stock.iconUrl} />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <h1 className="font-mono text-3xl font-bold tracking-tight text-[color:var(--foreground)]">
                {initialData.stock.symbol}
              </h1>
              {technicalSnapshot ? (
                <Badge
                  variant={technicalSnapshot.status === "Good Entry" ? "success" : "default"}
                  className="mb-1 uppercase tracking-[0.12em] text-[10px]"
                >
                  {technicalSnapshot.status}
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-sm text-[color:var(--muted-foreground)]">
              <span>{initialData.stock.name ?? "TBD"}</span>
              <span className="opacity-50">•</span>
              {initialData.stock.sector ? <span>{initialData.stock.sector}</span> : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div className="flex flex-col lg:items-end">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Last Price
            </p>
            <div className="mt-1 flex items-center gap-3">
              <span className="font-mono text-2xl font-bold text-[color:var(--foreground)]">
                {formatPrice(initialData.overview.latestPrice)}
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-semibold",
                  getValueTone(initialData.overview.dayChangePercentage),
                  (initialData.overview.dayChangePercentage ?? 0) >= 0 ? "bg-emerald-500/10" : "bg-rose-500/10"
                )}
              >
                {formatSignedPercentage(initialData.overview.dayChangePercentage, 2)}
              </span>
            </div>
          </div>
          <div className="flex flex-col border-l border-[color:var(--border)] pl-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Volume
            </p>
            <span className="mt-1 font-mono text-xl font-bold text-[color:var(--foreground)]">
              {formatCompactNumber(initialData.overview.volume)}
            </span>
          </div>
          <div className="flex flex-col border-l border-[color:var(--border)] pl-8">
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Net Foreign
              </p>
              {initialData.coverage.latestOhlcDate ? (
                <span className="rounded bg-[color:var(--surface)] px-1.5 py-0.5 text-[9px] text-[color:var(--muted-foreground)]">
                  {formatDateLabel(initialData.coverage.latestOhlcDate)}
                </span>
              ) : null}
            </div>
            <span
              className={cn(
                "mt-1 font-mono text-xl font-bold",
                getValueTone(initialData.overview.netForeign),
              )}
            >
              {formatCompactNumber(initialData.overview.netForeign)}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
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
        <div className="relative min-h-[640px] xl:min-h-0">
          <div className="h-full w-full xl:absolute xl:inset-0">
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

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
        <div className="space-y-4">
          <Panel className="p-5">
            <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Fundamental Snapshot
              </p>
              <p className="text-sm text-[color:var(--muted-foreground)]">
                Diambil dari key stats current hasil collector fundamental V2.
              </p>
            </div>
            {initialData.fundamental?.marketCap ? (
              <Badge variant="default">{initialData.fundamental.marketCap}</Badge>
            ) : null}
          </div>

          {initialData.fundamental ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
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
                  <p className="mt-3 text-lg font-semibold text-[color:var(--foreground)]">
                    {item.value ?? "-"}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-[22px] border border-dashed border-[color:var(--border)] px-4 py-6 text-sm text-[color:var(--muted-foreground)]">
              Belum ada fundamental snapshot untuk symbol ini.
            </div>
          )}

          {scoreCards.length > 0 ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {scoreCards.map((card) => {
                const tone = getScoreTone(card.color);

                return (
                  <div
                    key={card.label}
                    className={cn(
                      "rounded-[22px] border px-4 py-4",
                      tone.border,
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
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
                          <span className="font-mono font-semibold text-[color:var(--foreground)]">
                            {metric.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Latest Trade Flow
            </p>
            {initialData.latestTradeFlow ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-4">
                  <p className="text-sm font-semibold text-[color:var(--foreground)]">
                    {formatDateLabel(initialData.latestTradeFlow.date)}
                  </p>
                  <p className="mt-1 text-xs text-[color:var(--muted-foreground)]">
                    Direction {initialData.latestTradeFlow.direction}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <div className="rounded-[22px] border border-[color:var(--border)] px-4 py-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                      Total Net
                    </p>
                    <p className={cn("mt-2 text-lg font-semibold", getValueTone(initialData.latestTradeFlow.totalNetValue))}>
                      {formatCompactNumber(Number(initialData.latestTradeFlow.totalNetValue))}
                    </p>
                    <p className="mt-1 text-xs text-[color:var(--muted-foreground)]">
                      Lot {formatCompactNumber(Number(initialData.latestTradeFlow.totalNetLot))}
                    </p>
                  </div>
                  <div className="rounded-[22px] border border-[color:var(--border)] px-4 py-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                      Big Player
                    </p>
                    <p className={cn("mt-2 text-lg font-semibold", getValueTone(initialData.latestTradeFlow.bigplayerNetValue))}>
                      {formatCompactNumber(Number(initialData.latestTradeFlow.bigplayerNetValue))}
                    </p>
                    <p className="mt-1 text-xs text-[color:var(--muted-foreground)]">
                      Share {initialData.latestTradeFlow.bigplayerSharePct.toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-[22px] border border-[color:var(--border)] px-4 py-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                      Retail
                    </p>
                    <p className={cn("mt-2 text-lg font-semibold", getValueTone(initialData.latestTradeFlow.retailNetValue))}>
                      {formatCompactNumber(Number(initialData.latestTradeFlow.retailNetValue))}
                    </p>
                    <p className="mt-1 text-xs text-[color:var(--muted-foreground)]">
                      Share {initialData.latestTradeFlow.retailSharePct.toFixed(1)}%
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-[22px] border border-dashed border-[color:var(--border)] px-4 py-6 text-sm text-[color:var(--muted-foreground)]">
                Trade flow belum tersedia untuk symbol ini di window data sekarang.
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
