import { buildBulkInsertStatement } from "@/features/data-platform/repositories/sql";
import type {
  PostgresCommandExecutor,
  PostgresTransactionExecutor,
} from "@/features/data-platform/repositories/types";
import type {
  OwnershipChange,
  OwnershipCurrentSnapshot,
  OwnershipHolding,
} from "@/features/ownership/types";

const OWNERSHIP_BATCH_SIZE = 1_000;

type OwnershipSnapshotRow = {
  snapshot_date: string;
  source_file_name: string;
  source_file_checksum: string;
  stock_symbol: string;
  issuer_name: string;
  investor_name: string;
  investor_type: string;
  local_foreign_code: string;
  nationality: string;
  domicile: string;
  holdings_scripless: string;
  holdings_scrip: string;
  total_holding_shares: string;
  percentage: number;
};

export type OwnershipUploadedFileRecord = {
  snapshot_date: string;
  previous_snapshot_date: string | null;
  source_file_name: string;
  source_file_checksum: string;
  upload_mode: "initial_seed" | "replace_same_snapshot" | "advanced_snapshot";
  parsed_count: number;
  current_count: number;
  change_count: number;
  added_count: number;
  removed_count: number;
  increase_count: number;
  decrease_count: number;
  uploaded_at: string;
};

export interface OwnershipWriteRepository {
  getCurrentSnapshot(): Promise<OwnershipCurrentSnapshot | null>;
  findUploadByChecksum(checksum: string): Promise<OwnershipUploadedFileRecord | null>;
  replaceCurrentSnapshot(params: {
    snapshotDate: string;
    previousSnapshotDate?: string | null;
    sourceFileName: string;
    sourceFileChecksum: string;
    uploadMode: "initial_seed" | "replace_same_snapshot" | "advanced_snapshot";
    parsedCount: number;
    currentCount: number;
    changeSummary: {
      added: number;
      removed: number;
      increase: number;
      decrease: number;
    };
    currentRows: OwnershipHolding[];
    changes: OwnershipChange[];
  }): Promise<void>;
}

function chunkRows<T>(rows: T[], size: number) {
  const chunks: T[][] = [];

  for (let index = 0; index < rows.length; index += size) {
    chunks.push(rows.slice(index, index + size));
  }

  return chunks;
}

function normalizeHoldingRecord(row: OwnershipSnapshotRow): OwnershipHolding {
  const localForeignCode = row.local_foreign_code === "D" || row.local_foreign_code === "F"
    ? row.local_foreign_code
    : "U";

  return {
    snapshotDate: row.snapshot_date,
    stockSymbol: row.stock_symbol,
    issuerName: row.issuer_name,
    investorName: row.investor_name,
    investorType: row.investor_type,
    localForeignCode,
    nationality: row.nationality,
    domicile: row.domicile,
    holdingsScripless: BigInt(row.holdings_scripless),
    holdingsScrip: BigInt(row.holdings_scrip),
    totalHoldingShares: BigInt(row.total_holding_shares),
    percentage: Number(row.percentage),
  };
}

async function insertCurrentRows(
  executor: PostgresTransactionExecutor,
  params: {
    snapshotDate: string;
    sourceFileName: string;
    sourceFileChecksum: string;
    rows: OwnershipHolding[];
  },
) {
  for (const batch of chunkRows(params.rows, OWNERSHIP_BATCH_SIZE)) {
    await executor.execute(
      buildBulkInsertStatement(
        "market.ownership_current",
        [
          "snapshot_date",
          "stock_symbol",
          "issuer_name",
          "investor_name",
          "investor_type",
          "local_foreign_code",
          "nationality",
          "domicile",
          "holdings_scripless",
          "holdings_scrip",
          "total_holding_shares",
          "percentage",
          "source_file_name",
          "source_file_checksum",
        ],
        batch.map((row) => ({
          snapshot_date: params.snapshotDate,
          stock_symbol: row.stockSymbol,
          issuer_name: row.issuerName,
          investor_name: row.investorName,
          investor_type: row.investorType,
          local_foreign_code: row.localForeignCode,
          nationality: row.nationality,
          domicile: row.domicile,
          holdings_scripless: row.holdingsScripless,
          holdings_scrip: row.holdingsScrip,
          total_holding_shares: row.totalHoldingShares,
          percentage: row.percentage,
          source_file_name: params.sourceFileName,
          source_file_checksum: params.sourceFileChecksum,
        })),
        {
          conflictColumns: ["stock_symbol", "investor_name"],
          updateColumns: [
            "snapshot_date",
            "issuer_name",
            "investor_type",
            "local_foreign_code",
            "nationality",
            "domicile",
            "holdings_scripless",
            "holdings_scrip",
            "total_holding_shares",
            "percentage",
            "source_file_name",
            "source_file_checksum",
          ],
        },
      ),
    );
  }
}

