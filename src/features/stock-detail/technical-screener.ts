import {
  analyzeTechnicalSnapshot,
  calculateBBSeries,
  calculateDynamicLevels,
  calculateEMASeries,
  calculateMACDSeries,
  calculateRSISeries,
  calculateSMASeries,
  detectSideways,
} from "@/features/stock-detail/technical-analysis";
import type { StockDetailOhlcBar } from "@/features/stock-detail/types";

export type TechnicalScreenerRow = {
  symbol: string;
  stockName: string | null;
  iconUrl: string | null;
  sector: string | null;
  subSector: string | null;
  listingBoard: string | null;
  latestDate: string;
  latestPrice: number;
  previousClose: number | null;
  changePct: number | null;
  volume: number;
  value: number;
  netForeign: number;
  score: number;
  status: "Overpriced" | "Good Entry" | "Neutral" | "Avoid";
  trend: "Bullish" | "Bearish" | "Neutral";
  signals: string[];
  rsi: number | null;
  macdHist: number | null;
  volumeSpike: number | null;
  isLiquid: boolean;
  support: number;
  resistance: number;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  bbPosition: number | null;
  distanceToSupportPct: number | null;
  distanceToResistancePct: number | null;
  setupLabel: string;
  headline: string;
  summary: string;
  flowLabel: string;
};

export type TechnicalScreenerResponse = {
  success: true;
  generatedAt: string;
  coverage: {
    latestDate: string | null;
    totalRows: number;
    bullishCount: number;
    goodEntryCount: number;
    avoidCount: number;
  };
  rows: TechnicalScreenerRow[];
};

export type TechnicalUniverseRecord = {
  symbol: string;
  stockName: string | null;
  iconUrl: string | null;
  sector: string | null;
  subSector: string | null;
  listingBoard: string | null;
  ohlc: StockDetailOhlcBar[];
};

function getFlowLabel(netForeign: number) {
  if (netForeign > 1_000_000_000) {
    return "Foreign accumulation";
  }

  if (netForeign < -1_000_000_000) {
    return "Foreign distribution";
  }

  return "Foreign mixed";
}

function getSetupLabel(params: {
  status: TechnicalScreenerRow["status"];
  trend: TechnicalScreenerRow["trend"];
  rsi: number | null;
  volumeSpike: number | null;
  sidewaysDays: number;
  isLiquid: boolean;
}) {
  const { status, trend, rsi, volumeSpike, sidewaysDays, isLiquid } = params;

  if (!isLiquid || status === "Avoid") {
    return "Illiquid";
  }

  if (status === "Good Entry" && trend === "Bullish" && sidewaysDays >= 5) {
    return "Bullish Base";
  }

  if (status === "Good Entry" && rsi !== null && rsi < 35) {
    return "Dip Buy";
  }

  if (trend === "Bullish" && volumeSpike !== null && volumeSpike >= 1.8) {
    return "Momentum";
  }

  if (status === "Overpriced") {
    return "Extended";
  }

  if (trend === "Bearish") {
    return "Weak Trend";
  }

  return "Neutral";
}

function buildHeadline(params: {
  setupLabel: string;
  status: TechnicalScreenerRow["status"];
  trend: TechnicalScreenerRow["trend"];
  rsi: number | null;
  volumeSpike: number | null;
}) {
  const { setupLabel, status, trend, rsi, volumeSpike } = params;

  if (setupLabel === "Bullish Base") {
    return "Base building di atas trend bullish";
  }

  if (setupLabel === "Dip Buy") {
    return "Pullback sehat mendekati area entry";
  }

  if (setupLabel === "Momentum") {
    return "Momentum continuation mulai hidup";
  }

  if (status === "Overpriced" && trend === "Bullish") {
    return "Trend masih naik, tapi extension sudah tinggi";
  }

  if (status === "Overpriced") {
    return "Harga sedang panas dan risk-reward menipis";
  }

  if (setupLabel === "Weak Trend") {
    return "Trend masih lemah dan belum memberi edge jelas";
  }

  if (rsi !== null && rsi > 70) {
    return "Momentum tinggi, rawan kelelahan jangka pendek";
  }

  if (volumeSpike !== null && volumeSpike >= 2.5) {
    return "Perhatian pasar naik lewat lonjakan volume";
  }

  return "Setup teknikal masih campuran dan perlu konfirmasi";
}

