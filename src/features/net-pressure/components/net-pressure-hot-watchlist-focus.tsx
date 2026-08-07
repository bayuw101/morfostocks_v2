"use client";

import { ExternalLink, Radio, ShieldAlert, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatPct, formatValue } from "./net-pressure-helpers";
import type { BookConfirmation } from "./net-pressure-book-confirmation";
import type { EagleEyeFocusCandidate } from "./net-pressure-eagle-eye";

const STATE_CLASS: Record<BookConfirmation["state"], string> = {
  SUPPORTIVE: "bg-emerald-500/10 text-emerald-700",
  ABSORBING: "bg-amber-500/10 text-amber-700",
  FRAGILE: "bg-orange-500/10 text-orange-700",
  MIXED: "bg-slate-500/10 text-slate-700",
  STALE: "bg-rose-500/10 text-rose-700",
  UNAVAILABLE: "bg-slate-500/10 text-slate-500",
};

export type HotWatchlistFocusItem = {
  candidate: EagleEyeFocusCandidate;
  confirmation: BookConfirmation;
};

export function HotWatchlistFocus({
  items,
  orderbookStatus,
}: {
  items: HotWatchlistFocusItem[];
  orderbookStatus: string;
}) {
  return (
    <section className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--background-elevated)] px-2 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Star className="h-3.5 w-3.5 text-amber-500" />
          <span className="text-[11px] font-black">Hot Watchlist Focus</span>
          <span className="hidden text-[9px] text-[color:var(--muted-foreground)] sm:inline">Tradebook trigger · targeted book support</span>
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-bold text-[color:var(--muted-foreground)]">
          <Radio className={cn("h-3 w-3", orderbookStatus === "LIVE" && "text-emerald-500")} />
          BOOK {orderbookStatus}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex h-14 items-center justify-center rounded-xl border border-dashed border-[color:var(--border)] text-[10px] text-[color:var(--muted-foreground)]">
          No watched ticker currently qualifies as a hot Eagle Eye candidate.
        </div>
      ) : (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {items.map(({ candidate, confirmation }) => {
            const opportunity = candidate.opportunity;
            return (
              <article key={candidate.symbol} className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] p-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><span className="text-sm font-black">{candidate.symbol}</span><span className="font-mono text-[9px] text-[color:var(--muted-foreground)]">#{candidate.rank}</span></div>
                    <div className="truncate text-[8px] font-bold text-[color:var(--muted-foreground)]">{candidate.trigger.replaceAll("_", " ")} · {candidate.tradeState.replaceAll("_", " ")}</div>
                  </div>
                  <span className={cn("rounded-lg px-2 py-1 font-mono text-xs font-black", opportunity.bias === "BULLISH" ? "bg-emerald-500/10 text-emerald-700" : "bg-rose-500/10 text-rose-700")}>{opportunity.score}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className={cn("inline-flex h-6 items-center gap-1 rounded-lg px-2 text-[9px] font-black", STATE_CLASS[confirmation.state])}>{confirmation.state === "STALE" || confirmation.state === "UNAVAILABLE" ? <ShieldAlert className="h-3 w-3" /> : <Radio className="h-3 w-3" />}{confirmation.label}</span>
                  <span className="min-w-0 flex-1 truncate text-[8px] text-[color:var(--muted-foreground)]">{confirmation.reasons[0]}</span>
                  <a href={`/app/analysis/orderbook?symbol=${candidate.symbol}`} target="_blank" rel="noopener noreferrer" aria-label={`Inspect ${candidate.symbol} orderbook`} className="flex h-6 w-7 shrink-0 items-center justify-center rounded-lg border border-[color:var(--border)] hover:bg-[color:var(--surface-subtle)]"><ExternalLink className="h-3 w-3" /></a>
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[8px] text-[color:var(--muted-foreground)]"><span>{opportunity.agreement}/4</span><span>{formatValue(opportunity.netValue)}</span><span>{formatPct(opportunity.changePct)}</span><span>imb {confirmation.metrics.top3Imbalance === null ? "-" : confirmation.metrics.top3Imbalance.toFixed(2)}</span><span>spr {confirmation.metrics.spread ?? "-"}</span></div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
