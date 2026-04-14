import type { ClickHouseCommandExecutor } from "@/features/data-platform/repositories/types";

export type NetPressureTradeWriteRow = {
  observed_at: string;
  trade_date: string;
  stock_symbol: string;
  price: number;
  lot: number;
  action: "BUY" | "SELL";
  source: string;
  session_id: string;
};

export interface NetPressureWriteRepository {
  insertMany(rows: NetPressureTradeWriteRow[]): Promise<void>;
}

export function createNetPressureWriteRepository(
  executor: ClickHouseCommandExecutor,
): NetPressureWriteRepository {
  return {
    async insertMany(rows) {
      if (rows.length === 0) {
        return;
      }

      await executor.insert({
        table: "analytics.net_pressure_trade_raw",
        rows,
      });
    },
  };
}
