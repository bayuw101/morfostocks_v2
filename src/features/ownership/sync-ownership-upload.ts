import { createHash } from "node:crypto";

import { retryCollectorTask } from "@/features/collectors/shared/stockbit-collector";
import type { DataPlatformRepositories } from "@/features/data-platform/repositories";
import { buildOwnershipHolderKey } from "@/features/ownership/ownership-investor-key";
import { parseOwnershipXlsxBuffer } from "@/features/ownership/ownership-xlsx-parser";
import type {
  OwnershipChange,
  OwnershipChangeSummary,
  OwnershipCurrentSnapshot,
  OwnershipHolding,
} from "@/features/ownership/types";

export type SyncOwnershipUploadResult =
  | {
      ok: true;
      snapshotDate: string;
      sourceFileName: string;
      sourceFileChecksum: string;
      mode: "initial_seed" | "replace_same_snapshot" | "advanced_snapshot";
      parsedCount: number;
      currentCount: number;
      changeCount: number;
      changeSummary: OwnershipChangeSummary;
      previousSnapshotDate?: string | null;
    }
  | {
      ok: false;
      error: string;
    };

function createEmptySummary(): OwnershipChangeSummary {
  return {
    added: 0,
    removed: 0,
    increase: 0,
    decrease: 0,
  };
}

function buildOwnershipKey(row: OwnershipHolding) {
  return buildOwnershipHolderKey(row.stockSymbol, row.investorName);
}

function compareSnapshotDates(left: string, right: string) {
  return left.localeCompare(right);
}

export function buildOwnershipChanges(params: {
  baseline: OwnershipHolding[];
  next: OwnershipHolding[];
  snapshotDate: string;
  sourceFileName: string;
  sourceFileChecksum: string;
}) {
  const baselineMap = new Map<string, OwnershipHolding>();
  const remainingBaselineKeys = new Set<string>();

  for (const row of params.baseline) {
    const key = buildOwnershipKey(row);
    baselineMap.set(key, row);
    remainingBaselineKeys.add(key);
  }

  const changes: OwnershipChange[] = [];
  const summary = createEmptySummary();

  for (const row of params.next) {
    const key = buildOwnershipKey(row);
    const previous = baselineMap.get(key);

    if (!previous) {
      changes.push({
        snapshotDate: params.snapshotDate,
        stockSymbol: row.stockSymbol,
        issuerName: row.issuerName,
        investorName: row.investorName,
        investorType: row.investorType,
        localForeignCode: row.localForeignCode,
        nationality: row.nationality,
        domicile: row.domicile,
        changeType: "added",
        previousHoldingsScripless: BigInt(0),
        newHoldingsScripless: row.holdingsScripless,
        changeHoldingsScripless: row.holdingsScripless,
        previousHoldingsScrip: BigInt(0),
        newHoldingsScrip: row.holdingsScrip,
        changeHoldingsScrip: row.holdingsScrip,
        previousTotalHoldingShares: BigInt(0),
        newTotalHoldingShares: row.totalHoldingShares,
        changeTotalHoldingShares: row.totalHoldingShares,
        previousPercentage: 0,
        newPercentage: row.percentage,
        changePercentage: Number(row.percentage.toFixed(6)),
        sourceFileName: params.sourceFileName,
        sourceFileChecksum: params.sourceFileChecksum,
      });
      summary.added += 1;
      continue;
    }

    remainingBaselineKeys.delete(key);
    const changeTotalHoldingShares = row.totalHoldingShares - previous.totalHoldingShares;

    if (changeTotalHoldingShares === BigInt(0)) {
      continue;
    }

    const changeType = changeTotalHoldingShares > BigInt(0) ? "increase" : "decrease";
    summary[changeType] += 1;

    changes.push({
      snapshotDate: params.snapshotDate,
      stockSymbol: row.stockSymbol,
      issuerName: row.issuerName,
      investorName: row.investorName,
      investorType: row.investorType,
      localForeignCode: row.localForeignCode,
      nationality: row.nationality,
      domicile: row.domicile,
      changeType,
      previousHoldingsScripless: previous.holdingsScripless,
      newHoldingsScripless: row.holdingsScripless,
      changeHoldingsScripless: row.holdingsScripless - previous.holdingsScripless,
      previousHoldingsScrip: previous.holdingsScrip,
      newHoldingsScrip: row.holdingsScrip,
      changeHoldingsScrip: row.holdingsScrip - previous.holdingsScrip,
      previousTotalHoldingShares: previous.totalHoldingShares,
      newTotalHoldingShares: row.totalHoldingShares,
      changeTotalHoldingShares,
      previousPercentage: previous.percentage,
      newPercentage: row.percentage,
      changePercentage: Number((row.percentage - previous.percentage).toFixed(6)),
      sourceFileName: params.sourceFileName,
      sourceFileChecksum: params.sourceFileChecksum,
    });
  }

  for (const key of remainingBaselineKeys) {
    const previous = baselineMap.get(key);
    if (!previous) {
      continue;
    }

    changes.push({
      snapshotDate: params.snapshotDate,
      stockSymbol: previous.stockSymbol,
      issuerName: previous.issuerName,
      investorName: previous.investorName,
      investorType: previous.investorType,
      localForeignCode: previous.localForeignCode,
      nationality: previous.nationality,
      domicile: previous.domicile,
      changeType: "removed",
      previousHoldingsScripless: previous.holdingsScripless,
      newHoldingsScripless: BigInt(0),
      changeHoldingsScripless: -previous.holdingsScripless,
      previousHoldingsScrip: previous.holdingsScrip,
      newHoldingsScrip: BigInt(0),
      changeHoldingsScrip: -previous.holdingsScrip,
      previousTotalHoldingShares: previous.totalHoldingShares,
      newTotalHoldingShares: BigInt(0),
      changeTotalHoldingShares: -previous.totalHoldingShares,
      previousPercentage: previous.percentage,
      newPercentage: 0,
      changePercentage: Number((-previous.percentage).toFixed(6)),
      sourceFileName: params.sourceFileName,
      sourceFileChecksum: params.sourceFileChecksum,
    });
    summary.removed += 1;
  }

  return {
    changes,
    summary,
  };
}

