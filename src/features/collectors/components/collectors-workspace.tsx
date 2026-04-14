"use client";

import * as React from "react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { Alert } from "@/components/ui/alert";
import { BrokerSyncPanel } from "@/features/collectors/broker/components/broker-sync-panel";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { FundamentalSyncPanel } from "@/features/fundamental/components/fundamental-sync-panel";
import { OhlcSyncPanel } from "@/features/ohlc/components/ohlc-sync-panel";
import { OwnershipUploadPanel } from "@/features/ownership/components/ownership-upload-panel";
import { ReferenceSyncPanel } from "@/features/reference/components/reference-sync-panel";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import { addDays, startOfToday } from "@/features/collectors/shared/collector-ui";
import { TradeFlowSyncPanel } from "@/features/trade-flow/components/trade-flow-sync-panel";
import { SyncAllButton } from "./sync-all-button";

const DEFAULT_SYMBOLS = ["BBCA", "BBRI", "TLKM", "PTRO"];

export function CollectorsWorkspace() {
  const { ready, isAuthenticated, auth, validateSession, isValidatingSession } = useStockbitAuth();
  const [from, setFrom] = React.useState<Date | null>(addDays(startOfToday(), -7));
  const [to, setTo] = React.useState<Date | null>(startOfToday());
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [sessionValidationError, setSessionValidationError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!ready || !isAuthenticated || !auth?.login?.accessToken) {
      setSessionValidationError(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const result = await validateSession();
      if (cancelled) {
        return;
      }

      if (result.ok) {
        setSessionValidationError(null);
        return;
      }

      if (result.reason === "validation_error") {
        setSessionValidationError(result.error);
      } else {
        setSessionValidationError(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth?.login?.accessToken, isAuthenticated, ready, validateSession]);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[color:var(--foreground)] md:text-3xl">
            Collectors
          </h1>
          <p className="mt-1 text-sm text-[color:var(--muted-foreground)] md:text-[15px]">
            Pilih date window dan emitent, lalu jalankan collector di bawah.
          </p>
        </div>
        <SyncAllButton />
      </div>

      {/* Inline controls — no sticky, clean layout */}
      <div className="grid items-start gap-3 md:grid-cols-[340px_minmax(0,1fr)]">
        <DateRangePicker
          label="Date window"
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
          }}
          helperText="Untuk reference, broker flow, OHLCV, dan trade flow"
        />

        <StocksPicker
          label="Emitent universe"
          value={selectedSymbols}
          onChange={setSelectedSymbols}
          from={from}
          to={to}
          defaultSymbols={DEFAULT_SYMBOLS}
          helperText="Search, multi-select, atau ambil Top 300."
        />
      </div>

      {/* Auth alerts */}
      {!ready ? (
        <Alert
          tone="info"
          title="Memeriksa sesi Stockbit"
          description="Workspace collector akan aktif setelah sesi login lokal selesai dibaca."
        />
      ) : !isAuthenticated ? (
        <Alert
          tone="warning"
          title="Sesi Stockbit belum aktif"
          description="Login dulu agar collector berbasis Stockbit bisa memakai token aktif. Manual upload ownership tetap bisa dipakai."
        />
      ) : isValidatingSession ? (
        <Alert
          tone="info"
          title="Memvalidasi sesi Stockbit"
          description="Memastikan token yang aktif masih valid sebelum collector dijalankan."
        />
      ) : sessionValidationError ? (
        <Alert
          tone="warning"
          title="Validasi sesi belum berhasil"
          description={sessionValidationError}
        />
      ) : ready && isAuthenticated && selectedSymbols.length === 0 ? (
        <Alert
          tone="warning"
          title="Emitent belum dipilih"
          description="Pilih minimal satu emitent agar collector OHLCV, Fundamental, dan Trade Flow bisa dijalankan."
        />
      ) : null}

      {/* Collector card grid */}
      <div className="grid items-start gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <ReferenceSyncPanel from={from} to={to} />
          <OhlcSyncPanel symbols={selectedSymbols} from={from} to={to} />
          <BrokerSyncPanel from={from} to={to} />
        </div>

        <div className="space-y-4">
          <FundamentalSyncPanel symbols={selectedSymbols} />
          <TradeFlowSyncPanel symbols={selectedSymbols} from={from} to={to} />
          <OwnershipUploadPanel />
        </div>
      </div>
    </div>
  );
}
