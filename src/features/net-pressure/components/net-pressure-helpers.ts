import type {
    RankingStats,
    LiveTrade,
    LinerKey,
    FlowCluster,
    FlowConfidenceKey,
    ClassifiedFlowCluster,
    SessionFlowStats,
    FlowEvent,
    FlowWindowData,
    WindowData,
    DailySetupReference,
    IntradayTradeSummary,
    NetPressureSignalCandidate,
    NetPressureSignalConfidence,
    NetPressureSignalSnapshot,
} from "./net-pressure-types";

export const FLOW_CUTOFF_BY_LINER: Record<LinerKey, number> = {
    ULTRA: 1_500_000_000,
    LIQUID: 1_000_000_000,
    MID: 750_000_000,
    THIN: 450_000_000,
    ILLIQUID: 200_000_000,
    UNCLASSIFIED: 100_000_000,
};

export const CLUSTER_IDLE_MS = 900;
export const CLUSTER_MAX_MS = 6_000;
export const FLOW_HISTORY_LIMIT = 120;
const MIN_ADAPTIVE_HISTORY_POINTS = 8;

export const EMPTY_SESSION_FLOW: SessionFlowStats = {
    whaleBuyValue: 0,
    whaleSellValue: 0,
    retailBuyValue: 0,
    retailSellValue: 0,
    whaleBuyLot: 0,
    whaleSellLot: 0,
    retailBuyLot: 0,
    retailSellLot: 0,
};

const linerDigitByKey: Record<LinerKey, string> = {
    ULTRA: "1",
    LIQUID: "2",
    MID: "3",
    THIN: "4",
    ILLIQUID: "X",
    UNCLASSIFIED: "?",
};

const linerClassByKey: Record<LinerKey, string> = {
    ULTRA: "text-emerald-600 dark:text-emerald-400 font-black",
    LIQUID: "text-amber-500 dark:text-amber-400 font-black",
    MID: "text-orange-500 dark:text-orange-400 font-black",
    THIN: "text-red-500 dark:text-red-400 font-black",
    ILLIQUID: "text-slate-500 dark:text-slate-400 font-black",
    UNCLASSIFIED: "text-slate-500 font-black",
};

const linerBgGradientByKey: Record<LinerKey, string> = {
    ULTRA: "bg-gradient-to-r from-emerald-500/20 to-transparent",
    LIQUID: "bg-gradient-to-r from-amber-500/20 to-transparent",
    MID: "bg-gradient-to-r from-orange-500/20 to-transparent",
    THIN: "bg-gradient-to-r from-red-500/20 to-transparent",
    ILLIQUID: "bg-gradient-to-r from-slate-500/20 to-transparent",
    UNCLASSIFIED: "bg-gradient-to-r from-slate-500/10 to-transparent",
};

export const normalizeSymbolKey = (symbol: string) =>
    symbol.trim().toUpperCase().replace(/\..*$/, "");

export const formatLot = (val: number) => {
    const absVal = Math.abs(val);
    if (absVal >= 1_000_000) return (val / 1_000_000).toFixed(1) + "M";
    if (absVal >= 1_000) return (val / 1_000).toFixed(1) + "K";
    return Math.floor(val).toLocaleString("id-ID");
};

export const formatValue = (val: number) => {
    const absVal = Math.abs(val);
    if (absVal >= 1e12) return (val / 1e12).toFixed(2) + "T";
    if (absVal >= 1e9) return (val / 1e9).toFixed(2) + "B";
    if (absVal >= 1e6) return (val / 1e6).toFixed(2) + "M";
    if (absVal >= 1e3) return (val / 1e3).toFixed(2) + "K";
    return Math.floor(val).toLocaleString("id-ID");
};

export const formatPrice = (price: number) => {
    if (!price || Number.isNaN(price)) return "-";
    return price.toLocaleString("id-ID");
};

