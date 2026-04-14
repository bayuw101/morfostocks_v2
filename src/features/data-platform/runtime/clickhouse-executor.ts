import "server-only";

import {
  createClient,
  type ClickHouseClient,
} from "@clickhouse/client";

import { getServerEnv } from "@/config/server-env";
import type {
  ClickHouseCommandExecutor,
  ClickHouseInsert,
} from "@/features/data-platform/repositories";

const globalForClickHouse = globalThis as {
  morfostocksClickHouseClient?: ClickHouseClient;
};

function getClickHouseClient(): ClickHouseClient {
  if (!globalForClickHouse.morfostocksClickHouseClient) {
    const serverEnv = getServerEnv();

    globalForClickHouse.morfostocksClickHouseClient = createClient({
      url: serverEnv.CLICKHOUSE_URL,
      clickhouse_settings: {
        async_insert: 1,
        wait_for_async_insert: 1,
      },
    });
  }

  return globalForClickHouse.morfostocksClickHouseClient;
}

function sanitizeForJson<T>(value: T): T {
  if (typeof value === "bigint") {
    return value.toString() as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForJson(item)) as T;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [key, sanitizeForJson(entryValue)]),
    ) as T;
  }

  return value;
}

export function createClickHouseExecutor(): ClickHouseCommandExecutor {
  const client = getClickHouseClient();

  return {
    async command(query: string) {
      await client.command({ query });
    },

    async insert<Row extends Record<string, unknown>>(payload: ClickHouseInsert<Row>) {
      const values = payload.rows.map((row) => sanitizeForJson(row));

      await client.insert({
        table: payload.table,
        values,
        format: "JSONEachRow",
      });
    },

    async query<Row extends Record<string, unknown>>(query: string) {
      const resultSet = await client.query({
        query,
        format: "JSON",
      });
      const result = await resultSet.json<Row>();
      return result.data;
    },
  };
}
