import { buildFundamentalSummary } from "@/features/stock-detail/fundamental-summary";
import type { FundamentalCoverage, FundamentalGrade, FundamentalLens, FundamentalScreenerRow, FundamentalStyle } from "@/features/fundamental/types";

export type FundamentalUniverseRecord = {
  symbol: string;
  stockName: string | null;
  iconUrl: string | null;
  sector: string | null;
  subSector: string | null;
  listingBoard: string | null;
  snapshotDate: string | null;
  latestPriceDate: string | null;
  latestPrice: number | null;
  payload: unknown;
};

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function parseHumanNumber(rawValue: string | null | undefined) {
  if (!rawValue) {
    return null;
  }

  let value = normalizeWhitespace(rawValue);
  if (!value || value === "-") {
    return null;
  }

  let isNegative = false;
  if (value.startsWith("(") && value.endsWith(")")) {
    isNegative = true;
    value = value.slice(1, -1);
  }

  let multiplier = 1;
  if (value.endsWith("%")) {
    value = value.slice(0, -1);
  } else if (/\sT$/i.test(value)) {
    value = value.replace(/\sT$/i, "");
    multiplier = 1e12;
  } else if (/\sB$/i.test(value)) {
    value = value.replace(/\sB$/i, "");
    multiplier = 1e9;
  } else if (/\sM$/i.test(value)) {
    value = value.replace(/\sM$/i, "");
    multiplier = 1e6;
  }

  value = value.replaceAll(",", "");
  const parsed = Number.parseFloat(value);
  if (Number.isNaN(parsed)) {
    return null;
  }

  return (isNegative ? -parsed : parsed) * multiplier;
}

