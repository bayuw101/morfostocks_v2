import type { SqlStatement, SqlValue } from "@/features/data-platform/repositories/types";

type SqlRow = Record<string, SqlValue>;

function quoteIdentifier(identifier: string): string {
  return identifier
    .split(".")
    .map((part) => `"${part.replaceAll('"', '""')}"`)
    .join(".");
}

export function buildBulkInsertStatement(
  table: string,
  columns: string[],
  rows: SqlRow[],
  options?: {
    conflictColumns?: string[];
    updateColumns?: string[];
  },
): SqlStatement {
  if (rows.length === 0) {
    throw new Error("buildBulkInsertStatement requires at least one row");
  }

  const quotedColumns = columns.map(quoteIdentifier);
  const values: SqlValue[] = [];
  let placeholder = 1;

  const valuesClause = rows
    .map((row) => {
      const placeholders = columns.map((column) => {
        values.push(row[column] ?? null);
        const current = `$${placeholder}`;
        placeholder += 1;
        return current;
      });

      return `(${placeholders.join(", ")})`;
    })
    .join(", ");

  const conflictColumns = options?.conflictColumns ?? [];
  const updateColumns = options?.updateColumns ?? [];

  let text = `INSERT INTO ${quoteIdentifier(table)} (${quotedColumns.join(", ")}) VALUES ${valuesClause}`;

  if (conflictColumns.length > 0 && updateColumns.length > 0) {
    text += ` ON CONFLICT (${conflictColumns.map(quoteIdentifier).join(", ")}) DO UPDATE SET ${updateColumns
      .map((column) => `${quoteIdentifier(column)} = EXCLUDED.${quoteIdentifier(column)}`)
      .join(", ")}`;
  } else if (conflictColumns.length > 0) {
    text += ` ON CONFLICT (${conflictColumns.map(quoteIdentifier).join(", ")}) DO NOTHING`;
  }

  return { text, values };
}
