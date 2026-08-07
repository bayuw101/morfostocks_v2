"use client";

import * as React from "react";
import { CloudDownload, FileUp, Files } from "lucide-react";

import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/providers/toast-provider";
import { CollectorCard } from "@/features/collectors/components/collector-card";
import type { OwnershipChangeSummary } from "@/features/ownership/types";

type OwnershipUploadResult =
  | {
      ok: true;
      snapshotDate: string;
      sourceFileName: string;
      mode: "initial_seed" | "replace_same_snapshot" | "advanced_snapshot";
      parsedCount: number;
      currentCount: number;
      changeCount: number;
      changeSummary: OwnershipChangeSummary;
      previousSnapshotDate?: string | null;
    }
  | {
      ok: false;
      error: string;
    };

type OwnershipIdxSyncResult =
  | {
      ok: true;
      year: number;
      discoveredCount: number;
      skippedCount: number;
      importedCount: number;
      failedCount: number;
      imports: OwnershipUploadResult[];
      skipped: Array<{ fileName: string; reason: string }>;
      failures: Array<{ fileName: string; error: string }>;
    }
  | {
      ok: false;
      error: string;
    };

function formatFileSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function describeUploadResult(result: Extract<OwnershipUploadResult, { ok: true }>) {
  if (result.mode === "initial_seed") {
    return `Seed latest state ${result.snapshotDate} dengan ${result.currentCount} holders.`;
  }

  if (result.mode === "replace_same_snapshot") {
    if (result.changeCount > 0) {
      return `Snapshot ${result.snapshotDate} direvisi. ${result.changeCount} changes tercatat pada tanggal yang sama.`;
    }

    return `Snapshot ${result.snapshotDate} diganti ulang tanpa perubahan kepemilikan baru.`;
  }

  return `Snapshot ${result.snapshotDate} selesai. ${result.changeCount} changes tercatat.`;
}

function buildToastDescription(result: Extract<OwnershipUploadResult, { ok: true }>) {
  if (result.mode === "advanced_snapshot") {
    return `${result.changeSummary.added} added, ${result.changeSummary.increase} increase, ${result.changeSummary.decrease} decrease, ${result.changeSummary.removed} removed.`;
  }

  if (result.mode === "replace_same_snapshot") {
    if (result.changeCount > 0) {
      return `${result.changeSummary.added} added, ${result.changeSummary.increase} increase, ${result.changeSummary.decrease} decrease, ${result.changeSummary.removed} removed pada revisi snapshot ${result.snapshotDate}.`;
    }

    return `Current state untuk ${result.snapshotDate} berhasil diganti ulang dari XLSX terbaru.`;
  }

  return `${result.currentCount} holders latest-state berhasil di-seed dari XLSX pertama.`;
}

async function syncOwnershipFromIdx(year: number): Promise<Extract<OwnershipIdxSyncResult, { ok: true }>> {
  const response = await fetch("/api/collectors/ownership/idx-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ year }),
  });
  const payload = await response.json() as OwnershipIdxSyncResult & { message?: string };

  if (response.ok && payload.ok) return payload;
  throw new Error(payload.message ?? (!payload.ok ? payload.error : "IDX ownership sync gagal."));
}

async function uploadOwnershipFile(params: {
  file: File;
  onUploadStart: () => void;
  onUploadProgress: (progress: number) => void;
  onProcessingStart: () => void;
}): Promise<Extract<OwnershipUploadResult, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const formData = new FormData();
    let processingTimer: number | null = null;

    formData.append("file", params.file);
    request.open("POST", "/api/collectors/ownership/upload");
    request.responseType = "json";

    request.upload.onloadstart = () => {
      params.onUploadStart();
    };

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) {
        return;
      }

      const percent = Math.round((event.loaded / event.total) * 68);
      params.onUploadProgress(Math.max(5, Math.min(68, percent)));
    };

    request.upload.onload = () => {
      params.onProcessingStart();
      processingTimer = window.setInterval(() => {
        params.onUploadProgress(0);
      }, 350);
    };

    request.onerror = () => {
      if (processingTimer) {
        window.clearInterval(processingTimer);
      }

      reject(new Error("Ownership upload failed before the server returned a response."));
    };

    request.onloadend = () => {
      if (processingTimer) {
        window.clearInterval(processingTimer);
      }
    };

    request.onload = () => {
      const responsePayload =
        request.response && typeof request.response === "object"
          ? (request.response as OwnershipUploadResult & { message?: string })
          : request.responseText
            ? (JSON.parse(request.responseText) as OwnershipUploadResult & { message?: string })
            : null;

      if (request.status >= 200 && request.status < 300 && responsePayload?.ok) {
        resolve(responsePayload);
        return;
      }

      reject(
        new Error(
          responsePayload && "message" in responsePayload
            ? responsePayload.message || "Ownership upload gagal."
            : responsePayload && !responsePayload.ok
              ? responsePayload.error
              : `Ownership upload failed with HTTP ${request.status}.`,
        ),
      );
    };

    request.send(formData);
  });
}

