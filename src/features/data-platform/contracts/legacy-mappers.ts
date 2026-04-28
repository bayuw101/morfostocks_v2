import type {
  ClickHouseTradeFlowDailyWrite,
  ClickHouseTradeFlowSessionDailyWrite,
  ClickHouseTradeFlowSessionTierBrokerWrite,
  ClickHouseTradeFlowSessionTierWrite,
  ClickHouseTradeFlowSessionZoneBrokerWrite,
  ClickHouseTradeFlowSessionZoneWrite,
  ClickHouseTradeFlowTierBrokerWrite,
  ClickHouseTradeFlowTierWrite,
  ClickHouseTradeFlowZoneBrokerWrite,
  ClickHouseTradeFlowZoneWrite,
  LegacyTradeFlowMeta,
  LegacyTradeFlowPayload,
  LegacyTradeFlowSessionPayload,
  LegacyTradeFlowSessionScope,
  LegacyTradeFlowSummary,
  LegacyTradeFlowZones,
  LegacyOhlcPayload,
  LegacyTierAggregated,
  LegacyZoneAggregated,
  PostgresOhlcWrite,
} from "@/features/data-platform/contracts/legacy-payloads";

const BIGPLAYER_TIERS = new Set([1, 2, 3, 4]);
const TRANSITION_TIERS = new Set([5, 6]);
const RETAIL_TIERS = new Set([7, 8, 9, 10]);
type TierSideKey = "aggressive_buy" | "aggressive_sell" | "passive_buy" | "passive_sell";
type LegacyTradeFlowPayloadVariant = {
  tiers: LegacyTradeFlowPayload["tiers"];
  zones?: LegacyTradeFlowZones;
  summary: LegacyTradeFlowSummary;
  meta?: LegacyTradeFlowMeta;
};

function toDateKey(input: Date | string): string {
  if (input instanceof Date) {
    return input.toISOString().slice(0, 10);
  }

  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  return new Date(trimmed).toISOString().slice(0, 10);
}

function toBigInt(value: bigint | number): bigint {
  if (typeof value === "bigint") {
    return value;
  }

  return BigInt(Math.round(value));
}

