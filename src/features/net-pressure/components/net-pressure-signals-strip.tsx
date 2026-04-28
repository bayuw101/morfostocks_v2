"use client";

import { memo } from "react";
import { Activity, AlertTriangle, Star, TrendingUp, Zap } from "lucide-react";

import { cn } from "@/lib/cn";

import { formatPct, formatPrice } from "./net-pressure-helpers";
import type { NetPressureSignalCandidate } from "./net-pressure-types";

const signalStyles: Record<
    NetPressureSignalCandidate["signalKey"],
    {
        badgeClass: string;
        cardClass: string;
    }
> = {
    MORNING_CONTINUATION: {
        badgeClass: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300",
        cardClass: "border-sky-500/20 bg-sky-500/10",
    },
    EARLY_IGNITION: {
        badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
        cardClass: "border-emerald-500/20 bg-emerald-500/10",
    },
    MULTI_WINDOW_CONTINUATION: {
        badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300",
        cardClass: "border-cyan-500/20 bg-cyan-500/10",
    },
    STEALTH_ACCUMULATION: {
        badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        cardClass: "border-amber-500/20 bg-amber-500/10",
    },
    DISTRIBUTION_WARNING: {
        badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300",
        cardClass: "border-rose-500/20 bg-rose-500/10",
    },
    ABSORPTION: {
        badgeClass: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-300",
        cardClass: "border-violet-500/20 bg-violet-500/10",
    },
};

const confidenceClass: Record<string, string> = {
    LOW: "text-slate-500 dark:text-slate-300",
    MEDIUM: "text-amber-600 dark:text-amber-300",
    HIGH: "text-emerald-600 dark:text-emerald-300",
};

export const NetPressureSignalsStrip = memo(function NetPressureSignalsStrip({
    signals,
    markedSymbols,
    onToggleMark,
}: {
    signals: NetPressureSignalCandidate[];
    markedSymbols: Record<string, { color: string; price: number }>;
    onToggleMark: (symbol: string, price: number) => void;
}) {
    const bullishCount = signals.filter((signal) => signal.tone === "BULLISH").length;
    const warningCount = signals.length - bullishCount;

    return (
        <div className="shrink-0 bg-[color:var(--surface)] border-t-1 border-[color:var(--border)]">
            {signals.length === 0 ? (
                <div className="flex h-12 items-center justify-center px-6 text-[11px] text-[color:var(--muted-foreground)]">
                    Menganalisa data realtime untuk sinyal pertama...
                </div>
            ) : (
                <div className="overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                    <div className="flex min-w-max gap-2 p-2">
                        {signals.map((signal) => {
                            const visual = signalStyles[signal.signalKey];
                            const marked = markedSymbols[signal.symbol];

                            return (
                                <div
                                    key={`${signal.symbol}-${signal.signalKey}`}
                                    className={cn(
                                        "shrink-0 flex items-center gap-2.5 rounded-lg border p-1.5 pr-2 transition-all hover:bg-[color:var(--surface-hover)]",
                                        visual.cardClass,
                                        marked && "ring-1 ring-amber-400"
                                    )}
                                >
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            onClick={() => onToggleMark(signal.symbol, signal.lastPrice)}
                                            className={cn(
                                                "rounded p-1 transition-colors hover:bg-black/5 dark:hover:bg-white/10",
                                                marked ? "text-amber-500" : "text-[color:var(--muted-foreground)] opacity-50 hover:opacity-100"
                                            )}
                                        >
                                            <Star className={cn("h-3.5 w-3.5", marked && "fill-current")} />
                                        </button>
                                        <a
                                            href={`https://stockbit.com/symbol/${signal.symbol}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-[11px] font-black text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand)] hover:underline"
                                        >
                                            {signal.symbol}
                                        </a>
                                        <span
                                            className={cn(
                                                "rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide leading-none",
                                                visual.badgeClass
                                            )}
                                        >
                                            {signal.label}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-1.5 border-l border-[color:var(--border)]/50 pl-2.5">
                                        <div className="flex flex-col justify-center">
                                            <a 
                                                href={`/app/analysis/orderbook?symbol=${signal.symbol}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="font-mono text-[11px] font-semibold leading-none hover:text-[color:var(--brand)] hover:underline cursor-pointer"
                                            >
                                                {formatPrice(signal.lastPrice)}
                                            </a>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 border-l border-[color:var(--border)]/50 pl-2.5">
                                        <span
                                            className={cn(
                                                "font-mono text-[10px] leading-none mt-0.5",
                                                signal.changePct !== null && signal.changePct > 0
                                                    ? "text-emerald-500"
                                                    : signal.changePct !== null && signal.changePct < 0
                                                        ? "text-rose-500"
                                                        : "text-[color:var(--muted-foreground)]"
                                            )}
                                        >
                                            {formatPct(signal.changePct)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 border-l border-[color:var(--border)]/50 pl-2.5 max-w-[140px]">
                                        <span className="text-xs font-mono font-bold leading-none text-[color:var(--foreground)]">
                                            {signal.score}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
});
