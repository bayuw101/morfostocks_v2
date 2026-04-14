import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type {
  DataPlatformRepositories,
  OwnershipWriteRepository,
  ReferenceWriteRepository,
} from "@/features/data-platform/repositories";
import { parseOwnershipPdfBuffer } from "@/features/ownership/ownership-pdf-parser";
import {
  buildOwnershipChanges,
  syncOwnershipUpload,
} from "@/features/ownership/sync-ownership-upload";
import type { OwnershipCurrentSnapshot, OwnershipHolding } from "@/features/ownership/types";

async function readOwnershipPdfBuffer(fileName: string) {
  const absolutePath = path.join(process.cwd(), "public", "ownership", fileName);
  return readFile(absolutePath);
}

function createCurrentSnapshot(params: {
  snapshotDate: string;
  rows: OwnershipHolding[];
  sourceFileName: string;
  sourceFileChecksum?: string;
}): OwnershipCurrentSnapshot {
  return {
    snapshotDate: params.snapshotDate,
    sourceFileName: params.sourceFileName,
    sourceFileChecksum: params.sourceFileChecksum ?? `${params.sourceFileName}-checksum`,
    rows: params.rows,
  };
}

function createRepositories(currentSnapshot: OwnershipCurrentSnapshot | null) {
  let current = currentSnapshot;
  const uploads = new Map<string, {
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
  }>();

  const referenceEnsureStocks = vi.fn(async () => undefined);
  const replaceCurrentSnapshot = vi.fn(
    async (params: Parameters<OwnershipWriteRepository["replaceCurrentSnapshot"]>[0]) => {
      current = {
        snapshotDate: params.snapshotDate,
        sourceFileName: params.sourceFileName,
        sourceFileChecksum: params.sourceFileChecksum,
        rows: params.currentRows,
      };

      uploads.set(params.sourceFileChecksum, {
        snapshot_date: params.snapshotDate,
        previous_snapshot_date: params.previousSnapshotDate ?? null,
        source_file_name: params.sourceFileName,
        source_file_checksum: params.sourceFileChecksum,
        upload_mode: params.uploadMode,
        parsed_count: params.parsedCount,
        current_count: params.currentCount,
        change_count: params.changes.length,
        added_count: params.changeSummary.added,
        removed_count: params.changeSummary.removed,
        increase_count: params.changeSummary.increase,
        decrease_count: params.changeSummary.decrease,
        uploaded_at: new Date().toISOString(),
      });
    },
  );

  const referenceRepository: ReferenceWriteRepository = {
    ensureStocks: referenceEnsureStocks,
    upsertStocks: vi.fn(async () => undefined),
    upsertBrokers: vi.fn(async () => undefined),
  };

  const ownershipRepository: OwnershipWriteRepository = {
    getCurrentSnapshot: async () => current,
    findUploadByChecksum: async (checksum) => uploads.get(checksum) ?? null,
    replaceCurrentSnapshot: replaceCurrentSnapshot,
  };

  const repositories: Pick<DataPlatformRepositories, "reference" | "ownership"> = {
    reference: referenceRepository,
    ownership: ownershipRepository,
  };

  return {
    repositories,
    referenceEnsureStocks,
    replaceCurrentSnapshot,
    getCurrentSnapshot: () => current,
  };
}

function createHolding(params: {
  investorName: string;
  totalHoldingShares: bigint;
  percentage: number;
}): OwnershipHolding {
  return {
    snapshotDate: "2026-02-27",
    stockSymbol: "AADI",
    issuerName: "Adaro Andalan Indonesia Tbk.",
    investorName: params.investorName,
    investorType: "ID",
    localForeignCode: "D",
    nationality: "ID",
    domicile: "JAKARTA",
    holdingsScripless: params.totalHoldingShares,
    holdingsScrip: BigInt(0),
    totalHoldingShares: params.totalHoldingShares,
    percentage: params.percentage,
  };
}

