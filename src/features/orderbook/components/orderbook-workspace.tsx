"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Copy,
  Pause,
  Play,
  Download,
  RefreshCcw,
  SearchX,
  Star,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { StocksPicker } from "@/features/reference/components/stocks-picker";
import {
  MarketDataParser,
  type LiveMarketDepthLevel,
} from "@/features/net-pressure/live/market-data-parser";
import { StockbitProto } from "@/features/net-pressure/live/stockbit-proto";
import { useStockbitWebSocket } from "@/features/net-pressure/live/use-stockbit-websocket";
import {
  formatQueueValue,
  type GroupedOrder,
  type OrderAnalysis,
} from "@/features/orderbook/order-queue-analysis";
import { getStockbitLoginTokenClaims } from "@/lib/stockbit-auth";
import { cn } from "@/lib/cn";

const DEFAULT_SYMBOLS = ["BBCA", "BBRI"];
const MAX_SYMBOLS = 4;
const ORDERBOOK_LEVEL_LIMIT = 15;
const QUEUE_ROW_LIMIT = 100;
const QUEUE_DRAIN_INTERVAL_MS = 160;
const QUEUE_REFRESH_DEBOUNCE_MS = 220;
const DESKTOP_PANEL_HEIGHT_CLASS = "xl:h-[720px]";

const QUEUE_SLOT_DEFINITIONS = [
  {
    slotId: "bid-1",
    label: "Bid 1",
    side: "BUY",
    actionType: "ACTION_TYPE_BUY",
    rank: 0,
  },
  {
    slotId: "offer-1",
    label: "Offer 1",
    side: "SELL",
    actionType: "ACTION_TYPE_SELL",
    rank: 0,
  },
] as const;

type QueueSlotDefinition = (typeof QUEUE_SLOT_DEFINITIONS)[number];
type QueueSlotId = QueueSlotDefinition["slotId"];
type QueueActionType = QueueSlotDefinition["actionType"];

type OrderbookSnapshot = {
  symbol: string;
  bids: LiveMarketDepthLevel[];
  offers: LiveMarketDepthLevel[];
  updatedAt: number;
  updateCount: number;
};

type OrderbookDiagnosticFrame = {
  capturedAt: number;
  symbol: string;
  side: string;
  receivedAt: number;
  sourceTimestampRaw?: string;
  serverTimestampRaw?: string;
  sourceToReceiptMs?: number;
  metadataField3?: number;
  metadataField4?: number;
  metadataField8?: number;
  envelopeField?: number;
  levelCount: number;
  calculatedTotalOrders: number;
  calculatedTotalVolume: number;
  declaredTotalOrders?: number;
  declaredTotalVolume?: number;
  aggregateConsistent?: boolean;
  snapshotIdentifierRaw?: string;
  rawPayloadHex?: string;
};

type OrderQueuePayload = {
  price: number;
  actionType: QueueActionType;
  orders: GroupedOrder[];
  analysis: OrderAnalysis;
};

type QueueTarget = {
  symbol: string;
  slotId: QueueSlotId;
  label: string;
  side: "BUY" | "SELL";
  actionType: QueueActionType;
  price: number;
  volume: number;
  orders: number;
  rank: number;
  triggerKey: string;
};

type QueuePanelState = {
  status: "idle" | "loading" | "refreshing" | "ready" | "error";
  target?: QueueTarget;
  data?: OrderQueuePayload;
  error?: string;
  refreshedAt?: number;
};

function formatClock(timestamp?: number | null) {
  if (!timestamp) {
    return "--:--:--";
  }

  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(timestamp);
}

function formatPrice(value?: number | null) {
  if (!value) {
    return "-";
  }

  return value.toLocaleString("id-ID");
}

function formatLotsFromVolume(volume?: number | null) {
  const lots = Math.max(0, Math.round((volume ?? 0) / 100));
  if (!lots) {
    return "-";
  }

  return lots.toLocaleString("id-ID");
}

function getTotalLots(levels: LiveMarketDepthLevel[]) {
  return levels.reduce((sum, level) => sum + Math.max(0, Math.round(level.volume / 100)), 0);
}

function getTotalOrders(levels: LiveMarketDepthLevel[]) {
  return levels.reduce((sum, level) => sum + Math.max(0, level.orders), 0);
}

function getLotPerFreq(level?: LiveMarketDepthLevel | null) {
  if (!level?.orders) {
    return null;
  }

  return Math.max(0, Math.round(level.volume / 100)) / level.orders;
}

function getAverageLotPerFreq(levels: LiveMarketDepthLevel[]) {
  const totalOrders = getTotalOrders(levels);
  if (!totalOrders) {
    return null;
  }

  return getTotalLots(levels) / totalOrders;
}

function formatLotPerFreq(value?: number | null) {
  if (!value || !Number.isFinite(value)) {
    return "-";
  }

  if (value >= 100) {
    return value.toFixed(0);
  }

  return value.toFixed(1);
}

function resolveBookPressureSignal(input: {
  totalBidLots: number;
  totalOfferLots: number;
  bidLotPerFreq: number | null;
  offerLotPerFreq: number | null;
}) {
  const { totalBidLots, totalOfferLots, bidLotPerFreq, offerLotPerFreq } = input;

  if (!bidLotPerFreq || !offerLotPerFreq) {
    return {
      label: "Waiting",
      className: "text-[color:var(--muted-foreground)]",
      detail: "Need both bid and offer depth",
    };
  }

  const bidSizeEdge = bidLotPerFreq / Math.max(offerLotPerFreq, 0.01);
  const offerSizeEdge = offerLotPerFreq / Math.max(bidLotPerFreq, 0.01);
  const bidDepthEdge = totalBidLots / Math.max(totalOfferLots, 1);
  const offerDepthEdge = totalOfferLots / Math.max(totalBidLots, 1);

  if (bidSizeEdge >= 1.15 && bidDepthEdge >= 0.95) {
    return {
      label: "Accum est",
      className: "text-emerald-600",
      detail: `Bid L/F ${formatLotPerFreq(bidLotPerFreq)} dominates offer ${formatLotPerFreq(offerLotPerFreq)}`,
    };
  }

  if (offerSizeEdge >= 1.15 && offerDepthEdge >= 0.95) {
    return {
      label: "Distrib est",
      className: "text-rose-600",
      detail: `Offer L/F ${formatLotPerFreq(offerLotPerFreq)} dominates bid ${formatLotPerFreq(bidLotPerFreq)}`,
    };
  }

  return {
    label: "Balanced",
    className: "text-amber-600",
    detail: `Bid L/F ${formatLotPerFreq(bidLotPerFreq)} vs offer ${formatLotPerFreq(offerLotPerFreq)}`,
  };
}

