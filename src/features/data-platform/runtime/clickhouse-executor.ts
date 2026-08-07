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

function createRuntimeClickHouseClient(): ClickHouseClient {
  const serverEnv = getServerEnv();

  return createClient({
    url: serverEnv.CLICKHOUSE_URL,
    application: "morfostocks",
    request_timeout: 60_000,
    keep_alive: {
      enabled: true,
      idle_socket_ttl: 1_000,
    },
  });
}

function getClickHouseClient(): ClickHouseClient {
  if (!globalForClickHouse.morfostocksClickHouseClient) {
    globalForClickHouse.morfostocksClickHouseClient = createRuntimeClickHouseClient();
  }

  return globalForClickHouse.morfostocksClickHouseClient;
}

function resetClickHouseClient() {
  const existingClient = globalForClickHouse.morfostocksClickHouseClient;
  globalForClickHouse.morfostocksClickHouseClient = undefined;
  void existingClient?.close().catch(() => undefined);
}

function isTransientConnectionError(error: unknown) {
  return (
    error instanceof Error &&
    ("code" in error && error.code === "ECONNRESET" || /socket hang up|ECONNRESET/i.test(error.message))
  );
}

async function withClickHouseRetry<T>(operation: (client: ClickHouseClient) => Promise<T>): Promise<T> {
  try {
    return await operation(getClickHouseClient());
  } catch (error) {
    if (!isTransientConnectionError(error)) {
      throw error;
    }

    resetClickHouseClient();
    return operation(getClickHouseClient());
  }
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
  return {
    async command(query: string) {
      await withClickHouseRetry((client) => client.command({ query }));
    },

    async insert<Row extends Record<string, unknown>>(payload: ClickHouseInsert<Row>) {
      const values = payload.rows.map((row) => sanitizeForJson(row));

      await withClickHouseRetry((client) =>
        client.insert({
          table: payload.table,
          values,
          format: "JSONEachRow",
          clickhouse_settings: {
            async_insert: 1,
            wait_for_async_insert: 1,
          },
        }),
      );
    },

    async query<Row extends Record<string, unknown>>(query: string) {
      const resultSet = await withClickHouseRetry((client) =>
        client.query({
          query,
          format: "JSON",
        }),
      );
      const result = await resultSet.json<Row>();
      return result.data;
    },
  };
}
