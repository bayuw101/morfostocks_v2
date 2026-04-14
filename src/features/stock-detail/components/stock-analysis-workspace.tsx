"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CandlestickChart, Database, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { appRoutes, getStockAnalysisRoute } from "@/config/routes";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import { cn } from "@/lib/cn";

const QUICK_SYMBOLS = ["BBCA", "BBRI", "BMRI", "TLKM", "ASII", "AADI", "MBMA"] as const;

type QuickLinkProps = {
  symbol: string;
  active?: boolean;
};

function QuickLink({ symbol, active = false }: QuickLinkProps) {
  return (
    <Link
      href={getStockAnalysisRoute(symbol)}
      className={cn(
        "rounded-[14px] border px-3 py-2 text-xs font-semibold transition-colors",
        active
          ? "border-[color:var(--brand)] bg-[color:var(--brand-strong)] text-white shadow-[0_10px_24px_rgba(39,69,111,0.22)]"
          : "border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--foreground)] hover:border-[color:var(--border-strong)] hover:bg-[color:var(--surface-subtle)]",
      )}
    >
      {symbol}
    </Link>
  );
}

export function StockAnalysisWorkspace() {
  const [selectedSymbols, setSelectedSymbols] = React.useState<string[]>([]);
  const primarySymbol = selectedSymbols[0] ?? null;

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Analysis"
        title="Stock Detail"
        description="Phase 1 port dari halaman detail Morfostocks lama. Pilih saham untuk membuka chart teknikal, broker study, snapshot fundamental, dan trade flow terbaru dalam satu workspace."
        action={<Badge>Phase 1</Badge>}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <Panel className="overflow-hidden">
          <div className="border-b border-[color:var(--border)] px-6 py-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
              Open A Stock
            </p>
            <p className="mt-1 text-sm text-[color:var(--muted-foreground)]">
              Gunakan picker untuk memilih satu atau beberapa saham, lalu buka halaman detailnya.
            </p>
          </div>

          <div className="space-y-5 px-6 py-6">
            <StocksPicker
              label="Stocks"
              value={selectedSymbols}
              onChange={setSelectedSymbols}
              helperText="Pilih satu atau beberapa saham. Kamu bisa buka detail langsung dari pilihan yang aktif."
              defaultSymbols={[]}
              applyInitialSelection={false}
            />

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Quick Open
                </p>
                <Link
                  href={appRoutes.brokerflow}
                  className="text-xs font-semibold text-[color:var(--brand-strong)] transition hover:opacity-80"
                >
                  Browse from brokerflow
                </Link>
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedSymbols.length > 0
                  ? selectedSymbols.map((symbol, index) => (
                      <QuickLink key={symbol} symbol={symbol} active={index === 0} />
                    ))
                  : QUICK_SYMBOLS.map((symbol) => <QuickLink key={symbol} symbol={symbol} />)}
              </div>
            </div>

            <div className="rounded-[22px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                    Primary Selection
                  </p>
                  <p className="font-mono text-2xl font-semibold text-[color:var(--foreground)]">
                    {primarySymbol ?? "Select a stock"}
                  </p>
                  <p className="text-sm text-[color:var(--muted-foreground)]">
                    {primarySymbol
                      ? "Buka halaman detail untuk melihat chart, broker study, dan fundamental snapshot."
                      : "Belum ada saham yang dipilih. Kamu juga bisa mulai dari quick open di bawah field picker."}
                  </p>
                </div>

                {primarySymbol ? (
                  <Link
                    href={getStockAnalysisRoute(primarySymbol)}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[color:var(--brand)] px-4 text-sm font-semibold text-white shadow-[0_16px_30px_rgba(38,76,131,0.18)] transition hover:bg-[color:var(--brand-strong)]"
                  >
                    Open Detail
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-[16px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                <CandlestickChart className="h-5 w-5 text-[color:var(--brand-strong)]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Included In Phase 1
                </p>
                <p className="text-sm text-[color:var(--foreground)]">
                  Technical chart, broker study, fundamental snapshot, dan latest trade flow.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-sm text-[color:var(--muted-foreground)]">
              <p>Chart memakai data OHLC V2 dengan overlay EMA, RSI, MACD, foreign flow, dan smart support broker.</p>
              <p>Broker study mengambil canonical broker flow harian dan bisa dipakai untuk memilih broker overlay langsung dari panel kanan.</p>
              <p>Fundamental memakai collector fundamental current, jadi halaman tetap usable walau reference collector belum terisi sempurna.</p>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-[16px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                <Sparkles className="h-5 w-5 text-[color:var(--brand-strong)]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  What Comes Next
                </p>
                <p className="text-sm text-[color:var(--foreground)]">
                  Phase berikutnya bisa memperluas halaman ini jadi workspace analysis saham yang benar-benar lengkap.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-2">
              {[
                "Ownership layer dan investor changes",
                "Trade-flow section yang lebih detail",
                "Reference enrichments seperti sector, listing board, dan index badges",
                "Additional tabs untuk valuation, sentiment, dan corporate action",
              ].map((item) => (
                <div
                  key={item}
                  className="rounded-[18px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-4 py-3 text-sm text-[color:var(--muted-foreground)]"
                >
                  {item}
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-[16px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)]">
                <Database className="h-5 w-5 text-[color:var(--brand-strong)]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                  Data Note
                </p>
                <p className="text-sm text-[color:var(--foreground)]">
                  Jika nama/icon saham masih kosong, jalankan reference collector setelah stock info enrichment aktif.
                </p>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
