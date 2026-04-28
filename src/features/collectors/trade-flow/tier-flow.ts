import {
  buildStockbitHeaders,
  fetchWithRetryOrThrow,
  getStockbitApiBase,
} from "@/features/collectors/shared/stockbit-collector";
import {
  classifyTradeFlowZone,
  createFallbackLiquidityProfile,
  type TradeFlowLiquidityProfile,
  type TradeFlowZoneKey,
} from "@/features/collectors/trade-flow/adaptive-liquidity";
import type {
  BigplayerRetailDirection,
  DailyTradeFlowEntry,
  RunningTradeApiResponse,
  RunningTradeRaw,
  TierAggregated,
  TierDefinition,
  TierId,
  TierSideAggregated,
  TierSideBrokerDetail,
  TradeFlowSessionScope,
  TradeSequence,
  ZoneAggregated,
} from "@/features/collectors/trade-flow/tier-flow-types";

const PAGE_LIMIT = 100;
const TRADE_FLOW_CORE_START = "09:00:00";
const TRADE_FLOW_CLOSING_START = "15:50:00";

function parseNumberFromString(input: string): number {
  if (!input) {
    return 0;
  }

  return Number(input.replaceAll(",", "").trim()) || 0;
}

function parseBrokerCode(raw: string): string {
  if (!raw) {
    return "";
  }

  const trimmed = raw.trim();
  const firstPart = trimmed.split(" ")[0] ?? "";
  return firstPart.toUpperCase();
}

function buildRunningTradeUrl(params: {
  symbol: string;
  date: string;
  tradeNumber?: string;
}) {
  const url = new URL(`${getStockbitApiBase()}/order-trade/running-trade`);
  url.searchParams.set("sort", "DESC");
  url.searchParams.set("limit", String(PAGE_LIMIT));
  url.searchParams.set("order_by", "RUNNING_TRADE_ORDER_BY_TIME");
  url.searchParams.append("symbols[]", params.symbol);
  url.searchParams.set("action_type", "RUNNING_TRADE_ACTION_TYPE_ALL");
  url.searchParams.set("date", params.date);

  if (params.tradeNumber) {
    url.searchParams.set("trade_number", params.tradeNumber);
  }

  return url.toString();
}

export async function fetchAllRunningTradesForDate(params: {
  symbol: string;
  date: string;
  token: string;
  fetchImpl?: typeof fetch;
  onProgress?: (tradeNumber: string, totalTradesFetched: number) => void;
}): Promise<RunningTradeRaw[]> {
  const allTrades: RunningTradeRaw[] = [];
  const fetchImpl = params.fetchImpl ?? fetch;
  let tradeNumber: string | undefined;
  let safetyCounter = 0;

  while (true) {
    const response = await fetchWithRetryOrThrow(
      buildRunningTradeUrl({
        symbol: params.symbol,
        date: params.date,
        tradeNumber,
      }),
      {
        headers: buildStockbitHeaders(params.token),
        cache: "no-store",
      },
      fetchImpl,
      tradeNumber
        ? `Trade Flow fetch failed for ${params.symbol} ${params.date} after cursor ${tradeNumber}.`
        : `Trade Flow fetch failed for ${params.symbol} ${params.date}.`,
    );

    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid Stockbit token (Unauthorized)");
    }

    const json = (await response.json()) as RunningTradeApiResponse;
    const chunk = json.data?.running_trade ?? [];

    if (chunk.length === 0) {
      break;
    }

    allTrades.push(...chunk);

    const last = chunk.at(-1);
    if (!last?.trade_number) {
      break;
    }

    if (tradeNumber === last.trade_number) {
      break;
    }

    tradeNumber = last.trade_number;
    params.onProgress?.(tradeNumber, allTrades.length);
    safetyCounter += 1;

    if (safetyCounter > 10_000) {
      break;
    }
  }

  return allTrades;
}

