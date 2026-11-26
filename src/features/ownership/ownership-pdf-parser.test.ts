import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseOwnershipPdfBuffer } from "@/features/ownership/ownership-pdf-parser";
import { buildOwnershipChanges } from "@/features/ownership/sync-ownership-upload";

async function readOwnershipPdfBuffer(fileName: string) {
  const absolutePath = path.join(process.cwd(), "public", "ownership", fileName);
  return readFile(absolutePath);
}

function findHolding(
  snapshot: Awaited<ReturnType<typeof parseOwnershipPdfBuffer>>,
  stockSymbol: string,
  investorName: string,
) {
  return snapshot.rows.find(
    (row) => row.stockSymbol === stockSymbol && row.investorName === investorName,
  );
}

describe("ownership pdf parser", () => {
  it(
    "parses legacy-style ownership pdf rows into a normalized snapshot",
    async () => {
      const snapshot = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("1.pdf"));
      const persadaRow = findHolding(snapshot, "AADI", "PERSADA CAPITAL INVESTAMA");

      expect(snapshot.snapshotDate).toBe("2026-02-27");
      expect(snapshot.rows.length).toBeGreaterThan(1000);
      expect(persadaRow).toBeDefined();
      expect(persadaRow?.localForeignCode).toBe("D");
      expect(persadaRow?.holdingsScripless).toBe(BigInt("119887170"));
      expect(persadaRow?.totalHoldingShares).toBe(BigInt("119887170"));
      expect(persadaRow?.percentage).toBeCloseTo(1.54, 6);
    },
    20_000,
  );

  it(
    "detects revisions between two PDFs that share the same snapshot date",
    async () => {
      const baseline = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("1.pdf"));
      const next = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("2.pdf"));
      const { changes, summary } = buildOwnershipChanges({
        baseline: baseline.rows,
        next: next.rows,
        snapshotDate: next.snapshotDate,
        sourceFileName: "2.pdf",
        sourceFileChecksum: "checksum-2",
      });

      expect(baseline.snapshotDate).toBe("2026-02-27");
      expect(next.snapshotDate).toBe("2026-02-27");
      expect(next.rows.length).toBeGreaterThan(baseline.rows.length);
      expect(changes.length).toBeGreaterThan(0);
      expect(summary.added + summary.removed + summary.increase + summary.decrease).toBe(
        changes.length,
      );
    },
    20_000,
  );

  it(
    "detects ownership added, removed, increase, and decrease between snapshots",
    async () => {
      const baseline = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("2.pdf"));
      const next = await parseOwnershipPdfBuffer(await readOwnershipPdfBuffer("3.pdf"));
      const { changes, summary } = buildOwnershipChanges({
        baseline: baseline.rows,
        next: next.rows,
        snapshotDate: next.snapshotDate,
        sourceFileName: "3.pdf",
        sourceFileChecksum: "checksum-3",
      });

      const persadaIncrease = changes.find(
        (row) =>
          row.stockSymbol === "AADI" &&
          row.investorName === "PERSADA CAPITAL INVESTAMA" &&
          row.changeType === "increase",
      );
      const ftagRemoved = changes.find(
        (row) =>
          row.stockSymbol === "AADI" &&
          row.investorName === "FTAG INVESTMENT BANK LIMITED" &&
          row.changeType === "removed",
      );
      const bosDecrease = changes.find(
        (row) =>
          row.stockSymbol === "BRPT" &&
          row.investorName === "BOS LIMITED S A ANBO HOLDING LIMITED" &&
          row.changeType === "decrease",
      );
      const bankOfSingaporeRemoved = changes.find(
        (row) =>
          row.stockSymbol === "BRPT" &&
          row.investorName === "BANK OF SINGAPORE LIMITED" &&
          row.changeType === "removed",
      );

      expect(next.snapshotDate).toBe("2026-03-31");
      expect(changes.length).toBeGreaterThan(0);
      expect(summary.increase).toBeGreaterThan(0);
      expect(summary.removed).toBeGreaterThan(0);
      expect(persadaIncrease?.changeTotalHoldingShares).toBe(BigInt("100722000"));
      expect(ftagRemoved?.previousTotalHoldingShares).toBe(BigInt("100722000"));
      expect(ftagRemoved?.newTotalHoldingShares).toBe(BigInt(0));
      expect(bosDecrease?.changeTotalHoldingShares).toBe(BigInt("-1000512000"));
      expect(bankOfSingaporeRemoved?.previousTotalHoldingShares).toBe(BigInt("2675482038"));
    },
    20_000,
  );
});
