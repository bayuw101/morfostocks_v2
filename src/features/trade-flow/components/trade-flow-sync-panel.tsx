"use client";

import * as React from "react";
import { Activity } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { CollectorCard } from "@/features/collectors/components/collector-card";
import { formatDateKey, formatInteger } from "@/features/collectors/shared/collector-ui";

type SymbolRunState = {
  symbol: string;
  status: "queued" | "running" | "success" | "skipped" | "error";
  expectedWindowTrades?: number;
  fetchedTradesTotal?: number;
  error?: string;
};

type TradeFlowStreamEvent =
  | {
      type: "batch_start";
      total: number;
      windowDates: number;
      symbols: string[];
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      expectedWindowTrades: number;
    }
  | {
      type: "page_progress";
      symbol: string;
      date: string;
      tradeNumber: string;
      totalTradesFetched: number;
      expectedTrades?: number;
    }
  | {
      type: "symbol_done";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      finalImported: number;
      fetched: number;
      inserted: number;
      skipped: boolean;
      reason?: string;
    }
  | {
      type: "symbol_error";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
      error: string;
      fatal: boolean;
    }
  | {
      type: "done";
      total: number;
      completed: number;
      successCount: number;
      skippedCount: number;
      errorCount: number;
    };

type BatchSummary = Extract<TradeFlowStreamEvent, { type: "done" }>;

type TradeFlowSyncPanelProps = {
  symbols: string[];
  from: Date | null;
  to: Date | null;
};

function normalizeSymbols(symbols: string[]) {
  return Array.from(
    new Set(
      symbols
        .map((symbol) => symbol.trim().toUpperCase())
        .filter((symbol) => /^[A-Z]{4}$/.test(symbol)),
    ),
  );
}

function createInitialRunStates(symbols: string[]): SymbolRunState[] {
  return symbols.map((symbol) => ({
    symbol,
    status: "queued",
    fetchedTradesTotal: 0,
  }));
}

function upsertRunState(
  states: SymbolRunState[],
  symbol: string,
  updater: (current: SymbolRunState) => SymbolRunState,
) {
  return states.map((state) => (state.symbol === symbol ? updater(state) : state));
}

function getActiveRunState(states: SymbolRunState[]) {
  return states.find((state) => state.status === "running") ?? null;
}

function getActiveTradePercent(state: SymbolRunState | null) {
  if (!state) {
    return 0;
  }

  const expectedTrades = state.expectedWindowTrades ?? 0;
  const fetchedTrades = state.fetchedTradesTotal ?? 0;

  if (expectedTrades <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round((fetchedTrades / expectedTrades) * 100)));
}

function getActiveTradeHelper(state: SymbolRunState | null) {
  if (!state) {
    return "Menunggu emitent aktif dimulai.";
  }

  const fetchedTrades = state.fetchedTradesTotal ?? 0;
  const expectedTrades = state.expectedWindowTrades ?? 0;

  if (expectedTrades <= 0) {
    return `${state.symbol} • total trades dari OHLCV belum tersedia.`;
  }

  return `${state.symbol} • ${formatInteger(fetchedTrades)} / ${formatInteger(expectedTrades)} trades`;
}