export function groupConsecutiveTrades(
  trades: RunningTradeRaw[],
  date: string,
  mode: "AGGRESSIVE" | "PASSIVE",
): TradeSequence[] {
  const sequences: TradeSequence[] = [];
  if (trades.length === 0) {
    return sequences;
  }

  let currentSequence: TradeSequence | null = null;

  for (const trade of trades) {
    const price = parseNumberFromString(trade.price);
    const lot = parseNumberFromString(trade.lot);
    const value = lot * price * 100;

    const aggressorBroker =
      trade.action === "buy" ? parseBrokerCode(trade.buyer) : parseBrokerCode(trade.seller);
    const counterBroker =
      trade.action === "buy" ? parseBrokerCode(trade.seller) : parseBrokerCode(trade.buyer);

    const keyBroker = mode === "AGGRESSIVE" ? aggressorBroker : counterBroker;

    if (
      !currentSequence ||
      currentSequence.action !== trade.action ||
      (mode === "AGGRESSIVE"
        ? currentSequence.aggressorBroker !== keyBroker
        : currentSequence.counterBroker !== keyBroker)
    ) {
      if (currentSequence) {
        sequences.push(currentSequence);
      }

      currentSequence = {
        date,
        time: trade.time,
        code: trade.code,
        price,
        action: trade.action,
        sequenceLot: lot,
        sequenceValue: value,
        aggressorBroker,
        counterBroker,
        buyerRaw: trade.buyer,
        sellerRaw: trade.seller,
        tradeNumbers: [trade.trade_number],
      };
    } else {
      currentSequence.sequenceLot += lot;
      currentSequence.sequenceValue += value;
      currentSequence.tradeNumbers.push(trade.trade_number);

      if (mode === "AGGRESSIVE") {
        if (
          currentSequence.counterBroker !== "MIXED" &&
          currentSequence.counterBroker !== counterBroker
        ) {
          currentSequence.counterBroker = "MIXED";
        }
      } else if (
        currentSequence.aggressorBroker !== "MIXED" &&
        currentSequence.aggressorBroker !== aggressorBroker
      ) {
        currentSequence.aggressorBroker = "MIXED";
      }
    }
  }

  if (currentSequence) {
    sequences.push(currentSequence);
  }

  return sequences;
}

function buildEmptyTierSide(): TierSideAggregated {
  return {
    frequency: 0,
    value: 0,
    lot: 0,
    brokers: [],
    details: [],
  };
}

function aggregateTierSide(
  sequences: TradeSequence[],
  mode: "AGGRESSIVE" | "PASSIVE",
): TierSideAggregated {
  if (sequences.length === 0) {
    return buildEmptyTierSide();
  }

  let totalValue = 0;
  let totalLot = 0;
  const brokerMap = new Map<string, { frequency: number; value: number; lot: number }>();

  for (const sequence of sequences) {
    totalValue += sequence.sequenceValue;
    totalLot += sequence.sequenceLot;

    const broker =
      (mode === "AGGRESSIVE" ? sequence.aggressorBroker : sequence.counterBroker) || "UNKNOWN";
    const current = brokerMap.get(broker) ?? { frequency: 0, value: 0, lot: 0 };
    current.frequency += 1;
    current.value += sequence.sequenceValue;
    current.lot += sequence.sequenceLot;
    brokerMap.set(broker, current);
  }

  const brokers = Array.from(brokerMap.keys()).sort();
  const details: TierSideBrokerDetail[] = Array.from(brokerMap.entries())
    .map(([broker, info]) => ({
      broker,
      frequency: info.frequency,
      value: info.value,
      lot: info.lot,
    }))
    .sort((left, right) => right.value - left.value);

  return {
    frequency: sequences.length,
    value: totalValue,
    lot: totalLot,
    brokers,
    details,
  };
}

