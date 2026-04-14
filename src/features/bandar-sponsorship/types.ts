export type BandarSponsorshipLens = "balanced" | "aggressive" | "confirmed";

export type BandarSponsorshipDirection = "ACCUM" | "DIST" | "NEUTRAL";

export type BandarBiasCheckStatus = "PASS" | "WATCH" | "FAIL";

export type BandarShareSplitSource = "reported" | "normalized" | "unavailable";

export type BandarSponsorshipRow = {
  stockSymbol: string;
  stockName: string | null;
  stockIconUrl: string | null;
  tradeDate: string;
  sponsorDirection: BandarSponsorshipDirection;
  sponsorScore: number;
  rankScore: number;
  alignmentScore: number;
  tierQualityScore: number;
  intentScore: number;
  persistenceScore: number;
  breadthScore: number;
  priceAcceptanceScore: number;
  trapRiskScore: number;
  lastPrice: number | null;
  dayChangePercentage: number | null;
  windowChangePercentage: number | null;
  totalNetValue: string;
  bigplayerNetValue: string;
  retailNetValue: string;
  bigplayerSharePct: number;
  retailSharePct: number;
  shareSplitSource: BandarShareSplitSource;
  totalSequences: number;
  sponsorBrokerCount: number;
  recurringSponsorCount: number;
  sponsorConcentrationPct: number;
  topSponsorBrokers: string[];
  topCounterBrokers: string[];
  reasons: string[];
  warnings: string[];
};

export type BandarTimelinePoint = {
  tradeDate: string;
  sponsorDirection: BandarSponsorshipDirection;
  bigplayerNetValue: string;
  retailNetValue: string;
  bigplayerSharePct: number;
  retailSharePct: number;
  shareSplitSource: BandarShareSplitSource;
  dayChangePercentage: number | null;
};

export type BandarTierLadderRow = {
  tier: number;
  aggressiveBuyValue: string;
  aggressiveSellValue: string;
  passiveBuyValue: string;
  passiveSellValue: string;
  netValue: string;
  netDirection: "BUY" | "SELL" | "NEUTRAL";
};

export type BandarLatestFootprintRow = {
  brokerCode: string;
  brokerName: string | null;
  tier: number;
  frequency: number;
  lot: string;
  value: string;
};

export type BandarLatestFootprint = {
  aggressiveBuy: BandarLatestFootprintRow[];
  aggressiveSell: BandarLatestFootprintRow[];
  passiveBuy: BandarLatestFootprintRow[];
  passiveSell: BandarLatestFootprintRow[];
};

export type BandarBrokerCohortRow = {
  brokerCode: string;
  brokerName: string | null;
  supportDays: number;
  counterDays: number;
  activeDays: number;
  currentPresence: boolean;
  latestTier: number | null;
  biasLabel: "SUPPORT" | "COUNTER" | "MIXED";
  supportValue: string;
  counterValue: string;
  aggressiveBuyValue: string;
  aggressiveSellValue: string;
  passiveBuyValue: string;
  passiveSellValue: string;
  latestBuyValue: string;
  latestSellValue: string;
};

export type BandarBiasCheck = {
  label: string;
  status: BandarBiasCheckStatus;
  description: string;
};

export type BandarSymbolDetail = {
  stockSymbol: string;
  narrative: string;
  row: BandarSponsorshipRow;
  timeline: BandarTimelinePoint[];
  tierLadder: BandarTierLadderRow[];
  latestFootprint: BandarLatestFootprint;
  brokerCohorts: BandarBrokerCohortRow[];
  biasChecks: BandarBiasCheck[];
};

export type BandarSponsorshipResponse = {
  success: true;
  lens: BandarSponsorshipLens;
  requestedWindow: {
    from: string | null;
    to: string | null;
  };
  availableDates: string[];
  asOfDate: string | null;
  summary: {
    matchedSymbols: number;
    returnedSymbols: number;
    focusSymbol: string | null;
    accumCount: number;
    distCount: number;
    watchCount: number;
  };
  rows: BandarSponsorshipRow[];
  detail: BandarSymbolDetail | null;
};
