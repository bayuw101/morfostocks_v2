export type LegacyInvestorType = "Total" | "Foreign";

export type LegacyOhlcPayload = {
  stockSymbol: string;
  date: Date | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: bigint | number;
  value: bigint | number;
  frequency: number;
  foreignBuy: bigint | number;
  foreignSell: bigint | number;
  netForeign: bigint | number;
};

export type LegacyTierSide = {
  frequency: number;
  value: number;
  lot: number;
  brokers?: string[];
  details?: LegacyTierBrokerDetail[];
};

export type LegacyTierBrokerDetail = {
  broker: string;
  frequency: number;
  value: number;
  lot: number;
};

export type LegacyTierAggregated = {
  aggressive_buy: LegacyTierSide;
  aggressive_sell: LegacyTierSide;
  passive_buy: LegacyTierSide;
  passive_sell: LegacyTierSide;
  net_value?: number;
  net_lot?: number;
  net_direction?: "BUY" | "SELL" | "NEUTRAL";
};

export type LegacyZoneAggregated = {
  tiers?: string[];
  aggressive_buy_frequency?: number;
  aggressive_buy_value: number;
  aggressive_sell_frequency?: number;
  aggressive_sell_value: number;
  passive_buy_frequency?: number;
  passive_buy_value: number;
  passive_sell_frequency?: number;
  passive_sell_value: number;
  aggressive_buy_lot: number;
  aggressive_sell_lot: number;
  passive_buy_lot: number;
  passive_sell_lot: number;
  net_value: number;
  net_lot: number;
  aggressive_buy_details?: LegacyTierBrokerDetail[];
  aggressive_sell_details?: LegacyTierBrokerDetail[];
  passive_buy_details?: LegacyTierBrokerDetail[];
  passive_sell_details?: LegacyTierBrokerDetail[];
};

export type LegacyTradeFlowPayload = {
  stockSymbol: string;
  date: Date | string;
  tiers: Record<string, LegacyTierAggregated>;
  zones?: {
    bigplayer: LegacyZoneAggregated;
    transition: LegacyZoneAggregated;
    retail: LegacyZoneAggregated;
  };
  summary: {
    total_aggressive_buy_lot: number;
    total_aggressive_buy_value: number;
    total_aggressive_sell_lot: number;
    total_aggressive_sell_value: number;
    total_passive_buy_lot: number;
    total_passive_buy_value: number;
    total_passive_sell_lot: number;
    total_passive_sell_value: number;
    total_net_value?: number;
    total_net_lot?: number;
    bigplayer_net_value?: number;
    bigplayer_net_lot?: number;
    retail_net_value?: number;
    retail_net_lot?: number;
    bigplayer_share_pct?: number;
    retail_share_pct?: number;
    bigplayer_vs_retail_direction?: "ACCUM" | "DIST" | "NEUTRAL";
  };
  meta?: {
    total_sequences: number;
    total_buy_sequences: number;
    total_sell_sequences: number;
    generated_at: string;
    zone_model?: string;
    liquidity_band?: string;
    profile_date?: string | null;
  };
};

export type PostgresOhlcWrite = {
  stock_symbol: string;
  trading_date: string;
  frequency: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: bigint;
  value: bigint;
  foreign_buy: bigint;
  foreign_sell: bigint;
  net_foreign: bigint;
};

export type ClickHouseTradeFlowDailyWrite = {
  trade_date: string;
  stock_symbol: string;
  aggressive_buy_frequency: number;
  aggressive_buy_lot: bigint;
  aggressive_buy_value: bigint;
  aggressive_sell_frequency: number;
  aggressive_sell_lot: bigint;
  aggressive_sell_value: bigint;
  passive_buy_frequency: number;
  passive_buy_lot: bigint;
  passive_buy_value: bigint;
  passive_sell_frequency: number;
  passive_sell_lot: bigint;
  passive_sell_value: bigint;
  total_net_value: bigint;
  total_net_lot: bigint;
  bigplayer_net_value: bigint;
  bigplayer_net_lot: bigint;
  retail_net_value: bigint;
  retail_net_lot: bigint;
  bigplayer_share_pct: number;
  retail_share_pct: number;
  bigplayer_vs_retail_direction: "ACCUM" | "DIST" | "NEUTRAL";
  total_sequences: number;
  total_buy_sequences: number;
  total_sell_sequences: number;
  generated_at: string | null;
  zone_model: string;
  liquidity_band: string;
  profile_date: string | null;
};

export type ClickHouseTradeFlowTierWrite = {
  trade_date: string;
  stock_symbol: string;
  tier: number;
  aggressive_buy_frequency: number;
  aggressive_buy_lot: bigint;
  aggressive_buy_value: bigint;
  aggressive_sell_frequency: number;
  aggressive_sell_lot: bigint;
  aggressive_sell_value: bigint;
  passive_buy_frequency: number;
  passive_buy_lot: bigint;
  passive_buy_value: bigint;
  passive_sell_frequency: number;
  passive_sell_lot: bigint;
  passive_sell_value: bigint;
  net_value: bigint;
  net_lot: bigint;
  net_direction: "BUY" | "SELL" | "NEUTRAL";
};

export type ClickHouseTradeFlowZoneWrite = {
  trade_date: string;
  stock_symbol: string;
  zone: "bigplayer" | "transition" | "retail";
  aggressive_buy_frequency: number;
  aggressive_buy_lot: bigint;
  aggressive_buy_value: bigint;
  aggressive_sell_frequency: number;
  aggressive_sell_lot: bigint;
  aggressive_sell_value: bigint;
  passive_buy_frequency: number;
  passive_buy_lot: bigint;
  passive_buy_value: bigint;
  passive_sell_frequency: number;
  passive_sell_lot: bigint;
  passive_sell_value: bigint;
  net_value: bigint;
  net_lot: bigint;
  zone_model: string;
  liquidity_band: string;
  profile_date: string | null;
};

export type ClickHouseTradeFlowTierBrokerWrite = {
  trade_date: string;
  stock_symbol: string;
  tier: number;
  side_scope: "aggressive" | "passive";
  action: "BUY" | "SELL";
  broker_code: string;
  frequency: number;
  lot: bigint;
  value: bigint;
};

export type ClickHouseTradeFlowZoneBrokerWrite = {
  trade_date: string;
  stock_symbol: string;
  zone: "bigplayer" | "transition" | "retail";
  side_scope: "aggressive" | "passive";
  action: "BUY" | "SELL";
  broker_code: string;
  frequency: number;
  lot: bigint;
  value: bigint;
  share_pct: number;
  zone_model: string;
  liquidity_band: string;
  profile_date: string | null;
};
