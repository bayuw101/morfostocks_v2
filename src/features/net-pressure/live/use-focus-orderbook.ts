"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { getStockbitLoginTokenClaims } from "@/lib/stockbit-auth";
import { MarketDataParser } from "./market-data-parser";
import { StockbitProto } from "./stockbit-proto";
import { useStockbitWebSocket } from "./use-stockbit-websocket";
import type {
  FocusBookSnapshot,
  FocusDepthSideSnapshot,
} from "../components/net-pressure-book-confirmation";

const MAX_FOCUS_SYMBOLS = 4;
const PING_INTERVAL_MS = 16_000;

export type FocusOrderbookStatus = "IDLE" | "CONNECTING" | "LIVE" | "ERROR";

export function useFocusOrderbook({
  symbols,
  enabled,
}: {
  symbols: string[];
  enabled: boolean;
}) {
  const { ready, isAuthenticated, auth } = useStockbitAuth();
  const accessToken = auth?.login?.accessToken?.trim() ?? "";
  const claims = accessToken ? getStockbitLoginTokenClaims(accessToken) : null;
  const userId = claims ? String(claims.data.uid) : "";
  const [fetchedWebsocketKey, setFetchedWebsocketKey] = useState("");
  const websocketKey = auth?.websocket?.key ?? fetchedWebsocketKey;
  const [snapshots, setSnapshots] = useState<Record<string, FocusBookSnapshot>>({});
  const subscribedKeyRef = useRef("");
  const normalizedSymbols = useMemo(
    () => Array.from(new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))).slice(0, MAX_FOCUS_SYMBOLS),
    [symbols],
  );
  const symbolsKey = normalizedSymbols.join(",");
  const activeSymbolsRef = useRef(new Set(normalizedSymbols));
  const { status, connect, disconnect, sendMessage, drainQueue } = useStockbitWebSocket({
    token: accessToken,
  });

  useEffect(() => {
    activeSymbolsRef.current = new Set(normalizedSymbols);
  }, [normalizedSymbols]);

  useEffect(() => {
    if (!ready || !isAuthenticated || !accessToken || websocketKey || !enabled || normalizedSymbols.length === 0) {
      return;
    }

    let cancelled = false;
    const cachedKey = localStorage.getItem("sb_ws_key");
    const keyRequest = cachedKey
      ? Promise.resolve({ data: { key: cachedKey } })
      : fetch("/api/stockbit-auth/websocket-key", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then(async (response) => {
      const payload = await response.json().catch(() => null) as { data?: { key?: string } } | null;
      if (!response.ok) throw new Error("Websocket key unavailable");
      return payload;
    });
    void keyRequest.then((payload) => {
      if (!payload?.data?.key) {
        throw new Error("Websocket key unavailable");
      }
      if (!cancelled) {
        setFetchedWebsocketKey(payload.data.key);
        localStorage.setItem("sb_ws_key", payload.data.key);
      }
    }).catch(() => {
      if (!cancelled) setFetchedWebsocketKey("");
    });
    return () => { cancelled = true; };
  }, [accessToken, enabled, isAuthenticated, normalizedSymbols.length, ready, websocketKey]);

  useEffect(() => {
    if (enabled && normalizedSymbols.length > 0 && accessToken && status === "CLOSED") {
      connect();
    }
    if ((!enabled || normalizedSymbols.length === 0) && status !== "CLOSED") {
      disconnect();
      subscribedKeyRef.current = "";
    }
  }, [accessToken, connect, disconnect, enabled, normalizedSymbols.length, status]);

  useEffect(() => {
    if (status !== "OPEN" || !enabled || !userId || !websocketKey || !accessToken) {
      return;
    }
    sendMessage(StockbitProto.encodeAuth(userId, websocketKey, accessToken));
    sendMessage(StockbitProto.encodeBaseAuth(userId, websocketKey, accessToken));
    const timer = window.setInterval(() => sendMessage(StockbitProto.encodePing()), PING_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [accessToken, enabled, sendMessage, status, userId, websocketKey]);

  useEffect(() => {
    if (
      status !== "OPEN" || !enabled || !userId || !websocketKey || !accessToken ||
      normalizedSymbols.length === 0 || subscribedKeyRef.current === symbolsKey
    ) {
      return;
    }
    sendMessage(StockbitProto.encodeOrderbook(userId, normalizedSymbols, websocketKey, accessToken));
    subscribedKeyRef.current = symbolsKey;
  }, [accessToken, enabled, normalizedSymbols, sendMessage, status, symbolsKey, userId, websocketKey]);

  useEffect(() => {
    if (!enabled || normalizedSymbols.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      const batch = drainQueue();
      if (batch.length === 0) return;
      const updates: Array<{
        symbol: string;
        side: "bid" | "offer";
        snapshot: FocusDepthSideSnapshot;
      }> = [];

      for (const row of batch) {
        if (typeof row.data !== "string") continue;
        const parsed = MarketDataParser.parse(row.data, {
          sourceTimestampRaw: row.sourceTimestampRaw,
          serverTimestampRaw: row.serverTimestampRaw,
          receivedAt: row.timestamp,
        });
        if (!parsed || parsed.type !== "DEPTH") continue;
        const symbol = parsed.symbol.trim().toUpperCase();
        if (!activeSymbolsRef.current.has(symbol)) continue;
        const normalizedSide = parsed.side?.toUpperCase();
        if (normalizedSide !== "BID" && normalizedSide !== "OFFER") continue;
        updates.push({
          symbol,
          side: normalizedSide === "BID" ? "bid" : "offer",
          snapshot: {
            levels: parsed.levels.slice(0, 5),
            sourceTimestampRaw: parsed.sourceTimestampRaw,
            receivedAt: parsed.timestamp,
            aggregateConsistent: parsed.aggregateConsistent,
          },
        });
      }

      if (updates.length === 0) return;
      setSnapshots((current) => {
        const next = { ...current };
        for (const update of updates) {
          const existing = next[update.symbol] ?? {
            symbol: update.symbol,
            bid: null,
            offer: null,
            previousBid: null,
            previousOffer: null,
            updateCount: 0,
          };
          next[update.symbol] = {
            ...existing,
            [update.side === "bid" ? "previousBid" : "previousOffer"]: existing[update.side],
            [update.side]: update.snapshot,
            updateCount: existing.updateCount + 1,
          };
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [drainQueue, enabled, normalizedSymbols.length]);

  const reset = useCallback(() => {
    setSnapshots({});
    subscribedKeyRef.current = "";
  }, []);

  const focusStatus: FocusOrderbookStatus = !enabled || normalizedSymbols.length === 0
    ? "IDLE"
    : status === "OPEN"
      ? "LIVE"
      : status === "ERROR"
        ? "ERROR"
        : "CONNECTING";

  return {
    snapshots,
    status: focusStatus,
    symbols: normalizedSymbols,
    reset,
  };
}
