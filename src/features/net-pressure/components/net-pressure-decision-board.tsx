"use client";

import { memo } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Crosshair,
  ExternalLink,
  Star,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { formatPct, formatPrice, formatValue } from "./net-pressure-helpers";
import type {
  IntelligenceWindowKey,
  NetPressureOpportunity,
  NetPressureRegime,
} from "./net-pressure-intelligence";

export type OpportunityFilter = "ALL" | "BULLISH" | "BEARISH" | "HIGH" | "WATCHED";

const regimeTone: Record<NetPressureRegime["key"], string> = {
  RISK_ON: "text-[color:var(--success)] bg-[color:var(--success-soft)]",
  ACCUMULATION: "text-[color:var(--success)] bg-[color:var(--success-soft)]",
  BALANCED: "text-[color:var(--warning)] bg-[color:var(--warning-soft)]",
  DISTRIBUTION: "text-[color:var(--danger)] bg-[color:var(--danger-soft)]",
  RISK_OFF: "text-[color:var(--danger)] bg-[color:var(--danger-soft)]",
};

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${Math.round(value)}`;
}

export const RegimeHero = memo(function RegimeHero({ regime }: { regime: NetPressureRegime }) {
  const positive = regime.score >= 0;
  return (
    <section className="grid shrink-0 gap-2 border-b border-[color:var(--border)] bg-[color:var(--surface)] p-2 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]"><Waves className="h-3.5 w-3.5" /> Market regime</span>
          <span className={cn("font-mono text-xl font-black", positive ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{signed(regime.score)}</span>
        </div>
        <span className={cn("mt-2 inline-flex rounded-lg px-2 py-1 text-[10px] font-black uppercase", regimeTone[regime.key])}>{regime.label}</span>
        <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-[color:var(--muted-foreground)]">{regime.description}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {regime.windows.map((window) => (
          <div key={window.key} className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-2.5">
            <div className="flex items-center justify-between text-[9px] font-bold uppercase text-[color:var(--muted-foreground)]"><span>{window.label}</span><span>{window.activeSymbols}</span></div>
            <div className="mt-1.5 flex items-end justify-between"><span className={cn("font-mono text-base font-black", window.buyPressure >= 50 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{window.buyPressure.toFixed(0)}%</span><span className="font-mono text-[9px] text-[color:var(--muted-foreground)]">{signed(window.breadth)} brd</span></div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[color:var(--border)]"><div className={cn("h-full", window.buyPressure >= 50 ? "bg-[color:var(--success)]" : "bg-[color:var(--danger)]")} style={{ width: `${window.buyPressure}%` }} /></div>
          </div>
        ))}
      </div>
    </section>
  );
});

function Metric({ label, value }: { label: string; value: string }) {
  return <div><div className="text-[9px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)]">{label}</div><div className="mt-0.5 font-mono text-sm font-black text-[color:var(--foreground)]">{value}</div></div>;
}

export const OpportunityRadar = memo(function OpportunityRadar({
  opportunities,
  selectedSymbol,
  onSelect,
  markedSymbols,
  onToggleMark,
}: {
  opportunities: NetPressureOpportunity[];
  selectedSymbol: string | null;
  onSelect: (symbol: string) => void;
  markedSymbols: Record<string, { color: string; price: number }>;
  onToggleMark: (symbol: string, price: number) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {opportunities.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center"><Crosshair className="mb-3 h-8 w-8 text-[color:var(--muted-foreground)]" /><p className="text-sm font-bold">No qualified setup yet</p><p className="mt-1 text-xs text-[color:var(--muted-foreground)]">Start the monitor and wait for cross-window flow confirmation.</p></div>
      ) : (
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[38px_90px_80px_72px_90px_1fr_32px] items-center border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2 text-[9px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)]">
            <span>#</span><span>Symbol</span><span>Conviction</span><span>Price</span><span>Session net</span><span>Why now</span><span />
          </div>
          {opportunities.map((item, index) => {
            const bullish = item.bias === "BULLISH";
            const selected = item.symbol === selectedSymbol;
            return <button key={item.symbol} type="button" onClick={() => onSelect(item.symbol)} className={cn("grid w-full grid-cols-[38px_90px_80px_72px_90px_1fr_32px] items-center border-b border-[color:var(--border)]/60 px-3 py-2.5 text-left transition-colors hover:bg-[color:var(--surface-subtle)]", selected && "bg-[color:var(--brand-soft)]")}>
              <span className="font-mono text-[10px] text-[color:var(--muted-foreground)]">{String(index + 1).padStart(2, "0")}</span>
              <span className="flex items-center gap-1.5"><span onClick={(event) => { event.stopPropagation(); onToggleMark(item.symbol, item.lastPrice); }} className={cn("rounded p-0.5", markedSymbols[item.symbol] ? "text-[color:var(--warning)]" : "text-[color:var(--muted-foreground)]")}><Star className={cn("h-3.5 w-3.5", markedSymbols[item.symbol] && "fill-current")} /></span><span className="font-black">{item.symbol}</span></span>
              <span><span className={cn("rounded-lg px-2 py-1 font-mono text-xs font-black", bullish ? "bg-[color:var(--success-soft)] text-[color:var(--success)]" : "bg-[color:var(--danger-soft)] text-[color:var(--danger)]")}>{item.score}</span></span>
              <span><span className="font-mono text-xs font-bold">{formatPrice(item.lastPrice)}</span><span className={cn("ml-1 font-mono text-[9px]", (item.changePct ?? 0) >= 0 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{formatPct(item.changePct)}</span></span>
              <span className={cn("font-mono text-[11px] font-bold", item.netValue >= 0 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{formatValue(item.netValue)}</span>
              <span className="flex min-w-0 items-center gap-2"><span className={cn("shrink-0", bullish ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{bullish ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}</span><span className="truncate text-[10px] text-[color:var(--muted-foreground)]">{item.reasons.join(" · ")}</span></span>
              <ChevronRight className="h-3.5 w-3.5 text-[color:var(--muted-foreground)]" />
            </button>;
          })}
        </div>
      )}
    </div>
  );
});

export const OpportunityInspector = memo(function OpportunityInspector({ opportunity }: { opportunity: NetPressureOpportunity | null }) {
  if (!opportunity) return <aside className="flex min-h-36 flex-col items-center justify-center border-t border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4 text-center xl:min-h-0 xl:border-l xl:border-t-0"><Crosshair className="mb-2 h-6 w-6 text-[color:var(--muted-foreground)]" /><p className="text-xs font-bold">Select a setup</p><p className="mt-1 text-[10px] text-[color:var(--muted-foreground)]">Inspect its window-by-window confirmation.</p></aside>;
  const bullish = opportunity.bias === "BULLISH";
  return <aside className="overflow-y-auto border-t border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-3 xl:border-l xl:border-t-0">
    <div className="flex items-start justify-between"><div><div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Focus setup</div><h2 className="mt-1 text-2xl font-black">{opportunity.symbol}</h2></div><span className={cn("rounded-xl px-2.5 py-1 font-mono text-lg font-black", bullish ? "bg-[color:var(--success-soft)] text-[color:var(--success)]" : "bg-[color:var(--danger-soft)] text-[color:var(--danger)]")}>{opportunity.score}</span></div>
    <div className="mt-4 grid grid-cols-2 gap-2"><Metric label="Agreement" value={`${opportunity.agreement}/4`} /><Metric label="Confidence" value={opportunity.confidence} /><Metric label="Last price" value={formatPrice(opportunity.lastPrice)} /><Metric label="Change" value={formatPct(opportunity.changePct)} /></div>
    <div className="mt-5 text-[9px] font-bold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Window map</div>
    <div className="mt-2 space-y-2">{(["1m", "5m", "15m", "session"] as IntelligenceWindowKey[]).map((key) => { const window = opportunity.windows.find((item) => item.key === key); return <div key={key} className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5"><div className="flex justify-between text-[10px] font-bold uppercase"><span>{key}</span><span className={cn(window && window.buyPressure >= 50 ? "text-[color:var(--success)]" : "text-[color:var(--danger)]")}>{window ? `${window.buyPressure.toFixed(0)}% buy` : "No data"}</span></div>{window && <div className="mt-1 flex justify-between font-mono text-[9px] text-[color:var(--muted-foreground)]"><span>Net {formatValue(window.netValue)}</span><span>Whale {formatValue(window.whaleNetValue)}</span></div>}</div>; })}</div>
    <div className="mt-5 text-[9px] font-bold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Decision evidence</div>
    <ul className="mt-2 space-y-2">{opportunity.reasons.map((reason) => <li key={reason} className="flex gap-2 text-[10px] leading-4"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--brand)]" />{reason}</li>)}</ul>
    <div className="mt-5 grid grid-cols-2 gap-2"><a href={`/app/analysis/orderbook?symbol=${opportunity.symbol}`} target="_blank" rel="noopener noreferrer" className="flex h-8 items-center justify-center gap-1 rounded-lg bg-[color:var(--primary,var(--foreground))] px-2 text-[10px] font-bold text-[color:var(--background)]">Orderbook <ExternalLink className="h-3 w-3" /></a><a href={`https://stockbit.com/symbol/${opportunity.symbol}`} target="_blank" rel="noopener noreferrer" className="flex h-8 items-center justify-center gap-1 rounded-lg border border-[color:var(--border-strong)] bg-[color:var(--surface)] px-2 text-[10px] font-bold">Stockbit <ExternalLink className="h-3 w-3" /></a></div>
  </aside>;
});