function toDateTime64OrNull(input: string | undefined): string | null {
  if (!input) {
    return null;
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString().replace("T", " ").replace("Z", "");
}

function sumTierFrequencies(
  tiers: LegacyTradeFlowPayload["tiers"],
  key: TierSideKey,
): number {
  return Object.values(tiers).reduce((total, tier) => total + tier[key].frequency, 0);
}

function deriveTierNet(tier: LegacyTierAggregated): {
  netValue: number;
  netLot: number;
  netDirection: "BUY" | "SELL" | "NEUTRAL";
} {
  const buyValue = tier.aggressive_buy.value + tier.passive_buy.value;
  const sellValue = tier.aggressive_sell.value + tier.passive_sell.value;
  const buyLot = tier.aggressive_buy.lot + tier.passive_buy.lot;
  const sellLot = tier.aggressive_sell.lot + tier.passive_sell.lot;
  const netValue = tier.net_value ?? buyValue - sellValue;
  const netLot = tier.net_lot ?? buyLot - sellLot;

  let netDirection = tier.net_direction ?? "NEUTRAL";
  if (!tier.net_direction) {
    if (netValue > 0 || netLot > 0) {
      netDirection = "BUY";
    } else if (netValue < 0 || netLot < 0) {
      netDirection = "SELL";
    }
  }

  return { netValue, netLot, netDirection };
}

function aggregateZoneFromTierEntries(
  entries: ReadonlyArray<readonly [number, LegacyTierAggregated]>,
): LegacyZoneAggregated {
  const totals = entries.reduce(
    (accumulator, [, tier]) => {
      accumulator.aggressive_buy_frequency += tier.aggressive_buy.frequency;
      accumulator.aggressive_buy_value += tier.aggressive_buy.value;
      accumulator.aggressive_sell_frequency += tier.aggressive_sell.frequency;
      accumulator.aggressive_sell_value += tier.aggressive_sell.value;
      accumulator.passive_buy_frequency += tier.passive_buy.frequency;
      accumulator.passive_buy_value += tier.passive_buy.value;
      accumulator.passive_sell_frequency += tier.passive_sell.frequency;
      accumulator.passive_sell_value += tier.passive_sell.value;
      accumulator.aggressive_buy_lot += tier.aggressive_buy.lot;
      accumulator.aggressive_sell_lot += tier.aggressive_sell.lot;
      accumulator.passive_buy_lot += tier.passive_buy.lot;
      accumulator.passive_sell_lot += tier.passive_sell.lot;
      return accumulator;
    },
    {
      aggressive_buy_frequency: 0,
      aggressive_buy_value: 0,
      aggressive_sell_frequency: 0,
      aggressive_sell_value: 0,
      passive_buy_frequency: 0,
      passive_buy_value: 0,
      passive_sell_frequency: 0,
      passive_sell_value: 0,
      aggressive_buy_lot: 0,
      aggressive_sell_lot: 0,
      passive_buy_lot: 0,
      passive_sell_lot: 0,
    },
  );

  return {
    tiers: entries.map(([tier]) => `T${tier}`),
    ...totals,
    net_value:
      totals.aggressive_buy_value +
      totals.passive_buy_value -
      totals.aggressive_sell_value -
      totals.passive_sell_value,
    net_lot:
      totals.aggressive_buy_lot +
      totals.passive_buy_lot -
      totals.aggressive_sell_lot -
      totals.passive_sell_lot,
  };
}

function deriveZones(
  payload: LegacyTradeFlowPayloadVariant,
): Record<"bigplayer" | "transition" | "retail", LegacyZoneAggregated> {
  const tierEntries = Object.entries(payload.tiers)
    .map(([tierKey, tier]) => [Number(tierKey.replace(/\D/g, "")), tier] as const)
    .filter(([tier]) => Number.isFinite(tier));

  const derivedZones = {
    bigplayer: aggregateZoneFromTierEntries(tierEntries.filter(([tier]) => BIGPLAYER_TIERS.has(tier))),
    transition: aggregateZoneFromTierEntries(tierEntries.filter(([tier]) => TRANSITION_TIERS.has(tier))),
    retail: aggregateZoneFromTierEntries(tierEntries.filter(([tier]) => RETAIL_TIERS.has(tier))),
  };

  if (!payload.zones) {
    return derivedZones;
  }

  return {
    bigplayer: {
      ...derivedZones.bigplayer,
      ...payload.zones.bigplayer,
      tiers: payload.zones.bigplayer.tiers ?? derivedZones.bigplayer.tiers,
      aggressive_buy_frequency:
        payload.zones.bigplayer.aggressive_buy_frequency ?? derivedZones.bigplayer.aggressive_buy_frequency,
      aggressive_sell_frequency:
        payload.zones.bigplayer.aggressive_sell_frequency ?? derivedZones.bigplayer.aggressive_sell_frequency,
      passive_buy_frequency:
        payload.zones.bigplayer.passive_buy_frequency ?? derivedZones.bigplayer.passive_buy_frequency,
      passive_sell_frequency:
        payload.zones.bigplayer.passive_sell_frequency ?? derivedZones.bigplayer.passive_sell_frequency,
    },
    transition: {
      ...derivedZones.transition,
      ...payload.zones.transition,
      tiers: payload.zones.transition.tiers ?? derivedZones.transition.tiers,
      aggressive_buy_frequency:
        payload.zones.transition.aggressive_buy_frequency ?? derivedZones.transition.aggressive_buy_frequency,
      aggressive_sell_frequency:
        payload.zones.transition.aggressive_sell_frequency ?? derivedZones.transition.aggressive_sell_frequency,
      passive_buy_frequency:
        payload.zones.transition.passive_buy_frequency ?? derivedZones.transition.passive_buy_frequency,
      passive_sell_frequency:
        payload.zones.transition.passive_sell_frequency ?? derivedZones.transition.passive_sell_frequency,
    },
    retail: {
      ...derivedZones.retail,
      ...payload.zones.retail,
      tiers: payload.zones.retail.tiers ?? derivedZones.retail.tiers,
      aggressive_buy_frequency:
        payload.zones.retail.aggressive_buy_frequency ?? derivedZones.retail.aggressive_buy_frequency,
      aggressive_sell_frequency:
        payload.zones.retail.aggressive_sell_frequency ?? derivedZones.retail.aggressive_sell_frequency,
      passive_buy_frequency:
        payload.zones.retail.passive_buy_frequency ?? derivedZones.retail.passive_buy_frequency,
      passive_sell_frequency:
        payload.zones.retail.passive_sell_frequency ?? derivedZones.retail.passive_sell_frequency,
    },
  };
}

function getZoneMetadata(payload: LegacyTradeFlowPayloadVariant): {
  zoneModel: string;
  liquidityBand: string;
  profileDate: string | null;
} {
  return {
    zoneModel: payload.meta?.zone_model?.trim() || "absolute_tier_v1",
    liquidityBand: payload.meta?.liquidity_band?.trim() || "UNCLASSIFIED",
    profileDate: payload.meta?.profile_date ? toDateKey(payload.meta.profile_date) : null,
  };
}

function resolveZoneFromTier(tier: number): "bigplayer" | "transition" | "retail" | null {
  if (BIGPLAYER_TIERS.has(tier)) {
    return "bigplayer";
  }

  if (TRANSITION_TIERS.has(tier)) {
    return "transition";
  }

  if (RETAIL_TIERS.has(tier)) {
    return "retail";
  }

  return null;
}

function deriveTradeFlowSummary(payload: LegacyTradeFlowPayloadVariant): {
  totalNetValue: number;
  totalNetLot: number;
  bigplayerNetValue: number;
  bigplayerNetLot: number;
  retailNetValue: number;
  retailNetLot: number;
  bigplayerSharePct: number;
  retailSharePct: number;
  bigplayerVsRetailDirection: "ACCUM" | "DIST" | "NEUTRAL";
} {
  const zones = deriveZones(payload);
  const totalNetValue =
    payload.summary.total_net_value ??
    payload.summary.total_aggressive_buy_value +
      payload.summary.total_passive_buy_value -
      payload.summary.total_aggressive_sell_value -
      payload.summary.total_passive_sell_value;
  const totalNetLot =
    payload.summary.total_net_lot ??
    payload.summary.total_aggressive_buy_lot +
      payload.summary.total_passive_buy_lot -
      payload.summary.total_aggressive_sell_lot -
      payload.summary.total_passive_sell_lot;
  const bigplayerNetValue = payload.summary.bigplayer_net_value ?? zones.bigplayer.net_value;
  const bigplayerNetLot = payload.summary.bigplayer_net_lot ?? zones.bigplayer.net_lot;
  const retailNetValue = payload.summary.retail_net_value ?? zones.retail.net_value;
  const retailNetLot = payload.summary.retail_net_lot ?? zones.retail.net_lot;
  const bigplayerSharePct =
    payload.summary.bigplayer_share_pct ??
    (totalNetValue === 0 ? 0 : Number(((bigplayerNetValue / Math.abs(totalNetValue)) * 100).toFixed(2)));
  const retailSharePct =
    payload.summary.retail_share_pct ??
    (totalNetValue === 0 ? 0 : Number(((retailNetValue / Math.abs(totalNetValue)) * 100).toFixed(2)));

  let bigplayerVsRetailDirection = payload.summary.bigplayer_vs_retail_direction ?? "NEUTRAL";
  if (!payload.summary.bigplayer_vs_retail_direction) {
    if (bigplayerNetValue > 0 && retailNetValue < 0) {
      bigplayerVsRetailDirection = "ACCUM";
    } else if (bigplayerNetValue < 0 && retailNetValue > 0) {
      bigplayerVsRetailDirection = "DIST";
    }
  }

  return {
    totalNetValue,
    totalNetLot,
    bigplayerNetValue,
    bigplayerNetLot,
    retailNetValue,
    retailNetLot,
    bigplayerSharePct,
    retailSharePct,
    bigplayerVsRetailDirection,
  };
}

export function mapLegacyOhlcToPostgres(payload: LegacyOhlcPayload): PostgresOhlcWrite {
  return {
    stock_symbol: payload.stockSymbol.trim().toUpperCase(),
    trading_date: toDateKey(payload.date),
    frequency: payload.frequency,
    open: payload.open,
    high: payload.high,
    low: payload.low,
    close: payload.close,
    volume: toBigInt(payload.volume),
    value: toBigInt(payload.value),
    foreign_buy: toBigInt(payload.foreignBuy),
    foreign_sell: toBigInt(payload.foreignSell),
    net_foreign: toBigInt(payload.netForeign),
  };
}

function buildSessionScopedPayloads(
  payload: LegacyTradeFlowPayload,
): Array<{ sessionScope: LegacyTradeFlowSessionScope; payload: LegacyTradeFlowSessionPayload }> {
  return (Object.entries(payload.sessionScopes ?? {}) as Array<
    [LegacyTradeFlowSessionScope, LegacyTradeFlowSessionPayload | undefined]
  >)
    .flatMap(([sessionScope, sessionPayload]) =>
      sessionPayload ? [{ sessionScope, payload: sessionPayload }] : [],
    )
    .sort((left, right) => left.sessionScope.localeCompare(right.sessionScope));
}

function mapTradeFlowPayloadVariant(params: {
  tradeDate: string;
  stockSymbol: string;
  payload: LegacyTradeFlowPayloadVariant;
}): {
  daily: ClickHouseTradeFlowDailyWrite;
  tiers: ClickHouseTradeFlowTierWrite[];
  zones: ClickHouseTradeFlowZoneWrite[];
  tierBrokers: ClickHouseTradeFlowTierBrokerWrite[];
  zoneBrokers: ClickHouseTradeFlowZoneBrokerWrite[];
} {
  const { tradeDate, stockSymbol, payload } = params;
  const zones = deriveZones(payload);
  const summary = deriveTradeFlowSummary(payload);
  const zoneMetadata = getZoneMetadata(payload);

  const tiers = Object.entries(payload.tiers)
    .map(([tierKey, tierPayload]) => ({
      ...deriveTierNet(tierPayload),
      trade_date: tradeDate,
      stock_symbol: stockSymbol,
      tier: Number(tierKey.replace(/\D/g, "")),
      aggressive_buy_frequency: tierPayload.aggressive_buy.frequency,
      aggressive_buy_lot: toBigInt(tierPayload.aggressive_buy.lot),
      aggressive_buy_value: toBigInt(tierPayload.aggressive_buy.value),
      aggressive_sell_frequency: tierPayload.aggressive_sell.frequency,
      aggressive_sell_lot: toBigInt(tierPayload.aggressive_sell.lot),
      aggressive_sell_value: toBigInt(tierPayload.aggressive_sell.value),
      passive_buy_frequency: tierPayload.passive_buy.frequency,
      passive_buy_lot: toBigInt(tierPayload.passive_buy.lot),
      passive_buy_value: toBigInt(tierPayload.passive_buy.value),
      passive_sell_frequency: tierPayload.passive_sell.frequency,
      passive_sell_lot: toBigInt(tierPayload.passive_sell.lot),
      passive_sell_value: toBigInt(tierPayload.passive_sell.value),
      net_value: toBigInt(deriveTierNet(tierPayload).netValue),
      net_lot: toBigInt(deriveTierNet(tierPayload).netLot),
      net_direction: deriveTierNet(tierPayload).netDirection,
    }))
    .sort((left, right) => left.tier - right.tier);

  const zoneRows = (Object.entries(zones) as Array<[keyof typeof zones, LegacyZoneAggregated]>).map(
    ([zoneKey, zonePayload]) => ({
      trade_date: tradeDate,
      stock_symbol: stockSymbol,
      zone: zoneKey,
      aggressive_buy_frequency: zonePayload.aggressive_buy_frequency ?? 0,
      aggressive_buy_lot: toBigInt(zonePayload.aggressive_buy_lot),
      aggressive_buy_value: toBigInt(zonePayload.aggressive_buy_value),
      aggressive_sell_frequency: zonePayload.aggressive_sell_frequency ?? 0,
      aggressive_sell_lot: toBigInt(zonePayload.aggressive_sell_lot),
      aggressive_sell_value: toBigInt(zonePayload.aggressive_sell_value),
      passive_buy_frequency: zonePayload.passive_buy_frequency ?? 0,
      passive_buy_lot: toBigInt(zonePayload.passive_buy_lot),
      passive_buy_value: toBigInt(zonePayload.passive_buy_value),
      passive_sell_frequency: zonePayload.passive_sell_frequency ?? 0,
      passive_sell_lot: toBigInt(zonePayload.passive_sell_lot),
      passive_sell_value: toBigInt(zonePayload.passive_sell_value),
      net_value: toBigInt(zonePayload.net_value),
      net_lot: toBigInt(zonePayload.net_lot),
      zone_model: zoneMetadata.zoneModel,
      liquidity_band: zoneMetadata.liquidityBand,
      profile_date: zoneMetadata.profileDate,
    }),
  );

  const tierBrokers = Object.entries(payload.tiers)
    .flatMap(([tierKey, tierPayload]) => {
      const tier = Number(tierKey.replace(/\D/g, ""));
      if (!Number.isFinite(tier)) {
        return [];
      }

      const mappings = [
        { key: "aggressive_buy", sideScope: "aggressive", action: "BUY" },
        { key: "aggressive_sell", sideScope: "aggressive", action: "SELL" },
        { key: "passive_buy", sideScope: "passive", action: "BUY" },
        { key: "passive_sell", sideScope: "passive", action: "SELL" },
      ] as const;

      return mappings.flatMap(({ key, sideScope, action }) =>
        (tierPayload[key].details ?? []).map((detail) => ({
          trade_date: tradeDate,
          stock_symbol: stockSymbol,
          tier,
          side_scope: sideScope,
          action,
          broker_code: detail.broker.trim().toUpperCase(),
          frequency: detail.frequency,
          lot: toBigInt(detail.lot),
          value: toBigInt(detail.value),
        })),
      );
    })
    .filter((row) => row.broker_code.length > 0);

  const zoneBrokerAccumulator = new Map<
    string,
    {
      zone: "bigplayer" | "transition" | "retail";
      side_scope: "aggressive" | "passive";
      action: "BUY" | "SELL";
      broker_code: string;
      frequency: number;
      lot: bigint;
      value: bigint;
    }
  >();

  const zoneDetailRows = (Object.entries(zones) as Array<[keyof typeof zones, LegacyZoneAggregated]>)
    .flatMap(([zone, zonePayload]) => {
      const mappings = [
        { details: zonePayload.aggressive_buy_details, sideScope: "aggressive", action: "BUY" },
        { details: zonePayload.aggressive_sell_details, sideScope: "aggressive", action: "SELL" },
        { details: zonePayload.passive_buy_details, sideScope: "passive", action: "BUY" },
        { details: zonePayload.passive_sell_details, sideScope: "passive", action: "SELL" },
      ] as const;

      return mappings.flatMap(({ details, sideScope, action }) =>
        (details ?? []).map((detail) => ({
          zone,
          side_scope: sideScope,
          action,
          broker_code: detail.broker.trim().toUpperCase(),
          frequency: detail.frequency,
          lot: toBigInt(detail.lot),
          value: toBigInt(detail.value),
        })),
      );
    })
    .filter((row) => row.broker_code.length > 0);

  if (zoneDetailRows.length > 0) {
    for (const row of zoneDetailRows) {
      const key = [row.zone, row.side_scope, row.action, row.broker_code].join("|");
      const current =
        zoneBrokerAccumulator.get(key) ??
        {
          zone: row.zone,
          side_scope: row.side_scope,
          action: row.action,
          broker_code: row.broker_code,
          frequency: 0,
          lot: BigInt(0),
          value: BigInt(0),
        };

      current.frequency += row.frequency;
      current.lot += row.lot;
      current.value += row.value;
      zoneBrokerAccumulator.set(key, current);
    }
  } else {
    for (const tierBroker of tierBrokers) {
      const zone = resolveZoneFromTier(tierBroker.tier);
      if (!zone) {
        continue;
      }

      const key = [
        zone,
        tierBroker.side_scope,
        tierBroker.action,
        tierBroker.broker_code,
      ].join("|");
      const current =
        zoneBrokerAccumulator.get(key) ??
        {
          zone,
          side_scope: tierBroker.side_scope,
          action: tierBroker.action,
          broker_code: tierBroker.broker_code,
          frequency: 0,
          lot: BigInt(0),
          value: BigInt(0),
        };

      current.frequency += tierBroker.frequency;
      current.lot += tierBroker.lot;
      current.value += tierBroker.value;
      zoneBrokerAccumulator.set(key, current);
    }
  }

  const zoneValueTotals = new Map<string, bigint>();
  for (const row of zoneBrokerAccumulator.values()) {
    const key = [row.zone, row.side_scope, row.action].join("|");
    zoneValueTotals.set(key, (zoneValueTotals.get(key) ?? BigInt(0)) + row.value);
  }

  const zoneBrokers = Array.from(zoneBrokerAccumulator.values())
    .map((row) => {
      const totalZoneValue = zoneValueTotals.get([row.zone, row.side_scope, row.action].join("|")) ?? BigInt(0);
      const sharePct =
        totalZoneValue === BigInt(0)
          ? 0
          : Number((Number(row.value) / Number(totalZoneValue) * 100).toFixed(2));

      return {
        trade_date: tradeDate,
        stock_symbol: stockSymbol,
        zone: row.zone,
        side_scope: row.side_scope,
        action: row.action,
        broker_code: row.broker_code,
        frequency: row.frequency,
        lot: row.lot,
        value: row.value,
        share_pct: sharePct,
        zone_model: zoneMetadata.zoneModel,
        liquidity_band: zoneMetadata.liquidityBand,
        profile_date: zoneMetadata.profileDate,
      };
    })
    .sort((left, right) => {
      if (left.zone !== right.zone) {
        return left.zone.localeCompare(right.zone);
      }

      if (left.side_scope !== right.side_scope) {
        return left.side_scope.localeCompare(right.side_scope);
      }

      if (left.action !== right.action) {
        return left.action.localeCompare(right.action);
      }

      if (left.value !== right.value) {
        return right.value > left.value ? 1 : -1;
      }

      return left.broker_code.localeCompare(right.broker_code);
    });

  return {
    daily: {
      trade_date: tradeDate,
      stock_symbol: stockSymbol,
      aggressive_buy_frequency: sumTierFrequencies(payload.tiers, "aggressive_buy"),
      aggressive_buy_lot: toBigInt(payload.summary.total_aggressive_buy_lot),
      aggressive_buy_value: toBigInt(payload.summary.total_aggressive_buy_value),
      aggressive_sell_frequency: sumTierFrequencies(payload.tiers, "aggressive_sell"),
      aggressive_sell_lot: toBigInt(payload.summary.total_aggressive_sell_lot),
      aggressive_sell_value: toBigInt(payload.summary.total_aggressive_sell_value),
      passive_buy_frequency: sumTierFrequencies(payload.tiers, "passive_buy"),
      passive_buy_lot: toBigInt(payload.summary.total_passive_buy_lot),
      passive_buy_value: toBigInt(payload.summary.total_passive_buy_value),
      passive_sell_frequency: sumTierFrequencies(payload.tiers, "passive_sell"),
      passive_sell_lot: toBigInt(payload.summary.total_passive_sell_lot),
      passive_sell_value: toBigInt(payload.summary.total_passive_sell_value),
      total_net_value: toBigInt(summary.totalNetValue),
      total_net_lot: toBigInt(summary.totalNetLot),
      bigplayer_net_value: toBigInt(summary.bigplayerNetValue),
      bigplayer_net_lot: toBigInt(summary.bigplayerNetLot),
      retail_net_value: toBigInt(summary.retailNetValue),
      retail_net_lot: toBigInt(summary.retailNetLot),
      bigplayer_share_pct: summary.bigplayerSharePct,
      retail_share_pct: summary.retailSharePct,
      bigplayer_vs_retail_direction: summary.bigplayerVsRetailDirection,
      total_sequences: payload.meta?.total_sequences ?? 0,
      total_buy_sequences: payload.meta?.total_buy_sequences ?? 0,
      total_sell_sequences: payload.meta?.total_sell_sequences ?? 0,
      generated_at: toDateTime64OrNull(payload.meta?.generated_at),
      zone_model: zoneMetadata.zoneModel,
      liquidity_band: zoneMetadata.liquidityBand,
      profile_date: zoneMetadata.profileDate,
    },
    tiers,
    zones: zoneRows,
    tierBrokers,
    zoneBrokers,
  };
}

export function mapLegacyTradeFlowToClickHouse(payload: LegacyTradeFlowPayload): {
  daily: ClickHouseTradeFlowDailyWrite;
  tiers: ClickHouseTradeFlowTierWrite[];
  zones: ClickHouseTradeFlowZoneWrite[];
  tierBrokers: ClickHouseTradeFlowTierBrokerWrite[];
  zoneBrokers: ClickHouseTradeFlowZoneBrokerWrite[];
  sessionDaily: ClickHouseTradeFlowSessionDailyWrite[];
  sessionTiers: ClickHouseTradeFlowSessionTierWrite[];
  sessionZones: ClickHouseTradeFlowSessionZoneWrite[];
  sessionTierBrokers: ClickHouseTradeFlowSessionTierBrokerWrite[];
  sessionZoneBrokers: ClickHouseTradeFlowSessionZoneBrokerWrite[];
} {
  const tradeDate = toDateKey(payload.date);
  const stockSymbol = payload.stockSymbol.trim().toUpperCase();
  const currentRows = mapTradeFlowPayloadVariant({
    tradeDate,
    stockSymbol,
    payload,
  });
  const sessionRows = buildSessionScopedPayloads(payload).map((entry) => ({
    sessionScope: entry.sessionScope,
    rows: mapTradeFlowPayloadVariant({
      tradeDate,
      stockSymbol,
      payload: entry.payload,
    }),
  }));

  return {
    ...currentRows,
    sessionDaily: sessionRows.map(({ sessionScope, rows }) => ({
      ...rows.daily,
      session_scope: sessionScope,
    })),
    sessionTiers: sessionRows.flatMap(({ sessionScope, rows }) =>
      rows.tiers.map((row) => ({
        ...row,
        session_scope: sessionScope,
      })),
    ),
    sessionZones: sessionRows.flatMap(({ sessionScope, rows }) =>
      rows.zones.map((row) => ({
        ...row,
        session_scope: sessionScope,
      })),
    ),
    sessionTierBrokers: sessionRows.flatMap(({ sessionScope, rows }) =>
      rows.tierBrokers.map((row) => ({
        ...row,
        session_scope: sessionScope,
      })),
    ),
    sessionZoneBrokers: sessionRows.flatMap(({ sessionScope, rows }) =>
      rows.zoneBrokers.map((row) => ({
        ...row,
        session_scope: sessionScope,
      })),
    ),
  };
}
