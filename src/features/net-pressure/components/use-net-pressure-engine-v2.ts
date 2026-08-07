"use client";

import { useCallback, useEffect, useState, useRef, startTransition } from "react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { getStockbitLoginTokenClaims } from "@/lib/stockbit-auth";
import { useToast } from "@/components/providers/toast-provider";
import { MarketDataParser } from "@/features/net-pressure/live/market-data-parser";
import { StockbitProto } from "@/features/net-pressure/live/stockbit-proto";
import {
    useStockbitWebSocket,
    type StockbitWebSocketDiagnostics,
} from "@/features/net-pressure/live/use-stockbit-websocket";

import type {
    RankingStats,
    LiveTrade,
    LinerKey,
    LinerApiResponse,
    PreviousCloseApiResponse,
    FlowCluster,
    SessionFlowStats,
    TopBuyPoint,
    TopSellPoint,
    FlowWindowData,
    WindowData,
    NetPressureSignalSnapshot,
    NetPressureSetupReferenceApiResponse,
    DailySetupReference,
    IntradayTradeSummary,
} from "./net-pressure-types";

import {
    CLUSTER_IDLE_MS,
    CLUSTER_MAX_MS,
    FLOW_HISTORY_LIMIT,
    EMPTY_SESSION_FLOW,
    cloneIntradayTradeSummaryMap,
    normalizeSymbolKey,
    classifyFlowCluster,
    getFlowPercentages,
    mergeSessionFlowStats,
    addToStat,
    pruneWindow,
    addFlowEventToStats,
    addFlowEventToWindow,
    pruneFlowWindow,
    getTop50,
    deriveNetPressureSignals,
    updateIntradayTradeSummary,
} from "./net-pressure-helpers";

// ────────────────────────────────────────────────────────────
// V2 OPTIMIZATIONS:
// 1. showValue read from ref — no interval teardown on toggle
// 2. Structural equality check — skip setState when data unchanged
// 3. Signal derivation throttled to every ~2s (not every 500ms)
// 4. symbolColors stabilized — skip update when identical
// 5. tradeHistory uses fixed ring buffer (no intermediate arrays)
// 6. previousCloseMap cached in ref for signal derivation inside engine
// ────────────────────────────────────────────────────────────

const REFERENCE_FETCH_TIMEOUT_MS = 8_000;
const PERSIST_FLUSH_INTERVAL_MS = 250;
const PERSIST_BATCH_SIZE_BASE = 2_000;
const PERSIST_BATCH_SIZE_MEDIUM = 5_000;
const PERSIST_BATCH_SIZE_LARGE = 10_000;
const PERSIST_BACKLOG_MEDIUM = 25_000;
const PERSIST_BACKLOG_LARGE = 100_000;
const MAX_PERSIST_BATCHES_PER_CYCLE = 6;

type PersistQueueItem = {
    sessionId: string;
    observedAt: string;
    stockSymbol: string;
    price: number;
    lot: number;
    action: "BUY" | "SELL";
};

function resolvePersistBatchSize(queueLength: number) {
    if (queueLength >= PERSIST_BACKLOG_LARGE) {
        return PERSIST_BATCH_SIZE_LARGE;
    }

    if (queueLength >= PERSIST_BACKLOG_MEDIUM) {
        return PERSIST_BATCH_SIZE_MEDIUM;
    }

    return PERSIST_BATCH_SIZE_BASE;
}

let linerMapCache: Record<string, LinerKey> | null = null;
let linerMapPromise: Promise<Record<string, LinerKey>> | null = null;
let previousCloseMapCache: Record<string, number> | null = null;
let previousCloseMapPromise: Promise<Record<string, number>> | null = null;
let setupReferenceCache: NetPressureSetupReferenceApiResponse | null = null;
let setupReferencePromise: Promise<NetPressureSetupReferenceApiResponse> | null = null;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, {
            cache: "default",
            signal: controller.signal,
        });
        if (!response.ok) throw new Error(`${url} failed with status ${response.status}`);
        return await response.json() as T;
    } finally {
        window.clearTimeout(timeoutId);
    }
}

async function loadLinerMapReference() {
    if (linerMapCache) return linerMapCache;
    if (!linerMapPromise) {
        linerMapPromise = fetchJsonWithTimeout<LinerApiResponse>("/api/analysis/liners", REFERENCE_FETCH_TIMEOUT_MS)
            .then((data) => {
                const normalizedMap: Record<string, LinerKey> = {};
                for (const [symbol, liner] of Object.entries(data.symbolToLiner ?? {})) {
                    if (!["ULTRA", "LIQUID", "MID", "THIN", "ILLIQUID", "UNCLASSIFIED"].includes(liner)) continue;
                    const key = normalizeSymbolKey(symbol);
                    if (key) normalizedMap[key] = liner;
                }
                linerMapCache = normalizedMap;
                return normalizedMap;
            })
            .finally(() => { linerMapPromise = null; });
    }
    return linerMapPromise;
}

async function loadPreviousCloseReference() {
    if (previousCloseMapCache) return previousCloseMapCache;
    if (!previousCloseMapPromise) {
        previousCloseMapPromise = fetchJsonWithTimeout<PreviousCloseApiResponse>("/api/analysis/previous-close", REFERENCE_FETCH_TIMEOUT_MS)
            .then((data) => {
                const normalizedMap: Record<string, number> = {};
                for (const [symbol, close] of Object.entries(data.symbolToPrevClose ?? {})) {
                    if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
                    const key = normalizeSymbolKey(symbol);
                    if (key) normalizedMap[key] = close;
                }
                previousCloseMapCache = normalizedMap;
                return normalizedMap;
            })
            .finally(() => { previousCloseMapPromise = null; });
    }
    return previousCloseMapPromise;
}