function aggregateTier(
  aggressiveSequences: TradeSequence[],
  passiveSequences: TradeSequence[],
): TierAggregated {
  const aggressiveBuy = aggressiveSequences.filter((sequence) => sequence.action === "buy");
  const aggressiveSell = aggressiveSequences.filter((sequence) => sequence.action === "sell");
  const passiveBuy = passiveSequences.filter((sequence) => sequence.action === "sell");
  const passiveSell = passiveSequences.filter((sequence) => sequence.action === "buy");

  const aggressive_buy = aggregateTierSide(aggressiveBuy, "AGGRESSIVE");
  const aggressive_sell = aggregateTierSide(aggressiveSell, "AGGRESSIVE");
  const passive_buy = aggregateTierSide(passiveBuy, "PASSIVE");
  const passive_sell = aggregateTierSide(passiveSell, "PASSIVE");

  const totalBuyValue = aggressive_buy.value + passive_buy.value;
  const totalSellValue = aggressive_sell.value + passive_sell.value;
  const totalBuyLot = aggressive_buy.lot + passive_buy.lot;
  const totalSellLot = aggressive_sell.lot + passive_sell.lot;
  const netValue = totalBuyValue - totalSellValue;
  const netLot = totalBuyLot - totalSellLot;

  let netDirection: "BUY" | "SELL" | "NEUTRAL" = "NEUTRAL";
  if (netValue > 0) {
    netDirection = "BUY";
  } else if (netValue < 0) {
    netDirection = "SELL";
  }

  return {
    aggressive_buy,
    aggressive_sell,
    passive_buy,
    passive_sell,
    net_value: netValue,
    net_lot: netLot,
    net_direction: netDirection,
  };
}

const TIER_DEFINITIONS: TierDefinition[] = [
  { id: "T1", label: "Ultra Whale", min: 5_000_000_000, max: null, reason: "Largest flow" },
  { id: "T2", label: "Mega Whale", min: 2_000_000_000, max: 5_000_000_000, reason: "Very large flow" },
  { id: "T3", label: "Major Insto", min: 1_000_000_000, max: 2_000_000_000, reason: "Institutional flow" },
  { id: "T4", label: "Big Insto", min: 500_000_000, max: 1_000_000_000, reason: "Large institutional flow" },
  { id: "T5", label: "Mid Insto", min: 200_000_000, max: 500_000_000, reason: "Mid-sized flow" },
  { id: "T6", label: "Strong Player", min: 100_000_000, max: 200_000_000, reason: "Strong participant" },
  { id: "T7", label: "Active Retail", min: 50_000_000, max: 100_000_000, reason: "Large retail" },
  { id: "T8", label: "Medium Retail", min: 10_000_000, max: 50_000_000, reason: "Typical retail" },
  { id: "T9", label: "Micro Retail", min: 1_000_000, max: 10_000_000, reason: "Small retail" },
  { id: "T10", label: "Small Retail", min: 0, max: 1_000_000, reason: "Lot-driven retail" },
];

const BIGPLAYER_TIERS: TierId[] = ["T1", "T2", "T3", "T4"];
const TRANSITION_TIERS: TierId[] = ["T5", "T6"];

function resolveTierDefinition(sequenceValue: number) {
  return (
    TIER_DEFINITIONS.find((definition) => {
      const geMin = sequenceValue >= definition.min;
      const ltMax = definition.max === null ? true : sequenceValue < definition.max;
      return geMin && ltMax;
    }) ?? TIER_DEFINITIONS.at(-1)
  );
}

function resolveStaticZoneFromTier(tierId: TierId): TradeFlowZoneKey {
  if (BIGPLAYER_TIERS.includes(tierId)) {
    return "bigplayer";
  }

  if (TRANSITION_TIERS.includes(tierId)) {
    return "transition";
  }

  return "retail";
}

function resolveZoneForSequence(
  sequenceValue: number,
  tierId: TierId,
  profile: TradeFlowLiquidityProfile,
): TradeFlowZoneKey {
  if (profile.zoneModel !== "adaptive_liquidity_v1") {
    return resolveStaticZoneFromTier(tierId);
  }

  return classifyTradeFlowZone(sequenceValue, profile);
}

