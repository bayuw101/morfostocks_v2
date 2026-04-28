import type { StockDetailFundamentalScores } from "@/features/stock-detail/types";

export type FundamentalLens =
  | "overall"
  | "value"
  | "quality"
  | "growth"
  | "solvency"
  | "efficiency";

export type FundamentalStyle =
  | "compounder"
  | "deep-value"
  | "growth"
  | "turnaround"
  | "balanced";

export type FundamentalGrade = "elite" | "solid" | "watch" | "fragile";

export type FundamentalCoverage = {
  latestSnapshotDate: string | null;
  oldestSnapshotDate: string | null;
  latestPriceDate: string | null;
  totalRows: number;
};

export type FundamentalScreenerRow = {
  symbol: string;
  stockName: string | null;
  iconUrl: string | null;
  sector: string | null;
  subSector: string | null;
  listingBoard: string | null;
  snapshotDate: string | null;
  latestPriceDate: string | null;
  latestPrice: number | null;
  marketCapLabel: string | null;
  marketCapValue: number | null;
  enterpriseValueLabel: string | null;
  freeFloatLabel: string | null;
  currentShareOutstandingLabel: string | null;
  overallScore: number;
  valueScore: number;
  qualityScore: number;
  growthScore: number;
  profitabilityScore: number;
  valuationScore: number;
  solvencyScore: number;
  efficiencyScore: number;
  dataCompleteness: number;
  style: FundamentalStyle;
  grade: FundamentalGrade;
  headline: string;
  summary: string;
  strengths: string[];
  risks: string[];
  per: number | null;
  pbv: number | null;
  roe: number | null;
  npm: number | null;
  der: number | null;
  currentRatio: number | null;
  revenueGrowth: number | null;
  netIncomeGrowth: number | null;
  priceReturn3m: number | null;
  totalEquity: number | null;
  eps: number | null;
  bvps: number | null;
  grahamNumber: number | null;
  marginOfSafetyPct: number | null;
  assetTurnover: number | null;
  inventoryTurnover: number | null;
  scoreCards: StockDetailFundamentalScores;
};

export type FundamentalScreenerResponse = {
  success: true;
  generatedAt: string;
  coverage: FundamentalCoverage;
  rows: FundamentalScreenerRow[];
};