async function loadSetupReference() {
    if (setupReferenceCache) return setupReferenceCache;
    if (!setupReferencePromise) {
        setupReferencePromise = fetchJsonWithTimeout<NetPressureSetupReferenceApiResponse>(
            "/api/analysis/net-pressure/setup-reference",
            REFERENCE_FETCH_TIMEOUT_MS
        ).then((data) => {
            const symbolToDailySetup: Record<string, DailySetupReference> = {};
            for (const [symbol, setup] of Object.entries(data.symbolToDailySetup ?? {})) {
                const key = normalizeSymbolKey(symbol);
                if (!key || !setup?.prevDate || !setup?.prev2Date ||
                    !(setup.prevOpen > 0) || !(setup.prevClose > 0) ||
                    !(setup.prev2Open > 0) || !(setup.prev2Close > 0)) continue;
                symbolToDailySetup[key] = setup;
            }

            const symbolToIntraday: Record<string, IntradayTradeSummary> = {};
            for (const [symbol, summary] of Object.entries(data.symbolToIntraday ?? {})) {
                const key = normalizeSymbolKey(symbol);
                if (!key || !(summary?.openPrice > 0) || !(summary.highPrice > 0) ||
                    !(summary.lowPrice > 0) || !(summary.closePrice > 0) ||
                    !(summary.volumeShares > 0) || !(summary.totalLots > 0) ||
                    !summary.firstTradeAt || !summary.lastTradeAt) continue;
                symbolToIntraday[key] = summary;
            }

            const normalized = {
                generatedAt: data.generatedAt ?? new Date().toISOString(),
                symbolToDailySetup,
                symbolToIntraday,
            };
            setupReferenceCache = normalized;
            return normalized;
        }).finally(() => { setupReferencePromise = null; });
    }
    return setupReferencePromise;
}

function formatClock(timestamp: number) {
    return new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    }).format(timestamp);
}

// ── Structural equality: compare ranking arrays by fingerprint ──
function rankingFingerprint(rows: RankingStats[]): string {
    if (rows.length === 0) return "";
    let hash = "";
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        hash += `${r.symbol}|${r.lastPrice}|${r.netLot}|${r.buyPressure.toFixed(0)}|${r.topBuyPrice}|${r.topSellPrice}|${r.currentPriceBuyLots}|${r.currentPriceSellLots}|${r.whaleBuyLot}|${r.whaleSellLot};`;
    }
    return hash;
}

// ── symbolColors equality check ──
function colorsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (let i = 0; i < keysA.length; i++) {
        if (a[keysA[i]] !== b[keysA[i]]) return false;
    }
    return true;
}

// ── Fixed-size ring buffer for trade history ──
const TRADE_HISTORY_SIZE = 100;

function ringPush(buffer: LiveTrade[], newItems: LiveTrade[]): LiveTrade[] {
    if (newItems.length === 0) return buffer;
    // Prepend new (newest first), cap at TRADE_HISTORY_SIZE
    const needed = Math.min(newItems.length, TRADE_HISTORY_SIZE);
    const kept = Math.min(buffer.length, TRADE_HISTORY_SIZE - needed);
    const result = new Array<LiveTrade>(needed + kept);
    for (let i = 0; i < needed; i++) result[i] = newItems[newItems.length - 1 - i]; // newest first
    for (let i = 0; i < kept; i++) result[needed + i] = buffer[i];
    return result;
}

