import type {
  ClickHouseCommandExecutor,
  PostgresCommandExecutor,
} from "@/features/data-platform/repositories/types";
import {
  createTradeFlowReadRepository,
  type TradeFlowReadRepository,
} from "@/features/data-platform/repositories/trade-flow-read-repository";
import {
  createTradeFlowWriteRepository,
  type TradeFlowWriteRepository,
} from "@/features/data-platform/repositories/trade-flow-write-repository";
import {
  createOhlcReadRepository,
  type OhlcReadRepository,
} from "@/features/data-platform/repositories/ohlc-read-repository";
import {
  createOhlcWriteRepository,
  type OhlcWriteRepository,
} from "@/features/data-platform/repositories/ohlc-write-repository";
import {
  createReferenceWriteRepository,
  type ReferenceWriteRepository,
} from "@/features/data-platform/repositories/reference-write-repository";
import {
  createFundamentalWriteRepository,
  type FundamentalWriteRepository,
} from "@/features/data-platform/repositories/fundamental-write-repository";
import {
  createBrokerFlowReadRepository,
  type BrokerFlowReadRepository,
} from "@/features/data-platform/repositories/broker-flow-read-repository";
import {
  createBrokerFlowWriteRepository,
  type BrokerFlowWriteRepository,
} from "@/features/data-platform/repositories/broker-flow-write-repository";
import {
  createOwnershipWriteRepository,
  type OwnershipWriteRepository,
} from "@/features/data-platform/repositories/ownership-write-repository";
import {
  createNetPressureReadRepository,
  type NetPressureReadRepository,
} from "@/features/data-platform/repositories/net-pressure-read-repository";
import {
  createNetPressureWriteRepository,
  type NetPressureWriteRepository,
} from "@/features/data-platform/repositories/net-pressure-write-repository";

export type DataPlatformRepositories = {
  reference: ReferenceWriteRepository;
  ohlcRead: OhlcReadRepository;
  ohlc: OhlcWriteRepository;
  fundamental: FundamentalWriteRepository;
  ownership: OwnershipWriteRepository;
  brokerFlowRead: BrokerFlowReadRepository;
  brokerFlow: BrokerFlowWriteRepository;
  tradeFlowRead: TradeFlowReadRepository;
  tradeFlow: TradeFlowWriteRepository;
  netPressureRead: NetPressureReadRepository;
  netPressure: NetPressureWriteRepository;
};

export type DataPlatformWriteRepositories = DataPlatformRepositories;

export function createDataPlatformRepositories(dependencies: {
  postgres: PostgresCommandExecutor;
  clickhouse: ClickHouseCommandExecutor;
}): DataPlatformRepositories {
  return {
    reference: createReferenceWriteRepository(dependencies.postgres),
    ohlcRead: createOhlcReadRepository(dependencies.postgres),
    ohlc: createOhlcWriteRepository(dependencies.postgres),
    fundamental: createFundamentalWriteRepository(dependencies.postgres),
    ownership: createOwnershipWriteRepository(dependencies.postgres),
    brokerFlowRead: createBrokerFlowReadRepository(dependencies.clickhouse),
    brokerFlow: createBrokerFlowWriteRepository(dependencies.clickhouse),
    tradeFlowRead: createTradeFlowReadRepository(dependencies.clickhouse),
    tradeFlow: createTradeFlowWriteRepository(dependencies.clickhouse),
    netPressureRead: createNetPressureReadRepository(dependencies.clickhouse),
    netPressure: createNetPressureWriteRepository(dependencies.clickhouse),
  };
}

export const createDataPlatformWriteRepositories = createDataPlatformRepositories;
