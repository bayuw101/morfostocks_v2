"use client";

import Link from "next/link";
import { ArrowUpRight, ShieldAlert, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { getStockAnalysisRoute } from "@/config/routes";
import {
  formatCompactNumber,
  formatDateLabel,
  formatMultiple,
  formatPercent,
  formatPrice,
  formatScore,
  getGradeBadgeClass,
  getGradeDotClass,
  getGradeLabel,
  getRiskTone,
  getScoreBandClass,
  getStyleBadgeClass,
  getStyleDotClass,
  getStyleLabel,
} from "@/features/fundamental/formatters";
import type { FundamentalScreenerRow } from "@/features/fundamental/types";
import { cn } from "@/lib/cn";

type FundamentalDetailModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: FundamentalScreenerRow | null;
};

function StatTile({
  label,
  value,
  detail,
  valueClassName,
}: {
  label: string;
  value: string;
  detail: string;
  valueClassName?: string;
}) {
  return (
    <Panel tone="muted" className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
        {label}
      </p>
      <p className={cn("mt-2 font-mono text-2xl font-semibold text-[color:var(--foreground)]", valueClassName)}>
        {value}
      </p>
      <p className="mt-1 text-xs leading-5 text-[color:var(--muted-foreground)]">
        {detail}
      </p>
    </Panel>
  );
}

function ScoreTile({
  label,
  score,
  metrics,
}: {
  label: string;
  score: number;
  metrics: string;
}) {
  return (
    <Panel tone="muted" className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            {label}
          </p>
          <p className="mt-1 truncate text-xs leading-5 text-[color:var(--muted-foreground)]">
            {metrics}
          </p>
        </div>
        <span className={cn("font-mono text-2xl font-semibold", getScoreBandClass(score))}>
          {formatScore(score)}
        </span>
      </div>
    </Panel>
  );
}

