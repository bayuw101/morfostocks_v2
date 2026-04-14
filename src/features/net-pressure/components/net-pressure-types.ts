export interface RankingStats {
    symbol: string;
    buyLot: number;
    sellLot: number;
    netLot: number;
    totalLot: number;
    buyPressure: number;
    lastPrice: number;
    buyValue: number;
    sellValue: number;
    netValue: number;
    totalValue: number;
    whaleBuyValue: number;
    whaleSellValue: number;
    retailBuyValue: number;
    retailSellValue: number;
    whaleBuyLot: number;
    whaleSellLot: number;
    retailBuyLot: number;
    retailSellLot: number;
    whaleHakaPct: number;
    whaleHakiPct: number;
    retailHakaPct: number;
    retailHakiPct: number;
    topBuyPrice: number;
    topBuyLots: number;
    topSellPrice: number;
    topSellLots: number;
    currentPriceNetLots: number;
    currentPriceBuyLots: number;
    currentPriceSellLots: number;
    bigPlayerCutoffValue?: number;
    bigPlayerConfidence?: FlowConfidenceKey;
    duration?: string;
}

export interface LiveTrade {
    observedAt: string;
    timeLabel: string;
    symbol: string;
    price: number;
    lot: number;
    side: "BUY" | "SELL";
    timestamp: number;
}

export interface PerfStats {
    ingestMs: number;
    uiMs: number;
    batchSize: number;
    parsedTrades: number;
    bufferDepth: number;
}

export type LinerKey = "ULTRA" | "LIQUID" | "MID" | "THIN" | "ILLIQUID" | "UNCLASSIFIED";

export type LinerApiResponse = {
    symbolToLiner: Record<string, LinerKey>;
};

export type FlowConfidenceKey =
    | "RETAIL"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "EXTREME";

export type PreviousCloseApiResponse = {
    symbolToPrevClose: Record<string, number>;
};

export type FlowCluster = {
    symbol: string;
    side: "BUY" | "SELL";
    firstTimestamp: number;
    lastTimestamp: number;
    lastPrice: number;
    totalValue: number;
    totalLots: number;
};

export type ClassifiedFlowCluster = {
    flowEvent: FlowEvent;
    cutoffValue: number;
    confidence: FlowConfidenceKey;
    isBigPlayer: boolean;
};

export type SessionFlowStats = {
    whaleBuyValue: number;
    whaleSellValue: number;
    retailBuyValue: number;
    retailSellValue: number;
    whaleBuyLot: number;
    whaleSellLot: number;
    retailBuyLot: number;
    retailSellLot: number;
};

export type TopBuyPoint = {
    price: number;
    lots: number;
};

export type TopSellPoint = {
    price: number;
    lots: number;
};

export type FlowEvent = SessionFlowStats & {
    symbol: string;
    timestamp: number;
};

export type FlowWindowData = {
    events: FlowEvent[];
    startIdx: number;
    stats: Record<string, SessionFlowStats>;
};

export type WindowData = {
    trades: LiveTrade[];
    startIdx: number;
    stats: Record<string, RankingStats>;
};

export type NetPressureSignalKey =
    | "MORNING_CONTINUATION"
    | "EARLY_IGNITION"
    | "MULTI_WINDOW_CONTINUATION"
    | "STEALTH_ACCUMULATION"
    | "DISTRIBUTION_WARNING"
    | "ABSORPTION";

export type NetPressureSignalTone = "BULLISH" | "BEARISH";

export type NetPressureSignalConfidence = "LOW" | "MEDIUM" | "HIGH";

export type NetPressureSignalCandidate = {
    symbol: string;
    signalKey: NetPressureSignalKey;
    label: string;
    tone: NetPressureSignalTone;
    score: number;
    confidence: NetPressureSignalConfidence;
    summary: string;
    reasons: string[];
    windows: string[];
    lastPrice: number;
    changePct: number | null;
};

export type NetPressureSignalSnapshot = {
    bySymbol: Record<string, NetPressureSignalCandidate>;
    topSignals: NetPressureSignalCandidate[];
};

export type DailySetupReference = {
    prevDate: string;
    prevOpen: number;
    prevClose: number;
    prev2Date: string;
    prev2Open: number;
    prev2Close: number;
};

export type IntradayTradeSummary = {
    openPrice: number;
    highPrice: number;
    lowPrice: number;
    closePrice: number;
    volumeShares: number;
    totalLots: number;
    firstTradeAt: string;
    lastTradeAt: string;
};

export type NetPressureSetupReferenceApiResponse = {
    generatedAt: string;
    symbolToDailySetup: Record<string, DailySetupReference>;
    symbolToIntraday: Record<string, IntradayTradeSummary>;
};
