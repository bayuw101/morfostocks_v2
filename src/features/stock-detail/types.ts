export type StockDetailOhlcBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
  netForeign: number;
};

export type StockDetailBrokerHistoryDay = {
  date: string;
  brokerValues: Record<string, number>;
  brokerLots: Record<string, number>;
  totalNetValue: number;
  totalNetLot: number;
  totalBuyFrequency: number;
  totalSellFrequency: number;
};

export type StockDetailFundamentalMetric = {
  label: string;
  value: string;
};

export type StockDetailFundamentalScoreCard = {
  score: number;
  label: string;
  color: "green" | "yellow" | "red";
  metrics: StockDetailFundamentalMetric[];
};

export type StockDetailFundamentalScores = {
  undervalued: StockDetailFundamentalScoreCard;
  growth: StockDetailFundamentalScoreCard;
  profitability: StockDetailFundamentalScoreCard;
  valuation: StockDetailFundamentalScoreCard;
  solvency: StockDetailFundamentalScoreCard;
  efficiency: StockDetailFundamentalScoreCard;
};

export type StockDetailFundamentalSummary = {
  marketCap: string | null;
  enterpriseValue: string | null;
  freeFloat: string | null;
  currentShareOutstanding: string | null;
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
  assetTurnover: number | null;
  inventoryTurnover: number | null;
  scores: StockDetailFundamentalScores | null;
};

export type StockDetailTradeFlowSnapshot = {
  date: string;
  totalNetValue: string;
  totalNetLot: string;
  bigplayerNetValue: string;
  bigplayerNetLot: string;
  retailNetValue: string;
  retailNetLot: string;
  bigplayerSharePct: number;
  retailSharePct: number;
  direction: "ACCUM" | "DIST" | "NEUTRAL";
};

export type StockDetailSnapshot = {
  stock: {
    symbol: string;
    name: string | null;
    exchange: string | null;
    sector: string | null;
    subSector: string | null;
    listingBoard: string | null;
    country: string | null;
    status: string | null;
    typeCompany: string | null;
    isTradeable: boolean;
    iconUrl: string | null;
  };
  overview: {
    latestPrice: number | null;
    previousClose: number | null;
    dayChangePercentage: number | null;
    dayOpenChangePercentage: number | null;
    volume: number | null;
    value: number | null;
    netForeign: number | null;
  };
  coverage: {
    latestOhlcDate: string | null;
    latestBrokerflowDate: string | null;
    latestTradeFlowDate: string | null;
    latestFundamentalDate: string | null;
    ohlcDays: number;
    brokerflowDays: number;
    tradeFlowDays: number;
  };
  ohlc: StockDetailOhlcBar[];
  brokerHistory: StockDetailBrokerHistoryDay[];
  foreignBrokerHistory: StockDetailBrokerHistoryDay[];
  fundamental: StockDetailFundamentalSummary | null;
  latestTradeFlow: StockDetailTradeFlowSnapshot | null;
};

export type StockDetailTechnicalSnapshot = {
  score: number;
  status: "Overpriced" | "Good Entry" | "Neutral" | "Avoid";
  trend: "Bullish" | "Bearish" | "Neutral";
  signals: string[];
  rsi: number | null;
  macdHist: number | null;
  volumeSpike: number | null;
  isLiquid: boolean;
  netForeign: number;
};
