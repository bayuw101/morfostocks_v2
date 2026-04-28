"use client";

import * as React from "react";
import { LoaderCircle, RefreshCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { SectionHeading } from "@/components/ui/section-heading";
import { SelectField } from "@/components/ui/select-field";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import { addDays, formatDateKey, startOfToday } from "@/features/collectors/shared/collector-ui";
import { BrokerflowDetailModal } from "@/features/brokerflow/components/brokerflow-detail-modal";
import { BrokerflowTable } from "@/features/brokerflow/components/brokerflow-table";
import { formatCompactValue, formatDateLabel } from "@/features/brokerflow/formatters";
import type { BrokerflowMatrixResponse, BrokerflowMatrixRow } from "@/features/brokerflow/types";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import { BrokerPicker } from "@/features/reference/components/broker-picker";

const LIMIT_OPTIONS = [
  { label: "Top 50 rows", value: "50" },
  { label: "Top 100 rows", value: "100" },
  { label: "Top 200 rows", value: "200" },
  { label: "Top 500 rows", value: "500" },
  { label: "Top 1000 rows", value: "1000" },
];

type SelectedDetail = {
  brokerCode: string;
  seedSymbol: string | null;
} | null;

export function BrokerflowWorkspace() {
  const [from, setFrom] = React.useState<Date | null>(addDays(startOfToday(), -7));
  const [to, setTo] = React.useState<Date | null>(startOfToday());
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const [selectedBrokerCodes, setSelectedBrokerCodes] = React.useState<string[]>([]);
  const [investorScope, setInvestorScope] = React.useState<"all" | "foreign" | "local">("all");
  const [groupMode, setGroupMode] = React.useState<"pair" | "stock">("pair");
  const [cellMetric, setCellMetric] = React.useState<"value" | "ownership" | "transaction" | "accumulation">("value");
  const [showPriceChange, setShowPriceChange] = React.useState(false);
  const [showFrequencyDirection, setShowFrequencyDirection] = React.useState(false);
  const [limit, setLimit] = React.useState("200");
  const [data, setData] = React.useState<BrokerflowMatrixResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = React.useState<SelectedDetail>(null);
  const deferredBrokerCodes = React.useDeferredValue(selectedBrokerCodes);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        investorScope,
        groupByStock: String(groupMode === "stock"),
        includePriceChange: String(showPriceChange),
        sortMetric: cellMetric,
        limit,
      });

      const fromKey = formatDateKey(from);
      const toKey = formatDateKey(to);
      if (fromKey) {
        params.set("from", fromKey);
      }
      if (toKey) {
        params.set("to", toKey);
      }
      if (selectedSymbols.length > 0) {
        params.set("stockSymbols", selectedSymbols.join(","));
      }

      if (deferredBrokerCodes.length > 0) {
        params.set("brokerCodes", deferredBrokerCodes.join(","));
      }

      const response = await fetch(`/api/analysis/brokerflow?${params.toString()}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as
        | BrokerflowMatrixResponse
        | { error?: string; message?: string }
        | null;

      if (!response.ok || !payload || !("success" in payload)) {
        throw new Error(payload && "message" in payload && payload.message
          ? payload.message
          : payload && "error" in payload && payload.error
            ? payload.error
            : "Failed to load brokerflow matrix.");
      }

      setData(payload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load brokerflow matrix.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [
    deferredBrokerCodes,
    from,
    groupMode,
    investorScope,
    limit,
    cellMetric,
    selectedSymbols,
    showPriceChange,
    to,
  ]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const coverageLabel = React.useMemo(() => {
    if (!data || data.availableDates.length === 0) {
      return "No brokerflow dates available";
    }

    const firstDate = data.availableDates.at(0);
    const lastDate = data.availableDates.at(-1);
    if (!firstDate || !lastDate) {
      return "No brokerflow dates available";
    }

    if (firstDate === lastDate) {
      return formatDateLabel(firstDate);
    }

    return `${formatDateLabel(firstDate)} - ${formatDateLabel(lastDate)}`;
  }, [data]);

  const totalNetValue = React.useMemo(() => {
    if (!data) {
      return "0";
    }

    return data.rows
      .reduce((sum, row) => sum + BigInt(row.totalNetValue), BigInt(0))
      .toString();
  }, [data]);

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Brokerflow"
        description="Matrix broker-emiten berbasis canonical fact broker harian, dengan drilldown langsung per broker."
        action={<Badge>Fortuna reference</Badge>}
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
          helperText="Window analisis untuk brokerflow matrix."
        />

        <StocksPicker
          label="Emitent filter"
          value={selectedSymbols}
          onChange={setSelectedSymbols}
          from={from}
          to={to}
          defaultSymbols={[]}
          helperText="Kosong berarti semua emitent yang tersedia."
          applyInitialSelection={false}
        />

        <BrokerPicker
          value={selectedBrokerCodes}
          onChange={setSelectedBrokerCodes}
        />

        <SelectField
          label="Row limit"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          options={LIMIT_OPTIONS}
          helperText="Batasi jumlah row yang diambil dari matrix."
        />
      </div>

      <div className="flex flex-col items-center justify-between gap-4 rounded-[20px] border border-[color:var(--border)] bg-[color:var(--surface)] p-2.5 shadow-[0_4px_16px_rgba(18,34,57,0.03)] md:flex-row">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-2">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Scope</span>
            <MiniTabs value={investorScope} defaultValue="all" onValueChange={(value) => setInvestorScope(value as typeof investorScope)}>
              <MiniTabsList>
                <MiniTabsTrigger value="all">All</MiniTabsTrigger>
                <MiniTabsTrigger value="foreign">Foreign</MiniTabsTrigger>
                <MiniTabsTrigger value="local">Local</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">View</span>
            <MiniTabs value={groupMode} defaultValue="pair" onValueChange={(value) => setGroupMode(value as typeof groupMode)}>
              <MiniTabsList>
                <MiniTabsTrigger value="pair">Broker x Emitent</MiniTabsTrigger>
                <MiniTabsTrigger value="stock">Emitent Grouped</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">Metric</span>
            <MiniTabs
              value={cellMetric}
              defaultValue="value"
              onValueChange={(value) => setCellMetric(value as typeof cellMetric)}
            >
              <MiniTabsList>
                <MiniTabsTrigger value="value">Net Value</MiniTabsTrigger>
                <MiniTabsTrigger value="ownership">Ownership %</MiniTabsTrigger>
                <MiniTabsTrigger value="accumulation">Accum %</MiniTabsTrigger>
                <MiniTabsTrigger value="transaction">Trx Lot %</MiniTabsTrigger>
              </MiniTabsList>
            </MiniTabs>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={showPriceChange
                ? "border border-[color:var(--border-strong)] bg-[color:var(--surface)] text-[color:var(--foreground)]"
                : "text-[color:var(--muted-foreground)]"
              }
              onClick={() => setShowPriceChange((current) => !current)}
            >
              Price %
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={showFrequencyDirection
                ? "border border-[color:var(--border-strong)] bg-[color:var(--surface)] text-[color:var(--foreground)]"
                : "text-[color:var(--muted-foreground)]"
              }
              onClick={() => setShowFrequencyDirection((current) => !current)}
            >
              Accum Dir
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge variant="shell" className="hidden lg:inline-flex">{coverageLabel}</Badge>
          <Badge variant="shell" className="hidden lg:inline-flex">{data?.summary.returnedRows ?? 0} rows</Badge>
          <Badge variant="success" className="font-bold">{formatCompactValue(totalNetValue)} net</Badge>
          <Button size="sm" type="button" variant="secondary" onClick={() => void loadData()} disabled={loading} className="gap-1.5 shrink-0 px-3">
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <Alert
          tone="error"
          title="Brokerflow belum bisa dimuat"
          description={error}
        />
      ) : null}

      <BrokerflowTable
        dates={data?.availableDates ?? []}
        rows={data?.rows ?? []}
        cellMetric={cellMetric}
        showPriceChange={showPriceChange}
        showFrequencyDirection={showFrequencyDirection}
        showBrokerColumn={groupMode !== "stock"}
        onRowSelect={(row: BrokerflowMatrixRow) => {
          if (!row.brokerCode) {
            return;
          }

          setSelectedDetail({
            brokerCode: row.brokerCode,
            seedSymbol: row.stockSymbol,
          });
        }}
      />

      <BrokerflowDetailModal
        open={Boolean(selectedDetail)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedDetail(null);
          }
        }}
        brokerCode={selectedDetail?.brokerCode ?? null}
        investorScope={investorScope}
        from={formatDateKey(from) ?? null}
        to={formatDateKey(to) ?? null}
        seedSymbol={selectedDetail?.seedSymbol ?? null}
      />
    </div>
  );
}
