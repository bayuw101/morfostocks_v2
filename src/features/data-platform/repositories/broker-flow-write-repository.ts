import {
  mapBrokerFlowDailyToClickHouse,
  type BrokerFlowDailyPayload,
} from "@/features/data-platform/contracts";
import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export interface BrokerFlowWriteRepository {
  listExistingTradeDates(params: {
    brokerCode: string;
    tradeDates: string[];
  }): Promise<string[]>;
  replaceBrokerWindow(params: {
    brokerCode: string;
    tradeDates: string[];
    rows: BrokerFlowDailyPayload[];
  }): Promise<void>;
  insertDailyRows(payloads: BrokerFlowDailyPayload[]): Promise<void>;
}

function escapeClickHouseString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

function buildDateInClause(dates: string[]): string {
  return dates
    .map((date) => `toDate('${escapeClickHouseString(date)}')`)
    .join(", ");
}

export function createBrokerFlowWriteRepository(
  executor: ClickHouseCommandExecutor,
): BrokerFlowWriteRepository {
  return {
    async listExistingTradeDates({ brokerCode, tradeDates }) {
      const normalizedBrokerCode = brokerCode.trim().toUpperCase();
      const uniqueDates = Array.from(new Set(tradeDates)).sort();

      if (uniqueDates.length === 0) {
        return [];
      }

      const dateInClause = buildDateInClause(uniqueDates);
      const brokerLiteral = escapeClickHouseString(normalizedBrokerCode);
      const rows = await executor.query<{ trade_date: string }>(`
        SELECT DISTINCT trade_date
        FROM analytics.broker_flow_daily
        WHERE broker_code = '${brokerLiteral}'
          AND trade_date IN (${dateInClause})
        ORDER BY trade_date ASC
      `);

      return rows.map((row) => row.trade_date);
    },

    async replaceBrokerWindow({ brokerCode, tradeDates, rows }) {
      const normalizedBrokerCode = brokerCode.trim().toUpperCase();
      const uniqueDates = Array.from(new Set(tradeDates)).sort();

      if (uniqueDates.length === 0) {
        return;
      }

      const dateInClause = buildDateInClause(uniqueDates);
      const brokerLiteral = escapeClickHouseString(normalizedBrokerCode);

      await executor.command(
        `ALTER TABLE analytics.broker_flow_daily DELETE WHERE broker_code = '${brokerLiteral}' AND trade_date IN (${dateInClause})`,
      );

      await this.insertDailyRows(rows);
    },

    async insertDailyRows(payloads) {
      if (payloads.length === 0) {
        return;
      }

      await executor.insert({
        table: "analytics.broker_flow_daily",
        rows: payloads.map((payload) => mapBrokerFlowDailyToClickHouse(payload)),
      });
    },
  };
}