export function TradeFlowSyncPanel({ symbols, from, to }: TradeFlowSyncPanelProps) {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [runStates, setRunStates] = React.useState<SymbolRunState[]>([]);
  const [batchSummary, setBatchSummary] = React.useState<BatchSummary | null>(null);
  const [statusMessage, setStatusMessage] = React.useState(
    "Pilih emitent lalu jalankan collector Trade Flow.",
  );

  const parsedSymbols = React.useMemo(() => normalizeSymbols(symbols), [symbols]);
  const hasSelection = parsedSymbols.length > 0;
  const completedCount = runStates.filter((state) =>
    ["success", "skipped", "error"].includes(state.status),
  ).length;
  const overallPercent =
    runStates.length > 0 ? Math.round((completedCount / runStates.length) * 100) : 0;
  const activeRunState = React.useMemo(() => getActiveRunState(runStates), [runStates]);
  const activeTradePercent = getActiveTradePercent(activeRunState);
  const progressRows = isSubmitting
    ? [
        {
          label: "Completed emitent",
          value: overallPercent,
          helperText: `${formatInteger(completedCount)} / ${formatInteger(runStates.length)} emitent selesai`,
        },
        {
          label: activeRunState ? `${activeRunState.symbol} trades` : "Active emitent trades",
          value: activeTradePercent,
          helperText: getActiveTradeHelper(activeRunState),
        },
      ]
    : undefined;

  const cardStatus = isSubmitting
    ? "running"
    : batchSummary && batchSummary.errorCount > 0
      ? "error"
      : batchSummary
        ? "success"
        : "idle";

  async function handleSync() {
    const accessToken = auth?.login?.accessToken;
    if (!accessToken) {
      toast({
        tone: "error",
        title: "Login Stockbit dibutuhkan",
        description: "Collector Trade Flow membutuhkan token sesi aktif Stockbit.",
      });
      return;
    }

    if (parsedSymbols.length === 0) {
      toast({
        tone: "warning",
        title: "Emitent belum dipilih",
        description: "Pilih minimal satu emitent di workspace collector.",
      });
      return;
    }

    setIsSubmitting(true);
    setRunStates(createInitialRunStates(parsedSymbols));
    setBatchSummary(null);
    setStatusMessage("Memulai collector Trade Flow...");

    let sawDoneEvent = false;
    let hadSummaryErrors = false;

    try {
      const response = await fetch("/api/collectors/trade-flow/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          symbols: parsedSymbols,
          from: formatDateKey(from),
          to: formatDateKey(to),
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message || `Trade Flow stream failed with HTTP ${response.status}.`);
      }

      if (!response.body) {
        throw new Error("Trade Flow stream response does not have a readable body.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleStreamEvent = (event: TradeFlowStreamEvent) => {
        switch (event.type) {
          case "batch_start":
            setRunStates(createInitialRunStates(event.symbols));
            setStatusMessage(`Collecting ${event.total} stocks...`);
            break;
          case "symbol_start":
            setStatusMessage(`${event.symbol} started.`);
            setRunStates((current) =>
              upsertRunState(current, event.symbol, (state) => ({
                ...state,
                status: "running",
                expectedWindowTrades: event.expectedWindowTrades,
                fetchedTradesTotal: 0,
                error: undefined,
              })),
            );
            break;
          case "page_progress":
            setStatusMessage(`${event.symbol} syncing...`);
            setRunStates((current) =>
              upsertRunState(current, event.symbol, (state) => ({
                ...state,
                fetchedTradesTotal: event.totalTradesFetched,
                expectedWindowTrades: state.expectedWindowTrades ?? event.expectedTrades,
              })),
            );
            break;
          case "symbol_done":
            setStatusMessage(
              event.skipped ? `${event.symbol} already imported.` : `${event.symbol} imported.`,
            );
            setRunStates((current) =>
              upsertRunState(current, event.symbol, (state) => ({
                ...state,
                status: event.skipped ? "skipped" : "success",
              })),
            );
            break;
          case "symbol_error":
            setStatusMessage(event.symbol ? `${event.symbol} failed.` : "Collector failed.");
            if (event.symbol) {
              setRunStates((current) =>
                upsertRunState(current, event.symbol, (state) => ({
                  ...state,
                  status: "error",
                  error: event.error,
                })),
              );
            }
            break;
          case "done":
            sawDoneEvent = true;
            hadSummaryErrors = event.errorCount > 0;
            setBatchSummary(event);
            setStatusMessage("Trade Flow collect finished.");
            break;
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });

        while (buffer.includes("\n\n")) {
          const boundaryIndex = buffer.indexOf("\n\n");
          const rawEvent = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);

          for (const line of rawEvent.split("\n")) {
            if (!line.startsWith("data: ")) {
              continue;
            }

            const payload = JSON.parse(line.slice(6)) as TradeFlowStreamEvent;
            handleStreamEvent(payload);
          }
        }
      }

      if (!sawDoneEvent) {
        throw new Error("Trade Flow stream ended before a completion event was received.");
      }

      toast({
        tone: hadSummaryErrors ? "warning" : "success",
        title: "Trade Flow collect selesai",
        description: "Progress stream selesai dan hasil import sudah diperbarui.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Trade Flow stream failed.";
      setStatusMessage(message);
      setRunStates((current) =>
        current.map((state) =>
          state.status === "running"
            ? {
                ...state,
                status: "error",
                error: message,
              }
            : state,
        ),
      );
      toast({
        tone: "error",
        title: "Collector Trade Flow gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<Activity className="h-5 w-5" />}
      iconColor="#c05d7e"
      title="Trade Flow"
      description="Running-trade flow collector"
      status={cardStatus}
      statusText={statusMessage}
      progressRows={progressRows}
      onSync={() => void handleSync()}
      syncDisabled={!ready || !isAuthenticated || !hasSelection || !from || !to}
      syncLabel="Collect Trade Flow"
    />
  );
}
