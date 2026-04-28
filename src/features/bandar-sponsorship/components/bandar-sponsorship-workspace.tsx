"use client";

import * as React from "react";
import { LoaderCircle, RefreshCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { SelectField } from "@/components/ui/select-field";
import { addDays, formatDateKey, startOfToday } from "@/features/collectors/shared/collector-ui";
import { BandarSponsorshipDetailModal } from "@/features/bandar-sponsorship/components/bandar-sponsorship-detail-modal";
import { BandarSponsorshipTable } from "@/features/bandar-sponsorship/components/bandar-sponsorship-table";
import { formatCompactValue, formatDateLabel } from "@/features/brokerflow/formatters";
import { BrokerPicker } from "@/features/reference/components/broker-picker";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import type { BandarSponsorshipLens, BandarSponsorshipResponse } from "@/features/bandar-sponsorship/types";

const LIMIT_OPTIONS = [
  { label: "Top 50 symbols", value: "50" },
  { label: "Top 100 symbols", value: "100" },
  { label: "Top 150 symbols", value: "150" },
  { label: "Top 200 symbols", value: "200" },
  { label: "Top 300 symbols", value: "300" },
];

function getLensDescription(lens: BandarSponsorshipLens) {
  if (lens === "aggressive") {
    return "Menangkap sponsorship yang baru mulai agresif, cocok untuk ide lebih awal dengan toleransi noise lebih tinggi.";
  }

  if (lens === "confirmed") {
    return "Memprioritaskan sponsorship yang lebih rapi, persistent, dan biasanya lebih mudah dibaca.";
  }

  return "Mode seimbang untuk mencari sponsorship yang masih actionable tanpa terlalu cepat masuk ke setup yang mentah.";
}

export function BandarSponsorshipWorkspace() {
  const [from, setFrom] = React.useState<Date | null>(addDays(startOfToday(), -20));
  const [to, setTo] = React.useState<Date | null>(startOfToday());
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedBrokerCodes, setSelectedBrokerCodes] = React.useState<string[]>([]);
  const [lens, setLens] = React.useState<BandarSponsorshipLens>("balanced");
  const [limit, setLimit] = React.useState("150");
  const [focusSymbol, setFocusSymbol] = React.useState<string | null>(null);
  const [data, setData] = React.useState<BandarSponsorshipResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const deferredSymbols = React.useDeferredValue(selectedSymbols);
  const deferredBrokerCodes = React.useDeferredValue(selectedBrokerCodes);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({ lens, limit });

      const fromKey = formatDateKey(from);
      const toKey = formatDateKey(to);

      if (fromKey) {
        params.set("from", fromKey);
      }

      if (toKey) {
        params.set("to", toKey);
      }

      if (deferredSymbols.length > 0) {
        params.set("stockSymbols", deferredSymbols.join(","));
      }

      if (deferredBrokerCodes.length > 0) {
        params.set("brokerCodes", deferredBrokerCodes.join(","));
      }

      if (focusSymbol) {
        params.set("focusSymbol", focusSymbol);
      }

      const response = await fetch(`/api/analysis/bandar-sponsorship?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as
        | BandarSponsorshipResponse
        | { error?: string; message?: string }
        | null;

      if (!response.ok || !payload || !("success" in payload)) {
        throw new Error(
          payload && "message" in payload && payload.message
            ? payload.message
            : payload && "error" in payload && payload.error
              ? payload.error
              : "Failed to load bandar sponsorship board.",
        );
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load bandar sponsorship board.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [deferredBrokerCodes, deferredSymbols, focusSymbol, from, lens, limit, to]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const coverageLabel = React.useMemo(() => {
    if (!data || data.availableDates.length === 0) {
      return "No trade-flow dates available";
    }

    const firstDate = data.availableDates.at(0);
    const lastDate = data.availableDates.at(-1);

    if (!firstDate || !lastDate) {
      return "No trade-flow dates available";
    }

    if (firstDate === lastDate) {
      return formatDateLabel(firstDate);
    }

    return `${formatDateLabel(firstDate)} - ${formatDateLabel(lastDate)}`;
  }, [data]);

  const summary = React.useMemo(() => {
    if (!data || data.rows.length === 0) {
      return { averageScore: 0, averageTrapRisk: 0, totalBigplayerAbs: "0" };
    }

    const totalScore = data.rows.reduce((sum, row) => sum + row.rankScore, 0);
    const totalTrapRisk = data.rows.reduce((sum, row) => sum + row.trapRiskScore, 0);
    const totalBigplayerAbs = data.rows
      .reduce((sum, row) => sum + BigInt(Math.abs(Number(row.bigplayerNetValue))), BigInt(0))
      .toString();

    return {
      averageScore: totalScore / data.rows.length,
      averageTrapRisk: totalTrapRisk / data.rows.length,
      totalBigplayerAbs,
    };
  }, [data]);

  const rows = React.useMemo(() => data?.rows ?? [], [data]);
  const activeDetail = focusSymbol && data?.detail?.stockSymbol === focusSymbol ? data.detail : null;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Bandar Sponsorship"
        description="Scanner sponsorship bandar berbasis trade_flow_tier_broker_daily dengan fokus ke rank, persistensi, kualitas tier, price acceptance, dan trap risk."
        action={<Badge>Tier Broker Daily</Badge>}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <DateRangePicker
          label="Date window"
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
          }}
          helperText="Window analisis untuk membaca persistensi sponsorship."
        />

        <StocksPicker
          label="Emitent filter"
          value={selectedSymbols}
          onChange={setSelectedSymbols}
          from={from}
          to={to}
          defaultSymbols={[]}
          helperText="Kosong berarti scan semua emitent yang tersedia."
          applyInitialSelection={false}
        />

        <BrokerPicker
          label="Broker filter"
          value={selectedBrokerCodes}
          onChange={setSelectedBrokerCodes}
          helperText="Opsional. Fokus hanya ke broker sponsor tertentu."
        />

        <SelectField
          label="Scanner limit"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          options={LIMIT_OPTIONS}
          helperText="Batasi jumlah simbol yang ditampilkan di scanner."
        />
      </div>

      <div className="flex flex-col items-center justify-between gap-4 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5 shadow-[0_4px_16px_rgba(18,34,57,0.03)] md:flex-row">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-2">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Lens</span>
            <MiniTabs value={lens} defaultValue="balanced" onValueChange={(value) => setLens(value as BandarSponsorshipLens)}>
              <MiniTabsList>
                <MiniTabsTrigger value="balanced">Balanced</MiniTabsTrigger>
                <MiniTabsTrigger value="aggressive">Aggressive</MiniTabsTrigger>
                <MiniTabsTrigger value="confirmed">Confirmed</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <p className="max-w-2xl text-sm leading-6 text-[color:var(--muted-foreground)]">
            {getLensDescription(lens)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge variant="shell" className="hidden lg:inline-flex">{coverageLabel}</Badge>
          <Badge variant="shell" className="hidden lg:inline-flex">{data?.summary.returnedSymbols ?? 0} symbols</Badge>
          <Badge variant="shell" className="hidden xl:inline-flex">
            {data?.summary.accumCount ?? 0} accum / {data?.summary.distCount ?? 0} dist
          </Badge>
          <Badge variant="shell" className="hidden xl:inline-flex">
            Avg rank {summary.averageScore.toFixed(1)} / trap {summary.averageTrapRisk.toFixed(1)}
          </Badge>
          <Badge variant="success" className="font-bold">{formatCompactValue(summary.totalBigplayerAbs)} abs BP</Badge>
          <Button size="sm" type="button" variant="secondary" onClick={() => void loadData()} disabled={loading} className="shrink-0 gap-1.5 px-3">
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <Alert
          tone="error"
          title="Bandar sponsorship belum bisa dimuat"
          description={error}
        />
      ) : null}

      <Panel tone="muted" className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[color:var(--foreground)]">Rank akhir vs skor dasar</p>
            <p className="mt-1 text-[11px] leading-5 text-[color:var(--muted-foreground)]">Rank akhir adalah skor sponsorship yang sudah mempertimbangkan kualitas setup. Skor dasar adalah nilai mentahnya.</p>
          </div>
          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[color:var(--foreground)]">Intent, Persistensi, Sebaran</p>
            <p className="mt-1 text-[11px] leading-5 text-[color:var(--muted-foreground)]">Membaca agresivitas bandar, konsistensi antar sesi, dan seberapa lebar broker yang ikut support.</p>
          </div>
          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[color:var(--foreground)]">Flow</p>
            <p className="mt-1 text-[11px] leading-5 text-[color:var(--muted-foreground)]">Menunjukkan net big player dan porsi kontribusinya terhadap crowd untuk membantu baca siapa yang dominan.</p>
          </div>
          <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5">
            <p className="text-[11px] font-semibold text-[color:var(--foreground)]">Trap risk</p>
            <p className="mt-1 text-[11px] leading-5 text-[color:var(--muted-foreground)]">Semakin tinggi nilainya, semakin besar risiko sponsorship terlihat bagus tapi tidak diikuti acceptance harga yang sehat.</p>
          </div>
        </div>
      </Panel>

      <BandarSponsorshipTable
        rows={rows}
        selectedSymbol={focusSymbol}
        onRowSelect={(symbol) => setFocusSymbol(symbol)}
      />

      <BandarSponsorshipDetailModal
        open={Boolean(focusSymbol)}
        onOpenChange={(open) => {
          if (!open) {
            setFocusSymbol(null);
          }
        }}
        symbol={focusSymbol}
        detail={activeDetail}
        loading={loading && Boolean(focusSymbol)}
        error={focusSymbol ? error : null}
        asOfDate={data?.asOfDate ?? null}
        coverageLabel={coverageLabel}
      />
    </div>
  );
}
