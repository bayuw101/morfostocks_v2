export type SqlScalarValue = string | number | boolean | bigint | Date | null;
export type SqlValue = SqlScalarValue | readonly SqlScalarValue[];

export type SqlStatement = {
  text: string;
  values: SqlValue[];
};

export interface PostgresTransactionExecutor {
  execute(statement: SqlStatement): Promise<void>;
  query<Row extends Record<string, unknown>>(statement: SqlStatement): Promise<Row[]>;
}

export interface PostgresCommandExecutor extends PostgresTransactionExecutor {
  transaction<T>(run: (executor: PostgresTransactionExecutor) => Promise<T>): Promise<T>;
}

export interface ClickHouseInsert<Row extends Record<string, unknown>> {
  table: string;
  rows: Row[];
}

export interface ClickHouseCommandExecutor {
  command(query: string): Promise<void>;
  insert<Row extends Record<string, unknown>>(payload: ClickHouseInsert<Row>): Promise<void>;
  query<Row extends Record<string, unknown>>(query: string): Promise<Row[]>;
}