describe("syncOwnershipUpload", () => {
  it("matches reordered investor names as the same holder during diffing", () => {
    const { changes, summary } = buildOwnershipChanges({
      baseline: [
        createHolding({
          investorName: "LO KHENG HONG. DRS",
          totalHoldingShares: BigInt("1000000"),
          percentage: 2,
        }),
      ],
      next: [
        createHolding({
          investorName: "DRS LO KHENG HONG",
          totalHoldingShares: BigInt("1200000"),
          percentage: 2.4,
        }),
      ],
      snapshotDate: "2026-03-31",
      sourceFileName: "3.pdf",
      sourceFileChecksum: "checksum-3",
    });

    expect(changes).toHaveLength(1);
    expect(changes[0]?.changeType).toBe("increase");
    expect(changes[0]?.investorName).toBe("DRS LO KHENG HONG");
    expect(changes[0]?.changeTotalHoldingShares).toBe(BigInt("200000"));
    expect(summary).toEqual({
      added: 0,
      removed: 0,
      increase: 1,
      decrease: 0,
    });
  });

  it(
    "seeds current ownership state without creating change logs on first upload",
    async () => {
      const { repositories, replaceCurrentSnapshot, referenceEnsureStocks } = createRepositories(null);
      const result = await syncOwnershipUpload({
        fileName: "1.pdf",
        buffer: await readOwnershipPdfBuffer("1.pdf"),
        repositories,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }

      expect(result.mode).toBe("initial_seed");
      expect(result.changeCount).toBe(0);
      expect(referenceEnsureStocks).toHaveBeenCalledTimes(1);
      expect(replaceCurrentSnapshot).toHaveBeenCalledTimes(1);
      expect(replaceCurrentSnapshot.mock.calls[0]?.[0].changes).toHaveLength(0);
    },
    20_000,
  );

  it(
    "diffs same-day uploads and still records ownership changes when the PDF content changed",
    async () => {
      const baselineSnapshot = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("1.pdf"));
      const { repositories } = createRepositories(
        createCurrentSnapshot({
          snapshotDate: baselineSnapshot.snapshotDate,
          rows: baselineSnapshot.rows,
          sourceFileName: "1.pdf",
        }),
      );

      const result = await syncOwnershipUpload({
        fileName: "2.pdf",
        buffer: await readOwnershipPdfBuffer("2.pdf"),
        repositories,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }

      expect(result.mode).toBe("replace_same_snapshot");
      expect(result.snapshotDate).toBe("2026-02-27");
      expect(result.changeCount).toBeGreaterThan(0);
      expect(
        result.changeSummary.added +
          result.changeSummary.increase +
          result.changeSummary.decrease +
          result.changeSummary.removed,
      ).toBe(result.changeCount);
    },
    20_000,
  );

  it(
    "rejects a file that matches the active current snapshot checksum",
    async () => {
      const buffer = await readOwnershipPdfBuffer("1.pdf");
      const baselineSnapshot = await parseOwnershipPdfBuffer(buffer);
      const checksum = createHash("sha256").update(buffer).digest("hex");
      const { repositories } = createRepositories(
        createCurrentSnapshot({
          snapshotDate: baselineSnapshot.snapshotDate,
          rows: baselineSnapshot.rows,
          sourceFileName: "1.pdf",
          sourceFileChecksum: checksum,
        }),
      );

      const result = await syncOwnershipUpload({
        fileName: "1.pdf",
        buffer,
        repositories,
      });

      expect(result.ok).toBe(false);
      if (result.ok) {
        return;
      }

      expect(result.error).toContain("snapshot aktif");
    },
    20_000,
  );

  it(
    "rejects uploads that move ownership state backwards in time",
    async () => {
      const latestSnapshot = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("3.pdf"));
      const { repositories } = createRepositories(
        createCurrentSnapshot({
          snapshotDate: latestSnapshot.snapshotDate,
          rows: latestSnapshot.rows,
          sourceFileName: "3.pdf",
        }),
      );

      const result = await syncOwnershipUpload({
        fileName: "2.pdf",
        buffer: await readOwnershipPdfBuffer("2.pdf"),
        repositories,
      });

      expect(result.ok).toBe(false);
      if (result.ok) {
        return;
      }

      expect(result.error).toContain("chronological order");
    },
    20_000,
  );

  it(
    "rejects a file that has already been uploaded before",
    async () => {
      const { repositories } = createRepositories(null);
      const buffer = await readOwnershipPdfBuffer("1.pdf");

      const firstResult = await syncOwnershipUpload({
        fileName: "1.pdf",
        buffer,
        repositories,
      });
      expect(firstResult.ok).toBe(true);

      const duplicateResult = await syncOwnershipUpload({
        fileName: "1.pdf",
        buffer,
        repositories,
      });

      expect(duplicateResult.ok).toBe(false);
      if (duplicateResult.ok) {
        return;
      }

      expect(duplicateResult.error).toContain("sudah pernah diupload");
    },
    20_000,
  );
});