function resolveDepthSide(side?: string) {
  const normalized = side?.trim().toUpperCase();
  if (!normalized) {
    return null;
  }

  if (normalized.includes("BID")) {
    return "bids" as const;
  }

  if (normalized.includes("OFF") || normalized.includes("ASK") || normalized.includes("OFFER")) {
    return "offers" as const;
  }

  return null;
}

function buildQueueSlotKey(symbol: string, slotId: QueueSlotId) {
  return `${symbol}::${slotId}`;
}

function extractSymbolFromQueueSlotKey(key: string) {
  return key.split("::")[0] ?? "";
}

function describeQueueSide(side: "BUY" | "SELL") {
  return side === "BUY" ? "best bid" : "best offer";
}

function buildQueueTarget(
  symbol: string,
  snapshot: OrderbookSnapshot | undefined,
  definition: QueueSlotDefinition,
): QueueTarget | null {
  if (!snapshot) {
    return null;
  }

  const levels = definition.side === "BUY" ? snapshot.bids : snapshot.offers;
  const level = levels[definition.rank];
  if (!level || level.price <= 0 || level.volume <= 0) {
    return null;
  }

  return {
    symbol,
    slotId: definition.slotId,
    label: definition.label,
    side: definition.side,
    actionType: definition.actionType,
    price: level.price,
    volume: level.volume,
    orders: level.orders,
    rank: definition.rank,
    triggerKey: `${level.price}:${level.orders}:${level.volume}`,
  };
}

function StatusPill({ status }: { status: string }) {
  const isOpen = status === "OPEN";
  return (
    <div className="h-10 rounded-xl inline-flex items-center gap-2 border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--foreground)]">
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          isOpen ? "bg-emerald-500" : "bg-amber-500",
        )}
      />
      {status}
    </div>
  );
}