export const formatPct = (pct: number | null) => {
    if (pct === null || Number.isNaN(pct)) return "-";
    return `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;
};

function formatRatioPct(current: number, base: number) {
    if (!(current > 0) || !(base > 0)) {
        return null;
    }

    return ((current - base) / base) * 100;
}

export const resolveLiner = (
    symbol: string,
    linerMap: Record<string, LinerKey>
): LinerKey => {
    return linerMap[normalizeSymbolKey(symbol)] ?? "UNCLASSIFIED";
};

function percentile(values: number[], ratio: number) {
    if (values.length === 0) {
        return 0;
    }

    const sorted = [...values].sort((left, right) => left - right);
    const index = Math.min(
        sorted.length - 1,
        Math.max(0, Math.ceil(sorted.length * ratio) - 1)
    );
    return sorted[index] ?? 0;
}

export function computeHybridClusterCutoff(
    baseCutoff: number,
    historyValues: number[]
) {
    const positiveHistory = historyValues.filter(
        (value) => Number.isFinite(value) && value > 0
    );

    if (positiveHistory.length < MIN_ADAPTIVE_HISTORY_POINTS) {
        return baseCutoff;
    }

    const adaptiveCutoff = percentile(positiveHistory, 0.9);
    return Math.max(baseCutoff, adaptiveCutoff);
}

export function deriveFlowConfidence(
    clusterValue: number,
    cutoffValue: number
): FlowConfidenceKey {
    if (!(clusterValue > 0) || !(cutoffValue > 0) || clusterValue < cutoffValue) {
        return "RETAIL";
    }

    const ratio = clusterValue / cutoffValue;
    if (ratio >= 3) return "EXTREME";
    if (ratio >= 2) return "HIGH";
    if (ratio >= 1.25) return "MEDIUM";
    return "LOW";
}

export function classifyFlowCluster(params: {
    cluster: FlowCluster;
    linerMap: Record<string, LinerKey>;
    historyValues: number[];
}): ClassifiedFlowCluster {
    const { cluster, linerMap, historyValues } = params;
    const liner = resolveLiner(cluster.symbol, linerMap);
    const baseCutoff =
        FLOW_CUTOFF_BY_LINER[liner] ?? FLOW_CUTOFF_BY_LINER.UNCLASSIFIED;
    const cutoffValue = computeHybridClusterCutoff(baseCutoff, historyValues);
    const confidence = deriveFlowConfidence(cluster.totalValue, cutoffValue);
    const isBigPlayer = confidence !== "RETAIL";

    const flowEvent: FlowEvent = {
        symbol: cluster.symbol,
        timestamp: cluster.lastTimestamp,
        whaleBuyValue: 0,
        whaleSellValue: 0,
        retailBuyValue: 0,
        retailSellValue: 0,
        whaleBuyLot: 0,
        whaleSellLot: 0,
        retailBuyLot: 0,
        retailSellLot: 0,
    };

    if (cluster.side === "BUY") {
        if (isBigPlayer) {
            flowEvent.whaleBuyValue = cluster.totalValue;
            flowEvent.whaleBuyLot = cluster.totalLots;
        } else {
            flowEvent.retailBuyValue = cluster.totalValue;
            flowEvent.retailBuyLot = cluster.totalLots;
        }
    } else if (isBigPlayer) {
        flowEvent.whaleSellValue = cluster.totalValue;
        flowEvent.whaleSellLot = cluster.totalLots;
    } else {
        flowEvent.retailSellValue = cluster.totalValue;
        flowEvent.retailSellLot = cluster.totalLots;
    }

    return {
        flowEvent,
        cutoffValue,
        confidence,
        isBigPlayer,
    };
}

export const getLinerBadge = (
    symbol: string,
    linerMap: Record<string, LinerKey>
) => {
    const liner = resolveLiner(symbol, linerMap);
    return {
        digit: linerDigitByKey[liner],
        className: linerClassByKey[liner],
        bgGradient: linerBgGradientByKey[liner],
    };
};

export const getFlowPercentages = (flow: SessionFlowStats) => {
    const whaleTotal = flow.whaleBuyValue + flow.whaleSellValue;
    const retailTotal = flow.retailBuyValue + flow.retailSellValue;

    return {
        whaleHakaPct:
            whaleTotal > 0 ? (flow.whaleBuyValue / whaleTotal) * 100 : 0,
        whaleHakiPct:
            whaleTotal > 0 ? (flow.whaleSellValue / whaleTotal) * 100 : 0,
        retailHakaPct:
            retailTotal > 0 ? (flow.retailBuyValue / retailTotal) * 100 : 0,
        retailHakiPct:
            retailTotal > 0 ? (flow.retailSellValue / retailTotal) * 100 : 0,
    };
};

export function mergeSessionFlowStats(
    ...flows: Array<SessionFlowStats | undefined>
): SessionFlowStats {
    const merged: SessionFlowStats = {
        whaleBuyValue: 0,
        whaleSellValue: 0,
        retailBuyValue: 0,
        retailSellValue: 0,
        whaleBuyLot: 0,
        whaleSellLot: 0,
        retailBuyLot: 0,
        retailSellLot: 0,
    };

    for (const flow of flows) {
        if (!flow) continue;
        merged.whaleBuyValue += flow.whaleBuyValue;
        merged.whaleSellValue += flow.whaleSellValue;
        merged.retailBuyValue += flow.retailBuyValue;
        merged.retailSellValue += flow.retailSellValue;
        merged.whaleBuyLot += flow.whaleBuyLot;
        merged.whaleSellLot += flow.whaleSellLot;
        merged.retailBuyLot += flow.retailBuyLot;
        merged.retailSellLot += flow.retailSellLot;
    }

    return merged;
}

export const initStat = (symbol: string): RankingStats => ({
    symbol,
    buyLot: 0,
    sellLot: 0,
    netLot: 0,
    totalLot: 0,
    buyPressure: 0,
    lastPrice: 0,
    buyValue: 0,
    sellValue: 0,
    netValue: 0,
    totalValue: 0,
    whaleBuyValue: 0,
    whaleSellValue: 0,
    retailBuyValue: 0,
    retailSellValue: 0,
    whaleBuyLot: 0,
    whaleSellLot: 0,
    retailBuyLot: 0,
    retailSellLot: 0,
    whaleHakaPct: 0,
    whaleHakiPct: 0,
    retailHakaPct: 0,
    retailHakiPct: 0,
    topBuyPrice: 0,
    topBuyLots: 0,
    topSellPrice: 0,
    topSellLots: 0,
    currentPriceNetLots: 0,
    currentPriceBuyLots: 0,
    currentPriceSellLots: 0,
});

export const updateStat = (stat: RankingStats, trade: LiveTrade) => {
    const tradeValue = trade.lot * 100 * trade.price;

    if (trade.side === "BUY") {
        stat.buyLot += trade.lot;
        stat.buyValue += tradeValue;
    } else if (trade.side === "SELL") {
        stat.sellLot += trade.lot;
        stat.sellValue += tradeValue;
    }

    stat.totalLot += trade.lot;
    stat.totalValue += tradeValue;
    stat.lastPrice = trade.price || stat.lastPrice;
    stat.netLot = stat.buyLot - stat.sellLot;
    stat.netValue = stat.buyValue - stat.sellValue;
    stat.buyPressure =
        stat.totalLot > 0 ? (stat.buyLot / stat.totalLot) * 100 : 0;
};

export const addToStat = (
    stats: Record<string, RankingStats>,
    trade: LiveTrade
) => {
    if (!stats[trade.symbol]) stats[trade.symbol] = initStat(trade.symbol);
    updateStat(stats[trade.symbol], trade);
};

export const subtractFromStat = (
    stats: Record<string, RankingStats>,
    trade: LiveTrade
) => {
    if (!stats[trade.symbol]) return;
    const tradeValue = trade.lot * 100 * trade.price;

    if (trade.side === "BUY") {
        stats[trade.symbol].buyLot -= trade.lot;
        stats[trade.symbol].buyValue -= tradeValue;
    } else if (trade.side === "SELL") {
        stats[trade.symbol].sellLot -= trade.lot;
        stats[trade.symbol].sellValue -= tradeValue;
    }

    stats[trade.symbol].totalLot -= trade.lot;
    stats[trade.symbol].totalValue -= tradeValue;
    stats[trade.symbol].netLot =
        stats[trade.symbol].buyLot - stats[trade.symbol].sellLot;
    stats[trade.symbol].netValue =
        stats[trade.symbol].buyValue - stats[trade.symbol].sellValue;
    stats[trade.symbol].buyPressure =
        stats[trade.symbol].totalLot > 0
            ? (stats[trade.symbol].buyLot /
                stats[trade.symbol].totalLot) *
            100
            : 0;

    if (stats[trade.symbol].totalLot <= 0) {
        delete stats[trade.symbol];
    }
};

export const pruneWindow = (
    windowData: WindowData,
    cutoffTimestamp: number
) => {
    const trades = windowData.trades;
    const removedTrades: LiveTrade[] = [];
    while (
        windowData.startIdx < trades.length &&
        trades[windowData.startIdx].timestamp < cutoffTimestamp
    ) {
        const removedTrade = trades[windowData.startIdx];
        subtractFromStat(windowData.stats, removedTrade);
        removedTrades.push(removedTrade);
        windowData.startIdx++;
    }

    if (
        windowData.startIdx > 0 &&
        (windowData.startIdx > 1000 ||
            windowData.startIdx > trades.length / 2)
    ) {
        windowData.trades = trades.slice(windowData.startIdx);
        windowData.startIdx = 0;
    }

    return removedTrades;
};

export const ensureFlowStats = (
    stats: Record<string, SessionFlowStats>,
    symbol: string
) => {
    if (!stats[symbol]) {
        stats[symbol] = {
            whaleBuyValue: 0,
            whaleSellValue: 0,
            retailBuyValue: 0,
            retailSellValue: 0,
            whaleBuyLot: 0,
            whaleSellLot: 0,
            retailBuyLot: 0,
            retailSellLot: 0,
        };
    }
    return stats[symbol];
};

export const addFlowEventToStats = (
    stats: Record<string, SessionFlowStats>,
    event: FlowEvent
) => {
    const flow = ensureFlowStats(stats, event.symbol);
    flow.whaleBuyValue += event.whaleBuyValue;
    flow.whaleSellValue += event.whaleSellValue;
    flow.retailBuyValue += event.retailBuyValue;
    flow.retailSellValue += event.retailSellValue;
    flow.whaleBuyLot += event.whaleBuyLot;
    flow.whaleSellLot += event.whaleSellLot;
    flow.retailBuyLot += event.retailBuyLot;
    flow.retailSellLot += event.retailSellLot;
};

export const subtractFlowEventFromStats = (
    stats: Record<string, SessionFlowStats>,
    event: FlowEvent
) => {
    const flow = stats[event.symbol];
    if (!flow) return;

    flow.whaleBuyValue -= event.whaleBuyValue;
    flow.whaleSellValue -= event.whaleSellValue;
    flow.retailBuyValue -= event.retailBuyValue;
    flow.retailSellValue -= event.retailSellValue;
    flow.whaleBuyLot -= event.whaleBuyLot;
    flow.whaleSellLot -= event.whaleSellLot;
    flow.retailBuyLot -= event.retailBuyLot;
    flow.retailSellLot -= event.retailSellLot;

    if (
        flow.whaleBuyValue <= 0 &&
        flow.whaleSellValue <= 0 &&
        flow.retailBuyValue <= 0 &&
        flow.retailSellValue <= 0 &&
        flow.whaleBuyLot <= 0 &&
        flow.whaleSellLot <= 0 &&
        flow.retailBuyLot <= 0 &&
        flow.retailSellLot <= 0
    ) {
        delete stats[event.symbol];
    }
};

export const addFlowEventToWindow = (
    windowData: FlowWindowData,
    event: FlowEvent
) => {
    windowData.events.push(event);
    addFlowEventToStats(windowData.stats, event);
};

export const pruneFlowWindow = (
    windowData: FlowWindowData,
    cutoffTimestamp: number
) => {
    const events = windowData.events;
    while (
        windowData.startIdx < events.length &&
        events[windowData.startIdx].timestamp < cutoffTimestamp
    ) {
        subtractFlowEventFromStats(
            windowData.stats,
            events[windowData.startIdx]
        );
        windowData.startIdx++;
    }

    if (
        windowData.startIdx > 0 &&
        (windowData.startIdx > 1000 ||
            windowData.startIdx > events.length / 2)
    ) {
        windowData.events = events.slice(windowData.startIdx);
        windowData.startIdx = 0;
    }
};

export function cloneIntradayTradeSummaryMap(
    summaryMap: Record<string, IntradayTradeSummary>
) {
    const cloned: Record<string, IntradayTradeSummary> = {};

    for (const [symbol, summary] of Object.entries(summaryMap)) {
        cloned[symbol] = { ...summary };
    }

    return cloned;
}

export function updateIntradayTradeSummary(
    summaryMap: Record<string, IntradayTradeSummary>,
    trade: LiveTrade
) {
    const symbolKey = normalizeSymbolKey(trade.symbol);
    if (!symbolKey) return;

    const existing = summaryMap[symbolKey];
    const tradeVolumeShares = trade.lot * 100;

    if (!existing) {
        summaryMap[symbolKey] = {
            openPrice: trade.price,
            highPrice: trade.price,
            lowPrice: trade.price,
            closePrice: trade.price,
            volumeShares: tradeVolumeShares,
            totalLots: trade.lot,
            firstTradeAt: trade.observedAt,
            lastTradeAt: trade.observedAt,
        };
        return;
    }

    existing.highPrice = Math.max(existing.highPrice, trade.price);
    existing.lowPrice = Math.min(existing.lowPrice, trade.price);
    existing.closePrice = trade.price;
    existing.volumeShares += tradeVolumeShares;
    existing.totalLots += trade.lot;
    existing.lastTradeAt = trade.observedAt;
}

export const getMetric = (stat: RankingStats, isValue: boolean) =>
    isValue ? stat.netValue : stat.netLot;

export const insertTop = (
    top: RankingStats[],
    candidate: RankingStats,
    isValue: boolean,
    limit: number
) => {
    const candidateMetric = getMetric(candidate, isValue);
    let left = 0;
    let right = top.length;

    while (left < right) {
        const mid = (left + right) >> 1;
        if (candidateMetric > getMetric(top[mid], isValue)) {
            right = mid;
        } else {
            left = mid + 1;
        }
    }

    if (left >= limit) return;

    top.splice(left, 0, candidate);
    if (top.length > limit) top.pop();
};

export const getTop50 = (
    stats: Record<string, RankingStats>,
    isValue: boolean
) => {
    const top: RankingStats[] = [];
    for (const symbol in stats) {
        insertTop(top, stats[symbol], isValue, 50);
    }
    return top;
};

type SignalContext = {
    symbol: string;
    oneMinute?: RankingStats;
    fiveMinute?: RankingStats;
    fifteenMinute?: RankingStats;
    session?: RankingStats;
    dailySetup?: DailySetupReference;
    intraday?: IntradayTradeSummary;
    lastPrice: number;
    changePct: number | null;
};

function deriveSignalConfidence(score: number): NetPressureSignalConfidence {
    if (score >= 85) return "HIGH";
    if (score >= 70) return "MEDIUM";
    return "LOW";
}

function formatSignedValue(value: number) {
    if (!Number.isFinite(value) || value === 0) {
        return "0";
    }

    return `${value > 0 ? "+" : "-"}${formatValue(Math.abs(value))}`;
}

function getWhaleNetValue(stat?: RankingStats) {
    if (!stat) return 0;
    return stat.whaleBuyValue - stat.whaleSellValue;
}

function getRetailNetValue(stat?: RankingStats) {
    if (!stat) return 0;
    return stat.retailBuyValue - stat.retailSellValue;
}

function isBullishWindow(stat?: RankingStats): stat is RankingStats {
    if (!stat) return false;
    return stat.netValue > 0 && stat.buyPressure >= 52;
}

function getChangePct(lastPrice: number, prevClose: number | undefined) {
    if (!(lastPrice > 0) || !(prevClose && prevClose > 0)) {
        return null;
    }

    return ((lastPrice - prevClose) / prevClose) * 100;
}

function uniqueReasons(reasons: string[]) {
    return Array.from(new Set(reasons)).slice(0, 5);
}

function createSignalCandidate(params: {
    symbol: string;
    signalKey: NetPressureSignalCandidate["signalKey"];
    label: string;
    tone: NetPressureSignalCandidate["tone"];
    score: number;
    summary: string;
    reasons: string[];
    windows: string[];
    lastPrice: number;
    changePct: number | null;
}) {
    return {
        symbol: params.symbol,
        signalKey: params.signalKey,
        label: params.label,
        tone: params.tone,
        score: Math.round(params.score),
        confidence: deriveSignalConfidence(params.score),
        summary: params.summary,
        reasons: uniqueReasons(params.reasons),
        windows: Array.from(new Set(params.windows)),
        lastPrice: params.lastPrice,
        changePct: params.changePct,
    } satisfies NetPressureSignalCandidate;
}

function buildMorningContinuationCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const dailySetup = context.dailySetup;
    const intraday = context.intraday;
    if (!dailySetup || !intraday) return null;

    const prev2GainPct = formatRatioPct(
        dailySetup.prev2Close,
        dailySetup.prev2Open
    );
    const prevGainPct = formatRatioPct(
        dailySetup.prevClose,
        dailySetup.prevOpen
    );
    const openGapPct = formatRatioPct(
        intraday.openPrice,
        dailySetup.prevClose
    );
    const drivePct = formatRatioPct(intraday.highPrice, intraday.openPrice);

    if (
        prev2GainPct === null ||
        prevGainPct === null ||
        openGapPct === null ||
        drivePct === null
    ) {
        return null;
    }

    const passesBaseFormula =
        prev2GainPct > 1 &&
        prevGainPct > 1 &&
        intraday.openPrice < dailySetup.prevClose * 1.25 &&
        intraday.openPrice > dailySetup.prevClose * 1.008 &&
        intraday.highPrice > intraday.openPrice * 1.005 &&
        intraday.volumeShares > 100_000 &&
        intraday.closePrice > 55 &&
        intraday.closePrice < 5_000;

    if (!passesBaseFormula) {
        return null;
    }

    const livePressure = Math.max(
        context.oneMinute?.buyPressure ?? 0,
        context.fiveMinute?.buyPressure ?? 0
    );
    const liveNetPositive =
        (context.oneMinute?.netValue ?? 0) > 0 ||
        (context.fiveMinute?.netValue ?? 0) > 0;
    const whaleSupport = Math.max(
        getWhaleNetValue(context.oneMinute),
        getWhaleNetValue(context.fiveMinute),
        0
    );
    const currentPriceNetLots = context.oneMinute?.currentPriceNetLots ?? 0;

    if (!liveNetPositive && livePressure < 52 && whaleSupport <= 0) {
        return null;
    }

    let score = 62;
    const reasons = [
        `H-2 ${formatPct(prev2GainPct)}`,
        `H-1 ${formatPct(prevGainPct)}`,
        `gap ${formatPct(openGapPct)}`,
        `drive ${formatPct(drivePct)}`,
    ];
    const windows = ["Daily", "Live"];

    if (intraday.volumeShares >= 250_000) {
        score += 6;
    }

    if (livePressure >= 57) {
        score += 10;
        reasons.push(`live press ${livePressure.toFixed(0)}%`);
        windows.push("1m/5m");
    } else if (livePressure >= 52) {
        score += 6;
        windows.push("1m/5m");
    }

    if (liveNetPositive) {
        score += 8;
        reasons.push("live net flow positif");
    }

    if (whaleSupport > 0) {
        score += whaleSupport >= 750_000_000 ? 10 : 6;
        reasons.push(`whale ${formatSignedValue(whaleSupport)}`);
    }

    if (currentPriceNetLots >= 0) {
        score += 4;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "MORNING_CONTINUATION",
        label: "Morning Continuation",
        tone: "BULLISH",
        score,
        summary:
            "2 hari bullish lalu gap-up pagi ini masih dikonfirmasi tape buy realtime.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildEarlyIgnitionCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const stat = context.oneMinute;
    if (!stat) return null;
    if (
        isBullishWindow(context.oneMinute) &&
        isBullishWindow(context.fiveMinute) &&
        isBullishWindow(context.fifteenMinute)
    ) {
        return null;
    }

    let score = 0;
    const reasons: string[] = [];
    const windows = ["1m"];

    if (stat.buyPressure >= 65) {
        score += 26;
        reasons.push(`1m press ${stat.buyPressure.toFixed(0)}%`);
    } else if (stat.buyPressure >= 58) {
        score += 20;
        reasons.push(`1m press ${stat.buyPressure.toFixed(0)}%`);
    }

    if (stat.netValue > 0) {
        score += 16;
        reasons.push(`1m net ${formatSignedValue(stat.netValue)}`);
    }

    if (stat.currentPriceBuyLots > stat.currentPriceSellLots) {
        score += 12;
        reasons.push("buy lots dominate at current price");
    }

    if (stat.topBuyPrice >= stat.lastPrice && stat.topBuyLots > 0) {
        score += 8;
        reasons.push(`bid support ${formatPrice(stat.topBuyPrice)}`);
    }

    const whaleSupport = Math.max(
        getWhaleNetValue(context.oneMinute),
        getWhaleNetValue(context.fiveMinute),
        0
    );
    if (whaleSupport > 0) {
        score += whaleSupport >= 1_500_000_000 ? 18 : 12;
        reasons.push(`whale support ${formatSignedValue(whaleSupport)}`);
    }

    if (isBullishWindow(context.fiveMinute)) {
        score += 12;
        windows.push("5m");
        reasons.push("5m follow-through");
    }

    if (context.fifteenMinute && context.fifteenMinute.netValue > 0) {
        score += 8;
        windows.push("15m");
    }

    if (context.changePct === null || context.changePct >= -1) {
        score += 6;
    }

    if (score < 60) {
        return null;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "EARLY_IGNITION",
        label: "Early Ignition",
        tone: "BULLISH",
        score,
        summary: "Burst awal dengan buy pressure dan follow-through cepat.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildMultiWindowContinuationCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const coreWindows = [
        ["1m", context.oneMinute],
        ["5m", context.fiveMinute],
        ["15m", context.fifteenMinute],
    ] as const;
    const alignedWindows: Array<[string, RankingStats]> = [];

    for (const [label, stat] of coreWindows) {
        if (!isBullishWindow(stat)) {
            return null;
        }
        alignedWindows.push([label, stat]);
    }

    if (context.session && isBullishWindow(context.session)) {
        alignedWindows.push(["Session", context.session]);
    }

    if (alignedWindows.length < 3) {
        return null;
    }

    let score = 30 + alignedWindows.length * 10;
    const reasons = [`alignment ${alignedWindows.map(([label]) => label).join(" / ")}`];
    const windows = alignedWindows.map(([label]) => label);

    const whaleSupport = Math.max(
        getWhaleNetValue(context.fiveMinute),
        getWhaleNetValue(context.fifteenMinute),
        getWhaleNetValue(context.session),
        0
    );
    if (whaleSupport > 0) {
        score += 14;
        reasons.push(`whale sponsor ${formatSignedValue(whaleSupport)}`);
    }

    if ((context.oneMinute?.currentPriceNetLots ?? 0) > 0) {
        score += 8;
        reasons.push("current price still net buy");
    }

    if (context.changePct !== null && context.changePct > 0) {
        score += 6;
    }

    if (score < 70) {
        return null;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "MULTI_WINDOW_CONTINUATION",
        label: "Trend Continuation",
        tone: "BULLISH",
        score,
        summary: "Flow bullish sinkron dari scalp window sampai intraday trend.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildStealthAccumulationCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const anchor = context.fifteenMinute ?? context.session;
    if (!anchor) return null;

    const whaleNet = Math.max(
        getWhaleNetValue(context.fifteenMinute),
        getWhaleNetValue(context.session),
        0
    );
    const retailNet = Math.max(
        getRetailNetValue(context.fifteenMinute),
        getRetailNetValue(context.session)
    );
    const quietPrice =
        context.changePct === null ||
        (context.changePct >= -1.5 && context.changePct <= 2.5);

    let score = 0;
    const reasons: string[] = [];
    const windows = [context.fifteenMinute ? "15m" : "Session"];

    if (whaleNet > 0) {
        score += whaleNet >= 2_000_000_000 ? 28 : 22;
        reasons.push(`whale accum ${formatSignedValue(whaleNet)}`);
    }

    if (anchor.netValue > 0) {
        score += 14;
        reasons.push(`net flow ${formatSignedValue(anchor.netValue)}`);
    }

    if (retailNet <= 0) {
        score += 14;
        reasons.push("retail belum ikut mengejar");
    } else if (whaleNet > retailNet * 1.5) {
        score += 8;
        reasons.push("whale jauh lebih dominan dari retail");
    }

    if (quietPrice) {
        score += 14;
        reasons.push("harga masih relatif tenang");
    }

    if (context.fiveMinute && context.fiveMinute.netValue > 0) {
        score += 8;
        windows.push("5m");
    }

    if ((context.oneMinute?.currentPriceNetLots ?? 0) >= 0) {
        score += 6;
    }

    if (score < 60) {
        return null;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "STEALTH_ACCUMULATION",
        label: "Stealth Accum",
        tone: "BULLISH",
        score,
        summary: "Whale akumulasi ketika harga belum terlalu panas.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildDistributionWarningCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const stat = context.oneMinute;
    if (!stat) return null;

    let score = 0;
    const reasons: string[] = [];
    const windows: string[] = [];

    if (context.changePct !== null && context.changePct > 0.75) {
        score += 12;
        reasons.push(`price already ${formatPct(context.changePct)}`);
    }

    if (context.session && context.session.netValue > 0) {
        score += 8;
        windows.push("Session");
    }

    const whale5m = getWhaleNetValue(context.fiveMinute);
    if (whale5m < 0) {
        score += 18;
        reasons.push(`whale 5m ${formatSignedValue(whale5m)}`);
        windows.push("5m");
    }

    const whale15m = getWhaleNetValue(context.fifteenMinute);
    if (whale15m < 0) {
        score += 14;
        reasons.push(`whale 15m ${formatSignedValue(whale15m)}`);
        windows.push("15m");
    }

    const retailChase = Math.max(
        getRetailNetValue(context.oneMinute),
        getRetailNetValue(context.fiveMinute),
        getRetailNetValue(context.session)
    );
    if (retailChase > 0) {
        score += 12;
        reasons.push(`retail still chase ${formatSignedValue(retailChase)}`);
    }

    if (stat.netValue < 0 || stat.buyPressure < 48) {
        score += 18;
        reasons.push(`1m weak ${stat.buyPressure.toFixed(0)}%`);
        windows.push("1m");
    }

    if (
        stat.currentPriceSellLots > 0 &&
        stat.currentPriceSellLots >= stat.currentPriceBuyLots
    ) {
        score += 10;
        reasons.push("sell lots pile up at current price");
    }

    if (score < 62) {
        return null;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "DISTRIBUTION_WARNING",
        label: "Distribution Warn",
        tone: "BEARISH",
        score,
        summary: "Whale mulai melepas barang saat momentum bawahnya melemah.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildAbsorptionCandidate(
    context: SignalContext
): NetPressureSignalCandidate | null {
    const stat1m = context.oneMinute;
    const stat5m = context.fiveMinute;
    if (!stat1m || !stat5m) return null;

    let score = 0;
    const reasons: string[] = [];
    const windows = ["1m", "5m"];

    if (
        stat1m.currentPriceSellLots > 0 &&
        stat1m.currentPriceSellLots >= stat1m.currentPriceBuyLots
    ) {
        score += 18;
        reasons.push(`offer seen ${formatLot(stat1m.currentPriceSellLots)}`);
    }

    if (stat1m.netValue > 0) {
        score += 14;
        reasons.push(`1m still ${formatSignedValue(stat1m.netValue)}`);
    }

    if (stat5m.netValue > 0) {
        score += 12;
        reasons.push("5m structure still positive");
    }

    const whaleSupport = Math.max(
        getWhaleNetValue(context.oneMinute),
        getWhaleNetValue(context.fiveMinute),
        0
    );
    if (whaleSupport > 0) {
        score += 12;
        reasons.push(`whale bid ${formatSignedValue(whaleSupport)}`);
    }

    if (stat1m.topSellPrice > 0 && stat1m.lastPrice >= stat1m.topSellPrice) {
        score += 14;
        reasons.push(`offer absorbed at ${formatPrice(stat1m.topSellPrice)}`);
    }

    if (context.changePct === null || context.changePct >= -1.5) {
        score += 6;
    }

    if (score < 60) {
        return null;
    }

    return createSignalCandidate({
        symbol: context.symbol,
        signalKey: "ABSORPTION",
        label: "Absorption",
        tone: "BULLISH",
        score,
        summary: "Tekanan jual terserap tanpa merusak struktur intraday.",
        reasons,
        windows,
        lastPrice: context.lastPrice,
        changePct: context.changePct,
    });
}

function buildStatMap(rows: RankingStats[]) {
    const map: Record<string, RankingStats> = {};
    for (const row of rows) {
        map[row.symbol] = row;
    }
    return map;
}

export function deriveNetPressureSignals(params: {
    stats1m: RankingStats[];
    stats5m: RankingStats[];
    stats15m: RankingStats[];
    statsSession: RankingStats[];
    previousCloseMap: Record<string, number>;
    dailySetupMap: Record<string, DailySetupReference>;
    intradayTradeMap: Record<string, IntradayTradeSummary>;
}): NetPressureSignalSnapshot {
    const oneMinuteMap = buildStatMap(params.stats1m);
    const fiveMinuteMap = buildStatMap(params.stats5m);
    const fifteenMinuteMap = buildStatMap(params.stats15m);
    const sessionMap = buildStatMap(params.statsSession);
    const symbols = new Set([
        ...Object.keys(oneMinuteMap),
        ...Object.keys(fiveMinuteMap),
        ...Object.keys(fifteenMinuteMap),
        ...Object.keys(sessionMap),
    ]);

    const bySymbol: Record<string, NetPressureSignalCandidate> = {};
    const topSignals: NetPressureSignalCandidate[] = [];

    for (const symbol of symbols) {
        const oneMinute = oneMinuteMap[symbol];
        const fiveMinute = fiveMinuteMap[symbol];
        const fifteenMinute = fifteenMinuteMap[symbol];
        const session = sessionMap[symbol];
        const lastPrice =
            oneMinute?.lastPrice ??
            fiveMinute?.lastPrice ??
            fifteenMinute?.lastPrice ??
            session?.lastPrice ??
            0;

        const context: SignalContext = {
            symbol,
            oneMinute,
            fiveMinute,
            fifteenMinute,
            session,
            dailySetup: params.dailySetupMap[symbol],
            intraday: params.intradayTradeMap[symbol],
            lastPrice,
            changePct: getChangePct(lastPrice, params.previousCloseMap[symbol]),
        };

        const candidates = [
            buildMorningContinuationCandidate(context),
            buildEarlyIgnitionCandidate(context),
            buildMultiWindowContinuationCandidate(context),
            buildStealthAccumulationCandidate(context),
            buildDistributionWarningCandidate(context),
            buildAbsorptionCandidate(context),
        ].filter((candidate): candidate is NetPressureSignalCandidate =>
            candidate !== null
        );

        if (candidates.length === 0) continue;

        candidates.sort((left, right) => {
            if (right.score !== left.score) {
                return right.score - left.score;
            }
            return left.symbol.localeCompare(right.symbol);
        });

        const winner = candidates[0];
        bySymbol[symbol] = winner;
        topSignals.push(winner);
    }

    topSignals.sort((left, right) => {
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        return left.symbol.localeCompare(right.symbol);
    });

    return {
        bySymbol,
        topSignals: topSignals.slice(0, 8),
    };
}
