import type { BrokerFlowInvestorScope } from "@/features/data-platform/repositories";

export type BrokerflowDirection = "BUY" | "SELL" | "NEUTRAL";
export type BrokerflowFrequencyDirection = "ACCUM" | "DIST" | "NEUTRAL";

export type BrokerflowMatrixCell = {
  netValue: string;
  ownershipChangePercentage: number | null;
  accumulationOwnershipPercentage: number | null;
  transactionLotSharePercentage: number | null;
  priceChangePercentage: number | null;
  frequencyDirection: BrokerflowFrequencyDirection | null;
  frequencyStrength: number | null;
};

export type BrokerflowMatrixRow = {
  brokerCode: string | null;
  brokerName: string | null;
  stockSymbol: string;
  stockName: string | null;
  stockIconUrl: string | null;
  totalNetValue: string;
  cumulativeOwnershipPercentage: number | null;
  cumulativeAccumulationOwnershipPercentage: number | null;
  cumulativeTransactionLotSharePercentage: number | null;
  direction: BrokerflowDirection;
  dates: Record<string, BrokerflowMatrixCell>;
};

export type BrokerflowMatrixResponse = {
  success: true;
  investorScope: BrokerFlowInvestorScope;
  groupByStock: boolean;
  requestedWindow: {
    from: string | null;
    to: string | null;
  };
  availableDates: string[];
  summary: {
    matchedRows: number;
    returnedRows: number;
    brokers: number;
    stocks: number;
  };
  rows: BrokerflowMatrixRow[];
};

export type BrokerflowBrokerDetailDay = {
  date: string;
  buyValue: string;
  buyLot: string;
  sellValue: string;
  sellLot: string;
  netValue: string;
  netLot: string;
  cumulativeNetValue: string;
  cumulativeNetLot: string;
  ownershipChangePercentage: number | null;
};

export type BrokerflowBrokerDetailStock = {
  symbol: string;
  name: string | null;
  totalNetValue: string;
  totalNetLot: string;
  direction: BrokerflowDirection;
  changePercentage: number | null;
  estimatedOwnershipPercentage: number | null;
  series: BrokerflowBrokerDetailDay[];
};

export type BrokerflowBrokerDetailResponse = {
  success: true;
  broker: {
    code: string;
    name: string | null;
  };
  investorScope: BrokerFlowInvestorScope;
  requestedWindow: {
    from: string | null;
    to: string | null;
  };
  availableDates: string[];
  summary: {
    stocks: number;
    totalNetValue: string;
  };
  stocks: BrokerflowBrokerDetailStock[];
};