export function OwnershipUploadPanel() {
  const { toast } = useToast();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isIdxSyncing, setIsIdxSyncing] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [isDragActive, setIsDragActive] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState(
    "Upload XLSX KSEI >1% secara manual atau tarik otomatis dari IDX.",
  );
  const [result, setResult] = React.useState<OwnershipUploadResult | null>(null);
  const [idxResult, setIdxResult] = React.useState<OwnershipIdxSyncResult | null>(null);

  const status = isSubmitting || isIdxSyncing
    ? "running"
    : result?.ok
      ? "success"
      : result && !result.ok
        ? "error"
        : "idle";


  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    event.currentTarget.value = "";
    processSelectedFile(nextFile);
  }

  function handleDragOver(e: React.DragEvent) {
    if (isSubmitting) return;
    e.preventDefault();
    setIsDragActive(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (isSubmitting) return;
    e.preventDefault();
    setIsDragActive(false);
  }

  function handleDrop(e: React.DragEvent) {
    if (isSubmitting) return;
    e.preventDefault();
    setIsDragActive(false);

    const droppedFile = e.dataTransfer.files?.[0] ?? null;
    if (droppedFile && !droppedFile.name.toLowerCase().endsWith(".xlsx")) {
      toast({
        tone: "error",
        title: "Format file tidak valid",
        description: "Hanya dokumen XLSX yang diizinkan untuk KSEI ownership.",
      });
      return;
    }
    processSelectedFile(droppedFile);
  }

  function processSelectedFile(file: File | null) {
    setSelectedFile(file);
    setResult(null);
    setProgress(0);
    setStatusMessage(
      file
        ? `${file.name} siap di-upload.`
        : "Upload XLSX KSEI >1% secara manual untuk memperbarui latest state dan change log.",
    );
  }

  async function handleIdxSync() {
    setIsIdxSyncing(true);
    setResult(null);
    setIdxResult(null);
    setProgress(8);
    const year = new Date().getFullYear();
    setStatusMessage(`Mencari file ownership 1% IDX ${year}...`);

    try {
      const payload = await syncOwnershipFromIdx(year);
      setIdxResult(payload);
      setProgress(100);
      setStatusMessage(
        `IDX sync selesai: ${payload.importedCount} import, ${payload.skippedCount} skip, ${payload.failedCount} gagal.`,
      );
      toast({
        tone: payload.failedCount > 0 ? "warning" : payload.importedCount > 0 ? "success" : "info",
        title: "IDX ownership sync selesai",
        description: `${payload.discoveredCount} file ditemukan; ${payload.importedCount} diimport berurutan, ${payload.skippedCount} sudah ada.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "IDX ownership sync gagal.";
      setIdxResult({ ok: false, error: message });
      setStatusMessage(message);
      toast({ tone: "error", title: "IDX ownership sync gagal", description: message });
    } finally {
      setIsIdxSyncing(false);
    }
  }

  async function handleSync() {
    if (!selectedFile) {
      toast({
        tone: "warning",
        title: "XLSX belum dipilih",
        description: "Pilih file XLSX KSEI >1% dulu sebelum menjalankan collector ownership.",
      });
      return;
    }

    setIsSubmitting(true);
    setResult(null);
    setIdxResult(null);
    setProgress(4);
    setStatusMessage(`Uploading ${selectedFile.name}...`);

    try {
      const payload = await uploadOwnershipFile({
        file: selectedFile,
        onUploadStart: () => {
          setProgress(5);
          setStatusMessage(`Uploading ${selectedFile.name}...`);
        },
        onUploadProgress: (nextProgress) => {
          setProgress((current) => {
            if (nextProgress === 0) {
              return current >= 92 ? current : current + 3;
            }

            return Math.max(current, nextProgress);
          });
        },
        onProcessingStart: () => {
          setProgress((current) => Math.max(current, 72));
          setStatusMessage("Parsing ownership XLSX dan menghitung perubahan...");
        },
      });

      setResult(payload);
      setProgress(100);
      setStatusMessage(describeUploadResult(payload));

      toast({
        tone: payload.mode === "advanced_snapshot" && payload.changeCount > 0 ? "success" : "info",
        title: "Ownership upload selesai",
        description: buildToastDescription(payload),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ownership upload gagal.";
      setResult({ ok: false, error: message });
      setStatusMessage(message);
      toast({
        tone: "error",
        title: "Ownership upload gagal",
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CollectorCard
      icon={<Files className="h-5 w-5" />}
      iconColor="#94693b"
      title="Ownership >1%"
      description="Manual upload XLSX KSEI untuk latest state dan ownership change log."
      status={status}
      statusText={isSubmitting || isIdxSyncing ? statusMessage : undefined}
      progress={isSubmitting || isIdxSyncing ? progress : undefined}
      onSync={() => void handleSync()}
      syncDisabled={!selectedFile || isIdxSyncing}
      syncLabel="Upload ownership XLSX"
    >
      <div className="mb-4 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface)] p-4 text-left shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[color:var(--foreground)]">Auto sync dari IDX</p>
            <p className="text-xs text-[color:var(--muted-foreground)]">
              Cari file Kepemilikan Saham 1%, skip checksum yang sudah pernah diimport, lalu import file baru satu per satu sesuai urutan bulan.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleIdxSync()}
            disabled={isSubmitting || isIdxSyncing}
          >
            <CloudDownload className="h-4 w-4" />
            {isIdxSyncing ? "Syncing IDX..." : "Sync dari IDX"}
          </Button>
        </div>
        {idxResult ? (
          <div className="mt-3 rounded-xl bg-[color:var(--surface-subtle)] px-3 py-2 text-xs text-[color:var(--muted-foreground)]">
            {idxResult.ok
              ? `${idxResult.discoveredCount} ditemukan · ${idxResult.importedCount} import · ${idxResult.skippedCount} skip · ${idxResult.failedCount} gagal`
              : idxResult.error}
          </div>
        ) : null}
      </div>

      <label
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "relative flex cursor-pointer flex-col overflow-hidden rounded-[18px] border-2 border-dashed px-4 py-8 text-center transition-colors",
          isDragActive
            ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)]"
            : "border-[color:var(--border)] bg-[color:var(--surface-subtle)] hover:bg-[color:var(--surface)]",
          isSubmitting ? "cursor-not-allowed opacity-60" : ""
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx"
          className="hidden"
          onChange={handleFileChange}
          disabled={isSubmitting}
        />

        <div className="flex flex-col items-center justify-center space-y-2 text-sm text-[color:var(--muted-foreground)]">
          <div className="rounded-full bg-[color:var(--surface)] p-2 shadow-sm ring-1 ring-[color:var(--border)]">
            <FileUp className="h-4 w-4 text-[color:var(--foreground)]" />
          </div>
          {selectedFile ? (
            <div className="space-y-1">
              <p className="font-semibold text-[color:var(--foreground)]">{selectedFile.name}</p>
              <p className="text-xs">{formatFileSize(selectedFile.size)} • siap di-parse sebagai snapshot ownership</p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="font-semibold text-[color:var(--foreground)]">Klik atau drag file XLSX ke sini</p>
              <p className="text-xs">Pilih satu file XLSX KSEI kepemilikan saham investor di atas 1%.</p>
            </div>
          )}
        </div>

        {result?.ok ? (
          <div className="mt-4 border-t border-[color:var(--border)] pt-3 text-xs text-[color:var(--muted-foreground)]">
            <p className="font-semibold text-[color:var(--foreground)]">
              Snapshot {result.snapshotDate}
            </p>
            <p className="mt-1">
              {result.currentCount} current rows • {result.changeSummary.added} added •{" "}
              {result.changeSummary.increase} increase • {result.changeSummary.decrease} decrease •{" "}
              {result.changeSummary.removed} removed
            </p>
          </div>
        ) : null}

        {result && !result.ok ? (
          <div className="mt-4 border-t border-[color:var(--border)] pt-3 text-xs font-medium text-[color:var(--error)]">
            {result.error}
          </div>
        ) : null}
      </label>
    </CollectorCard>
  );
}
