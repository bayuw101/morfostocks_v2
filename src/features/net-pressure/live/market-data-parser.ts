export type LiveMarketDepthLevel = {
  price: number;
  orders: number;
  volume: number;
};

export type LiveMarketMessage =
  | {
      symbol: string;
      type: "TRADE";
      side?: "BUY" | "SELL";
      timestamp: number;
      price?: number;
      volume?: number;
    }
  | {
      symbol: string;
      type: "DEPTH";
      side?: "BID" | "OFFER" | string;
      timestamp: number;
      levels: LiveMarketDepthLevel[];
    }
  | {
      symbol: string;
      type: "UNKNOWN";
      timestamp: number;
    };

export class MarketDataParser {
  static parse(raw: string): LiveMarketMessage | null {
    if (!raw || typeof raw !== "string" || !raw.startsWith("#")) {
      return null;
    }

    const parts = raw.split("|");
    const type = parts[0];

    if (type === "#O") {
      if (parts.length < 4) {
        return {
          symbol: parts[1] || "UNKNOWN",
          type: "UNKNOWN",
          timestamp: Date.now(),
        };
      }

      const symbol = parts[1];
      const side = parts[2];
      const levels: LiveMarketDepthLevel[] = [];

      for (let index = 3; index < parts.length; index += 1) {
        const [priceRaw, ordersRaw, volumeRaw] = parts[index].split(";");
        const price = Number(priceRaw) || 0;
        const orders = Number(ordersRaw) || 0;
        const volume = Number(volumeRaw) || 0;

        if (price > 0 && volume > 0) {
          levels.push({ price, orders, volume });
        }
      }

      return {
        symbol,
        type: "DEPTH",
        side,
        timestamp: Date.now(),
        levels,
      };
    }

    if (type !== "#T" || parts.length < 5) {
      return {
        symbol: parts[1] || "UNKNOWN",
        type: "UNKNOWN",
        timestamp: Date.now(),
      };
    }

    const symbol = parts[1];
    const price = Number(parts[2]) || 0;
    const volume = Number(parts[3]) || 0;
    const side = parts[4] === "1" ? "BUY" : parts[4] === "2" ? "SELL" : undefined;

    return {
      symbol,
      type: "TRADE",
      side,
      timestamp: Date.now(),
      price,
      volume,
    };
  }
}