function OrderbookCard({
  symbol,
  snapshot,
}: {
  symbol: string;
  snapshot?: OrderbookSnapshot;
}) {
  const bids = snapshot?.bids ?? [];
  const offers = snapshot?.offers ?? [];
  const bestBid = bids[0]?.price ?? 0;
  const bestOffer = offers[0]?.price ?? 0;
  const spread = bestBid > 0 && bestOffer > 0 ? bestOffer - bestBid : null;
  const totalBidLots = getTotalLots(bids);
  const totalOfferLots = getTotalLots(offers);
  const avgBidLotPerFreq = getAverageLotPerFreq(bids);
  const avgOfferLotPerFreq = getAverageLotPerFreq(offers);
  const signal = resolveBookPressureSignal({
    totalBidLots,
    totalOfferLots,
    bidLotPerFreq: avgBidLotPerFreq,
    offerLotPerFreq: avgOfferLotPerFreq,
  });
  const rowCount = Math.min(ORDERBOOK_LEVEL_LIMIT, Math.max(bids.length, offers.length));

  return (
    <Panel className={cn("flex min-h-0 flex-col overflow-hidden", DESKTOP_PANEL_HEIGHT_CLASS)}>
      <div className="flex items-start justify-between gap-2 border-b border-[color:var(--border)] p-4 min-h-[92px]">
        <div className="flex flex-col justify-between h-full">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Orderbook
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <div className="text-xl font-bold tracking-tight text-[color:var(--foreground)] leading-none">
              {symbol}
            </div>
            <Badge variant={snapshot ? "success" : "default"} className="h-[18px] min-h-0 text-[9px] uppercase px-1.5 py-0 leading-none flex items-center">
              {snapshot ? signal.label : "Waiting"}
            </Badge>
          </div>
          <div className="mt-1 text-[10px] text-[color:var(--muted-foreground)]">
            Updated {formatClock(snapshot?.updatedAt)}
          </div>
        </div>

        <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2 text-right flex flex-col justify-center h-full">
          <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Spread
          </div>
          <div className="text-[13px] font-bold text-[color:var(--foreground)] mt-0.5">
            {formatPrice(spread)}
          </div>
          <div className="text-[10px] text-[color:var(--muted-foreground)] mt-0.5 leading-none" title="Avg L/F">
            {formatLotPerFreq(avgBidLotPerFreq)} / {formatLotPerFreq(avgOfferLotPerFreq)} L/F
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 border-b border-[color:var(--border)] p-2 text-xs sm:grid-cols-2">


        <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 py-1.5">
          <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Depth Vol
          </div>
          <div className="mt-0.5 font-semibold text-[color:var(--foreground)]">
            {totalBidLots.toLocaleString("id-ID")} / {totalOfferLots.toLocaleString("id-ID")}
          </div>
          <div className="text-[10px] text-[color:var(--muted-foreground)]">Bid / Offer lots</div>
        </div>

        <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 py-1.5">
          <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Reading
          </div>
          <div className={cn("mt-0.5 font-semibold text-[11px]", signal.className)}>{signal.label}</div>
          <div className="truncate text-[9px] text-[color:var(--muted-foreground)]">
            {signal.detail}
          </div>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-[color:var(--border)]">
        <div className="flex min-w-0 min-h-0 flex-col border-r-2 border-[color:var(--border)]">
          <div className="grid grid-cols-[auto_auto_auto_1fr] gap-2 border-b border-[color:var(--border)] bg-emerald-500/5 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-700 items-center">
            <span>L/F</span>
            <span className="text-right">Lots</span>
            <span className="text-right">Freq</span>
            <span className="text-right">Bid</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[color:var(--border)] pb-2 bg-gradient-to-b from-transparent to-emerald-500/[0.02]">
            {Array.from({ length: rowCount }).map((_, index) => {
              const level = bids[index];
              return (
                <div
                  key={`bid-${symbol}-${index}`}
                  className="grid grid-cols-[auto_auto_auto_1fr] gap-2 px-3 py-1.5 text-[11px] hover:bg-[color:var(--surface-subtle)] transition-colors group"
                >
                  <span className="font-mono text-emerald-600/80 group-hover:text-emerald-600 self-center">
                    {level ? formatLotPerFreq(getLotPerFreq(level)) : "-"}
                  </span>
                  <span className="text-right font-mono text-[color:var(--foreground)] self-center">
                    {level ? formatLotsFromVolume(level.volume) : "-"}
                  </span>
                  <span className="text-right font-mono text-[color:var(--muted-foreground)] self-center text-[10px]">
                    {level?.orders ? level.orders.toLocaleString("id-ID") : "-"}
                  </span>
                  <span className="text-right font-mono font-bold text-emerald-700 self-center">
                    {level ? formatPrice(level.price) : "-"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 min-h-0 flex-col">
          <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 border-b border-[color:var(--border)] bg-rose-500/5 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] text-rose-700 items-center">
            <span>Offer</span>
            <span className="text-right">Freq</span>
            <span className="text-right">Lots</span>
            <span className="text-right">L/F</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[color:var(--border)] pb-2 bg-gradient-to-b from-transparent to-rose-500/[0.02]">
            {Array.from({ length: rowCount }).map((_, index) => {
              const level = offers[index];
              return (
                <div
                  key={`offer-${symbol}-${index}`}
                  className="grid grid-cols-[1fr_auto_auto_auto] gap-2 px-3 py-1.5 text-[11px] hover:bg-[color:var(--surface-subtle)] transition-colors group"
                >
                  <span className="font-mono font-bold text-rose-700 self-center">
                    {level ? formatPrice(level.price) : "-"}
                  </span>
                  <span className="text-right font-mono text-[color:var(--muted-foreground)] self-center text-[10px]">
                    {level?.orders ? level.orders.toLocaleString("id-ID") : "-"}
                  </span>
                  <span className="text-right font-mono text-[color:var(--foreground)] self-center">
                    {level ? formatLotsFromVolume(level.volume) : "-"}
                  </span>
                  <span className="text-right font-mono text-rose-600/80 group-hover:text-rose-600 self-center">
                    {level ? formatLotPerFreq(getLotPerFreq(level)) : "-"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function QueueSection({
  definition,
  target,
  state,
}: {
  definition: QueueSlotDefinition;
  target: QueueTarget | null;
  state?: QueuePanelState;
}) {
  const isSell = definition.side === "SELL";
  const sideLabel = describeQueueSide(definition.side);
  const toneClasses = isSell
    ? {
      shell: "",
      header: "bg-rose-500/5 text-rose-700",
      value: "text-rose-700",
      rowHover: "hover:bg-[color:var(--surface-subtle)]",
    }
    : {
      shell: "border-r-2 border-[color:var(--border)]",
      header: "bg-emerald-500/5 text-emerald-700",
      value: "text-emerald-700",
      rowHover: "hover:bg-[color:var(--surface-subtle)]",
    };

  const queueDataMatchesTarget =
    Boolean(target) &&
    state?.data?.price === target?.price &&
    state?.data?.actionType === target?.actionType;

  const isLoading =
    Boolean(target) &&
    (state?.status === "loading" ||
      (state?.status === "refreshing" && !queueDataMatchesTarget));
  const analysis = queueDataMatchesTarget ? state?.data?.analysis : undefined;
  const orders = queueDataMatchesTarget ? (state?.data?.orders ?? []).slice(0, QUEUE_ROW_LIMIT) : [];

  return (
    <div className={cn("flex min-h-0 flex-col", toneClasses.shell)}>
      <div className="grid grid-cols-2 gap-1.5 border-b border-[color:var(--border)] p-2 text-xs sm:grid-cols-2">
        {!target ? (
          <div className="col-span-2 rounded-xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface-subtle)]/50 px-2.5 py-1.5 flex h-[50px] items-center justify-center text-[10px] text-[color:var(--muted-foreground)] opacity-50">
            Waiting {sideLabel} queue
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Active Price
              </div>
              <div className={cn("mt-0.5 font-semibold text-[color:var(--foreground)]", toneClasses.value)}>
                {formatPrice(target.price)}
              </div>
              <div className="text-[10px] text-[color:var(--muted-foreground)]">
                {target.orders.toLocaleString("id-ID")} orders
              </div>
            </div>

            <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
                Queue Wall
              </div>
              <div className="mt-0.5 font-semibold text-[color:var(--foreground)]">
                {analysis ? `${analysis.totalLot.toLocaleString("id-ID")} lots` : "-"}
              </div>
              <div className="text-[10px] text-[color:var(--muted-foreground)] truncate">
                {analysis ? formatQueueValue(analysis.totalValue) : "-"}
              </div>
            </div>
          </>
        )}
      </div>

      <div className={cn("grid grid-cols-[30px_1fr_36px_72px_36px] gap-2 border-b border-[color:var(--border)] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] items-center", toneClasses.header)}>
        <span>Q</span>
        <span className="text-right">Lot</span>
        <span className="text-right">Opn</span>
        <span className="text-right">Val</span>
        <span className="text-right">Flg</span>
      </div>

      <div className={cn("min-h-0 flex-1 overflow-y-auto divide-y divide-[color:var(--border)] pb-2 bg-gradient-to-b from-transparent to-[color:var(--surface-subtle)]/[0.2]")}>
        {isLoading ? (
          <div className="space-y-1.5 px-3 py-3">
            <div className="h-5 animate-pulse rounded bg-[color:var(--surface-subtle)]" />
            <div className="h-5 animate-pulse rounded bg-[color:var(--surface-subtle)]/90" />
            <div className="h-5 animate-pulse rounded bg-[color:var(--surface-subtle)]/80" />
          </div>
        ) : state?.status === "error" && !queueDataMatchesTarget ? (
          <div className="flex items-start gap-1.5 px-3 py-3 text-[11px] text-rose-700 bg-rose-500/5 m-2 rounded-lg">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{state.error || "Fetch failed."}</span>
          </div>
        ) : (!target || orders.length === 0) ? (
          <div className="flex justify-center p-4 text-[11px] text-[color:var(--muted-foreground)]">
            No queue here.
          </div>
        ) : (
          orders.map((order, index) => (
            <div
              key={`${definition.slotId}-${target.price}-${order.queue}-${index}`}
              className={cn("grid grid-cols-[30px_1fr_36px_72px_36px] gap-2 px-3 py-1.5 text-[11px] transition-colors group", toneClasses.rowHover)}
            >
              <span className="font-mono text-slate-500 self-center">
                {order.queue}
              </span>
              <span className="text-right font-mono text-[color:var(--foreground)] self-center flex items-center justify-end">
                {order.lot.toLocaleString("id-ID")}
                {order.count > 1 ? (
                  <span className="ml-0.5 text-[9px] text-[color:var(--muted-foreground)] font-sans">
                    x{order.count}
                  </span>
                ) : null}
              </span>
              <span className="text-right font-mono text-[color:var(--muted-foreground)] text-[10px] self-center">
                {order.open.toLocaleString("id-ID")}
              </span>
              <span className={cn("text-right font-mono font-bold self-center", toneClasses.value)}>
                {order.valueFormatted}
              </span>
              <span className="text-right self-center flex items-center justify-end">
                {order.isDisplayAnomaly ? (
                  <Badge title="Displayed size/age pattern outlier; not proof of spoofing" className="h-4 min-h-0 border border-rose-300 bg-rose-100 px-1 py-0 text-[10px] leading-none text-rose-800">An</Badge>
                ) : order.isLargeOrder ? (
                  <Badge title="Large relative to this sampled queue" className="h-4 min-h-0 border border-amber-300 bg-amber-100 px-1 py-0 text-[10px] leading-none text-amber-800">Lg</Badge>
                ) : (
                  <span className="text-[10px] font-medium text-[color:var(--foreground)]/68">
                    Cl
                  </span>
                )}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function QueueColumn({
  symbol,
  snapshot,
  queuePanels,
}: {
  symbol: string;
  snapshot?: OrderbookSnapshot;
  queuePanels: Record<string, QueuePanelState>;
}) {
  const queueStates = QUEUE_SLOT_DEFINITIONS.map((definition) => {
    const target = buildQueueTarget(symbol, snapshot, definition);
    const state = queuePanels[buildQueueSlotKey(symbol, definition.slotId)];
    return {
      definition,
      target,
      state,
    };
  });

  const latestQueueRefresh = queueStates.reduce<number | null>((latest, item) => {
    if (!item.state?.refreshedAt) {
      return latest;
    }
    return latest === null ? item.state.refreshedAt : Math.max(latest, item.state.refreshedAt);
  }, null);

  return (
    <Panel className={cn("flex min-h-0 flex-col overflow-hidden", DESKTOP_PANEL_HEIGHT_CLASS)}>
      <div className="flex items-start justify-between gap-2 border-b border-[color:var(--border)] p-4 min-h-[92px]">
        <div className="flex flex-col justify-between h-full">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Order Queue
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <div className="text-xl font-bold tracking-tight text-[color:var(--foreground)] leading-none">
              Bid 1 + Offer 1
            </div>
            <Badge className="h-[18px] min-h-0 border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-1.5 py-0 text-[9px] uppercase tracking-[0.12em] text-[color:var(--foreground)] flex items-center leading-none">
              Auto-refresh
            </Badge>
          </div>
          <div className="mt-1 text-[10px] text-[color:var(--muted-foreground)]">
            Fortuna-style queue board
          </div>
        </div>

        <div className="rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)] px-3 py-2 text-right flex flex-col justify-center h-full">
          <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted-foreground)]">
            Delta Sync
          </div>
          <div className="text-[13px] font-bold text-[color:var(--foreground)] mt-0.5 flex items-center justify-end gap-1.5 leading-none">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            {latestQueueRefresh ? formatClock(latestQueueRefresh) : "--:--:--"}
          </div>
          <div className="text-[10px] text-[color:var(--muted-foreground)] mt-0.5" title="Push notifications">
            Active connection
          </div>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-[color:var(--border)]">
        {queueStates.map(({ definition, target, state }) => (
          <QueueSection
            key={`${symbol}-${definition.slotId}`}
            definition={definition}
            target={target}
            state={state}
          />
        ))}
      </div>
    </Panel>
  );
}

export function OrderbookWorkspace() {
  const searchParams = useSearchParams();
  const initSymbol = searchParams.get("symbol")?.toUpperCase()?.trim() ?? "";
  const diagnosticsEnabled = searchParams.get("diagnostics") === "1";

  const initialSymbols = useMemo(() => {
    if (initSymbol) {
       return [initSymbol];
    }
    return DEFAULT_SYMBOLS;
  }, [initSymbol]);

  const { ready, isAuthenticated, auth } = useStockbitAuth();
  const { toast } = useToast();
  const accessToken = auth?.login?.accessToken?.trim() ?? "";
  const claims = accessToken ? getStockbitLoginTokenClaims(accessToken) : null;
  const userId = claims ? String(claims.data.uid) : "";

  const [symbols, setSymbols] = useState<string[]>(initialSymbols);
  const [isPlaying, setIsPlaying] = useState(!!initSymbol);
  const [websocketKey, setWebsocketKey] = useState(auth?.websocket?.key ?? "");
  const [snapshots, setSnapshots] = useState<Record<string, OrderbookSnapshot>>({});
  const [queuePanels, setQueuePanels] = useState<Record<string, QueuePanelState>>({});
  const [starredStocks, setStarredStocks] = useState<string[]>([]);
  const [diagnosticFrames, setDiagnosticFrames] = useState<OrderbookDiagnosticFrame[]>([]);
  const [latestDecodeError, setLatestDecodeError] = useState<string | null>(null);

  useEffect(() => {
    const handleStorage = () => {
      try {
        const stored = localStorage.getItem("morfostocks_starred_symbols");
        if (stored) {
          const parsed = JSON.parse(stored);
          setStarredStocks(Object.keys(parsed));
        }
      } catch {
        setStarredStocks([]);
      }
    };
    handleStorage();
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const activeSymbolsRef = useRef<Set<string>>(new Set(DEFAULT_SYMBOLS));
  const queueTimersRef = useRef<Record<string, number>>({});
  const queueTriggerRef = useRef<Record<string, string>>({});
  const queueRequestVersionRef = useRef<Record<string, number>>({});

  const { status, connect, disconnect, sendMessage, drainQueue } = useStockbitWebSocket({
    token: accessToken,
    diagnostics: diagnosticsEnabled,
  });

  const clearQueueTimer = useCallback((key: string) => {
    const timeoutId = queueTimersRef.current[key];
    if (timeoutId) {
      window.clearTimeout(timeoutId);
      delete queueTimersRef.current[key];
    }
  }, []);

  const clearAllQueueTimers = useCallback(() => {
    for (const timeoutId of Object.values(queueTimersRef.current)) {
      window.clearTimeout(timeoutId);
    }
    queueTimersRef.current = {};
  }, []);

  const resetLiveState = useCallback(() => {
    clearAllQueueTimers();
    queueTriggerRef.current = {};
    queueRequestVersionRef.current = {};
    setSnapshots({});
    setQueuePanels({});
    setDiagnosticFrames([]);
    setLatestDecodeError(null);
  }, [clearAllQueueTimers]);

  useEffect(() => {
    if (auth?.websocket?.key) {
      setWebsocketKey(auth.websocket.key);
      localStorage.setItem("sb_ws_key", auth.websocket.key);
    }
  }, [auth?.websocket?.key]);

  useEffect(() => {
    activeSymbolsRef.current = new Set(symbols);

    setSnapshots((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([symbol]) => activeSymbolsRef.current.has(symbol)),
      ),
    );

    setQueuePanels((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) =>
          activeSymbolsRef.current.has(extractSymbolFromQueueSlotKey(key)),
        ),
      ),
    );

    Object.keys(queueTriggerRef.current).forEach((key) => {
      const symbol = extractSymbolFromQueueSlotKey(key);
      if (!activeSymbolsRef.current.has(symbol)) {
        clearQueueTimer(key);
        delete queueTriggerRef.current[key];
        delete queueRequestVersionRef.current[key];
      }
    });
  }, [clearQueueTimer, symbols]);

  useEffect(() => {
    if (!ready || !isAuthenticated || !accessToken || websocketKey) {
      return;
    }

    let cancelled = false;

    async function loadWebsocketKey() {
      const cachedKey = localStorage.getItem("sb_ws_key");
      if (cachedKey) {
        if (!cancelled) {
          setWebsocketKey(cachedKey);
        }
        return;
      }

      try {
        const response = await fetch("/api/stockbit-auth/websocket-key", {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const payload = (await response.json().catch(() => null)) as
          | { data?: { key?: string }; message?: string }
          | null;

        if (!response.ok) {
          throw new Error(payload?.message || "Failed to fetch websocket key.");
        }

        const nextKey = payload?.data?.key?.trim() ?? "";
        if (!nextKey) {
          throw new Error("Websocket key kosong.");
        }

        localStorage.setItem("sb_ws_key", nextKey);
        if (!cancelled) {
          setWebsocketKey(nextKey);
        }
      } catch (error) {
        if (!cancelled) {
          toast({
            title: "Websocket key gagal dimuat",
            description: error instanceof Error ? error.message : "Unknown error",
            tone: "error",
          });
        }
      }
    }

    void loadWebsocketKey();

    return () => {
      cancelled = true;
    };
  }, [accessToken, isAuthenticated, ready, toast, websocketKey]);

  useEffect(() => {
    if (status !== "OPEN" || !isPlaying || !userId || !websocketKey || !accessToken) {
      return;
    }

    try {
      sendMessage(StockbitProto.encodeAuth(userId, websocketKey, accessToken));
      sendMessage(StockbitProto.encodeBaseAuth(userId, websocketKey, accessToken));
    } catch (error) {
      console.error("[orderbook/socket] handshake failed", error);
    }

    const pingTimer = window.setInterval(() => {
      try {
        sendMessage(StockbitProto.encodePing());
      } catch (error) {
        console.error("[orderbook/socket] ping failed", error);
      }
    }, 16_000);

    return () => {
      window.clearInterval(pingTimer);
    };
  }, [accessToken, isPlaying, sendMessage, status, userId, websocketKey]);

  useEffect(() => {
    if (
      status !== "OPEN" ||
      !isPlaying ||
      !userId ||
      !websocketKey ||
      !accessToken ||
      symbols.length === 0
    ) {
      return;
    }

    try {
      sendMessage(StockbitProto.encodeOrderbook(userId, symbols, websocketKey, accessToken));
    } catch (error) {
      console.error("[orderbook/socket] subscribe failed", error);
    }
  }, [accessToken, isPlaying, sendMessage, status, symbols, userId, websocketKey]);

  useEffect(() => {
    if (status !== "ERROR") {
      return;
    }

    clearAllQueueTimers();
    localStorage.removeItem("sb_ws_key");
    setWebsocketKey("");
    setIsPlaying(false);
    toast({
      title: "Koneksi orderbook terputus",
      description: "Websocket key ditolak atau kadaluarsa. Sistem akan memuat ulang key baru.",
      tone: "error",
    });
  }, [clearAllQueueTimers, status, toast]);

  useEffect(() => {
    if (!isPlaying) {
      clearAllQueueTimers();
      return;
    }

    const timer = window.setInterval(() => {
      const batch = drainQueue();
      if (batch.length === 0) {
        return;
      }

      const snapshotUpdates: Array<{
        symbol: string;
        sideKey: "bids" | "offers";
        levels: LiveMarketDepthLevel[];
        timestamp: number;
      }> = [];
      const nextDiagnosticFrames: OrderbookDiagnosticFrame[] = [];
      let nextDecodeError: string | null = null;

      for (const row of batch) {
        if (typeof row.data !== "string") {
          continue;
        }

        let parsed;
        try {
          parsed = MarketDataParser.parse(row.data, {
            sourceTimestampRaw: row.sourceTimestampRaw,
            serverTimestampRaw: row.serverTimestampRaw,
            receivedAt: row.timestamp,
          });
        } catch (error) {
          nextDecodeError = error instanceof Error ? error.message : "Depth parse failed";
          continue;
        }
        if (!parsed || parsed.type !== "DEPTH") {
          continue;
        }

        const symbol = parsed.symbol.trim().toUpperCase();
        if (!activeSymbolsRef.current.has(symbol)) {
          continue;
        }

        const sideKey = resolveDepthSide(parsed.side);
        if (!sideKey) {
          continue;
        }

        const timestamp = row.timestamp;
        snapshotUpdates.push({
          symbol,
          sideKey,
          levels: parsed.levels
            .filter((level) => level.price > 0 && level.volume > 0)
            .slice(0, ORDERBOOK_LEVEL_LIMIT),
          timestamp,
        });

        if (diagnosticsEnabled) {
          const sourceTimestamp = parsed.sourceTimestampRaw
            ? Date.parse(parsed.sourceTimestampRaw)
            : Number.NaN;
          nextDiagnosticFrames.push({
            capturedAt: Date.now(),
            symbol,
            side: parsed.side ?? "UNKNOWN",
            receivedAt: timestamp,
            sourceTimestampRaw: parsed.sourceTimestampRaw,
            serverTimestampRaw: parsed.serverTimestampRaw,
            sourceToReceiptMs: Number.isFinite(sourceTimestamp)
              ? timestamp - sourceTimestamp
              : undefined,
            metadataField3: row.metadataField3,
            metadataField4: row.metadataField4,
            metadataField8: row.metadataField8,
            envelopeField: row.envelopeField,
            levelCount: parsed.levels.length,
            calculatedTotalOrders: parsed.calculatedTotalOrders,
            calculatedTotalVolume: parsed.calculatedTotalVolume,
            declaredTotalOrders: parsed.declaredTotalOrders,
            declaredTotalVolume: parsed.declaredTotalVolume,
            aggregateConsistent: parsed.aggregateConsistent,
            snapshotIdentifierRaw: parsed.snapshotIdentifierRaw,
            rawPayloadHex: row.rawPayloadHex,
          });
        }
      }

      if (snapshotUpdates.length > 0) {
        setSnapshots((current) => {
          const next = { ...current };
          for (const update of snapshotUpdates) {
            const currentSnapshot = next[update.symbol] ?? {
              symbol: update.symbol,
              bids: [],
              offers: [],
              updatedAt: 0,
              updateCount: 0,
            };
            next[update.symbol] = {
              ...currentSnapshot,
              [update.sideKey]: update.levels,
              updatedAt: update.timestamp,
              updateCount: currentSnapshot.updateCount + 1,
            };
          }
          return next;
        });
      }

      if (diagnosticsEnabled && nextDiagnosticFrames.length > 0) {
        setDiagnosticFrames((frames) =>
          [...frames, ...nextDiagnosticFrames].slice(-200),
        );
      }
      if (diagnosticsEnabled && nextDecodeError) {
        setLatestDecodeError(nextDecodeError);
      }
    }, QUEUE_DRAIN_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [clearAllQueueTimers, diagnosticsEnabled, drainQueue, isPlaying]);

  const fetchQueueForTarget = useCallback(
    async (target: QueueTarget) => {
      if (!accessToken) {
        return;
      }

      const key = buildQueueSlotKey(target.symbol, target.slotId);
      const nextVersion = (queueRequestVersionRef.current[key] ?? 0) + 1;
      queueRequestVersionRef.current[key] = nextVersion;

      setQueuePanels((current) => ({
        ...current,
        [key]: {
          ...current[key],
          status: current[key]?.data ? "refreshing" : "loading",
          target,
          error: undefined,
        },
      }));

      try {
        const params = new URLSearchParams({
          symbol: target.symbol,
          price: String(target.price),
          actionType: target.actionType,
          limit: String(QUEUE_ROW_LIMIT),
        });

        const response = await fetch(`/api/analysis/orderbook/queue?${params.toString()}`, {
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        const payload = (await response.json().catch(() => null)) as
          | {
            success?: boolean;
            message?: string;
            price?: number;
            actionType?: QueueActionType;
            orders?: GroupedOrder[];
            analysis?: OrderAnalysis;
          }
          | null;

        if (!response.ok || !payload?.success) {
          throw new Error(payload?.message || "Queue fetch failed.");
        }

        if (queueRequestVersionRef.current[key] !== nextVersion) {
          return;
        }

        setQueuePanels((current) => ({
          ...current,
          [key]: {
            status: "ready",
            target,
            refreshedAt: Date.now(),
            data: {
              price: payload.price ?? target.price,
              actionType: payload.actionType ?? target.actionType,
              orders: payload.orders ?? [],
              analysis:
                payload.analysis ?? {
                  totalLot: 0,
                  totalValue: 0,
                  avgLot: 0,
                  largeOrderCount: 0,
                  displayAnomalyCount: 0,
                  queuePriorityAgeScore: 0,
                  largeQueueShare: 0,
                  displayAnomalyScore: 0,
                  agedDisplayedLotShare: 0,
                },
            },
          },
        }));
      } catch (error) {
        if (queueRequestVersionRef.current[key] !== nextVersion) {
          return;
        }

        setQueuePanels((current) => ({
          ...current,
          [key]: {
            ...current[key],
            status: "error",
            target,
            error: error instanceof Error ? error.message : "Queue fetch failed.",
          },
        }));
      }
    },
    [accessToken],
  );

  const scheduleQueueRefresh = useCallback(
    (target: QueueTarget, immediate = false) => {
      const key = buildQueueSlotKey(target.symbol, target.slotId);
      clearQueueTimer(key);
      queueTimersRef.current[key] = window.setTimeout(() => {
        delete queueTimersRef.current[key];
        void fetchQueueForTarget(target);
      }, immediate ? 0 : QUEUE_REFRESH_DEBOUNCE_MS);
    },
    [clearQueueTimer, fetchQueueForTarget],
  );

  useEffect(() => {
    if (!isPlaying || !accessToken) {
      return;
    }

    const nextActiveKeys = new Set<string>();

    for (const symbol of symbols) {
      const snapshot = snapshots[symbol];
      for (const definition of QUEUE_SLOT_DEFINITIONS) {
        const target = buildQueueTarget(symbol, snapshot, definition);
        const key = buildQueueSlotKey(symbol, definition.slotId);

        if (!target) {
          continue;
        }

        nextActiveKeys.add(key);
        const previousTrigger = queueTriggerRef.current[key];
        if (previousTrigger !== target.triggerKey) {
          const previousState = queuePanels[key];
          queueTriggerRef.current[key] = target.triggerKey;
          const immediate = !previousState?.data || previousState.data.price !== target.price;
          scheduleQueueRefresh(target, immediate);
        }
      }
    }

    const staleKeys = Object.keys(queueTriggerRef.current).filter((key) => {
      const symbol = extractSymbolFromQueueSlotKey(key);
      return !activeSymbolsRef.current.has(symbol) || !nextActiveKeys.has(key);
    });

    if (staleKeys.length > 0) {
      staleKeys.forEach((key) => {
        clearQueueTimer(key);
        delete queueTriggerRef.current[key];
        delete queueRequestVersionRef.current[key];
      });

      setQueuePanels((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([key]) => !staleKeys.includes(key)),
        ),
      );
    }
  }, [
    accessToken,
    clearQueueTimer,
    isPlaying,
    queuePanels,
    scheduleQueueRefresh,
    snapshots,
    symbols,
  ]);

  useEffect(() => {
    return () => {
      clearAllQueueTimers();
    };
  }, [clearAllQueueTimers]);

  const handleTogglePlay = useCallback(() => {
    if (!ready || !isAuthenticated || !accessToken) {
      toast({
        title: "Login Stockbit dibutuhkan",
        description: "Silakan login dulu sebelum membuka orderbook realtime.",
        tone: "error",
      });
      return;
    }

    if (!userId) {
      toast({
        title: "User session tidak terbaca",
        description: "Refresh halaman atau login ulang untuk melanjutkan.",
        tone: "error",
      });
      return;
    }

    if (symbols.length === 0) {
      toast({
        title: "Belum ada emiten",
        description: "Pilih minimal satu emitent untuk memulai orderbook.",
        tone: "warning",
      });
      return;
    }

    if (isPlaying) {
      clearAllQueueTimers();
      setIsPlaying(false);
      disconnect();
      return;
    }

    if (!websocketKey) {
      toast({
        title: "Websocket key belum siap",
        description: "Tunggu sebentar, lalu coba mulai lagi.",
        tone: "warning",
      });
      return;
    }

    resetLiveState();
    setIsPlaying(true);
    connect();
  }, [
    accessToken,
    clearAllQueueTimers,
    connect,
    disconnect,
    isAuthenticated,
    isPlaying,
    ready,
    resetLiveState,
    symbols.length,
    toast,
    userId,
    websocketKey,
  ]);

  const handleRefreshVisibleQueues = useCallback(() => {
    if (!isPlaying || status !== "OPEN") {
      return;
    }

    const targets = symbols.flatMap((symbol) => {
      const snapshot = snapshots[symbol];
      return QUEUE_SLOT_DEFINITIONS
        .map((definition) => buildQueueTarget(symbol, snapshot, definition))
        .filter((target): target is QueueTarget => Boolean(target));
    });

    targets.forEach((target) => {
      queueTriggerRef.current[buildQueueSlotKey(target.symbol, target.slotId)] = target.triggerKey;
      scheduleQueueRefresh(target, true);
    });
  }, [isPlaying, scheduleQueueRefresh, snapshots, status, symbols]);

  const buildDiagnosticExport = useCallback(() => JSON.stringify({
    exportedAt: new Date().toISOString(),
    websocketStatus: status,
    symbols,
    frameCount: diagnosticFrames.length,
    latestDecodeError,
    frames: diagnosticFrames,
  }, null, 2), [diagnosticFrames, latestDecodeError, status, symbols]);

  const handleCopyDiagnostics = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(buildDiagnosticExport());
      toast({
        title: "Diagnostics copied",
        description: `${diagnosticFrames.length} orderbook frames copied as JSON.`,
        tone: "success",
      });
    } catch (error) {
      toast({
        title: "Copy diagnostics failed",
        description: error instanceof Error ? error.message : "Clipboard unavailable",
        tone: "error",
      });
    }
  }, [buildDiagnosticExport, diagnosticFrames.length, toast]);

  const handleDownloadDiagnostics = useCallback(() => {
    const blob = new Blob([buildDiagnosticExport()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `orderbook-diagnostics-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [buildDiagnosticExport]);

  const handleSymbolsChange = useCallback(
    (nextSymbols: string[]) => {
      const normalized = Array.from(
        new Set(
          nextSymbols
            .map((symbol) => symbol.trim().toUpperCase())
            .filter((symbol) => /^[A-Z]{4}$/.test(symbol)),
        ),
      );

      if (normalized.length > MAX_SYMBOLS) {
        if (symbols.length >= MAX_SYMBOLS && normalized.length > symbols.length) {
          toast({
            title: "Maksimal 4 emitent",
            description: "Hapus salah satu emitent dulu sebelum menambahkan simbol baru.",
            tone: "warning",
          });
          return;
        }

        toast({
          title: "Maksimal 4 emitent",
          description: "Workspace disederhanakan ke maksimal empat simbol aktif.",
          tone: "warning",
        });
      }

      startTransition(() => {
        setSymbols(normalized.slice(0, MAX_SYMBOLS));
      });
    },
    [symbols.length, toast],
  );

  const symbolRows = useMemo(
    () =>
      symbols.map((symbol) => ({
        symbol,
        snapshot: snapshots[symbol],
      })),
    [snapshots, symbols],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden font-sans bg-[color:var(--background-elevated)]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="flex min-w-0 flex-col">
            <h1 className="text-base font-bold tracking-tight text-[color:var(--foreground)]">
              Orderbook & <span className="text-[color:var(--brand)]">Queue</span>
            </h1>
            <p className="text-[10px] font-medium text-[color:var(--muted-foreground)]">
              Real-time bids, offers, and depth queues
            </p>
          </div>
          <div className="hidden h-8 w-px bg-[color:var(--border)] lg:block" />
          <div className="flex min-w-0 items-center gap-2">
            <StatusPill status={status} />
            <div className="w-[280px] max-w-[48vw] min-w-[220px]">
              <StocksPicker
                value={symbols}
                onChange={handleSymbolsChange}
                defaultSymbols={DEFAULT_SYMBOLS}
                compact
              />
            </div>
            <Badge className="rounded-xl hidden h-10 min-h-0 border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-0 text-[10px] font-semibold tracking-[0.12em] text-[color:var(--foreground)] md:inline-flex items-center">
              {symbols.length}/{MAX_SYMBOLS} emitent
            </Badge>
            
            {starredStocks.length > 0 && (
              <div className="hidden lg:flex items-center gap-1.5 border-l border-[color:var(--border)] px-4">
                <span className="text-[9px] uppercase font-bold text-[color:var(--muted-foreground)] tracking-wide">Starred:</span>
                {starredStocks.map(sym => {
                  const isActive = symbols.includes(sym);
                  return (
                    <Badge 
                      key={sym}
                      variant={isActive ? "default" : "shell"}
                      className={cn(
                        "cursor-pointer px-1.5 min-h-0 h-6 flex items-center transition-colors", 
                        !isActive && "hover:bg-[color:var(--border)]"
                      )}
                      onClick={() => {
                        if (!isActive) {
                          setSymbols(prev => {
                            const withoutSym = prev.filter(s => s !== sym);
                            return [...withoutSym, sym].slice(-MAX_SYMBOLS);
                          });
                        } else if (symbols.length > 1) {
                          setSymbols(prev => prev.filter(s => s !== sym));
                        }
                      }}
                    >
                      <Star className={cn("h-3 w-3 mr-1", isActive ? "fill-amber-400 text-amber-500" : "fill-amber-500/20 text-amber-500")} />
                      {sym}
                    </Badge>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={handleTogglePlay}
            className={cn("h-8 gap-2 rounded-lg px-3.5 text-[11px] font-bold uppercase tracking-wider transition-all", isPlaying ? "bg-red-500 hover:bg-red-600 text-white" : "bg-emerald-500 hover:bg-emerald-600 text-white")}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? "Stop" : "Stream"}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleRefreshVisibleQueues}
            disabled={!isPlaying || status !== "OPEN"}
            className="h-8 gap-1.5 shrink-0 px-3 text-[11px] font-bold"
          >
            <RefreshCcw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {diagnosticsEnabled ? (
          <Panel className="mb-4 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border)] px-4 py-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.14em] text-[color:var(--foreground)]">
                  Feed Diagnostics
                </div>
                <div className="mt-1 text-[10px] text-[color:var(--muted-foreground)]">
                  In-memory only · capped at 200 decoded depth frames · unknown protobuf fields remain neutral
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge className="border border-[color:var(--border)] bg-[color:var(--surface-subtle)] text-[color:var(--foreground)]">
                  {diagnosticFrames.length}/200 frames
                </Badge>
                <Button size="sm" variant="secondary" onClick={handleCopyDiagnostics} disabled={diagnosticFrames.length === 0} className="h-8 gap-1.5 text-[11px]">
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
                <Button size="sm" variant="secondary" onClick={handleDownloadDiagnostics} disabled={diagnosticFrames.length === 0} className="h-8 gap-1.5 text-[11px]">
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
              </div>
            </div>
            <div className="grid gap-2 p-3 text-[10px] md:grid-cols-2 xl:grid-cols-4">
              {diagnosticFrames.slice(-4).reverse().map((frame, index) => (
                <div key={`${frame.capturedAt}-${frame.symbol}-${frame.side}-${index}`} className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-2 font-mono">
                  <div className="flex items-center justify-between font-sans font-bold">
                    <span>{frame.symbol} {frame.side}</span>
                    <span className={frame.aggregateConsistent === false ? "text-rose-600" : "text-emerald-600"}>
                      {frame.aggregateConsistent === undefined ? "no trailer" : frame.aggregateConsistent ? "consistent" : "mismatch"}
                    </span>
                  </div>
                  <div className="mt-1 text-[color:var(--muted-foreground)]">levels {frame.levelCount} · envelope {frame.envelopeField ?? "-"}</div>
                  <div className="text-[color:var(--muted-foreground)]">meta {frame.metadataField3 ?? "-"}/{frame.metadataField4 ?? "-"}/{frame.metadataField8 ?? "-"}</div>
                  <div className="text-[color:var(--muted-foreground)]">source→receipt {frame.sourceToReceiptMs === undefined ? "-" : `${frame.sourceToReceiptMs.toFixed(3)}ms`}</div>
                  <div className="truncate text-[color:var(--muted-foreground)]" title={frame.sourceTimestampRaw}>source {frame.sourceTimestampRaw ?? "-"}</div>
                  <div className="truncate text-[color:var(--muted-foreground)]" title={frame.serverTimestampRaw}>server {frame.serverTimestampRaw ?? "-"}</div>
                  <div className="text-[color:var(--muted-foreground)]">orders {frame.calculatedTotalOrders}/{frame.declaredTotalOrders ?? "-"}</div>
                  <div className="text-[color:var(--muted-foreground)]">shares {frame.calculatedTotalVolume}/{frame.declaredTotalVolume ?? "-"}</div>
                  <div className="truncate text-[color:var(--muted-foreground)]" title={frame.snapshotIdentifierRaw}>id {frame.snapshotIdentifierRaw ?? "-"}</div>
                </div>
              ))}
              {diagnosticFrames.length === 0 ? (
                <div className="col-span-full py-4 text-center text-[color:var(--muted-foreground)]">
                  Start the stream to capture bounded diagnostic frames.
                </div>
              ) : null}
            </div>
            {latestDecodeError ? (
              <div className="border-t border-[color:var(--border)] bg-rose-500/5 px-4 py-2 text-[10px] text-rose-700">
                Latest decode error: {latestDecodeError}
              </div>
            ) : null}
          </Panel>
        ) : null}

        {symbolRows.length === 0 ? (
          <Panel className="m-4 flex min-h-[220px] flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <SearchX className="h-10 w-10 text-[color:var(--muted-foreground)]" />
            <div className="text-lg font-semibold text-[color:var(--foreground)]">
              Belum ada emitent yang dipilih.
            </div>
            <p className="max-w-xl text-sm leading-6 text-[color:var(--muted-foreground)]">
              Pilih satu sampai empat emitent untuk membuka workspace orderbook dan queue.
            </p>
          </Panel>
        ) : (
          <section className="grid gap-5 2xl:grid-cols-4">
            {symbolRows.map(({ symbol, snapshot }) => (
              <div
                key={symbol}
                className="grid gap-4 xl:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] xl:items-stretch 2xl:col-span-2"
              >
                <OrderbookCard symbol={symbol} snapshot={snapshot} />
                <QueueColumn symbol={symbol} snapshot={snapshot} queuePanels={queuePanels} />
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
