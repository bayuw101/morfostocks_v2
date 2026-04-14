"use client";

import * as React from "react";
import { BarChart3 } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { CollectorCard } from "@/features/collectors/components/collector-card";
import { formatDateKey, formatInteger } from "@/features/collectors/shared/collector-ui";

type OhlcRunState = {
  symbol: string;
  status: "queued" | "running" | "success" | "skipped" | "error";
  totalDates?: number;
  matchedDatesFetched?: number;
  currentPage?: number;
  totalPages?: number;
  alreadyImported?: number;
  reason?: string;
  error?: string;
};

type OhlcErrorBreakdown = {
  reason: string;
  count: number;
  sampleSymbols: string[];
};

type OhlcCoverageAudit = {
  requestedSymbols: number;
  tradingDays: number;
  coveredSymbols: number;
  fullCoverageSymbols: number;
  partialCoverageSymbols: number;
  missingSymbols: string[];
  partialSymbols: string[];
};

type OhlcStreamEvent =
  | {
      type: "batch_start";
      total: number;
      symbols: string[];
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
    }
  | {
      type: "fetch_plan";
      symbol: string;
      totalDates: number;
      totalPages: number;
    }
  | {
      type: "page_progress";
      symbol: string;
      currentPage: number;
      totalPages: number;
      fetchedRows: number;
      matchedDatesFetched: number;
      totalDates: number;
    }
  | {
      type: "symbol_done";
      symbol: string;
      current: number;
      total: number;
      windowDates: number;
      alreadyImported: number;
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
      errorBreakdown?: OhlcErrorBreakdown[];
      audit?: OhlcCoverageAudit;
    };

type BatchSummary = Extract<OhlcStreamEvent, { type: "done" }>;

function createInitialRunStates(symbols: string[]) {
  const normalizedSymbols = symbols.includes("IHSG") ? symbols : ["IHSG", ...symbols];

  return normalizedSymbols.map((symbol) => ({
    symbol,
    status: "queued" as const,
    matchedDatesFetched: 0,
  }));
}

function upsertRunState(
  states: OhlcRunState[],
  symbol: string,
  updater: (current: OhlcRunState) => OhlcRunState,
) {
  return states.map((state) => (state.symbol === symbol ? updater(state) : state));
}

