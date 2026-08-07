"use client";

import * as React from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Panel } from "@/components/ui/panel";
import { MiniTabs, MiniTabsList, MiniTabsTrigger } from "@/components/ui/mini-tabs";
import {
  formatCompactNumber,
  formatPrice,
  formatShortDateLabel,
  formatSignedPercentage,
} from "@/features/stock-detail/formatters";
import {
  calculateBBSeries,
  calculateDynamicLevels,
  calculateEMASeries,
  calculateMACDSeries,
  calculateRebasedCumulativeSeries,
  calculateRSISeries,
  calculateSmartSupport,
} from "@/features/stock-detail/technical-analysis";
import type { StockDetailBrokerHistoryDay, StockDetailOhlcBar } from "@/features/stock-detail/types";
import { cn } from "@/lib/cn";

type StockTechnicalChartProps = {
  data: StockDetailOhlcBar[];
  brokers: StockDetailBrokerHistoryDay[];
  selectedBroker: string | null;
  showForeignOverlay: boolean;
  onForeignOverlayChange: (next: boolean) => void;
};

type ChartDataPoint = StockDetailOhlcBar & {
  candle_wick: [number, number];
  candle_body: [number, number];
  day_change_percentage: number | null;
  is_flat_candle: boolean;
  ema20: number | null;
  ema200: number | null;
  bb_upper: number | null;
  bb_lower: number | null;
  bb_middle: number | null;
  rsi: number | null;
  macd: number | null;
  macd_signal: number | null;
  macd_hist: number | null;
  vol_ma: number | null;
  overlay_value: number | null;
  broker_accum: number | null;
  broker_support: number | null;
};

const CHART_MARGIN_TOP = 10;
const CHART_MARGIN_BOTTOM = 0;
const FLAT_CANDLE_FILL = "#94a3b8";
const BULLISH_CANDLE_FILL = "#22c55e";
const BEARISH_CANDLE_FILL = "#ef4444";

function getPriceTickSize(price: number) {
  if (price < 200) {
    return 1;
  }
  if (price < 500) {
    return 2;
  }
  if (price < 2000) {
    return 5;
  }
  if (price < 5000) {
    return 10;
  }
  return 25;
}

const CustomRefLabel = (props: {
  viewBox?: { x?: number; y?: number; width?: number };
  color?: string;
  text?: string;
}) => {
  const { viewBox, color, text } = props;
  const x = viewBox?.x ?? 0;
  const y = viewBox?.y ?? 0;
  const width = viewBox?.width ?? 0;
  return (
    <text
      x={x + width + 4}
      y={y}
      fill={color}
      fontSize={10}
      fontFamily="monospace"
      fontWeight="bold"
      dominantBaseline="central"
      style={{ textShadow: "0 1px 10px rgba(15, 23, 42, 0.95), 0 0 2px rgba(15, 23, 42, 0.85)" }}
    >
      {text}
    </text>
  );
};

function isFlatCandle(open: number, close: number) {
  return Math.abs(open - close) < Number.EPSILON;
}

function getCandleFill(candle: Pick<ChartDataPoint, "open" | "close" | "is_flat_candle">) {
  if (candle.is_flat_candle) {
    return FLAT_CANDLE_FILL;
  }

  return candle.close > candle.open ? BULLISH_CANDLE_FILL : BEARISH_CANDLE_FILL;
}

