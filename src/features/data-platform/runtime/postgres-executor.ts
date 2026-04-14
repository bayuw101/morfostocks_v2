import "server-only";

import { Pool, type QueryResultRow } from "pg";

import { getServerEnv } from "@/config/server-env";
import type {
  PostgresCommandExecutor,
  PostgresTransactionExecutor,
  SqlStatement,
} from "@/features/data-platform/repositories";

const globalForPostgres = globalThis as {
  morfostocksPostgresPool?: Pool;
};

function getPostgresPool(): Pool {
  if (!globalForPostgres.morfostocksPostgresPool) {
    const serverEnv = getServerEnv();

    globalForPostgres.morfostocksPostgresPool = new Pool({
      connectionString: serverEnv.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }

  return globalForPostgres.morfostocksPostgresPool;
}

export function createPostgresExecutor(): PostgresCommandExecutor {
  const pool = getPostgresPool();

  function createScopedExecutor(queryable: {
    query: (text: string, values: readonly unknown[]) => Promise<{ rows: QueryResultRow[] }>;
  }): PostgresTransactionExecutor {
    return {
      async execute(statement: SqlStatement) {
        await queryable.query(statement.text, statement.values);
      },

      async query<Row extends Record<string, unknown>>(statement: SqlStatement): Promise<Row[]> {
        const result = await queryable.query(statement.text, statement.values);
        return result.rows as Row[];
      },
    };
  }

  return {
    async execute(statement: SqlStatement) {
      await pool.query(statement.text, statement.values);
    },

    async query<Row extends Record<string, unknown>>(statement: SqlStatement): Promise<Row[]> {
      const result = await pool.query<QueryResultRow>(statement.text, statement.values);
      return result.rows as Row[];
    },

    async transaction<T>(run: (executor: PostgresTransactionExecutor) => Promise<T>) {
      const client = await pool.connect();

      try {
        await client.query("BEGIN");
        const result = await run(createScopedExecutor(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
