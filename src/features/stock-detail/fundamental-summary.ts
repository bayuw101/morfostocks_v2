import type {
  StockDetailFundamentalScoreCard,
  StockDetailFundamentalScores,
  StockDetailFundamentalSummary,
} from "@/features/stock-detail/types";

type KeyStatItem = {
  name: string;
  value: string;
};

type FundamentalPayloadData = {
  stats?: Record<string, string>;
  closure_fin_items_results?: Array<{
    keystats_name?: string;
    fin_name_results?: Array<{
      fitem?: {
        name?: string;
        value?: string;
      };
    }>;
  }>;
};

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function parseJsonObject(input: unknown) {
  if (!input) {
    return null;
  }

  if (typeof input === "string") {
    try {
      return JSON.parse(input) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  if (typeof input === "object") {
    return input as Record<string, unknown>;
  }

  return null;
}

function parseValue(rawValue: string | null | undefined): number | null {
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

function getColor(score: number): "green" | "yellow" | "red" {
  if (score >= 70) {
    return "green";
  }

  if (score >= 40) {
    return "yellow";
  }

  return "red";
}

function formatMetricValue(value: number | null, fractionDigits = 1) {
  if (value === null || Number.isNaN(value)) {
    return "-";
  }

  return value.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: fractionDigits,
  });
}

function createScoreCard(params: {
  label: string;
  score: number;
  metrics: Array<{ label: string; value: string }>;
}): StockDetailFundamentalScoreCard {
  return {
    label: params.label,
    score: params.score,
    color: getColor(params.score),
    metrics: params.metrics,
  };
}

function flattenKeyStats(data: FundamentalPayloadData | null): KeyStatItem[] {
  const groups = data?.closure_fin_items_results ?? [];
  const items: KeyStatItem[] = [];

  for (const group of groups) {
    for (const entry of group.fin_name_results ?? []) {
      const name = normalizeWhitespace(entry.fitem?.name ?? "");
      const value = normalizeWhitespace(entry.fitem?.value ?? "");

      if (!name) {
        continue;
      }

      items.push({ name, value });
    }
  }

  return items;
}

function extractMetricValue(
  items: KeyStatItem[],
  preferredNames: string[],
) {
  for (const preferredName of preferredNames) {
    const match = items.find(
      (item) => item.name.toLowerCase() === preferredName.toLowerCase(),
    );

    if (match) {
      return parseValue(match.value);
    }
  }

  return null;
}

function buildFundamentalScores(params: {
  per: number | null;
  pbv: number | null;
  roe: number | null;
  npm: number | null;
  der: number | null;
  currentRatio: number | null;
  revenueGrowth: number | null;
  netIncomeGrowth: number | null;
  eps: number | null;
  bvps: number | null;
  grahamNumber: number | null;
  latestPrice: number | null;
  assetTurnover: number | null;
  inventoryTurnover: number | null;
}): StockDetailFundamentalScores {
  const price = params.latestPrice ?? 0;
  const grahamNumber = params.grahamNumber ?? 0;

  let undervaluedScore = 0;
  if (grahamNumber > 0 && price > 0) {
    const upside = (grahamNumber - price) / price;
    if (upside > 0.5) {
      undervaluedScore = 100;
    } else if (upside > 0.2) {
      undervaluedScore = 80;
    } else if (upside > 0) {
      undervaluedScore = 60;
    } else if (upside > -0.2) {
      undervaluedScore = 40;
    } else {
      undervaluedScore = 20;
    }
  }

  const revenueGrowth = params.revenueGrowth ?? 0;
  const netIncomeGrowth = params.netIncomeGrowth ?? 0;
  const growthRevenueScore =
    revenueGrowth > 20 ? 100 : revenueGrowth > 10 ? 80 : revenueGrowth > 0 ? 60 : revenueGrowth > -10 ? 40 : 20;
  const growthNetIncomeScore =
    netIncomeGrowth > 20
      ? 100
      : netIncomeGrowth > 10
        ? 80
        : netIncomeGrowth > 0
          ? 60
          : netIncomeGrowth > -10
            ? 40
            : 20;
  const growthScore = (growthRevenueScore + growthNetIncomeScore) / 2;

  const roe = params.roe ?? 0;
  const npm = params.npm ?? 0;
  const roeScore = roe > 20 ? 100 : roe > 15 ? 85 : roe > 8 ? 65 : roe > 0 ? 50 : 20;
  const npmScore = npm > 15 ? 100 : npm > 10 ? 80 : npm > 5 ? 60 : npm > 0 ? 50 : 20;
  const profitabilityScore = (roeScore + npmScore) / 2;

  const per = params.per ?? 0;
  const pbv = params.pbv ?? 0;
  const perScore =
    per > 0 ? (per < 8 ? 100 : per < 15 ? 75 : per < 25 ? 50 : 25) : per < 0 ? 10 : 50;
  const pbvScore = pbv > 0 ? (pbv < 1 ? 100 : pbv < 2 ? 75 : pbv < 4 ? 50 : 25) : 50;
  const valuationScore = (perScore + pbvScore) / 2;

  const der = params.der ?? 0;
  const currentRatio = params.currentRatio ?? 0;
  const derScore = der < 0.5 ? 100 : der < 1 ? 80 : der < 2 ? 55 : 25;
  const currentRatioScore =
    currentRatio > 2 ? 100 : currentRatio > 1.5 ? 80 : currentRatio > 1 ? 60 : currentRatio > 0.75 ? 40 : 20;
  const solvencyScore = (derScore + currentRatioScore) / 2;

  const assetTurnover = params.assetTurnover ?? 0;
  const inventoryTurnover = params.inventoryTurnover ?? 0;
  const assetTurnoverScore =
    assetTurnover > 1.2 ? 100 : assetTurnover > 0.8 ? 80 : assetTurnover > 0.5 ? 60 : assetTurnover > 0 ? 40 : 20;
  const inventoryTurnoverScore =
    inventoryTurnover > 8
      ? 100
      : inventoryTurnover > 5
        ? 80
        : inventoryTurnover > 2
          ? 60
          : inventoryTurnover > 0
            ? 40
            : 20;
  const efficiencyScore = (assetTurnoverScore + inventoryTurnoverScore) / 2;

  return {
    undervalued: createScoreCard({
      label: "Undervalued",
      score: undervaluedScore,
      metrics: [
        { label: "Graham", value: formatMetricValue(grahamNumber, 0) },
        { label: "Price", value: formatMetricValue(price, 0) },
      ],
    }),
    growth: createScoreCard({
      label: "Growth",
      score: growthScore,
      metrics: [
        { label: "Revenue", value: `${formatMetricValue(revenueGrowth)}%` },
        { label: "Net Inc", value: `${formatMetricValue(netIncomeGrowth)}%` },
      ],
    }),
    profitability: createScoreCard({
      label: "Profitability",
      score: profitabilityScore,
      metrics: [
        { label: "ROE", value: `${formatMetricValue(roe)}%` },
        { label: "NPM", value: `${formatMetricValue(npm)}%` },
      ],
    }),
    valuation: createScoreCard({
      label: "Valuation",
      score: valuationScore,
      metrics: [
        { label: "PER", value: formatMetricValue(per) },
        { label: "PBV", value: formatMetricValue(pbv) },
      ],
    }),
    solvency: createScoreCard({
      label: "Solvency",
      score: solvencyScore,
      metrics: [
        { label: "DER", value: formatMetricValue(der) },
        { label: "CR", value: formatMetricValue(currentRatio) },
      ],
    }),
    efficiency: createScoreCard({
      label: "Efficiency",
      score: efficiencyScore,
      metrics: [
        { label: "Asset", value: formatMetricValue(assetTurnover) },
        { label: "Inv", value: formatMetricValue(inventoryTurnover) },
      ],
    }),
  };
}

export function buildFundamentalSummary(
  payload: unknown,
  latestPrice: number | null,
): StockDetailFundamentalSummary | null {
  const payloadObject = parseJsonObject(payload);
  const data = (payloadObject?.data ?? null) as FundamentalPayloadData | null;
  if (!data) {
    return null;
  }

  const keyStats = flattenKeyStats(data);
  const marketCap = data.stats?.market_cap?.trim() || null;
  const enterpriseValue = data.stats?.enterprise_value?.trim() || null;
  const freeFloat = data.stats?.free_float?.trim() || null;
  const currentShareOutstanding = data.stats?.current_share_outstanding?.trim() || null;

  const per =
    extractMetricValue(keyStats, ["Current PE Ratio (TTM)"]) ??
    extractMetricValue(keyStats, ["Current PE Ratio (Annualised)"]);
  const pbv = extractMetricValue(keyStats, ["Current Price to Book Value"]);
  const roe = extractMetricValue(keyStats, ["Return on Equity (TTM)"]);
  const npm = extractMetricValue(keyStats, ["Net Profit Margin (Quarter)"]);
  const der = extractMetricValue(keyStats, ["Debt to Equity Ratio (Quarter)"]);
  const currentRatio = extractMetricValue(keyStats, ["Current Ratio (Quarter)"]);
  const revenueGrowth = extractMetricValue(keyStats, ["Revenue (Quarter YoY Growth)"]);
  const netIncomeGrowth = extractMetricValue(keyStats, ["Net Income (Quarter YoY Growth)"]);
  const priceReturn3m = extractMetricValue(keyStats, ["3 Month Price Returns"]);
  const totalEquity = extractMetricValue(keyStats, ["Total Equity"]);
  const eps = extractMetricValue(keyStats, ["Current EPS (TTM)"]);
  const bvps = extractMetricValue(keyStats, ["Current Book Value Per Share"]);
  const assetTurnover = extractMetricValue(keyStats, ["Asset Turnover (TTM)"]);
  const inventoryTurnover = extractMetricValue(keyStats, ["Inventory Turnover (TTM)"]);
  const grahamNumber =
    eps !== null && eps > 0 && bvps !== null && bvps > 0
      ? Math.sqrt(22.5 * eps * bvps)
      : null;

  return {
    marketCap,
    enterpriseValue,
    freeFloat,
    currentShareOutstanding,
    per,
    pbv,
    roe,
    npm,
    der,
    currentRatio,
    revenueGrowth,
    netIncomeGrowth,
    priceReturn3m,
    totalEquity,
    eps,
    bvps,
    grahamNumber,
    assetTurnover,
    inventoryTurnover,
    scores: buildFundamentalScores({
      per,
      pbv,
      roe,
      npm,
      der,
      currentRatio,
      revenueGrowth,
      netIncomeGrowth,
      eps,
      bvps,
      grahamNumber,
      latestPrice,
      assetTurnover,
      inventoryTurnover,
    }),
  };
}