function SignalList({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "good" | "risk";
}) {
  const toneClass =
    tone === "good"
      ? "border-emerald-200/70 bg-emerald-500/5"
      : "border-rose-200/70 bg-rose-500/5";

  return (
    <Panel className={cn("p-4", toneClass)}>
      <div className="flex items-center gap-2">
        {tone === "good" ? (
          <Sparkles className="h-4 w-4 text-emerald-600" />
        ) : (
          <ShieldAlert className="h-4 w-4 text-rose-600" />
        )}
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
          {title}
        </p>
      </div>
      <div className="mt-3 space-y-2">
        {items.length === 0 ? (
          <p className="text-sm text-[color:var(--muted-foreground)]">
            Belum ada sinyal dominan.
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item}
              className="rounded-[16px] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--foreground)]"
            >
              {item}
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}

export function FundamentalDetailModal({
  open,
  onOpenChange,
  row,
}: FundamentalDetailModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={row ? `Fundamental Detail • ${row.symbol}` : "Fundamental Detail"}
      description={row?.headline ?? "Drilldown mendalam fundamental per emitent."}
      className="max-w-[1120px]"
    >
      {row ? (
        <div className="max-h-[76vh] overflow-auto pr-1">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{row.symbol}</Badge>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-[0.02em]",
                  getStyleBadgeClass(row.style),
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", getStyleDotClass(row.style))} />
                {getStyleLabel(row.style)}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-[0.02em]",
                  getGradeBadgeClass(row.grade),
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", getGradeDotClass(row.grade))} />
                {getGradeLabel(row.grade)}
              </span>
              {row.snapshotDate ? <Badge variant="shell">Snapshot {formatDateLabel(row.snapshotDate)}</Badge> : null}
              {row.latestPriceDate ? <Badge variant="shell">Price {formatDateLabel(row.latestPriceDate)}</Badge> : null}
              <Link
                href={getStockAnalysisRoute(row.symbol)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[color:var(--border-strong)] bg-[color:var(--surface)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--foreground)] transition-colors hover:bg-[color:var(--surface-subtle)]"
              >
                Technical Analysis
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
              <Panel className="p-5">
                <p className="text-lg font-semibold text-[color:var(--foreground)]">
                  {row.headline}
                </p>
                <p className="mt-2 text-sm leading-6 text-[color:var(--muted-foreground)]">
                  {row.summary}
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                      Overall
                    </p>
                    <p className={cn("mt-2 font-mono text-3xl font-semibold", getScoreBandClass(row.overallScore))}>
                      {formatScore(row.overallScore)}
                    </p>
                  </div>
                  <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                      Value / Quality
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[color:var(--foreground)]">
                      {formatScore(row.valueScore)} / {formatScore(row.qualityScore)}
                    </p>
                  </div>
                  <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                      Growth / Data
                    </p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[color:var(--foreground)]">
                      {formatScore(row.growthScore)} / {formatScore(row.dataCompleteness)}%
                    </p>
                  </div>
                </div>
              </Panel>

              <div className="grid gap-4">
                <StatTile
                  label="Last Price"
                  value={formatPrice(row.latestPrice)}
                  detail="Harga acuan terakhir yang dipakai untuk membaca valuasi."
                />
                <StatTile
                  label="Graham Number"
                  value={formatPrice(row.grahamNumber)}
                  detail="Anchor kasar untuk membandingkan harga pasar dengan nilai fundamental."
                />
                <StatTile
                  label="Margin of Safety"
                  value={row.marginOfSafetyPct !== null ? formatPercent(row.marginOfSafetyPct, 1) : "-"}
                  detail="Semakin tinggi positifnya, semakin besar diskon ke Graham."
                  valueClassName={getRiskTone(row.marginOfSafetyPct)}
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <ScoreTile
                label="Undervalued"
                score={row.scoreCards.undervalued.score}
                metrics={row.scoreCards.undervalued.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
              <ScoreTile
                label="Growth"
                score={row.scoreCards.growth.score}
                metrics={row.scoreCards.growth.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
              <ScoreTile
                label="Profitability"
                score={row.scoreCards.profitability.score}
                metrics={row.scoreCards.profitability.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
              <ScoreTile
                label="Valuation"
                score={row.scoreCards.valuation.score}
                metrics={row.scoreCards.valuation.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
              <ScoreTile
                label="Solvency"
                score={row.scoreCards.solvency.score}
                metrics={row.scoreCards.solvency.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
              <ScoreTile
                label="Efficiency"
                score={row.scoreCards.efficiency.score}
                metrics={row.scoreCards.efficiency.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" • ")}
              />
            </div>

            <div className="grid gap-4 xl:grid-cols-3">
              <Panel className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Pricing & Size
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">PER / PBV</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatMultiple(row.per)} / {formatMultiple(row.pbv)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">Market Cap / EV</p>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--foreground)]">
                      {row.marketCapLabel ?? formatCompactNumber(row.marketCapValue)}
                      <span className="mx-1 text-[color:var(--border-strong)]">/</span>
                      {row.enterpriseValueLabel ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">Free Float / Shares</p>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--foreground)]">
                      {row.freeFloatLabel ?? "-"}
                      <span className="mx-1 text-[color:var(--border-strong)]">/</span>
                      {row.currentShareOutstandingLabel ?? "-"}
                    </p>
                  </div>
                </div>
              </Panel>

              <Panel className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Operating Engine
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">ROE / NPM</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatPercent(row.roe)} / {formatPercent(row.npm)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">Revenue / NI Growth</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatPercent(row.revenueGrowth)} / {formatPercent(row.netIncomeGrowth)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">Asset / Inventory Turnover</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatMultiple(row.assetTurnover)} / {formatMultiple(row.inventoryTurnover)}
                    </p>
                  </div>
                </div>
              </Panel>

              <Panel className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Capital & Safety
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">DER / Current Ratio</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatMultiple(row.der)} / {formatMultiple(row.currentRatio)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">EPS / BVPS</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatMultiple(row.eps)} / {formatMultiple(row.bvps)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[color:var(--muted-foreground)]">Total Equity / 3M Price</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-[color:var(--foreground)]">
                      {formatCompactNumber(row.totalEquity)}
                      <span className="mx-1 text-[color:var(--border-strong)]">/</span>
                      {formatPercent(row.priceReturn3m)}
                    </p>
                  </div>
                </div>
              </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <SignalList title="Why It Stands Out" items={row.strengths} tone="good" />
              <SignalList title="What Needs Respect" items={row.risks} tone="risk" />
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
