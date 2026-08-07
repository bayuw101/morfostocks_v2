import { isLiveMarketSymbol } from "@/features/net-pressure/live/market-symbol";

export type LiveMarketDepthLevel = {
  price: number;
  orders: number;
  /** Displayed volume in shares. Convert to IDX lots with `volume / 100`. */
  volume: number;
};

export type MarketMessageTiming = {
  sourceTimestampRaw?: string;
  serverTimestampRaw?: string;
  receivedAt?: number;
};

export type LiveMarketMessage =
  | {
      symbol: string;
      type: "TRADE";
      side?: "BUY" | "SELL";
      timestamp: number;
      sourceTimestampRaw?: string;
      serverTimestampRaw?: string;
      price?: number;
      volume?: number;
    }
  | {
      symbol: string;
      type: "DEPTH";
      side?: "BID" | "OFFER" | string;
      timestamp: number;
      sourceTimestampRaw?: string;
      serverTimestampRaw?: string;
      levels: LiveMarketDepthLevel[];
      calculatedTotalOrders: number;
      calculatedTotalVolume: number;
      declaredTotalOrders?: number;
      declaredTotalVolume?: number;
      aggregateConsistent?: boolean;
      snapshotIdentifierRaw?: string;
    }
  | {
      symbol: string;
      type: "UNKNOWN";
      timestamp: number;
      sourceTimestampRaw?: string;
      serverTimestampRaw?: string;
    };

function parseTimestamp(value?: string) {
  if (!value) {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveTimestamp(timing?: MarketMessageTiming) {
  return (
    parseTimestamp(timing?.sourceTimestampRaw) ??
    parseTimestamp(timing?.serverTimestampRaw) ??
    timing?.receivedAt ??
    Date.now()
  );
}

function parseDepthTrailer(value: string) {
  const match = /^(.*)-(\d+)&(\d+)$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const declaredTotalOrders = Number(match[2]);
  const declaredTotalVolume = Number(match[3]);
  if (!Number.isSafeInteger(declaredTotalOrders) || !Number.isSafeInteger(declaredTotalVolume)) {
    return null;
  }

  return {
    snapshotIdentifierRaw: match[1] || undefined,
    declaredTotalOrders,
    declaredTotalVolume,
  };
}

export class MarketDataParser {
  static parse(raw: string, timing?: MarketMessageTiming): LiveMarketMessage | null {
    if (!raw || typeof raw !== "string" || !raw.startsWith("#")) {
      return null;
    }

    const timestamp = resolveTimestamp(timing);
    const commonTiming = {
      timestamp,
      sourceTimestampRaw: timing?.sourceTimestampRaw,
      serverTimestampRaw: timing?.serverTimestampRaw,
    };
    const parts = raw.split("|");
    const type = parts[0];

    if (type === "#O") {
      if (parts.length < 4 || !isLiveMarketSymbol(parts[1])) {
        return null;
      }

      const symbol = parts[1];
      const side = parts[2];
      const levels: LiveMarketDepthLevel[] = [];
      let trailer: ReturnType<typeof parseDepthTrailer> = null;

      for (let index = 3; index < parts.length; index += 1) {
        const token = parts[index];
        const levelParts = token.split(";");

        if (levelParts.length === 3) {
          const price = Number(levelParts[0]);
          const orders = Number(levelParts[1]);
          const volume = Number(levelParts[2]);

          if (
            Number.isFinite(price) &&
            Number.isFinite(orders) &&
            Number.isFinite(volume) &&
            price > 0 &&
            orders >= 0 &&
            volume > 0
          ) {
            levels.push({ price, orders, volume });
          }
          continue;
        }

        trailer ??= parseDepthTrailer(token);
      }

      const calculatedTotalOrders = levels.reduce((sum, level) => sum + level.orders, 0);
      const calculatedTotalVolume = levels.reduce((sum, level) => sum + level.volume, 0);
      const aggregateConsistent = trailer
        ? trailer.declaredTotalOrders === calculatedTotalOrders &&
          trailer.declaredTotalVolume === calculatedTotalVolume
        : undefined;

      return {
        symbol,
        type: "DEPTH",
        side,
        ...commonTiming,
        levels,
        calculatedTotalOrders,
        calculatedTotalVolume,
        declaredTotalOrders: trailer?.declaredTotalOrders,
        declaredTotalVolume: trailer?.declaredTotalVolume,
        aggregateConsistent,
        snapshotIdentifierRaw: trailer?.snapshotIdentifierRaw,
      };
    }

    if (type !== "#T") {
      return {
        symbol: parts[1] || "UNKNOWN",
        type: "UNKNOWN",
        ...commonTiming,
      };
    }

    if (parts.length < 5 || !isLiveMarketSymbol(parts[1])) {
      return null;
    }

    const symbol = parts[1];
    const price = Number(parts[2]) || 0;
    const volume = Number(parts[3]) || 0;
    const side = parts[4] === "1" ? "BUY" : parts[4] === "2" ? "SELL" : undefined;

    return {
      symbol,
      type: "TRADE",
      side,
      ...commonTiming,
      price,
      volume,
    };
  }
}
