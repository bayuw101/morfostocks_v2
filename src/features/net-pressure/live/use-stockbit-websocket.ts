"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  StockbitProto,
  type DecodedMarketDataRow,
} from "@/features/net-pressure/live/stockbit-proto";

type ConnectionStatus = "CONNECTING" | "OPEN" | "CLOSING" | "CLOSED" | "ERROR";

type QueuedMarketDataRow = DecodedMarketDataRow & {
  timestamp: number;
};

export type StockbitWebSocketDiagnostics = {
  framesReceived: number;
  rowsDecoded: number;
  rowsQueued: number;
  decodeErrors: number;
  lastFrameAt: number | null;
  queueDepth: number;
};

const EMPTY_DIAGNOSTICS: StockbitWebSocketDiagnostics = {
  framesReceived: 0,
  rowsDecoded: 0,
  rowsQueued: 0,
  decodeErrors: 0,
  lastFrameAt: null,
  queueDepth: 0,
};

export function useStockbitWebSocket({
  token,
  defaultUrl = "wss://wss-jkt.trading.stockbit.com/ws",
  diagnostics = false,
}: {
  token: string;
  defaultUrl?: string;
  diagnostics?: boolean;
}) {
  const [url, setUrl] = useState(defaultUrl);
  const [status, setStatus] = useState<ConnectionStatus>("CLOSED");
  const socketRef = useRef<WebSocket | null>(null);
  const messageQueueRef = useRef<QueuedMarketDataRow[]>([]);
  const diagnosticsRef = useRef<StockbitWebSocketDiagnostics>({ ...EMPTY_DIAGNOSTICS });

  const queueDecoded = useCallback((buffer: ArrayBuffer, timestamp: number) => {
    const stats = diagnosticsRef.current;
    try {
      const decoded = StockbitProto.decodeMarketData(new Uint8Array(buffer), {
        includeRawPayloadHex: diagnostics,
      });
      stats.rowsDecoded += decoded.length;
      for (let index = 0; index < decoded.length; index += 1) {
        messageQueueRef.current.push({ ...decoded[index], timestamp });
      }
      stats.rowsQueued += decoded.length;
    } catch {
      stats.decodeErrors += 1;
    }
  }, [diagnostics]);

  const connect = useCallback(() => {
    if (!token || !url || socketRef.current?.readyState === WebSocket.OPEN) return;

    try {
      setStatus("CONNECTING");
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      socketRef.current = socket;

      socket.onopen = () => setStatus("OPEN");
      socket.onmessage = (event) => {
        const now = Date.now();
        diagnosticsRef.current.framesReceived += 1;
        diagnosticsRef.current.lastFrameAt = now;

        if (event.data instanceof ArrayBuffer) {
          queueDecoded(event.data, now);
        } else if (typeof event.data === "string") {
          messageQueueRef.current.push({ data: event.data, timestamp: now });
          diagnosticsRef.current.rowsDecoded += 1;
          diagnosticsRef.current.rowsQueued += 1;
        } else if (event.data instanceof Blob) {
          void event.data.arrayBuffer()
            .then((buffer) => queueDecoded(buffer, Date.now()))
            .catch(() => { diagnosticsRef.current.decodeErrors += 1; });
        }
      };
      socket.onclose = () => setStatus("CLOSED");
      socket.onerror = () => setStatus("ERROR");
    } catch {
      setStatus("ERROR");
    }
  }, [queueDecoded, token, url]);

  const disconnect = useCallback(() => {
    if (!socketRef.current) return;
    setStatus("CLOSING");
    socketRef.current.close();
    socketRef.current = null;
    setStatus("CLOSED");
  }, []);

  const sendMessage = useCallback((message: string | Uint8Array | ArrayBuffer) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(message);
  }, []);

  const drainQueue = useCallback(() => {
    const queue = messageQueueRef.current;
    if (queue.length === 0) return queue;
    messageQueueRef.current = [];
    return queue;
  }, []);

  const getDiagnostics = useCallback((): StockbitWebSocketDiagnostics => ({
    ...diagnosticsRef.current,
    queueDepth: messageQueueRef.current.length,
  }), []);

  useEffect(() => () => {
    socketRef.current?.close();
    socketRef.current = null;
  }, []);

  return {
    url,
    setUrl,
    status,
    connect,
    disconnect,
    sendMessage,
    drainQueue,
    getDiagnostics,
  };
}