type OhlcSyncPanelProps = {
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

export function OhlcSyncPanel({ symbols, from, to }: OhlcSyncPanelProps) {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [runStates, setRunStates] = React.useState<OhlcRunState[]>([]);
  const [batchSummary, setBatchSummary] = React.useState<BatchSummary | null>(null);
  const [statusMessage, setStatusMessage] = React.useState(
    "Run OHLCV dulu agar collector lain punya base data yang rapi.",
  );

  const parsedSymbols = React.useMemo(() => normalizeSymbols(symbols), [symbols]);
  const hasSelection = parsedSymbols.length > 0;
  const completedCount = runStates.filter((state) =>
    ["success", "skipped", "error"].includes(state.status),
  ).length;
  const overallPercent =
    runStates.length > 0 ? Math.round((completedCount / runStates.length) * 100) : 0;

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
        description: "Sync OHLCV memakai token sesi aktif untuk mengambil historical summary dari Stockbit.",
      });
      return;
    }

    if (parsedSymbols.length === 0) {
      toast({
        tone: "warning",
        title: "Emitent belum dipilih",
        description: "Pilih minimal satu emitent di workspace collector. IHSG akan ditambahkan otomatis.",
      });
      return;
    }

    setIsSubmitting(true);
    setRunStates(createInitialRunStates(parsedSymbols));
    setBatchSummary(null);
    setStatusMessage("Memulai collector OHLCV...");

    let sawDoneEvent = false;
    let hadSummaryErrors = false;

    try {
      const response = await fetch("/api/collectors/ohlc/stream", {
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
        throw new Error(payload?.message || `OHLCV stream failed with HTTP ${response.status}.`);
      }

      if (!response.body) {
        throw new Error("OHLCV stream response does not have a readable body.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleStreamEvent = (event: OhlcStreamEvent) => {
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
                totalDates: event.windowDates,
                alreadyImported: event.alreadyImported,
                matchedDatesFetched: 0,
                error: undefined,
                reason: undefined,
              })),
            );
            break;
          case "fetch_plan":
            setRunStates((current) =>
              upsertRunState(current, event.symbol, (state) => ({
                ...state,
                totalDates: event.totalDates,
                totalPages: event.totalPages,
              })),
            );
            break;
          case "page_progress":
            setStatusMessage(`${event.symbol} syncing...`);
            setRunStates((current) =>
              upsertRunState(current, event.symbol, (state) => ({
                ...state,
                currentPage: event.currentPage,
                totalPages: event.totalPages,
                matchedDatesFetched: event.matchedDatesFetched,
                totalDates: event.totalDates,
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
                matchedDatesFetched: event.inserted,
                reason: event.reason,
              })),
            );
            break;
          case "symbol_error":
            setStatusMessage(
              event.symbol ? `${event.symbol} failed: ${event.error}` : `Collector failed: ${event.error}`,
            );
            setRunStates((current) =>
              event.symbol
                ? upsertRunState(current, event.symbol, (state) => ({
                    ...state,
                    status: "error",
                    error: event.error,
                  }))
                : current.map((state) =>
                    state.status === "running"
                      ? {
                          ...state,
                          status: "error",
                          error: event.error,
                        }
                      : state,
                  ),
            );
            break;
          case "done":
            sawDoneEvent = true;
            hadSummaryErrors = event.errorCount > 0;
            setBatchSummary(event);
            setStatusMessage(
              event.errorCount > 0
                ? `OHLCV collect finished with ${formatInteger(event.errorCount)} errors.`
                : "OHLCV collect finished.",
            );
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

            const payload = JSON.parse(line.slice(6)) as OhlcStreamEvent;
            handleStreamEvent(payload);
          }
        }
      }

      if (!sawDoneEvent) {
        throw new Error("OHLCV stream ended before a completion event was received.");
      }

      toast({
        tone: hadSummaryErrors ? "warning" : "success",
        title: "OHLCV collect selesai",
        description:
          hadSummaryErrors
            ? "Progress stream selesai dengan error summary. Cek breakdown di card collector."
            : "Progress stream selesai dan data OHLCV sudah diperbarui.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "OHLCV stream failed.";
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
        title: "Collector OHLCV gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<BarChart3 className="h-5 w-5" />}
      iconColor="#4e9f6d"
      title="OHLCV"
      description="Base market data — jalankan pertama"
      status={cardStatus}
      statusText={statusMessage}
      progress={overallPercent}
      onSync={() => void handleSync()}
      syncDisabled={!ready || !isAuthenticated || !hasSelection || !from || !to}
      syncLabel="Collect OHLCV"
    >
      {batchSummary ? (
        <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-3">
          <div className="grid gap-2 text-xs text-[color:var(--muted-foreground)] md:grid-cols-3">
            <p>
              <span className="font-semibold text-[color:var(--foreground)]">
                {formatInteger(batchSummary.successCount)}
              </span>{" "}
              success
            </p>
            <p>
              <span className="font-semibold text-[color:var(--foreground)]">
                {formatInteger(batchSummary.skippedCount)}
              </span>{" "}
              skipped
            </p>
            <p>
              <span className="font-semibold text-[color:var(--foreground)]">
                {formatInteger(batchSummary.errorCount)}
              </span>{" "}
              error
            </p>
          </div>

          {batchSummary.audit ? (
            <div className="mt-3 rounded-[14px] border border-[color:var(--border)]/70 bg-[color:var(--surface)] px-3 py-2.5 text-xs text-[color:var(--muted-foreground)]">
              <p>
                Coverage:{" "}
                <span className="font-semibold text-[color:var(--foreground)]">
                  {formatInteger(batchSummary.audit.fullCoverageSymbols)} / {formatInteger(batchSummary.audit.requestedSymbols)}
                </span>{" "}
                symbols full for{" "}
                <span className="font-semibold text-[color:var(--foreground)]">
                  {formatInteger(batchSummary.audit.tradingDays)}
                </span>{" "}
                trading days.
              </p>
              {batchSummary.audit.partialCoverageSymbols > 0 ? (
                <p className="mt-1">
                  Partial: {batchSummary.audit.partialSymbols.join(", ")}
                </p>
              ) : null}
              {batchSummary.audit.missingSymbols.length > 0 ? (
                <p className="mt-1">
                  Missing: {batchSummary.audit.missingSymbols.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}

          {batchSummary.errorBreakdown && batchSummary.errorBreakdown.length > 0 ? (
            <div className="mt-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                Error Breakdown
              </p>
              <div className="space-y-2">
                {batchSummary.errorBreakdown.slice(0, 4).map((entry) => (
                  <div
                    key={entry.reason}
                    className="rounded-[14px] border border-[color:var(--danger)]/15 bg-[color:var(--surface)] px-3 py-2 text-xs text-[color:var(--muted-foreground)]"
                  >
                    <p>
                      <span className="font-semibold text-[color:var(--foreground)]">
                        {formatInteger(entry.count)}
                      </span>{" "}
                      • {entry.reason}
                    </p>
                    {entry.sampleSymbols.length > 0 ? (
                      <p className="mt-1">
                        Sample: {entry.sampleSymbols.join(", ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </CollectorCard>
  );
}
