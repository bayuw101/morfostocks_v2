"use client";

import * as React from "react";
import { DatabaseZap, Globe } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { CollectorCard } from "@/features/collectors/components/collector-card";
import { formatInteger } from "@/features/collectors/shared/collector-ui";

type CorporateActionBackfillResponse = {
  ok: boolean;
  runId?: string;
  status?: "completed" | "partial" | "failed";
  requestedCount?: number;
  processedCount?: number;
  succeededCount?: number;
  failedCount?: number;
  failedSymbols?: string[];
  importedEventCount?: number;
  error?: string;
};

type ReferenceSyncResponse = {
  ok: boolean;
  from?: string;
  to?: string;
  brokerCount?: number;
  activityBrokerCount?: number;
  stockCount?: number;
  stockInfoEnrichedCount?: number;
  stockInfoFailedCount?: number;
  stockInfoFailedSymbols?: string[];
  brokerCodes?: string[];
  activityBrokerCodes?: string[];
  symbols?: string[];
  error?: string;
};

type ReferenceStreamEvent =
  | {
      type: "batch_start";
      brokerCount: number;
      activityBrokerCount: number;
      brokerCodes: string[];
      activityBrokerCodes: string[];
      from: string;
      to: string;
    }
  | {
      type: "broker_activity_start";
      brokerCode: string;
      current: number;
      total: number;
    }
  | {
      type: "broker_activity_done";
      brokerCode: string;
      current: number;
      total: number;
      pagesFetched: number;
    }
  | {
      type: "stock_info_start";
      total: number;
      symbols: string[];
    }
  | {
      type: "stock_info_progress";
      symbol: string;
      current: number;
      total: number;
      enriched: boolean;
    }
  | ({ type: "done" } & ReferenceSyncResponse);

type ProgressState = {
  total: number;
  completed: number;
  activeCode: string;
};

type ReferenceSyncPanelProps = {
  from: Date | null;
  to: Date | null;
};

function getPercent(progress: ProgressState) {
  if (progress.total <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round((progress.completed / progress.total) * 100)));
}

