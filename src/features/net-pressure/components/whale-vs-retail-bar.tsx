"use client";

import { memo } from "react";
import { cn } from "@/lib/cn";
import { formatLot, formatValue } from "./net-pressure-helpers";

export const WhaleVsRetailNetBar = memo(function WhaleVsRetailNetBar({
    whaleBuyValue,
    whaleSellValue,
    retailBuyValue,
    retailSellValue,
    whaleBuyLot,
    whaleSellLot,
    retailBuyLot,
    retailSellLot,
    showValue,
    actor = 'BIG_PLAYER',
}: {
    whaleBuyValue: number;
    whaleSellValue: number;
    retailBuyValue: number;
    retailSellValue: number;
    whaleBuyLot: number;
    whaleSellLot: number;
    retailBuyLot: number;
    retailSellLot: number;
    showValue: boolean;
    actor?: 'BIG_PLAYER' | 'RETAIL';
}) {
    const isBigPlayer = actor === "BIG_PLAYER";
    const buyValue = isBigPlayer
        ? (showValue ? whaleBuyValue : whaleBuyLot)
        : (showValue ? retailBuyValue : retailBuyLot);
    const sellValue = isBigPlayer
        ? (showValue ? whaleSellValue : whaleSellLot)
        : (showValue ? retailSellValue : retailSellLot);
    const total = buyValue + sellValue;
    const net = buyValue - sellValue;
    const buyPct = total > 0 ? (buyValue / total) * 100 : 0;

    const isNetBuy = net >= 0;
    const netStr = showValue ? formatValue(Math.abs(net)) : formatLot(Math.abs(net));
    const netColorClass = isNetBuy ? "text-emerald-500" : "text-red-500";

    const buyStr = showValue ? formatValue(buyValue) : formatLot(buyValue);
    const sellStr = showValue ? formatValue(sellValue) : formatLot(sellValue);
    const totalStr = showValue ? formatValue(total) : formatLot(total);

    return (
        <div className="w-full min-w-0 flex items-center gap-1.5 text-[9px] xl:text-[10px] font-mono whitespace-nowrap overflow-hidden">
            {/* NET Pill */}
            <div className={cn("px-1.5 py-[2px] border-r border-[color:var(--border)] text-white flex items-center gap-1 font-bold tracking-tight shrink-0", isNetBuy ? "text-emerald-500" : "text-red-500")}>
                <span>{net >= 0 ? "" : "-"}{netStr}</span>
                <span className="text-slate-500 dark:text-slate-400" title="Total">/ {totalStr}</span>
            </div>

            {/* Flow Data */}
            {/* <div className="pr-1.5 flex items-center gap-1 opacity-90 tracking-tight min-w-0 font-medium border-r border-[color:var(--border)] ">
                <span className="text-emerald-500 shrink-0">{buyStr}</span>
                <span className="opacity-40 shrink-0">/</span>
                <span className="text-red-500 shrink-0">{sellStr}</span>
            </div> */}
            <div>
                <span className="font-medium">{buyPct.toFixed(0)}%</span>
            </div>
        </div>
    );
});
