"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Pause, Play, RefreshCcw, Search, Star, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { deriveNetPressureIntelligence } from "./net-pressure-intelligence";
import { OpportunityInspector, OpportunityRadar, RegimeHero, type OpportunityFilter } from "./net-pressure-decision-board";
import { deriveBookConfirmation } from "./net-pressure-book-confirmation";
import { selectEagleEyeFocusCandidates } from "./net-pressure-eagle-eye";
import { HotWatchlistFocus } from "./net-pressure-hot-watchlist-focus";
import { useFocusOrderbook } from "../live/use-focus-orderbook";
import { useNetPressureEngineV2 } from "./use-net-pressure-engine-v2";

const HIGHLIGHTS = ["bg-amber-500/20 border-l-4 border-l-amber-500", "bg-cyan-500/20 border-l-4 border-l-cyan-500", "bg-fuchsia-500/20 border-l-4 border-l-fuchsia-500", "bg-lime-500/20 border-l-4 border-l-lime-500"];

export function NetPressureWorkspaceV4() {
  const [showValue, setShowValueLocal] = useState(true);
  const [filter, setFilter] = useState<OpportunityFilter>("ALL");
  const [query, setQuery] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [markedSymbols, setMarkedSymbols] = useState<Record<string, { color: string; price: number }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const stored = localStorage.getItem("morfostocks_starred_symbols");
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });
  const engine = useNetPressureEngineV2();
  const toggleMark = useCallback((symbol: string, price: number) => setMarkedSymbols((current) => {
    const next = { ...current };
    if (next[symbol]) delete next[symbol];
    else next[symbol] = { color: HIGHLIGHTS[Object.keys(next).length % HIGHLIGHTS.length], price };
    try { localStorage.setItem("morfostocks_starred_symbols", JSON.stringify(next)); } catch {}
    return next;
  }), []);
  const changeMetric = useCallback((value: boolean) => { setShowValueLocal(value); engine.setShowValue(value); }, [engine]);

  const intelligence = useMemo(() => deriveNetPressureIntelligence({
    stats1m: engine.stats1m, stats5m: engine.stats5m, stats15m: engine.stats15m,
    statsSession: engine.statsSession, previousCloseMap: engine.previousCloseMap,
    signalSnapshot: engine.signalSnapshot,
  }), [engine.stats1m, engine.stats5m, engine.stats15m, engine.statsSession, engine.previousCloseMap, engine.signalSnapshot]);
  const proposedFocus = useMemo(() => selectEagleEyeFocusCandidates(
    intelligence.opportunities,
    Object.keys(markedSymbols),
  ), [intelligence.opportunities, markedSymbols]);
  const proposedFocusRef = useRef(proposedFocus);
  const [stableFocusSymbols, setStableFocusSymbols] = useState<string[]>([]);
  useEffect(() => { proposedFocusRef.current = proposedFocus; }, [proposedFocus]);
  useEffect(() => {
    if (!engine.isPlaying) return;
    const updateFocus = () => {
      const next = proposedFocusRef.current.map((item) => item.symbol);
      setStableFocusSymbols((current) => current.join(",") === next.join(",") ? current : next);
    };
    const initialTimer = window.setTimeout(updateFocus, 0);
    const interval = window.setInterval(updateFocus, 10_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [engine.isPlaying]);
  const activeFocusSymbols = useMemo(
    () => engine.isPlaying ? stableFocusSymbols : [],
    [engine.isPlaying, stableFocusSymbols],
  );
  const stableFocus = useMemo(() => activeFocusSymbols
    .map((symbol) => proposedFocus.find((item) => item.symbol === symbol))
    .filter((item): item is NonNullable<typeof item> => Boolean(item)), [activeFocusSymbols, proposedFocus]);
  const focusBook = useFocusOrderbook({ symbols: activeFocusSymbols, enabled: engine.isPlaying });
  const focusItems = useMemo(() => stableFocus.map((candidate) => ({
    candidate,
    confirmation: deriveBookConfirmation(
      candidate.opportunity,
      focusBook.snapshots[candidate.symbol] ?? null,
    ),
  })), [focusBook.snapshots, stableFocus]);

  const visible = useMemo(() => intelligence.opportunities.filter((item) => {
    if (query && !item.symbol.includes(query.trim().toUpperCase())) return false;
    if (filter === "BULLISH" || filter === "BEARISH") return item.bias === filter;
    if (filter === "HIGH") return item.confidence === "HIGH";
    if (filter === "WATCHED") return Boolean(markedSymbols[item.symbol]);
    return true;
  }).slice(0, 30), [intelligence.opportunities, filter, query, markedSymbols]);
  const selected = intelligence.opportunities.find((item) => item.symbol === selectedSymbol) ?? visible[0] ?? null;

  const diagnostics = engine.tapeDiagnostics;
  const lastTradeAge = diagnostics.lastAcceptedTradeAt ? `${Math.floor((engine.tapeNow - diagnostics.lastAcceptedTradeAt) / 1000)}s` : "—";
  const rejected = diagnostics.rowsWithoutData + diagnostics.parserRejects;

  return <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[color:var(--background-elevated)] font-sans">
    <Panel as="header" className="m-2 mb-0 shrink-0 rounded-2xl p-2.5 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><div className="flex items-center gap-2"><h1 className="text-sm font-black tracking-tight">Net Pressure</h1><Badge className="px-1.5 py-0.5 text-[8px]">V4</Badge></div><p className="truncate text-[9px] text-[color:var(--muted-foreground)]">Whole-market tradebook Eagle Eye</p></div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => engine.setPersistEnabled(!engine.persistEnabled)} className="flex h-8 items-center gap-1.5 rounded-lg border border-[color:var(--border)] px-2 text-[9px] font-bold">{engine.persistEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />} Store {engine.persistedTrades.toLocaleString("id-ID")}{engine.flushInFlight && <RefreshCcw className="h-3 w-3 animate-spin" />}</button>
          <div className="flex h-8 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-0.5">{[[false,"LOT"],[true,"VALUE"]] .map(([value,label]) => <button key={label as string} type="button" onClick={() => changeMetric(value as boolean)} className={cn("rounded-md px-2 text-[9px] font-black", showValue === value && "bg-[color:var(--surface)] shadow-sm")}>{label as string}</button>)}</div>
          <Button size="sm" onClick={engine.handlePlayToggle} disabled={!engine.wsKeyReady} className={cn("h-8 rounded-lg px-3 text-[10px] active:scale-[0.97]", engine.isPlaying ? "bg-[color:var(--danger)]" : "bg-[color:var(--foreground)]")} >{engine.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{engine.isPlaying ? "Stop" : "Start"}</Button>
        </div>
      </div>
      <div className="mt-2 flex min-w-0 gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <HealthChip label="Tape" value={engine.tapeState} active={engine.tapeState === "LIVE"} />
        <HealthChip label="Frames" value={diagnostics.framesReceived.toLocaleString("id-ID")} />
        <HealthChip label="Decoded" value={diagnostics.rowsDecoded.toLocaleString("id-ID")} />
        <HealthChip label="Trades" value={engine.receivedTrades.toLocaleString("id-ID")} />
        <HealthChip label="Rejected" value={rejected.toLocaleString("id-ID")} warning={rejected > 0} />
        <HealthChip label="Errors" value={diagnostics.decodeErrors.toLocaleString("id-ID")} warning={diagnostics.decodeErrors > 0} />
        <HealthChip label="Queue" value={diagnostics.queueDepth.toLocaleString("id-ID")} />
        <HealthChip label="Last" value={lastTradeAge} />
      </div>
    </Panel>
    <RegimeHero regime={intelligence.regime} />
    <HotWatchlistFocus items={focusItems} orderbookStatus={focusBook.status} />
    <Panel className="m-2 mt-0 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl shadow-none">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[color:var(--border)] px-3 py-2"><div className="mr-1 flex items-center gap-1.5"><Zap className="h-4 w-4 text-[color:var(--brand)]" /><span className="text-xs font-black">Opportunity radar</span><span className="font-mono text-[10px] text-[color:var(--muted-foreground)]">{visible.length}</span></div>{(["ALL","BULLISH","BEARISH","HIGH","WATCHED"] as OpportunityFilter[]).map((item) => <button key={item} type="button" onClick={() => setFilter(item)} className={cn("h-7 rounded-lg px-2 text-[9px] font-black", filter === item ? "bg-[color:var(--foreground)] text-[color:var(--background)]" : "bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]")}>{item === "WATCHED" ? <span className="flex items-center gap-1"><Star className="h-3 w-3" /> WATCHED</span> : item}</button>)}<label className="relative ml-auto"><Search className="absolute left-2 top-2 h-3 w-3 text-[color:var(--muted-foreground)]" /><input aria-label="Search symbol" value={query} onChange={(event) => setQuery(event.target.value)} className="h-7 w-28 rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] pl-7 pr-2 text-[10px] uppercase outline-none focus:border-[color:var(--brand)]" /></label></div>
      <div className="grid min-h-0 flex-1 xl:grid-cols-[minmax(0,1fr)_300px]"><div className="min-h-[260px] min-w-0 overflow-auto"><OpportunityRadar opportunities={visible} selectedSymbol={selected?.symbol ?? null} onSelect={setSelectedSymbol} markedSymbols={markedSymbols} onToggleMark={toggleMark} /></div><OpportunityInspector opportunity={selected} /></div>
    </Panel>
  </div>;
}

function HealthChip({
  label,
  value,
  active,
  warning,
}: {
  label: string;
  value: string;
  active?: boolean;
  warning?: boolean;
}) {
  return (
    <div className="flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2 text-[9px]">
      <span className="font-semibold uppercase text-[color:var(--muted-foreground)]">{label}</span>
      <span
        className={cn(
          "font-mono font-black",
          active && "text-[color:var(--success)]",
          warning && "text-[color:var(--danger)]",
        )}
      >
        {value}
      </span>
    </div>
  );
}
