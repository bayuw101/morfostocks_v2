export type BrokerFlowSidePayload = {
  value?: bigint | number;
  lot?: bigint | number;
  frequency?: number;
  avgPrice?: number;
};

export type BrokerFlowSnapshotPayload = {
  buy?: BrokerFlowSidePayload;
  sell?: BrokerFlowSidePayload;
};

export type BrokerFlowDailyPayload = {
  brokerCode: string;
  date: Date | string;
  stockSymbol: string;
  all?: BrokerFlowSnapshotPayload;
  foreign?: BrokerFlowSnapshotPayload;
};

export type ClickHouseBrokerFlowDailyWrite = {
  trade_date: string;
  broker_code: string;
  stock_symbol: string;
  all_buy_value: bigint;
  all_buy_lot: bigint;
  all_buy_freq: number;
  all_buy_avg_price: number;
  all_sell_value: bigint;
  all_sell_lot: bigint;
  all_sell_freq: number;
  all_sell_avg_price: number;
  foreign_buy_value: bigint;
  foreign_buy_lot: bigint;
  foreign_buy_freq: number;
  foreign_buy_avg_price: number;
  foreign_sell_value: bigint;
  foreign_sell_lot: bigint;
  foreign_sell_freq: number;
  foreign_sell_avg_price: number;
};