export function useNetPressureEngineV2() {
    const { ready, isAuthenticated, auth } = useStockbitAuth();
    const { toast } = useToast();
    const accessToken = auth?.login?.accessToken?.trim() ?? "";
    const claims = accessToken ? getStockbitLoginTokenClaims(accessToken) : null;
    const userId = claims ? String(claims.data.uid) : "";

    const [websocketKey, setWebsocketKey] = useState("");
    const [isPlaying, setIsPlaying] = useState(false);
    const [persistEnabled, setPersistEnabled] = useState(true);

    const [tradeHistory, setTradeHistory] = useState<LiveTrade[]>([]);
    const [stats1m, setStats1m] = useState<RankingStats[]>([]);
    const [stats5m, setStats5m] = useState<RankingStats[]>([]);
    const [stats15m, setStats15m] = useState<RankingStats[]>([]);
    const [statsSession, setStatsSession] = useState<RankingStats[]>([]);
    const [symbolColors, setSymbolColors] = useState<Record<string, string>>({});
    const [signalSnapshot, setSignalSnapshot] = useState<NetPressureSignalSnapshot>({ bySymbol: {}, topSignals: [] });

    const [linerMap, setLinerMap] = useState<Record<string, LinerKey>>({});
    const [previousCloseMap, setPreviousCloseMap] = useState<Record<string, number>>({});

    const [receivedTrades, setReceivedTrades] = useState(0);
    const [tapeNow, setTapeNow] = useState(() => Date.now());
    const [tapeDiagnostics, setTapeDiagnostics] = useState<StockbitWebSocketDiagnostics & {
        rowsWithoutData: number;
        parserRejects: number;
        lastAcceptedTradeAt: number | null;
    }>({
        framesReceived: 0,
        rowsDecoded: 0,
        rowsQueued: 0,
        decodeErrors: 0,
        lastFrameAt: null,
        queueDepth: 0,
        rowsWithoutData: 0,
        parserRejects: 0,
        lastAcceptedTradeAt: null,
    });
    const [persistedTrades, setPersistedTrades] = useState(0);
    const [persistErrors, setPersistErrors] = useState(0);
    const [pendingPersistCount, setPendingPersistCount] = useState(0);
    const [lastPersistAt, setLastPersistAt] = useState<string | null>(null);
    const [flushInFlight, setFlushInFlight] = useState(false);

    const sessionIdRef = useRef<string>(crypto.randomUUID());

    const linerMapRef = useRef<Record<string, LinerKey>>({});
    const previousCloseMapRef = useRef<Record<string, number>>({});
    const dailySetupMapRef = useRef<Record<string, DailySetupReference>>({});
    const intradayBootstrapRef = useRef<Record<string, IntradayTradeSummary>>({});
    const intradayTradeSummaryRef = useRef<Record<string, IntradayTradeSummary>>({});
    const window1m = useRef<WindowData>({ trades: [], startIdx: 0, stats: {} });
    const window5m = useRef<WindowData>({ trades: [], startIdx: 0, stats: {} });
    const window15m = useRef<WindowData>({ trades: [], startIdx: 0, stats: {} });
    const flowWindow1m = useRef<FlowWindowData>({ events: [], startIdx: 0, stats: {} });
    const flowWindow5m = useRef<FlowWindowData>({ events: [], startIdx: 0, stats: {} });
    const flowWindow15m = useRef<FlowWindowData>({ events: [], startIdx: 0, stats: {} });
    const sessionStatsRef = useRef<Record<string, RankingStats>>({});
    const sessionEntryTimes = useRef<Record<string, number>>({});
    const sessionFlowRef = useRef<Record<string, SessionFlowStats>>({});

    const topBuy1mBuyLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topBuy5mBuyLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topBuy15mBuyLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const sessionBuyLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topBuy1mRef = useRef<Record<string, TopBuyPoint>>({});
    const topBuy5mRef = useRef<Record<string, TopBuyPoint>>({});
    const topBuy15mRef = useRef<Record<string, TopBuyPoint>>({});
    const sessionTopBuyRef = useRef<Record<string, TopBuyPoint>>({});

    const topSell1mSellLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topSell5mSellLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topSell15mSellLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const sessionSellLotsByPriceRef = useRef<Record<string, Map<number, number>>>({});
    const topSell1mRef = useRef<Record<string, TopSellPoint>>({});
    const topSell5mRef = useRef<Record<string, TopSellPoint>>({});
    const topSell15mRef = useRef<Record<string, TopSellPoint>>({});
    const sessionTopSellRef = useRef<Record<string, TopSellPoint>>({});

    const activeClustersRef = useRef<Record<string, FlowCluster>>({});
    const clusterValueHistoryRef = useRef<Record<string, number[]>>({});
    const latestPriceRef = useRef<Record<string, number>>({});
    const recentTradesBuffer = useRef<LiveTrade[]>([]);

    const persistQueueRef = useRef<PersistQueueItem[]>([]);
    const persistFlushLockRef = useRef(false);
    const persistEnabledRef = useRef(true);
    const receivedTradesRef = useRef(0);
    const rowsWithoutDataRef = useRef(0);
    const parserRejectsRef = useRef(0);
    const lastAcceptedTradeAtRef = useRef<number | null>(null);
    const lastActivityRef = useRef<number>(Date.now());

    // V2: showValue via ref — toggling doesn't teardown interval
    const showValueRef = useRef(false);
    const setShowValue = useCallback((v: boolean) => { showValueRef.current = v; }, []);

    // V2: fingerprint cache — skip setState if unchanged
    const fp1mRef = useRef("");
    const fp5mRef = useRef("");
    const fp15mRef = useRef("");
    const fpSessionRef = useRef("");
    const prevSymbolColorsRef = useRef<Record<string, string>>({});

    const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
    const [elapsedLabel, setElapsedLabel] = useState("00:00:00");

    const { status, connect, disconnect, sendMessage, drainQueue, getDiagnostics } = useStockbitWebSocket({
        token: accessToken,
    });

    useEffect(() => {
        if (ready && isAuthenticated && accessToken && status === "CLOSED") {
            connect();
        }
    }, [ready, isAuthenticated, accessToken, status, connect]);

    useEffect(() => {
        let timer: ReturnType<typeof setInterval> | null = null;
        if (isPlaying && sessionStartedAt) {
            timer = setInterval(() => {
                const seconds = Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000));
                const hours = Math.floor(seconds / 3600).toString().padStart(2, "0");
                const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, "0");
                const remaining = (seconds % 60).toString().padStart(2, "0");
                setElapsedLabel(`${hours}:${minutes}:${remaining}`);
            }, 1_000);
        } else {
            setElapsedLabel("00:00:00");
        }
        return () => { if (timer) clearInterval(timer); };
    }, [isPlaying, sessionStartedAt]);

    useEffect(() => {
        let cancelled = false;
        void loadLinerMapReference().then((normalizedMap) => {
            if (cancelled) return;
            linerMapRef.current = normalizedMap;
            setLinerMap(normalizedMap);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        void loadPreviousCloseReference().then((normalizedMap) => {
            if (cancelled) return;
            previousCloseMapRef.current = normalizedMap;
            setPreviousCloseMap(normalizedMap);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        void loadSetupReference().then((payload) => {
            if (cancelled) return;
            dailySetupMapRef.current = payload.symbolToDailySetup;
            intradayBootstrapRef.current = cloneIntradayTradeSummaryMap(payload.symbolToIntraday);
            if (Object.keys(intradayTradeSummaryRef.current).length === 0) {
                intradayTradeSummaryRef.current = cloneIntradayTradeSummaryMap(payload.symbolToIntraday);
            }
        }).catch(() => {});
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        persistEnabledRef.current = persistEnabled;
    }, [persistEnabled]);

    useEffect(() => {
        if (!ready || !isAuthenticated || !accessToken || websocketKey) return;
        let cancelled = false;
        async function loadWebsocketKey() {
            const cachedKey = localStorage.getItem("sb_ws_key");
            if (cachedKey) {
                if (!cancelled) setWebsocketKey(cachedKey);
                return;
            }
            try {
                const response = await fetch("/api/stockbit-auth/websocket-key", {
                    headers: { Authorization: `Bearer ${accessToken}` },
                });
                const payload = await response.json();
                if (!response.ok) throw new Error(payload?.message || "Websocket key failed.");
                if (!cancelled) {
                    const key = payload.data?.key ?? "";
                    setWebsocketKey(key);
                    if (key) localStorage.setItem("sb_ws_key", key);
                }
            } catch (error) {
                if (!cancelled) {
                    toast({
                        title: "Websocket key failed",
                        description: error instanceof Error ? error.message : "Error",
                        tone: "error",
                    });
                }
            }
        }
        void loadWebsocketKey();
        return () => { cancelled = true; };
    }, [ready, isAuthenticated, accessToken, websocketKey, toast]);

    const handlePlayToggle = () => {
        if (!ready || !isAuthenticated || !accessToken) {
            toast({ title: "Login required", description: "Silakan login Stockbit terlebih dahulu.", tone: "error" });
            return;
        }
        if (!websocketKey || !userId) {
            toast({ title: "Websocket Key belum siap", description: "Tunggu sebentar dan coba lagi.", tone: "error" });
            return;
        }
        if (isPlaying) {
            setIsPlaying(false);
            setSessionStartedAt(null);
            disconnect();
        } else {
            resetMonitorState();
            setIsPlaying(true);
            setSessionStartedAt(Date.now());
            connect();
        }
    };

    // Handshake & ping
    useEffect(() => {
        if (status !== "OPEN" || !userId || !websocketKey || !accessToken) return;
        try {
            sendMessage(StockbitProto.encodeAuth(userId, websocketKey, accessToken));
            sendMessage(StockbitProto.encodeBaseAuth(userId, websocketKey, accessToken));
        } catch (e) { console.error("[net-pressure-v2/socket] handshake failed", e); }

        const pingInterval = setInterval(() => {
            try { sendMessage(StockbitProto.encodePing()); }
            catch (e) { console.error("[net-pressure-v2/socket] ping failed", e); }
        }, 16_000);
        return () => clearInterval(pingInterval);
    }, [status, userId, websocketKey, accessToken, sendMessage]);

    useEffect(() => {
        if (status === "OPEN" && isPlaying && userId && websocketKey && accessToken) {
            try { sendMessage(StockbitProto.encodeRunningTrade(userId, "*", websocketKey, accessToken)); }
            catch (e) { console.error("[net-pressure-v2/socket] start command failed", e); }
        }
    }, [status, isPlaying, userId, websocketKey, accessToken, sendMessage]);

    useEffect(() => {
        if (status === "ERROR") {
            localStorage.removeItem("sb_ws_key");
            setWebsocketKey("");
            setIsPlaying(false);
            setSessionStartedAt(null);
            toast({
                title: "Koneksi Terputus",
                description: "Websocket Key ditolak atau kadaluarsa. Sistem akan memuat ulang key baru saat Anda menekan Play selanjutnya.",
                tone: "error",
            });
        }
    }, [status, toast]);

    const appendClusterValueHistory = useCallback((symbol: string, totalValue: number) => {
        const symbolKey = normalizeSymbolKey(symbol);
        if (!symbolKey || !(totalValue > 0)) return;
        const history = clusterValueHistoryRef.current[symbolKey] ?? [];
        history.push(totalValue);
        if (history.length > FLOW_HISTORY_LIMIT) history.splice(0, history.length - FLOW_HISTORY_LIMIT);
        clusterValueHistoryRef.current[symbolKey] = history;
    }, []);

    const classifyCluster = useCallback((cluster: FlowCluster) => {
        const symbolKey = normalizeSymbolKey(cluster.symbol);
        return classifyFlowCluster({
            cluster,
            linerMap: linerMapRef.current,
            historyValues: clusterValueHistoryRef.current[symbolKey] ?? [],
        });
    }, []);

    const flushCluster = useCallback((key: string) => {
        const cluster = activeClustersRef.current[key];
        if (!cluster) return;
        const classification = classifyCluster(cluster);
        const flowEvent = classification.flowEvent;
        addFlowEventToStats(sessionFlowRef.current, flowEvent);
        addFlowEventToWindow(flowWindow1m.current, flowEvent);
        addFlowEventToWindow(flowWindow5m.current, flowEvent);
        addFlowEventToWindow(flowWindow15m.current, flowEvent);
        appendClusterValueHistory(cluster.symbol, cluster.totalValue);
        delete activeClustersRef.current[key];
    }, [appendClusterValueHistory, classifyCluster]);

    const flushStaleClusters = useCallback((now: number) => {
        const clusters = activeClustersRef.current;
        const keys = Object.keys(clusters);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (now - clusters[key].lastTimestamp > CLUSTER_IDLE_MS) flushCluster(key);
        }
    }, [flushCluster]);

    const mergeTradeIntoCluster = useCallback((trade: LiveTrade) => {
        const key = `${trade.symbol}|${trade.side}`;
        const existing = activeClustersRef.current[key];
        const tradeValue = trade.lot * 100 * trade.price;
        const tradeLots = trade.lot;

        if (!existing) {
            activeClustersRef.current[key] = {
                symbol: trade.symbol, side: trade.side,
                firstTimestamp: trade.timestamp, lastTimestamp: trade.timestamp,
                lastPrice: trade.price, totalValue: tradeValue, totalLots: tradeLots,
            };
            return;
        }

        const gapMs = trade.timestamp - existing.lastTimestamp;
        const clusterAgeMs = trade.timestamp - existing.firstTimestamp;
        const monotonicPrice = trade.side === "BUY" ? trade.price >= existing.lastPrice : trade.price <= existing.lastPrice;

        if (gapMs > CLUSTER_IDLE_MS || clusterAgeMs > CLUSTER_MAX_MS || !monotonicPrice) {
            flushCluster(key);
            activeClustersRef.current[key] = {
                symbol: trade.symbol, side: trade.side,
                firstTimestamp: trade.timestamp, lastTimestamp: trade.timestamp,
                lastPrice: trade.price, totalValue: tradeValue, totalLots: tradeLots,
            };
            return;
        }

        existing.lastTimestamp = trade.timestamp;
        existing.lastPrice = trade.price;
        existing.totalValue += tradeValue;
        existing.totalLots += tradeLots;
    }, [flushCluster]);

    const getLiveFlowPreviewForSymbol = useCallback(
        (symbol: string, cutoffTimestamp: number | null) => {
            const symbolKey = normalizeSymbolKey(symbol);
            let previewFlow: SessionFlowStats | undefined;
            for (const cluster of Object.values(activeClustersRef.current)) {
                if (normalizeSymbolKey(cluster.symbol) !== symbolKey) continue;
                if (cutoffTimestamp !== null && cluster.lastTimestamp < cutoffTimestamp) continue;
                const classification = classifyCluster(cluster);
                previewFlow = mergeSessionFlowStats(previewFlow, classification.flowEvent);
            }
            return previewFlow;
        },
        [classifyCluster]
    );

    const resetMonitorState = useCallback(() => {
        sessionIdRef.current = crypto.randomUUID();
        window1m.current = { trades: [], startIdx: 0, stats: {} };
        window5m.current = { trades: [], startIdx: 0, stats: {} };
        window15m.current = { trades: [], startIdx: 0, stats: {} };
        flowWindow1m.current = { events: [], startIdx: 0, stats: {} };
        flowWindow5m.current = { events: [], startIdx: 0, stats: {} };
        flowWindow15m.current = { events: [], startIdx: 0, stats: {} };
        sessionStatsRef.current = {};
        sessionFlowRef.current = {};
        sessionEntryTimes.current = {};
        topBuy1mBuyLotsByPriceRef.current = {};
        topBuy5mBuyLotsByPriceRef.current = {};
        topBuy15mBuyLotsByPriceRef.current = {};
        sessionBuyLotsByPriceRef.current = {};
        topBuy1mRef.current = {};
        topBuy5mRef.current = {};
        topBuy15mRef.current = {};
        sessionTopBuyRef.current = {};
        topSell1mSellLotsByPriceRef.current = {};
        topSell5mSellLotsByPriceRef.current = {};
        topSell15mSellLotsByPriceRef.current = {};
        sessionSellLotsByPriceRef.current = {};
        topSell1mRef.current = {};
        topSell5mRef.current = {};
        topSell15mRef.current = {};
        sessionTopSellRef.current = {};
        activeClustersRef.current = {};
        clusterValueHistoryRef.current = {};
        latestPriceRef.current = {};
        intradayTradeSummaryRef.current = cloneIntradayTradeSummaryMap(intradayBootstrapRef.current);
        recentTradesBuffer.current = [];
        receivedTradesRef.current = 0;
        rowsWithoutDataRef.current = 0;
        parserRejectsRef.current = 0;
        lastAcceptedTradeAtRef.current = null;
        lastActivityRef.current = Date.now();
        fp1mRef.current = "";
        fp5mRef.current = "";
        fp15mRef.current = "";
        fpSessionRef.current = "";
        prevSymbolColorsRef.current = {};

        startTransition(() => {
            setTradeHistory([]);
            setStats1m([]);
            setStats5m([]);
            setStats15m([]);
            setStatsSession([]);
            setSymbolColors({});
            setSignalSnapshot({ bySymbol: {}, topSignals: [] });
            setReceivedTrades(0);
        });
    }, []);

    const recomputeTopBuy = useCallback((priceMap: Map<number, number>): TopBuyPoint | undefined => {
        let bestPrice = 0;
        let bestLots = 0;
        priceMap.forEach((lots, price) => {
            if (lots > bestLots || (lots === bestLots && price > bestPrice)) {
                bestLots = lots;
                bestPrice = price;
            }
        });
        if (bestLots <= 0) return undefined;
        return { price: bestPrice, lots: bestLots };
    }, []);

    const applyTopBuyDelta = useCallback((
        buyLotsByPriceStore: Record<string, Map<number, number>>,
        topBuyStore: Record<string, TopBuyPoint>,
        symbolKey: string,
        price: number,
        deltaLots: number
    ) => {
        if (!symbolKey || deltaLots === 0) return;
        const priceMap = buyLotsByPriceStore[symbolKey] ?? new Map<number, number>();
        const currentLots = priceMap.get(price) ?? 0;
        const nextLots = currentLots + deltaLots;

        if (nextLots > 0) {
            priceMap.set(price, nextLots);
            buyLotsByPriceStore[symbolKey] = priceMap;
        } else {
            priceMap.delete(price);
        }

        if (priceMap.size === 0) {
            delete buyLotsByPriceStore[symbolKey];
            delete topBuyStore[symbolKey];
            return;
        }

        const currentTop = topBuyStore[symbolKey];
        if (deltaLots > 0 && (!currentTop || nextLots > currentTop.lots || (nextLots === currentTop.lots && price > currentTop.price))) {
            topBuyStore[symbolKey] = { price, lots: nextLots };
            return;
        }

        if (!currentTop || currentTop.price === price) {
            const recalculated = recomputeTopBuy(priceMap);
            if (recalculated) topBuyStore[symbolKey] = recalculated;
            else delete topBuyStore[symbolKey];
        }
    }, [recomputeTopBuy]);

    // Drain WS queue and ingest trades into refs (no React state)
    const ingestFromQueue = useCallback(() => {
        const batch = drainQueue();
        if (batch.length === 0) return 0;

        const now = Date.now();
        const newTrades: LiveTrade[] = [];

        for (let i = 0; i < batch.length; i++) {
            const msg = batch[i] as Record<string, unknown>;
            if (typeof msg.data !== "string") {
                rowsWithoutDataRef.current += 1;
                continue;
            }
            const parsed = MarketDataParser.parse(msg.data);
            if (!parsed) {
                parserRejectsRef.current += 1;
                continue;
            }
            if (parsed.type === "TRADE" && parsed.price && parsed.volume && parsed.side) {
                const lot = Math.max(1, Math.round(parsed.volume / 100));
                const timestamp = typeof msg.timestamp === "number" ? Number(msg.timestamp) : now;

                const t: LiveTrade = {
                    observedAt: new Date(timestamp).toISOString(),
                    timeLabel: formatClock(timestamp),
                    symbol: parsed.symbol.trim().toUpperCase(),
                    price: parsed.price,
                    lot,
                    side: parsed.side as "BUY" | "SELL",
                    timestamp,
                };
                newTrades.push(t);

                const symbolKey = normalizeSymbolKey(t.symbol);
                latestPriceRef.current[t.symbol] = t.price;
                mergeTradeIntoCluster(t);
                updateIntradayTradeSummary(intradayTradeSummaryRef.current, t);

                window1m.current.trades.push(t); addToStat(window1m.current.stats, t);
                window5m.current.trades.push(t); addToStat(window5m.current.stats, t);
                window15m.current.trades.push(t); addToStat(window15m.current.stats, t);
                addToStat(sessionStatsRef.current, t);

                if (t.side === "BUY") {
                    applyTopBuyDelta(topBuy1mBuyLotsByPriceRef.current, topBuy1mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(topBuy5mBuyLotsByPriceRef.current, topBuy5mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(topBuy15mBuyLotsByPriceRef.current, topBuy15mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(sessionBuyLotsByPriceRef.current, sessionTopBuyRef.current, symbolKey, t.price, t.lot);
                } else if (t.side === "SELL") {
                    applyTopBuyDelta(topSell1mSellLotsByPriceRef.current, topSell1mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(topSell5mSellLotsByPriceRef.current, topSell5mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(topSell15mSellLotsByPriceRef.current, topSell15mRef.current, symbolKey, t.price, t.lot);
                    applyTopBuyDelta(sessionSellLotsByPriceRef.current, sessionTopSellRef.current, symbolKey, t.price, t.lot);
                }
            }
        }

        if (newTrades.length === 0) return 0;
        recentTradesBuffer.current.push(...newTrades);

        if (persistEnabledRef.current) {
            const pq = persistQueueRef.current;
            for (let i = 0; i < newTrades.length; i++) {
                const t = newTrades[i];
                pq.push({
                    sessionId: sessionIdRef.current,
                    observedAt: t.observedAt,
                    stockSymbol: t.symbol,
                    price: t.price,
                    lot: t.lot,
                    action: t.side,
                });
            }
        }

        receivedTradesRef.current += newTrades.length;
        lastAcceptedTradeAtRef.current = now;
        lastActivityRef.current = now;
        return newTrades.length;
    }, [drainQueue, mergeTradeIntoCluster, applyTopBuyDelta]);

    // ── V2 UNIFIED TICK LOOP ──────────────────────────────────
    // Key changes vs v1:
    // - showValue read from ref → no dependency, no interval teardown on toggle
    // - structural equality check → skip setState for unchanged windows
    // - signal derivation throttled to every ~2s (SIGNAL_EVERY_N = 20)
    // - symbolColors stabilized via deep-equal check
    // - tradeHistory uses fixed ring buffer
    useEffect(() => {
        if (!isPlaying) return;

        const TICK_MS = 100;
        const RANKING_EVERY_N_TICKS = 5;   // ranking every 500ms
        const SIGNAL_EVERY_N_TICKS = 20;   // signals every 2s (was every 500ms)
        let tickCount = 0;
        let signalTickCount = 0;

        const interval = setInterval(() => {
            // Phase 1: Always drain + ingest
            ingestFromQueue();

            tickCount++;
            if (tickCount < RANKING_EVERY_N_TICKS) return;
            tickCount = 0;
            signalTickCount++;

            const now = Date.now();
            const inactiveSeconds = (now - lastActivityRef.current) / 1000;
            if (inactiveSeconds > 60) return;

            // V2: read showValue from ref instead of closure
            const showValue = showValueRef.current;

            const prunedTrades1m = pruneWindow(window1m.current, now - 60 * 1000);
            const prunedTrades5m = pruneWindow(window5m.current, now - 5 * 60 * 1000);
            const prunedTrades15m = pruneWindow(window15m.current, now - 15 * 60 * 1000);

            for (let i = 0; i < prunedTrades1m.length; i++) {
                const t = prunedTrades1m[i];
                const sk = normalizeSymbolKey(t.symbol);
                if (t.side === "BUY") applyTopBuyDelta(topBuy1mBuyLotsByPriceRef.current, topBuy1mRef.current, sk, t.price, -t.lot);
                else if (t.side === "SELL") applyTopBuyDelta(topSell1mSellLotsByPriceRef.current, topSell1mRef.current, sk, t.price, -t.lot);
            }
            for (let i = 0; i < prunedTrades5m.length; i++) {
                const t = prunedTrades5m[i];
                const sk = normalizeSymbolKey(t.symbol);
                if (t.side === "BUY") applyTopBuyDelta(topBuy5mBuyLotsByPriceRef.current, topBuy5mRef.current, sk, t.price, -t.lot);
                else if (t.side === "SELL") applyTopBuyDelta(topSell5mSellLotsByPriceRef.current, topSell5mRef.current, sk, t.price, -t.lot);
            }
            for (let i = 0; i < prunedTrades15m.length; i++) {
                const t = prunedTrades15m[i];
                const sk = normalizeSymbolKey(t.symbol);
                if (t.side === "BUY") applyTopBuyDelta(topBuy15mBuyLotsByPriceRef.current, topBuy15mRef.current, sk, t.price, -t.lot);
                else if (t.side === "SELL") applyTopBuyDelta(topSell15mSellLotsByPriceRef.current, topSell15mRef.current, sk, t.price, -t.lot);
            }

            pruneFlowWindow(flowWindow1m.current, now - 60 * 1000);
            pruneFlowWindow(flowWindow5m.current, now - 5 * 60 * 1000);
            pruneFlowWindow(flowWindow15m.current, now - 15 * 60 * 1000);
            flushStaleClusters(now);

            const rawStats1m = getTop50(window1m.current.stats, showValue);
            const rawStats5m = getTop50(window5m.current.stats, showValue);
            const newStats15m = getTop50(window15m.current.stats, showValue);

            const buildStat = (
                stat: RankingStats,
                topBuyRef: typeof topBuy1mRef,
                topSellRef: typeof topSell1mRef,
                buyLotsByPriceRef: typeof topBuy1mBuyLotsByPriceRef,
                sellLotsByPriceRef: typeof topSell1mSellLotsByPriceRef,
                flowWindowRef?: typeof flowWindow1m
            ) => {
                const currentPrice = latestPriceRef.current[stat.symbol] ?? stat.lastPrice;
                const windowCutoff = flowWindowRef
                    ? now - (flowWindowRef === flowWindow1m ? 60 * 1000 : flowWindowRef === flowWindow5m ? 5 * 60 * 1000 : 15 * 60 * 1000)
                    : null;
                const persistedFlow = flowWindowRef
                    ? (flowWindowRef.current.stats[stat.symbol] ?? EMPTY_SESSION_FLOW)
                    : EMPTY_SESSION_FLOW;
                const previewFlow = getLiveFlowPreviewForSymbol(stat.symbol, windowCutoff);
                const flow = mergeSessionFlowStats(persistedFlow, previewFlow);
                const sk = normalizeSymbolKey(stat.symbol);
                const topBuy = topBuyRef.current[sk];
                const topSell = topSellRef.current[sk];
                const priceMapBuy = buyLotsByPriceRef.current[sk];
                const priceMapSell = sellLotsByPriceRef.current[sk];
                const buyLotsAtCurrent = priceMapBuy?.get(currentPrice) ?? 0;
                const sellLotsAtCurrent = priceMapSell?.get(currentPrice) ?? 0;

                return {
                    ...stat,
                    lastPrice: currentPrice,
                    topBuyPrice: topBuy?.price ?? 0,
                    topBuyLots: topBuy?.lots ?? 0,
                    topSellPrice: topSell?.price ?? 0,
                    topSellLots: topSell?.lots ?? 0,
                    currentPriceNetLots: buyLotsAtCurrent - sellLotsAtCurrent,
                    currentPriceBuyLots: buyLotsAtCurrent,
                    currentPriceSellLots: sellLotsAtCurrent,
                    ...flow,
                    ...getFlowPercentages(flow),
                };
            };

            const newStats1m = rawStats1m.map(s => buildStat(s, topBuy1mRef, topSell1mRef, topBuy1mBuyLotsByPriceRef, topSell1mSellLotsByPriceRef, flowWindow1m));
            const newStats5m = rawStats5m.map(s => buildStat(s, topBuy5mRef, topSell5mRef, topBuy5mBuyLotsByPriceRef, topSell5mSellLotsByPriceRef, flowWindow5m));
            const newStats15mWithPrice = newStats15m.map(s => buildStat(s, topBuy15mRef, topSell15mRef, topBuy15mBuyLotsByPriceRef, topSell15mSellLotsByPriceRef, flowWindow15m));

            const rawSessionStats = getTop50(sessionStatsRef.current, showValue);
            const currentTopSymbols = new Set(rawSessionStats.map(s => s.symbol));
            Object.keys(sessionEntryTimes.current).forEach(sym => { if (!currentTopSymbols.has(sym)) delete sessionEntryTimes.current[sym]; });

            const statsWithDuration = rawSessionStats.map(stat => {
                if (!sessionEntryTimes.current[stat.symbol]) sessionEntryTimes.current[stat.symbol] = now;
                const diff = Math.floor((now - sessionEntryTimes.current[stat.symbol]) / 1000);
                let durationStr = "";
                if (diff < 60) durationStr = `${diff}s`;
                else if (diff < 3600) durationStr = `${Math.floor(diff / 60)}m ${diff % 60}s`;
                else durationStr = `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;

                const flow = sessionFlowRef.current[stat.symbol] ?? EMPTY_SESSION_FLOW;
                const previewFlow = getLiveFlowPreviewForSymbol(stat.symbol, null);
                const mergedFlow = mergeSessionFlowStats(flow, previewFlow);
                const sk = normalizeSymbolKey(stat.symbol);
                const topBuy = sessionTopBuyRef.current[sk];
                const topSell = sessionTopSellRef.current[sk];
                const currentPrice = latestPriceRef.current[stat.symbol] ?? stat.lastPrice;
                const priceMapBuy = sessionBuyLotsByPriceRef.current[sk];
                const priceMapSell = sessionSellLotsByPriceRef.current[sk];
                const buyLotsAtCurrent = priceMapBuy?.get(currentPrice) ?? 0;
                const sellLotsAtCurrent = priceMapSell?.get(currentPrice) ?? 0;

                return {
                    ...stat,
                    lastPrice: currentPrice,
                    topBuyPrice: topBuy?.price ?? 0,
                    topBuyLots: topBuy?.lots ?? 0,
                    topSellPrice: topSell?.price ?? 0,
                    topSellLots: topSell?.lots ?? 0,
                    currentPriceNetLots: buyLotsAtCurrent - sellLotsAtCurrent,
                    currentPriceBuyLots: buyLotsAtCurrent,
                    currentPriceSellLots: sellLotsAtCurrent,
                    ...mergedFlow,
                    ...getFlowPercentages(mergedFlow),
                    duration: durationStr,
                };
            });

            // V2: Build symbolColors and check if changed
            const currentColors: Record<string, string> = {};
            const set1m = new Set(newStats1m.map(s => s.symbol));
            const set5m = new Set(newStats5m.map(s => s.symbol));
            const set15m = new Set(newStats15mWithPrice.map(s => s.symbol));
            [...set1m, ...set5m, ...set15m, ...statsWithDuration.map(s => s.symbol)].forEach(sym => {
                if (set1m.has(sym)) currentColors[sym] = "bg-gradient-to-r from-emerald-500/20 to-transparent";
                else if (set5m.has(sym)) currentColors[sym] = "bg-gradient-to-r from-yellow-400/20 dark:from-yellow-500/20 to-transparent";
                else if (set15m.has(sym)) currentColors[sym] = "bg-gradient-to-r from-red-500/20 to-transparent";
                else currentColors[sym] = "bg-gradient-to-r from-red-500/10 to-transparent";
            });

            // V2: Fingerprint comparison — skip setState if data unchanged
            const newFp1m = rankingFingerprint(newStats1m);
            const newFp5m = rankingFingerprint(newStats5m);
            const newFp15m = rankingFingerprint(newStats15mWithPrice);
            const newFpSession = rankingFingerprint(statsWithDuration);

            startTransition(() => {
                // Only update ranking state if fingerprint changed
                if (newFp1m !== fp1mRef.current) { fp1mRef.current = newFp1m; setStats1m(newStats1m); }
                if (newFp5m !== fp5mRef.current) { fp5mRef.current = newFp5m; setStats5m(newStats5m); }
                if (newFp15m !== fp15mRef.current) { fp15mRef.current = newFp15m; setStats15m(newStats15mWithPrice); }
                if (newFpSession !== fpSessionRef.current) { fpSessionRef.current = newFpSession; setStatsSession(statsWithDuration); }

                // V2: Stabilize symbolColors reference
                if (!colorsEqual(currentColors, prevSymbolColorsRef.current)) {
                    prevSymbolColorsRef.current = currentColors;
                    setSymbolColors(currentColors);
                }

                setReceivedTrades(receivedTradesRef.current);
                setTapeNow(now);
                setTapeDiagnostics({
                    ...getDiagnostics(),
                    rowsWithoutData: rowsWithoutDataRef.current,
                    parserRejects: parserRejectsRef.current,
                    lastAcceptedTradeAt: lastAcceptedTradeAtRef.current,
                });
                setPendingPersistCount(persistQueueRef.current.length);

                // V2: Ring buffer for trade history — no intermediate array allocation
                if (recentTradesBuffer.current.length > 0) {
                    const newItems = recentTradesBuffer.current;
                    recentTradesBuffer.current = [];
                    setTradeHistory(prev => ringPush(prev, newItems));
                }

                // V2: Signal derivation throttled — every ~2s instead of every 500ms
                if (signalTickCount >= SIGNAL_EVERY_N_TICKS / RANKING_EVERY_N_TICKS) {
                    signalTickCount = 0;
                    const snap = deriveNetPressureSignals({
                        stats1m: newStats1m,
                        stats5m: newStats5m,
                        stats15m: newStats15mWithPrice,
                        statsSession: statsWithDuration,
                        previousCloseMap: previousCloseMapRef.current,
                        dailySetupMap: dailySetupMapRef.current,
                        intradayTradeMap: intradayTradeSummaryRef.current,
                    });
                    setSignalSnapshot(snap);
                }
            });
        }, TICK_MS);

        return () => clearInterval(interval);
    // V2: showValue removed from deps — read from ref inside interval
    }, [isPlaying, ingestFromQueue, applyTopBuyDelta, flushStaleClusters, getLiveFlowPreviewForSymbol, getDiagnostics]);

    const flushPersistQueue = useCallback(async () => {
        if (persistFlushLockRef.current || persistQueueRef.current.length === 0) {
            return;
        }

        persistFlushLockRef.current = true;
        setFlushInFlight(true);

        try {
            let batchesProcessed = 0;

            while (
                persistQueueRef.current.length > 0 &&
                batchesProcessed < MAX_PERSIST_BATCHES_PER_CYCLE
            ) {
                const queueLength = persistQueueRef.current.length;
                const firstItem = persistQueueRef.current[0];
                if (!firstItem) {
                    break;
                }

                const batchSize = resolvePersistBatchSize(queueLength);
                const batch: PersistQueueItem[] = [];
                while (
                    batch.length < batchSize &&
                    persistQueueRef.current.length > 0
                ) {
                    const nextItem = persistQueueRef.current[0];
                    if (!nextItem || nextItem.sessionId !== firstItem.sessionId) {
                        break;
                    }
                    batch.push(persistQueueRef.current.shift() as PersistQueueItem);
                }

                if (batch.length === 0) {
                    break;
                }

                try {
                    const response = await fetch("/api/analysis/net-pressure/ingest", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            sessionId: firstItem.sessionId,
                            source: "stockbit_ws",
                            trades: batch.map((item) => ({
                                observedAt: item.observedAt,
                                stockSymbol: item.stockSymbol,
                                price: item.price,
                                lot: item.lot,
                                action: item.action,
                            })),
                        }),
                    });
                    if (!response.ok) {
                        throw new Error(`Persist gagal (${response.status})`);
                    }

                    const payload = await response.json();
                    const inserted = Number(payload?.inserted);
                    const persistedCount =
                        Number.isFinite(inserted) && inserted >= 0
                            ? inserted
                            : batch.length;

                    batchesProcessed += 1;
                    startTransition(() => {
                        setPersistedTrades((count) => count + persistedCount);
                        setLastPersistAt(new Date().toISOString());
                        setPendingPersistCount(persistQueueRef.current.length);
                    });
                } catch {
                    persistQueueRef.current = batch.concat(persistQueueRef.current);
                    startTransition(() => {
                        setPersistErrors((count) => count + 1);
                        setPendingPersistCount(persistQueueRef.current.length);
                    });
                    break;
                }
            }
        } finally {
            persistFlushLockRef.current = false;
            setFlushInFlight(false);
        }
    }, []);

    useEffect(() => {
        const interval = setInterval(() => {
            void flushPersistQueue();
        }, PERSIST_FLUSH_INTERVAL_MS);

        return () => clearInterval(interval);
    }, [flushPersistQueue]);

    const tapeState = !isPlaying
        ? "STOPPED"
        : status === "ERROR"
            ? "ERROR"
            : status !== "OPEN"
                ? "CONNECTING"
                : !tapeDiagnostics.lastFrameAt
                    ? "WAITING"
                    : !tapeDiagnostics.lastAcceptedTradeAt
                        ? "WAITING"
                        : tapeNow - tapeDiagnostics.lastAcceptedTradeAt > 15_000
                            ? "STALE"
                            : "LIVE";

    return {
        stats1m, stats5m, stats15m, statsSession, symbolColors, tradeHistory,
        signalSnapshot,
        linerMap, previousCloseMap, isPlaying, handlePlayToggle, status, tapeState, tapeNow, tapeDiagnostics,
        persistEnabled, setPersistEnabled, elapsedLabel, receivedTrades,
        wsKeyReady: !!websocketKey,
        persistedTrades, persistErrors, pendingPersistCount, lastPersistAt, flushInFlight,
        setShowValue,
    };
}
