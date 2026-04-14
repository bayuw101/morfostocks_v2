"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { StockbitProto } from "@/features/net-pressure/live/stockbit-proto";

type ConnectionStatus = "CONNECTING" | "OPEN" | "CLOSING" | "CLOSED" | "ERROR";

export function useStockbitWebSocket({
  token,
  defaultUrl = "wss://wss-jkt.trading.stockbit.com/ws",
}: {
  token: string;
  defaultUrl?: string;
}) {
  const [url, setUrl] = useState(defaultUrl);
  const [status, setStatus] = useState<ConnectionStatus>("CLOSED");
  const socketRef = useRef<WebSocket | null>(null);

  // Lock-free message queue: WS pushes here, engine drains via drainQueue()
  // No React state involved — eliminates per-message re-renders and data loss
  const messageQueueRef = useRef<Array<Record<string, unknown>>>([]);

  const connect = useCallback(() => {
    if (!token || !url) {
      return;
    }

    if (socketRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    try {
      setStatus("CONNECTING");
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      socketRef.current = socket;

      socket.onopen = () => {
        setStatus("OPEN");
      };

      socket.onmessage = (event) => {
        const now = Date.now();
        try {
          if (event.data instanceof ArrayBuffer) {
            const buffer = new Uint8Array(event.data);
            const decoded = StockbitProto.decodeMarketData(buffer);
            if (decoded.length > 0) {
              const queue = messageQueueRef.current;
              for (let i = 0; i < decoded.length; i++) {
                queue.push({ ...decoded[i], timestamp: now });
              }
            }
          } else if (typeof event.data === "string") {
            messageQueueRef.current.push({ data: event.data, timestamp: now });
          } else if (event.data instanceof Blob) {
            event.data.arrayBuffer().then((ab) => {
              const ts = Date.now();
              const buffer = new Uint8Array(ab);
              const decoded = StockbitProto.decodeMarketData(buffer);
              if (decoded.length > 0) {
                const queue = messageQueueRef.current;
                for (let i = 0; i < decoded.length; i++) {
                  queue.push({ ...decoded[i], timestamp: ts });
                }
              }
            });
          }
        } catch {
          // Silently drop malformed frames — don't pollute the queue
        }
      };

      socket.onclose = () => {
        setStatus("CLOSED");
      };

      socket.onerror = () => {
        setStatus("ERROR");
      };
    } catch {
      setStatus("ERROR");
    }
  }, [token, url]);

  const disconnect = useCallback(() => {
    if (!socketRef.current) {
      return;
    }

    setStatus("CLOSING");
    socketRef.current.close();
    socketRef.current = null;
    setStatus("CLOSED");
  }, []);

  const sendMessage = useCallback((message: string | Uint8Array | ArrayBuffer) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(message);
    }
  }, []);

  // Drain all queued messages — returns the batch and clears the queue.
  // O(1) swap instead of splice/copy.
  const drainQueue = useCallback(() => {
    const queue = messageQueueRef.current;
    if (queue.length === 0) return queue; // return same empty array — no alloc
    messageQueueRef.current = [];
    return queue;
  }, []);

  useEffect(() => {
    return () => {
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  return {
    url,
    setUrl,
    status,
    connect,
    disconnect,
    sendMessage,
    drainQueue,
  };
}