async function upsertChanges(
  executor: PostgresTransactionExecutor,
  changes: OwnershipChange[],
) {
  for (const batch of chunkRows(changes, OWNERSHIP_BATCH_SIZE)) {
    await executor.execute(
      buildBulkInsertStatement(
        "market.ownership_changes",
        [
          "snapshot_date",
          "stock_symbol",
          "issuer_name",
          "investor_name",
          "investor_type",
          "local_foreign_code",
          "nationality",
          "domicile",
          "change_type",
          "previous_holdings_scripless",
          "new_holdings_scripless",
          "change_holdings_scripless",
          "previous_holdings_scrip",
          "new_holdings_scrip",
          "change_holdings_scrip",
          "previous_total_holding_shares",
          "new_total_holding_shares",
          "change_total_holding_shares",
          "previous_percentage",
          "new_percentage",
          "change_percentage",
          "source_file_name",
          "source_file_checksum",
        ],
        batch.map((row) => ({
          snapshot_date: row.snapshotDate,
          stock_symbol: row.stockSymbol,
          issuer_name: row.issuerName,
          investor_name: row.investorName,
          investor_type: row.investorType,
          local_foreign_code: row.localForeignCode,
          nationality: row.nationality,
          domicile: row.domicile,
          change_type: row.changeType,
          previous_holdings_scripless: row.previousHoldingsScripless,
          new_holdings_scripless: row.newHoldingsScripless,
          change_holdings_scripless: row.changeHoldingsScripless,
          previous_holdings_scrip: row.previousHoldingsScrip,
          new_holdings_scrip: row.newHoldingsScrip,
          change_holdings_scrip: row.changeHoldingsScrip,
          previous_total_holding_shares: row.previousTotalHoldingShares,
          new_total_holding_shares: row.newTotalHoldingShares,
          change_total_holding_shares: row.changeTotalHoldingShares,
          previous_percentage: row.previousPercentage,
          new_percentage: row.newPercentage,
          change_percentage: row.changePercentage,
          source_file_name: row.sourceFileName,
          source_file_checksum: row.sourceFileChecksum,
        })),
        {
          conflictColumns: ["snapshot_date", "stock_symbol", "investor_name"],
          updateColumns: [
            "issuer_name",
            "investor_type",
            "local_foreign_code",
            "nationality",
            "domicile",
            "change_type",
            "previous_holdings_scripless",
            "new_holdings_scripless",
            "change_holdings_scripless",
            "previous_holdings_scrip",
            "new_holdings_scrip",
            "change_holdings_scrip",
            "previous_total_holding_shares",
            "new_total_holding_shares",
            "change_total_holding_shares",
            "previous_percentage",
            "new_percentage",
            "change_percentage",
            "source_file_name",
            "source_file_checksum",
          ],
        },
      ),
    );
  }
}

