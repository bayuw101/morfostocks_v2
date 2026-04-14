"use client";

import * as React from "react";
import { Check, Landmark } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { CollectorCard } from "@/features/collectors/components/collector-card";
import { formatDateKey } from "@/features/collectors/shared/collector-ui";
import { cn } from "@/lib/cn";

type BrokerStreamEvent =
  | {
    type: "batch_start";
    total: number;
    brokerCodes: string[];
  }
  | {
    type: "broker_start";
    brokerCode: string;
    current: number;
    total: number;
  }
  | {
    type: "broker_done";
    ok: true;
    brokerCode: string;
    brokerName?: string | null;
    current: number;
    total: number;
    fetched: number;
    rowsInserted: number;
    skipped: boolean;
    reason?: string;
  }
  | {
    type: "broker_error";
    ok?: false;
    brokerCode: string;
    current: number;
    total: number;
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

type BatchSummary = Extract<BrokerStreamEvent, { type: "done" }>;

type BrokerSyncPanelProps = {
  from: Date | null;
  to: Date | null;
};

export function BrokerSyncPanel({ from, to }: BrokerSyncPanelProps) {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [forceRewrite, setForceRewrite] = React.useState(false);
  const [batchSummary, setBatchSummary] = React.useState<BatchSummary | null>(null);
  const [progress, setProgress] = React.useState(0);
  const [statusMessage, setStatusMessage] = React.useState(
    "Loop semua broker dari reference universe dan simpan broker flow harian.",
  );

  const status = isSubmitting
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
        description: "Broker collector membutuhkan token sesi aktif Stockbit.",
      });
      return;
    }

    if (!from || !to) {
      toast({
        tone: "warning",
        title: "Date window belum lengkap",
        description: "Pilih rentang tanggal dulu agar broker activity bisa disinkronkan.",
      });
      return;
    }

    setIsSubmitting(true);
    setBatchSummary(null);
    setProgress(0);
    setStatusMessage("Memulai broker flow collector...");

    try {
      const response = await fetch("/api/collectors/broker/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          from: formatDateKey(from),
          to: formatDateKey(to),
          forceRewrite,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message || `Broker stream failed with HTTP ${response.status}.`);
      }

      if (!response.body) {
        throw new Error("Broker stream response does not have a readable body.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let sawDoneEvent = false;
      let hadSummaryErrors = false;
      let batchTotal = 0;
      let completedCount = 0;

      const handleStreamEvent = (event: BrokerStreamEvent) => {
        switch (event.type) {
          case "batch_start":
            batchTotal = event.total;
            completedCount = 0;
            setProgress(0);
            setStatusMessage(`Collecting ${event.total} brokers...`);
            break;
          case "broker_start":
            setStatusMessage(`${event.brokerCode} syncing...`);
            break;
          case "broker_done":
            completedCount += 1;
            setStatusMessage(
              event.skipped ? `${event.brokerCode} already imported.` : `${event.brokerCode} imported.`,
            );
            if (batchTotal > 0) {
              setProgress(Math.max(0, Math.min(100, Math.round((completedCount / batchTotal) * 100))));
            }
            break;
          case "broker_error":
            completedCount += 1;
            setStatusMessage(
              event.brokerCode
                ? `${event.brokerCode} failed: ${event.error}`
                : `Collector failed: ${event.error}`,
            );
            if (batchTotal > 0) {
              setProgress(Math.max(0, Math.min(100, Math.round((completedCount / batchTotal) * 100))));
            }
            break;
          case "done":
            sawDoneEvent = true;
            hadSummaryErrors = event.errorCount > 0;
            setBatchSummary(event);
            setProgress(event.total > 0 ? 100 : 0);
            setStatusMessage("Broker flow collect finished.");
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

            const payload = JSON.parse(line.slice(6)) as BrokerStreamEvent;
            handleStreamEvent(payload);
          }
        }
      }

      if (!sawDoneEvent) {
        throw new Error("Broker stream ended before a completion event was received.");
      }

      toast({
        tone: hadSummaryErrors ? "warning" : "success",
        title: "Broker flow sync selesai",
        description: "Batch broker collector selesai dan broker flow harian sudah diperbarui.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Broker sync gagal.";
      setBatchSummary(null);
      setStatusMessage(message);
      toast({
        tone: "error",
        title: "Collector broker gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<Landmark className="h-5 w-5" />}
      iconColor="#3c7b6b"
      title="Broker Flow"
      description="Loop semua broker dari reference universe untuk broker flow harian."
      status={status}
      statusText={isSubmitting ? statusMessage : undefined}
      progress={isSubmitting ? progress : undefined}
      onSync={() => void handleSync()}
      syncDisabled={!ready || !isAuthenticated || !from || !to}
      syncLabel="Sync broker flow"
    >
      <label
        className={cn(
          "group flex cursor-pointer items-stretch rounded-[22px] border pl-2 pr-4 py-1.5 text-sm transition-all duration-200",
          forceRewrite
            ? "border-[color:var(--brand)]/45 bg-[color:var(--brand-soft)] shadow-[0_18px_36px_rgba(38,76,131,0.08)]"
            : "border-[color:var(--border)] bg-[color:var(--surface-subtle)] hover:border-[color:var(--border-strong)] hover:shadow-[0_16px_30px_rgba(18,34,57,0.08)]",
          isSubmitting && "cursor-not-allowed opacity-70",
        )}
      >
        <input
          type="checkbox"
          checked={forceRewrite}
          onChange={(event) => setForceRewrite(event.target.checked)}
          disabled={isSubmitting}
          className="sr-only"
        />

        <span
          className={cn(
            "mr-3 flex min-h-[58px] w-[54px] shrink-0 items-center justify-center self-stretch rounded-[18px] border transition-all duration-200",
            forceRewrite
              ? "border-[color:var(--brand)]/18 bg-[color:var(--surface)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
              : "border-[color:var(--border)] bg-[color:var(--surface)]/88",
          )}
        >
          <span
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-[14px] border transition-all duration-200",
              forceRewrite
                ? "border-[color:var(--brand)]/18 bg-[linear-gradient(180deg,#496d9e_0%,#29486f_100%)] text-white shadow-[0_14px_26px_rgba(38,76,131,0.18)]"
                : "border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--muted-foreground)]",
            )}
          >
            <Check
              className={cn(
                "h-4 w-4 transition-all duration-200",
                forceRewrite ? "scale-105 opacity-100" : "scale-90 opacity-30",
              )}
            />
          </span>
        </span>

        <span className="min-w-0 flex-1 self-center">
          <span className="block font-semibold text-[color:var(--foreground)]">Force rewrite</span>
          <span className="mt-1 block text-xs leading-5 text-[color:var(--muted-foreground)]">
            Aktifkan untuk refetch tanggal existing; jika tidak diaktifkan, collector akan skip dan ignore existing.
          </span>
        </span>
      </label>
    </CollectorCard>
  );
}
