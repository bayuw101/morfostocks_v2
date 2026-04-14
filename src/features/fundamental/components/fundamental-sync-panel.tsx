"use client";

import * as React from "react";
import { LineChart } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { CollectorCard } from "@/features/collectors/components/collector-card";

type FundamentalSyncResult = {
  ok: boolean;
  snapshotDate?: string;
  successCount?: number;
  skippedCount?: number;
  errorCount?: number;
  results?: Array<{
    symbol: string;
    ok: boolean;
    error?: string;
    skipped?: boolean;
  }>;
  error?: string;
};

type FundamentalStreamEvent =
  | {
      type: "batch_start";
      total: number;
      symbols: string[];
      snapshotDate: string;
    }
  | {
      type: "symbol_start";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
    }
  | {
      type: "symbol_done";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
      skipped?: boolean;
    }
  | {
      type: "symbol_error";
      symbol: string;
      current: number;
      total: number;
      snapshotDate: string;
      error: string;
    }
  | ({
      type: "done";
      total: number;
      completed: number;
    } & FundamentalSyncResult);

type FundamentalSyncPanelProps = {
  symbols: string[];
};

export function FundamentalSyncPanel({ symbols }: FundamentalSyncPanelProps) {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [result, setResult] = React.useState<FundamentalSyncResult | null>(null);
  const [progress, setProgress] = React.useState(0);
  const [statusMessage, setStatusMessage] = React.useState("Ready to sync key stats.");

  const hasSelection = symbols.length > 0;
  const hasPartialFailure = (result?.successCount ?? 0) > 0 && (result?.errorCount ?? 0) > 0;
  const hasOnlyFailures = (result?.successCount ?? 0) === 0 && (result?.errorCount ?? 0) > 0;
  const isErrorState = hasOnlyFailures || Boolean(result && !result.ok && !hasPartialFailure);

  const status = isSubmitting
    ? "running"
    : result?.ok && !isErrorState
      ? "success"
      : result && isErrorState
        ? "error"
        : "idle";

  async function handleSync() {
    const accessToken = auth?.login?.accessToken;
    if (!accessToken) {
      toast({
        tone: "error",
        title: "Login Stockbit dibutuhkan",
        description: "Collector keystats memakai token sesi Stockbit aktif.",
      });
      return;
    }

    if (!hasSelection) {
      toast({
        tone: "warning",
        title: "Emitent belum dipilih",
        description: "Pilih emitent di workspace collector dulu.",
      });
      return;
    }

    setIsSubmitting(true);
    setResult(null);
    setProgress(0);
    setStatusMessage("Memulai sync key stats...");

    try {
      const response = await fetch("/api/collectors/fundamental/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          symbols,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | (FundamentalSyncResult & { message?: string })
          | null;
        throw new Error(payload?.message || payload?.error || "Fundamental sync gagal.");
      }

      if (!response.body) {
        throw new Error("Fundamental stream response does not have a readable body.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let sawDoneEvent = false;
      let finalPayload: FundamentalSyncResult | null = null;

      const handleStreamEvent = (event: FundamentalStreamEvent) => {
        switch (event.type) {
          case "batch_start":
            setProgress(0);
            setStatusMessage(`Collecting ${event.total} stocks...`);
            break;
          case "symbol_start":
            setStatusMessage(`Syncing ${event.symbol} (${event.current}/${event.total})...`);
            if (event.total > 0) {
              setProgress(Math.max(0, Math.min(100, Math.round(((event.current - 1) / event.total) * 100))));
            }
            break;
          case "symbol_done":
            setStatusMessage(event.skipped ? `${event.symbol} unchanged.` : `${event.symbol} synced.`);
            if (event.total > 0) {
              setProgress(Math.max(0, Math.min(100, Math.round((event.current / event.total) * 100))));
            }
            break;
          case "symbol_error":
            setStatusMessage(`${event.symbol} failed.`);
            if (event.total > 0) {
              setProgress(Math.max(0, Math.min(100, Math.round((event.current / event.total) * 100))));
            }
            break;
          case "done":
            sawDoneEvent = true;
            finalPayload = {
              ok: event.ok,
              snapshotDate: event.snapshotDate,
              successCount: event.successCount,
              skippedCount: event.skippedCount,
              errorCount: event.errorCount,
              results: event.results,
              error: event.error,
            };
            setResult(finalPayload);
            setProgress(event.total > 0 ? 100 : 0);
            setStatusMessage("Key stats sync selesai.");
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

            const payload = JSON.parse(line.slice(6)) as FundamentalStreamEvent;
            handleStreamEvent(payload);
          }
        }
      }

      if (!sawDoneEvent || !finalPayload) {
        throw new Error("Fundamental stream ended before a completion event was received.");
      }

      const completedPayload: FundamentalSyncResult = finalPayload;

      toast({
        tone: (completedPayload.errorCount ?? 0) > 0 ? "warning" : "success",
        title: "Fundamental sync selesai",
        description: `${completedPayload.successCount ?? 0} updated, ${completedPayload.skippedCount ?? 0} unchanged, ${completedPayload.errorCount ?? 0} error. Snapshot ${completedPayload.snapshotDate ?? "-"}.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Fundamental sync gagal.";
      setResult({ ok: false, error: message });
      setStatusMessage(message);
      toast({
        tone: "error",
        title: "Collector fundamental gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<LineChart className="h-5 w-5" />}
      iconColor="#e09f3e"
      title="Fundamental"
      description="Key stats snapshots dari Stockbit"
      status={status}
      statusText={isSubmitting ? statusMessage : undefined}
      progress={isSubmitting ? progress : undefined}
      onSync={() => void handleSync()}
      syncDisabled={!ready || !isAuthenticated || !hasSelection}
      syncLabel="Sync key stats"
    />
  );
}