export function ReferenceSyncPanel({ from, to }: ReferenceSyncPanelProps) {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isBackfilling, setIsBackfilling] = React.useState(false);
  const [result, setResult] = React.useState<ReferenceSyncResponse | null>(null);
  const [backfillResult, setBackfillResult] = React.useState<CorporateActionBackfillResponse | null>(null);
  const [statusMessage, setStatusMessage] = React.useState(
    "Sinkronkan broker universe lalu perkaya emitent dengan stock info Stockbit.",
  );
  const [activityProgress, setActivityProgress] = React.useState<ProgressState>({
    total: 0,
    completed: 0,
    activeCode: "",
  });
  const [stockInfoProgress, setStockInfoProgress] = React.useState<ProgressState>({
    total: 0,
    completed: 0,
    activeCode: "",
  });

  const status = isSubmitting || isBackfilling
    ? "running"
    : result?.ok
      ? "success"
      : result && !result.ok
        ? "error"
        : "idle";

  const progressRows = isSubmitting
    ? [
        {
          label: "Broker activity",
          value: getPercent(activityProgress),
          helperText:
            activityProgress.total > 0
              ? `${formatInteger(activityProgress.completed)} / ${formatInteger(activityProgress.total)} broker selesai${activityProgress.activeCode ? ` • aktif ${activityProgress.activeCode}` : ""}`
              : "Menunggu batch broker dimulai.",
        },
        {
          label: "Stock info",
          value: getPercent(stockInfoProgress),
          helperText:
            stockInfoProgress.total > 0
              ? `${formatInteger(stockInfoProgress.completed)} / ${formatInteger(stockInfoProgress.total)} emitent selesai${stockInfoProgress.activeCode ? ` • aktif ${stockInfoProgress.activeCode}` : ""}`
              : "Menunggu hasil discovery emitent.",
        },
      ]
    : undefined;

  async function handleCorporateActionBackfill() {
    const accessToken = auth?.login?.accessToken;
    if (!accessToken) {
      toast({
        tone: "error",
        title: "Login Stockbit dibutuhkan",
        description: "Corporate-action backfill membutuhkan sesi Stockbit aktif.",
      });
      return;
    }

    setIsBackfilling(true);
    setBackfillResult(null);
    setStatusMessage("Backfilling corporate actions untuk seluruh emitent...");

    try {
      const response = await fetch("/api/collectors/reference/corporate-actions/backfill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({}),
      });
      const payload = await response.json() as CorporateActionBackfillResponse & { message?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.message ?? payload.error ?? "Corporate-action backfill gagal.");
      }

      setBackfillResult(payload);
      setStatusMessage(
        `Corporate-action backfill selesai: ${payload.importedEventCount ?? 0} events dari ${payload.succeededCount ?? 0} emitent.`,
      );
      toast({
        tone: payload.failedCount ? "warning" : "success",
        title: "Corporate-action backfill selesai",
        description: `${payload.processedCount ?? 0}/${payload.requestedCount ?? 0} emitent diproses, ${payload.failedCount ?? 0} gagal.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Corporate-action backfill gagal.";
      setBackfillResult({ ok: false, error: message });
      setStatusMessage(message);
      toast({ tone: "error", title: "Corporate-action backfill gagal", description: message });
    } finally {
      setIsBackfilling(false);
    }
  }

  async function handleSync() {
    const accessToken = auth?.login?.accessToken;
    if (!accessToken) {
      toast({
        tone: "error",
        title: "Login Stockbit dibutuhkan",
        description: "Reference sync membaca broker universe dari sesi Stockbit aktif.",
      });
      return;
    }

    setIsSubmitting(true);
    setResult(null);
    setStatusMessage("Memulai reference collector...");
    setActivityProgress({ total: 0, completed: 0, activeCode: "" });
    setStockInfoProgress({ total: 0, completed: 0, activeCode: "" });

    try {
      const response = await fetch("/api/collectors/reference/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          from: from ? from.toISOString().slice(0, 10) : undefined,
          to: to ? to.toISOString().slice(0, 10) : undefined,
          brokerLimit: 10,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message || `Reference stream failed with HTTP ${response.status}.`);
      }

      if (!response.body) {
        throw new Error("Reference stream response does not have a readable body.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalPayload: ReferenceSyncResponse | null = null;

      const handleStreamEvent = (event: ReferenceStreamEvent) => {
        switch (event.type) {
          case "batch_start":
            setActivityProgress({
              total: event.activityBrokerCount,
              completed: 0,
              activeCode: "",
            });
            setStockInfoProgress({
              total: 0,
              completed: 0,
              activeCode: "",
            });
            setStatusMessage(`Collecting ${event.activityBrokerCount} broker activity windows...`);
            break;
          case "broker_activity_start":
            setActivityProgress((current) => ({
              total: event.total,
              completed: current.completed,
              activeCode: event.brokerCode,
            }));
            setStatusMessage(`${event.brokerCode} broker activity syncing...`);
            break;
          case "broker_activity_done":
            setActivityProgress({
              total: event.total,
              completed: event.current,
              activeCode: event.current < event.total ? event.brokerCode : "",
            });
            setStatusMessage(`${event.brokerCode} broker activity imported.`);
            break;
          case "stock_info_start":
            setStockInfoProgress({
              total: event.total,
              completed: 0,
              activeCode: "",
            });
            setStatusMessage(`Enriching ${event.total} emitent profiles...`);
            break;
          case "stock_info_progress":
            setStockInfoProgress({
              total: event.total,
              completed: event.current,
              activeCode: event.current < event.total ? event.symbol : "",
            });
            setStatusMessage(`${event.symbol} stock info ${event.enriched ? "enriched" : "fallback saved"}.`);
            break;
          case "done":
            finalPayload = event;
            setResult(event);
            setActivityProgress((current) => ({
              ...current,
              completed: current.total,
              activeCode: "",
            }));
            setStockInfoProgress((current) => ({
              ...current,
              completed: current.total,
              activeCode: "",
            }));
            setStatusMessage(event.ok ? "Reference collect finished." : (event.error ?? "Reference sync gagal."));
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

            const payload = JSON.parse(line.slice(6)) as ReferenceStreamEvent;
            handleStreamEvent(payload);
          }
        }
      }

      if (!finalPayload) {
        throw new Error("Reference stream ended before a completion event was received.");
      }

      const completedPayload = finalPayload as ReferenceSyncResponse;

      if (!completedPayload.ok) {
        throw new Error(completedPayload.error || "Reference sync gagal.");
      }

      toast({
        tone: completedPayload.stockInfoFailedCount ? "warning" : "success",
        title: "Reference sync selesai",
        description:
          completedPayload.stockInfoFailedCount && completedPayload.stockInfoFailedCount > 0
            ? `${completedPayload.brokerCount ?? 0} brokers dan ${completedPayload.stockCount ?? 0} emitent diperbarui. ${completedPayload.stockInfoFailedCount} emitent fallback tanpa stock info penuh.`
            : `${completedPayload.brokerCount ?? 0} brokers dan ${completedPayload.stockCount ?? 0} emitent diperbarui.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Reference sync gagal.";
      setResult({ ok: false, error: message });
      setStatusMessage(message);
      toast({
        tone: "error",
        title: "Reference sync gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<Globe className="h-5 w-5" />}
      iconColor="#6d8fc4"
      title="Reference"
      description="Broker & emitent universe dari Stockbit"
      status={status}
      statusText={isSubmitting || isBackfilling ? statusMessage : undefined}
      progressRows={progressRows}
      onSync={() => void handleSync()}
      syncDisabled={!ready || !isAuthenticated || !from || !to || isBackfilling}
      syncLabel="Sync reference"
    >
      <div className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[color:var(--foreground)]">Corporate-action history</p>
            <p className="text-xs text-[color:var(--muted-foreground)]">
              Backfill maksimal 30 event Stockbit untuk seluruh emitent lokal. Event yang sudah ada akan di-upsert secara idempotent.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!ready || !isAuthenticated || isSubmitting || isBackfilling}
            onClick={() => void handleCorporateActionBackfill()}
          >
            <DatabaseZap className="h-4 w-4" />
            {isBackfilling ? "Backfilling..." : "Backfill corporate actions"}
          </Button>
        </div>
        {backfillResult ? (
          <div className="mt-3 rounded-xl bg-[color:var(--surface-subtle)] px-3 py-2 text-xs text-[color:var(--muted-foreground)]">
            {backfillResult.ok
              ? `${backfillResult.importedEventCount ?? 0} events · ${backfillResult.succeededCount ?? 0} sukses · ${backfillResult.failedCount ?? 0} gagal`
              : backfillResult.error}
          </div>
        ) : null}
      </div>
    </CollectorCard>
  );
}