function roundScore(value: number) {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function lowerFirst(value: string) {
  if (!value) {
    return value;
  }

  return `${value.slice(0, 1).toLowerCase()}${value.slice(1)}`;
}

function deriveGrade(score: number): FundamentalGrade {
  if (score >= 78) {
    return "elite";
  }

  if (score >= 64) {
    return "solid";
  }

  if (score >= 50) {
    return "watch";
  }

  return "fragile";
}

function deriveStyle(params: {
  valueScore: number;
  qualityScore: number;
  growthScore: number;
}) {
  const { valueScore, qualityScore, growthScore } = params;

  if (growthScore >= 75 && qualityScore >= 70) {
    return "compounder" satisfies FundamentalStyle;
  }

  if (valueScore >= 74 && qualityScore >= 62) {
    return "deep-value" satisfies FundamentalStyle;
  }

  if (growthScore >= 78) {
    return "growth" satisfies FundamentalStyle;
  }

  if (valueScore >= 68 && qualityScore < 55) {
    return "turnaround" satisfies FundamentalStyle;
  }

  return "balanced" satisfies FundamentalStyle;
}

function buildStrengths(row: {
  marginOfSafetyPct: number | null;
  per: number | null;
  pbv: number | null;
  roe: number | null;
  npm: number | null;
  revenueGrowth: number | null;
  netIncomeGrowth: number | null;
  der: number | null;
  currentRatio: number | null;
  assetTurnover: number | null;
  inventoryTurnover: number | null;
  qualityScore: number;
}) {
  const strengths: string[] = [];

  if (row.marginOfSafetyPct !== null && row.marginOfSafetyPct >= 25) {
    strengths.push("Diskon ke Graham masih lebar");
  }

  if (row.per !== null && row.per > 0 && row.per <= 10) {
    strengths.push("PER relatif rendah");
  }

  if (row.pbv !== null && row.pbv > 0 && row.pbv <= 1.5) {
    strengths.push("PBV masih cukup jinak");
  }

  if (row.roe !== null && row.roe >= 15) {
    strengths.push("ROE sudah sehat");
  }

  if (row.npm !== null && row.npm >= 10) {
    strengths.push("Margin bersih kuat");
  }

  if (row.revenueGrowth !== null && row.revenueGrowth >= 10) {
    strengths.push("Revenue tumbuh double digit");
  }

  if (row.netIncomeGrowth !== null && row.netIncomeGrowth >= 10) {
    strengths.push("Laba masih bertumbuh");
  }

  if (row.der !== null && row.der >= 0 && row.der <= 0.8) {
    strengths.push("Leverage masih terjaga");
  }

  if (row.currentRatio !== null && row.currentRatio >= 1.5) {
    strengths.push("Likuiditas operasional aman");
  }

  if (row.assetTurnover !== null && row.assetTurnover >= 0.8) {
    strengths.push("Aset dipakai cukup efisien");
  }

  if (row.inventoryTurnover !== null && row.inventoryTurnover >= 5) {
    strengths.push("Persediaan berputar cepat");
  }

  if (strengths.length === 0 && row.qualityScore >= 65) {
    strengths.push("Kualitas operasional relatif stabil");
  }

  return Array.from(new Set(strengths)).slice(0, 3);
}

function buildRisks(row: {
  marginOfSafetyPct: number | null;
  per: number | null;
  pbv: number | null;
  roe: number | null;
  npm: number | null;
  revenueGrowth: number | null;
  netIncomeGrowth: number | null;
  der: number | null;
  currentRatio: number | null;
  qualityScore: number;
}) {
  const risks: string[] = [];

  if (row.marginOfSafetyPct !== null && row.marginOfSafetyPct < 0) {
    risks.push("Harga di atas Graham");
  }

  if (row.per !== null && row.per <= 0) {
    risks.push("Earnings belum stabil");
  }

  if (row.pbv !== null && row.pbv >= 4) {
    risks.push("PBV sudah premium");
  }

  if (row.roe !== null && row.roe < 8) {
    risks.push("ROE masih tipis");
  }

  if (row.npm !== null && row.npm < 5) {
    risks.push("Margin bersih belum kuat");
  }

  if (row.revenueGrowth !== null && row.revenueGrowth < 0) {
    risks.push("Revenue sedang kontraksi");
  }

  if (row.netIncomeGrowth !== null && row.netIncomeGrowth < 0) {
    risks.push("Laba sedang menurun");
  }

  if (row.der !== null && row.der > 1.5) {
    risks.push("Leverage cukup tinggi");
  }

  if (row.currentRatio !== null && row.currentRatio < 1) {
    risks.push("Likuiditas cukup sempit");
  }

  if (risks.length === 0 && row.qualityScore < 50) {
    risks.push("Kualitas fundamental belum merata");
  }

  return Array.from(new Set(risks)).slice(0, 3);
}

function buildHeadline(params: {
  style: FundamentalStyle;
  overallScore: number;
  valueScore: number;
  qualityScore: number;
  growthScore: number;
}) {
  const { style, overallScore, valueScore, qualityScore, growthScore } = params;

  if (style === "compounder") {
    return valueScore >= 60
      ? "Compounder sehat, valuasi masih masuk akal"
      : "Compounder sehat dengan mesin growth yang hidup";
  }

  if (style === "deep-value") {
    return qualityScore >= 70
      ? "Diskon menarik dengan kualitas yang masih terjaga"
      : "Murah di layar, tapi tetap perlu disiplin kualitas";
  }

  if (style === "growth") {
    return "Pertumbuhan kuat, tapi valuasi perlu dijaga";
  }

  if (style === "turnaround") {
    return "Valuasi terlihat menarik, kualitas masih perlu dibuktikan";
  }

  if (overallScore >= 72) {
    return "Profil fundamental cukup seimbang untuk dipantau";
  }

  if (growthScore >= 70) {
    return "Growth mulai menarik, tapi kualitas belum penuh";
  }

  if (overallScore < 50) {
    return "Fundamental masih rapuh dan butuh konteks tambahan";
  }

  return "Campuran value, growth, dan quality masih belum bersih";
}

function buildSummaryLine(strengths: string[], risks: string[]) {
  const primaryStrength = strengths[0] ?? "Belum ada edge yang sangat menonjol";
  const primaryRisk = risks[0] ?? "risk flag utama belum dominan";
  return `${primaryStrength}; awasi ${lowerFirst(primaryRisk)}.`;
}

export function getLensScore(row: FundamentalScreenerRow, lens: FundamentalLens) {
  if (lens === "value") {
    return row.valueScore;
  }

  if (lens === "quality") {
    return row.qualityScore;
  }

  if (lens === "growth") {
    return row.growthScore;
  }

  if (lens === "solvency") {
    return row.solvencyScore;
  }

  if (lens === "efficiency") {
    return row.efficiencyScore;
  }

  return row.overallScore;
}

export function buildFundamentalRow(record: FundamentalUniverseRecord): FundamentalScreenerRow | null {
  const summary = buildFundamentalSummary(record.payload, record.latestPrice);
  if (!summary?.scores) {
    return null;
  }

  const profitabilityScore = summary.scores.profitability.score;
  const valuationScore = summary.scores.valuation.score;
  const undervaluedScore = summary.scores.undervalued.score;
  const growthScore = summary.scores.growth.score;
  const solvencyScore = summary.scores.solvency.score;
  const efficiencyScore = summary.scores.efficiency.score;
  const valueScore = roundScore((valuationScore + undervaluedScore) / 2);
  const qualityScore = roundScore((profitabilityScore + solvencyScore + efficiencyScore) / 3);

  const completenessMetrics = [
    summary.per,
    summary.pbv,
    summary.roe,
    summary.npm,
    summary.der,
    summary.currentRatio,
    summary.revenueGrowth,
    summary.netIncomeGrowth,
    summary.eps,
    summary.bvps,
    summary.assetTurnover,
    summary.inventoryTurnover,
  ];
  const availableMetrics = completenessMetrics.filter((value) => value !== null).length;
  const dataCompleteness = roundScore((availableMetrics / completenessMetrics.length) * 100);

  const weightedScore =
    undervaluedScore * 0.18 +
    growthScore * 0.18 +
    profitabilityScore * 0.22 +
    valuationScore * 0.16 +
    solvencyScore * 0.16 +
    efficiencyScore * 0.1;
  const completenessMultiplier = 0.82 + (dataCompleteness / 100) * 0.18;
  const overallScore = roundScore(weightedScore * completenessMultiplier);

  const marginOfSafetyPct =
    summary.grahamNumber !== null &&
    summary.grahamNumber > 0 &&
    record.latestPrice !== null &&
    record.latestPrice > 0
      ? ((summary.grahamNumber - record.latestPrice) / summary.grahamNumber) * 100
      : null;

  const style = deriveStyle({
    valueScore,
    qualityScore,
    growthScore,
  });
  const grade = deriveGrade(overallScore);

  const strengths = buildStrengths({
    marginOfSafetyPct,
    per: summary.per,
    pbv: summary.pbv,
    roe: summary.roe,
    npm: summary.npm,
    revenueGrowth: summary.revenueGrowth,
    netIncomeGrowth: summary.netIncomeGrowth,
    der: summary.der,
    currentRatio: summary.currentRatio,
    assetTurnover: summary.assetTurnover,
    inventoryTurnover: summary.inventoryTurnover,
    qualityScore,
  });
  const risks = buildRisks({
    marginOfSafetyPct,
    per: summary.per,
    pbv: summary.pbv,
    roe: summary.roe,
    npm: summary.npm,
    revenueGrowth: summary.revenueGrowth,
    netIncomeGrowth: summary.netIncomeGrowth,
    der: summary.der,
    currentRatio: summary.currentRatio,
    qualityScore,
  });

  return {
    symbol: record.symbol,
    stockName: record.stockName,
    iconUrl: record.iconUrl,
    sector: record.sector,
    subSector: record.subSector,
    listingBoard: record.listingBoard,
    snapshotDate: record.snapshotDate,
    latestPriceDate: record.latestPriceDate,
    latestPrice: record.latestPrice,
    marketCapLabel: summary.marketCap,
    marketCapValue:
      parseHumanNumber(summary.marketCap) ??
      (summary.totalEquity !== null && summary.pbv !== null && summary.pbv > 0
        ? summary.totalEquity * summary.pbv
        : null),
    enterpriseValueLabel: summary.enterpriseValue,
    freeFloatLabel: summary.freeFloat,
    currentShareOutstandingLabel: summary.currentShareOutstanding,
    overallScore,
    valueScore,
    qualityScore,
    growthScore,
    profitabilityScore,
    valuationScore,
    solvencyScore,
    efficiencyScore,
    dataCompleteness,
    style,
    grade,
    headline: buildHeadline({
      style,
      overallScore,
      valueScore,
      qualityScore,
      growthScore,
    }),
    summary: buildSummaryLine(strengths, risks),
    strengths,
    risks,
    per: summary.per,
    pbv: summary.pbv,
    roe: summary.roe,
    npm: summary.npm,
    der: summary.der,
    currentRatio: summary.currentRatio,
    revenueGrowth: summary.revenueGrowth,
    netIncomeGrowth: summary.netIncomeGrowth,
    priceReturn3m: summary.priceReturn3m,
    totalEquity: summary.totalEquity,
    eps: summary.eps,
    bvps: summary.bvps,
    grahamNumber: summary.grahamNumber,
    marginOfSafetyPct,
    assetTurnover: summary.assetTurnover,
    inventoryTurnover: summary.inventoryTurnover,
    scoreCards: summary.scores,
  };
}

export function buildCoverage(rows: Array<{ snapshotDate: string | null; latestPriceDate: string | null }>): FundamentalCoverage {
  const snapshotDates = rows
    .map((row) => row.snapshotDate)
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => left.localeCompare(right));
  const priceDates = rows
    .map((row) => row.latestPriceDate)
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => left.localeCompare(right));

  return {
    latestSnapshotDate: snapshotDates.at(-1) ?? null,
    oldestSnapshotDate: snapshotDates.at(0) ?? null,
    latestPriceDate: priceDates.at(-1) ?? null,
    totalRows: rows.length,
  };
}
