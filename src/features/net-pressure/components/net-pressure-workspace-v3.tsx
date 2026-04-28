"use client";

import { useState, useMemo, memo, useCallback, useEffect } from "react";
import {
  Activity,
  Clock3,
  Filter,
  Pause,
  Play,
  EyeOff,
  Eye,
  RefreshCcw,
  TrendingUp,
  Zap,
  Star,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { WhaleVsRetailNetBar } from "./whale-vs-retail-bar";
import { NetPressureSignalsStrip } from "./net-pressure-signals-strip";
import { useNetPressureEngineV2 } from "./use-net-pressure-engine-v2";
import {
  formatLot,
  formatValue,
  getLinerBadge,
  formatPct,
  formatPrice,
} from "./net-pressure-helpers";
import type { RankingStats, LiveTrade, LinerKey } from "./net-pressure-types";

// ── Types ────────────────────────────────────────────────────
const WINDOW_KEYS = ["1m", "5m", "15m", "session"] as const;
type WindowKey = (typeof WINDOW_KEYS)[number];

const WINDOW_CONFIG: Record<WindowKey, { label: string; shortLabel: string }> = {
  "1m": { label: "1 Minute", shortLabel: "1M" },
  "5m": { label: "5 Minute", shortLabel: "5M" },
  "15m": { label: "15 Minute", shortLabel: "15M" },
  session: { label: "Session", shortLabel: "SES" },
};

// ── Constants ────────────────────────────────────────────────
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
  const available = HIGHLIGHT_PALETTE.find((c) => !used.has(c));
  if (available) return available;
  return HIGHLIGHT_PALETTE[usedColors.length % HIGHLIGHT_PALETTE.length];
}

// ── StatusPill ───────────────────────────────────────────────
const StatusPill = memo(function StatusPill({ status }: { status: string }) {
  const isOpen = status === "OPEN";
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-1.5">
      <div className={cn("h-2 w-2 rounded-full", isOpen ? "bg-emerald-500" : "bg-red-500 animate-pulse")} />
      <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--foreground)]">{status}</span>
    </div>
  );
});

// ── RunningTradesPanel ───────────────────────────────────────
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
          <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--foreground)]">Live Stream</span>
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