function aggregateZoneFromSequences(params: {
  aggressiveSequences: Array<{ sequence: TradeSequence; tierId: TierId }>;
  passiveSequences: Array<{ sequence: TradeSequence; tierId: TierId }>;
}): ZoneAggregated {
  const tierIds = Array.from(
    new Set(
      [...params.aggressiveSequences, ...params.passiveSequences].map((entry) => entry.tierId),
    ),
  ).sort((left, right) => Number(left.slice(1)) - Number(right.slice(1))) as TierId[];

  const aggressiveBuy = params.aggressiveSequences
    .filter((entry) => entry.sequence.action === "buy")
    .map((entry) => entry.sequence);
  const aggressiveSell = params.aggressiveSequences
    .filter((entry) => entry.sequence.action === "sell")
    .map((entry) => entry.sequence);
  const passiveBuy = params.passiveSequences
    .filter((entry) => entry.sequence.action === "sell")
    .map((entry) => entry.sequence);
  const passiveSell = params.passiveSequences
    .filter((entry) => entry.sequence.action === "buy")
    .map((entry) => entry.sequence);

  const aggressiveBuySide = aggregateTierSide(aggressiveBuy, "AGGRESSIVE");
  const aggressiveSellSide = aggregateTierSide(aggressiveSell, "AGGRESSIVE");
  const passiveBuySide = aggregateTierSide(passiveBuy, "PASSIVE");
  const passiveSellSide = aggregateTierSide(passiveSell, "PASSIVE");

  return {
    tiers: tierIds,
    aggressive_buy_frequency: aggressiveBuySide.frequency,
    aggressive_buy_value: aggressiveBuySide.value,
    aggressive_sell_frequency: aggressiveSellSide.frequency,
    aggressive_sell_value: aggressiveSellSide.value,
    passive_buy_frequency: passiveBuySide.frequency,
    passive_buy_value: passiveBuySide.value,
    passive_sell_frequency: passiveSellSide.frequency,
    passive_sell_value: passiveSellSide.value,
    aggressive_buy_lot: aggressiveBuySide.lot,
    aggressive_sell_lot: aggressiveSellSide.lot,
    passive_buy_lot: passiveBuySide.lot,
    passive_sell_lot: passiveSellSide.lot,
    net_value:
      aggressiveBuySide.value + passiveBuySide.value - aggressiveSellSide.value - passiveSellSide.value,
    net_lot:
      aggressiveBuySide.lot + passiveBuySide.lot - aggressiveSellSide.lot - passiveSellSide.lot,
    aggressive_buy_details: aggressiveBuySide.details,
    aggressive_sell_details: aggressiveSellSide.details,
    passive_buy_details: passiveBuySide.details,
    passive_sell_details: passiveSellSide.details,
  };
}

function isRegularBoardTrade(trade: RunningTradeRaw) {
  return trade.market_board === "RG";
}

function selectTradesForSessionScope(
  rawTrades: RunningTradeRaw[],
  sessionScope: TradeFlowSessionScope,
) {
  return rawTrades.filter((trade) => {
    if (!isRegularBoardTrade(trade)) {
      return false;
    }

    if (sessionScope === "full_day") {
      return true;
    }

    if (sessionScope === "closing") {
      return trade.time >= TRADE_FLOW_CLOSING_START;
    }

    return trade.time >= TRADE_FLOW_CORE_START && trade.time < TRADE_FLOW_CLOSING_START;
  });
}

