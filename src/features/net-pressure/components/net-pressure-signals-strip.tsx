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
        <div className="shrink-0 overflow-hidden rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface)] shadow-[0_12px_28px_rgba(2,6,23,0.12)]">
            <div className="flex h-11 items-center justify-between border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4">
                <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-[color:var(--brand)]" />
                    <span className="text-xs font-bold uppercase tracking-wide text-[color:var(--foreground)]">
                        Flow Signals
                    </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide">
                    <div className="flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-emerald-600 dark:text-emerald-300">
                        <TrendingUp className="h-3 w-3" />
                        <span>{bullishCount} Bullish</span>
                    </div>
                    <div className="flex items-center gap-1 rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-1 text-rose-600 dark:text-rose-300">
                        <AlertTriangle className="h-3 w-3" />
                        <span>{warningCount} Warning</span>
                    </div>
                </div>
            </div>

            {signals.length === 0 ? (
                <div className="flex h-[134px] items-center justify-center px-6 text-center text-sm text-[color:var(--muted-foreground)]">
                    Start monitor untuk membiarkan cluster realtime membentuk sinyal pertama.
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <div className="flex min-w-max gap-3 p-3">
                        {signals.map((signal) => {
                            const visual = signalStyles[signal.signalKey];
                            const marked = markedSymbols[signal.symbol];

                            return (
                                <div
                                    key={`${signal.symbol}-${signal.signalKey}`}
                                    className={cn(
                                        "w-[292px] shrink-0 rounded-[20px] border p-3",
                                        visual.cardClass,
                                        marked && "ring-1 ring-amber-400/50"
                                    )}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <Activity className="h-4 w-4 shrink-0 text-[color:var(--brand)]" />
                                                <a
                                                    href={`https://stockbit.com/symbol/${signal.symbol}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="truncate text-sm font-black text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand)] hover:underline"
                                                >
                                                    {signal.symbol}
                                                </a>
                                                <span
                                                    className={cn(
                                                        "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                                                        visual.badgeClass
                                                    )}
                                                >
                                                    {signal.label}
                                                </span>
                                            </div>
                                            <p className="mt-2 text-[11px] leading-5 text-[color:var(--muted-foreground)]">
                                                {signal.summary}
                                            </p>
                                        </div>

                                        <button
                                            onClick={() => onToggleMark(signal.symbol, signal.lastPrice)}
                                            className={cn(
                                                "rounded-full p-1.5 transition-colors hover:bg-black/5 dark:hover:bg-white/10",
                                                marked ? "text-amber-500" : "text-slate-400"
                                            )}
                                        >
                                            <Star className={cn("h-3.5 w-3.5", marked && "fill-current")} />
                                        </button>
                                    </div>

                                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
                                        <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[color:var(--foreground)]">
                                            Score {signal.score}
                                        </span>
                                        <span className={cn("rounded-full px-2 py-1", confidenceClass[signal.confidence])}>
                                            {signal.confidence}
                                        </span>
                                        <span className="font-mono text-[color:var(--foreground)]">
                                            {formatPrice(signal.lastPrice)}
                                        </span>
                                        <span
                                            className={cn(
                                                "font-mono",
                                                signal.changePct !== null && signal.changePct > 0
                                                    ? "text-emerald-600 dark:text-emerald-300"
                                                    : signal.changePct !== null && signal.changePct < 0
                                                      ? "text-rose-600 dark:text-rose-300"
                                                      : "text-slate-500 dark:text-slate-300"
                                            )}
                                        >
                                            {formatPct(signal.changePct)}
                                        </span>
                                    </div>

                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                        {signal.windows.map((windowKey) => (
                                            <span
                                                key={`${signal.symbol}-${signal.signalKey}-${windowKey}`}
                                                className="rounded-full border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[color:var(--foreground)]"
                                            >
                                                {windowKey}
                                            </span>
                                        ))}
                                    </div>

                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                        {signal.reasons.map((reason) => (
                                            <span
                                                key={`${signal.symbol}-${signal.signalKey}-${reason}`}
                                                className="rounded-xl border border-[color:var(--border)]/70 bg-[color:var(--background)]/80 px-2 py-1 text-[10px] leading-4 text-[color:var(--foreground)]"
                                            >
                                                {reason}
                                            </span>
                                        ))}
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