function buildSummary(params: {
  support: number;
  resistance: number;
  distanceToSupportPct: number | null;
  distanceToResistancePct: number | null;
  flowLabel: string;
}) {
  const { distanceToSupportPct, distanceToResistancePct, flowLabel } = params;
  const supportText =
    distanceToSupportPct === null
      ? "jarak support belum terbaca"
      : `${distanceToSupportPct.toFixed(1)}% ke support`;
  const resistanceText =
    distanceToResistancePct === null
      ? "jarak resistance belum terbaca"
      : `${distanceToResistancePct.toFixed(1)}% ke resistance`;

  return `${supportText} • ${resistanceText} • ${flowLabel}`;
}

export function buildTechnicalScreenerRow(record: TechnicalUniverseRecord): TechnicalScreenerRow | null {
  if (record.ohlc.length < 30) {
    return null;
  }

  const snapshot = analyzeTechnicalSnapshot(record.ohlc);
  if (!snapshot) {
    return null;
  }

  const latest = record.ohlc.at(-1);
  if (!latest) {
    return null;
  }

  const previous = record.ohlc.length >= 2 ? record.ohlc[record.ohlc.length - 2] : null;
  const closes = record.ohlc.map((item) => item.close);
  const bb = calculateBBSeries(closes);
  const ema20 = calculateEMASeries(closes, 20);
  const ema50 = calculateEMASeries(closes, 50);
  const ema200 = calculateEMASeries(closes, 200);
  const macd = calculateMACDSeries(closes);
  const rsi = calculateRSISeries(closes);
  const volumes = record.ohlc.map((item) => item.volume);
  const volumeMa = calculateSMASeries(volumes, 20);
  const latestIndex = closes.length - 1;
  const latestBbUpper = bb.upper[latestIndex];
  const latestBbLower = bb.lower[latestIndex];
  const latestRsi = rsi[latestIndex];
  const latestMacdHist = macd.hist[latestIndex];
  const latestVolumeMa = volumeMa[latestIndex];
  const sideways = detectSideways(closes.slice().reverse());
  const { support, resistance } = calculateDynamicLevels(record.ohlc);

  const bbPosition =
    latestBbUpper !== null && latestBbLower !== null && latestBbUpper !== latestBbLower
      ? (latest.close - latestBbLower) / (latestBbUpper - latestBbLower)
      : null;
  const distanceToSupportPct =
    support > 0 ? ((latest.close - support) / support) * 100 : null;
  const distanceToResistancePct =
    latest.close > 0 ? ((resistance - latest.close) / latest.close) * 100 : null;
  const setupLabel = getSetupLabel({
    status: snapshot.status,
    trend: snapshot.trend,
    rsi: latestRsi,
    volumeSpike: snapshot.volumeSpike ?? (latestVolumeMa && latestVolumeMa > 0 ? latest.volume / latestVolumeMa : null),
    sidewaysDays: sideways.days,
    isLiquid: snapshot.isLiquid,
  });
  const flowLabel = getFlowLabel(snapshot.netForeign);

  return {
    symbol: record.symbol,
    stockName: record.stockName,
    iconUrl: record.iconUrl,
    sector: record.sector,
    subSector: record.subSector,
    listingBoard: record.listingBoard,
    latestDate: latest.date,
    latestPrice: latest.close,
    previousClose: previous?.close ?? null,
    changePct:
      previous && previous.close > 0
        ? ((latest.close - previous.close) / previous.close) * 100
        : null,
    volume: latest.volume,
    value: latest.value,
    netForeign: latest.netForeign,
    score: snapshot.score,
    status: snapshot.status,
    trend: snapshot.trend,
    signals: snapshot.signals,
    rsi: latestRsi,
    macdHist: latestMacdHist,
    volumeSpike:
      snapshot.volumeSpike ??
      (latestVolumeMa && latestVolumeMa > 0 ? latest.volume / latestVolumeMa : null),
    isLiquid: snapshot.isLiquid,
    support,
    resistance,
    ema20: ema20[latestIndex],
    ema50: ema50[latestIndex],
    ema200: ema200[latestIndex],
    bbPosition,
    distanceToSupportPct,
    distanceToResistancePct,
    setupLabel,
    headline: buildHeadline({
      setupLabel,
      status: snapshot.status,
      trend: snapshot.trend,
      rsi: latestRsi,
      volumeSpike: snapshot.volumeSpike,
    }),
    summary: buildSummary({
      support,
      resistance,
      distanceToSupportPct,
      distanceToResistancePct,
      flowLabel,
    }),
    flowLabel,
  };
}
