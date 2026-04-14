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
    const buyPct = total > 0 ? (buyValue / total) * 100 : 0;
    const buyLabel = showValue ? formatValue(buyValue) : formatLot(buyValue);
    const sellLabel = showValue ? formatValue(sellValue) : formatLot(sellValue);

    return (
        <div className="w-full min-w-0">
            <div className="flex items-center gap-1.5 leading-none">
                <span className="w-[50px] text-right text-[10px] font-mono text-emerald-600 dark:text-emerald-500">
                    {buyLabel}
                </span>
                <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-red-500/20">
                    <div
                        className={cn("h-full rounded-full bg-emerald-500 transition-all duration-200")}
                        style={{ width: `${buyPct}%` }}
                    />
                </div>
                <span className="w-[50px] text-[10px] font-mono text-red-500 dark:text-red-500">
                    {sellLabel}
                </span>
            </div>
        </div>
    );
});