function buildDailyEntryFromTrades(
  symbol: string,
  date: string,
  regularBoardTrades: RunningTradeRaw[],
  liquidityProfile?: TradeFlowLiquidityProfile,
): DailyTradeFlowEntry {
  const aggressiveSequences = groupConsecutiveTrades(regularBoardTrades, date, "AGGRESSIVE");
  const passiveSequences = groupConsecutiveTrades(regularBoardTrades, date, "PASSIVE");
  const zoneProfile = liquidityProfile ?? createFallbackLiquidityProfile();

  const aggressiveBuckets: Record<TierId, TradeSequence[]> = {
    T1: [],
    T2: [],
    T3: [],
    T4: [],
    T5: [],
    T6: [],
    T7: [],
    T8: [],
    T9: [],
    T10: [],
  };
  const passiveBuckets: Record<TierId, TradeSequence[]> = {
    T1: [],
    T2: [],
    T3: [],
    T4: [],
    T5: [],
    T6: [],
    T7: [],
    T8: [],
    T9: [],
    T10: [],
  };
  const aggressiveZoneBuckets: Record<TradeFlowZoneKey, Array<{ sequence: TradeSequence; tierId: TierId }>> = {
    bigplayer: [],
    transition: [],
    retail: [],
  };
  const passiveZoneBuckets: Record<TradeFlowZoneKey, Array<{ sequence: TradeSequence; tierId: TierId }>> = {
    bigplayer: [],
    transition: [],
    retail: [],
  };

  const distributeSequences = (
    sequences: TradeSequence[],
    tierBuckets: Record<TierId, TradeSequence[]>,
    zoneBuckets: Record<TradeFlowZoneKey, Array<{ sequence: TradeSequence; tierId: TierId }>>,
  ) => {
    for (const sequence of sequences) {
      const tier = resolveTierDefinition(sequence.sequenceValue);
      if (!tier) {
        continue;
      }

      tierBuckets[tier.id].push(sequence);
      const zone = resolveZoneForSequence(sequence.sequenceValue, tier.id, zoneProfile);
      zoneBuckets[zone].push({ sequence, tierId: tier.id });
    }
  };

  distributeSequences(aggressiveSequences, aggressiveBuckets, aggressiveZoneBuckets);
  distributeSequences(passiveSequences, passiveBuckets, passiveZoneBuckets);

  const tiers: Record<TierId, TierAggregated> = {
    T1: aggregateTier(aggressiveBuckets.T1, passiveBuckets.T1),
    T2: aggregateTier(aggressiveBuckets.T2, passiveBuckets.T2),
    T3: aggregateTier(aggressiveBuckets.T3, passiveBuckets.T3),
    T4: aggregateTier(aggressiveBuckets.T4, passiveBuckets.T4),
    T5: aggregateTier(aggressiveBuckets.T5, passiveBuckets.T5),
    T6: aggregateTier(aggressiveBuckets.T6, passiveBuckets.T6),
    T7: aggregateTier(aggressiveBuckets.T7, passiveBuckets.T7),
    T8: aggregateTier(aggressiveBuckets.T8, passiveBuckets.T8),
    T9: aggregateTier(aggressiveBuckets.T9, passiveBuckets.T9),
    T10: aggregateTier(aggressiveBuckets.T10, passiveBuckets.T10),
  };

  const bigplayerZone = aggregateZoneFromSequences({
    aggressiveSequences: aggressiveZoneBuckets.bigplayer,
    passiveSequences: passiveZoneBuckets.bigplayer,
  });
  const transitionZone = aggregateZoneFromSequences({
    aggressiveSequences: aggressiveZoneBuckets.transition,
    passiveSequences: passiveZoneBuckets.transition,
  });
  const retailZone = aggregateZoneFromSequences({
    aggressiveSequences: aggressiveZoneBuckets.retail,
    passiveSequences: passiveZoneBuckets.retail,
  });

  const totalAggressiveBuyValue = Object.values(tiers).reduce(
    (total, tier) => total + tier.aggressive_buy.value,
    0,
  );
  const totalAggressiveSellValue = Object.values(tiers).reduce(
    (total, tier) => total + tier.aggressive_sell.value,
    0,
  );
  const totalPassiveBuyValue = Object.values(tiers).reduce(
    (total, tier) => total + tier.passive_buy.value,
    0,
  );
  const totalPassiveSellValue = Object.values(tiers).reduce(
    (total, tier) => total + tier.passive_sell.value,
    0,
  );

  const totalAggressiveBuyLot = Object.values(tiers).reduce(
    (total, tier) => total + tier.aggressive_buy.lot,
    0,
  );
  const totalAggressiveSellLot = Object.values(tiers).reduce(
    (total, tier) => total + tier.aggressive_sell.lot,
    0,
  );
  const totalPassiveBuyLot = Object.values(tiers).reduce(
    (total, tier) => total + tier.passive_buy.lot,
    0,
  );
  const totalPassiveSellLot = Object.values(tiers).reduce(
    (total, tier) => total + tier.passive_sell.lot,
    0,
  );

  const totalNetValue =
    totalAggressiveBuyValue + totalPassiveBuyValue - totalAggressiveSellValue - totalPassiveSellValue;
  const totalNetLot =
    totalAggressiveBuyLot + totalPassiveBuyLot - totalAggressiveSellLot - totalPassiveSellLot;

  const bigplayerNetValue = bigplayerZone.net_value;
  const bigplayerNetLot = bigplayerZone.net_lot;
  const retailNetValue = retailZone.net_value;
  const retailNetLot = retailZone.net_lot;

  let bigplayerSharePct = 0;
  let retailSharePct = 0;
  if (totalNetValue !== 0) {
    bigplayerSharePct = Number(((bigplayerNetValue / Math.abs(totalNetValue)) * 100).toFixed(2));
    retailSharePct = Number(((retailNetValue / Math.abs(totalNetValue)) * 100).toFixed(2));
  }

  let bigplayerVsRetailDirection: BigplayerRetailDirection = "NEUTRAL";
  if (bigplayerNetValue > 0 && retailNetValue < 0) {
    bigplayerVsRetailDirection = "ACCUM";
  } else if (bigplayerNetValue < 0 && retailNetValue > 0) {
    bigplayerVsRetailDirection = "DIST";
  }

  const totalSequences = aggressiveSequences.length + passiveSequences.length;
  const totalBuySequences = aggressiveSequences.filter((sequence) => sequence.action === "buy").length;
  const totalSellSequences = aggressiveSequences.filter((sequence) => sequence.action === "sell").length;

  return {
    symbol,
    date,
    tiers,
    zones: {
      bigplayer: bigplayerZone,
      transition: transitionZone,
      retail: retailZone,
    },
    summary: {
      total_aggressive_buy_value: totalAggressiveBuyValue,
      total_aggressive_sell_value: totalAggressiveSellValue,
      total_passive_buy_value: totalPassiveBuyValue,
      total_passive_sell_value: totalPassiveSellValue,
      total_aggressive_buy_lot: totalAggressiveBuyLot,
      total_aggressive_sell_lot: totalAggressiveSellLot,
      total_passive_buy_lot: totalPassiveBuyLot,
      total_passive_sell_lot: totalPassiveSellLot,
      total_net_value: totalNetValue,
      total_net_lot: totalNetLot,
      bigplayer_net_value: bigplayerNetValue,
      bigplayer_net_lot: bigplayerNetLot,
      retail_net_value: retailNetValue,
      retail_net_lot: retailNetLot,
      bigplayer_share_pct: bigplayerSharePct,
      retail_share_pct: retailSharePct,
      bigplayer_vs_retail_direction: bigplayerVsRetailDirection,
    },
    meta: {
      total_sequences: totalSequences,
      total_buy_sequences: totalBuySequences,
      total_sell_sequences: totalSellSequences,
      generated_at: new Date().toISOString(),
      zone_model: zoneProfile.zoneModel,
      liquidity_band: zoneProfile.liquidityBand,
      profile_date: zoneProfile.profileDate,
    },
  };
}

export function buildDailyEntriesBySession(
  symbol: string,
  date: string,
  rawTrades: RunningTradeRaw[],
  liquidityProfile?: TradeFlowLiquidityProfile,
): Record<TradeFlowSessionScope, DailyTradeFlowEntry> {
  return {
    core: buildDailyEntryFromTrades(
      symbol,
      date,
      selectTradesForSessionScope(rawTrades, "core"),
      liquidityProfile,
    ),
    closing: buildDailyEntryFromTrades(
      symbol,
      date,
      selectTradesForSessionScope(rawTrades, "closing"),
      liquidityProfile,
    ),
    full_day: buildDailyEntryFromTrades(
      symbol,
      date,
      selectTradesForSessionScope(rawTrades, "full_day"),
      liquidityProfile,
    ),
  };
}

export function buildDailyEntry(
  symbol: string,
  date: string,
  rawTrades: RunningTradeRaw[],
  liquidityProfile?: TradeFlowLiquidityProfile,
): DailyTradeFlowEntry {
  return buildDailyEntriesBySession(symbol, date, rawTrades, liquidityProfile).core;
}