export function createOwnershipWriteRepository(
  executor: PostgresCommandExecutor,
): OwnershipWriteRepository {
  return {
    async getCurrentSnapshot() {
      const rows = await executor.query<OwnershipSnapshotRow>({
        text: `
          SELECT
            current_row."snapshot_date"::text AS "snapshot_date",
            current_row."source_file_name" AS "source_file_name",
            current_row."source_file_checksum" AS "source_file_checksum",
            current_row."stock_symbol" AS "stock_symbol",
            current_row."issuer_name" AS "issuer_name",
            current_row."investor_name" AS "investor_name",
            current_row."investor_type" AS "investor_type",
            current_row."local_foreign_code" AS "local_foreign_code",
            current_row."nationality" AS "nationality",
            current_row."domicile" AS "domicile",
            current_row."holdings_scripless"::text AS "holdings_scripless",
            current_row."holdings_scrip"::text AS "holdings_scrip",
            current_row."total_holding_shares"::text AS "total_holding_shares",
            current_row."percentage"::double precision AS "percentage"
          FROM "market"."ownership_current" current_row
          ORDER BY
            current_row."stock_symbol" ASC,
            current_row."investor_name" ASC
        `,
        values: [],
      });

      if (rows.length === 0) {
        return null;
      }

      return {
        snapshotDate: rows[0].snapshot_date,
        sourceFileName: rows[0].source_file_name,
        sourceFileChecksum: rows[0].source_file_checksum,
        rows: rows.map(normalizeHoldingRecord),
      };
    },

    async findUploadByChecksum(checksum) {
      const normalizedChecksum = checksum.trim().toLowerCase();
      if (!normalizedChecksum) {
        return null;
      }

      const rows = await executor.query<OwnershipUploadedFileRecord>({
        text: `
          SELECT
            upload_row."snapshot_date"::text AS "snapshot_date",
            upload_row."previous_snapshot_date"::text AS "previous_snapshot_date",
            upload_row."source_file_name" AS "source_file_name",
            upload_row."source_file_checksum" AS "source_file_checksum",
            upload_row."upload_mode" AS "upload_mode",
            upload_row."parsed_count" AS "parsed_count",
            upload_row."current_count" AS "current_count",
            upload_row."change_count" AS "change_count",
            upload_row."added_count" AS "added_count",
            upload_row."removed_count" AS "removed_count",
            upload_row."increase_count" AS "increase_count",
            upload_row."decrease_count" AS "decrease_count",
            upload_row."uploaded_at"::text AS "uploaded_at"
          FROM "market"."ownership_uploads" upload_row
          WHERE LOWER(upload_row."source_file_checksum") = $1
          LIMIT 1
        `,
        values: [normalizedChecksum],
      });

      return rows[0] ?? null;
    },

    async replaceCurrentSnapshot({
      snapshotDate,
      previousSnapshotDate = null,
      sourceFileName,
      sourceFileChecksum,
      uploadMode,
      parsedCount,
      currentCount,
      changeSummary,
      currentRows,
      changes,
    }) {
      await executor.transaction(async (tx) => {
        if (changes.length > 0) {
          await upsertChanges(tx, changes);
        }

        await tx.execute({
          text: `DELETE FROM "market"."ownership_current"`,
          values: [],
        });

        if (currentRows.length > 0) {
          await insertCurrentRows(tx, {
            snapshotDate,
            sourceFileName,
            sourceFileChecksum,
            rows: currentRows,
          });
        }

        await tx.execute({
          text: `
            INSERT INTO "market"."ownership_uploads" (
              "snapshot_date",
              "previous_snapshot_date",
              "source_file_name",
              "source_file_checksum",
              "upload_mode",
              "parsed_count",
              "current_count",
              "change_count",
              "added_count",
              "removed_count",
              "increase_count",
              "decrease_count"
            )
            VALUES ($1::date, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          `,
          values: [
            snapshotDate,
            previousSnapshotDate,
            sourceFileName,
            sourceFileChecksum,
            uploadMode,
            parsedCount,
            currentCount,
            changes.length,
            changeSummary.added,
            changeSummary.removed,
            changeSummary.increase,
            changeSummary.decrease,
          ],
        });
      });
    },
  };
}
