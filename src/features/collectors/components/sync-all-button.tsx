"use client";

import * as React from "react";
import { Play } from "lucide-react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Button } from "@/components/ui/button";
import { formatDateKey, formatInteger } from "@/features/collectors/shared/collector-ui";
import { cn } from "@/lib/cn";

type SyncStep = "idle" | "reference" | "ohlc" | "broker" | "fundamental" | "trade_flow" | "done" | "error";

export function SyncAllButton() {
  const { auth, ready, isAuthenticated } = useStockbitAuth();
  const { toast } = useToast();
  const [currentStep, setCurrentStep] = React.useState<SyncStep>("idle");
  const [statusMessage, setStatusMessage] = React.useState<string>("");
  const [progress, setProgress] = React.useState<number>(0);

  // Time-based enablement (18:00 - 06:00)
  const [isAllowedTime, setIsAllowedTime] = React.useState(false);

  React.useEffect(() => {
    function checkTime() {
      const now = new Date();
      const hours = now.getHours();
      setIsAllowedTime(hours >= 18 || hours < 6);
    }

    checkTime();
    const interval = setInterval(checkTime, 60000); // Check every minute
    return () => clearInterval(interval);
  }, []);

  const isRunning = currentStep !== "idle" && currentStep !== "done" && currentStep !== "error";
  const disabled = !ready || !isAuthenticated || !isAllowedTime || isRunning;

  async function handleSyncAll() {
    const accessToken = auth?.login?.accessToken;
    if (!accessToken) {
      toast({
        tone: "error",
        title: "Login Stockbit dibutuhkan",
        description: "Sync All membutuhkan token sesi aktif Stockbit.",
      });
      return;
    }

    try {
      // Step 1: Fetch Latest Date
      setStatusMessage("Memeriksa data market terakhir...");
      const latestDateRes = await fetch("/api/collectors/latest-ohlcv-date");
      const latestDatePayload = await latestDateRes.json();
      if (!latestDatePayload.ok) throw new Error(latestDatePayload.error || "Gagal fetch latest date.");

      // Set window: from = latestDate, to = today
      // Actually, if we want "latest ohlcv data directly di SB to get latest date",
      // maybe we should start from latestDate (or latestDate + 1) up to today.
      const from = latestDatePayload.maxDate;
      const to = new Date().toISOString().slice(0, 10);
      
      setStatusMessage(`Window sync: ${from} s/d ${to}`);

      // Fetch all stocks for OHLCV and Fundamental
      setStatusMessage("Mengambil daftar emitent...");
      const stocksRes = await fetch("/api/reference/stocks?limit=3000");
      const stocksPayload = await stocksRes.json();
      const allSymbols = (stocksPayload.stocks || []).map((s: any) => s.symbol);

      // Fetch top 300 for Trade Flow
      setStatusMessage("Menghitung Top 300 emitent...");
      const topStocksRes = await fetch(`/api/reference/stocks?mode=top&limit=300&from=${from}&to=${to}`);
      const topStocksPayload = await topStocksRes.json();
      const top300Symbols = (topStocksPayload.stocks || []).map((s: any) => s.symbol);

      // --- PHASE 1: REFERENCE ---
      setCurrentStep("reference");
      setStatusMessage("Sync Reference (All Stocks, top 10 brokers)...");
      await runStreamSync("/api/collectors/reference/stream", {
        from,
        to,
        brokerLimit: 10
      }, accessToken);

      // --- PHASE 2: OHLCV ---
      setCurrentStep("ohlc");
      setStatusMessage("Sync OHLCV (ALL Stocks + IHSG)...");
      await runStreamSync("/api/collectors/ohlc/stream", {
        symbols: allSymbols,
        from,
        to
      }, accessToken);

      // --- PHASE 3: BROKER FLOW ---
      setCurrentStep("broker");
      setStatusMessage("Broker Flow (All Active Brokers)...");
      await runStreamSync("/api/collectors/broker/stream", {
        from,
        to
      }, accessToken);

      // --- PHASE 4: FUNDAMENTAL ---
      setCurrentStep("fundamental");
      setStatusMessage("Fundamental (All Stocks)...");
      await runStreamSync("/api/collectors/fundamental/stream", {
        symbols: allSymbols
      }, accessToken);

      // --- PHASE 5: TRADE FLOW ---
      setCurrentStep("trade_flow");
      setStatusMessage("Trade Flow (Top 300 Stocks)...");
      await runStreamSync("/api/collectors/trade-flow/stream", {
        symbols: top300Symbols,
        from,
        to
      }, accessToken);

      setCurrentStep("done");
      setStatusMessage("Semua data berhasil disinkronkan!");
      toast({
        tone: "success",
        title: "Sync All Selesai",
        description: "Reference, OHLCV, Broker, Fundamental, dan Trade Flow sudah diperbarui.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sync All gagal.";
      setCurrentStep("error");
      setStatusMessage(`Error: ${message}`);
      toast({
        tone: "error",
        title: "Sync All Gagal",
        description: message,
      });
    }
  }

  async function runStreamSync(endpoint: string, body: object, token: string) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.message || `${endpoint} failed with HTTP ${response.status}`);
    }

    if (!response.body) throw new Error("Stream response body is empty.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      while (buffer.includes("\n\n")) {
        const boundaryIndex = buffer.indexOf("\n\n");
        const rawEvent = buffer.slice(0, boundaryIndex);
        buffer = buffer.slice(boundaryIndex + 2);

        for (const line of rawEvent.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const event = JSON.parse(line.slice(6));
          
          // Update progress if available in event
          if (event.type === "done" && event.total > 0) {
            setProgress(100);
          } else if (event.current && event.total) {
             setProgress(Math.round((event.current / event.total) * 100));
          }
        }
      }
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        size="lg"
        onClick={() => void handleSyncAll()}
        disabled={disabled}
        className={cn(
          "h-12 gap-2 rounded-[16px] px-6 font-bold shadow-lg transition-all",
          isRunning ? "bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]" : "bg-[color:var(--brand-strong)] text-white hover:scale-105 active:scale-95"
        )}
      >
        <Play className={cn("h-5 w-5 fill-current", isRunning && "animate-pulse")} />
        {isRunning ? "Collecting Data..." : "Collect All Data"}
      </Button>
      
      {isRunning && (
        <div className="flex flex-col items-end">
           <p className="text-[11px] font-bold uppercase tracking-widest text-[color:var(--muted-foreground)] mb-1">
            Phase: {currentStep.replace("_", " ")}
          </p>
          <p className="text-xs font-semibold text-[color:var(--brand-strong)] text-right max-w-[280px]">
            {statusMessage}
          </p>
          <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
            <div
              className="h-full bg-[color:var(--brand-strong)] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {currentStep === "error" && (
        <p className="text-xs font-semibold text-[color:var(--danger)] text-right max-w-[280px]">
          {statusMessage}
        </p>
      )}

      {!isAllowedTime && !isRunning && (
        <p className="text-[10px] font-medium text-[color:var(--muted-foreground)]">
          Button ini hanya tersedia jam 18:00 - 06:00.
        </p>
      )}
    </div>
  );
}
