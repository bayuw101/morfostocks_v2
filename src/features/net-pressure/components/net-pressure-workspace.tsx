"use client";

import { useState, useMemo, memo } from "react";
import { Activity, Clock3, Filter, Pause, Play, EyeOff, Eye, RefreshCcw, TrendingUp, Zap, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { WhaleVsRetailNetBar } from "./whale-vs-retail-bar";
import { NetPressureSignalsStrip } from "./net-pressure-signals-strip";
import { useNetPressureEngine } from "./use-net-pressure-engine";
import {
  formatLot,
  formatValue,
  getLinerBadge,
  formatPct,
  formatPrice,
} from "./net-pressure-helpers";
import type { RankingStats, LiveTrade } from "./net-pressure-types";

const HIGHLIGHT_PALETTE = [
  "bg-amber-500/20 border-l-4 border-l-amber-500",
  "bg-cyan-500/20 border-l-4 border-l-cyan-500",
  "bg-fuchsia-500/20 border-l-4 border-l-fuchsia-500",
  "bg-lime-500/20 border-l-4 border-l-lime-500",
  "bg-orange-500/20 border-l-4 border-l-orange-500",
  "bg-indigo-500/20 border-l-4 border-l-indigo-500",
  "bg-rose-500/20 border-l-4 border-l-rose-500",
  "bg-emerald-500/20 border-l-4 border-l-emerald-500",
];

function pickNextHighlightColor(usedColors: string[]) {
  const used = new Set(usedColors);
  const available = HIGHLIGHT_PALETTE.find((color) => !used.has(color));
  if (available) return available;
  return HIGHLIGHT_PALETTE[usedColors.length % HIGHLIGHT_PALETTE.length];
}

const StatusPill = memo(function StatusPill({ status }: { status: string }) {
  const isOpen = status === "OPEN";
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-1.5">
      <div className={cn("h-2 w-2 rounded-full", isOpen ? "bg-emerald-500" : "bg-red-500 animate-pulse")} />
      <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--foreground)]">{status}</span>
    </div>
  );
});