// ── RankingTableRow ──────────────────────────────────────────
const RankingTableRow = memo(function RankingTableRow({
  row,
  showValue,
  symbolColors,
  linerMap,
  previousCloseMap,
  markedInfo,
  onToggleMark,
}: {
  row: RankingStats;
  showValue: boolean;
  symbolColors?: Record<string, string>;
  linerMap: Record<string, LinerKey>;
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
        "flex items-center h-[28px] px-2 gap-1.5 text-[10px] border-b border-[color:var(--border)]/40 transition-colors hover:bg-[color:var(--surface-subtle)] min-w-0",
        highlightClass
      )}
    >
      {/* SYM */}
      <div className={cn("w-[60px] lg:w-[72px] shrink-0 flex items-center gap-1 h-full pl-1 overflow-hidden", symbolColors?.[row.symbol])}>
        <span className={cn("text-[9px] font-semibold leading-none shrink-0", badge.className)}>L{badge.digit}</span>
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
      <div className={cn("w-[36px] shrink-0 text-right font-mono text-[9px] font-medium", rawPct && rawPct > 0 ? "text-emerald-400" : rawPct && rawPct < 0 ? "text-red-400" : "text-slate-400")}>
        {formatPct(rawPct)}
      </div>

      {/* PRICE */}
      <div className="w-[42px] shrink-0 text-right font-mono whitespace-nowrap overflow-hidden">
        <a href={`/app/analysis/orderbook?symbol=${row.symbol}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[color:var(--foreground)] text-[10px] hover:text-[color:var(--brand)] hover:underline cursor-pointer relative z-10 block">
          {formatPrice(row.lastPrice)}
        </a>
      </div>

      {/* ACT BUY/SELL at current price */}
      <div className="w-[36px] shrink-0 text-right font-mono font-semibold whitespace-nowrap text-[9px] text-emerald-500">
        {row.currentPriceBuyLots > 0 ? formatLot(row.currentPriceBuyLots) : "-"}
      </div>
      <div className="w-[36px] shrink-0 text-right font-mono font-semibold whitespace-nowrap text-[9px] text-red-500">
        {row.currentPriceSellLots > 0 ? formatLot(row.currentPriceSellLots) : "-"}
      </div>

      {/* TOP BUY */}
      <div className="w-[56px] shrink-0 text-right font-mono flex items-center justify-end overflow-hidden">
        <span className={cn("font-semibold", isTopBuyWin ? "text-emerald-500" : "text-[color:var(--foreground)]")}>
          {formatPrice(row.topBuyPrice)}
        </span>
        <span className="text-[8px] text-slate-400 ml-1 font-medium hidden 2xl:inline">{formatLot(row.topBuyLots)}</span>
      </div>

      {/* TOP SELL */}
      <div className="w-[56px] shrink-0 text-right font-mono flex items-center justify-end overflow-hidden">
        <span className={cn("font-semibold", isTopSellWin ? "text-red-500" : "text-[color:var(--foreground)]")}>
          {formatPrice(row.topSellPrice)}
        </span>
        <span className="text-[8px] text-slate-400 ml-1 font-medium hidden 2xl:inline">{formatLot(row.topSellLots)}</span>
      </div>

      {/* NETVOL */}
      <div className={cn(
        "w-[48px] shrink-0 text-right font-mono font-bold whitespace-nowrap text-[10px]",
        showValue
          ? (row.netValue > 0 ? "text-emerald-500" : row.netValue < 0 ? "text-red-500" : "text-slate-300")
          : (row.netLot > 0 ? "text-emerald-500" : row.netLot < 0 ? "text-red-500" : "text-slate-300")
      )}>
        {showValue ? formatValue(row.netValue) : formatLot(row.netLot)}
      </div>

      {/* Pressure Bar */}
      <div className="flex-[0.8] min-w-0 flex items-center justify-center px-1 lg:px-2 overflow-hidden">
        <div className="flex h-1.5 w-full max-w-[50px] rounded-full overflow-hidden bg-[color:var(--background)] border border-[color:var(--border)]/70 relative">
          <div className={cn("transition-all h-full absolute left-0 top-0", row.buyPressure >= 50 ? "bg-emerald-500" : "bg-red-500")} style={{ width: `${row.buyPressure}%` }} />
        </div>
      </div>

      {/* Retail */}
      <div className="h-full flex-1 min-w-0 flex items-center pl-1.5 border-l border-[color:var(--border)]/30 overflow-hidden">
        <WhaleVsRetailNetBar
          whaleBuyValue={row.whaleBuyValue} whaleSellValue={row.whaleSellValue}
          retailBuyValue={row.retailBuyValue} retailSellValue={row.retailSellValue}
          whaleBuyLot={row.whaleBuyLot} whaleSellLot={row.whaleSellLot}
          retailBuyLot={row.retailBuyLot} retailSellLot={row.retailSellLot}
          showValue={showValue}
          actor="RETAIL"
        />
      </div>

      {/* Big Player */}
      <div className="h-full flex-1 min-w-0 flex items-center pl-1.5 border-l border-[color:var(--border)]/30 overflow-hidden">
        <WhaleVsRetailNetBar
          whaleBuyValue={row.whaleBuyValue} whaleSellValue={row.whaleSellValue}
          retailBuyValue={row.retailBuyValue} retailSellValue={row.retailSellValue}
          whaleBuyLot={row.whaleBuyLot} whaleSellLot={row.whaleSellLot}
          retailBuyLot={row.retailBuyLot} retailSellLot={row.retailSellLot}
          showValue={showValue}
          actor="BIG_PLAYER"
        />
      </div>

      {/* Mark */}
      <div className="w-[50px] shrink-0 flex items-center justify-start pl-1 border-l border-[color:var(--border)]/30 overflow-hidden gap-1">
        <button
          onClick={() => onToggleMark?.(row.symbol, row.lastPrice)}
          className={cn(
            "p-1 rounded transition-all hover:bg-black/5 dark:hover:bg-white/10 shrink-0",
            highlightClass ? "text-amber-500 opacity-100" : "text-slate-400 opacity-20 hover:opacity-100"
          )}
        >
          <Star className={cn("h-3.5 w-3.5", highlightClass && "fill-current")} />
        </button>
        {markedInfo && (
          <div className="flex flex-col items-start leading-none justify-center overflow-hidden">
            {(() => {
              const diff = ((row.lastPrice - markedInfo.price) / markedInfo.price) * 100;
              return (
                <div className={cn("text-[8px] font-mono font-black truncate", diff > 0 ? "text-emerald-500" : diff < 0 ? "text-red-500" : "text-slate-400")} title={`${diff.toFixed(2)}%`}>
                  {diff > 0 ? "+" : ""}{diff.toFixed(1)}%
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
});

// ── RankingTablePanel ────────────────────────────────────────
const RankingTablePanel = memo(function RankingTablePanel({
  title,
  icon,
  stats,
  showValue,
  summary,
  aggregate,
  symbolColors,
  linerMap,
  previousCloseMap,
  markedSymbols,
  onToggleMark,
}: {
  title: string;
  icon: React.ReactNode;
  stats: RankingStats[];
  showValue: boolean;
  summary: { count: number; isPositive: boolean };
  aggregate: { totalBuy: number; totalSell: number; net: number; buyPct: number };
  symbolColors?: Record<string, string>;
  linerMap: Record<string, LinerKey>;
  previousCloseMap: Record<string, number>;
  markedSymbols: Record<string, { color: string; price: number }>;
  onToggleMark: (symbol: string, price: number) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[color:var(--surface)] relative group">
      {/* ── Panel Header ─────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between border-b border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[color:var(--foreground)]">
          {icon}
          <span>{title}</span>
          {summary.count > 0 && (
            <span
              className={cn(
                "ml-0.5 flex h-4 min-w-[28px] items-center justify-center rounded-full px-1.5 text-[9px] font-bold",
                summary.isPositive
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : "bg-red-500/15 text-red-600 dark:text-red-400"
              )}
            >
              {summary.isPositive ? "+" : "-"}{summary.count}
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3 text-[10px] font-mono">
          <span className="text-emerald-500 font-semibold">
            B: {showValue ? formatValue(aggregate.totalBuy) : formatLot(aggregate.totalBuy)}
          </span>
          <span className="text-red-500 font-semibold">
            S: {showValue ? formatValue(aggregate.totalSell) : formatLot(aggregate.totalSell)}
          </span>
          <span className={cn("font-bold", aggregate.net > 0 ? "text-emerald-500" : aggregate.net < 0 ? "text-red-500" : "text-slate-400")}>
            N: {showValue ? formatValue(aggregate.net) : formatLot(aggregate.net)}
          </span>
        </div>
      </div>

      {/* ── Aggregate Pressure Bar ──────────────────── */}
      <div className="flex shrink-0 flex-col bg-[color:var(--background)] h-1.5 justify-center border-b border-[color:var(--border)] overflow-hidden">
        <div className="flex h-1.5 w-full shrink-0 overflow-hidden bg-[color:var(--border)]">
          <div className="bg-emerald-500 transition-all font-mono" style={{ width: `${aggregate.buyPct}%` }} />
        </div>
      </div>

      {/* ── Column Headers ───────────────────────────── */}
      <div className="flex shrink-0 items-center border-b border-[color:var(--border)] bg-[color:var(--background)] px-2 gap-1.5 h-6 text-[9px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)] overflow-hidden">
        <div className="w-[60px] lg:w-[72px] shrink-0 pl-1">SYM</div>
        <div className="w-[36px] shrink-0 text-right">%</div>
        <div className="w-[42px] shrink-0 text-right">PRC</div>
        <div className="w-[36px] shrink-0 text-right text-emerald-500" title="Buy Action">B</div>
        <div className="w-[36px] shrink-0 text-right text-red-500" title="Sell Action">S</div>
        <div className="w-[56px] shrink-0 text-right text-emerald-500">TB</div>
        <div className="w-[56px] shrink-0 text-right text-red-500">TS</div>
        <div className="w-[48px] shrink-0 text-right">{showValue ? "VAL" : "VOL"}</div>
        <div className="flex-[0.8] min-w-0 text-center px-1">PRS</div>
        <div className="flex-1 min-w-0 text-center border-l border-[color:var(--border)]/30">RET</div>
        <div className="flex-1 min-w-0 text-center border-l border-[color:var(--border)]/30">WH</div>
        <div className="w-[50px] shrink-0 text-center px-1 border-l border-[color:var(--border)]/30"></div>
      </div>

      {/* ── Rows ──────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="flex flex-col w-full">
          {stats.map((row) => (
            <RankingTableRow
              key={row.symbol}
              row={row}
              showValue={showValue}
              symbolColors={symbolColors}
              linerMap={linerMap}
              previousCloseMap={previousCloseMap}
              markedInfo={markedSymbols[row.symbol]}
              onToggleMark={onToggleMark}
            />
          ))}
          {stats.length === 0 && (
            <div className="p-8 text-center text-xs italic text-[color:var(--muted-foreground)] opacity-50">
              No data available
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
export function NetPressureWorkspaceV3() {
  const [showValue, setShowValueLocal] = useState(false);
  const [activeWindow, setActiveWindow] = useState<WindowKey>("1m");
  const [showSignals, setShowSignals] = useState(false);
  const [showRunningTrades, setShowRunningTrades] = useState(false);
  const [filter, setFilter] = useState("");
  const [markedSymbols, setMarkedSymbols] = useState<Record<string, { color: string; price: number }>>({});

  useEffect(() => {
    try {
      const stored = localStorage.getItem("morfostocks_starred_symbols");
      if (stored) {
        setMarkedSymbols(JSON.parse(stored));
      }
    } catch (e) { }
  }, []);

  const toggleMark = useCallback((symbol: string, price: number) => {
    setMarkedSymbols((prev) => {
      const next = { ...prev };
      if (next[symbol]) {
        delete next[symbol];
      } else {
        next[symbol] = {
          color: pickNextHighlightColor(Object.values(next).map((item) => item.color)),
          price,
        };
      }
      try {
        localStorage.setItem("morfostocks_starred_symbols", JSON.stringify(next));
      } catch (e) { }
      return next;
    });
  }, []);

  const {
    stats1m, stats5m, stats15m, statsSession, symbolColors, tradeHistory,
    linerMap, previousCloseMap, isPlaying, handlePlayToggle, status,
    persistEnabled, setPersistEnabled, elapsedLabel, receivedTrades,
    persistedTrades, persistErrors, pendingPersistCount, flushInFlight, wsKeyReady,
    signalSnapshot, setShowValue,
  } = useNetPressureEngineV2();

  const handleShowValueChange = useCallback((v: boolean) => {
    setShowValueLocal(v);
    setShowValue(v);
  }, [setShowValue]);

  // ── Tab badges: cheap aggregate per window ──
  const windowSummaries = useMemo(() => {
    const compute = (stats: RankingStats[]) => {
      if (stats.length === 0) return { count: 0, isPositive: true, buyPressure: 50 };
      let totalBuy = 0;
      let totalSell = 0;
      for (const s of stats) {
        totalBuy += showValue ? s.buyValue : s.buyLot;
        totalSell += showValue ? s.sellValue : s.sellLot;
      }
      const total = totalBuy + totalSell;
      return {
        count: stats.length,
        isPositive: totalBuy >= totalSell,
        buyPressure: total > 0 ? (totalBuy / total) * 100 : 50,
      };
    };
    return {
      "1m": compute(stats1m),
      "5m": compute(stats5m),
      "15m": compute(stats15m),
      session: compute(statsSession),
    };
  }, [stats1m, stats5m, stats15m, statsSession, showValue]);

  // ── Aggregates per window ──
  const getAggregate = (stats: RankingStats[]) => {
    let totalBuy = 0;
    let totalSell = 0;
    for (const r of stats) {
      totalBuy += showValue ? r.buyValue : r.buyLot;
      totalSell += showValue ? r.sellValue : r.sellLot;
    }
    const total = totalBuy + totalSell;
    return {
      buyPct: total > 0 ? (totalBuy / total) * 100 : 50,
      totalBuy,
      totalSell,
      net: totalBuy - totalSell,
    };
  };

  const aggregates = useMemo(() => ({
    "1m": getAggregate(stats1m),
    "5m": getAggregate(stats5m),
    "15m": getAggregate(stats15m),
    session: getAggregate(statsSession),
  }), [stats1m, stats5m, stats15m, statsSession, showValue]);

  // ── Filtered trade stream ──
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

  const bullishCount = signalSnapshot.topSignals.filter((s) => s.tone === "BULLISH").length;
  const warningCount = signalSnapshot.topSignals.length - bullishCount;

  return (
    <div className="flex h-full flex-col overflow-hidden font-sans">
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[color:var(--border)] bg-[color:var(--surface)] px-5">
        <div className="flex items-center gap-4">
          <div className="flex flex-col">
            <h1 className="text-base font-bold tracking-tight text-[color:var(--foreground)]">
              Net Pressure <span className="text-[color:var(--brand)]">V3</span>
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
              <span className="font-mono text-[color:var(--foreground)]">{persistedTrades.toLocaleString("id-ID")}</span>
              {(pendingPersistCount > 0 || flushInFlight) && (
                <div className="ml-1 flex items-center gap-1 rounded bg-[color:var(--background)] px-1.5 py-0.5">
                  <RefreshCcw className="h-3 w-3 animate-spin text-[color:var(--brand)]" />
                  <span className="font-mono text-[9px] text-[color:var(--muted-foreground)]">Pending {pendingPersistCount.toLocaleString("id-ID")}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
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
          <div className="ml-1 flex h-8 items-center gap-0.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-0.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleShowValueChange(false)}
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
              onClick={() => handleShowValueChange(true)}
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
            className={cn(
              "ml-2 h-8 gap-2 rounded-lg px-3.5 text-[11px] font-bold uppercase tracking-wider transition-all",
              isPlaying ? "bg-red-500 hover:bg-red-600 text-white" : "bg-emerald-500 hover:bg-emerald-600 text-white",
              !wsKeyReady && "opacity-50 cursor-not-allowed"
            )}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? "Stop" : "Start"}</span>
          </Button>
        </div>
      </div>

      {/* ── Signal Bar (collapsible) ────────────────────────── */}
      <div className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--surface)]">
        <button
          type="button"
          onClick={() => setShowSignals((s) => !s)}
          className="flex w-full items-center gap-2 px-4 py-1.5 transition-colors hover:bg-[color:var(--surface-subtle)]"
        >
          <Zap className="h-3.5 w-3.5 text-[color:var(--brand)]" />
          <span className="text-[11px] font-bold uppercase tracking-wide text-[color:var(--foreground)]">
            Signals
          </span>
          {bullishCount > 0 && (
            <span className="flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
              <TrendingUp className="h-2.5 w-2.5" />{bullishCount}
            </span>
          )}
          {warningCount > 0 && (
            <span className="flex items-center gap-1 rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300">
              <AlertTriangle className="h-2.5 w-2.5" />{warningCount}
            </span>
          )}

          {/* Compact signal chips when collapsed */}
          {!showSignals && signalSnapshot.topSignals.length > 0 && (
            <div className="flex items-center gap-2 ml-2 overflow-hidden">
              {signalSnapshot.topSignals.slice(0, 3).map((s) => (
                <span
                  key={`chip-${s.symbol}-${s.signalKey}`}
                  className="shrink-0 rounded-md border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2 py-0.5 text-[10px] font-mono"
                >
                  <span className="font-bold text-[color:var(--foreground)]">{s.symbol}</span>
                  <span className="ml-1 text-[color:var(--muted-foreground)]">{s.label}</span>
                  <span className={cn("ml-1 font-bold", s.tone === "BULLISH" ? "text-emerald-500" : "text-rose-500")}>
                    {s.score}
                  </span>
                </span>
              ))}
              {signalSnapshot.topSignals.length > 3 && (
                <span className="shrink-0 text-[10px] text-[color:var(--muted-foreground)]">
                  +{signalSnapshot.topSignals.length - 3}
                </span>
              )}
            </div>
          )}

          <div className="ml-auto">
            {showSignals
              ? <ChevronUp className="h-3.5 w-3.5 text-[color:var(--muted-foreground)]" />
              : <ChevronDown className="h-3.5 w-3.5 text-[color:var(--muted-foreground)]" />
            }
          </div>
        </button>
        {showSignals && (
          <NetPressureSignalsStrip
            signals={signalSnapshot.topSignals}
            markedSymbols={markedSymbols}
            onToggleMark={toggleMark}
          />
        )}
      </div>

      {/* ── Board Area ──────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-hidden p-3 bg-[color:var(--background-elevated)]">
        <div className="flex h-full gap-3 min-h-0">
          {/* Main content: 2x2 Unified Grid */}
          <div className="flex-1 min-w-0 h-full min-h-0 grid grid-cols-2 grid-rows-2 gap-[1px] bg-[color:var(--border)] rounded-2xl border border-[color:var(--border)] shadow-[0_8px_24px_rgba(2,6,23,0.12)] overflow-hidden">
            <RankingTablePanel
              title={WINDOW_CONFIG["1m"].shortLabel}
              icon={<Clock3 className="h-3.5 w-3.5" />}
              stats={stats1m}
              showValue={showValue}
              summary={windowSummaries["1m"]}
              aggregate={aggregates["1m"]}
              symbolColors={symbolColors}
              linerMap={linerMap}
              previousCloseMap={previousCloseMap}
              markedSymbols={markedSymbols}
              onToggleMark={toggleMark}
            />
            <RankingTablePanel
              title={WINDOW_CONFIG["session"].shortLabel}
              icon={<Activity className="h-3.5 w-3.5" />}
              stats={statsSession}
              showValue={showValue}
              summary={windowSummaries["session"]}
              aggregate={aggregates["session"]}
              symbolColors={symbolColors}
              linerMap={linerMap}
              previousCloseMap={previousCloseMap}
              markedSymbols={markedSymbols}
              onToggleMark={toggleMark}
            />
            <RankingTablePanel
              title={WINDOW_CONFIG["5m"].shortLabel}
              icon={<Clock3 className="h-3.5 w-3.5" />}
              stats={stats5m}
              showValue={showValue}
              summary={windowSummaries["5m"]}
              aggregate={aggregates["5m"]}
              symbolColors={symbolColors}
              linerMap={linerMap}
              previousCloseMap={previousCloseMap}
              markedSymbols={markedSymbols}
              onToggleMark={toggleMark}
            />
            <RankingTablePanel
              title={WINDOW_CONFIG["15m"].shortLabel}
              icon={<Clock3 className="h-3.5 w-3.5" />}
              stats={stats15m}
              showValue={showValue}
              summary={windowSummaries["15m"]}
              aggregate={aggregates["15m"]}
              symbolColors={symbolColors}
              linerMap={linerMap}
              previousCloseMap={previousCloseMap}
              markedSymbols={markedSymbols}
              onToggleMark={toggleMark}
            />
          </div>

          {/* Stream Panel */}
          {showRunningTrades && (
            <RunningTradesPanel filter={filter} onFilterChange={setFilter} buys={buys} sells={sells} />
          )}
        </div>
      </div>
    </div>
  );
}
