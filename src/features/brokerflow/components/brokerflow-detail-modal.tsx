"use client";

import * as React from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { Progress } from "@/components/ui/progress";
import {
  formatCompactValue,
  formatDateLabel,
  formatFullValue,
  getValueTone,
} from "@/features/brokerflow/formatters";
import type { BrokerflowBrokerDetailResponse } from "@/features/brokerflow/types";
import { cn } from "@/lib/cn";

type BrokerflowDetailModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brokerCode: string | null;
  investorScope: "all" | "foreign" | "local";
  from: string | null;
  to: string | null;
  seedSymbol?: string | null;
};

export function BrokerflowDetailModal({
  open,
  onOpenChange,
  brokerCode,
  investorScope,
  from,
  to,
  seedSymbol,
}: BrokerflowDetailModalProps) {
  const [data, setData] = React.useState<BrokerflowBrokerDetailResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedSymbol, setSelectedSymbol] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !brokerCode) {
      setData(null);
      setError(null);
      setSelectedSymbol(null);
      return;
    }

    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          investorScope,
          limit: "48",
        });

        if (from) {
          params.set("from", from);
        }

        if (to) {
          params.set("to", to);
        }

        const response = await fetch(`/api/analysis/brokerflow/${brokerCode}?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = (await response.json().catch(() => null)) as
          | BrokerflowBrokerDetailResponse
          | { error?: string; message?: string }
          | null;

        if (!response.ok || !payload || !("success" in payload)) {
          throw new Error(payload && "message" in payload && payload.message
            ? payload.message
            : payload && "error" in payload && payload.error
              ? payload.error
              : "Failed to load broker detail.");
        }

        setData(payload);

        const preferredSymbol =
          (seedSymbol && payload.stocks.find((stock) => stock.symbol === seedSymbol)?.symbol) ??
          payload.stocks.at(0)?.symbol ??
          null;
        setSelectedSymbol(preferredSymbol);
      } catch (loadError) {
        if (controller.signal.aborted) {
          return;
        }

        setError(loadError instanceof Error ? loadError.message : "Failed to load broker detail.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [brokerCode, from, investorScope, open, seedSymbol, to]);

  const selectedStock = React.useMemo(
    () => data?.stocks.find((stock) => stock.symbol === selectedSymbol) ?? null,
    [data?.stocks, selectedSymbol],
  );

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={brokerCode ? `Broker Detail • ${brokerCode}` : "Broker Detail"}
      description="Drilldown akumulasi broker lintas emiten pada window yang sedang aktif."
      className="max-w-[1180px]"
    >
      <div className="space-y-4">
        {loading ? (
          <Progress
            value={72}
            label="Memuat broker detail"
            helperText="Mengambil distribusi akumulasi broker dari ClickHouse."
          />
        ) : null}

        {error ? <Alert tone="error" title="Broker detail gagal dimuat" description={error} /> : null}

        {data ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge>{data.broker.code}</Badge>
              {data.broker.name ? <Badge variant="shell">{data.broker.name}</Badge> : null}
              <Badge variant="shell">{investorScope.toUpperCase()}</Badge>
              <Badge variant="shell">{data.summary.stocks} stocks</Badge>
              <Badge variant="shell">{data.availableDates.length} days</Badge>
              <Badge variant="success">{formatCompactValue(data.summary.totalNetValue)} total</Badge>
            </div>

            {data.stocks.length === 0 ? (
              <Alert
                tone="warning"
                title="Belum ada data untuk broker ini"
                description="Coba perluas date window atau ganti investor scope."
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
                <Panel tone="muted" className="flex max-h-[60vh] flex-col overflow-hidden p-3">
                  <div className="mb-3 flex shrink-0 items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                      Top Stocks
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedSymbol(data.stocks.at(0)?.symbol ?? null)}
                    >
                      Reset
                    </Button>
                  </div>

                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                    {data.stocks.map((stock) => {
                      const selected = stock.symbol === selectedSymbol;

                      return (
                        <button
                          key={stock.symbol}
                          type="button"
                          onClick={() => setSelectedSymbol(stock.symbol)}
                          className={cn(
                            "w-full rounded-[20px] border px-3 py-3 text-left transition-colors",
                            selected
                              ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)]"
                              : "border-[color:var(--border)] bg-[color:var(--surface)] hover:bg-[color:var(--surface-subtle)]",
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-mono text-sm font-semibold text-[color:var(--foreground)]">
                                {stock.symbol}
                              </p>
                              <p className="mt-0.5 text-xs leading-5 text-[color:var(--muted-foreground)]">
                                {stock.name ?? "Stock name unavailable"}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="mb-1 flex items-center justify-end gap-1.5">
                                <p className={cn("text-sm font-bold", getValueTone(stock.totalNetValue))}>
                                  {formatCompactValue(stock.totalNetValue)}
                                </p>
                                {stock.changePercentage !== null ? (
                                  <Badge
                                    variant="shell"
                                    className={cn(
                                      "px-1 text-[10px]",
                                      stock.changePercentage > 0
                                        ? "bg-[color:var(--success-soft)] text-[color:var(--success)] ring-0"
                                        : stock.changePercentage < 0
                                          ? "bg-[color:var(--error-soft)] text-[color:var(--error)] ring-0"
                                          : ""
                                    )}
                                  >
                                    {stock.changePercentage > 0 ? "+" : ""}
                                    {stock.changePercentage.toFixed(1)}%
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-xs font-medium text-[color:var(--muted-foreground)]">
                                {formatCompactValue(stock.totalNetLot)} L
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                                {stock.direction}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Panel>

                <Panel className="max-h-[60vh] overflow-hidden p-0">
                  {selectedStock ? (
                    <div className="flex h-full min-h-0 flex-col">
                      <div className="border-b border-[color:var(--border)] px-5 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="font-mono text-lg font-semibold text-[color:var(--foreground)]">
                              {selectedStock.symbol}
                            </p>
                            <div className="flex items-center gap-2">
                              <p className="text-sm text-[color:var(--muted-foreground)]">
                                {selectedStock.name ?? "Stock name unavailable"}
                              </p>
                              {selectedStock.estimatedOwnershipPercentage !== null ? (
                                <Badge variant="shell" className="text-xs font-medium">
                                  Est. Kepemilikan:{" "}
                                  <span className="ml-1 font-mono font-bold text-[color:var(--foreground)]">
                                    {selectedStock.estimatedOwnershipPercentage.toFixed(2)}%
                                  </span>
                                </Badge>
                              ) : null}
                            </div>
                          </div>

                          <div className="text-right">
                            <p className={cn("text-lg font-bold", getValueTone(selectedStock.totalNetValue))}>
                              {formatCompactValue(selectedStock.totalNetValue)}
                            </p>
                            <p className="text-xs text-[color:var(--muted-foreground)]">
                              {formatFullValue(selectedStock.totalNetValue)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="min-h-0 overflow-auto">
                        <table className="min-w-full border-collapse text-sm">
                          <thead className="sticky top-0 z-10 bg-[color:var(--surface)]">
                            <tr>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Date
                              </th>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Buy
                              </th>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Sell
                              </th>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Net
                              </th>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Cum Net
                              </th>
                              <th className="border-b border-[color:var(--border)] px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                                Ownership Δ
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedStock.series.map((day) => (
                              <tr key={day.date} className="border-b border-[color:var(--border)]/60">
                                <td className="px-4 py-3 font-medium text-[color:var(--foreground)]">
                                  {formatDateLabel(day.date)}
                                </td>
                                <td className="px-4 py-3 text-right text-[color:var(--foreground)]">
                                  {formatCompactValue(day.buyValue)}
                                  <div className="mt-0.5 text-[10px] text-[color:var(--muted-foreground)]">
                                    {formatCompactValue(day.buyLot)} L
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right text-[color:var(--foreground)]">
                                  {formatCompactValue(day.sellValue)}
                                  <div className="mt-0.5 text-[10px] text-[color:var(--muted-foreground)]">
                                    {formatCompactValue(day.sellLot)} L
                                  </div>
                                </td>
                                <td className={cn("px-4 py-3 text-right font-semibold", getValueTone(day.netValue))}>
                                  {formatCompactValue(day.netValue)}
                                  <div className="mt-0.5 text-[10px] font-medium opacity-70">
                                    {formatCompactValue(day.netLot)} L
                                  </div>
                                </td>
                                <td
                                  className={cn(
                                    "px-4 py-3 text-right font-semibold",
                                    getValueTone(day.cumulativeNetValue),
                                  )}
                                >
                                  {formatCompactValue(day.cumulativeNetValue)}
                                  <div className="mt-0.5 text-[10px] font-medium opacity-70">
                                    {formatCompactValue(day.cumulativeNetLot)} L
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {day.ownershipChangePercentage !== null ? (
                                    <span
                                      className={cn(
                                        "font-mono text-xs font-semibold",
                                        day.ownershipChangePercentage > 0
                                          ? "text-[color:var(--success)]"
                                          : day.ownershipChangePercentage < 0
                                            ? "text-[color:var(--error)]"
                                            : "text-[color:var(--muted-foreground)]",
                                      )}
                                    >
                                      {day.ownershipChangePercentage > 0 ? "+" : ""}
                                      {day.ownershipChangePercentage.toFixed(4)}%
                                    </span>
                                  ) : (
                                    <span className="text-xs text-[color:var(--muted-foreground)]">-</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center px-6 py-12 text-sm text-[color:var(--muted-foreground)]">
                      Pilih salah satu emiten di sisi kiri untuk melihat detail harian broker ini.
                    </div>
                  )}
                </Panel>
              </div>
            )}
          </>
        ) : !loading && !error ? (
          <div className="flex items-center justify-center py-12 text-sm text-[color:var(--muted-foreground)]">
            {brokerCode ? (
              <span>Belum ada data brokerflow untuk broker ini.</span>
            ) : (
              <span>Pilih broker dari matrix untuk membuka detail.</span>
            )}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