const RunningTradesPanel = memo(function RunningTradesPanel({
  filter,
  onFilterChange,
  buys,
  sells,
}: {
  filter: string;
  onFilterChange: (value: string) => void;
  buys: LiveTrade[];
  sells: LiveTrade[];
}) {
  return (
    <div className="w-[380px] shrink-0 overflow-hidden rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface)] shadow-[0_18px_40px_rgba(2,6,23,0.16)]">
      <div className="flex h-12 items-center justify-between border-b border-[color:var(--border)] bg-[color:var(--background-elevated)] px-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-500" />
          <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--foreground)]">
            Live Stream
          </span>
        </div>
        <div className="relative">
          <Filter className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-[color:var(--muted-foreground)]" />
          <input
            value={filter}
            onChange={(e) => onFilterChange(e.target.value)}
            placeholder="Filter..."
            className="h-7 w-24 rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] pl-6 text-[10px] text-[color:var(--foreground)] outline-none transition-colors placeholder:text-[color:var(--muted-foreground)] focus:border-[color:var(--brand)]"
          />
        </div>
      </div>
      <div className="flex h-[calc(100%-3rem)] divide-x divide-[color:var(--border)] overflow-hidden">
        <div className="flex flex-1 flex-col bg-[color:var(--surface-subtle)]/30">
          <div className="flex items-center gap-1.5 border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-[color:var(--foreground)]">
            <div className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Buy
          </div>
          <div className="flex-1 overflow-y-auto">
            <div className="divide-y divide-[color:var(--border)]">
              {buys.map((t, i) => (
                <div key={`${t.symbol}-${t.timestamp}-B-${t.lot}-${i}`} className="flex items-center justify-between px-3 py-1.5 text-[10px] transition-colors hover:bg-[color:var(--surface-subtle)]">
                  <a href={`https://stockbit.com/symbol/${t.symbol}`} target="_blank" rel="noopener noreferrer" className="w-12 font-bold text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand)] hover:underline">{t.symbol}</a>
                  <span className="font-mono text-[color:var(--muted-foreground)]">{t.price.toLocaleString("id-ID")}</span>
                  <span className="font-mono font-medium text-[color:var(--foreground)]">{formatLot(t.lot)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-1 flex-col bg-[color:var(--surface-subtle)]/30">
          <div className="flex items-center gap-1.5 border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-[color:var(--foreground)]">
            <div className="h-1.5 w-1.5 rounded-full bg-red-500" />Sell
          </div>
          <div className="flex-1 overflow-y-auto">
            <div className="divide-y divide-[color:var(--border)]">
              {sells.map((t, i) => (
                <div key={`${t.symbol}-${t.timestamp}-S-${t.lot}-${i}`} className="flex items-center justify-between px-3 py-1.5 text-[10px] transition-colors hover:bg-[color:var(--surface-subtle)]">
                  <a href={`https://stockbit.com/symbol/${t.symbol}`} target="_blank" rel="noopener noreferrer" className="w-12 font-bold text-[color:var(--foreground)] transition-colors hover:text-[color:var(--brand)] hover:underline">{t.symbol}</a>
                  <span className="font-mono text-[color:var(--muted-foreground)]">{t.price.toLocaleString("id-ID")}</span>
                  <span className="font-mono font-medium text-[color:var(--foreground)]">{formatLot(t.lot)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

const RankingTableRow = memo(function RankingTableRow({
  row,
  title,
  showValue,
  symbolColors,
  linerMap,
  previousCloseMap,
  markedInfo,
  onToggleMark,
}: {
  row: RankingStats;
  title: string;
  showValue: boolean;
  symbolColors?: Record<string, string>;
  linerMap: Record<string, any>;
  previousCloseMap: Record<string, number>;
  markedInfo?: { color: string; price: number };
  onToggleMark?: (symbol: string, price: number) => void;
}) {
  const badge = getLinerBadge(row.symbol, linerMap);
  const prevClose = previousCloseMap[row.symbol];
  let rawPct: number | null = null;
  if (prevClose && prevClose > 0) {
    rawPct = ((row.lastPrice - prevClose) / prevClose) * 100;
  }
  const isTopBuyWin = row.topBuyPrice > row.lastPrice;
  const isTopSellWin = row.topSellPrice < row.lastPrice && row.topSellPrice > 0;
  const highlightClass = markedInfo?.color;

  return (
    <div
      className={cn(
        "flex items-center h-[30px] px-4 text-[11px] border-b border-[color:var(--border)]/40 transition-colors hover:bg-[color:var(--surface-subtle)]",
        highlightClass
      )}
    >
      {/* SYM */}
      <div className={cn("w-[100px] shrink-0 flex items-center gap-1.5 h-full -ml-4 pl-4 pr-2 overflow-hidden", symbolColors?.[row.symbol])}>
        <span className={cn("text-[10px] font-semibold leading-none shrink-0", badge.className)}>L{badge.digit}</span>
        <a
          href={`https://stockbit.com/symbol/${row.symbol}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[color:var(--foreground)] truncate hover:text-[color:var(--brand)] hover:underline drop-shadow"
        >
          {row.symbol}
        </a>
      </div>

      {/* CHNG % */}
      <div className={cn("w-[44px] shrink-0 text-right font-mono text-[10px] font-medium", rawPct && rawPct > 0 ? "text-emerald-400" : rawPct && rawPct < 0 ? "text-red-400" : "text-slate-400")}>
        {formatPct(rawPct)}
      </div>

      {/* PRICE */}
      <div className="w-[64px] shrink-0 text-right font-mono whitespace-nowrap overflow-hidden">
        <span className="font-semibold text-[color:var(--foreground)]">{formatPrice(row.lastPrice)}</span>
      </div>

      {/* ACT BUY/SELL — Lots for current price */}
      <div className="w-[48px] shrink-0 text-right font-mono font-semibold whitespace-nowrap text-[10px] text-emerald-500">
        {row.currentPriceBuyLots > 0 ? formatLot(row.currentPriceBuyLots) : "-"}
      </div>
      <div className="w-[48px] shrink-0 text-right font-mono font-semibold whitespace-nowrap text-[10px] text-red-500">
        {row.currentPriceSellLots > 0 ? formatLot(row.currentPriceSellLots) : "-"}
      </div>

      {/* TOP BUY — inline: price lots */}
      <div className="w-[100px] shrink-0 text-right font-mono whitespace-nowrap overflow-hidden">
        <span className={cn("font-semibold", isTopBuyWin ? "text-emerald-500" : "text-[color:var(--foreground)]")}>
          {formatPrice(row.topBuyPrice)}
        </span>
        <span className="text-[10px] text-slate-400 ml-1 font-medium">{formatLot(row.topBuyLots)}</span>
      </div>

      {/* TOP SELL — inline: price lots */}
      <div className="w-[100px] shrink-0 text-right font-mono whitespace-nowrap overflow-hidden">
        <span className={cn("font-semibold", isTopSellWin ? "text-red-500" : "text-[color:var(--foreground)]")}>
          {formatPrice(row.topSellPrice)}
        </span>
        <span className="text-[10px] text-slate-400 ml-1 font-medium">{formatLot(row.topSellLots)}</span>
      </div>

      {/* NETVOL */}
      <div className={cn(
        "w-[64px] shrink-0 text-right font-mono font-bold whitespace-nowrap",
        showValue
          ? (row.netValue > 0 ? "text-emerald-500" : row.netValue < 0 ? "text-red-500" : "text-slate-300")
          : (row.netLot > 0 ? "text-emerald-500" : row.netLot < 0 ? "text-red-500" : "text-slate-300")
      )}>
        {showValue ? formatValue(row.netValue) : formatLot(row.netLot)}
      </div>

      {/* Pressure Bar UI */}
      <div className="w-[150px] shrink-0 flex items-center px-2 gap-2 overflow-hidden">
        <span className="font-mono text-[11px] font-bold text-slate-300 dark:text-slate-200 w-9 shrink-0 text-right">
          {row.buyPressure.toFixed(0)}%
        </span>
        <div className="flex h-1.5 flex-1 rounded-full overflow-hidden bg-[color:var(--background)] border border-[color:var(--border)]/70 min-w-[40px]">
          <div className={cn("transition-all h-full", row.buyPressure >= 50 ? "bg-emerald-500" : "bg-red-500")} style={{ width: `${row.buyPressure}%` }} />
        </div>
      </div>

      {/* Retail Buy vs Sell */}
      <div className="min-w-[200px] flex items-center pl-4 border-l border-[color:var(--border)]/30">
        <WhaleVsRetailNetBar
          whaleBuyValue={row.whaleBuyValue} whaleSellValue={row.whaleSellValue}
          retailBuyValue={row.retailBuyValue} retailSellValue={row.retailSellValue}
          whaleBuyLot={row.whaleBuyLot} whaleSellLot={row.whaleSellLot}
          retailBuyLot={row.retailBuyLot} retailSellLot={row.retailSellLot}
          showValue={showValue}
          actor="RETAIL"
        />
      </div>

      {/* Big Player Buy vs Sell */}
      <div className="w-[200px] shrink-0 flex items-center pl-4 border-l border-[color:var(--border)]/30">
        <WhaleVsRetailNetBar
          whaleBuyValue={row.whaleBuyValue} whaleSellValue={row.whaleSellValue}
          retailBuyValue={row.retailBuyValue} retailSellValue={row.retailSellValue}
          whaleBuyLot={row.whaleBuyLot} whaleSellLot={row.whaleSellLot}
          retailBuyLot={row.retailBuyLot} retailSellLot={row.retailSellLot}
          showValue={showValue}
          actor="BIG_PLAYER"
        />
      </div>

      {/* Mark / Star Toggle */}
      <div className="w-[84px] shrink-0 flex items-center justify-start pl-2 gap-2 border-l border-[color:var(--border)]/30">
        <button
          onClick={() => onToggleMark?.(row.symbol, row.lastPrice)}
          className={cn(
            "p-1.5 rounded-full transition-all hover:bg-black/5 dark:hover:bg-white/10",
            highlightClass ? "text-amber-500 opacity-100" : "text-slate-400 opacity-20 hover:opacity-100"
          )}
        >
          <Star className={cn("h-3.5 w-3.5", highlightClass && "fill-current")} />
        </button>
        {markedInfo && (
          <div className="flex flex-row items-center justify-center leading-none gap-1 pt-1">
            <span className="text-[12px] font-mono font-bold text-slate-800 dark:text-slate-100">
              {formatPrice(markedInfo.price)}
            </span>
            {(() => {
              const diff = ((row.lastPrice - markedInfo.price) / markedInfo.price) * 100;
              return (
                <div className={cn(
                  "rounded text-[12px] font-mono font-black",
                  diff > 0 ? "text-emerald-500" :
                    diff < 0 ? "text-red-500" :
                      "text-slate-400"
                )}>
                  {diff > 0 ? '+' : ''}{diff.toFixed(2)}%
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
});

const RankingTable = memo(function RankingTable({
  title,
  rows,
  icon,
  color,
  showDuration = false,
  showValue = false,
  symbolColors,
  linerMap,
  previousCloseMap,
  markedSymbols,
  onToggleMark,
}: {
  title: string;
  rows: RankingStats[];
  icon: React.ReactNode;
  color: "blue" | "violet" | "orange" | "emerald";
  showDuration?: boolean;
  showValue?: boolean;
  symbolColors?: Record<string, string>;
  linerMap: Record<string, any>;
  previousCloseMap: Record<string, number>;
  markedSymbols?: Record<string, { color: string; price: number }>;
  onToggleMark?: (symbol: string, price: number) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] shadow-[0_8px_24px_rgba(2,6,23,0.12)]">
      {/* Card header */}
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4">
        <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[color:var(--border)] bg-[color:var(--background)] text-[color:var(--muted-foreground)]">
          {icon}
        </div>
        <span className="text-xs font-bold uppercase tracking-wide text-[color:var(--foreground)]">
          {title} Pressure
        </span>
      </div>

      {/* Aggregate Session Flow Bar */}
      {(() => {
        let totalBuy = 0;
        let totalSell = 0;
        for (const r of rows) {
          if (showValue) {
            totalBuy += r.buyValue;
            totalSell += r.sellValue;
          } else {
            totalBuy += r.buyLot;
            totalSell += r.sellLot;
          }
        }
        const total = totalBuy + totalSell;
        if (total === 0) return null;

        const buyPct = (totalBuy / total) * 100;

        return (
          <div className="flex shrink-0 flex-col bg-[color:var(--background)] px-0 h-1.5 justify-center border-b border-[color:var(--border)] overflow-hidden">
            <div className="flex h-1.5 w-full shrink-0 overflow-hidden bg-[color:var(--border)]">
              <div className="bg-emerald-500 transition-all" style={{ width: `${buyPct}%` }} />
            </div>
          </div>
        );
      })()}

      {/* Column headers */}
      <div className="flex shrink-0 items-center border-b border-[color:var(--border)] bg-[color:var(--background)] px-0 h-7 text-[10px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)]">
        <div className="w-[100px] shrink-0 pl-4">SYM</div>
        <div className="w-[44px] shrink-0 text-right">CHNG %</div>
        <div className="w-[64px] shrink-0 text-right">PRICE</div>
        <div className="w-[48px] shrink-0 text-right text-emerald-500">BUY</div>
        <div className="w-[48px] shrink-0 text-right text-red-500">SELL</div>
        <div className="w-[100px] shrink-0 text-right text-emerald-500">TOP BUY</div>
        <div className="w-[100px] shrink-0 text-right text-red-500">TOP SELL</div>
        <div className="w-[64px] shrink-0 text-right">{showValue ? "NETVAL" : "NETVOL"}</div>
        <div className="w-[150px] shrink-0 text-center">PRESS</div>
        <div className="w-[200px] shrink-0 text-center">Retail</div>
        <div className="w-[200px] shrink-0 text-center">Big Player</div>
        <div className="w-[84px] shrink-0 text-left px-4">Mark</div>
      </div>

      {/* Row body — only this scrolls */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {rows.map((row) => (
          <RankingTableRow
            key={`${title}-${row.symbol}`}
            row={row}
            title={title}
            showValue={showValue}
            symbolColors={symbolColors}
            linerMap={linerMap}
            previousCloseMap={previousCloseMap}
            markedInfo={markedSymbols?.[row.symbol]}
            onToggleMark={onToggleMark}
          />
        ))}
        {rows.length === 0 && <div className="p-4 text-center text-xs italic text-[color:var(--muted-foreground)] opacity-50">No data</div>}
      </div>
    </div >
  );
});

export function NetPressureWorkspace() {
  const [showValue, setShowValue] = useState(false);
  const [showRunningTrades, setShowRunningTrades] = useState(false);
  const [filter, setFilter] = useState("");
  const [markedSymbols, setMarkedSymbols] = useState<Record<string, { color: string; price: number }>>({});

  const toggleMark = (symbol: string, price: number) => {
    setMarkedSymbols(prev => {
      const next = { ...prev };
      if (next[symbol]) {
        delete next[symbol];
      } else {
        next[symbol] = {
          color: pickNextHighlightColor(Object.values(next).map((item) => item.color)),
          price: price
        };
      }
      return next;
    });
  }

  const {
    stats1m, stats5m, stats15m, statsSession, symbolColors, tradeHistory,
    linerMap, previousCloseMap, isPlaying, handlePlayToggle, status,
    persistEnabled, setPersistEnabled, elapsedLabel, receivedTrades,
    persistedTrades, persistErrors, pendingPersistCount, flushInFlight, wsKeyReady,
    signalSnapshot
  } = useNetPressureEngine({ showValue });

  const { buys, sells } = useMemo(() => {
    let b = tradeHistory.filter((t) => t.side === "BUY");
    let s = tradeHistory.filter((t) => t.side === "SELL");
    if (filter.trim()) {
      const q = filter.trim().toUpperCase();
      b = b.filter((t) => t.symbol.includes(q));
      s = s.filter((t) => t.symbol.includes(q));
    }
    return { buys: b, sells: s };
  }, [tradeHistory, filter]);

  return (
    <div className="flex h-full flex-col overflow-hidden font-sans">
      {/* Top bar — fixed height */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[color:var(--border)] bg-[color:var(--surface)] px-5">
        <div className="flex items-center gap-4">
          <div className="flex flex-col">
            <h1 className="text-base font-bold tracking-tight text-[color:var(--foreground)]">
              Net Pressure Pro <span className="text-[color:var(--brand)]">Monitor</span>
            </h1>
            <p className="text-[10px] font-medium text-[color:var(--muted-foreground)]">
              Real-time multi-window trades analysis
            </p>
          </div>
          <div className="h-7 w-px bg-[color:var(--border)]" />
          <div className="flex items-center gap-2">
            <StatusPill status={status} />
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 text-[11px] font-mono font-medium text-[color:var(--foreground)]">
              <span className="text-[color:var(--muted-foreground)]">Elapsed</span>
              <span className={cn("w-14", isPlaying && "text-emerald-500")}>{elapsedLabel}</span>
            </div>
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 text-[11px] font-medium">
              <span className="text-[color:var(--muted-foreground)]">Saved</span>
              <span className="font-mono text-[color:var(--foreground)]">
                {persistedTrades.toLocaleString("id-ID")}
              </span>
              {(pendingPersistCount > 0 || flushInFlight) && (
                <div className="ml-1 flex items-center gap-1 rounded bg-[color:var(--background)] px-1.5 py-0.5">
                  <RefreshCcw className="h-3 w-3 animate-spin text-[color:var(--brand)]" />
                  <span className="font-mono text-[9px] text-[color:var(--muted-foreground)]">
                    Pending {pendingPersistCount.toLocaleString("id-ID")}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Stream Toggle */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowRunningTrades(!showRunningTrades)}
            className={cn(
              "h-8 gap-1.5 rounded-lg border border-[color:var(--border)] px-3 text-[11px] font-bold transition-all",
              showRunningTrades ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20 shadow-sm" : "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
            )}
          >
            <Activity className={cn("h-3.5 w-3.5", showRunningTrades ? "text-emerald-500" : "opacity-50")} />
            <span>STREAM</span>
          </Button>

          {/* Store Toggle */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPersistEnabled(!persistEnabled)}
            className={cn(
              "h-8 gap-1.5 rounded-lg border border-[color:var(--border)] px-3 text-[11px] font-bold transition-all",
              persistEnabled ? "bg-blue-500/10 text-blue-500 border-blue-500/20 shadow-sm" : "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
            )}
          >
            {persistEnabled ? <Eye className="h-3.5 w-3.5 text-blue-500" /> : <EyeOff className="h-3.5 w-3.5 opacity-50" />}
            <span>STORE</span>
          </Button>

          {/* Unit Toggle (Lot / VALUE) */}
          <div className="ml-1 flex h-8 items-center gap-0.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-0.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowValue(false)}
              className={cn(
                "h-6.5 rounded-md px-3 text-[10px] font-black uppercase tracking-tight transition-all",
                !showValue ? "bg-[color:var(--background)] text-[color:var(--foreground)] shadow-sm" : "text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
              )}
            >
              Lot
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowValue(true)}
              className={cn(
                "h-6.5 rounded-md px-3 text-[10px] font-black uppercase tracking-tight transition-all",
                showValue ? "bg-[color:var(--background)] text-[color:var(--foreground)] shadow-sm" : "text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
              )}
            >
              VALUE
            </Button>
          </div>

          <Button
            size="sm"
            onClick={handlePlayToggle}
            disabled={!wsKeyReady}
            className={cn("ml-2 h-8 gap-2 rounded-lg px-3.5 text-[11px] font-bold uppercase tracking-wider transition-all", isPlaying ? "bg-red-500 hover:bg-red-600 text-white" : "bg-emerald-500 hover:bg-emerald-600 text-white", !wsKeyReady && "opacity-50 cursor-not-allowed")}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? "Stop" : "Start"}</span>
          </Button>
        </div>
      </div>

      {/* Board area — takes ALL remaining height, NO scroll here */}
      <div className="flex-1 min-h-0 overflow-hidden p-3 bg-[color:var(--background-elevated)]">
        <div className="flex h-full gap-3 min-h-0">
          <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col gap-3">
            <NetPressureSignalsStrip
              signals={signalSnapshot.topSignals}
              markedSymbols={markedSymbols}
              onToggleMark={toggleMark}
            />

            <div className="flex-1 min-w-0 grid grid-cols-2 grid-rows-2 gap-3 min-h-0 h-full">
              <RankingTable title="1M" color="emerald" icon={<Clock3 className="h-3.5 w-3.5" />} rows={stats1m} showValue={showValue} symbolColors={symbolColors} linerMap={linerMap} previousCloseMap={previousCloseMap} markedSymbols={markedSymbols} onToggleMark={toggleMark} />
              <RankingTable title="Session" color="blue" icon={<Activity className="h-3.5 w-3.5" />} rows={statsSession} showDuration showValue={showValue} symbolColors={symbolColors} linerMap={linerMap} previousCloseMap={previousCloseMap} markedSymbols={markedSymbols} onToggleMark={toggleMark} />
              <RankingTable title="5M" color="emerald" icon={<Clock3 className="h-3.5 w-3.5" />} rows={stats5m} showValue={showValue} symbolColors={symbolColors} linerMap={linerMap} previousCloseMap={previousCloseMap} markedSymbols={markedSymbols} onToggleMark={toggleMark} />
              <RankingTable title="15M" color="emerald" icon={<Clock3 className="h-3.5 w-3.5" />} rows={stats15m} showValue={showValue} symbolColors={symbolColors} linerMap={linerMap} previousCloseMap={previousCloseMap} markedSymbols={markedSymbols} onToggleMark={toggleMark} />
            </div>
          </div>
          {showRunningTrades && (
            <RunningTradesPanel filter={filter} onFilterChange={setFilter} buys={buys} sells={sells} />
          )}
        </div>
      </div>
    </div>
  );
}
