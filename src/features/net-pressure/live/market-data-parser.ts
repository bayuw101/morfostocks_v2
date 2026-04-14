export type LiveMarketTrade = {
  symbol: string;
  type: "TRADE" | "UNKNOWN";
  side?: "BUY" | "SELL";
  timestamp: number;
  price?: number;
  volume?: number;
};

export class MarketDataParser {
  static parse(raw: string): LiveMarketTrade | null {
    if (!raw || typeof raw !== "string" || !raw.startsWith("#")) {
      return null;
    }

    const parts = raw.split("|");
    const type = parts[0];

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
