import {
  mapLegacyOhlcToPostgres,
  type LegacyOhlcPayload,
} from "@/features/data-platform/contracts";
import { buildBulkInsertStatement } from "@/features/data-platform/repositories/sql";
import type {
  PostgresCommandExecutor,
  SqlValue,
} from "@/features/data-platform/repositories/types";

export interface OhlcWriteRepository {
  upsertMany(payloads: LegacyOhlcPayload[]): Promise<void>;
}

type OhlcSqlRow = Record<string, SqlValue>;

const OHLC_COLUMNS = [
  "stock_symbol",
  "trading_date",
  "frequency",
  "open",
  "high",
  "low",
  "close",
  "volume",
  "value",
  "foreign_buy",
  "foreign_sell",
  "net_foreign",
] as const;

export function createOhlcWriteRepository(
  executor: PostgresCommandExecutor,
): OhlcWriteRepository {
  return {
    async upsertMany(payloads) {
      if (payloads.length === 0) {
        return;
      }

      const rows = payloads.map((payload) => mapLegacyOhlcToPostgres(payload)) as OhlcSqlRow[];
      const statement = buildBulkInsertStatement(
        "market.daily_ohlc",
        [...OHLC_COLUMNS],
        rows,
        {
          conflictColumns: ["stock_symbol", "trading_date", "frequency"],
          updateColumns: [
            "open",
            "high",
            "low",
            "close",
            "volume",
            "value",
            "foreign_buy",
            "foreign_sell",
            "net_foreign",
          ],
        },
      );

      await executor.execute(statement);
    },
  };
}