function resolveSnapshotMode(
  currentSnapshot: OwnershipCurrentSnapshot | null,
  nextSnapshotDate: string,
) {
  if (!currentSnapshot) {
    return { mode: "initial_seed" as const, previousSnapshotDate: null };
  }

  const comparison = compareSnapshotDates(nextSnapshotDate, currentSnapshot.snapshotDate);

  if (comparison < 0) {
    throw new Error(
      `Uploaded snapshot ${nextSnapshotDate} is older than current snapshot ${currentSnapshot.snapshotDate}. Upload files in chronological order.`,
    );
  }

  if (comparison === 0) {
    return {
      mode: "replace_same_snapshot" as const,
      previousSnapshotDate: currentSnapshot.snapshotDate,
    };
  }

  return {
    mode: "advanced_snapshot" as const,
    previousSnapshotDate: currentSnapshot.snapshotDate,
  };
}

export async function syncOwnershipUpload(params: {
  fileName: string;
  buffer: Buffer;
  repositories: Pick<DataPlatformRepositories, "reference" | "ownership">;
}): Promise<SyncOwnershipUploadResult> {
  try {
    const normalizedFileName = params.fileName.trim() || "ownership-upload.xlsx";

    if (!normalizedFileName.toLowerCase().endsWith(".xlsx")) {
      return {
        ok: false,
        error: "Manual ownership upload hanya menerima file XLSX.",
      };
    }

    const sourceFileChecksum = createHash("sha256").update(params.buffer).digest("hex");
    const existingUpload = await params.repositories.ownership.findUploadByChecksum(sourceFileChecksum);
    const currentSnapshot = await params.repositories.ownership.getCurrentSnapshot();

    if (existingUpload) {
      return {
        ok: false,
        error: `File ini sudah pernah diupload pada snapshot ${existingUpload.snapshot_date} (${existingUpload.source_file_name}). Duplicate historical upload tidak diizinkan.`,
      };
    }

    if (currentSnapshot?.sourceFileChecksum === sourceFileChecksum) {
      return {
        ok: false,
        error: `File ini sudah menjadi snapshot aktif pada tanggal ${currentSnapshot.snapshotDate} (${currentSnapshot.sourceFileName}). Duplicate upload tidak diizinkan.`,
      };
    }

    const parsedSnapshot = await retryCollectorTask(
      async () => parseOwnershipXlsxBuffer(params.buffer),
      {
        maxAttempts: 2,
      },
    );
    const snapshotMode = resolveSnapshotMode(currentSnapshot, parsedSnapshot.snapshotDate);
    const uniqueSymbols = Array.from(
      new Set(parsedSnapshot.rows.map((row) => row.stockSymbol.trim().toUpperCase()).filter(Boolean)),
    );

    if (uniqueSymbols.length > 0) {
      await params.repositories.reference.ensureStocks(uniqueSymbols);
    }

    const diff =
      currentSnapshot
        ? buildOwnershipChanges({
            baseline: currentSnapshot.rows,
            next: parsedSnapshot.rows,
            snapshotDate: parsedSnapshot.snapshotDate,
            sourceFileName: normalizedFileName,
            sourceFileChecksum,
          })
        : {
            changes: [] as OwnershipChange[],
            summary: createEmptySummary(),
          };

    await params.repositories.ownership.replaceCurrentSnapshot({
      snapshotDate: parsedSnapshot.snapshotDate,
      previousSnapshotDate: snapshotMode.previousSnapshotDate,
      sourceFileName: normalizedFileName,
      sourceFileChecksum,
      uploadMode: snapshotMode.mode,
      parsedCount: parsedSnapshot.rows.length,
      currentCount: parsedSnapshot.rows.length,
      changeSummary: diff.summary,
      currentRows: parsedSnapshot.rows,
      changes: diff.changes,
    });

    return {
      ok: true,
      snapshotDate: parsedSnapshot.snapshotDate,
      sourceFileName: normalizedFileName,
      sourceFileChecksum,
      mode: snapshotMode.mode,
      parsedCount: parsedSnapshot.rows.length,
      currentCount: parsedSnapshot.rows.length,
      changeCount: diff.changes.length,
      changeSummary: diff.summary,
      previousSnapshotDate: snapshotMode.previousSnapshotDate,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Ownership upload gagal diproses.",
    };
  }
}