function CandleBodyShape(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: ChartDataPoint;
}) {
  const { x = 0, y = 0, width = 0, height = 0, fill, payload } = props;

  if (!payload) {
    return null;
  }

  if (payload.is_flat_candle) {
    const dashHeight = 2;
    const dashWidth = Math.max(width - 2, 6);
    const dashX = x + (width - dashWidth) / 2;
    const dashY = y + height / 2 - dashHeight / 2;

    return <rect x={dashX} y={dashY} width={dashWidth} height={dashHeight} rx={1} fill={FLAT_CANDLE_FILL} />;
  }

  return <rect x={x} y={y} width={width} height={height} rx={1} fill={fill} />;
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartDataPoint }>;
  label?: string;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  const candle = payload[0]?.payload;
  if (!candle) {
    return null;
  }

  const dayChangeValue = candle.day_change_percentage;
  const hasDayChange =
    dayChangeValue !== null &&
    dayChangeValue !== undefined &&
    !Number.isNaN(dayChangeValue);
  const showNeutralDayChange = hasDayChange && Math.abs(dayChangeValue) < Number.EPSILON;
  const dayChangeLabel = !hasDayChange || showNeutralDayChange
    ? "-"
    : formatSignedPercentage(dayChangeValue, 2);

  return (
    <div className="min-w-[168px] rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3 shadow-[0_18px_40px_rgba(12,23,41,0.18)]">
      <p className="border-b border-[color:var(--border)] pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
        {formatShortDateLabel(label)}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <span className="text-[color:var(--muted-foreground)]">Open</span>
        <span className="text-right font-mono">{formatPrice(candle.open)}</span>
        <span className="text-[color:var(--muted-foreground)]">High</span>
        <span className="text-right font-mono">{formatPrice(candle.high)}</span>
        <span className="text-[color:var(--muted-foreground)]">Low</span>
        <span className="text-right font-mono">{formatPrice(candle.low)}</span>
        <span className="text-[color:var(--muted-foreground)]">Close</span>
        <span className="text-right font-mono">{formatPrice(candle.close)}</span>
        <span className="text-[color:var(--muted-foreground)]">Day %</span>
        <span
          className={cn(
            "text-right font-mono font-semibold",
            hasDayChange && !showNeutralDayChange
              ? dayChangeValue >= 0
                ? "text-emerald-600"
                : "text-rose-600"
              : "",
          )}
        >
          {dayChangeLabel}
        </span>
        <span className="text-[color:var(--muted-foreground)]">Volume</span>
        <span className="text-right font-mono">{formatCompactNumber(candle.volume)}</span>
        <span className="text-[color:var(--muted-foreground)]">Foreign</span>
        <span
          className={cn(
            "text-right font-mono font-semibold",
            candle.netForeign >= 0 ? "text-emerald-600" : "text-rose-600",
          )}
        >
          {formatCompactNumber(candle.netForeign)}
        </span>
        {candle.broker_accum !== null ? (
          <>
            <span className="text-[color:var(--muted-foreground)]">Accum Lot</span>
            <span className="text-right font-mono text-amber-500">
              {formatCompactNumber(candle.broker_accum)}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function StockTechnicalChart({
  data,
  brokers,
  selectedBroker,
  showForeignOverlay,
  onForeignOverlayChange,
}: StockTechnicalChartProps) {
  const priceChartPaneRef = React.useRef<HTMLDivElement | null>(null);
  const hoverLineRef = React.useRef<HTMLDivElement | null>(null);
  const hoverPriceLabelRef = React.useRef<HTMLDivElement | null>(null);
  const [timeframe, setTimeframe] = React.useState("150");
  const [showRsi, setShowRsi] = React.useState(false);
  const [showEma, setShowEma] = React.useState(false);
  const visibleWindow = React.useMemo(() => {
    const days = Number.parseInt(timeframe, 10);
    if (!Number.isFinite(days)) {
      return data.length;
    }

    return Math.max(1, days);
  }, [data.length, timeframe]);
  const startIndex = React.useMemo(
    () => Math.max(data.length - visibleWindow, 0),
    [data.length, visibleWindow],
  );

  const filteredData = React.useMemo(() => {
    return data.slice(startIndex);
  }, [data, startIndex]);

  const brokerDataMap = React.useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    for (const day of brokers) {
      map.set(day.date, day.brokerLots);
    }
    return map;
  }, [brokers]);

  const brokerSupportMap = React.useMemo(
    () => calculateSmartSupport(data, brokers, selectedBroker),
    [data, brokers, selectedBroker],
  );

  const brokerCumulativeMap = React.useMemo(() => {
    if (!selectedBroker) {
      return new Map<string, number>();
    }

    const deltas = filteredData.map(
      (candle) => brokerDataMap.get(candle.date)?.[selectedBroker] ?? 0,
    );
    const rebasedSeries = calculateRebasedCumulativeSeries(deltas);
    const cumulativeMap = new Map<string, number>();

    for (const [index, candle] of filteredData.entries()) {
      cumulativeMap.set(candle.date, rebasedSeries[index] ?? 0);
    }

    return cumulativeMap;
  }, [brokerDataMap, filteredData, selectedBroker]);

  const indicatorSeries = React.useMemo(() => {
    const closes = data.map((item) => item.close);
    const volumes = data.map((item) => item.volume);
    const ema20 = calculateEMASeries(closes, 20);
    const ema200 = calculateEMASeries(closes, 200);
    const rsi = calculateRSISeries(closes);
    const macd = calculateMACDSeries(closes);
    const bb = calculateBBSeries(closes);
    const volumeMa = volumes.map((_, index) => {
      if (index < 19) {
        return null;
      }

      const slice = volumes.slice(index - 19, index + 1);
      return slice.reduce((total, value) => total + value, 0) / 20;
    });

    return {
      ema20,
      ema200,
      rsi,
      macd,
      bb,
      volumeMa,
    };
  }, [data]);

  const overlayValueMap = React.useMemo(() => {
    const overlayMap = new Map<string, number>();

    if (showForeignOverlay) {
      const rebasedSeries = calculateRebasedCumulativeSeries(
        filteredData.map((item) => item.netForeign),
      );
      for (const [index, item] of filteredData.entries()) {
        overlayMap.set(item.date, rebasedSeries[index] ?? 0);
      }
      return overlayMap;
    }

    if (!selectedBroker) {
      return overlayMap;
    }

    for (const [date, value] of brokerCumulativeMap.entries()) {
      overlayMap.set(date, value);
    }

    return overlayMap;
  }, [brokerCumulativeMap, filteredData, selectedBroker, showForeignOverlay]);

  const chartData = React.useMemo<ChartDataPoint[]>(() => {
    const { ema20, ema200, rsi, macd, bb, volumeMa } = indicatorSeries;

    return filteredData.map((candle, offset) => {
      const absoluteIndex = startIndex + offset;
      const previousClose =
        absoluteIndex > 0 ? data[absoluteIndex - 1]?.close ?? null : null;
      const bodyMin = Math.min(candle.open, candle.close);
      const rawBodyMax = Math.max(candle.open, candle.close);
      const flatCandle = isFlatCandle(candle.open, candle.close);
      const bodyMax =
        flatCandle ? rawBodyMax : bodyMin === rawBodyMax ? rawBodyMax + Math.max(1, bodyMin * 0.002) : rawBodyMax;
      const dayChangePercentage =
        previousClose !== null && previousClose > 0
          ? ((candle.close - previousClose) / previousClose) * 100
          : null;

      return {
        ...candle,
        candle_wick: [candle.low, candle.high],
        candle_body: [bodyMin, bodyMax],
        day_change_percentage: dayChangePercentage,
        is_flat_candle: flatCandle,
        ema20: ema20[absoluteIndex] ?? null,
        ema200: ema200[absoluteIndex] ?? null,
        bb_upper: bb.upper[absoluteIndex] ?? null,
        bb_lower: bb.lower[absoluteIndex] ?? null,
        bb_middle: bb.middle[absoluteIndex] ?? null,
        rsi: rsi[absoluteIndex] ?? null,
        macd: macd.macd[absoluteIndex] ?? null,
        macd_signal: macd.signal[absoluteIndex] ?? null,
        macd_hist: macd.hist[absoluteIndex] ?? null,
        vol_ma: volumeMa[absoluteIndex] ?? null,
        overlay_value: overlayValueMap.get(candle.date) ?? null,
        broker_accum: selectedBroker ? (brokerCumulativeMap.get(candle.date) ?? 0) : null,
        broker_support: brokerSupportMap[candle.date] ?? null,
      };
    });
  }, [
    brokerCumulativeMap,
    brokerSupportMap,
    data,
    filteredData,
    indicatorSeries,
    overlayValueMap,
    selectedBroker,
    startIndex,
  ]);

  const brokerDomain = React.useMemo(() => {
    const values = chartData
      .map((item) => item.overlay_value)
      .filter((value): value is number => value !== null);

    if (values.length === 0) {
      return null;
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = (max - min || Math.max(Math.abs(max), 1)) * 0.1;
    return [min - padding, max + padding];
  }, [chartData]);

  const { viewMin, viewMax } = React.useMemo(() => {
    if (filteredData.length === 0) {
      return { viewMin: 0, viewMax: 100 };
    }

    const lows = filteredData.map((item) => item.low);
    const highs = filteredData.map((item) => item.high);
    const min = Math.min(...lows);
    const max = Math.max(...highs);
    const padding = (max - min || Math.max(max, 1)) * 0.1;

    return {
      viewMin: min - padding,
      viewMax: max + padding,
    };
  }, [filteredData]);

  const { support, resistance } = React.useMemo(
    () => calculateDynamicLevels(filteredData),
    [filteredData],
  );
  const latestCandle = filteredData.at(-1) ?? null;
  const latestPrice = latestCandle?.close ?? null;
  const latestBrokerSupport = selectedBroker && !showForeignOverlay
    ? chartData.at(-1)?.broker_support ?? null
    : null;
  const latestOverlayValue = chartData.at(-1)?.overlay_value ?? null;
  const chartGridRows = showRsi
    ? "minmax(0,5.5fr) minmax(0,1.2fr) minmax(0,3fr) minmax(0,1.5fr)"
    : "minmax(0,8fr) minmax(0,1.2fr) minmax(0,3.5fr)";

  function hideHoverIndicator() {
    if (hoverLineRef.current) {
      hoverLineRef.current.style.display = "none";
    }
    if (hoverPriceLabelRef.current) {
      hoverPriceLabelRef.current.style.display = "none";
    }
  }

  function handlePriceChartMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!priceChartPaneRef.current || !hoverLineRef.current || !hoverPriceLabelRef.current) {
      return;
    }

    const rect = priceChartPaneRef.current.getBoundingClientRect();
    const rawY = event.clientY - rect.top;
    const clampedY = Math.max(CHART_MARGIN_TOP, Math.min(rect.height - CHART_MARGIN_BOTTOM, rawY));
    const plottingHeight = Math.max(rect.height - CHART_MARGIN_TOP - CHART_MARGIN_BOTTOM, 1);
    const relativeY = clampedY - CHART_MARGIN_TOP;
    const ratio = relativeY / plottingHeight;
    const rawPrice = viewMax - ratio * (viewMax - viewMin);
    const tickSize = getPriceTickSize(rawPrice);
    const snappedPrice = Math.round(rawPrice / tickSize) * tickSize;

    hoverLineRef.current.style.display = "block";
    hoverLineRef.current.style.top = `${clampedY}px`;

    hoverPriceLabelRef.current.style.display = "block";
    hoverPriceLabelRef.current.style.top = `${clampedY}px`;
    hoverPriceLabelRef.current.textContent = formatPrice(snappedPrice);
  }

  if (data.length === 0) {
    return (
      <Panel className="p-6 text-sm text-[color:var(--muted-foreground)]">
        Tidak ada data OHLC untuk symbol ini.
      </Panel>
    );
  }

  return (
    <Panel className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-[color:var(--border)] px-2 py-1.5 md:px-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <MiniTabs value={timeframe} defaultValue="150" onValueChange={setTimeframe}>
              <MiniTabsList className="shrink-0">
                {["20", "40", "60", "100", "150", "200"].map((value) => (
                  <MiniTabsTrigger key={value} value={value} className="min-h-7 px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]">
                    {value}D
                  </MiniTabsTrigger>
                ))}
              </MiniTabsList>
            </MiniTabs>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-pressed={showRsi}
              onClick={() => setShowRsi((current) => !current)}
              className={cn(
                "min-h-7 rounded-lg px-2 text-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                showRsi ? "bg-[color:var(--brand)] text-white" : "border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
              )}
            >
              RSI
            </button>
            <button
              type="button"
              aria-pressed={showEma}
              onClick={() => setShowEma((current) => !current)}
              className={cn(
                "min-h-7 rounded-lg px-2 text-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                showEma ? "bg-[color:var(--brand)] text-white" : "border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
              )}
            >
              EMA
            </button>
            <button
              type="button"
              aria-pressed={showForeignOverlay}
              onClick={() => onForeignOverlayChange(!showForeignOverlay)}
              className={cn(
                "flex min-h-7 items-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                showForeignOverlay ? "bg-emerald-500/10 text-emerald-600 ring-1 ring-inset ring-emerald-500/20" : "border border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]",
              )}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", showForeignOverlay ? "bg-emerald-500" : "bg-[color:var(--border-strong)]")} />
              <span className="hidden sm:inline">Foreign</span>
              <span className="sm:hidden">F</span>
            </button>
          </div>
        </div>
      </div>

      <div
        className="grid h-full min-h-0 gap-0.5 p-1"
        style={{ gridTemplateRows: chartGridRows }}
      >
        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]/35">
          <div className="border-b border-[color:var(--border)] px-3 py-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
              Price
            </p>
          </div>
          <div
            ref={priceChartPaneRef}
            className="relative min-h-0 w-full"
            onMouseMove={handlePriceChartMouseMove}
            onMouseLeave={hideHoverIndicator}
          >
            <div
              ref={hoverLineRef}
              className="pointer-events-none absolute left-0 right-[82px] z-20 hidden border-t border-dashed border-slate-400/45"
            />
            <div
              ref={hoverPriceLabelRef}
              className="pointer-events-none absolute left-[calc(100%-82px)] z-30 hidden -translate-y-1/2 rounded bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-white shadow-md"
            />
            <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
              <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                <XAxis dataKey="date" hide />
                <XAxis xAxisId="wick" dataKey="date" hide />
                <YAxis
                  yAxisId="price"
                  orientation="right"
                  domain={[viewMin, viewMax]}
                  tick={{ fontSize: 10 }}
                  tickFormatter={(value) => formatPrice(Number(value))}
                  width={72}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.2)" }}
                />
                <YAxis
                  yAxisId="broker"
                  orientation="left"
                  hide={!chartData.some((item) => item.overlay_value !== null)}
                  width={0}
                  domain={brokerDomain ?? ["auto", "auto"]}
                />
                <Tooltip content={<ChartTooltip />} />

                {latestPrice !== null ? (
                  <ReferenceLine
                    yAxisId="price"
                    y={latestPrice}
                    stroke="#3b82f6"
                    strokeDasharray="3 3"
                    opacity={0.6}
                    ifOverflow="extendDomain"
                    label={<CustomRefLabel color="#3b82f6" text={formatPrice(latestPrice)} />}
                  />
                ) : null}
                <ReferenceLine
                  yAxisId="price"
                  y={resistance}
                  stroke="#ef4444"
                  strokeDasharray="3 3"
                  opacity={0.6}
                  ifOverflow="extendDomain"
                  label={<CustomRefLabel color="#ef4444" text={formatPrice(resistance)} />}
                />
                <ReferenceLine
                  yAxisId="price"
                  y={support}
                  stroke="#22c55e"
                  strokeDasharray="3 3"
                  opacity={0.6}
                  ifOverflow="extendDomain"
                  label={<CustomRefLabel color="#22c55e" text={formatPrice(support)} />}
                />

                <Area yAxisId="price" type="monotone" dataKey="bb_upper" stroke="none" fill="rgba(136,132,216,0.05)" isAnimationActive={false} />
                <Area yAxisId="price" type="monotone" dataKey="bb_lower" stroke="none" fill="rgba(136,132,216,0.05)" isAnimationActive={false} />
                <Line yAxisId="price" type="monotone" dataKey="bb_upper" stroke="#8884d8" dot={false} strokeOpacity={0.3} isAnimationActive={false} />
                <Line yAxisId="price" type="monotone" dataKey="bb_lower" stroke="#8884d8" dot={false} strokeOpacity={0.3} isAnimationActive={false} />

                {showEma ? (
                  <>
                    <Line yAxisId="price" type="monotone" dataKey="ema20" stroke="#2563eb" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                    <Line yAxisId="price" type="monotone" dataKey="ema200" stroke="#dc2626" dot={false} strokeWidth={1.6} isAnimationActive={false} />
                  </>
                ) : null}

                {selectedBroker && !showForeignOverlay ? (
                  <>
                    <Line
                      yAxisId="price"
                      type="stepAfter"
                      dataKey="broker_support"
                      stroke="#a855f7"
                      strokeDasharray="4 4"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                    {latestBrokerSupport !== null ? (
                      <ReferenceLine
                        yAxisId="price"
                        y={latestBrokerSupport}
                        stroke="none"
                        label={<CustomRefLabel color="#a855f7" text={formatPrice(latestBrokerSupport)} />}
                      />
                    ) : null}
                  </>
                ) : null}

                {chartData.some((item) => item.overlay_value !== null) ? (
                  <>
                    <Line
                      yAxisId="broker"
                      type="monotone"
                      dataKey="overlay_value"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={false}
                      name={showForeignOverlay ? "Foreign Accum" : selectedBroker ?? ""}
                      isAnimationActive={false}
                    />
                    {latestOverlayValue !== null ? (
                      <ReferenceLine
                        yAxisId="broker"
                        y={latestOverlayValue}
                        stroke="none"
                        label={<CustomRefLabel color="#f59e0b" text={formatCompactNumber(latestOverlayValue)} />}
                      />
                    ) : null}
                  </>
                ) : null}

                <Bar yAxisId="price" xAxisId="wick" dataKey="candle_wick" barSize={1.5} fill="transparent" isAnimationActive={false}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`wick-${entry.date}-${index}`}
                      fill={getCandleFill(entry)}
                    />
                  ))}
                </Bar>
                <Bar yAxisId="price" dataKey="candle_body" fill="transparent" shape={<CandleBodyShape />} isAnimationActive={false}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`body-${entry.date}-${index}`}
                      fill={getCandleFill(entry)}
                    />
                  ))}
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]/35">
          <div className="border-b border-[color:var(--border)] px-3 py-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
              Volume
            </p>
          </div>
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <ComposedChart data={chartData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
              <XAxis dataKey="date" hide />
              <YAxis
                orientation="right"
                tick={{ fontSize: 10 }}
                tickFormatter={(value) => formatCompactNumber(Number(value))}
                width={72}
              />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="volume" isAnimationActive={false}>
                {chartData.map((entry, index) => (
                  <Cell
                    key={`volume-${entry.date}-${index}`}
                    fill={entry.close >= entry.open ? "#22c55e" : "#ef4444"}
                  />
                ))}
              </Bar>
              <Line type="monotone" dataKey="vol_ma" stroke="#f59e0b" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]/35">
          <div className="border-b border-[color:var(--border)] px-3 py-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
              Net Foreign Flow
            </p>
          </div>
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <ComposedChart data={chartData} margin={{ top: 6, right: 10, left: 0, bottom: showRsi ? 0 : 12 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
              <XAxis
                dataKey="date"
                hide={showRsi}
                tick={{ fontSize: 10 }}
                tickFormatter={(value) => formatShortDateLabel(value)}
                minTickGap={28}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 10 }}
                tickFormatter={(value) => formatCompactNumber(Number(value))}
                width={72}
              />
              <Tooltip content={<ChartTooltip />} />
              <ReferenceLine y={0} stroke="#94a3b8" />
              <Bar dataKey="netForeign" isAnimationActive={false}>
                {chartData.map((entry, index) => (
                  <Cell
                    key={`foreign-${entry.date}-${index}`}
                    fill={entry.netForeign >= 0 ? "#22c55e" : "#ef4444"}
                  />
                ))}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {showRsi ? (
          <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-subtle)]/35">
            <div className="border-b border-[color:var(--border)] px-3 py-1">
              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[color:var(--muted-foreground)]">
                RSI
              </p>
            </div>
            <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
              <ComposedChart data={chartData} margin={{ top: 6, right: 10, left: 0, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(value) => formatShortDateLabel(value)}
                  minTickGap={28}
                />
                <YAxis orientation="right" domain={[0, 100]} ticks={[30, 50, 70]} width={48} />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
                <ReferenceLine y={30} stroke="#22c55e" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="rsi" stroke="#7c3aed" dot={false} strokeWidth={1.6} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
