import {
  mapLegacyTradeFlowToClickHouse,
  type LegacyTradeFlowPayload,
} from "@/features/data-platform/contracts";
import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export interface TradeFlowWriteRepository {
  insertMany(payloads: LegacyTradeFlowPayload[]): Promise<void>;
  replaceSymbolWindow(params: {
    stockSymbol: string;
    tradeDates: string[];
    payloads: LegacyTradeFlowPayload[];
  }): Promise<void>;
}

function escapeClickHouseString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function buildDateInClause(dates: string[]): string {
  return dates
    .map((date) => `toDate('${escapeClickHouseString(date)}')`)
    .join(", ");
}

export function createTradeFlowWriteRepository(
  executor: ClickHouseCommandExecutor,
): TradeFlowWriteRepository {
  return {
    async replaceSymbolWindow({ stockSymbol, tradeDates, payloads }) {
      const normalizedSymbol = stockSymbol.trim().toUpperCase();
      const uniqueDates = Array.from(new Set(tradeDates)).sort();

      if (uniqueDates.length === 0) {
        return;
      }

      const symbolLiteral = escapeClickHouseString(normalizedSymbol);
      const dateInClause = buildDateInClause(uniqueDates);

      for (const table of [
        "analytics.trade_flow_daily",
        "analytics.trade_flow_tier_daily",
        "analytics.trade_flow_zone_daily",
        "analytics.trade_flow_tier_broker_daily",
        "analytics.trade_flow_zone_broker_daily",
        "analytics.trade_flow_session_daily",
        "analytics.trade_flow_session_tier_daily",
        "analytics.trade_flow_session_zone_daily",
        "analytics.trade_flow_session_tier_broker_daily",
        "analytics.trade_flow_session_zone_broker_daily",
      ]) {
        await executor.command(
          `ALTER TABLE ${table} DELETE WHERE stock_symbol = '${symbolLiteral}' AND trade_date IN (${dateInClause})`,
        );
      }

      await this.insertMany(payloads);
    },

    async insertMany(payloads) {
      if (payloads.length === 0) {
        return;
      }

      const mapped = payloads.map((payload) => mapLegacyTradeFlowToClickHouse(payload));

      await executor.insert({
        table: "analytics.trade_flow_daily",
        rows: mapped.map((entry) => entry.daily),
      });

      const tierRows = mapped.flatMap((entry) => entry.tiers);
      if (tierRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_tier_daily",
          rows: tierRows,
        });
      }

      const zoneRows = mapped.flatMap((entry) => entry.zones);
      if (zoneRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_zone_daily",
          rows: zoneRows,
        });
      }

      const tierBrokerRows = mapped.flatMap((entry) => entry.tierBrokers);
      if (tierBrokerRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_tier_broker_daily",
          rows: tierBrokerRows,
        });
      }

      const zoneBrokerRows = mapped.flatMap((entry) => entry.zoneBrokers);
      if (zoneBrokerRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_zone_broker_daily",
          rows: zoneBrokerRows,
        });
      }

      const sessionDailyRows = mapped.flatMap((entry) => entry.sessionDaily);
      if (sessionDailyRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_session_daily",
          rows: sessionDailyRows,
        });
      }

      const sessionTierRows = mapped.flatMap((entry) => entry.sessionTiers);
      if (sessionTierRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_session_tier_daily",
          rows: sessionTierRows,
        });
      }

      const sessionZoneRows = mapped.flatMap((entry) => entry.sessionZones);
      if (sessionZoneRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_session_zone_daily",
          rows: sessionZoneRows,
        });
      }

      const sessionTierBrokerRows = mapped.flatMap((entry) => entry.sessionTierBrokers);
      if (sessionTierBrokerRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_session_tier_broker_daily",
          rows: sessionTierBrokerRows,
        });
      }

      const sessionZoneBrokerRows = mapped.flatMap((entry) => entry.sessionZoneBrokers);
      if (sessionZoneBrokerRows.length > 0) {
        await executor.insert({
          table: "analytics.trade_flow_session_zone_broker_daily",
          rows: sessionZoneBrokerRows,
        });
      }
    },
  };
}
